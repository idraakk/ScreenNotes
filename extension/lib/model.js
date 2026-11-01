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
