import type { ShopCoupon, ShopCouponInput, ShopCouponStatus } from '@/types/api';
import { formatCurrency } from '@/utils/format';

export const STATUS_LABEL: Record<ShopCouponStatus, string> = {
  active: 'Live',
  scheduled: 'Starts later',
  expired: 'Ended',
  off: 'Switched off',
};

export const STATUS_TONE: Record<ShopCouponStatus, 'success' | 'info' | 'neutral' | 'warning'> = {
  active: 'success',
  scheduled: 'info',
  expired: 'neutral',
  off: 'warning',
};

/** "20% off (up to ₹150)" or "₹50 off". */
export function discountLabel(c: Pick<ShopCoupon, 'discount_type' | 'discount_value' | 'max_discount'>): string {
  if (c.discount_type === 'fixed') return `${formatCurrency(c.discount_value)} off`;
  const pct = `${Number(c.discount_value).toString()}% off`;
  return c.max_discount !== null && c.max_discount !== '' && Number(c.max_discount) > 0 ? `${pct} (up to ${formatCurrency(c.max_discount)})` : pct;
}

/** The rules a customer must meet, in a line: "Orders over ₹300 · first order only · once per customer". */
export function rulesLabel(c: Pick<ShopCoupon, 'min_order_amount' | 'new_customers_only' | 'per_customer_limit' | 'usage_limit'>): string {
  const parts: string[] = [];
  if (Number(c.min_order_amount) > 0) parts.push(`Orders of ${formatCurrency(c.min_order_amount)} or more`);
  if (c.new_customers_only) parts.push('first order only');
  if (c.per_customer_limit === 1) parts.push('once per customer');
  else if (c.per_customer_limit) parts.push(`${c.per_customer_limit} times per customer`);
  if (c.usage_limit > 0) parts.push(`${c.usage_limit} uses in all`);
  if (!parts.length) return 'Any order';
  const text = parts.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What the form edits: plain strings, dates as yyyy-mm-dd in the shop's local time. */
export interface CouponForm {
  code: string;
  description: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: string;
  max_discount: string;
  min_order_amount: string;
  usage_limit: string;
  per_customer_limit: string;
  new_customers_only: boolean;
  starts: string;
  ends: string;
  active: boolean;
}

function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const blankIfZero = (v: unknown) => (v === null || v === undefined || Number(v) === 0 ? '' : String(Number(v)));

export function formFrom(c: ShopCoupon | null, today = new Date()): CouponForm {
  if (!c) {
    const end = new Date(today);
    end.setDate(end.getDate() + 30);
    return {
      code: '',
      description: '',
      discount_type: 'percentage',
      discount_value: '',
      max_discount: '',
      min_order_amount: '',
      usage_limit: '',
      per_customer_limit: '1',
      new_customers_only: false,
      starts: localDate(today),
      ends: localDate(end),
      active: true,
    };
  }
  return {
    code: c.code,
    description: c.description,
    discount_type: c.discount_type,
    discount_value: String(Number(c.discount_value)),
    max_discount: blankIfZero(c.max_discount),
    min_order_amount: blankIfZero(c.min_order_amount),
    usage_limit: blankIfZero(c.usage_limit),
    per_customer_limit: blankIfZero(c.per_customer_limit),
    new_customers_only: c.new_customers_only,
    starts: localDate(new Date(c.valid_from)),
    ends: localDate(new Date(c.valid_to)),
    active: c.active,
  };
}

/** Problems to show before sending (the API checks the same, plus that the code is free). */
export function formErrors(f: CouponForm): Partial<Record<keyof CouponForm, string>> {
  const errors: Partial<Record<keyof CouponForm, string>> = {};
  const code = f.code.trim();
  if (!code) errors.code = 'Enter a code customers will type.';
  else if (!/^[A-Za-z0-9_-]+$/.test(code)) errors.code = 'Use letters and numbers only (dash and underscore allowed).';
  else if (code.length > 20) errors.code = 'At most 20 characters.';
  const value = Number(f.discount_value);
  if (!f.discount_value.trim() || !(value > 0)) errors.discount_value = 'Enter a discount above zero.';
  else if (f.discount_type === 'percentage' && value > 100) errors.discount_value = 'A percentage discount can be at most 100.';
  for (const key of ['max_discount', 'min_order_amount'] as const) {
    if (f[key].trim() && !(Number(f[key]) >= 0)) errors[key] = 'Enter an amount, or leave it empty.';
  }
  for (const key of ['usage_limit', 'per_customer_limit'] as const) {
    if (f[key].trim() && !(Number.isInteger(Number(f[key])) && Number(f[key]) >= 1)) errors[key] = 'Enter a whole number, or leave it empty for no limit.';
  }
  if (!f.starts) errors.starts = 'Choose the first day.';
  if (!f.ends) errors.ends = 'Choose the last day.';
  else if (f.starts && f.ends < f.starts) errors.ends = 'The last day must be on or after the first day.';
  return errors;
}

/** The API body: the first day from midnight and the last day until 23:59:59, shop-local time. */
export function inputFrom(f: CouponForm): ShopCouponInput {
  const start = new Date(`${f.starts}T00:00:00`);
  const end = new Date(`${f.ends}T23:59:59`);
  return {
    code: f.code.trim().toUpperCase(),
    description: f.description.trim(),
    discount_type: f.discount_type,
    discount_value: f.discount_value.trim(),
    max_discount: f.discount_type === 'percentage' && f.max_discount.trim() ? f.max_discount.trim() : null,
    min_order_amount: f.min_order_amount.trim() || '0',
    usage_limit: f.usage_limit.trim() ? Number(f.usage_limit) : 0,
    per_customer_limit: f.per_customer_limit.trim() ? Number(f.per_customer_limit) : null,
    new_customers_only: f.new_customers_only,
    valid_from: start.toISOString(),
    valid_to: end.toISOString(),
    active: f.active,
  };
}
