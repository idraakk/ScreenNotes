export function initialJson(html, variable) {
  const assignment = new RegExp('(?:\\b' + variable + '|window\\[["\\x27]' + variable
    + '["\\x27]\\])\\s*=\\s*(?=\\{)', 'i').exec(html);
  if (!assignment) return null;
  const start = assignment.index + assignment[0].length;
  let depth = 0;
  let quoted = false;
  for (let index = start; index < html.length; index++) {
    const char = html[index];
    if (quoted && char === '\\') { index++; continue; }
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if (char === '{') depth++;
    if (char === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, index + 1)); } catch { return null; }
    }
  }
  return null;
}

function findChapterMarkers(root) {
  const pending = [root];
  const markers = [];
  while (pending.length) {
    const entry = pending.pop();
    if (!entry || typeof entry !== 'object') continue;
    if (Array.isArray(entry.markersMap)) markers.push(...entry.markersMap);
    for (const child of Object.values(entry)) {
      if (child && typeof child === 'object') pending.push(child);
    }
  }
  return markers;
}

export function parseWatchChapters(html, videoId) {
  const details = initialJson(html, 'ytInitialPlayerResponse')?.videoDetails;
  if (!details || details.videoId !== videoId) throw new Error('Video metadata unavailable');
  const duration = Number(details.lengthSeconds);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video duration unavailable');
  const data = initialJson(html, 'ytInitialData');
  const markers = findChapterMarkers(data?.playerOverlays);
  for (const key of ['DESCRIPTION_CHAPTERS', 'AUTO_CHAPTERS']) {
    for (const marker of markers.filter(entry => entry?.key === key)) {
      const items = marker.value?.chapters;
      if (!Array.isArray(items)) continue;
      const chapters = items.map(item => ({
        time: Number(item?.chapterRenderer?.timeRangeStartMillis) / 1000,
        title: item?.chapterRenderer?.title?.simpleText || item?.chapterRenderer?.title?.runs?.map(run => run.text).join('') || ''
      }));
      if (chapters.length && chapters.every((c, i) => c.title && c.time >= 0 && c.time < duration
        && (!i || c.time > chapters[i - 1].time))) {
        return { chapters, duration, source: key === 'AUTO_CHAPTERS' ? 'Automatic YouTube chapters' : 'YouTube player chapters' };
      }
    }
  }
  const chapters = [];
  for (const line of (details.shortDescription || '').split(/\r?\n/)) {
    const match = line.trim().match(/^(\d{1,3}(?::[0-5]\d){1,2})\s*[-–—|:)]?\s+(.+)$/);
    if (match) chapters.push({ time: match[1].split(':').reduce((a, b) => 60 * a + Number(b), 0), title: match[2] });
  }
  const valid = chapters.length >= 3 && chapters[0].time === 0
    && chapters.every((c, i) => (chapters[i + 1]?.time ?? duration) - c.time >= 10);
  return { duration, chapters: valid ? chapters : [], source: valid ? 'Creator timestamps' : '' };
}

const lookups = new Map();

export function chapterLookup(id, updated) {
  if (!lookups.has(id)) {
    const entry = { status: 'checking', chapters: [] };
    lookups.set(id, entry);
    fetch('https://www.youtube.com/watch?v=' + encodeURIComponent(id), {
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000)
    }).then(async response => {
      if (!response.ok) throw new Error();
      Object.assign(entry, parseWatchChapters(await response.text(), id), { status: 'checked' });
    }).catch(() => { entry.status = 'unavailable'; }).finally(updated);
  }
  return lookups.get(id);
}

export function retryChapterLookup(id) {
  lookups.delete(id);
}
