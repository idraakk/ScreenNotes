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
