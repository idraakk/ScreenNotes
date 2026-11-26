const workerUrl = new URL('./whisper-worker.js', import.meta.url);
let worker;
let recording;
let pending = Promise.resolve();
const sealed = new Map();
const maxRecordingMs = 90000;

function release(session) {
  clearTimeout(session.timeout);
  session.stream?.getTracks().forEach(track => track.stop());
}

async function start(tab, id) {
  if (recording) throw new Error('Dictation is already open in another capture.');
  const session = { tab, id, chunks: [] };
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

function transcribe(id, audio) {
  if (!audio) return Promise.resolve('');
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
    instance.postMessage({ id, audio }, [audio.buffer]);
  }));
  pending = job.catch(() => {});
  return job;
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
    : action === 'cancel' ? Promise.resolve(cancel(tab, id)) : null;
  if (!work) return false;
  work.then(value => respond({ ok: true, value }), error => respond({ ok: false, error: error.message }));
  return true;
});
