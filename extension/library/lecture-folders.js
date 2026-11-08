const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

function orderedVideos(videos) {
  const sorted = [...videos.values()].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity)
    || compare(a.title, b.title) || a.id.localeCompare(b.id));
  return sorted.map((video, index) => ({ ...video, number: index + 1 }));

}

export function lectureFolders(notes) {
  const playlists = new Map();
  const standalone = new Map();
  for (const note of [...notes].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))) {
    let collection = standalone;
    if (note.playlistId) {
