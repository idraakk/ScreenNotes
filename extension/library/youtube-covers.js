const covers = new Map();
const cdn = /^(?:i\d*\.ytimg\.com|(?:yt3|lh\d+)\.googleusercontent\.com|yt3\.ggpht\.com)$/;

export function videoCover(id) {
  return /^[\w-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '';
}

function safeImage(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
