import { MAX_IMAGE_BYTES } from './model.js';

export function imageBlob(data) {
  if (typeof data !== 'string' || data.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 80) {
    throw new Error('The image exceeds the 12 MB limit.');
  }
  const match = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!match) throw new Error('Unsupported image format.');
  const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('The image exceeds the 12 MB limit.');
  return new Blob([bytes], { type: match[1] });
}

export function asDataUrl(blob) {
  return new Promise((resolve, reject) => {
