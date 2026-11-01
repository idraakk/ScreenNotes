export const BACKUP_FORMAT = 'screennotes-backup';
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

export function formatTime(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const tail = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
}

export function watchUrl(note) {
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', note.videoId);
  if (note.playlistId) {
    url.searchParams.set('list', note.playlistId);
    if (note.playlistIndex) url.searchParams.set('index', note.playlistIndex);
  }
  url.searchParams.set('t', Math.floor(note.time));
  return url.href;
}

export function parseTags(value) {
  const unique = new Map();
  for (const item of value) {
    const tag = clean(item, 36).replace(/^#+/, '').trim();
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag);
    if (unique.size === 12) break;
  }
  return [...unique.values()];
}

function clean(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

export function topicName(value) {
  return typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 80).trimEnd() : '';
}

export function topicId(value) {
  return topicName(value).toLowerCase();
}

export function noteFields(input) {
  return {
    label: clean(input.label, 120),
    body: clean(input.body, 4000),
    tags: parseTags(Array.isArray(input.tags) ? input.tags : []),
    favorite: input.favorite === true,
    review: input.review === true,
    prompt: clean(input.prompt, 500)
  };
}

export function normalizeMarks(value) {
  const point = p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1);
  const marks = [];
  for (const item of Array.isArray(value) ? value.slice(0, 120) : []) {
    if (!item || !['text', 'pen', 'highlight'].includes(item.kind)) continue;
    const color = typeof item.color === 'string' && /^#[a-f0-9]{6}$/i.test(item.color) ? item.color : '#ffdb72';
    if (item.kind === 'text') {
      const text = clean(item.text, 160);
      if (text && point(item.at)) marks.push({ kind: 'text', color, text, at: item.at });
    } else {
      const points = Array.isArray(item.points) ? item.points.slice(0, 1500).filter(point) : [];
      if (points.length) marks.push({ kind: item.kind, color, points });
    }
  }
  return marks;
}

export function normalizeNote(input) {
  if (!input || typeof input.id !== 'string' || !/^[\w-]{1,80}$/.test(input.id)
    || typeof input.videoId !== 'string' || !/^[\w-]{11}$/.test(input.videoId)
    || !Number.isFinite(input.time) || input.time < 0
    || !Number.isFinite(input.createdAt) || input.createdAt < 0
    || input.createdAt > 8.64e15) {
    throw new Error('The note has invalid source information.');
  }

  const playlistId = typeof input.playlistId === 'string' && /^[\w-]{1,150}$/.test(input.playlistId)
    ? input.playlistId : '';
  return {
    id: input.id,
    ...noteFields(input),
    topicId: typeof input.topicId === 'string' && input.topicId.length <= 160 ? input.topicId : '',
    folderId: typeof input.folderId === 'string' && input.folderId.length <= 160 ? input.folderId : '',
    boardId: typeof input.boardId === 'string' && /^[\w-]{1,80}$/.test(input.boardId) ? input.boardId : '',
    serial: Number.isSafeInteger(input.serial) && input.serial > 0 && input.serial < 1_000_000_000 ? input.serial : null,
    marks: normalizeMarks(input.marks),
    updatedAt: Number.isFinite(input.updatedAt) ? input.updatedAt : input.createdAt,
    videoId: input.videoId,
    videoTitle: clean(input.videoTitle, 300) || 'YouTube video',
    channel: clean(input.channel, 180),
    playlistId,
    playlistTitle: playlistId ? clean(input.playlistTitle, 300) : '',
    playlistIndex: playlistId && Number.isSafeInteger(input.playlistIndex) && input.playlistIndex > 0
      ? input.playlistIndex : null,
    duration: Number.isFinite(input.duration) && input.duration > 0 ? input.duration : 0,
    chapters: (Array.isArray(input.chapters) ? input.chapters.slice(0, 500) : [])
      .filter(chapter => Number.isFinite(chapter?.time) && chapter.time >= 0 && chapter.time < input.duration && clean(chapter.title, 180))
      .map(chapter => ({ time: chapter.time, title: clean(chapter.title, 180) }))
      .sort((a, b) => a.time - b.time),
    time: input.time,
    createdAt: input.createdAt,
    kind: input.kind === 'snip' ? 'snip' : 'frame'
  };
}

export function filterNotes(notes, { playlist = '', video = '', favorite = false, review = false, folder = '', tag = '', topic = '', query = '' }) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return notes.filter(note => {
    if (playlist && (playlist === 'standalone' ? note.playlistId : note.playlistId !== playlist)) return false;
    if (video && note.videoId !== video) return false;
    if (favorite && !note.favorite) return false;
    if (review && !note.review) return false;
    if (folder && note.folderId !== folder) return false;
    if (topic === 'labeled' && !note.topicId) return false;
    if (topic === 'unlabeled' && note.topicId) return false;
    if (topic.startsWith('topic:') && note.topicId !== topic.slice(6)) return false;
    if (tag && !note.tags.some(item => item.toLowerCase() === tag.toLowerCase())) return false;
    const searchable = [note.label, note.body, note.prompt, note.folderName, note.topicName, note.videoTitle, note.playlistTitle, note.channel,
      note.serial ? `#${note.serial}` : '',
      ...note.tags, formatTime(note.time)].join(' ').toLowerCase();
    return terms.every(term => searchable.includes(term));
  });
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function sortNotes(notes, order) {
  const byDate = (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id);
  const byTime = (a, b) => a.time - b.time || byDate(a, b);
  const byVideo = (a, b) => collator.compare(a.videoTitle, b.videoTitle)
    || a.videoId.localeCompare(b.videoId) || byTime(a, b);

  if (order === 'playlist') {
    const playlists = new Map();
    for (const note of notes) {
      if (!playlists.has(note.playlistId)) playlists.set(note.playlistId, { title: '', positions: new Map() });
      const playlist = playlists.get(note.playlistId);
      if (note.playlistTitle) playlist.title = note.playlistTitle;
      if (note.playlistIndex) {
        const previous = playlist.positions.get(note.videoId) ?? Infinity;
        playlist.positions.set(note.videoId, Math.min(previous, note.playlistIndex));
      }
    }
    return [...notes].sort((a, b) => {
      const left = playlists.get(a.playlistId);
      const right = playlists.get(b.playlistId);
      if (!a.playlistId !== !b.playlistId) return a.playlistId ? -1 : 1;
      return collator.compare(left.title, right.title) || a.playlistId.localeCompare(b.playlistId)
        || (left.positions.get(a.videoId) ?? Infinity) - (right.positions.get(b.videoId) ?? Infinity)
        || byVideo(a, b);
    });
  }
  return [...notes].sort({
    oldest: byDate,
    newest: (a, b) => byDate(b, a),
    timestamp: byTime,
    serial: (a, b) => collator.compare(a.videoTitle, b.videoTitle)
      || a.videoId.localeCompare(b.videoId) || (a.serial || 0) - (b.serial || 0) || byDate(a, b),
    topic: (a, b) => Number(!a.topicId) - Number(!b.topicId)
      || collator.compare(a.topicName, b.topicName) || byVideo(a, b),
    video: byVideo
  }[order] || ((a, b) => byDate(b, a)));
}
