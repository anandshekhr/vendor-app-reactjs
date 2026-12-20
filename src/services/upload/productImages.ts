import type { AxiosProgressEvent } from 'axios';
import { clients } from '@/services/api/client';
import { isApiError, toApiError } from '@/services/api/errors';
import { db as defaultDb, type PendingImageUpload, type PosDatabase } from '@/services/offline/db';

/**
 * Product photos are uploaded on their own, after the product is saved, so a slow connection never blocks
 * saving the product. Each upload gets a long timeout and a few retries; if it still can't get through, the
 * (already compressed) photo is kept on the device and sent when the connection is back.
 */
export const UPLOAD_TIMEOUT_MS = 120_000;
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

export interface ImageUploadJob {
  productId: number;
  productName: string;
  field: 'image' | 'seo_image';
  file: Blob;
  fileName: string;
  removeBackground?: boolean;
}

export type UploadOutcome = { kind: 'uploaded' } | { kind: 'queued'; reason: string } | { kind: 'rejected'; reason: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Network trouble (no response, timeout, 408/429/5xx) is worth retrying; a 4xx answer is not. */
export function isRetryable(error: unknown): boolean {
  const err = isApiError(error) ? error : toApiError(error);
  return err.status === null || err.status === 408 || err.status === 429 || err.status >= 500;
}

export async function sendImage(job: ImageUploadJob, onProgress?: (fraction: number) => void): Promise<void> {
  const fd = new FormData();
  fd.append(job.field, job.file, job.fileName);
  // The API cuts the item out onto a white background in the background (≈1 min).
  if (job.removeBackground && job.field === 'image') fd.append('remove_background', 'true');
  await clients.main.patch(`/vendor/dashboard/api/products/${job.productId}/`, fd, {
    timeout: UPLOAD_TIMEOUT_MS,
    onUploadProgress: (e: AxiosProgressEvent) => {
      if (onProgress && e.total) onProgress(Math.min(1, e.loaded / e.total));
    },
  });
}

export async function queueImage(job: ImageUploadJob, lastError: string, database: PosDatabase = defaultDb): Promise<void> {
  // A newer photo for the same product and field replaces one still waiting.
  await database.imageUploads.where('productId').equals(job.productId).filter((u) => u.field === job.field).delete();
  await database.imageUploads.add({
    productId: job.productId,
    productName: job.productName,
    field: job.field,
    blob: job.file,
    fileName: job.fileName,
    removeBackground: Boolean(job.removeBackground),
    createdAt: Date.now(),
    attempts: 0,
    lastError,
  });
}

/** Upload now, retrying network failures; queue the photo on the device if it still can't get through. */
export async function uploadProductImage(
  job: ImageUploadJob,
  { onProgress, send = sendImage, delays = RETRY_DELAYS_MS, database = defaultDb }: {
    onProgress?: (fraction: number) => void;
    send?: typeof sendImage;
    delays?: number[];
    database?: PosDatabase;
  } = {},
): Promise<UploadOutcome> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw toApiError(new Error('You are offline.'));
      await send(job, onProgress);
      return { kind: 'uploaded' };
    } catch (err) {
      const reason = (isApiError(err) ? err : toApiError(err)).message;
      if (!isRetryable(err)) return { kind: 'rejected', reason };
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (offline || attempt >= delays.length) {
        await queueImage(job, reason, database);
        return { kind: 'queued', reason };
      }
      await sleep(delays[attempt]);
    }
  }
}

export async function pendingImageUploads(database: PosDatabase = defaultDb): Promise<PendingImageUpload[]> {
  return database.imageUploads.orderBy('createdAt').toArray();
}

let draining = false;

/** Send the photos waiting on this device. Returns the product ids whose photo went up. */
export async function drainImageQueue(
  { send = sendImage, database = defaultDb }: { send?: typeof sendImage; database?: PosDatabase } = {},
): Promise<{ uploaded: number[]; failed: number; dropped: number }> {
  const result = { uploaded: [] as number[], failed: 0, dropped: 0 };
  if (draining) return result;
  draining = true;
  try {
    for (const item of await pendingImageUploads(database)) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
      const job: ImageUploadJob = { productId: item.productId, productName: item.productName, field: item.field, file: item.blob, fileName: item.fileName, removeBackground: item.removeBackground };
      try {
        await send(job);
        await database.imageUploads.delete(item.id!);
        result.uploaded.push(item.productId);
      } catch (err) {
        if (!isRetryable(err)) {
          // The server refused it (e.g. the product was deleted): keeping it would retry forever.
          await database.imageUploads.delete(item.id!);
          result.dropped += 1;
        } else {
          await database.imageUploads.update(item.id!, { attempts: item.attempts + 1, lastError: (isApiError(err) ? err : toApiError(err)).message });
          result.failed += 1;
          break; // still no good connection: try the rest next time
        }
      }
    }
  } finally {
    draining = false;
  }
  return result;
}

export async function discardPendingImage(id: number, database: PosDatabase = defaultDb): Promise<void> {
  await database.imageUploads.delete(id);
}
