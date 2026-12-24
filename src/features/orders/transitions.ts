import type { OrderAction, VendorOrderStatus } from '@/types/api';

/**
 * Mirrors VENDOR_ORDER_TRANSITIONS in api-services/src/orders/services/order_service.py.
 * Used only to decide which buttons to show; the server validates every transition.
 */
export const VENDOR_ORDER_TRANSITIONS: Record<VendorOrderStatus, VendorOrderStatus[]> = {
  created: ['accepted', 'rejected', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['processing', 'ready-for-pickup', 'out-for-delivery', 'cancelled'],
  processing: ['ready-for-pickup', 'out-for-delivery', 'cancelled'],
  'ready-for-pickup': ['out-for-delivery', 'cancelled'],
  'out-for-delivery': ['delivered', 'cancelled'],
  delivered: [],
  rejected: [],
  cancelled: [],
};

export interface ActionSpec {
  action: OrderAction;
  to: VendorOrderStatus;
  label: string;
  tone: 'primary' | 'outline' | 'danger';
  /** Destructive / customer-visible actions require confirmation. */
  confirm: boolean;
  requiresNote?: boolean;
}

const ACTIONS: Record<VendorOrderStatus, ActionSpec | undefined> = {
  accepted: { action: 'accept', to: 'accepted', label: 'Accept order', tone: 'primary', confirm: true },
  rejected: { action: 'reject', to: 'rejected', label: 'Reject', tone: 'danger', confirm: true, requiresNote: true },
  preparing: { action: 'mark_preparing', to: 'preparing', label: 'Start preparing', tone: 'primary', confirm: false },
  processing: { action: 'mark_processing', to: 'processing', label: 'Mark processing', tone: 'outline', confirm: false },
  'ready-for-pickup': { action: 'mark_ready', to: 'ready-for-pickup', label: 'Ready for pickup', tone: 'primary', confirm: true },
  cancelled: { action: 'cancel', to: 'cancelled', label: 'Cancel order', tone: 'danger', confirm: true, requiresNote: true },
  // Only for orders the shop delivers itself; TheNearByShop's rider updates the others.
  'out-for-delivery': { action: 'mark_out_for_delivery', to: 'out-for-delivery', label: 'Out for delivery', tone: 'primary', confirm: true },
  delivered: { action: 'mark_delivered', to: 'delivered', label: 'Mark delivered', tone: 'primary', confirm: true },
  created: undefined,
};

const SHOP_DELIVERY_ONLY: VendorOrderStatus[] = ['out-for-delivery', 'delivered'];

/** Dine-in, takeaway and pickup orders are handed over at the counter once ready: no rider, no delivery. */
export const HAND_OVER: ActionSpec = { action: 'mark_delivered', to: 'delivered', label: 'Handed over', tone: 'primary', confirm: true };

/**
 * Buttons for an order in `status`; `shopDelivers` adds out-for-delivery / delivered for the shop's own deliveries.
 * `atShop` (the order's `fulfilment.at_shop`): nothing goes out for delivery; once ready it is handed over.
 */
export function allowedActions(status: VendorOrderStatus, shopDelivers = false, atShop = false): ActionSpec[] {
  if (atShop) {
    const rest = (VENDOR_ORDER_TRANSITIONS[status] ?? [])
      .filter((to) => !SHOP_DELIVERY_ONLY.includes(to))
      .map((to) => ACTIONS[to])
      .filter((a): a is ActionSpec => Boolean(a));
    return status === 'ready-for-pickup' ? [HAND_OVER, ...rest] : rest;
  }
  // A TheNearByShop rider has an out-for-delivery order; only the shop's own deliveries are the shop's to change.
  if (status === 'out-for-delivery' && !shopDelivers) return [];
  return (VENDOR_ORDER_TRANSITIONS[status] ?? [])
    .filter((to) => shopDelivers || !SHOP_DELIVERY_ONLY.includes(to))
    .map((to) => ACTIONS[to])
    .filter((a): a is ActionSpec => Boolean(a));
}

/** "Dine-in · Table 4", "Takeaway", "Store pickup"; '' for home delivery and POS sales. */
export function fulfilmentLabel(f: { label: string; table_number?: string; at_shop: boolean } | null | undefined): string {
  if (!f?.at_shop) return '';
  return f.table_number ? `${f.label} · Table ${f.table_number}` : f.label;
}

export const ORDER_STATUS_TABS: { value: string; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'created', label: 'New' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'processing', label: 'Processing' },
  { value: 'ready-for-pickup', label: 'Ready' },
  { value: 'out-for-delivery', label: 'Out for delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];
