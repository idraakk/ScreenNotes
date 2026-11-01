import { normalizeMarks, noteFields, topicId, topicName } from './model.js';

let opening;

function database() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('screennotes', 4);
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) {
        for (const store of ['notes', 'images', 'previews']) {
          request.result.createObjectStore(store, { keyPath: 'id' });
        }
      }
      if (event.oldVersion < 2) {
        for (const store of ['topics', 'preferences']) {
          request.result.createObjectStore(store, { keyPath: 'id' });
        }
        request.transaction.objectStore('notes').createIndex('topic', 'topicId');
      }
      if (event.oldVersion < 3) {
        const db = request.result;
        const notes = request.transaction.objectStore('notes');
        const preferences = request.transaction.objectStore('preferences');
        db.createObjectStore('folders', { keyPath: 'id' });
        db.createObjectStore('revisions', { keyPath: 'id' }).createIndex('capture', 'captureId');
        notes.createIndex('serial', ['videoId', 'serial'], { unique: true });
        notes.createIndex('video', 'videoId');
        notes.createIndex('folder', 'folderId');
        const migrate = notes.getAll();
        migrate.onsuccess = () => {
          const counters = new Map();
          migrate.result.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
          for (const note of migrate.result) {
