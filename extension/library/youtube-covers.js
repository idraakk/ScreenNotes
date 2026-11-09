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
  const ids = new Set();
  const nodes = [content];
  while (nodes.length && ids.size < 12) {
    const node = nodes.pop();
    if (!node || typeof node !== 'object') continue;
    const id = node.playlistVideoRenderer?.videoId || node.playlistPanelVideoRenderer?.videoId;
    if (id && videoCover(id)) ids.add(id);
    for (const child of Object.values(node).reverse()) if (child && typeof child === 'object') nodes.push(child);
  }
  return [...ids];
}

export function parsePlaylistPage(html) {
  const json = /(?:\bytInitialData|window\[["']ytInitialData["']\])\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script\s*>/i.exec(html)?.[1];
  let data;
  try { if (json) data = JSON.parse(json); } catch { /* Use public share metadata when available. */ }
  const sidebar = data?.sidebar?.playlistSidebarRenderer?.items?.find(item => item.playlistSidebarPrimaryInfoRenderer)
    ?.playlistSidebarPrimaryInfoRenderer?.thumbnailRenderer;
  const header = data?.header?.playlistHeaderRenderer?.playlistHeaderBanner?.heroPlaylistThumbnailRenderer;
  const modern = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel?.image;
  const image = bestImage(sidebar?.playlistCustomThumbnailRenderer?.thumbnail?.thumbnails)
    || bestImage(modern?.contentPreviewImageViewModel?.image?.sources)
    || bestImage(header?.thumbnail?.thumbnails)
    || bestImage(sidebar?.playlistVideoThumbnailRenderer?.thumbnail?.thumbnails);
  let shareImage = '';
  if (!image) {
    const meta = /<meta\b[^>]*\bproperty\s*=\s*["']og:image["'][^>]*>/i.exec(html)?.[0];
    shareImage = safeImage(meta && /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(meta)?.slice(1).find(Boolean));
  }
  return { cover: image || shareImage, videos: playlistVideos(data?.contents) };
}

export function playlistCover(id) {
  if (!/^[\w-]{1,150}$/.test(id)) return Promise.resolve(null);
  if (!covers.has(id)) {
    const url = new URL('https://www.youtube.com/playlist');
    url.searchParams.set('list', id);
    const response = fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(6500) })
      .then(async result => result.ok ? parsePlaylistPage(await result.text()) : null)
      .catch(() => null);
    covers.set(id, response);
  }
  return covers.get(id);
}
