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
            const serial = (counters.get(note.videoId) || 0) + 1;
            counters.set(note.videoId, serial);
            notes.put({ ...note, serial });
          }
          for (const [video, value] of counters) preferences.put({ id: 'serial:' + video, value });
        };
      }
      if (event.oldVersion < 4) request.transaction.objectStore('notes').createIndex('tags', 'tags', { multiEntry: true });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => { opening = undefined; throw error; });
  return opening;
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(names, mode, run) {
  const db = await database();
  const tx = db.transaction(names, mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('Storage operation was interrupted.'));
  });
  try {
    const value = await run(tx);
    await done;
    return value;
  } catch (error) {
    try { tx.abort(); } catch { /* Transaction may already be closed. */ }
    await done.catch(() => {});
    throw error;
  }
}

const libraryStores = ['notes', 'topics', 'preferences', 'folders'];

async function libraryData(tx) {
  const [notes, topics, preference, folders] = await Promise.all([
    result(tx.objectStore('notes').getAll()), result(tx.objectStore('topics').getAll()),
    result(tx.objectStore('preferences').get('last-topic')), result(tx.objectStore('folders').getAll())
  ]);
  return { notes, topics, folders, lastTopicId: preference?.value || '' };
}

export function listLibrary() {
  return transaction(libraryStores, 'readonly', libraryData);
}

export function backupSnapshot() {
  return transaction([...libraryStores, 'images', 'revisions'], 'readonly', async tx => {
    const [library, images, versions] = await Promise.all([libraryData(tx), result(tx.objectStore('images').getAll()),
      result(tx.objectStore('revisions').getAll())]);
    return { ...library, images, versions };
  });
}

export function videoCaptures(videoId) {
  return transaction(['notes', 'folders'], 'readonly', async tx => {
    const notesStore = tx.objectStore('notes');
    const tags = new Map();
    const cursor = notesStore.index('tags').openKeyCursor(null, 'nextunique');
    const savedTags = new Promise((resolve, reject) => {
      cursor.onerror = () => reject(cursor.error);
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) { resolve([...tags.values()]); return; }
        if (typeof entry.key === 'string') tags.set(entry.key.toLowerCase(), entry.key);
        entry.continue();
      };
    });
    const [notes, folders, customTags] = await Promise.all([result(notesStore.index('video').getAll(videoId)),
      result(tx.objectStore('folders').getAll()), savedTags]);
    return { folders, customTags, recent: notes.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)
      || b.serial - a.serial).map(({ id, serial, label, time, boardId, folderId }) => ({ id, serial, label, time, boardId, folderId })) };
  });
}

export function listTopics() {
  return transaction(['topics', 'preferences'], 'readonly', async tx => {
    const [topics, preference] = await Promise.all([
      result(tx.objectStore('topics').getAll()), result(tx.objectStore('preferences').get('last-topic'))
    ]);
    return { topics, lastTopicId: preference?.value || '' };
  });
}

export function readImage(id, preview = false) {
  const store = preview ? 'previews' : 'images';
  return transaction([store], 'readonly', async tx => (await result(tx.objectStore(store).get(id)))?.blob);
}

export function readVideoPreview(id, videoId) {
  return transaction(['notes', 'previews'], 'readonly', async tx => {
    const note = await result(tx.objectStore('notes').get(id));
    if (note?.videoId !== videoId) return undefined;
    return (await result(tx.objectStore('previews').get(id)))?.blob;
  });
}

async function assignName(tx, store, value) {
  const name = topicName(value);
  const id = topicId(name);
  if (!id) return '';
  const records = tx.objectStore(store);
  if (!await result(records.getKey(id))) await result(records.add({ id, name }));
  return id;
}

async function allocateSerial(tx, note, requested) {
  const preferences = tx.objectStore('preferences');
  const id = 'serial:' + note.videoId;
  const last = (await result(preferences.get(id)))?.value || 0;
  const available = requested && !await result(tx.objectStore('notes').index('serial').getKey([note.videoId, requested]));
  const serial = available ? requested : last + 1;
  if (serial > last) await result(preferences.put({ id, value: serial }));
  return serial;
}

function archiveFrame(tx, note, image, preview) {
  return result(tx.objectStore('revisions').add({ id: crypto.randomUUID(), captureId: note.id,
    time: note.time, kind: note.kind, marks: note.marks || [], updatedAt: note.updatedAt || note.createdAt, image, preview }));
}

export function addNotes(entries, { ignoreExisting = false, topic, topics = [], lastTopicId = '',
  folder, folders = [], mode = 'new', targetId } = {}) {
  return transaction(['notes', 'images', 'previews', 'topics', 'preferences', 'folders', 'revisions'], 'readwrite', async tx => {
    const notes = tx.objectStore('notes');
    const preferences = tx.objectStore('preferences');
    for (const name of topics) await assignName(tx, 'topics', name);
    for (const name of folders) await assignName(tx, 'folders', name);
    if (lastTopicId && !await result(preferences.getKey('last-topic'))) {
      await result(preferences.add({ id: 'last-topic', value: lastTopicId }));
    }
    const chosen = await assignName(tx, 'topics', topic);
    const chosenFolder = folder === undefined ? undefined : await assignName(tx, 'folders', folder);
    if (chosen) await result(preferences.put({ id: 'last-topic', value: chosen }));
    let added = 0;
    for (const { note, image, preview, versions = [] } of entries) {
      if (ignoreExisting && await result(notes.getKey(note.id))) continue;
      let saved = { ...note, topicId: topic === undefined ? note.topicId || '' : chosen,
        folderId: chosenFolder ?? note.folderId ?? '' };
      if (mode === 'series' || mode === 'replace') {
        const target = targetId && await result(notes.get(targetId));
        if (!target || target.videoId !== note.videoId) throw new Error('That screenshot is no longer in this lecture.');
        if (mode === 'replace') {
          const [oldImage, oldPreview] = await Promise.all([result(tx.objectStore('images').get(target.id)),
            result(tx.objectStore('previews').get(target.id))]);
          if (!oldImage || !oldPreview) throw new Error('The earlier screenshot could not be loaded.');
          const body = note.body && note.body !== target.body ? [target.body, note.body].filter(Boolean).join('\n\n') : target.body;
          if (body?.length > 4000) throw new Error('The combined study note is over 4,000 characters. Shorten the addition and save again.');
          await archiveFrame(tx, target, oldImage.blob, oldPreview.blob);
          saved = { ...target, time: note.time, kind: note.kind, updatedAt: note.createdAt, marks: [],
            duration: note.duration || target.duration, chapters: note.chapters?.length ? note.chapters : target.chapters,
            label: note.label || target.label, body,
            tags: note.tags.length ? note.tags : target.tags };
          await Promise.all([result(notes.put(saved)), result(tx.objectStore('images').put({ id: saved.id, blob: image })),
            result(tx.objectStore('previews').put({ id: saved.id, blob: preview }))]);
          added++;
          continue;
        }
        const boardId = target.boardId || target.id;
        if (!target.boardId) await result(notes.put({ ...target, boardId }));
        saved.boardId = boardId;
        saved.folderId ||= target.folderId || '';
      }
      saved.serial = await allocateSerial(tx, note, ignoreExisting ? note.serial : null);
      await Promise.all([
        result(notes.add(saved)),
        result(tx.objectStore('images').add({ id: note.id, blob: image })),
        result(tx.objectStore('previews').add({ id: note.id, blob: preview }))
      ]);
      for (const version of versions) await archiveFrame(tx, { ...version, id: saved.id }, version.image, version.preview);
      added++;
    }
    return added;
  });
}

export function updateNote(id, changes) {
  return transaction(['notes', 'topics', 'folders'], 'readwrite', async tx => {
    const store = tx.objectStore('notes');
    const note = await result(store.get(id));
    if (!note) throw new Error('This capture has been deleted.');
    const updated = { ...note, ...noteFields({ ...note, ...changes }) };
    if (changes.topic !== undefined) updated.topicId = await assignName(tx, 'topics', changes.topic);
    if (changes.folder !== undefined) updated.folderId = await assignName(tx, 'folders', changes.folder);
    if (changes.marks !== undefined) updated.marks = normalizeMarks(changes.marks);
    if (changes.unlinkBoard) updated.boardId = '';
    if (changes.boardTarget) {
      const earlier = await result(store.get(changes.boardTarget));
      if (!earlier || earlier.id === id || earlier.videoId !== note.videoId) throw new Error('That screenshot is no longer in this lecture.');
      updated.boardId = earlier.boardId || earlier.id;
      if (!earlier.boardId) await result(store.put({ ...earlier, boardId: updated.boardId }));
    }
    await result(store.put(updated));
    return updated;
  });
}

export function createFolder(name) {
  return transaction(['folders'], 'readwrite', tx => assignName(tx, 'folders', name));
}

export function deleteFolder(id) {
  return transaction(['notes', 'folders'], 'readwrite', async tx => {
    const notes = tx.objectStore('notes');
    const attached = await result(notes.index('folder').getAll(id));
    await Promise.all([...attached.map(note => result(notes.put({ ...note, folderId: '' }))),
      result(tx.objectStore('folders').delete(id))]);
  });
}

export function readRevisions(id) {
  return transaction(['revisions'], 'readonly', async tx => {
    const versions = await result(tx.objectStore('revisions').index('capture').getAll(id));
    return versions.sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

export function restoreRevision(id, versionId) {
  return transaction(['notes', 'images', 'previews', 'revisions'], 'readwrite', async tx => {
    const notes = tx.objectStore('notes');
    const images = tx.objectStore('images');
    const previews = tx.objectStore('previews');
    const revisions = tx.objectStore('revisions');
    const [note, image, preview, version] = await Promise.all([result(notes.get(id)), result(images.get(id)),
      result(previews.get(id)), result(revisions.get(versionId))]);
    if (!note || !image || !preview || version?.captureId !== id) throw new Error('That frame version is unavailable.');
    await archiveFrame(tx, note, image.blob, preview.blob);
    await Promise.all([result(notes.put({ ...note, time: version.time, kind: version.kind, marks: version.marks,
      updatedAt: Date.now() })), result(images.put({ id, blob: version.image })),
    result(previews.put({ id, blob: version.preview })), result(revisions.delete(versionId))]);
  });
}

export function deleteTopic(id) {
  return transaction(['notes', 'topics', 'preferences'], 'readwrite', async tx => {
    const notes = tx.objectStore('notes');
    const preferences = tx.objectStore('preferences');
    const [attached, last] = await Promise.all([
      result(notes.index('topic').getAll(id)), result(preferences.get('last-topic'))
    ]);
    await Promise.all([
      ...attached.map(note => result(notes.put({ ...note, topicId: '' }))),
      result(tx.objectStore('topics').delete(id)),
      last?.value === id ? result(preferences.delete('last-topic')) : undefined
    ]);
    return attached.length;
  });
}

export function deleteNote(id) {
  const names = ['notes', 'images', 'previews', 'revisions'];
  return transaction(names, 'readwrite', async tx => {
    const revisions = tx.objectStore('revisions');
    const keys = await result(revisions.index('capture').getAllKeys(id));
    await Promise.all([...names.slice(0, 3).map(name => result(tx.objectStore(name).delete(id))),
      ...keys.map(key => result(revisions.delete(key)))]);
  });
}
