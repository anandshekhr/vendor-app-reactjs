import { describe, expect, it } from 'vitest';
import { applyToAll, cleanQuantity, planSheets, positionFromRowColumn, rowColumnOf, sheetsNeeded, toItems, totalLabels, quantitiesFromStock, withDefaults, type PrintLine } from './labelPlan';

const lines: PrintLine[] = [
  { productId: 1, name: 'Milk', stock: 12, quantity: 1, barcode: 'auto' },
  { productId: 2, name: 'Bread', stock: 0, quantity: 3, barcode: 'vendor' },
];

describe('label quantities', () => {
  it('defaults, applies to all and uses stock without touching it', () => {
    expect(totalLabels(lines)).toBe(4);
    expect(totalLabels(applyToAll(lines, 5))).toBe(10);
    const fromStock = quantitiesFromStock(lines);
    expect(fromStock.map((l) => l.quantity)).toEqual([12, 0]);
    expect(fromStock.map((l) => l.stock)).toEqual([12, 0]);
    expect(toItems(fromStock)).toEqual([{ product_id: 1, quantity: 12, barcode: 'auto' }]);
  });

  it('cleans quantities', () => {
    expect([cleanQuantity('3'), cleanQuantity(-1), cleanQuantity(2.7), cleanQuantity('x'), cleanQuantity(99999)]).toEqual([3, 0, 2, 0, 5000]);
  });
});

describe('start position on a partly used sheet', () => {
  it('A4 3 × 8 with 5 used starts at label 6 (row 2, column 3)', () => {
    expect(positionFromRowColumn(2, 3, 3)).toBe(5);
    expect(rowColumnOf(5, 3)).toEqual({ row: 2, column: 3 });
    const plan = planSheets(20, 5, 24);
    expect(plan).toEqual({ capacity: 24, used: 5, printing: 20, remaining: 23, sheets: 2, next: 1 });
  });

  it('a single label needs one sheet; a full sheet leaves nothing and continues at the top', () => {
    expect(sheetsNeeded(1, 0, 24)).toBe(1);
    expect(planSheets(24, 0, 24)).toMatchObject({ sheets: 1, remaining: 0, next: 0 });
    expect(planSheets(19, 5, 24)).toMatchObject({ sheets: 1, remaining: 0, next: 0 });
    expect(sheetsNeeded(0, 5, 24)).toBe(0);
  });
});

describe('saved settings', () => {
  it('merge over the defaults', () => {
    const c = withDefaults({ paper: 'A5', label_width_mm: 38, fields: ['barcode_text'] });
    expect(c.paper).toBe('A5');
    expect(c.label_height_mm).toBe(25);
    expect(c.fields).toEqual(['barcode_text']);
    expect(withDefaults(null).template).toBe('barcode_name');
  });
});
