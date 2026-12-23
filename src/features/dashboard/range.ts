import { isoDay, presetRange } from '@/features/reports/ranges';
import type { ReportSummary } from '@/types/api';

export type RangeKey = 'today' | 'yesterday' | '7d' | '14d' | '30d' | 'custom';

/** Chart ranges. Every range reads the reports endpoint (GET reports/summary/?from=&to=), the same figures as Reports. */
export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: '7 days' },
  { key: '14d', label: '14 days' },
  { key: '30d', label: '30 days' },
  { key: 'custom', label: 'Custom' },
];

/** The inclusive local dates for a range; `custom` uses the dates the vendor picked. */
export function rangeDates(key: RangeKey, custom: { from: string; to: string }, now = new Date()): { from: string; to: string } {
  if (key === 'custom') return custom;
  if (key === '14d') {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13);
    return { from: isoDay(day), to: isoDay(now) };
  }
  return presetRange(key, now);
}

export interface SeriesPoint {
  date: string;
  label: string;
  total: number;
}

/** Delivered-order revenue per day from a report. */
export function reportSeries(daily: ReportSummary['daily']): SeriesPoint[] {
  return daily.map((p) => ({
    date: p.date,
    total: Number(p.order_revenue) || 0,
    label: new Date(`${p.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
  }));
}

export function sumSeries(points: SeriesPoint[]): number {
  return points.reduce((s, p) => s + p.total, 0);
}
