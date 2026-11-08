const covers = new Map();
const cdn = /^(?:i\d*\.ytimg\.com|(?:yt3|lh\d+)\.googleusercontent\.com|yt3\.ggpht\.com)$/;

export function videoCover(id) {
  return /^[\w-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '';
}

function safeImage(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value.replaceAll('&amp;', '&'), 'https://www.youtube.com');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && cdn.test(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

function bestImage(values) {
  return [...(Array.isArray(values) ? values : [])]
    .sort((a, b) => (b?.width || 0) - (a?.width || 0))
    .map(value => safeImage(value?.url)).find(Boolean) || '';
}

function playlistVideos(content) {
