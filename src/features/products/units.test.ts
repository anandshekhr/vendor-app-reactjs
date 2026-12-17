import { describe, expect, it } from 'vitest';
import type { Category, Unit } from '@/types/api';
import { unitFitsCategory, unitsForCategory } from './units';

const u = (id: number, name: string): Unit => ({ id, name, code: name.slice(0, 2) });
const kg = u(1, 'Kilogram');
const g = u(2, 'Gram');
const litre = u(3, 'Litre');
const piece = u(4, 'Piece');
const all = [kg, g, litre, piece];
const cats: Category[] = [
  { id: 10, name: 'Grocery', parent_category: null, units: [kg, g] },
  { id: 11, name: 'Rice', parent_category: 10, units: [] },
  { id: 12, name: 'Oil', parent_category: 10, units: [litre] },
  { id: 20, name: 'Misc', parent_category: null, units: [] },
];

describe('units offered for a category', () => {
  it('offers units linked to the category or its parent, plus units linked nowhere', () => {
    expect(unitsForCategory(cats, all, '12')).toEqual({ units: all, limited: false }); // own (litre) + parent's (kg, g) + piece
    expect(unitsForCategory(cats, all, '11').units.map((x) => x.name)).toEqual(['Gram', 'Kilogram', 'Piece']); // parent's
    expect(unitsForCategory(cats, all, '20').units.map((x) => x.name)).toEqual(['Piece']); // kg, g, litre belong elsewhere
    expect(unitsForCategory(cats, all, '')).toEqual({ units: all, limited: false });
  });

  it('offers every unit when none is linked to a category', () => {
    const plain = cats.map((c) => ({ ...c, units: [] }));
    expect(unitsForCategory(plain, all, '12')).toEqual({ units: all, limited: false });
  });

  it('keeps the product’s current unit when editing', () => {
    expect(unitsForCategory(cats, all, '20', '3').units.map((x) => x.name)).toEqual(['Litre', 'Piece']);
  });

  it('tells whether a unit fits the newly chosen category', () => {
    expect(unitFitsCategory(cats, all, '20', '1')).toBe(false);
    expect(unitFitsCategory(cats, all, '11', '1')).toBe(true);
    expect(unitFitsCategory(cats, all, '20', '4')).toBe(true);
    expect(unitFitsCategory(cats, all, '20', '')).toBe(true);
  });
});
