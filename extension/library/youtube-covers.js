import { initialJson } from './youtube-chapters.js';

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

function metadata(html, name) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const pairs = [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
      .map(([, key, double, single]) => [key.toLowerCase(), double ?? single]);
    const attrs = Object.fromEntries(pairs);
    if ((attrs.property || attrs.name) === name) return attrs.content || '';
  }
  return '';
}

function decodeTitle(value) {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, key) => {
    if (key[0] !== '#') return named[key.toLowerCase()] || entity;
    const code = key[1].toLowerCase() === 'x' ? Number.parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function rendererTitle(value) {
  return typeof value === 'string' ? value : value?.simpleText ?? value?.content
    ?? value?.runs?.map(run => run.text).join('') ?? '';
}

export function parsePlaylistPage(html) {
  const data = initialJson(html, 'ytInitialData');
  const primary = data?.sidebar?.playlistSidebarRenderer?.items?.find(item => item.playlistSidebarPrimaryInfoRenderer)
    ?.playlistSidebarPrimaryInfoRenderer;
  const sidebar = primary?.thumbnailRenderer;
  const header = data?.header?.playlistHeaderRenderer?.playlistHeaderBanner?.heroPlaylistThumbnailRenderer;
  const modern = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel?.image;
  const image = bestImage(sidebar?.playlistCustomThumbnailRenderer?.thumbnail?.thumbnails)
    || bestImage(modern?.contentPreviewImageViewModel?.image?.sources)
    || bestImage(header?.thumbnail?.thumbnails)
    || bestImage(sidebar?.playlistVideoThumbnailRenderer?.thumbnail?.thumbnails);
  const title = [data?.metadata?.playlistMetadataRenderer?.title, data?.header?.playlistHeaderRenderer?.title,
    data?.header?.pageHeaderRenderer?.pageTitle, primary?.title]
    .map(rendererTitle).find(value => value.trim()) || decodeTitle(metadata(html, 'og:title'));
  const cleanTitle = title.trim().slice(0, 300);
  return { cover: image || safeImage(metadata(html, 'og:image')), videos: playlistVideos(data?.contents),
    title: /^(?:YouTube|Playlist|Before you continue to YouTube)$/i.test(cleanTitle) ? '' : cleanTitle };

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
