import { describe, expect, it } from 'vitest';
import { cleanTiers, tierProblem } from './PrintingSettingsPage';
import { createMockAdapter } from '@/services/api/mock';

describe('volume price checks', () => {
  it('accepts sensible tiers and sorts them for the API', () => {
    const tiers = [{ min_pages: '200' as unknown as number, price_per_page: ' 1.00 ' }, { min_pages: 100, price_per_page: '1.50' }];
    expect(tierProblem(tiers, '2.00')).toBe('');
    expect(cleanTiers(tiers)).toEqual([{ min_pages: 100, price_per_page: '1.50' }, { min_pages: 200, price_per_page: '1.00' }]);
  });

  it('refuses what the API would refuse', () => {
    expect(tierProblem([{ min_pages: 1, price_per_page: '1' }], '2')).toMatch(/2 pages/);
    expect(tierProblem([{ min_pages: 50, price_per_page: '1' }, { min_pages: 50, price_per_page: '0.5' }], '2')).toMatch(/different page count/);
    expect(tierProblem([{ min_pages: 50, price_per_page: 'abc' }], '2')).toMatch(/like 1.50/);
    expect(tierProblem([{ min_pages: 50, price_per_page: '' }], '2')).toMatch(/like 1.50/);
    expect(tierProblem(Array.from({ length: 7 }, (_, i) => ({ min_pages: 10 + i, price_per_page: '1' })), '2')).toMatch(/Up to 6/);
    expect(tierProblem([{ min_pages: 50, price_per_page: '3' }], '2')).toMatch(/not be more/);
  });
});

describe('mock order sheets', () => {
  const adapter = createMockAdapter();
  const get = (url: string) => adapter({ url, method: 'get', headers: {} } as never);

  it('serves a PDF for an accepted delivery order', async () => {
    const order = (await get('/api/v1/print-shop/vendor/orders/')).data.results.find((o: { order_number: string }) => o.order_number === 'PRT-QC-DELIVERY');
    const full = (await get(`/api/v1/print-shop/vendor/orders/${order.id}/`)).data;
    expect(full.order_sheets.available).toBe(true);
    expect(full.files.some((f: { is_sensitive?: boolean; hand_access?: boolean }) => f.is_sensitive && f.hand_access === false)).toBe(true);
    const res = await get(full.order_sheets.both_url);
    expect(res.data).toBeInstanceOf(Blob);
    expect((res.data as Blob).type).toBe('application/pdf');
  });

  it('refuses before the order is accepted', async () => {
    const list = (await get('/api/v1/print-shop/vendor/orders/')).data.results;
    const fresh = list.find((o: { order_number: string }) => o.order_number === 'PRT-NEW-PICKUP');
    const full = (await get(`/api/v1/print-shop/vendor/orders/${fresh.id}/`)).data;
    expect(full.order_sheets.available).toBe(false);
    await expect(get(full.order_sheets.cover_url)).rejects.toMatchObject({ response: { status: 409 } });
  });
});
