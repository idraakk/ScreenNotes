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
      let playlist = playlists.get(note.playlistId);
      if (!playlist) {
        playlist = { id: note.playlistId, title: '', videos: new Map(), count: 0 };
        playlists.set(note.playlistId, playlist);
      }
      const savedTitle = note.playlistTitle?.trim();
      if (savedTitle && ![playlist.id, 'Playlist ' + playlist.id].includes(savedTitle)) playlist.title = savedTitle;
      playlist.count++;
      collection = playlist.videos;
    }
    const current = collection.get(note.videoId) || { id: note.videoId, cover: note, previews: [], position: null, count: 0 };
    current.title = note.videoTitle;
    if (note.playlistIndex) current.position = Math.min(current.position ?? Infinity, note.playlistIndex);
    current.count++;
    if (current.previews.length < 2) current.previews.push(note);
    collection.set(note.videoId, current);
  }
  return {
    playlists: [...playlists.values()]
      .map(item => ({ ...item, title: item.title || 'Untitled playlist', videos: orderedVideos(item.videos) }))
      .sort((a, b) => compare(a.title, b.title) || a.id.localeCompare(b.id))
      .map((item, index) => ({ ...item, number: index + 1, cover: item.videos[0].cover })),
    standalone: orderedVideos(standalone)
  };
}
