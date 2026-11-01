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
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function makePreview(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width * bitmap.height > 32_000_000) throw new Error('The image dimensions are too large.');
    const scale = Math.min(1, 620 / bitmap.width, 620 / bitmap.height);
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.convertToBlob({ type: 'image/webp', quality: 0.83 });
  } finally {
    bitmap.close();
  }
}
