import { topicColors } from './topic-colors.js';
import { chapterLookup, retryChapterLookup } from './youtube-chapters.js';
import { renderLectureMap } from './lecture-map.js';
import { addNotes, backupSnapshot, createFolder, deleteFolder, deleteNote, deleteTopic, listLibrary, readImage, readRevisions,
  restoreRevision, updateNote } from '../lib/db.js';
import { asDataUrl, imageBlob, makePreview } from '../lib/images.js';
import { BACKUP_FORMAT, filterNotes, formatTime, normalizeMarks, normalizeNote, sortNotes, topicId, topicName, watchUrl } from '../lib/model.js';
import { sampleImage, samples } from './samples.js';
import { markedImage, markupEditor } from './markup.js';
import { fittedFrame, notesPlacement } from './placement.js';
import { lectureFolders } from './lecture-folders.js';
import { playlistCover, videoCover } from './youtube-covers.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const refs = Object.fromEntries($$('[id]').map(node => [node.id, node]));
const pageSize = 48;
const studySettings = {
  layout: ['grid', 'list', 'study'],
  size: ['medium', 'small', 'large'],
  group: ['none', 'playlist', 'video', 'topic', 'board', 'folder'],
  sort: ['playlist', 'newest', 'oldest', 'timestamp', 'video', 'topic', 'serial']
};
const preferenceKey = 'screennotes-view-v1';

function readPreferences() {
  try { return JSON.parse(localStorage.getItem(preferenceKey)) || {}; }
  catch { return {}; }
}

const preferences = readPreferences();
const settings = Object.fromEntries(Object.entries(studySettings).map(([key, options]) =>
  [key, options.includes(preferences[key]) ? preferences[key] : options[0]]));
const state = { chapter: null, lectureFolders: true, playlist: '', video: '', favorite: false, review: false, folder: '', board: '', tag: '', topic: '', topicView: false, query: '', demo: false, limit: pageSize,
  layout: settings.layout, size: settings.size, group: settings.group, sort: settings.sort };
const historyKey = 'screenNotesNavigation';
if (history.state?.[historyKey]) Object.assign(state, history.state[historyKey]);
refs.search.value = state.query;
let library = [];
const playlistTitles = new Map();
const requestedPlaylistTitles = new Set();
let libraryReady = false;
let topics = [];
let topicPalette = new Map();
let folders = [];
let boardNames = new Map();
let sampleNotes = samples;
let rows = [];
let previewObserver;
let refreshVersion = 0;
let storageError = '';
let openId;
let viewerVersion = 0;
let viewerUrl;
let viewerBlob;
let displayBlob;
let frameSize;
let notesOverride;
let leavingFrame;
let activeRevision;
let quizMode = false;
let revisionQueue = null;
let returningFromViewer = false;
let recallHidden = false;
let pendingFolder;
let folderBusy = false;
let viewerBusy = false;
let transferBusy = false;
let removingTopic = false;
let pendingTopic;
let feedbackTimer;
let loadUrls = [];
let printUrls = [];
const editor = markupEditor({
  canvas: refs['mark-canvas'], tool: refs['mark-tool'], color: refs['mark-color'], text: refs['mark-text'],
  textWrap: refs['mark-text-wrap'], undo: refs['mark-undo'], clear: refs['mark-clear'], status: refs['mark-status']
});

function node(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

function flash(message) {
  clearTimeout(feedbackTimer);
  refs.feedback.textContent = message;
  refs.feedback.hidden = false;
  feedbackTimer = setTimeout(() => { refs.feedback.hidden = true; }, 4300);
}

function byName(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function title(note) {
  return note.label || `Capture at ${formatTime(note.time)}`;
}

function noun(count, singular) {
  return `${count} ${singular}${count === 1 ? '' : 's'}`;
}

function positions(notes) {
  const result = new Map();
  for (const note of notes) {
    if (note.playlistIndex) result.set(note.videoId, Math.min(note.playlistIndex, result.get(note.videoId) ?? Infinity));
  }
  return result;
}

function navButton(label, icon, count, active, action, key = '') {
  const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(symbol.namespaceURI, 'use');
  const name = key || ({ '☆': 'favorites', '◷': 'review', '▷': 'video' }[icon] || 'lectures');
  use.setAttribute('href', '../assets/symbols.svg#' + name);
  symbol.append(use);
  const button = node('button', { class: 'nav-item', type: 'button', 'aria-current': String(active), 'data-collection': key },
    node('span', { class: 'nav-icon', 'aria-hidden': 'true' }, symbol),
    node('span', { class: 'nav-title' }, label),
    node('span', { class: 'count', 'aria-hidden': 'true' }, String(count)));
  button.addEventListener('click', () => { action(); refs['page-title'].focus({ preventScroll: true }); });
  return button;
}

document.addEventListener('click', event => {
  if (!refs.directory.contains(event.target)) refs.directory.open = false;
});
refs.directory.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    refs.directory.open = false;
    refs.directory.querySelector('summary').focus();
  }
});

function replaceOptions(select, first, options, value) {
  select.replaceChildren(node('option', { value: '' }, first),
    ...options.map(([id, name]) => node('option', { value: id }, name)));
  select.value = value;
  return select.value;
}

function selectScope(playlist, favorite = false, topicView = false, folder = '', review = false, lecture = null) {
  const before = navigationSnapshot();
  if (state.topicView || state.lectureFolders) {
    applySetting('group', settings.group, false);
    applySetting('sort', settings.sort, false);
  }
  refs.directory.open = false;
  state.chapter = null;
  state.playlist = playlist;
  state.lectureFolders = lecture !== null;
  state.favorite = favorite;
  state.review = review;
  state.folder = folder;
  state.board = '';
  state.video = lecture?.video || '';
  state.tag = '';
  state.topicView = topicView;
  state.topic = topicView ? 'labeled' : '';
  if (lecture) state.query = refs.search.value = '';
  if (topicView) {
    applySetting('group', 'topic', false);
    applySetting('sort', 'topic', false);
  }
  if (playlist && playlist !== 'standalone') applySetting('sort', 'playlist', false);
  if (state.video) {
    applySetting('sort', 'timestamp', false);
    applySetting('group', 'none', false);
  }
  rememberNavigation(before);
  redraw();
}

function rememberNavigation(before) {
  const depth = history.state?.depth || 0;
  const after = navigationSnapshot();
  history.replaceState({ [historyKey]: before, depth }, '');
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    history.pushState({ [historyKey]: after, depth: depth + 1 }, '');
  }
}

function navigationSnapshot() {
  const { layout, size, limit, ...scope } = state;
  return scope;
}

function openLectureFolder(playlist = '', video = '') {
  selectScope(playlist, false, false, '', false, { video });
  refs['page-title'].focus({ preventScroll: true });
}

function renderFolderPath(playlist, video) {
  const path = refs['folder-path'];
  path.hidden = !state.lectureFolders || !state.playlist;
  if (path.hidden) return;
  function crumb(label, callback) {
    const button = node('button', { type: 'button', class: 'quiet' }, label);
    button.addEventListener('click', callback);
    return button;
  }
  const back = crumb('← Back', () => {
    if (history.state?.depth > 0) history.back();
    else openLectureFolder(video ? state.playlist : '');
  });
  back.id = 'folder-back';
  path.replaceChildren(back, crumb('Lecture folders', () => openLectureFolder()), node('span', { 'aria-hidden': 'true' }, '›'));
  if (video && playlist) {
    path.append(crumb(playlist.title, () => openLectureFolder(playlist.id)), node('span', { 'aria-hidden': 'true' }, '›'));
  }
  path.append(node('span', { 'aria-current': 'page' }, video?.title || playlist?.title || 'Standalone videos'));
}

function topicOptions(notes) {
  const labels = new Map();
  for (const note of notes) {
    if (!note.topicId) continue;
    const entry = labels.get(note.topicId) || { id: note.topicId, name: note.topicName, count: 0 };
    entry.count++;
    labels.set(note.topicId, entry);
  }
  return [...labels.values()].sort((a, b) => byName(a.name, b.name));
}

function selectTopic(value) {
  if (refs.viewer.open) refs.viewer.close();
  state.topic = value;
  redraw();
  const active = [...refs['topic-filters'].children].find(button => button.dataset.topic === value);
  (active || refs['page-title']).focus({ preventScroll: true });
}

function renderTopicFilters(notes) {
  const choices = topicOptions(notes);
  const unlabeled = notes.filter(note => !note.topicId).length;
  const defaultValue = state.topicView ? 'labeled' : '';
  if (state.topic.startsWith('topic:') && !choices.some(topic => `topic:${topic.id}` === state.topic)) {
    const existing = (state.demo ? topicOptions(samples) : topics).find(topic => `topic:${topic.id}` === state.topic);
    if (existing) choices.push({ ...existing, count: 0 });
    else state.topic = defaultValue;
  }
  const options = [
    [defaultValue, state.topicView ? 'All labeled captures' : 'All notes', state.topicView ? notes.length - unlabeled : notes.length],
    ...choices.map(topic => [`topic:${topic.id}`, topic.name, topic.count])
  ];
  if (!state.topicView && (unlabeled || state.topic === 'unlabeled')) options.push(['unlabeled', 'Unlabeled', unlabeled]);
  refs['topic-strip'].hidden = !(state.topicView || choices.length || (!state.demo && topics.length));
  refs['manage-topics'].hidden = state.demo;
  refs['topic-filters'].replaceChildren(...options.map(([value, name, count]) => {
    const button = node('button', { class: 'topic-filter', type: 'button', 'data-topic': value,
      'aria-pressed': String(state.topic === value) }, name, node('small', {}, String(count)));
    if (value.startsWith('topic:')) button.style.setProperty('--topic-color', topicPalette.get(value.slice(6)));
    button.addEventListener('click', () => selectTopic(value));
    return button;
  }));
}

function redraw() {
  state.limit = pageSize;
  render();
}

function render() {
  const data = state.demo ? sampleNotes : library.map(note => {
    const title = playlistTitles.get(note.playlistId);
    return title && title !== note.playlistTitle ? { ...note, playlistTitle: title } : note;
  });
  topicPalette = topicColors(state.demo ? data.map(note => note.topicId) : topics.map(topic => topic.id));
  const tree = lectureFolders(data);
  if (!state.demo) {
    for (const { id } of tree.playlists) {
      if (requestedPlaylistTitles.has(id)) continue;
      requestedPlaylistTitles.add(id);
      playlistCover(id).then(metadata => {
        if (!metadata?.title || metadata.title === id || metadata.title === 'Playlist ' + id) return;
        playlistTitles.set(id, metadata.title);
        if (!state.demo) render();
      });
    }
  }
  const playlists = new Map(tree.playlists.map(item => [item.id, item]));
  let favorites = 0;
  let labeled = 0;
  let reviewCount = 0;
  const boardStarts = new Map();
  const folderCounts = new Map();
  for (const note of sortNotes(data, 'oldest')) {
    if (note.favorite) favorites++;
    if (note.review) reviewCount++;
    if (note.boardId && !boardStarts.has(note.boardId)) boardStarts.set(note.boardId, note);
    if (note.folderId) folderCounts.set(note.folderId, (folderCounts.get(note.folderId) || 0) + 1);
    if (note.topicId) labeled++;
  }
  boardNames = new Map([...boardStarts].map(([id, note]) => [id, note.label || `Board from capture #${note.serial}`]));
  if (state.board && !boardNames.has(state.board)) state.board = '';
  if (state.folder && !folders.some(folder => folder.id === state.folder)) state.folder = '';
  if (state.playlist && state.playlist !== 'standalone' && !playlists.has(state.playlist)) state.playlist = '';
  refs.collections.replaceChildren(
    navButton('Lecture folders', '▤', tree.playlists.length + tree.standalone.length, state.lectureFolders && !state.playlist,
      () => openLectureFolder(), 'lectures'),
    navButton('All notes', '▦', data.length, !state.lectureFolders && !state.favorite && !state.review && !state.folder && !state.playlist && !state.topicView,
      () => selectScope(''), 'all'),
    navButton('Topic labels', '◇', labeled, state.topicView, () => selectScope('', false, true), 'topics'),
    navButton('Favorites', '☆', favorites, state.favorite, () => selectScope('', true)),
    navButton('Review queue', '◷', reviewCount, state.review, () => selectScope('', false, false, '', true)),
    navButton('Standalone videos', '▷', tree.standalone.length, state.playlist === 'standalone', () => openLectureFolder('standalone')));
  refs['folders-open'].disabled = state.demo;
  refs.folders.replaceChildren(...(state.demo ? [] : folders.map((folder, index) => navButton(`#${index + 1} · ${folder.name}`, '□',
    folderCounts.get(folder.id) || 0, state.folder === folder.id, () => selectScope('', false, false, folder.id)))));
  refs.playlists.replaceChildren(...tree.playlists.map(entry =>
    navButton(`#${entry.number} · ${entry.title}`, '≡', entry.videos.length, state.playlist === entry.id, () => openLectureFolder(entry.id))));
  if (!playlists.size) refs.playlists.append(node('p', { class: 'nav-empty' }, 'Playlists appear after your first capture.'));

  const inScope = filterNotes(data, { playlist: state.playlist, folder: state.folder });
  const order = positions(inScope);
  const videos = new Map(inScope.map(note => [note.videoId, note.videoTitle]));
  const byPlaylistOrder = state.playlist && state.playlist !== 'standalone';
  const videoOptions = [...videos].sort(([a, aTitle], [b, bTitle]) =>
    (byPlaylistOrder ? (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) : 0) || byName(aTitle, bTitle))
    .map(([id, name]) => [id, byPlaylistOrder && order.has(id) ? `#${order.get(id)} · ${name}` : name]);
  state.video = replaceOptions(refs.video, 'All videos', videoOptions, state.video);
  const tags = new Map(inScope.flatMap(note => note.tags.map(tag => [tag.toLowerCase(), tag])));
  state.tag = replaceOptions(refs.tag, 'All tags', [...tags].sort((a, b) => byName(a[1], b[1])), state.tag);
  renderTopicFilters(filterNotes(inScope, { video: state.video, favorite: state.favorite, review: state.review }));
  const activePlaylist = playlists.get(state.playlist);
  const activeVideo = (activePlaylist ? activePlaylist.videos : tree.standalone).find(video => video.id === state.video);
  const folderView = state.lectureFolders && !state.video && !state.query.trim();
  const videoFolder = Boolean(state.lectureFolders && state.video);
  refs.main.classList.toggle('video-folder', videoFolder);
  refs['filter-toggle'].hidden = !videoFolder;
  refs['gallery-controls'].hidden = videoFolder && refs['filter-toggle'].getAttribute('aria-expanded') !== 'true';
  refs.toolbar.hidden = folderView;
  if (folderView) refs['topic-strip'].hidden = true;
  renderFolderPath(activePlaylist, activeVideo);

  const scopeTitle = state.lectureFolders ? activeVideo?.title || activePlaylist?.title
    || (state.playlist === 'standalone' ? 'Standalone videos' : 'Lecture folders')
    : state.folder ? folders.find(folder => folder.id === state.folder)?.name
    : state.review ? 'Review queue' : state.topicView ? 'Topic labels' : state.favorite ? 'Favorites' : state.playlist === 'standalone' ? 'Standalone videos'
    : playlists.get(state.playlist)?.title || 'All notes';
  refs['page-title'].textContent = scopeTitle;
  refs.breadcrumb.textContent = activeVideo && state.lectureFolders ? 'LECTURE' : state.folder ? 'FOLDER' : byPlaylistOrder ? 'PLAYLIST' : 'YOUR LIBRARY';
  refs.description.textContent = state.board ? `Board series · ${boardNames.get(state.board)}`
    : activeVideo && state.lectureFolders ? `Video #${activeVideo.number} · Saved in this folder`
    : folderView ? (activePlaylist ? 'Open a video folder to see its numbered screenshots.'
      : 'Open a playlist or video to see its screenshots.')
    : state.folder ? 'Captures you moved into this folder.' : state.review ? 'Revisit the captures you set aside for practice.'
    : state.topicView ? 'Review captures by the topic labels you assigned.'
    : byPlaylistOrder ? 'Review saved frames across the lectures in this playlist.'
    : state.favorite ? 'Keep the frames you want to revisit close at hand.'
      : state.playlist ? 'Review your notes from videos watched outside a playlist.'
        : 'Revisit the moments you saved from YouTube.';
  refs.demo.hidden = state.demo || !library.length;
  refs['demo-banner'].hidden = !state.demo;
  refs.revise.hidden = !videoFolder;
  if (videoFolder) refs.demo.hidden = true;
  const videoNotes = videoFolder ? inScope.filter(note => note.videoId === state.video) : [];
  const checkedVideo = state.video;
  const lookup = videoFolder && !state.demo && !videoNotes.some(n => n.chapters?.length)
    ? chapterLookup(checkedVideo, () => { if (state.video === checkedVideo && !state.demo) render(); }) : null;
  const chapterRange = renderLectureMap(refs['lecture-map'], videoNotes, state, topic => {
      selectTopic(topic);
      refs['lecture-map'].querySelector('select')?.focus({ preventScroll: true });
    }, start => {
      state.chapter = start;
      redraw();
      refs['lecture-map'].querySelector('.map-row:nth-of-type(2) select')?.focus({ preventScroll: true });
    }, lookup, () => { retryChapterLookup(checkedVideo); render(); }, topicPalette);
  refs.reset.hidden = !(chapterRange || (state.video && !state.lectureFolders) || state.tag || state.query || state.board || (state.topic && state.topic !== 'labeled'));
  refs.sort.value = state.sort;
  refs.group.value = state.group;
  refs.size.value = state.size;
  refs['size-wrap'].hidden = state.layout !== 'grid';
  for (const button of $$('[data-layout]')) {
    if (button.tagName === 'BUTTON') button.setAttribute('aria-pressed', String(button.dataset.layout === state.layout));
  }

  const sorted = sortNotes(filterNotes(data, state).filter(note => (!state.board || note.boardId === state.board)
    && (!chapterRange || (note.time >= chapterRange.start && note.time < chapterRange.end))), state.sort);
  const groups = new Map();
  for (const note of sorted) {
    const key = state.group === 'playlist' ? note.playlistId : state.group === 'video' ? note.videoId
      : state.group === 'topic' ? note.topicId || '' : state.group === 'board' ? note.boardId || ''
        : state.group === 'folder' ? note.folderId || '' : '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(note);
  }
  rows = [...groups.values()].flat();
  const videoCount = new Set(rows.map(note => note.videoId)).size;
  refs['result-count'].textContent = `${noun(rows.length, 'note')} · ${noun(videoCount, 'video')}`;
  refs.more.hidden = folderView || rows.length <= state.limit;
  refs.quiz.hidden = videoFolder || !rows.some(note => note.prompt);
  renderResults(groups, playlists, folderView ? { tree, activePlaylist } : null);
}

function renderLectureCards(tree, playlist) {
  const groups = playlist ? [['Videos', playlist.videos, 'video', playlist.id]]
    : state.playlist === 'standalone' ? [['Videos', tree.standalone, 'video', 'standalone']]
      : [['Playlists', tree.playlists, 'playlist', ''], ['Standalone videos', tree.standalone, 'video', 'standalone']];
  const loads = new WeakMap();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      loads.get(entry.target)?.();
    }
  }, { rootMargin: '250px' });
  previewObserver = observer;
  for (const [title, entries, kind, scope] of groups) {
    if (!entries.length) continue;
    const grid = node('div', { class: 'lecture-grid' });
    for (const entry of entries) {
      const cover = node('img', { alt: '', decoding: 'async', referrerpolicy: 'no-referrer' });
      const demo = state.demo;
      const back = node('span', { class: 'lecture-back', 'aria-hidden': 'true' });
      const stack = node('span', { class: 'lecture-stack' }, back, node('span', { class: 'lecture-cover' }, cover));
      const count = kind === 'playlist' ? noun(entry.videos.length, 'video') : noun(entry.count, 'screenshot');
      const card = node('button', { class: 'lecture-card', type: 'button', 'data-folder-kind': kind, 'data-source-id': entry.id },
        stack,
        node('span', { class: 'lecture-info' },
          node('span', { class: 'lecture-index' }, `#${entry.number}`),
          node('span', { class: 'lecture-copy' }, node('strong', {}, entry.title),
            node('small', {}, kind === 'playlist' ? `${count} · ${noun(entry.count, 'screenshot')}` : [count, entry.position ? 'YouTube position ' + entry.position : ''].filter(Boolean).join(' · '))),
          node('span', { class: 'lecture-arrow', 'aria-hidden': 'true' }, '›')));
      card.addEventListener('click', () => kind === 'playlist' ? openLectureFolder(entry.id) : openLectureFolder(scope, entry.id));
      grid.append(card);
      loads.set(card, () => loadLectureStack(entry, kind, demo, cover, back));
      observer.observe(card);
    }
    refs.results.append(node('section', { class: 'lecture-section' }, node('h2', {}, title), grid));
  }
}

function loadLectureStack(entry, kind, demo, front, back) {
  const videoUrl = videoCover(entry.cover.videoId);
  function showFront(url) {
    if (demo || !url) {
      loadPicture(front, entry.cover, demo, true);
      return;
    }
    front.onerror = () => {
      if (!front.isConnected) return;
      if (videoUrl && url !== videoUrl) showFront(videoUrl);
      else {
        front.onerror = null;
        loadPicture(front, entry.cover, false, true);
      }
    };
    front.src = url;
  }
  function showBack(layers) {
    back.replaceChildren();
    for (const [index, layer] of layers.slice(0, 2).entries()) {
      const img = node('img', { alt: '', class: 'lecture-layer', 'data-layer': String(index + 1),
        decoding: 'async', referrerpolicy: 'no-referrer' });
      back.append(img);
      if (layer.url) img.src = layer.url;
      else loadPicture(img, layer.note, demo, true);
    }
  }
  const related = kind === 'playlist' ? entry.videos.filter(video => video.id !== entry.cover.videoId)
    .map(video => demo ? { note: video.cover } : { url: videoCover(video.id) }) : entry.previews.map(note => ({ note }));
  showFront(videoUrl);
  showBack(related);
  if (kind !== 'playlist' || demo) return;
  playlistCover(entry.id).then(result => {
    if (!result || !front.isConnected) return;
    if (result.cover && (result.cover !== videoUrl || !front.getAttribute('src'))) showFront(result.cover);
    const onCover = /\/vi(?:_webp)?\/([\w-]{11})\//.exec(result.cover)?.[1];
    const frontId = onCover || (!result.cover ? entry.cover.videoId : '');
    const stackIds = [...new Set([...result.videos, ...entry.videos.map(video => video.id)])]
      .filter(id => id !== frontId);
    showBack(stackIds.map(id => ({ url: videoCover(id) })));
  });
}

function renderResults(groups, playlists, directory) {
  previewObserver?.disconnect();
  for (const url of loadUrls) URL.revokeObjectURL(url);
  loadUrls = [];
  refs.results.replaceChildren();
  refs.results.setAttribute('aria-busy', 'false');
  if (directory && rows.length) {
    renderLectureCards(directory.tree, directory.activePlaylist);
    return;
  }
  if (!rows.length) {
    const filtered = state.query || state.video || state.tag || state.board || (state.topic && state.topic !== 'labeled');
    const heading = storageError ? 'Could not load the library'
      : filtered ? 'No matching notes' : state.favorite ? 'No favorites yet'
        : state.topicView ? 'No labeled captures yet' : 'Nothing captured here yet';
    const shortcut = refs['frame-key'].textContent;
    const instructions = shortcut === 'Unassigned' ? 'Press Shift+S on the video page or use the ScreenNotes toolbar button.'
      : `Press Shift+S on the video page or use Chrome’s ${shortcut} shortcut.`;
    const description = storageError || (filtered ? 'Try a different search or clear your filters.'
      : state.favorite ? 'Star a capture to keep it in this collection.'
        : state.folder ? 'Choose this folder when saving a capture or editing a note.'
          : state.review ? 'Use Review later on a capture to add it to this queue.'
        : state.topicView ? 'Add a topic label when saving a capture, or edit a saved note to give it a label.'
          : `Open a YouTube lecture. ${instructions}`);
    const actions = node('div', { class: 'empty-actions' });
    if (!filtered && !state.favorite && !state.topicView && !state.folder && !state.review && !storageError) {
      actions.append(node('a', { class: 'button primary', href: 'https://www.youtube.com/', target: '_blank', rel: 'noopener' }, 'Open YouTube ↗'));
      if (!state.demo && !library.length) {
        const sample = node('button', { type: 'button' }, 'Explore sample notes');
        sample.addEventListener('click', () => setDemo(true));
        actions.append(sample);
      }
    }
    refs.results.append(node('section', { class: 'empty' }, node('img', { src: '../assets/icon128.png', alt: '' }),
      node('h2', {}, heading), node('p', {}, description), actions));
    return;
  }

  const pending = new WeakMap();
  const demo = state.demo;
  const preview = state.layout !== 'study';
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      const note = pending.get(entry.target);
      if (!note) continue;
      loadPicture(entry.target, note, demo, preview);
    }
  }, { rootMargin: '400px' });
  previewObserver = observer;
  let remaining = state.limit;
  for (const [key, notes] of groups) {
    if (remaining <= 0) break;
    const grid = node('div', { class: 'note-grid', 'data-layout': state.layout, 'data-size': state.size });
    for (const note of notes.slice(0, remaining)) {
      const { card, img } = makeCard(note);
      grid.append(card);
      pending.set(img, note);
      observer.observe(img);
    }
    remaining -= notes.length;
    if (state.group === 'none') refs.results.append(grid);
    else {
      const label = state.group === 'playlist' ? playlists.get(key)?.title || 'Standalone videos'
        : state.group === 'topic' ? notes[0].topicName || 'Unlabeled'
          : state.group === 'board' ? boardNames.get(key) || 'Single captures'
            : state.group === 'folder' ? notes[0].folderName || 'No folder' : notes[0].videoTitle;
      refs.results.append(node('section', { class: 'group' }, node('h2', {}, label), grid));
    }
  }
}

async function loadPicture(img, note, demo, preview) {
  try {
    const source = await (demo ? sampleImage(note) : readImage(note.id, preview));
    if (!img.isConnected) return;
    if (!source) throw new Error('The image is missing.');
    const blob = await markedImage(source, note.marks);
    if (!img.isConnected) return;
    const url = URL.createObjectURL(blob);
    loadUrls.push(url);
    img.src = url;
  } catch {
    if (img.isConnected) img.replaceWith(node('span', { class: 'image-error' }, 'Image unavailable'));
  }
}

function tagButtons(note) {
  return note.tags.map(tag => {
    const button = node('button', { class: 'tag', type: 'button', 'aria-label': `Filter by tag ${tag}` }, tag);
    button.addEventListener('click', () => {
      if (refs.viewer.open) refs.viewer.close();
      state.tag = tag.toLowerCase();
      redraw();
      refs.tag.focus();
    });
    return button;
  });
}

function topicChip(note) {
  if (!note.topicName) return '';
  const button = node('button', { class: 'topic-chip', type: 'button',
    'aria-label': `Filter by topic label ${note.topicName}` }, note.topicName);
  const color = topicPalette.get(note.topicId);
  if (color) button.style.setProperty('--topic-color', color);
  button.addEventListener('click', () => selectTopic(`topic:${note.topicId}`));
  return button;
}

function selectBoard(note) {
  if (refs.viewer.open) refs.viewer.close();
  state.board = note.boardId;
  applySetting('sort', 'timestamp', false);
  redraw();
  refs['page-title'].focus({ preventScroll: true });
}

function boardChip(note) {
  if (!note.boardId) return '';
  const button = node('button', { class: 'tag', type: 'button' }, 'Board series');
  button.addEventListener('click', () => selectBoard(note));
  return button;
}

function makeCard(note) {
  const name = title(note);
  const img = node('img', { alt: '', decoding: 'async' });
  const picture = node('button', { type: 'button', class: 'picture', 'aria-label': `View ${name}` },
    img, node('span', { class: 'stamp' }, `#${note.serial} · ${formatTime(note.time)}`));
  picture.addEventListener('click', () => openViewer(note.id));
  const favorite = node('button', { class: 'favorite', type: 'button', 'data-note-id': note.id,
    'aria-label': `Favorite ${name}`, 'aria-pressed': String(note.favorite) }, note.favorite ? '★' : '☆');
  favorite.addEventListener('click', async () => {
    favorite.disabled = true;
    try {
      if (state.demo) sampleNotes = sampleNotes.map(item => item.id === note.id ? { ...item, favorite: !item.favorite } : item);
      else await updateNote(note.id, { favorite: !note.favorite });
      await refresh();
      ($(`[data-note-id="${CSS.escape(note.id)}"]`) || refs['page-title']).focus({ preventScroll: true });
    } catch (error) {
      favorite.disabled = false;
      flash(error.message);
    }
  });
  const content = node('div', { class: 'card-content' }, node('h3', {}, name),
    topicChip(note),
    note.body ? node('p', { class: 'card-body' }, note.body) : '',
    node('div', { class: 'tags' }, boardChip(note), note.review ? node('span', { class: 'tag' }, 'To review') : '',
      ...tagButtons(note)));
  return { card: node('article', { class: 'card' }, picture, favorite, content), img };
}

function viewerError(message = '') {
  refs['viewer-error'].textContent = message;
  refs['viewer-error'].hidden = !message;
}

function clearViewerImage() {
  leavingFrame?.remove();
  leavingFrame = undefined;
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = undefined;
  viewerBlob = displayBlob = undefined;
  frameSize = undefined;
  for (const animation of refs['full-image'].getAnimations()) animation.cancel();
  refs['full-image'].removeAttribute('src');
  refs.download.disabled = true;
  updateViewerNotes();
}

function updateViewerNotes() {
  const figure = refs['frame-canvas'];
  const fit = frameSize && fittedFrame(figure.clientWidth, figure.clientHeight, frameSize.width, frameSize.height);
  const { area, size } = notesPlacement(fit);
  const controlsLocked = recallHidden || !refs['mark-tools'].hidden;
  const visible = !controlsLocked && (notesOverride ?? (area !== 'overlay'));
  const toggle = refs['viewer-notes'];
  if (!visible && refs['viewer-details'].contains(document.activeElement) && !controlsLocked) toggle.focus();
  refs['viewer-details'].hidden = !visible;
  refs.viewer.dataset.detailsArea = visible ? area : 'none';
  refs.viewer.style.setProperty('--details-space', `${size}px`);
  toggle.disabled = controlsLocked;
  toggle.setAttribute('aria-expanded', String(visible));
  refs['viewer-notes-label'].textContent = visible ? 'Hide notes' : 'Notes & tools';
}

function toggleViewerNotes() {
  if (refs['viewer-notes'].disabled) return;
  notesOverride = refs['viewer-details'].hidden;
  updateViewerNotes();
}

function viewerRows() {
  if (revisionQueue) return revisionQueue;
  return quizMode ? rows.filter(note => note.prompt) : rows;
}

function openViewer(id, recall = false, revise = false, restore = false) {
  revisionQueue = revise ? sortNotes(filterNotes(state.demo ? sampleNotes : library, { playlist: state.playlist, video: state.video }), 'timestamp') : null;
  const route = { [historyKey]: navigationSnapshot(), depth: history.state?.depth || 0 };
  if (!restore) {
    history.replaceState(route, '');
    history.pushState({ ...route, photo: { id, recall, revise } }, '');
  }
  openId = id;
  quizMode = recall;
  notesOverride = revise ? false : undefined;
  refs.advance.hidden = !revise;
  refs.viewer.showModal();
  if (document.fullscreenEnabled && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  showViewer();
}

function showRecall(hidden) {
  const note = viewerRows().find(item => item.id === openId);
  recallHidden = hidden && Boolean(note?.prompt);
  refs.viewer.classList.toggle('recalling', recallHidden);
  refs['recall-card'].hidden = !recallHidden;
  refs['recall-question'].textContent = note?.prompt || '';
  updateViewerNotes();
  if (revisionQueue) {
    refs.advance.textContent = (recallHidden ? 'Reveal frame' : openId === revisionQueue.at(-1)?.id ? 'Finish revision' : 'Next capture') + '  ↵';
    refs.advance.focus({ preventScroll: true });
  } else if (recallHidden) refs.reveal.focus();
}

async function presentFrame(blob, marks, version, direction = 0) {
  const display = await markedImage(blob, marks);
  if (version !== viewerVersion || !refs.viewer.open) return;
  const url = URL.createObjectURL(display);
  const decoded = new Image();
  decoded.src = url;
  try { await decoded.decode(); }
  catch (error) { URL.revokeObjectURL(url); throw error; }
  if (version !== viewerVersion || !refs.viewer.open) { URL.revokeObjectURL(url); return; }
  const frame = refs['full-image'];
  const previous = viewerUrl;
  const moving = previous && direction && !recallHidden
    && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  leavingFrame?.remove();
  if (moving) {
    const outgoing = node('img', { class: 'sliding-out', src: previous, alt: '', 'aria-hidden': 'true' });
    leavingFrame = outgoing;
    frame.before(outgoing);
    const motion = { duration: 240, easing: 'cubic-bezier(.22,.72,.2,1)' };
    outgoing.animate([{ transform: 'translateX(0)', opacity: 1 },
      { transform: `translateX(${-24 * direction}%)`, opacity: 0 }], motion).finished
      .catch(() => {}).finally(() => { outgoing.remove(); URL.revokeObjectURL(previous); });
    for (const animation of frame.getAnimations()) animation.cancel();
    frame.animate([{ transform: `translateX(${24 * direction}%)`, opacity: 0 },
      { transform: 'translateX(0)', opacity: 1 }], motion);
  } else if (previous) URL.revokeObjectURL(previous);
  viewerBlob = blob;
  displayBlob = display;
  viewerUrl = url;
  frame.src = url;
  frameSize = { width: decoded.naturalWidth, height: decoded.naturalHeight };
  updateViewerNotes();
  refs.download.disabled = false;
  refs['download-original'].hidden = !marks?.length;
  refs['mark-start'].disabled = Boolean(activeRevision);
}

function renderVersions(versions) {
  refs['version-list'].hidden = versions.length === 0;
  refs['version-count'].textContent = String(versions.length);
  refs.versions.replaceChildren(...versions.map((item, index) => {
    const button = node('button', { type: 'button' }, `Earlier frame ${index + 1} · ${formatTime(item.time)}`);
    button.addEventListener('click', async () => {
      if (viewerBusy || !refs['mark-tools'].hidden) return;
      activeRevision = item;
      showRecall(false);
      refs['version-label'].textContent = `Earlier frame · ${formatTime(item.time)}`;
      refs['version-actions'].hidden = false;
      refs['mark-start'].disabled = true;
      refs.download.disabled = true;
      try { await presentFrame(item.image, item.marks, ++viewerVersion); }
      catch (error) { viewerError(error.message); }
    });
    return button;
  }));
}

function showStudyNote(container, text) {
  const heading = /^(#{1,6}) (.+)$/;
  const point = /^( *)(?:(\d+)\. |(-) )(.+)$/;
  const lines = text.split('\n');
  if (!lines.some(line => heading.test(line) || point.test(line))) {
    container.textContent = text;
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const line of lines) {
    const title = heading.exec(line);
    const item = point.exec(line);
    if (title) {
      fragment.append(node('div', { class: 'dictated-heading', role: 'heading',
        'aria-level': String(title[1].length + 3) }, title[2]));
    } else if (item) {
      const block = node('div', { class: 'dictated-point' },
        node('span', {}, item[2] ? item[2] + '.' : '•'), node('span', {}, item[4]));
      block.style.setProperty('--point-depth', String(Math.min(8, Math.floor(item[1].length / 2))));
      fragment.append(block);
    } else {
      fragment.append(node('div', {}, line || '\u00a0'));
    }
  }
  container.replaceChildren(fragment);
}

async function showViewer(direction = 0) {
  const version = ++viewerVersion;
  const scope = viewerRows();
  const index = scope.findIndex(note => note.id === openId);
  const note = scope[index];
  if (!note) { refs.viewer.close(); return; }
  if (history.state?.photo) history.replaceState({ ...history.state, photo: { ...history.state.photo, id: openId } }, '');
  if (!direction || quizMode || revisionQueue) clearViewerImage();
  editor.reset();
  refs.viewer.classList.remove('marking');
  refs['mark-tools'].hidden = true;
  updateViewerNotes();
  refs['mark-start'].disabled = refs.download.disabled = true;
  activeRevision = undefined;
  refs['version-list'].hidden = refs['version-actions'].hidden = true;
  refs['version-list'].open = false;
  viewerError();
  refs.edit.hidden = refs.delete.hidden = true;
  refs['viewer-count'].textContent = `${index + 1} / ${scope.length}`;
  refs['viewer-title'].textContent = title(note);
  refs['viewer-source'].textContent = [`#${note.serial}`, note.videoTitle, formatTime(note.time),
    playlistTitles.get(note.playlistId) || (note.playlistTitle && ![note.playlistId, 'Playlist ' + note.playlistId].includes(note.playlistTitle) ? note.playlistTitle : ''), note.folderName].filter(Boolean).join(' · ');
  showStudyNote(refs['viewer-body'], note.body);
  refs['viewer-note'].hidden = !note.body;
  refs['viewer-topic'].replaceChildren(topicChip(note));
  refs['viewer-board'].hidden = !note.boardId;
  refs['viewer-board'].replaceChildren(boardChip(note));
  refs['viewer-tags'].replaceChildren(...tagButtons(note));
  refs.previous.disabled = index === 0;
  refs.next.disabled = index === scope.length - 1;
  refs.watch.hidden = refs['edit-start'].hidden = refs['delete-start'].hidden = state.demo;
  refs['mark-start'].hidden = refs['review-toggle'].hidden = state.demo;
  refs['review-toggle'].textContent = note.review ? 'Mark reviewed' : 'Review later';
  refs['recall-toggle'].hidden = !note.prompt;
  if (!state.demo) refs.watch.href = watchUrl(note);
  showRecall(quizMode || Boolean(revisionQueue));
  try {
    const [blob, versions] = await Promise.all([
      state.demo ? sampleImage(note) : readImage(note.id),
      state.demo ? [] : readRevisions(note.id)
    ]);
    if (version !== viewerVersion || !refs.viewer.open) return;
    if (!blob) throw new Error('The saved image is unavailable.');
    renderVersions(versions);
    await presentFrame(blob, note.marks, version, direction);
  } catch (error) {
    if (version === viewerVersion) viewerError(error.message);
  }
}

function stepViewer(delta) {
  if (viewerBusy || !refs.edit.hidden || !refs.delete.hidden || !refs['mark-tools'].hidden) return;
  const scope = viewerRows();
  const index = scope.findIndex(note => note.id === openId);
  const next = scope[index + delta];
  if (next) {
    if (index + delta === 0 && document.activeElement === refs.previous) refs.next.focus();
    if (index + delta === scope.length - 1 && document.activeElement === refs.next) refs.previous.focus();
    openId = next.id;
    showViewer(delta);
  }
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = node('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function editViewer(action, successMessage, control) {
  if (viewerBusy) return;
  viewerBusy = true;
  viewerError();
  const id = openId;
  const form = refs.edit.hidden ? refs.delete : refs.edit;
  const submit = control || form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await action(id);
    await refresh();
    await showViewer();
    flash(successMessage);
    chrome.runtime.sendMessage({ type: 'library-updated' }).catch(() => {});
  } catch (error) {
    viewerError(error.message);
  } finally {
    viewerBusy = false;
    submit.disabled = false;
  }
}

function applySetting(key, value, persist = true) {
  state[key] = value;
  if (persist) {
    settings[key] = value;
    try { localStorage.setItem(preferenceKey, JSON.stringify(settings)); } catch { /* Keep settings for this tab. */ }
  }
}

function setDemo(value) {
  const before = navigationSnapshot();
  Object.assign(state, { demo: value, query: '', playlist: '', video: '', tag: '', topic: '', topicView: false,
    favorite: false, review: false, folder: '', board: '', lectureFolders: true, sort: settings.sort, group: settings.group });
  refs.search.value = '';
  rememberNavigation(before);
  redraw();
  refs['page-title'].focus({ preventScroll: true });
}

async function refresh() {
  const version = ++refreshVersion;
  try {
    const data = await listLibrary();
    if (version !== refreshVersion) return;
    topics = data.topics.sort((a, b) => byName(a.name, b.name));
    folders = data.folders.sort((a, b) => byName(a.name, b.name));
    const names = new Map(topics.map(topic => [topic.id, topic.name]));
    const folderNames = new Map(folders.map(folder => [folder.id, folder.name]));
    library = data.notes.map(note => ({ ...note, topicName: names.get(note.topicId) || '',
      folderName: folderNames.get(note.folderId) || '' }));
    refs['edit-topics'].replaceChildren(...topics.map(topic => node('option', { value: topic.name })));
    refs['edit-folders'].replaceChildren(...folders.map(folder => node('option', { value: folder.name })));
    storageError = '';
  } catch (error) {
    if (version !== refreshVersion) return;
    storageError = error.message || 'Try reopening the library.';
    flash(storageError);
  }
  const restorePhoto = !libraryReady && history.state?.photo;
  if (revisionQueue && !state.demo) {
    const live = new Map(library.map(note => [note.id, note]));
    revisionQueue = revisionQueue.map(note => live.get(note.id)).filter(Boolean);
  }
  libraryReady = true;
  render();
  if (restorePhoto && (state.demo ? sampleNotes : library).some(n => n.id === restorePhoto.id)) {
    openViewer(restorePhoto.id, restorePhoto.recall, restorePhoto.revise, true);
  }
  if (refs['topic-manager'].open) renderTopicManager();
  if (refs['folder-manager'].open) renderFolderManager();
}

function renderTopicManager() {
  const counts = new Map(topicOptions(library).map(topic => [topic.id, topic.count]));
  refs['manage-list'].replaceChildren(...topics.map(topic => {
    const button = node('button', { type: 'button', 'data-remove-topic': topic.id,
      'aria-label': `Delete topic label ${topic.name}` }, 'Delete');
    button.addEventListener('click', () => {
      pendingTopic = topic;
      refs['remove-description'].textContent = `Delete “${topic.name}”? Its screenshots and study notes will be kept.`;
      refs['remove-topic'].hidden = false;
      refs['remove-cancel'].focus();
    });
    return node('div', { class: 'manage-row' },
      node('p', {}, topic.name, node('small', {}, noun(counts.get(topic.id) || 0, 'capture'))), button);
  }));
  if (!topics.length) refs['manage-list'].append(node('p', {}, 'No topic labels saved yet.'));
}

function renderFolderManager() {
  refs['folder-list'].replaceChildren(...folders.map(folder => {
    const button = node('button', { type: 'button', 'data-remove-folder': folder.id,
      'aria-label': `Remove folder ${folder.name}` }, 'Remove');
    button.addEventListener('click', () => {
      pendingFolder = folder;
      refs['folder-removal'].textContent = `Remove “${folder.name}”? Its screenshots will remain in your library.`;
      refs['remove-folder'].hidden = false;
      refs['folder-cancel'].focus();
    });
    return node('div', { class: 'manage-row' }, node('p', {}, folder.name), button);
  }));
}

async function transfer(job) {
  if (transferBusy) return;
  transferBusy = true;
  for (const id of ['backup', 'import', 'print']) refs[id].disabled = true;
  refs['transfer-status'].textContent = 'Working…';
  try { refs['transfer-status'].textContent = await job(); }
  catch (error) { refs['transfer-status'].textContent = error.message; }
  finally {
    transferBusy = false;
    refs.backup.disabled = refs.import.disabled = false;
    refs.print.disabled = !rows.length;
  }
}

async function backup() {
  const snapshot = await backupSnapshot();
  const images = new Map(snapshot.images.map(item => [item.id, item.blob]));
  const histories = new Map();
  for (const version of snapshot.versions) {
    if (!histories.has(version.captureId)) histories.set(version.captureId, []);
    histories.get(version.captureId).push(version);
  }
  const entries = [];
  for (const note of snapshot.notes) {
    const image = images.get(note.id);
    if (!image) continue;
    const versions = [];
    for (const version of histories.get(note.id) || []) {
      versions.push({ time: version.time, kind: version.kind, marks: version.marks, updatedAt: version.updatedAt,
        image: await asDataUrl(version.image) });
    }
    entries.push({ note, image: await asDataUrl(image), versions });
  }
  if (!entries.length && !snapshot.topics.length && !snapshot.folders.length) return 'There are no saved notes, labels, or folders to back up.';
  const data = { format: BACKUP_FORMAT, version: 3, exportedAt: new Date().toISOString(), entries,
    topics: snapshot.topics.map(topic => topic.name), lastTopicId: snapshot.lastTopicId,
    folders: snapshot.folders.map(folder => folder.name) };
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }),
    `screennotes-${new Date().toISOString().slice(0, 10)}.json`);
  return `Backup downloaded with ${noun(entries.length, 'note')}.`;
}

async function restore(file) {
  const data = JSON.parse(await file.text());
  if (data?.format !== BACKUP_FORMAT || ![1, 2, 3].includes(data.version) || !Array.isArray(data.entries)
    || (data.version >= 2 && !Array.isArray(data.topics)) || (data.version === 3 && !Array.isArray(data.folders))) {
    throw new Error('Choose a ScreenNotes backup.');
  }
  const names = data.version >= 2 ? data.topics.map(topicName) : [];
  const folderNames = data.version === 3 ? data.folders.map(topicName) : [];
  const known = new Set(names.map(topicId));
  const knownFolders = new Set(folderNames.map(topicId));
  if (known.has('') || knownFolders.has('') || (data.lastTopicId && !known.has(data.lastTopicId))) {
    throw new Error('The backup contains invalid topic labels or folders.');
  }
  const entries = [];
  const seen = new Set();
  for (const item of data.entries) {
    const note = normalizeNote(item?.note);
    if (note.topicId && !known.has(note.topicId)) throw new Error('A note in this backup refers to a missing topic label.');
    if (note.folderId && !knownFolders.has(note.folderId)) throw new Error('A note in this backup refers to a missing folder.');
    if (seen.has(note.id)) throw new Error('The backup contains duplicate note IDs.');
    seen.add(note.id);
    const image = imageBlob(item.image);
    const versions = [];
    for (const previous of data.version === 3 && Array.isArray(item.versions) ? item.versions : []) {
      if (!previous || !Number.isFinite(previous.time) || previous.time < 0 || !Number.isFinite(previous.updatedAt)) {
        throw new Error('The backup contains an invalid frame history.');
      }
      const blob = imageBlob(previous.image);
      versions.push({ time: previous.time, updatedAt: previous.updatedAt, kind: previous.kind === 'snip' ? 'snip' : 'frame',
        marks: normalizeMarks(previous.marks), image: blob, preview: await makePreview(blob) });
    }
    entries.push({ note, image, preview: await makePreview(image), versions });
  }
  const added = await addNotes(entries, { ignoreExisting: true, topics: names, lastTopicId: data.lastTopicId, folders: folderNames });
  if (state.demo) setDemo(false);
  await refresh();
  chrome.runtime.sendMessage({ type: 'library-updated' }).catch(() => {});
  const kept = entries.length - added;
  return `Imported ${noun(added, 'note')}. Kept ${kept} existing ${kept === 1 ? 'note' : 'notes'}.`;
}

function cleanPrint() {
  refs.printout.replaceChildren();
  for (const url of printUrls) URL.revokeObjectURL(url);
  printUrls = [];
}

async function printView() {
  cleanPrint();
  const selected = [...rows];
  const demo = state.demo;
  refs.printout.append(node('h1', {}, refs['page-title'].textContent + ' · ScreenNotes'));
  try {
    for (const note of selected) {
      const source = await (demo ? sampleImage(note) : readImage(note.id, true));
      const article = node('article', {}, node('h2', {}, title(note)),
        node('p', {}, `#${note.serial} · ${note.videoTitle} · ${formatTime(note.time)}`));
      if (source) {
        const blob = await markedImage(source, note.marks);
        const url = URL.createObjectURL(blob);
        printUrls.push(url);
        const img = node('img', { src: url, alt: 'Captured video frame' });
        article.append(img);
        await img.decode();
      }
      if (note.body) {
        const studyNote = node('div', { class: 'printed-study-note' });
        showStudyNote(studyNote, note.body);
        article.append(studyNote);
      }
      if (note.topicName) article.append(node('p', {}, `Topic · ${note.topicName}`));
      if (note.tags.length) article.append(node('p', {}, note.tags.join(' · ')));
      if (!demo) article.append(node('a', { href: watchUrl(note) }, 'Open at timestamp'));
      refs.printout.append(article);
    }
    window.print();
    return 'Print view prepared.';
  } catch (error) {
    cleanPrint();
    throw error;
  }
}

refs['page-title'].tabIndex = -1;
refs['filter-toggle'].addEventListener('click', () => {
  const open = refs['gallery-controls'].hidden;
  refs['gallery-controls'].hidden = !open;
  refs['filter-toggle'].setAttribute('aria-expanded', String(open));
});
refs.search.addEventListener('input', () => { state.query = refs.search.value; redraw(); });
refs.video.addEventListener('change', () => { state.chapter = null; state.video = refs.video.value; redraw(); });
refs.tag.addEventListener('change', () => { state.tag = refs.tag.value; redraw(); });
for (const key of ['size', 'sort', 'group']) refs[key].addEventListener('change', () => {
  applySetting(key, refs[key].value);
  redraw();
});
for (const button of $$('button[data-layout]')) button.addEventListener('click', () => {
  applySetting('layout', button.dataset.layout);
  redraw();
});
refs.reset.addEventListener('click', () => {
  state.chapter = null;
  state.tag = state.query = refs.search.value = '';
  if (!state.lectureFolders) state.video = '';
  state.board = '';
  state.topic = state.topicView ? 'labeled' : '';
  redraw();
  refs.search.focus();
});
refs.more.addEventListener('click', () => {
  const previous = state.limit;
  state.limit += pageSize;
  render();
  $$('.picture')[previous]?.focus();
});
refs.demo.addEventListener('click', () => setDemo(true));
refs['leave-demo'].addEventListener('click', () => setDemo(false));
refs.shortcuts.addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
for (const button of $$('[data-close]')) button.addEventListener('click', () => {
  if (!viewerBusy && !transferBusy && !removingTopic && !folderBusy) refs[button.dataset.close].close();
});
refs['folders-open'].addEventListener('click', () => {
  refs['folder-name'].value = refs['folder-status'].textContent = '';
  refs['remove-folder'].hidden = true;
  renderFolderManager();
  refs['folder-manager'].showModal();
});
refs['folder-manager'].addEventListener('cancel', event => { if (folderBusy) event.preventDefault(); });
refs['create-folder'].addEventListener('submit', async event => {
  event.preventDefault();
  if (folderBusy) return;
  folderBusy = true;
  try {
    const id = await createFolder(refs['folder-name'].value);
    if (!id) throw new Error('Enter a folder name.');
    refs['folder-name'].value = '';
    await refresh();
    refs['folder-status'].textContent = 'Folder ready. Choose it when saving or editing a capture.';
    chrome.runtime.sendMessage({ type: 'library-updated' }).catch(() => {});
  } catch (error) { refs['folder-status'].textContent = error.message; }
  finally { folderBusy = false; }
});
refs['folder-cancel'].addEventListener('click', () => {
  if (!folderBusy) refs['remove-folder'].hidden = true;
});
refs['remove-folder'].addEventListener('submit', async event => {
  event.preventDefault();
  if (!pendingFolder || folderBusy) return;
  folderBusy = true;
  try {
    await deleteFolder(pendingFolder.id);
    refs['remove-folder'].hidden = true;
    await refresh();
    refs['folder-status'].textContent = 'Folder removed. Its screenshots are still in your library.';
    chrome.runtime.sendMessage({ type: 'library-updated' }).catch(() => {});
  } catch (error) { refs['folder-status'].textContent = error.message; }
  finally { folderBusy = false; }
});
refs['manage-topics'].addEventListener('click', () => {
  refs['remove-topic'].hidden = true;
  refs['manage-status'].textContent = '';
  renderTopicManager();
  refs['topic-manager'].showModal();
});
refs['topic-manager'].addEventListener('cancel', event => { if (removingTopic) event.preventDefault(); });
refs['remove-cancel'].addEventListener('click', () => {
  if (removingTopic) return;
  refs['remove-topic'].hidden = true;
  $$(`[data-remove-topic]`).find(button => button.dataset.removeTopic === pendingTopic?.id)?.focus();
});
refs['remove-topic'].addEventListener('submit', async event => {
  event.preventDefault();
  if (removingTopic || !pendingTopic) return;
  removingTopic = refs['remove-submit'].disabled = true;
  try {
    const count = await deleteTopic(pendingTopic.id);
    refs['remove-topic'].hidden = true;
    refs['manage-status'].textContent = `Label deleted. Kept ${noun(count, 'capture')}.`;
    await refresh();
    refs['topic-manager'].querySelector('[data-close]').focus();
    chrome.runtime.sendMessage({ type: 'library-updated' }).catch(() => {});
  } catch (error) {
    refs['manage-status'].textContent = error.message;
  } finally {
    removingTopic = refs['remove-submit'].disabled = false;
  }
});
refs.viewer.addEventListener('close', () => {
  if (refs.viewer.open) return;
  revisionQueue = null;
  if (history.state?.photo) {
    returningFromViewer = true;
    history.back();
  }
  ++viewerVersion;
  editor.reset();
  clearViewerImage();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
refs.viewer.addEventListener('cancel', event => { if (viewerBusy || document.fullscreenElement) {
    event.preventDefault();
    if (!viewerBusy) document.exitFullscreen().catch(() => {});
  } });
new ResizeObserver(() => { if (refs.viewer.open) updateViewerNotes(); }).observe(refs['frame-canvas']);
refs['viewer-notes'].addEventListener('click', toggleViewerNotes);
refs.fullscreen.addEventListener('click', () => {
  const transition = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  transition.catch(() => viewerError('Browser full screen is unavailable in this window.'));
});
document.addEventListener('fullscreenchange', () => {
  refs.fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
});
refs.previous.addEventListener('click', () => stepViewer(-1));
refs.next.addEventListener('click', () => stepViewer(1));
function downloadViewer(blob) {
  const note = viewerRows().find(item => item.id === openId);
  if (!blob || !note) return;
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type] || 'webp';
  download(blob, `screennotes-${note.videoId}-${note.serial}-${Math.floor(activeRevision?.time ?? note.time)}s.${extension}`);
}
refs.download.addEventListener('click', () => downloadViewer(displayBlob));
refs['download-original'].addEventListener('click', () => downloadViewer(viewerBlob));
refs['version-back'].addEventListener('click', () => showViewer());
refs['version-restore'].addEventListener('click', () => {
  const version = activeRevision;
  if (version) editViewer(id => restoreRevision(id, version.id), 'Frame restored. The newer frame is in history.', refs['version-restore']);
});
refs.revise.addEventListener('click', () => {
  const first = sortNotes(filterNotes(state.demo ? sampleNotes : library, { playlist: state.playlist, video: state.video }), 'timestamp')[0];
  if (first) openViewer(first.id, false, true);
});
refs.advance.addEventListener('click', () => {
  if (viewerBusy || !refs.edit.hidden || !refs.delete.hidden || !refs['mark-tools'].hidden) return;
  if (recallHidden) showRecall(false);
  else if (openId === revisionQueue?.at(-1)?.id) refs.viewer.close();
  else stepViewer(1);
});
refs.quiz.addEventListener('click', () => {
  const first = rows.find(note => note.prompt);
  if (first) openViewer(first.id, true);
});
refs['recall-toggle'].addEventListener('click', () => showRecall(true));
refs.reveal.addEventListener('click', () => {
  showRecall(false);
  (refs['viewer-details'].hidden ? refs['viewer-notes'] : refs['recall-toggle']).focus();
});
refs['review-toggle'].addEventListener('click', () => {
  const note = viewerRows().find(item => item.id === openId);
  if (!note) return;
  const scope = viewerRows();
  const index = scope.findIndex(item => item.id === note.id);
  const nextInQueue = state.review && note.review ? scope[index + 1] || scope[index - 1] : undefined;
  editViewer(async id => {
    await updateNote(id, { review: !note.review });
    if (nextInQueue) openId = nextInQueue.id;
  }, note.review ? 'Marked reviewed.' : 'Added to the review queue.', refs['review-toggle']);
});
refs['mark-start'].addEventListener('click', async () => {
  const note = viewerRows().find(item => item.id === openId);
  if (!note || !viewerBlob || activeRevision || viewerBusy) return;
  refs.edit.hidden = refs.delete.hidden = true;
  refs['mark-start'].disabled = true;
  try {
    if (!await editor.open(viewerBlob, note.marks)) return;
    refs['mark-tools'].hidden = false;
    refs.viewer.classList.add('marking');
    updateViewerNotes();
    refs['mark-tool'].focus();
  } catch (error) {
    refs['mark-start'].disabled = false;
    viewerError(error.message);
  }
});
refs['mark-cancel'].addEventListener('click', () => {
  if (viewerBusy) return;
  editor.reset();
  refs['mark-tools'].hidden = true;
  refs.viewer.classList.remove('marking');
  refs['mark-start'].disabled = false;
  updateViewerNotes();
  (refs['viewer-details'].hidden ? refs['viewer-notes'] : refs['mark-start']).focus();
});
refs['mark-tools'].addEventListener('submit', event => {
  event.preventDefault();
  editViewer(id => updateNote(id, { marks: editor.value() }), 'Markup saved.',
    refs['mark-tools'].querySelector('[type="submit"]'));
});
refs['edit-start'].addEventListener('click', () => {
  const note = viewerRows().find(item => item.id === openId);
  if (!note || viewerBusy || !refs['mark-tools'].hidden) return;
  refs.delete.hidden = true;
  refs['edit-topic'].value = note.topicName || '';
  refs['edit-label'].value = note.label;
  refs['edit-body'].value = note.body;
  refs['edit-prompt'].value = note.prompt || '';
  refs['edit-folder'].value = note.folderName || '';
  const related = library.filter(item => item.videoId === note.videoId && item.id !== note.id)
    .sort((a, b) => a.serial - b.serial);
  refs['link-board-wrap'].hidden = !related.length;
  replaceOptions(refs['link-board'], 'Keep current grouping',
    related.map(item => [item.id, `#${item.serial} · ${title(item)}`]), '');
  refs['unlink-wrap'].hidden = !note.boardId;
  refs['unlink-board'].checked = false;
  refs['edit-tags'].value = note.tags.join(', ');
  refs.edit.hidden = false;
  refs['edit-topic'].focus();
});
refs['edit-cancel'].addEventListener('click', () => { if (!viewerBusy) { refs.edit.hidden = true; refs['edit-start'].focus(); } });
refs.edit.addEventListener('submit', event => {
  event.preventDefault();
  editViewer(id => updateNote(id, { label: refs['edit-label'].value, topic: refs['edit-topic'].value, body: refs['edit-body'].value,
    prompt: refs['edit-prompt'].value, folder: refs['edit-folder'].value, unlinkBoard: refs['unlink-board'].checked,
    boardTarget: refs['link-board'].value,
    tags: refs['edit-tags'].value.split(',') }), 'Note updated.');
});
refs['delete-start'].addEventListener('click', () => {
  if (viewerBusy || !refs['mark-tools'].hidden) return;
  refs.edit.hidden = true;
  refs.delete.hidden = false;
  refs['delete-cancel'].focus();
});
refs['delete-cancel'].addEventListener('click', () => { if (!viewerBusy) { refs.delete.hidden = true; refs['delete-start'].focus(); } });
refs.delete.addEventListener('submit', event => {
  event.preventDefault();
  editViewer(deleteNote, 'Note deleted.');
});
refs['export-menu'].addEventListener('click', () => {
  refs['transfer-status'].textContent = '';
  refs.print.disabled = !rows.length;
  refs.transfer.showModal();
});
refs.transfer.addEventListener('cancel', event => { if (transferBusy) event.preventDefault(); });
refs.backup.addEventListener('click', () => transfer(backup));
refs.import.addEventListener('click', () => refs['import-file'].click());
refs['import-file'].addEventListener('change', () => {
  const [file] = refs['import-file'].files;
  refs['import-file'].value = '';
  if (file) transfer(() => restore(file));
});
refs.print.addEventListener('click', () => transfer(printView));
window.addEventListener('afterprint', cleanPrint);
document.addEventListener('keydown', event => {
  if (event.target.closest?.('input, select, textarea, [contenteditable]') || event.altKey || event.ctrlKey || event.metaKey) return;
  if (refs.viewer.open) {
    if (event.key === 'Escape' && document.fullscreenElement) {
      event.preventDefault();
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (event.key.toLowerCase() === 'f' && !event.repeat) {
      event.preventDefault();
      refs.fullscreen.click();
      return;
    }
    if (revisionQueue && event.key === 'Enter' && (event.target === refs.advance || event.target === refs.viewer
      || event.target === document.body || event.target === refs.reveal)) {
      event.preventDefault();
      if (!event.repeat) refs.advance.click();
      return;
    }
    if (event.key.toLowerCase() === 'q' && !event.repeat && !event.isComposing && !refs['viewer-notes'].disabled) {
      event.preventDefault();
      toggleViewerNotes();
    }
    if (event.key === 'ArrowLeft') stepViewer(-1);
    if (event.key === 'ArrowRight') stepViewer(1);
  } else if (event.key === '/' && !refs.transfer.open && !refs['topic-manager'].open && !refs['folder-manager'].open) {
    event.preventDefault();
    refs.search.focus();
  }
});
chrome.runtime.onMessage.addListener(message => {
  if (['notes-changed', 'library-updated'].includes(message.type)) refresh();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('popstate', event => {
  if (returningFromViewer) { returningFromViewer = false; return; }
  if (refs.viewer.open && !event.state?.photo) { refs.viewer.close(); return; }
  const saved = event.state?.[historyKey];
  if (!saved) return;
  Object.assign(state, saved);
  refs.search.value = state.query;
  if (libraryReady) redraw();
  if (event.state?.photo) {
    const { id, recall, revise } = event.state.photo;
    if ((state.demo ? sampleNotes : library).some(n => n.id === id)) openViewer(id, recall, revise, true);
    return;
  }
  refs['page-title'].focus({ preventScroll: true });
});

refresh();
chrome.commands.getAll().then(commands => {
  for (const command of commands) {
    const key = command.name === 'capture-frame' ? 'frame-key' : 'snip-key';
    refs[key].textContent = command.shortcut || 'Unassigned';
  }
  if (libraryReady && !library.length && !state.demo) render();
}).catch(() => {});
