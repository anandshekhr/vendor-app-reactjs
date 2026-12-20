/**
 * Shrinks a photo on the device before it is uploaded, so a product photo is ~100–250 KB instead of a 3–8 MB
 * camera file and still goes up on a slow connection. Matches the server's own budget (api-services
 * common/images.py: IMAGE_UPLOAD_MAX_SIDE 1600 px, IMAGE_UPLOAD_MAX_KB 250), which re-encodes to WebP anyway.
 *
 * Never fails: if the browser can't decode the file (e.g. HEIC on some phones), the original is returned and
 * the server does the work.
 */
export interface CompressOptions {
  maxSide?: number;
  maxBytes?: number;
}

export interface CompressedImage {
  file: File;
  originalBytes: number;
  bytes: number;
  /** False when the original was kept (already small, or the browser couldn't decode it). */
  compressed: boolean;
}

export const IMAGE_MAX_SIDE = 1600;
export const IMAGE_MAX_BYTES = 250 * 1024;
const QUALITY_STEPS = [0.85, 0.78, 0.7, 0.62, 0.54, 0.46];
/** Never shrink the longer side below this (server: common/images.py MIN_SIDE is 320; keep photos usable). */
const MIN_SIDE = 480;

/** Target size for a w×h image whose longer side must not exceed maxSide. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longer = Math.max(width, height);
  if (longer <= maxSide) return { width, height };
  const scale = maxSide / longer;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    // 'from-image' applies the camera's EXIF rotation, so portrait photos stay upright.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressImage(file: File, { maxSide = IMAGE_MAX_SIDE, maxBytes = IMAGE_MAX_BYTES }: CompressOptions = {}): Promise<CompressedImage> {
  const keep = { file, originalBytes: file.size, bytes: file.size, compressed: false };
  let decoded: Awaited<ReturnType<typeof decode>> | null = null;
  try {
    decoded = await decode(file);
    const first = fitWithin(decoded.width, decoded.height, maxSide);
    if (file.size <= maxBytes && first.width === decoded.width && first.height === decoded.height) return keep;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return keep;
    let best: Blob | null = null;
    // Lower the quality first; if that isn't enough (very detailed photos), make it smaller too, like the server.
    for (let side = Math.max(first.width, first.height); ; side = Math.round(side * 0.8)) {
      const size = fitWithin(decoded.width, decoded.height, side);
      canvas.width = size.width;
      canvas.height = size.height;
      ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background rather than black in JPEG
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
      for (const quality of QUALITY_STEPS) {
        let blob = await toBlob(canvas, 'image/webp', quality);
        // Older Safari can't encode WebP and silently returns PNG: use JPEG there.
        if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
        if (!blob) break;
        best = blob;
        if (blob.size <= maxBytes) break;
      }
      if (!best || best.size <= maxBytes || side * 0.8 < MIN_SIDE) break;
    }
    if (!best || best.size >= file.size) return keep;
    const ext = best.type === 'image/webp' ? 'webp' : 'jpg';
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.${ext}`;
    return { file: new File([best], name, { type: best.type }), originalBytes: file.size, bytes: best.size, compressed: true };
  } catch {
    return keep;
  } finally {
    decoded?.close();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
