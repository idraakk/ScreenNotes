import { addNotes, deleteTopic, listTopics, readVideoPreview, videoCaptures } from './lib/db.js';
import { normalizeNote } from './lib/model.js';
import { asDataUrl, imageBlob, makePreview } from './lib/images.js';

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
