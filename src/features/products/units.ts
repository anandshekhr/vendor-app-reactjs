import type { Category, Unit } from '@/types/api';

export interface UnitChoices {
  units: Unit[];
  /** Some units are linked to other categories only, so not every unit is offered. */
  limited: boolean;
}

/**
 * Units offered for a product in `categoryId`, the same rule as services (Master data → Units → categories in the
 * admin console): units linked to the category or its parent, plus units linked to no category (offered everywhere).
 * Without a category every unit is offered. The product's current unit is always kept so editing never drops it.
 */
export function unitsForCategory(categories: Category[], allUnits: Unit[], categoryId: string | number | undefined, currentUnitId?: string | number): UnitChoices {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const category = categoryId ? byId.get(Number(categoryId)) : undefined;
  if (!category) return { units: allUnits, limited: false };
  const parent = category.parent_category ? byId.get(category.parent_category) : undefined;
  const linkedSomewhere = new Set(categories.flatMap((c) => (c.units ?? []).map((u) => u.id)));
  const here = [...(category.units ?? []), ...(parent?.units ?? [])];
  const ids = new Set(here.map((u) => u.id));
  const units = allUnits.filter((u) => ids.has(u.id) || !linkedSomewhere.has(u.id));
  if (units.length === allUnits.length && here.every((u) => units.some((x) => x.id === u.id))) return { units: allUnits, limited: false };
  // A unit the category lists but the unit list didn't return (shouldn't happen) is still offered.
  for (const u of here) if (!units.some((x) => x.id === u.id)) units.push(u);
  const current = currentUnitId ? allUnits.find((u) => u.id === Number(currentUnitId)) : undefined;
  if (current && !units.some((x) => x.id === current.id)) units.push(current);
  return { units: units.sort((a, b) => a.name.localeCompare(b.name)), limited: true };
}

/** Whether `unitId` is one of the units offered for the category (an empty unit always fits). */
export function unitFitsCategory(categories: Category[], allUnits: Unit[], categoryId: string | number | undefined, unitId: string | number | undefined): boolean {
  if (!unitId) return true;
  const { units, limited } = unitsForCategory(categories, allUnits, categoryId);
  return !limited || units.some((u) => u.id === Number(unitId));
}
