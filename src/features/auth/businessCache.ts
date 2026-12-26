import type { TeamArea, TeamRole } from '@/types/api';
import type { BusinessType } from './capabilities';

/**
 * Non-sensitive business snapshot persisted so the portal (notably offline POS and receipts) can start without
 * network access. Contains no tokens, bank or customer data.
 */
export interface BusinessSnapshot {
  shopId: number;
  shopName: string;
  businessName: string;
  businessType: BusinessType;
  address: string;
  phone: string;
  gstin: string;
  isVerified: boolean;
  latitude: number | null;
  longitude: number | null;
  /** The shop takes printing & photocopy orders (has a print-shop profile on the API). */
  isPrintShop?: boolean;
  /** Digital products are on for this shop (GET .../digital-products/limits/ answers; 404 while switched off). */
  digitalProducts?: boolean;
  /** Wholesale is on for this shop (GET .../wholesale/status/ answers); canSell once the application is approved. */
  wholesale?: { canSell: boolean; canBuy?: boolean; status: string | null };
  /** Who this login is in the shop. Missing on snapshots from before vendor teams: treat as owner. */
  role?: TeamRole;
  roleLabel?: string;
  /** What the role may use (GET /vendor/dashboard/api/me/); missing = everything. */
  areas?: TeamArea[];
  cachedAt: number;
}

const KEY = 'tnbs.vendor.business';

export function loadBusinessSnapshot(): BusinessSnapshot | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as BusinessSnapshot) : null;
  } catch {
    return null;
  }
}

export function saveBusinessSnapshot(snapshot: BusinessSnapshot | null): void {
  try {
    if (snapshot) localStorage.setItem(KEY, JSON.stringify(snapshot));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable — non-fatal */
  }
}
