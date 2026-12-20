import type { PosAddon } from '@/types/api';

/** Sum of a line's extras, per unit. */
export function addonsTotal(addons: readonly PosAddon[] | undefined): number {
  return (addons ?? []).reduce((sum, a) => sum + Number(a.amount), 0);
}

/** "Paratha + Special masala" -- how a line with extras is named on receipts and slips. */
export function lineLabel(name: string, addons: readonly PosAddon[] | undefined): string {
  return addons?.length ? `${name} + ${addons.map((a) => a.name).join(', ')}` : name;
}
