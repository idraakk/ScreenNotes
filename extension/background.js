import { addNotes, deleteTopic, listTopics, readVideoPreview, videoCaptures } from './lib/db.js';
import { normalizeNote } from './lib/model.js';
import { asDataUrl, imageBlob, makePreview } from './lib/images.js';

const libraryUrl = chrome.runtime.getURL('library/index.html');

function isYouTube(value) {
  try {
