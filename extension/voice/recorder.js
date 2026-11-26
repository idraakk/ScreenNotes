const workerUrl = new URL('./whisper-worker.js', import.meta.url);
let worker;
let recording;
let pending = Promise.resolve();
let inferenceJobs = 0;
const sealed = new Map();
const maxRecordingMs = 90000;
const previewBlocks = 48;
const speechFloor = 0.003;

async function startPreview(session) {
  let context;
  try {
    context = new AudioContext({ sampleRate: 16000 });
    if (context.sampleRate !== 16000) throw new Error('Unexpected preview sample rate.');
    session.previewContext = context;
    await context.audioWorklet.addModule(new URL('./audio-tap.js', import.meta.url));
    if (recording !== session) return;
    const source = context.createMediaStreamSource(session.stream);
    const tap = new AudioWorkletNode(context, 'screennotes-audio-tap');
    // Keep the graph running without monitoring the microphone through the speakers.
    const silent = context.createGain();
    silent.gain.value = 0;
    source.connect(tap).connect(silent).connect(context.destination);
    tap.port.onmessage = ({ data }) => {
      if (recording !== session) return;
      session.preview.push(data);
      if (session.preview.length > previewBlocks) session.preview.shift();
      if (data.rms >= speechFloor) session.speechBlocks++;
    };
    if (context.state === 'suspended') await context.resume();
  } catch {
    if (context && context.state !== 'closed') await context.close().catch(() => {});
  }
}

function release(session) {
  clearTimeout(session.timeout);
  session.stream?.getTracks().forEach(track => track.stop());
  if (session.previewContext && session.previewContext.state !== 'closed') {
    session.previewContext.close().catch(() => {});
  }
}

async function start(tab, id) {
  if (recording) throw new Error('Dictation is already open in another capture.');
  const session = { tab, id, chunks: [], preview: [], speechBlocks: 0, lastPreview: 0, settled: false };
  recording = session;
  try {
    const permission = await navigator.permissions.query({ name: 'microphone' });
    if (permission.state !== 'granted') return { needsPermission: true };
    session.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    });
    if (recording !== session) return {};
    session.recorder = new MediaRecorder(session.stream);
    session.recorder.ondataavailable = event => {
      if (event.data.size) session.chunks.push(event.data);
    };
    session.recorder.start(500);
    void startPreview(session);
    session.timeout = setTimeout(() => cancel(tab, id), maxRecordingMs);
    return { started: true };
  } finally {
    if (!session.recorder || recording !== session) {
      release(session);
      if (recording === session) recording = undefined;
    }
  }
}

function cancel(tab, id) {
  for (const [key, audio] of sealed) {
    if (audio.tab === tab && (!id || id === key)) {
      clearTimeout(audio.timer);
      sealed.delete(key);
    }
  }
  const session = recording;
  if (!session || session.tab !== tab || (id && session.id !== id)) return;
  recording = undefined;
  release(session);
  if (session.recorder?.state === 'recording') session.recorder.stop();
}

async function pcm(blob) {
  const context = new AudioContext({ sampleRate: 16000 });
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const samples = new Float32Array(decoded.length);
    let peak = 0;
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
      const values = decoded.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) samples[i] += values[i] / decoded.numberOfChannels;
    }
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    return peak < 0.003 ? null : samples;
  } finally {
    await context.close();
  }
}

function transcribe(id, audio, draft = false) {
  if (!audio) return Promise.resolve('');
  inferenceJobs++;
  const job = pending.then(() => new Promise((resolve, reject) => {
    worker ??= new Worker(workerUrl, { type: 'module' });
    const instance = worker;
    function complete(error, text) {
      clearTimeout(timeout);
      instance.onmessage = instance.onerror = null;
      if (error) {
        instance.terminate();
        worker = undefined;
        reject(error);
      } else resolve(text);
    }
    const timeout = setTimeout(() => complete(new Error('Whisper timed out. Try a shorter recording.')), 45000);
    instance.onmessage = ({ data }) => {
      if (data.id === id) complete(data.error && new Error(data.error), data.text);
    };
    instance.onerror = () => complete(new Error('Whisper could not load on this device.'));
    instance.postMessage({ id, audio, draft }, [audio.buffer]);
  }));
  pending = job.catch(() => {}).finally(() => { inferenceJobs--; });
  return job;
}

async function preview(tab, id) {
  const session = recording;
  if (!session || session.tab !== tab || session.id !== id || !session.preview.length) return;
  const settled = session.preview.length >= 3 && session.preview.slice(-3).every(block => block.rms < speechFloor);
  if (session.speechBlocks < 3 || inferenceJobs) return;
  if (session.speechBlocks === session.lastPreview) {
    if (settled && !session.settled && session.draftText) {
      session.settled = true;
      return { text: session.draftText, settled };
    }
    return;
  }
  const speechBlocks = session.speechBlocks;
  const blocks = session.preview;
  const audio = new Float32Array(blocks.reduce((size, block) => size + block.audio.length, 0));
  let offset = 0;
  for (const block of blocks) {
    audio.set(block.audio, offset);
    offset += block.audio.length;
  }
  const text = await transcribe(id, audio, true);
  if (recording !== session || !text) return;
  session.draftText = text;
  session.lastPreview = speechBlocks;
  session.settled = settled;
  return { text, settled };
}

async function seal(tab, id) {
  const session = recording;
  if (!session || session.tab !== tab || session.id !== id || !session.recorder) return '';
  clearTimeout(session.timeout);
  const recorder = session.recorder;
  const blob = await new Promise((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(session.chunks, { type: recorder.mimeType }));
    recorder.onerror = () => reject(new Error('Could not read the microphone recording.'));
    recorder.stop();
    release(session);
    if (recording === session) recording = undefined;
  });
  if (!blob.size) return false;
  const timer = setTimeout(() => sealed.delete(id), 15000);
  sealed.set(id, { blob, tab, timer });
  return true;
}

async function transcribeSealed(tab, id) {
  const audio = sealed.get(id);
  if (!audio || audio.tab !== tab) return '';
  sealed.delete(id);
  clearTimeout(audio.timer);
  return transcribe(id, await pcm(audio.blob));
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.tab || message?.target !== 'whisper-recorder') return false;
  const { action, tab, id } = message;
  const work = action === 'start' ? start(tab, id) : action === 'seal' ? seal(tab, id)
    : action === 'transcribe' ? transcribeSealed(tab, id)
    : action === 'preview' ? preview(tab, id)
    : action === 'cancel' ? Promise.resolve(cancel(tab, id)) : null;
  if (!work) return false;
  work.then(value => respond({ ok: true, value }), error => respond({ ok: false, error: error.message }));
  return true;
});
