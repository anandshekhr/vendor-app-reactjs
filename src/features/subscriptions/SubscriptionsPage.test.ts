import { describe, expect, it } from 'vitest';
import { dayLabel } from './SubscriptionsPage';

describe('dayLabel', () => {
  it('says today, tomorrow or the date', () => {
    const now = new Date(2026, 11, 7, 23, 30);
    expect(dayLabel('2026-12-07', now)).toBe('Today');
    expect(dayLabel('2026-12-08', now)).toBe('Tomorrow');
    expect(dayLabel('2026-12-20', now)).toMatch(/20/);
    expect(dayLabel(null, now)).toBe('—');
  });
});
