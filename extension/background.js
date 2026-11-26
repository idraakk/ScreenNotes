import { addNotes, deleteTopic, listTopics, readVideoPreview, videoCaptures } from './lib/db.js';
import { normalizeNote } from './lib/model.js';
import { asDataUrl, imageBlob, makePreview } from './lib/images.js';

const recorderPath = 'voice/offscreen.html';
const recorderUrl = chrome.runtime.getURL(recorderPath);
let openingRecorder;

async function hasRecorder() {
  if (chrome.runtime.getContexts) {
    return (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [recorderUrl] })).length > 0;
  }
  return (await clients.matchAll()).some(client => client.url === recorderUrl);
}

async function voiceRequest(action, tab, id) {
  if (!await hasRecorder()) {
    if (action !== 'start') return;
    openingRecorder ??= chrome.offscreen.createDocument({
      url: recorderPath, reasons: ['USER_MEDIA', 'WORKERS'],
      justification: 'Record speech on request and transcribe it locally for the capture editor.'
    }).finally(() => { openingRecorder = undefined; });
    await openingRecorder;
  }
  const result = await chrome.runtime.sendMessage({ target: 'whisper-recorder', action, tab, id });
  if (!result?.ok) throw new Error(result?.error || 'The local dictation recorder is unavailable.');
  return result.value;
}

chrome.tabs.onRemoved.addListener(tab => { voiceRequest('cancel', tab).catch(() => {}); });
chrome.tabs.onUpdated.addListener((tab, change) => {
  if (change.status === 'loading') voiceRequest('cancel', tab).catch(() => {});
});

const libraryUrl = chrome.runtime.getURL('library/index.html');

function isYouTube(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['www.youtube.com', 'm.youtube.com'].includes(url.hostname);
  } catch {
    return false;
  }
}

async function openLibrary() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const existing = tabs.find(tab => tab.url === libraryUrl || tab.url?.startsWith(libraryUrl + '?'));
  await (existing ? chrome.tabs.update(existing.id, { active: true }) : chrome.tabs.create({ url: libraryUrl }));
}

async function startCapture(tab, mode) {
  if (!tab?.id || (tab.url && !isYouTube(tab.url))) throw new Error('Open a YouTube video in this tab to capture a note.');
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'start-capture', mode }, { frameId: 0 });
  } catch {
    throw new Error('Reload the YouTube tab once to enable ScreenNotes.');
  }
}

async function visibleFrame(sender, rect) {
  if (!rect || !['left', 'top', 'right', 'bottom', 'width', 'height'].every(key => Number.isFinite(rect[key]))
    || rect.width < 1 || rect.height < 1) throw new Error('The player is outside the visible page.');
  const tab = await chrome.tabs.get(sender.tab.id);
  if (!tab.active || (tab.url && tab.url !== sender.url)) throw new Error('Keep the YouTube tab active while capturing.');
  let switched = false;
  const onActivation = info => { if (info.windowId === tab.windowId && info.tabId !== tab.id) switched = true; };
  chrome.tabs.onActivated.addListener(onActivation);
  let data;
  try { data = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }); }
  catch (error) {
    if (/permission|activeTab|<all_urls>/i.test(error.message)) {
      throw new Error('Chrome needs permission to capture this frame. Use Capture video frame or Snip an area in the ScreenNotes toolbar.');
    }
    throw error;
  }
  finally { chrome.tabs.onActivated.removeListener(onActivation); }
  const after = await chrome.tabs.get(tab.id);
  if (switched || !after.active || (after.url && after.url !== sender.url)) throw new Error('The active video changed during capture.');
  const bitmap = await createImageBitmap(imageBlob(data));
  try {
    const xScale = bitmap.width / rect.width;
    const yScale = bitmap.height / rect.height;
    const x = Math.max(0, Math.round(rect.left * xScale));
    const y = Math.max(0, Math.round(rect.top * yScale));
    const w = Math.min(bitmap.width, Math.round(rect.right * xScale)) - x;
    const h = Math.min(bitmap.height, Math.round(rect.bottom * yScale)) - y;
    if (w < 2 || h < 2) throw new Error('Scroll the video into view and capture again.');
    const scale = Math.min(1, 1920 / w, 1920 / h);
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    canvas.getContext('2d').drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return asDataUrl(await canvas.convertToBlob({ type: 'image/webp', quality: 0.94 }));
  } finally {
    bitmap.close();
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (!['capture-frame', 'capture-snip'].includes(command)) return;
  const getTab = tab ? Promise.resolve(tab) : chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([active]) => active);
  getTab.then(active => startCapture(active, command === 'capture-snip' ? 'snip' : 'frame'))
    .catch(() => { /* The toolbar gives guidance on unsupported tabs. */ });
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const youtube = sender.frameId === 0 && sender.tab && isYouTube(sender.url);
  const popup = sender.url === chrome.runtime.getURL('popup/index.html');
  let work;
  if (message.type === 'open-library' && popup) {
    work = openLibrary();
  } else if (message.type === 'popup-capture' && popup) {
    work = chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => startCapture(tab, message.mode));
  } else if (message.type === 'whisper-setup' && youtube) {
    work = chrome.tabs.create({ url: chrome.runtime.getURL('voice/setup.html'), openerTabId: sender.tab.id }).then(() => {});
  } else if (message.type === 'whisper-control' && youtube
    && ['start', 'seal', 'transcribe', 'preview', 'cancel'].includes(message.action) && /^[\da-f-]{36}$/i.test(message.id || '')) {
    work = voiceRequest(message.action, sender.tab.id, message.id);
  } else if (message.type === 'visible-frame' && youtube) {
    work = visibleFrame(sender, message.rect);
  } else if (message.type === 'list-topics' && youtube) {
    work = listTopics();
  } else if (message.type === 'capture-context' && youtube && /^[\w-]{11}$/.test(message.videoId)) {
    work = videoCaptures(message.videoId);
  } else if (message.type === 'capture-preview' && youtube && /^[\w-]{11}$/.test(message.videoId)) {
    work = readVideoPreview(message.id, message.videoId).then(async image => {
      return image ? asDataUrl(image) : '';
    });
  } else if (message.type === 'delete-topic' && youtube && typeof message.id === 'string'
    && message.id.length > 0 && message.id.length <= 160) {
    work = deleteTopic(message.id).then(async () => {
      chrome.runtime.sendMessage({ type: 'notes-changed' }).catch(() => {});
      return listTopics();
    });
  } else if (message.type === 'save-capture' && youtube) {
    work = (async () => {
      const note = normalizeNote({ ...message.note, id: crypto.randomUUID() });
      const image = imageBlob(message.image);
      const mode = ['replace', 'series'].includes(message.mode) ? message.mode : 'new';
      await addNotes([{ note, image, preview: await makePreview(image) }],
        { topic: mode === 'replace' ? undefined : message.topic || '', folder: mode === 'replace' ? undefined : message.folder,
          mode, targetId: message.targetId });
      chrome.runtime.sendMessage({ type: 'notes-changed' }).catch(() => {});
    })();
  } else {
    return false;
  }
  work.then(value => respond({ ok: true, value }), error => respond({ ok: false, error: error.message }));
  return true;
});
