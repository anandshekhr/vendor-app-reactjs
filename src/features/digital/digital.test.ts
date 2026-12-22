import { describe, expect, it } from 'vitest';
import { digitalAllowed } from '@/features/auth/capabilities';
import type { TeamArea } from '@/types/api';
import { formatBytes, pageSpecError } from './api';
import { toWrite, validate } from './DigitalProductFormPage';

const base = {
  name: 'SSC maths notes', short_description: '', description: '', category: '902', author: 'A. Rao', publisher: '', language: 'English',
  edition: '', tags: 'ssc, maths', price: '49', mrp: '', tax_percentage: '', price_includes_gst: true, access_mode: 'read' as const,
  download_limit: '', access_days: '', preview_enabled: true, preview_first_pages: '5', preview_pages: '', preview_watermark: true,
  watermark_online: true, watermark_downloads: false,
};

describe('preview page spec (same rules as the API)', () => {
  it('accepts pages and ranges', () => {
    expect(pageSpecError('')).toBeNull();
    expect(pageSpecError('1-3, 7, 10 - 12')).toBeNull();
  });
  it('rejects anything else', () => {
    expect(pageSpecError('abc')).toMatch(/not a page/);
    expect(pageSpecError('5-2')).toMatch(/not a valid range/);
    expect(pageSpecError('0')).toMatch(/not a valid range/);
  });
});

describe('digital product form', () => {
  it('requires a title, category and price', () => {
    const e = validate({ ...base, name: '', category: '', price: '' });
    expect(Object.keys(e).sort()).toEqual(['category', 'name', 'price']);
    expect(validate(base)).toEqual({});
  });
  it('checks MRP, limits and preview pages', () => {
    const e = validate({ ...base, mrp: '20', download_limit: '0', access_days: '-1', preview_pages: 'x' });
    expect(Object.keys(e).sort()).toEqual(['access_days', 'download_limit', 'mrp', 'preview_pages']);
  });
  it('blank limits mean unlimited / lifetime, and read-only products send no download options', () => {
    const w = toWrite({ ...base, download_limit: '3', watermark_downloads: true });
    expect(w.download_limit).toBeNull();
    expect(w.watermark_downloads).toBe(false);
    expect(w.access_days).toBeNull();
    expect(w.mrp).toBe('49');
    expect(w.category).toBe(902);
    const d = toWrite({ ...base, access_mode: 'both', download_limit: '3', access_days: '365', watermark_downloads: true });
    expect([d.download_limit, d.access_days, d.watermark_downloads]).toEqual([3, 365, true]);
  });
  it('free is a price of 0', () => {
    expect(validate({ ...base, price: '0' })).toEqual({});
    expect(toWrite({ ...base, price: '0' }).price).toBe('0');
  });
});

describe('who sees Digital products', () => {
  const STAFF: TeamArea[] = ['dashboard', 'orders', 'pos', 'bookings', 'printing', 'chat', 'notifications'];
  it('product and hybrid shops, once the server has it on', () => {
    expect(digitalAllowed('product', true)).toBe(true);
    expect(digitalAllowed('hybrid', true)).toBe(true);
    expect(digitalAllowed('service', true)).toBe(false);
    expect(digitalAllowed('product', false)).toBe(false);
  });
  it('managers (catalogue) yes, staff no', () => {
    expect(digitalAllowed('product', true, ['catalogue'])).toBe(true);
    expect(digitalAllowed('product', true, STAFF)).toBe(false);
  });
});

it('formats file sizes', () => {
  expect(formatBytes(500)).toBe('1 KB');
  expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
});
