import type { OfferVisibility, SellingUnit, WholesaleOffer, WholesaleOfferInput } from './api';

/** Offer form state (strings, as typed). The server checks everything again and works out every price. */
export interface OfferForm {
  master_product_id: number | null;
  master_name: string;
  vendor_sku: string;
  selling_unit: SellingUnit;
  custom_unit_label: string;
  units_per_pack: string;
  price: string;
  tiers: { min_quantity: string; price: string }[];
  min_quantity: string;
  max_quantity: string;
  quantity_step: string;
  min_order_value: string;
  tax_percentage: string;
  price_includes_gst: boolean;
  batch_number: string;
  expiry_date: string;
  dispatch_days: string;
  is_returnable: boolean;
  is_negotiable: boolean;
  visibility: OfferVisibility;
  is_active: boolean;
}

const num = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '' : String(Number(v)));

export function formFrom(o: WholesaleOffer | null): OfferForm {
  return {
    master_product_id: o?.master_product_id ?? null,
    master_name: o?.name ?? '',
    vendor_sku: o?.vendor_sku ?? '',
    selling_unit: o?.selling_unit ?? 'carton',
    custom_unit_label: o?.custom_unit_label ?? '',
    units_per_pack: String(o?.units_per_pack ?? 1),
    price: num(o?.price),
    tiers: (o?.tiers ?? []).map((t) => ({ min_quantity: String(t.min_quantity), price: num(t.price) })),
    min_quantity: String(o?.min_quantity ?? 1),
    max_quantity: num(o?.max_quantity),
    quantity_step: String(o?.quantity_step ?? 1),
    min_order_value: Number(o?.min_order_value ?? 0) ? num(o?.min_order_value) : '',
    tax_percentage: num(o?.tax_percentage),
    price_includes_gst: o?.price_includes_gst ?? false,
    batch_number: o?.batch_number ?? '',
    expiry_date: o?.expiry_date ?? '',
    dispatch_days: num(o?.dispatch_days),
    is_returnable: o?.is_returnable ?? false,
    is_negotiable: o?.is_negotiable ?? false,
    visibility: o?.visibility ?? 'all',
    is_active: o?.is_active ?? true,
  };
}

const whole = (v: string) => /^\d+$/.test(v.trim()) && Number(v) >= 1;
const amount = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim());

/** Quick checks while typing, so most mistakes are caught before a round trip. */
export function formErrors(f: OfferForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.master_product_id) e.master_product_id = 'Choose a product from the catalogue.';
  if (f.selling_unit === 'custom' && !f.custom_unit_label.trim()) e.custom_unit_label = 'Name the unit, e.g. "Crate".';
  if (!whole(f.units_per_pack)) e.units_per_pack = 'Enter a whole number, 1 or more.';
  if (!amount(f.price) || Number(f.price) <= 0) e.price = 'Enter a price above zero.';
  if (!whole(f.min_quantity)) e.min_quantity = 'Enter a whole number, 1 or more.';
  if (f.max_quantity && (!whole(f.max_quantity) || Number(f.max_quantity) < Number(f.min_quantity))) e.max_quantity = 'Must be at least the minimum quantity.';
  if (!whole(f.quantity_step)) e.quantity_step = 'Enter a whole number, 1 or more.';
  else if (whole(f.min_quantity) && Number(f.min_quantity) % Number(f.quantity_step)) e.min_quantity = `Must be a multiple of the order step (${f.quantity_step}).`;
  if (f.min_order_value && !amount(f.min_order_value)) e.min_order_value = 'Enter an amount, e.g. 2000.';
  if (f.tax_percentage && (!amount(f.tax_percentage) || Number(f.tax_percentage) > 100)) e.tax_percentage = 'Enter a GST rate from 0 to 100.';
  if (f.dispatch_days && !/^\d+$/.test(f.dispatch_days)) e.dispatch_days = 'Enter whole days.';

  const rows = f.tiers.filter((t) => t.min_quantity || t.price);
  const sorted = [...rows].sort((a, b) => Number(a.min_quantity) - Number(b.min_quantity));
  let previous = Number(f.price);
  for (const t of sorted) {
    if (!whole(t.min_quantity) || !amount(t.price) || Number(t.price) <= 0) {
      e.tiers = 'Each slab needs a quantity and a price.';
      break;
    }
    if (Number(t.min_quantity) <= Number(f.min_quantity)) {
      e.tiers = `Slabs start above the minimum order (${f.min_quantity}); the base price covers that.`;
      break;
    }
    if (f.max_quantity && Number(t.min_quantity) > Number(f.max_quantity)) {
      e.tiers = `A slab starts above the maximum order (${f.max_quantity}).`;
      break;
    }
    if (Number(t.price) > previous) {
      e.tiers = 'Each slab should cost the same or less than the one before.';
      break;
    }
    previous = Number(t.price);
  }
  if (!e.tiers && new Set(rows.map((t) => Number(t.min_quantity))).size !== rows.length) e.tiers = 'Each slab needs a different starting quantity.';
  return e;
}

export function inputFrom(f: OfferForm): WholesaleOfferInput {
  return {
    master_product_id: f.master_product_id ?? undefined,
    vendor_sku: f.vendor_sku.trim(),
    selling_unit: f.selling_unit,
    custom_unit_label: f.selling_unit === 'custom' ? f.custom_unit_label.trim() : '',
    units_per_pack: Number(f.units_per_pack),
    price: f.price.trim(),
    tiers: f.tiers
      .filter((t) => t.min_quantity || t.price)
      .map((t) => ({ min_quantity: Number(t.min_quantity), price: t.price.trim() }))
      .sort((a, b) => a.min_quantity - b.min_quantity),
    min_quantity: Number(f.min_quantity),
    max_quantity: f.max_quantity ? Number(f.max_quantity) : null,
    quantity_step: Number(f.quantity_step),
    min_order_value: f.min_order_value.trim() || '0',
    tax_percentage: f.tax_percentage.trim() || null,
    price_includes_gst: f.price_includes_gst,
    batch_number: f.batch_number.trim(),
    expiry_date: f.expiry_date || null,
    dispatch_days: f.dispatch_days ? Number(f.dispatch_days) : null,
    is_returnable: f.is_returnable,
    is_negotiable: f.is_negotiable,
    visibility: f.visibility,
    is_active: f.is_active,
  };
}

/** "Carton of 24", "Kilogram", "Crate of 12". */
export function packLabel(o: Pick<WholesaleOffer, 'unit_label' | 'units_per_pack'>): string {
  return o.units_per_pack > 1 ? `${o.unit_label} of ${o.units_per_pack}` : o.unit_label;
}

/** "1 carton", "5 cartons", "2 boxes" (same rule as the server's pricing.units). */
export function units(count: number, label: string): string {
  const l = label.toLowerCase();
  if (count === 1) return `${count} ${l}`;
  return /(s|x|ch|sh)$/.test(l) ? `${count} ${l}es` : `${count} ${l}s`;
}
