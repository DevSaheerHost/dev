/**
 * Image handling. Every photo is decoded and re-encoded through a canvas:
 * that shrinks it for storage and drops all metadata (EXIF, GPS location,
 * device info) so nothing private travels into backups or shares.
 */
const MAX_EDGE = 1600;
const QUALITY = 0.82;
const MAX_INPUT_BYTES = 30 * 1024 * 1024;
const MAX_STORED_BYTES = 15 * 1024 * 1024;
const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

async function decode(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* fall back to <img> decoding below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function processImage(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Not an image');
  if (file.size > MAX_INPUT_BYTES) throw new Error('Image is too large');

  const source = await decode(file);
  const srcW = source.width || source.naturalWidth;
  const srcH = source.height || source.naturalHeight;
  if (!srcW || !srcH) throw new Error('Unreadable image');

  const scale = Math.min(1, MAX_EDGE / Math.max(srcW, srcH));
  const width = Math.round(srcW * scale);
  const height = Math.round(srcH * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(source, 0, 0, width, height);
  if (typeof source.close === 'function') source.close();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('Could not encode image');
  return { blob, width, height };
}

export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Strictly validated decode of a backup's image data. Returns null if unsafe. */
export function dataURLToBlob(value) {
  if (typeof value !== 'string' || value.length > MAX_STORED_BYTES * 1.4) return null;
  const match = DATA_URL_RE.exec(value);
  if (!match) return null;
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: `image/${match[1]}` });
  } catch {
    return null;
  }
}
