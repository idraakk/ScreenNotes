import assert from 'node:assert/strict';
import test from 'node:test';
import { imageBlob } from '../extension/lib/images.js';
import { fittedFrame, notesPlacement } from '../extension/library/placement.js';
import { lectureFolders } from '../extension/library/lecture-folders.js';
import { parsePlaylistPage } from '../extension/library/youtube-covers.js';
import { filterNotes, formatTime, normalizeMarks, normalizeNote, parseTags, sortNotes, topicId, topicName, watchUrl } from '../extension/lib/model.js';

function note(changes = {}) {
  return normalizeNote({ id: 'first', videoId: 'firstvideo1', videoTitle: 'Lecture 10', time: 65.9,
    label: 'Velocity graph', body: 'Study the signed area', channel: 'Example teacher',
    playlistId: 'PL-course', playlistTitle: 'Physics Class 11', playlistIndex: 10,
    tags: ['Kinematics'], createdAt: 1000, ...changes });
}

test('formats playback time and builds links with playlist context', () => {
  const capture = note();
  assert.equal(formatTime(capture.time), '1:05');
  assert.equal(formatTime(3661), '1:01:01');
  assert.equal(formatTime(-50), '0:00');
  assert.equal(watchUrl(capture), 'https://www.youtube.com/watch?v=firstvideo1&list=PL-course&index=10&t=65');
  assert.equal(watchUrl(note({ playlistId: '' })), 'https://www.youtube.com/watch?v=firstvideo1&t=65');
});

test('normalizes note fields and rejects malformed backup source information', () => {
  assert.deepEqual(parseTags([' #Physics ', 'physics', 'EXAM', '', null]), ['Physics', 'EXAM']);
  assert.equal(note({ playlistIndex: -2 }).playlistIndex, null);
  assert.equal(note({ playlistId: 'https://bad.example' }).playlistId, '');
  assert.throws(() => note({ videoId: 'https://bad.example' }), /invalid source/);
  assert.throws(() => note({ time: Infinity }), /invalid source/);
  assert.throws(() => note({ createdAt: -1 }), /invalid source/);
});

test('combines scope, video, favorites, tags and search terms', () => {
  const a = note({ favorite: true });
  const b = note({ id: 'second', playlistId: 'PL-other' });
  const c = note({ id: 'third', playlistId: '', favorite: true });
  const data = [a, b, c];
  assert.deepEqual(filterNotes(data, { playlist: 'PL-course', video: a.videoId, favorite: true,
    tag: 'KINEMATICS', query: 'signed 1:05 physics' }), [a]);
  assert.deepEqual(filterNotes(data, { playlist: 'standalone', query: 'signed' }), [c]);
  assert.deepEqual(filterNotes(data, { query: 'missing' }), []);
});

test('playlist order keeps missing positions with their video and sorts frames by playback time', () => {
  const a = note();
  const b = note({ id: 'b', videoId: 'secondvid02', videoTitle: 'Lecture 2', playlistIndex: 2, time: 110 });
  const c = note({ id: 'c', videoId: b.videoId, videoTitle: b.videoTitle, playlistIndex: null, time: 3 });
  const d = note({ id: 'd', playlistId: '', time: 2, createdAt: 500 });
  assert.deepEqual(sortNotes([d, b, a, c], 'playlist').map(item => item.id), ['c', 'b', 'first', 'd']);
  assert.deepEqual(sortNotes([d, b, a, c], 'timestamp').map(item => item.id), ['d', 'c', 'first', 'b']);
  assert.deepEqual(sortNotes([d, b, a, c], 'oldest').map(item => item.id), ['d', 'b', 'c', 'first']);
});

test('import image accepts supported raster MIME only', async () => {
  const blob = imageBlob('data:image/webp;base64,AAAA');
  assert.equal(blob.type, 'image/webp');
  assert.equal(blob.size, 3);
  assert.throws(() => imageBlob('data:image/svg+xml;base64,AAAA'), /Unsupported/);
});

test('topic labels normalize for reuse and combine with other filters', () => {
  assert.equal(topicName('  Newton’s   Laws  '), 'Newton’s Laws');
  assert.equal(topicId(' MÔTION '), topicId('mo\u0302tion'));
  const a = note({ topicId: 'forces' });
  a.topicName = 'Forces';
  const b = { ...note({ id: 'limits', topicId: 'limits' }), topicName: 'Limits' };
  const c = note({ id: 'unlabeled' });
  assert.deepEqual(filterNotes([c, b, a], { playlist: a.playlistId, topic: 'topic:forces', query: 'forces signed' }), [a]);
  assert.deepEqual(filterNotes([c, b, a], { topic: 'labeled' }), [b, a]);
  assert.deepEqual(filterNotes([c, b, a], { topic: 'unlabeled' }), [c]);
  assert.deepEqual(sortNotes([c, b, a], 'topic'), [a, b, c]);
});

test('indexes captures by number and validates saved markup coordinates', () => {
  const early = note({ serial: 3, time: 105, folderId: 'exam', review: true, prompt: 'Explain the slope' });
  const later = note({ id: 'later', serial: 6, time: 12, folderId: 'exam' });
  assert.deepEqual(sortNotes([later, early], 'serial'), [early, later]);
  assert.deepEqual(filterNotes([later, early], { folder: 'exam', review: true, query: '#3 slope' }), [early]);
  assert.deepEqual(normalizeMarks([
    { kind: 'highlight', points: [[0.2, 0.8], [-0.1, 1]], color: '#0000ff' },
    { kind: 'text', at: [1, 0], text: ' board ', color: 'bad' },
    { kind: 'pen', points: [[2, 2]] }
  ]), [
    { kind: 'highlight', points: [[0.2, 0.8]], color: '#0000ff' },
    { kind: 'text', at: [1, 0], text: 'board', color: '#ffdb72' }
  ]);
});

test('fits photos before placing notes in the space the image leaves', () => {
  const wide = fittedFrame(1920, 1080, 640, 360);
  assert.deepEqual(wide, { width: 1920, height: 1080, side: 0, end: 0 });
  assert.equal(notesPlacement(wide).area, 'overlay');
  assert.deepEqual(notesPlacement(fittedFrame(1440, 900, 360, 720)), { area: 'right', size: 473 });
  assert.equal(notesPlacement(fittedFrame(900, 1400, 640, 360)).area, 'bottom');
  assert.equal(fittedFrame(0, 900, 640, 360), null);
});

test('lecture folders separate playlist captures and preserve video positions', () => {
  const ten = note();
  const two = note({ id: 'second', videoId: 'secondvid02', videoTitle: 'Lecture 2', playlistIndex: 2 });
  const unknown = note({ id: 'unknown', videoId: 'thirdvideo3', videoTitle: 'Lecture 3', playlistIndex: null });
  const standalone = note({ id: 'direct', playlistId: '', playlistIndex: null });
  const tree = lectureFolders([ten, two, unknown, standalone]);
  assert.equal(tree.playlists[0].number, 1);
  assert.equal(tree.playlists[0].cover.id, two.id);
  assert.deepEqual(tree.playlists[0].videos.map(video => [video.id, video.number]), [
    [two.videoId, 1], [ten.videoId, 2], [unknown.videoId, 3]
  ]);
  assert.equal(tree.standalone[0].cover.id, standalone.id);
});

test('uses YouTube playlist art and finds related playlist videos', () => {
  const thumb = 'https://yt3.googleusercontent.com/playlist-image';
  const page = {
    sidebar: { playlistSidebarRenderer: { items: [{ playlistSidebarPrimaryInfoRenderer: {
      thumbnailRenderer: { playlistCustomThumbnailRenderer: { thumbnail: { thumbnails: [
        { url: 'https://invalid.example/not-a-youtube-image', width: 1024 }, { url: thumb, width: 640 }
      ] } } }
    } }] } },
    header: { playlistHeaderRenderer: { playlistHeaderBanner: { heroPlaylistThumbnailRenderer: {
      thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/vi/firstvideo1/mqdefault.jpg' }] }
    } } } },
    contents: [{ playlistVideoRenderer: { videoId: 'firstvideo1' } },
      { playlistVideoRenderer: { videoId: 'secondvid02' } }, { playlistVideoRenderer: { videoId: 'firstvideo1' } }]
  };
  assert.deepEqual(parsePlaylistPage(`<script>var ytInitialData = ${JSON.stringify(page)};</script>`),
    { cover: thumb, videos: ['firstvideo1', 'secondvid02'], title: '' });
  assert.equal(parsePlaylistPage('<meta content="https://i.ytimg.com/image?a=1&amp;b=2" property="og:image">').cover,
    'https://i.ytimg.com/image?a=1&b=2');
  assert.equal(parsePlaylistPage('<meta property="og:image" content="https://unknown.example/no">').cover, '');
  assert.equal(parsePlaylistPage('<meta content="Motion &amp; Forces &#8211; Class 11" property="og:title">').title,
    'Motion & Forces – Class 11');
  assert.equal(parsePlaylistPage('<script>var ytInitialData = {"metadata":{"playlistMetadataRenderer":{"title":"Motion & Forces"}}}; boot();</script>').title,
    'Motion & Forces');
  assert.equal(lectureFolders([note({ playlistId: 'PL-example', playlistTitle: 'Playlist PL-example' })]).playlists[0].title,
    'Untitled playlist');
});

import { parseWatchChapters } from '../extension/library/youtube-chapters.js';

test('reads public automatic chapters and falls back to creator timestamps', () => {
  const videoId = 'physics0011';
  const details = { videoId, lengthSeconds: '90', shortDescription: '00:00 Intro\n00:25 Forces\n01:05 Review' };
  const player = '<script>var ytInitialPlayerResponse = ' + JSON.stringify({ videoDetails: details }) + ';</script>';
  const markersMap = [{ key: 'AUTO_CHAPTERS', value: { chapters: [0, 30000].map((time, i) => ({
    chapterRenderer: { timeRangeStartMillis: time, title: { simpleText: 'Part ' + i } }
  })) } }];
  const overlay = { decoratedPlayerBarRenderer: { decoratedPlayerBarRenderer: {
    playerBar: { multiMarkersPlayerBarRenderer: { markersMap } } } } };
  const initial = { playerOverlays: { playerOverlayRenderer: overlay } };
  assert.equal(parseWatchChapters(player, videoId).chapters[2].time, 65);
  assert.equal(parseWatchChapters(player + '<script>var ytInitialData = ' + JSON.stringify(initial)
    + ';</script>', videoId).chapters[1].time, 30);
  assert.throws(() => parseWatchChapters(player, 'another-id'));
});
