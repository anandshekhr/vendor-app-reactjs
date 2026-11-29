import type { Category, Unit } from '@/types/api';

export interface UnitChoices {
  units: Unit[];
  /** The category (or its parent) limits the units; false = every unit is offered. */
  limited: boolean;
}

/**
 * Units offered for a product in `categoryId`: the category's own units, else its parent category's, else every unit.
 * The product's current unit is always kept in the list so editing never silently drops it.
 */
export function unitsForCategory(categories: Category[], allUnits: Unit[], categoryId: string | number | undefined, currentUnitId?: string | number): UnitChoices {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const category = categoryId ? byId.get(Number(categoryId)) : undefined;
  const parent = category?.parent_category ? byId.get(category.parent_category) : undefined;
  const allowed = category?.units?.length ? category.units : parent?.units?.length ? parent.units : null;
  if (!allowed) return { units: allUnits, limited: false };
  const ids = new Set(allowed.map((u) => u.id));
  const units = allUnits.filter((u) => ids.has(u.id));
  // A unit the category lists but the unit list didn't return (shouldn't happen) is still offered.
  for (const u of allowed) if (!units.some((x) => x.id === u.id)) units.push(u);
  const current = currentUnitId ? allUnits.find((u) => u.id === Number(currentUnitId)) : undefined;
  if (current && !ids.has(current.id)) units.push(current);
  return { units: units.sort((a, b) => a.name.localeCompare(b.name)), limited: true };
}

/** Whether `unitId` is one of the units offered for the category (an empty unit always fits). */
export function unitFitsCategory(categories: Category[], allUnits: Unit[], categoryId: string | number | undefined, unitId: string | number | undefined): boolean {
  if (!unitId) return true;
  const { units, limited } = unitsForCategory(categories, allUnits, categoryId);
  return !limited || units.some((u) => u.id === Number(unitId));
}
