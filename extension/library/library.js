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
