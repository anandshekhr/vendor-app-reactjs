/**
 * Pure helpers for the label print screen. The server lays out and draws the labels (apps/barcodes/labels.py);
 * these only turn the vendor's choices into the numbers sent there and shown before printing.
 */
import type { LabelConfig, LabelItem, PaperKey } from './types';

export const PAPERS: { value: PaperKey; label: string; width?: number; height?: number; roll?: boolean }[] = [
  { value: 'A4', label: 'A4 (210 × 297 mm)', width: 210, height: 297 },
  { value: 'A3', label: 'A3 (297 × 420 mm)', width: 297, height: 420 },
  { value: 'A5', label: 'A5 (148 × 210 mm)', width: 148, height: 210 },
  { value: 'A6', label: 'A6 (105 × 148 mm)', width: 105, height: 148 },
  { value: 'LETTER', label: 'Letter (8.5 × 11 in)', width: 215.9, height: 279.4 },
  { value: 'THERMAL58', label: '58 mm thermal roll', width: 58, roll: true },
  { value: 'THERMAL80', label: '80 mm thermal roll', width: 80, roll: true },
  { value: 'ROLL', label: 'Custom label roll', roll: true },
  { value: 'CUSTOM', label: 'Custom paper size' },
];

export const LABEL_SIZES: [number, number][] = [
  [25, 15],
  [38, 25],
  [40, 30],
  [50, 25],
  [50, 30],
  [50, 40],
  [75, 50],
  [100, 50],
];

/** Common A4 sticker sheets: picking one fills in label size, margins and spacing. */
export const SHEET_PRESETS: { name: string; config: Partial<LabelConfig> }[] = [
  { name: 'A4 · 3 × 8 (24 labels, 63.5 × 33.9 mm)', config: { paper: 'A4', label_width_mm: 63.5, label_height_mm: 33.9, columns: 3, rows: 8, margin_top_mm: 13, margin_bottom_mm: 13, margin_left_mm: 7, margin_right_mm: 7, gap_x_mm: 2.5, gap_y_mm: 0 } },
  { name: 'A4 · 3 × 7 (21 labels, 63.5 × 38.1 mm)', config: { paper: 'A4', label_width_mm: 63.5, label_height_mm: 38.1, columns: 3, rows: 7, margin_top_mm: 15.5, margin_bottom_mm: 15.5, margin_left_mm: 7, margin_right_mm: 7, gap_x_mm: 2.5, gap_y_mm: 0 } },
  { name: 'A4 · 4 × 10 (40 labels, 48.5 × 25.4 mm)', config: { paper: 'A4', label_width_mm: 48.5, label_height_mm: 25.4, columns: 4, rows: 10, margin_top_mm: 21.5, margin_bottom_mm: 21.5, margin_left_mm: 8, margin_right_mm: 8, gap_x_mm: 0, gap_y_mm: 0 } },
  { name: 'A4 · 5 × 13 (65 labels, 38.1 × 21.2 mm)', config: { paper: 'A4', label_width_mm: 38.1, label_height_mm: 21.2, columns: 5, rows: 13, margin_top_mm: 10.7, margin_bottom_mm: 10.7, margin_left_mm: 4.7, margin_right_mm: 4.7, gap_x_mm: 2.5, gap_y_mm: 0 } },
  { name: 'A4 · 2 × 7 (14 labels, 99.1 × 38.1 mm)', config: { paper: 'A4', label_width_mm: 99.1, label_height_mm: 38.1, columns: 2, rows: 7, margin_top_mm: 15.5, margin_bottom_mm: 15.5, margin_left_mm: 4.7, margin_right_mm: 4.7, gap_x_mm: 2.5, gap_y_mm: 0 } },
];

export const DEFAULT_CONFIG: LabelConfig = {
  paper: 'A4',
  paper_width_mm: 0,
  paper_height_mm: 0,
  orientation: 'portrait',
  label_width_mm: 50,
  label_height_mm: 25,
  margin_top_mm: 5,
  margin_bottom_mm: 5,
  margin_left_mm: 5,
  margin_right_mm: 5,
  gap_x_mm: 2,
  gap_y_mm: 2,
  columns: 0,
  rows: 0,
  barcode_height_mm: 0,
  font_size: 7,
  border: false,
  cut_guides: false,
  dpi: 0,
  template: 'barcode_name',
  fields: null,
  custom_text: '',
  mfg_date: '',
  expiry_date: '',
  batch: '',
  start_position: 0,
};

export function isRoll(paper: PaperKey): boolean {
  return paper === 'THERMAL58' || paper === 'THERMAL80' || paper === 'ROLL';
}

/** A saved default / template merged over the defaults, ignoring unknown keys. */
export function withDefaults(partial?: Partial<LabelConfig> | null): LabelConfig {
  const out = { ...DEFAULT_CONFIG };
  if (partial) {
    for (const key of Object.keys(DEFAULT_CONFIG) as (keyof LabelConfig)[]) {
      if (partial[key] !== undefined && partial[key] !== null) (out as Record<string, unknown>)[key] = partial[key];
    }
    if (partial.fields === null) out.fields = null;
  }
  return out;
}

export interface PrintLine {
  productId: number;
  name: string;
  stock: number;
  quantity: number;
  /** auto = the product's preferred barcode. */
  barcode: 'auto' | 'manufacturer' | 'vendor';
}

/** Whole, non-negative label quantity (labels never change stock). */
export function cleanQuantity(n: unknown): number {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) && v > 0 ? Math.min(v, 5000) : 0;
}

export function applyToAll(lines: PrintLine[], quantity: number): PrintLine[] {
  const q = cleanQuantity(quantity);
  return lines.map((l) => ({ ...l, quantity: q }));
}

/** One label per unit in stock (out-of-stock products get none). */
export function quantitiesFromStock(lines: PrintLine[]): PrintLine[] {
  return lines.map((l) => ({ ...l, quantity: cleanQuantity(l.stock) }));
}

export function totalLabels(lines: PrintLine[]): number {
  return lines.reduce((sum, l) => sum + cleanQuantity(l.quantity), 0);
}

export function toItems(lines: PrintLine[]): LabelItem[] {
  return lines.filter((l) => cleanQuantity(l.quantity) > 0).map((l) => ({ product_id: l.productId, quantity: cleanQuantity(l.quantity), barcode: l.barcode }));
}

/** Labels already used → 0-based slot of the first new label. Row and column are 1-based. */
export function positionFromRowColumn(row: number, column: number, columns: number): number {
  if (columns < 1) return 0;
  const r = Math.max(1, Math.floor(row));
  const c = Math.min(Math.max(1, Math.floor(column)), columns);
  return (r - 1) * columns + (c - 1);
}

export function rowColumnOf(position: number, columns: number): { row: number; column: number } {
  if (columns < 1) return { row: 1, column: 1 };
  return { row: Math.floor(position / columns) + 1, column: (position % columns) + 1 };
}

/** Sheets for `total` labels when the first sheet already has `used` labels taken. */
export function sheetsNeeded(total: number, used: number, capacity: number): number {
  if (capacity < 1 || total < 1) return 0;
  return Math.ceil((used + total) / capacity);
}

export interface SheetPlan {
  capacity: number;
  used: number;
  printing: number;
  /** Free labels left on the last sheet after printing. */
  remaining: number;
  sheets: number;
  /** Where the next print on this kind of sheet should start. */
  next: number;
}

export function planSheets(total: number, used: number, capacity: number): SheetPlan {
  const u = capacity > 0 ? Math.min(Math.max(0, used), capacity - 1) : 0;
  const sheets = sheetsNeeded(total, u, capacity);
  const filled = u + total;
  const onLast = sheets ? filled - (sheets - 1) * capacity : 0;
  return { capacity, used: u, printing: total, remaining: sheets ? capacity - onLast : capacity - u, sheets, next: capacity ? filled % capacity : 0 };
}
