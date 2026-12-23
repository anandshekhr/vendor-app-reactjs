import { describe, expect, it } from 'vitest';
import { rangeDates, reportSeries, sumSeries } from './range';

describe('dashboard ranges', () => {
  const now = new Date(2026, 11, 23, 15, 0);
  it('turns each range into inclusive local dates', () => {
    expect(rangeDates('today', { from: '', to: '' }, now)).toEqual({ from: '2026-12-23', to: '2026-12-23' });
    expect(rangeDates('14d', { from: '', to: '' }, now)).toEqual({ from: '2026-12-10', to: '2026-12-23' });
    expect(rangeDates('30d', { from: '', to: '' }, now)).toEqual({ from: '2026-11-24', to: '2026-12-23' });
    expect(rangeDates('custom', { from: '2026-01-01', to: '2026-03-31' }, now)).toEqual({ from: '2026-01-01', to: '2026-03-31' });
  });
  it('charts delivered order revenue per day', () => {
    const points = reportSeries([
      { date: '2026-12-22', orders: 2, order_revenue: '150.50', bookings: 1, booking_revenue: '500.00', revenue: '650.50' },
      { date: '2026-12-23', orders: 0, order_revenue: '0.00', bookings: 0, booking_revenue: '0.00', revenue: '0.00' },
    ]);
    expect(points.map((p) => p.total)).toEqual([150.5, 0]);
    expect(sumSeries(points)).toBe(150.5);
  });
});
