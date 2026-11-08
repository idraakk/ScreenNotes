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
