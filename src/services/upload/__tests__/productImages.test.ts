import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PosDatabase } from '@/services/offline/db';
import { drainImageQueue, isRetryable, pendingImageUploads, uploadProductImage, type ImageUploadJob } from '../productImages';
import { fitWithin } from '@/utils/imageCompress';

let db: PosDatabase;
let n = 0;

function httpError(status: number) {
  const config = { headers: new AxiosHeaders() } as never;
  return new AxiosError('x', String(status), config, null, { status, statusText: '', data: {}, headers: {}, config });
}
const networkError = () => new AxiosError('Network Error', 'ECONNABORTED', { headers: new AxiosHeaders() } as never);

const job = (over: Partial<ImageUploadJob> = {}): ImageUploadJob => ({
  productId: 7, productName: 'Paratha', field: 'image', file: new Blob(['x'], { type: 'image/webp' }), fileName: 'p.webp', ...over,
});

beforeEach(async () => {
  n += 1;
  db = new PosDatabase(`img-test-${n}`);
  await db.open();
});

describe('product photo upload', () => {
  it('uploads straight away when the connection works', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    expect(await uploadProductImage(job(), { send, delays: [], database: db })).toEqual({ kind: 'uploaded' });
    expect(await pendingImageUploads(db)).toHaveLength(0);
  });

  it('retries a dropped connection, then keeps the photo on the device', async () => {
    const send = vi.fn().mockRejectedValue(networkError());
    const out = await uploadProductImage(job(), { send, delays: [0, 0], database: db });
    expect(out.kind).toBe('queued');
    expect(send).toHaveBeenCalledTimes(3);
    const pending = await pendingImageUploads(db);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ productId: 7, field: 'image', fileName: 'p.webp' });
  });

  it('does not queue a photo the server refused', async () => {
    const send = vi.fn().mockRejectedValue(httpError(400));
    expect((await uploadProductImage(job(), { send, delays: [0], database: db })).kind).toBe('rejected');
    expect(await pendingImageUploads(db)).toHaveLength(0);
  });

  it('a newer photo replaces the one still waiting for the same product', async () => {
    const send = vi.fn().mockRejectedValue(networkError());
    await uploadProductImage(job({ fileName: 'old.webp' }), { send, delays: [], database: db });
    await uploadProductImage(job({ fileName: 'new.webp' }), { send, delays: [], database: db });
    await uploadProductImage(job({ field: 'seo_image', fileName: 'seo.webp' }), { send, delays: [], database: db });
    expect((await pendingImageUploads(db)).map((p) => p.fileName).sort()).toEqual(['new.webp', 'seo.webp']);
  });

  it('sends waiting photos when the connection is back; drops refused ones; stops at the first network failure', async () => {
    const failing = vi.fn().mockRejectedValue(networkError());
    await uploadProductImage(job({ productId: 1 }), { send: failing, delays: [], database: db });
    await uploadProductImage(job({ productId: 2 }), { send: failing, delays: [], database: db });
    await uploadProductImage(job({ productId: 3 }), { send: failing, delays: [], database: db });

    const stillDown = await drainImageQueue({ send: failing, database: db });
    expect(stillDown).toEqual({ uploaded: [], failed: 1, dropped: 0 });
    expect((await pendingImageUploads(db))[0].attempts).toBe(1);

    const send = vi.fn().mockImplementation((j: ImageUploadJob) => (j.productId === 2 ? Promise.reject(httpError(404)) : Promise.resolve()));
    const back = await drainImageQueue({ send, database: db });
    expect(back).toEqual({ uploaded: [1, 3], failed: 0, dropped: 1 });
    expect(await pendingImageUploads(db)).toHaveLength(0);
  });

  it('treats timeouts and 5xx as worth retrying, 4xx as final', () => {
    expect(isRetryable(networkError())).toBe(true);
    expect(isRetryable(httpError(503))).toBe(true);
    expect(isRetryable(httpError(429))).toBe(true);
    expect(isRetryable(httpError(413))).toBe(false);
  });
});

describe('fitWithin', () => {
  it('scales the longer side down to the limit and keeps the shape', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});
