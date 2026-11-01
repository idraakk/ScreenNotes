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
