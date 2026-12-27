import type { ShopProfile, TeamArea } from '@/types/api';

export type BusinessType = 'product' | 'service' | 'hybrid';

export type Capability =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'scanner'
  | 'barcodes'
  | 'pos'
  | 'orders'
  | 'delivery'
  | 'services'
  | 'bookings'
  | 'employees'
  | 'availability'
  | 'customers'
  /** The shop's own coupons (owner and managers: area "coupons"). */
  | 'coupons'
  | 'chat'
  | 'wallet'
  | 'reports'
  | 'notifications'
  | 'profile'
  /** Printing & photocopy orders: the shop has a print-shop profile (any business type). */
  | 'printing'
  /** Customers' product subscriptions (repeat deliveries). */
  | 'subscriptions'
  /** PDFs sold to read online or download: the server has digital products switched on for this shop. */
  | 'digital'
  /** B2B wholesale application (the server has wholesale on; owner and managers). */
  | 'wholesale'
  /** Wholesale catalogue: offers to other businesses (an approved wholesale seller). */
  | 'wholesaleOffers'
  /** Buying wholesale: marketplace, cart, purchase orders, suppliers, quotations, restock (product shops). */
  | 'wholesaleBuy'
  /** Selling wholesale: sales orders, buyers and prices, quotations, warehouses (an approved wholesale seller). */
  | 'wholesaleSell'
  | 'billing'
  | 'documents'
  /** The shop's team (owner only). */
  | 'team'
  /** This device's settings: theme, sign out, printer. Everyone. */
  | 'settings';

const COMMON: Capability[] = ['dashboard', 'customers', 'chat', 'wallet', 'billing', 'reports', 'notifications', 'profile', 'documents', 'team', 'settings'];
const PRODUCT: Capability[] = ['products', 'inventory', 'scanner', 'barcodes', 'pos', 'orders', 'subscriptions', 'delivery', 'coupons'];
const SERVICE: Capability[] = ['services', 'bookings', 'employees', 'availability'];

/**
 * The shop's `business_type` (product / service / hybrid) follows its categories on the server. Older servers only
 * send `is_service_provider`, which can't express hybrid.
 */
export function businessTypeFromShop(shop: Pick<ShopProfile, 'is_service_provider' | 'business_type'> | null | undefined): BusinessType | null {
  if (!shop) return null;
  if (shop.business_type) return shop.business_type;
  return shop.is_service_provider ? 'service' : 'product';
}

/** The team area (GET /vendor/dashboard/api/me/ `areas`) each capability belongs to; null = everyone. */
const AREA_OF: Record<Capability, TeamArea | null> = {
  dashboard: 'dashboard',
  products: 'catalogue',
  inventory: 'inventory',
  scanner: 'inventory',
  barcodes: 'catalogue',
  pos: 'pos',
  orders: 'orders',
  delivery: 'orders',
  subscriptions: 'customers',
  services: 'services',
  bookings: 'bookings',
  employees: 'services',
  availability: 'services',
  customers: 'customers',
  coupons: 'coupons',
  chat: 'chat',
  wallet: 'wallet',
  billing: 'billing',
  reports: 'reports',
  notifications: 'notifications',
  profile: 'store_settings',
  documents: 'documents',
  printing: 'printing',
  digital: 'catalogue',
  wholesale: 'store_settings',
  wholesaleOffers: 'catalogue',
  wholesaleBuy: 'inventory',
  wholesaleSell: 'orders',
  team: 'team',
  settings: null,
};

/**
 * What the menu offers: the shop's business type decides the sections, and a team member's role (`areas`) narrows
 * them. `areas` undefined means the owner, or a server without vendor teams: everything the business type allows.
 */
export function capabilitiesFor(type: BusinessType | null, areas?: readonly TeamArea[] | null): Set<Capability> {
  if (!type) return new Set(['profile', 'notifications', 'settings']);
  const caps = [...COMMON];
  if (type === 'product' || type === 'hybrid') caps.push(...PRODUCT);
  if (type === 'service' || type === 'hybrid') caps.push(...SERVICE);
  if (!areas) return new Set(caps);
  const allowed = new Set(areas);
  return new Set(caps.filter((c) => AREA_OF[c] === null || allowed.has(AREA_OF[c]!)));
}

/** Whether the role's areas include printing (the shop must also be a print shop). */
export function areasAllow(areas: readonly TeamArea[] | null | undefined, capability: Capability): boolean {
  const area = AREA_OF[capability];
  return !areas || area === null || areas.includes(area);
}

/** Digital products: a product-selling shop, the feature on for it on the server, and a role that manages the catalogue. */
export function digitalAllowed(type: BusinessType | null, featureOn: boolean, areas?: readonly TeamArea[] | null): boolean {
  return (type === 'product' || type === 'hybrid') && featureOn && areasAllow(areas, 'digital');
}

/** Wholesale, from GET /vendor/dashboard/api/wholesale/status/ at sign-in (missing: off on the server, or staff). */
export function wholesaleCapabilities(
  wholesale: { canSell: boolean; canBuy?: boolean } | undefined,
  areas?: readonly TeamArea[] | null,
): Capability[] {
  if (!wholesale) return [];
  const caps: Capability[] = [];
  if (areasAllow(areas, 'wholesale')) caps.push('wholesale');
  if (wholesale.canSell && areasAllow(areas, 'wholesaleOffers')) caps.push('wholesaleOffers');
  if (wholesale.canSell && areasAllow(areas, 'wholesaleSell')) caps.push('wholesaleSell');
  if (wholesale.canBuy && areasAllow(areas, 'wholesaleBuy')) caps.push('wholesaleBuy');
  return caps;
}
