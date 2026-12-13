import { describe, expect, it } from 'vitest';
import { navGroupsFor } from '@/constants/navigation';
import { areasAllow, capabilitiesFor } from '@/features/auth/capabilities';
import type { TeamArea } from '@/types/api';
import { tenDigits } from './TeamPage';

// The areas GET /vendor/dashboard/api/me/ returns per role (vendor_dashboard/api/team.py).
const ALL: TeamArea[] = ['dashboard', 'orders', 'pos', 'bookings', 'printing', 'chat', 'notifications', 'catalogue', 'inventory', 'services', 'customers', 'reports', 'coupons', 'rewards', 'store_settings', 'billing', 'wallet', 'team', 'documents'];
const MANAGER = ALL.filter((a) => !['billing', 'wallet', 'team', 'documents'].includes(a));
const STAFF: TeamArea[] = ['dashboard', 'orders', 'pos', 'bookings', 'printing', 'chat', 'notifications'];

const labels = (areas?: TeamArea[]) => {
  const caps = capabilitiesFor('hybrid', areas);
  return navGroupsFor((c) => caps.has(c)).flatMap((g) => g.items.map((i) => i.label));
};

describe('menu by team role', () => {
  it('owner (no areas) sees everything, including Team', () => {
    expect(labels()).toEqual(expect.arrayContaining(['Wallet', 'Bank accounts', 'Subscription & billing', 'Team', 'Reports', 'Products', 'Settings']));
    expect(labels(ALL)).toEqual(labels());
  });
  it('manager runs the shop but not its money', () => {
    const m = labels(MANAGER);
    expect(m).toEqual(expect.arrayContaining(['Products', 'Inventory', 'Reports', 'Customers', 'Business profile', 'Employees', 'Settings']));
    for (const hidden of ['Wallet', 'Withdrawals', 'Bank accounts', 'Subscription & billing', 'Team']) expect(m).not.toContain(hidden);
  });
  it('staff works the counter', () => {
    const s = labels(STAFF);
    expect(s).toEqual(expect.arrayContaining(['Dashboard', 'Point of Sale', 'Orders', 'Bookings', 'Messages', 'Notifications', 'Settings', 'Help & FAQ']));
    for (const hidden of ['Products', 'Inventory', 'Scan stock', 'Reports', 'Customers', 'Subscriptions', 'Business profile', 'Wallet', 'Team', 'Employees'])
      expect(s).not.toContain(hidden);
  });
  it('printing follows the role too', () => {
    expect(areasAllow(STAFF, 'printing')).toBe(true);
    expect(areasAllow(['dashboard'], 'printing')).toBe(false);
    expect(areasAllow(undefined, 'printing')).toBe(true);
  });
});

describe('tenDigits', () => {
  it('accepts the ways people type Indian mobiles', () => {
    expect(tenDigits('98765 43210')).toBe('9876543210');
    expect(tenDigits('+91 98765-43210')).toBe('9876543210');
    expect(tenDigits('09876543210')).toBe('9876543210');
    expect(tenDigits('919876543210')).toBe('9876543210');
  });
  it('rejects everything else', () => {
    expect(tenDigits('12345')).toBeNull();
    expect(tenDigits('1234567890')).toBeNull();
    expect(tenDigits('')).toBeNull();
  });
});
