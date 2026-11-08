function initialJson(html, variable) {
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
