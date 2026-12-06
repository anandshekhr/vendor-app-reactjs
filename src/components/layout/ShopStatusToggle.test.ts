import { describe, expect, it } from 'vitest';
import type { ShopOpenStatus } from '@/types/api';
import { formatWhen } from '@/utils/format';
import { openStatusLine } from './ShopStatusToggle';

const base: ShopOpenStatus = { is_open_now: true, is_accepting_orders: true, override: '', override_until: null, schedule_open_now: true, has_hours: true, next_opening: null, paused_for_dues: false };

describe('openStatusLine', () => {
  it('explains why the shop is open or closed', () => {
    expect(openStatusLine(base)).toBe('Open · store hours');
    expect(openStatusLine({ ...base, paused_for_dues: true, is_open_now: false })).toMatch(/dues are overdue/);
    expect(openStatusLine({ ...base, is_accepting_orders: false, is_open_now: false })).toBe('Closed until you open it again');
    const at = '2026-12-08T09:00:00+05:30';
    expect(openStatusLine({ ...base, override: 'closed', override_until: at, is_open_now: false })).toBe(`Closed by you until ${formatWhen(at)}`);
    expect(openStatusLine({ ...base, override: 'open', override_until: at, schedule_open_now: false })).toMatch(/Opened by you · store hours apply again/);
    expect(openStatusLine({ ...base, is_open_now: false, schedule_open_now: false, next_opening: at })).toBe(`Closed · store hours, opens ${formatWhen(at)}`);
    expect(openStatusLine({ ...base, has_hours: false })).toBe('Open');
  });
});

describe('formatWhen', () => {
  it('says today / tomorrow / a weekday', () => {
    const now = new Date(2026, 11, 7, 22, 0); // Mon 7 Dec, 10 pm
    expect(formatWhen(new Date(2026, 11, 7, 23, 0), now)).toMatch(/^today /);
    expect(formatWhen(new Date(2026, 11, 8, 9, 0), now)).toMatch(/^tomorrow /);
    expect(formatWhen(new Date(2026, 11, 10, 9, 0), now)).toMatch(/^Thu/);
  });
});
