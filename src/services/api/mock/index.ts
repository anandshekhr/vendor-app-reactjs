/**
 * Development-only in-browser mock of the endpoints listed in API_MAPPING.md, enabled with VITE_USE_MOCK_API=true.
 * It mirrors response shapes (including DRF pagination) so the UI can be exercised without a backend. It is never
 * bundled into the request path unless explicitly enabled.
 *
 * Switch business type with: localStorage.setItem('tnbs.mock.type', 'service' | 'hybrid'); then reload.
 * Sign in as a team member with: localStorage.setItem('tnbs.mock.role', 'manager' | 'staff'); then reload.
 */
import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { installMockAdapter } from '../client';
import { MOCK_RAZORPAY_KEY } from '../../payments/razorpay';
import type { ApplicantApplication, ProductSubscriptionRow, ShopCoupon, ShopCouponStatus, TeamArea, TeamMember, TeamRole } from '@/types/api';
import { createMockDb, type MockDb } from './data';

type Handler = (ctx: { params: Record<string, string>; query: URLSearchParams; body: any; db: MockDb; headers: Record<string, string> }) => [number, unknown];

const PAGE = 10;

function paginate<T>(rows: T[], query: URLSearchParams, size = PAGE) {
  const page = Number(query.get('page') ?? 1) || 1;
  const pageSize = Number(query.get('page_size') ?? size) || size;
  const start = (page - 1) * pageSize;
  return {
    count: rows.length,
    next: start + pageSize < rows.length ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: rows.slice(start, start + pageSize),
  };
}

const routes: [string, string, Handler][] = [];
const on = (method: string, pattern: string, handler: Handler) => routes.push([method, pattern, handler]);

// ─── Auth ───
// Mirrors /api/v1/login (the shared login/signup API): numbers must arrive as +91XXXXXXXXXX.
const e164 = (v: unknown) => /^\+91[6-9]\d{9}$/.test(String(v ?? ''));
on('POST', '/api/v1/login/request-otp', ({ body }) =>
  e164(body?.phone_number) ? [200, { message: 'OTP sent via WhatsApp.' }] : [400, { error: 'Phone number must be +91 followed by 10 digits.' }],
);
on('POST', '/api/v1/login/verify-otp', ({ body }) =>
  !e164(body?.phone_number)
    ? [400, { message: 'Phone number must be +91 followed by 10 digits.' }]
    : body?.otp === '1234'
      ? [200, { message: 'Login successful.', token: { access: fakeJwt(), refresh: 'mock-refresh' }, user_id: 1, vendorUserId: 1, bdaUserId: null, shopId: 1, shopSlug: 'shop' }]
      : [400, { message: 'Invalid OTP.', code: 'otp_invalid' }],
);
on('POST', '/api/v2/token/refresh/', () => [200, { access: fakeJwt() }]);
on('POST', '/api/v2/logout', () => [200, { message: 'Logged out successfully' }]);
on('POST', '/api/v2/notifications/device/register/', ({ body }) => [200, { success: true, created: true, token: body?.fcm_token }]);
on('POST', '/api/v2/notifications/device/deactivate/', () => [200, { success: true, message: 'Device deactivated successfully' }]);

// ─── Vendor ───
on('GET', '/api/v2/vendors/me/', ({ db }) => [200, db.me]);

// ─── Team (mirrors vendor_dashboard/api/team.py) ───
const TEAM_AREAS: TeamArea[] = ['dashboard', 'orders', 'pos', 'bookings', 'printing', 'chat', 'notifications', 'catalogue', 'inventory', 'services', 'customers', 'reports', 'coupons', 'rewards', 'store_settings', 'billing', 'wallet', 'team', 'documents'];
const OWNER_ONLY_AREAS: TeamArea[] = ['billing', 'wallet', 'team', 'documents'];
const STAFF_AREAS: TeamArea[] = ['dashboard', 'orders', 'pos', 'bookings', 'printing', 'chat', 'notifications'];
function mockRole(): TeamRole {
  try {
    const r = localStorage.getItem('tnbs.mock.role');
    return r === 'manager' || r === 'staff' ? r : 'owner';
  } catch {
    return 'owner';
  }
}
const ROLE_LABEL: Record<TeamRole, string> = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };
const TEAM_LIMIT = 3;
const team: TeamMember[] = [
  { id: 1, name: 'Asha Verma', phone: '+919811111111', role: 'manager', role_label: 'Manager', is_active: true, last_seen_at: new Date(Date.now() - 3600_000).toISOString(), created_at: '2026-11-02T10:00:00Z' },
  { id: 2, name: 'Ravi Kumar', phone: '+919822222222', role: 'staff', role_label: 'Staff', is_active: true, last_seen_at: null, created_at: '2026-11-20T10:00:00Z' },
];
const teamPayload = () => {
  const used = team.length; // paused members keep their seat, as on the API
  return { members: team, limit: TEAM_LIMIT, used, can_add: used < TEAM_LIMIT };
};
const ownerOnly: [number, unknown] = [403, { detail: "Your role can't use this. Ask the shop owner." }];
on('GET', '/vendor/dashboard/api/me/', ({ db }) => {
  const role = mockRole();
  const areas = role === 'owner' ? TEAM_AREAS : role === 'manager' ? TEAM_AREAS.filter((a) => !OWNER_ONLY_AREAS.includes(a)) : STAFF_AREAS;
  return [200, { role, role_label: ROLE_LABEL[role], name: role === 'owner' ? db.me.business_name : 'Asha Verma', phone: '+919876543210', vendor_id: 1, shop_id: 1, shop_name: 'Shop', areas }];
});
on('GET', '/vendor/dashboard/api/team/', () => (mockRole() === 'owner' ? [200, teamPayload()] : ownerOnly));
on('POST', '/vendor/dashboard/api/team/', ({ body }) => {
  if (mockRole() !== 'owner') return ownerOnly;
  const digits = String(body?.phone ?? '').replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) return [400, { phone: 'Enter a 10-digit Indian mobile number.' }];
  if (digits === '9876543210') return [400, { phone: "That's your own number: you are already the owner." }];
  if (team.some((m) => m.phone.endsWith(digits))) return [400, { phone: 'This number is already in your team.' }];
  if (!teamPayload().can_add) return [400, { detail: `Your plan allows ${TEAM_LIMIT} team members.`, code: 'team_limit' }];
  const role = body?.role === 'manager' ? 'manager' : 'staff';
  const member: TeamMember = { id: Math.max(0, ...team.map((m) => m.id)) + 1, name: String(body?.name ?? '').trim(), phone: `+91${digits}`, role, role_label: ROLE_LABEL[role], is_active: true, last_seen_at: null, created_at: new Date().toISOString() };
  team.push(member);
  return [201, member];
});
on('PATCH', '/vendor/dashboard/api/team/:id/', ({ params, body }) => {
  if (mockRole() !== 'owner') return ownerOnly;
  const m = team.find((x) => x.id === Number(params.id));
  if (!m) return [404, { detail: 'Not found.' }];
  if (typeof body?.name === 'string') m.name = body.name;
  if (body?.role === 'manager' || body?.role === 'staff') {
    m.role = body.role;
    m.role_label = ROLE_LABEL[m.role];
  }
  if (typeof body?.is_active === 'boolean') m.is_active = body.is_active;
  return [200, m];
});
on('DELETE', '/vendor/dashboard/api/team/:id/', ({ params }) => {
  if (mockRole() !== 'owner') return ownerOnly;
  const i = team.findIndex((x) => x.id === Number(params.id));
  if (i < 0) return [404, { detail: 'Not found.' }];
  team.splice(i, 1);
  return [204, null];
});
on('GET', '/vendor/dashboard/api/store/profile/', ({ db }) => {
  db.shopCategories(); // keeps business_type/categories on the profile in step
  return [200, { ...db.shop, paused_for_dues: db.billingPaused() }];
});
on('GET', '/vendor/dashboard/api/store/categories/', ({ db }) => [200, db.shopCategories()]);
const DOC_TYPES = [
  { value: 'gst_certificate', label: 'GST Certificate' },
  { value: 'pan_card', label: 'PAN Card' },
  { value: 'trade_license', label: 'Trade License' },
];
const documentFiles: { id: number; document_type: string; document_type_display: string; is_verified: boolean; file_name: string; created_at: string }[] = [
  { id: 1, document_type: 'pan_card', document_type_display: 'PAN Card', is_verified: true, file_name: 'pan.pdf', created_at: new Date(Date.now() - 90 * 86400_000).toISOString() },
];
on('GET', '/vendor/dashboard/api/store/document-files/', () => [200, { has_application: true, document_types: DOC_TYPES, max_size_mb: 10, allowed_extensions: ['jpeg', 'jpg', 'pdf', 'png', 'webp'], results: documentFiles }]);
on('POST', '/vendor/dashboard/api/store/document-files/', ({ body }) => {
  const fd = body as FormData;
  const type = DOC_TYPES.find((t) => t.value === fd.get('document_type'));
  const file = fd.get('file') as File | null;
  if (!type) return [400, { document_type: ['Choose a document type.'] }];
  if (!file) return [400, { file: ['Attach a file.'] }];
  const row = { id: documentFiles.length + 1, document_type: type.value, document_type_display: type.label, is_verified: false, file_name: file.name, created_at: new Date().toISOString() };
  documentFiles.unshift(row);
  return [201, row];
});
on('GET', '/vendor/dashboard/api/billing/', ({ db }) => [200, db.billing()]);
on('POST', '/vendor/dashboard/api/billing/settle/', ({ db }) => db.settleBilling());
on('GET', '/vendor/dashboard/api/reports/summary/', ({ db, query }) => {
  const to = query.get('to') ?? new Date().toISOString().slice(0, 10);
  const from = query.get('from') ?? to;
  if (from > to) return [400, { detail: '"from" must be on or before "to".' }];
  return [200, db.report(from, to)];
});
on('GET', '/vendor/dashboard/api/notifications/', ({ db, query }) => {
  const all = db.serverNotifications;
  const rows = query.get('unread') ? all.filter((n) => !n.is_read) : all;
  const unread = all.filter((n) => !n.is_read);
  const byType: Record<string, number> = {};
  unread.forEach((n) => (byType[n.type] = (byType[n.type] ?? 0) + 1));
  return [200, { ...paginate(rows, query, 20), unread_count: unread.length, unread_by_type: byType }];
});
// Per-person notification settings (vendor_dashboard/api/notifications.py NotificationSettingsView).
const NOTIFICATION_TYPES: [string, string, string][] = [
  ['new_order', 'New order', 'Orders placed by customers'],
  ['new_booking', 'New booking', 'Service bookings'],
  ['billing', 'Subscription & billing', 'Subscription charges, unpaid dues, shop paused or reopened'],
  ['withdrawal', 'Withdrawal', 'Withdrawals paid or rejected'],
  ['stock', 'Stock', 'Stock alerts'],
  ['account', 'Account', 'Account, team and digital product updates'],
];
const ROLE_NOTIFY: Record<string, string[]> = { manager: ['new_order', 'new_booking', 'stock'], staff: ['new_order', 'new_booking'] };
type NotificationPrefs = { language: string; muted: Set<string> };
const prefsOf = new WeakMap<object, NotificationPrefs>();
const notificationPrefs = (db: object) => {
  if (!prefsOf.has(db)) prefsOf.set(db, { language: 'en', muted: new Set() });
  return prefsOf.get(db)!;
};
const notificationSettingsPayload = (db: object) => {
  const notificationSettings = notificationPrefs(db);
  const allowed = ROLE_NOTIFY[mockRole()];
  return {
    language: notificationSettings.language,
    languages: [
      { code: 'en', label: 'English' },
      { code: 'hi', label: 'हिन्दी (Hindi)' },
    ],
    types: NOTIFICATION_TYPES.filter(([t]) => !allowed || allowed.includes(t)).map(([type, label, hint]) => ({ type, label, hint, push: !notificationSettings.muted.has(type) })),
  };
};
on('GET', '/vendor/dashboard/api/notifications/settings/', ({ db }) => [200, notificationSettingsPayload(db)]);
on('PATCH', '/vendor/dashboard/api/notifications/settings/', ({ db, body }) => {
  const notificationSettings = notificationPrefs(db);
  const types = notificationSettingsPayload(db).types.map((t) => t.type);
  if (body.language !== undefined && !['en', 'hi'].includes(body.language)) return [400, { language: ['Choose English or Hindi.'] }];
  if (body.push && Object.entries(body.push).some(([k, v]) => !types.includes(k) || typeof v !== 'boolean')) return [400, { push: [`Give true or false for any of: ${types.join(', ')}.`] }];
  if (body.language) notificationSettings.language = body.language;
  for (const [k, on] of Object.entries(body.push ?? {})) (on ? notificationSettings.muted.delete(k) : notificationSettings.muted.add(k));
  return [200, notificationSettingsPayload(db)];
});
on('POST', '/vendor/dashboard/api/notifications/read-all/', ({ db }) => {
  const n = db.serverNotifications.filter((x) => !x.is_read);
  n.forEach((x) => (x.is_read = true));
  return [200, { marked_read: n.length }];
});
on('POST', '/vendor/dashboard/api/notifications/:id/read/', ({ db, params }) => {
  const n = db.serverNotifications.find((x) => x.id === Number(params.id));
  if (!n) return [404, { detail: 'Not found.' }];
  n.is_read = true;
  return [200, n];
});
on('GET', '/vendor/dashboard/api/customers/', ({ db, query }) => {
  const q = (query.get('q') ?? '').toLowerCase();
  let rows = db.customers().filter((c) => !q || c.name.toLowerCase().includes(q) || (!c.contact_masked && c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '~')));
  const ordering = query.get('ordering') ?? '-last_activity';
  rows = rows.sort((a, b) =>
    ordering === '-spend' ? Number(b.total_spend) - Number(a.total_spend)
      : ordering === '-orders' ? b.orders_count + b.bookings_count - (a.orders_count + a.bookings_count)
        : ordering === 'name' ? a.name.localeCompare(b.name)
          : (b.last_activity_at ?? '').localeCompare(a.last_activity_at ?? ''),
  );
  const list = rows.map(({ orders: _o, bookings: _b, ...c }) => c);
  return [200, {
    ...paginate(list, query, 20),
    totals: {
      customers: list.length,
      repeat_customers: list.filter((c) => c.orders_count + c.bookings_count > 1).length,
      total_spend: list.reduce((s, c) => s + Number(c.total_spend), 0).toFixed(2),
    },
  }];
});
on('GET', '/vendor/dashboard/api/customers/:key/', ({ db, params }) => {
  const c = db.customers().find((x) => x.key === params.key);
  return c ? [200, c] : [404, { detail: 'No such customer at this shop.' }];
});
on('PUT', '/vendor/dashboard/api/store/categories/', ({ db, body }) => db.setShopCategories(body?.category_ids));
on('PATCH', '/vendor/dashboard/api/store/profile/', ({ db, body }) => {
  // Like the server: a shop billing paused for overdue dues can't be reopened.
  if (!(body instanceof FormData) && body?.is_accepting_orders === true && db.billingPaused()) {
    return [400, { is_accepting_orders: ['Your shop is paused because subscription dues are overdue. Pay them under Subscription & billing and it reopens by itself.'] }];
  }
  if (!(body instanceof FormData)) {
    if (body && 'is_accepting_orders' in body) Object.assign(mockOverride(db), { override: '', until: null });
    Object.assign(db.shop, body);
  }
  return [200, { ...db.shop, paused_for_dues: db.billingPaused() }];
});
on('GET', '/vendor/dashboard/api/store/hours/', ({ db }) => [200, db.hours]);

// ─── Shop coupons (mirrors vendor_dashboard/api/views.py ShopCouponListCreateView/DetailView) ───
// Owners and managers only (area "coupons"). Codes are unique across the marketplace; WELCOME50 stands in for one
// that another shop or the platform already uses.
const couponsByDb = new WeakMap<MockDb, ShopCoupon[]>();
function mockCoupons(db: MockDb): ShopCoupon[] {
  let rows = couponsByDb.get(db);
  if (!rows) {
    const day = 86_400_000;
    const at = (d: number) => new Date(Date.now() + d * day).toISOString();
    const base = { description: '', min_order_amount: '0.00', max_discount: null, usage_limit: 0, per_customer_limit: null, new_customers_only: false, active: true };
    rows = [
      { ...base, id: 2, code: 'DIWALI20', description: 'Festive offer', discount_type: 'percentage', discount_value: '20.00', max_discount: '150.00', min_order_amount: '300.00', valid_from: at(-3), valid_to: at(10), status: 'active', used_count: 14, discount_given: '1830.00' },
      { ...base, id: 1, code: 'FIRST50', discount_type: 'fixed', discount_value: '50.00', new_customers_only: true, per_customer_limit: 1, valid_from: at(-40), valid_to: at(-10), status: 'expired', used_count: 22, discount_given: '1100.00' },
    ];
    couponsByDb.set(db, rows);
  }
  return rows;
}
const couponsForbidden = (): [number, unknown] | null => (mockRole() === 'staff' ? [403, { detail: "Your role (Staff) can't use this. Ask the shop owner." }] : null);
function couponStatus(c: Pick<ShopCoupon, 'active' | 'valid_from' | 'valid_to'>): ShopCouponStatus {
  const now = Date.now();
  if (!c.active) return 'off';
  if (now < Date.parse(c.valid_from)) return 'scheduled';
  if (now > Date.parse(c.valid_to)) return 'expired';
  return 'active';
}
function couponErrors(db: MockDb, c: Partial<ShopCoupon>, id?: number): Record<string, string[]> | null {
  const errors: Record<string, string> = {};
  const code = String(c.code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(code)) errors.code = 'Use letters and numbers only (dash and underscore allowed).';
  else if (code === 'WELCOME50' || mockCoupons(db).some((x) => x.code === code && x.id !== id)) errors.code = 'This code is already in use. Choose another one.';
  const value = Number(c.discount_value);
  if (!(value > 0)) errors.discount_value = 'Enter a discount above zero.';
  else if (c.discount_type === 'percentage' && value > 100) errors.discount_value = 'A percentage discount can be at most 100.';
  if (c.valid_from && c.valid_to && Date.parse(c.valid_from) >= Date.parse(c.valid_to)) errors.valid_to = 'The end must be after the start.';
  // DRF sends each field's errors as a list.
  return Object.keys(errors).length ? Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, [v]])) : null;
}
const money = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v).toFixed(2));
function couponFrom(body: any, prev?: ShopCoupon): ShopCoupon {
  const merged = { ...(prev ?? {}), ...body } as ShopCoupon;
  const row: ShopCoupon = {
    id: prev?.id ?? 0,
    code: String(merged.code).trim().toUpperCase(),
    description: String(merged.description ?? ''),
    discount_type: merged.discount_type === 'fixed' ? 'fixed' : 'percentage',
    discount_value: money(merged.discount_value) ?? '0.00',
    min_order_amount: money(merged.min_order_amount) ?? '0.00',
    max_discount: money(merged.max_discount),
    usage_limit: Number(merged.usage_limit ?? 0) || 0,
    per_customer_limit: merged.per_customer_limit ? Number(merged.per_customer_limit) : null,
    new_customers_only: Boolean(merged.new_customers_only),
    valid_from: merged.valid_from,
    valid_to: merged.valid_to,
    active: merged.active !== false,
    status: 'active',
    used_count: prev?.used_count ?? 0,
    discount_given: prev?.discount_given ?? '0.00',
  };
  row.status = couponStatus(row);
  return row;
}
on('GET', '/vendor/dashboard/api/coupons/', ({ db, query }) => {
  const denied = couponsForbidden();
  if (denied) return denied;
  const status = query.get('status');
  const q = (query.get('search') ?? '').toLowerCase();
  const rows = mockCoupons(db)
    .map((c) => ({ ...c, status: couponStatus(c) }))
    .filter((c) => (!status || c.status === status) && (!q || c.code.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)))
    .sort((a, b) => b.id - a.id);
  return [200, paginate(rows, query, 20)];
});
on('POST', '/vendor/dashboard/api/coupons/', ({ db, body }) => {
  const denied = couponsForbidden();
  if (denied) return denied;
  const errors = couponErrors(db, body ?? {});
  if (errors) return [400, errors];
  const rows = mockCoupons(db);
  const row = { ...couponFrom(body), id: Math.max(0, ...rows.map((c) => c.id)) + 1 };
  rows.push(row);
  return [201, row];
});
on('PATCH', '/vendor/dashboard/api/coupons/:id/', ({ db, params, body }) => {
  const denied = couponsForbidden();
  if (denied) return denied;
  const rows = mockCoupons(db);
  const i = rows.findIndex((c) => c.id === Number(params.id));
  if (i < 0) return [404, { detail: 'Not found.' }];
  const next = couponFrom(body, rows[i]);
  const errors = couponErrors(db, next, next.id);
  if (errors) return [400, errors];
  rows[i] = next;
  return [200, next];
});
on('DELETE', '/vendor/dashboard/api/coupons/:id/', ({ db, params }) => {
  const denied = couponsForbidden();
  if (denied) return denied;
  const rows = mockCoupons(db);
  const i = rows.findIndex((c) => c.id === Number(params.id));
  if (i < 0) return [404, { detail: 'Not found.' }];
  rows.splice(i, 1);
  return [204, null];
});

// ─── Holidays, shop address, own contact details (vendor_dashboard/api/shop_settings.py) ───
const holidays: { id: number; start_date: string; end_date: string; note: string }[] = [];
let holidaySeq = 1;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
on('GET', '/vendor/dashboard/api/store/holidays/', () => [200, { results: holidays.filter((h) => h.end_date >= todayIso()), max_days: 60 }]);
on('POST', '/vendor/dashboard/api/store/holidays/', ({ body }) => {
  if (mockRole() === 'staff') return [403, { detail: 'You do not have permission to perform this action.' }];
  const start = String(body?.start_date ?? '');
  const end = String(body?.end_date || start);
  if (!start || start < todayIso()) return [400, { start_date: ['Choose today or a later date.'] }];
  if (end < start) return [400, { end_date: ['The last day must be on or after the first.'] }];
  if (holidays.some((h) => h.start_date <= end && h.end_date >= start)) return [400, { start_date: ['These dates overlap a holiday you already added.'] }];
  const row = { id: holidaySeq++, start_date: start, end_date: end, note: String(body?.note ?? '').trim() };
  holidays.push(row);
  holidays.sort((a, b) => a.start_date.localeCompare(b.start_date));
  return [201, row];
});
on('DELETE', '/vendor/dashboard/api/store/holidays/:id/', ({ params }) => {
  const i = holidays.findIndex((h) => h.id === Number(params.id));
  if (i < 0) return [404, { detail: 'Holiday not found.' }];
  holidays.splice(i, 1);
  return [204, null];
});
const shopAddress = { address_line1: '12 MG Road', address_line2: '', city: 'Bengaluru', state: 'Karnataka', country: 'India', pincode: '560001', latitude: '12.975000', longitude: '77.605000' };
on('GET', '/vendor/dashboard/api/store/location/', () => [200, { ...shopAddress, can_edit: mockRole() === 'owner' }]);
on('PATCH', '/vendor/dashboard/api/store/location/', ({ db, body }) => {
  if (mockRole() !== 'owner') return [403, { detail: 'Only the shop owner can change the address.' }];
  if (body?.pincode !== undefined && !/^\d{6}$/.test(String(body.pincode))) return [400, { pincode: ['Enter a 6-digit PIN code.'] }];
  Object.assign(shopAddress, body);
  if (db.me.shop) db.me.shop.address = [shopAddress.address_line1, shopAddress.city, shopAddress.state, shopAddress.pincode].filter(Boolean).join(', ');
  return [200, { ...shopAddress, can_edit: true }];
});
const contact = (db: MockDb) => ({ phone_number: `+91${db.me.user.phone_number.slice(-10)}`, email: db.me.user.email, is_email_verified: false });
on('GET', '/vendor/dashboard/api/me/contact/', ({ db }) => [200, contact(db)]);
on('PATCH', '/vendor/dashboard/api/me/contact/', ({ db, body }) => {
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return [400, { email: ['Enter a valid email address.'] }];
  db.me.user.email = email;
  return [200, contact(db)];
});
const pendingPhone = new Map<string, string>();
on('POST', '/vendor/dashboard/api/me/contact/phone/', ({ db, body }) => {
  const digits = String(body?.phone_number ?? '').replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(digits)) return [400, { phone_number: ['Enter a 10-digit mobile number.'] }];
  if (digits === db.me.user.phone_number.slice(-10)) return [400, { phone_number: ['This is already your number.'] }];
  pendingPhone.set(digits, '123456'); // mock code
  return [200, { detail: 'We sent a code to the new number.', phone_number: `+91${digits}` }];
});
on('POST', '/vendor/dashboard/api/me/contact/phone/verify/', ({ db, body }) => {
  const digits = String(body?.phone_number ?? '').replace(/\D/g, '').slice(-10);
  if (pendingPhone.get(digits) !== String(body?.otp ?? '')) return [400, { otp: ['Invalid or expired code. Please try again.'] }];
  pendingPhone.delete(digits);
  db.me.user.phone_number = digits;
  return [200, contact(db)];
});
on('PUT', '/vendor/dashboard/api/store/hours/', ({ db, body }) => {
  db.hours = (body as any[]).map((r) => ({ day_of_week: r.day, opening_time: r.opening_time, closing_time: r.closing_time, is_open: r.is_open }));
  return [200, db.hours];
});
// Mirrors accounts/shop_hours.py: the Open/Closed switch overrides the store hours until their next change.
type MockOverride = { override: '' | 'open' | 'closed'; until: Date | null };
const mockOverrides = new WeakMap<MockDb, MockOverride>();
function mockOverride(db: MockDb): MockOverride {
  if (!mockOverrides.has(db)) mockOverrides.set(db, { override: '', until: null });
  return mockOverrides.get(db)!;
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
function mockHourFor(db: MockDb, d: Date) {
  return db.hours.find((h) => h.day_of_week === (d.getDay() + 6) % 7 && h.is_open);
}
function mockScheduleOpen(db: MockDb, now: Date) {
  const h = mockHourFor(db, now);
  const m = now.getHours() * 60 + now.getMinutes();
  return Boolean(h && m >= toMin(h.opening_time) && m < toMin(h.closing_time));
}
function mockNextOpening(db: MockDb, now: Date): Date | null {
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const h = mockHourFor(db, d);
    if (!h) continue;
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, toMin(h.opening_time));
    if (at > now) return at;
  }
  return null;
}
function mockOpenState(db: MockDb) {
  const mockOpen = mockOverride(db);
  const now = new Date();
  if (mockOpen.until && mockOpen.until <= now) Object.assign(mockOpen, { override: '', until: null });
  const scheduleOpen = mockScheduleOpen(db, now);
  const hasHours = db.hours.length > 0;
  const forced = mockOpen.override === 'open' ? true : mockOpen.override === 'closed' ? false : !hasHours || scheduleOpen;
  const next = mockNextOpening(db, now);
  return {
    is_open_now: db.shop.is_accepting_orders && !db.billingPaused() && forced,
    is_accepting_orders: db.shop.is_accepting_orders,
    override: mockOpen.override,
    override_until: mockOpen.override ? mockOpen.until?.toISOString() ?? null : null,
    schedule_open_now: scheduleOpen,
    has_hours: hasHours,
    next_opening: next?.toISOString() ?? null,
    paused_for_dues: db.billingPaused(),
  };
}
on('GET', '/vendor/dashboard/api/store/open-status/', ({ db }) => [200, mockOpenState(db)]);
on('POST', '/vendor/dashboard/api/store/open-status/', ({ db, body }) => {
  const action = (body as { action?: string } | null)?.action;
  const mockOpen = mockOverride(db);
  const now = new Date();
  const next = mockNextOpening(db, now);
  if (action === 'open') {
    if (db.billingPaused()) return [409, { detail: 'Your shop is paused because subscription dues are overdue. Pay them under Subscription & billing and it reopens by itself.' }];
    db.shop.is_accepting_orders = true;
    const outside = db.hours.length > 0 && !mockScheduleOpen(db, now);
    Object.assign(mockOpen, outside ? { override: 'open', until: next ?? new Date(now.getTime() + 3650 * 86_400_000) } : { override: '', until: null });
  } else if (action === 'close' && next && !db.billingPaused()) {
    db.shop.is_accepting_orders = true;
    Object.assign(mockOpen, { override: 'closed', until: next });
  } else if (action === 'close' || action === 'close_until_reopened') {
    db.shop.is_accepting_orders = false;
    Object.assign(mockOpen, { override: '', until: null });
  } else {
    return [400, { action: ['Choose open, close or close_until_reopened.'] }];
  }
  return [200, mockOpenState(db)];
});
// Mirrors vendor_dashboard/api/subscriptions.py.
const EVERY: Record<string, number> = { daily: 1, alternate_day: 2, every_3_days: 3, weekly: 7, biweekly: 14 };
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
function mockDelivers(r: ProductSubscriptionRow, day: Date) {
  const start = dayOf(r.start_date);
  if (r.status !== 'active' || day < start || (r.end_date && day > dayOf(r.end_date))) return false;
  const n = EVERY[r.frequency];
  if (n) return Math.round((day.getTime() - start.getTime()) / 86_400_000) % n === 0;
  if (r.frequency === 'monthly') return day.getDate() === Math.min(start.getDate(), new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate());
  return day.getMonth() === start.getMonth() && day.getDate() === start.getDate();
}
const mockSubs = new WeakMap<MockDb, ProductSubscriptionRow[]>();
function mockSubscriptions(db: MockDb): ProductSubscriptionRow[] {
  if (!mockSubs.has(db)) {
    const today = new Date();
    const ago = (n: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n));
    const plan: [number, string, number, ProductSubscriptionRow['frequency'], ProductSubscriptionRow['status'], number][] = [
      [0, 'Asha Verma', 2, 'daily', 'active', 40],
      [0, 'Ravi Kumar', 1, 'alternate_day', 'active', 9],
      [1, 'Asha Verma', 1, 'weekly', 'active', 14],
      [2, 'Meena Iyer', 3, 'every_3_days', 'active', 5],
      [3, 'Kabir Singh', 1, 'monthly', 'paused', 60],
      [1, 'Imran Shaikh', 1, 'biweekly', 'cancelled', 90],
    ];
    mockSubs.set(db, plan.map(([pi, name, qty, frequency, status, since], i) => {
      const p = db.products[pi % db.products.length];
      const start = ago(since);
      return {
        id: 500 + i, customer_key: `u${70 + i}`, customer_name: name, customer_phone: `+91•••••••${String(301 + i * 17).slice(-3)}`,
        product: { id: p.id, name: p.name, image: null, unit: null, is_active: p.is_active !== false },
        quantity: qty, frequency, frequency_display: { daily: 'Daily', alternate_day: 'Alternate Day', every_3_days: 'Every 3 Days', weekly: 'Weekly', biweekly: 'Bi-Weekly', monthly: 'Monthly', yearly: 'Yearly' }[frequency],
        status, status_display: status[0].toUpperCase() + status.slice(1), start_date: start, end_date: isoDay(new Date(dayOf(start).getTime() + 365 * 86_400_000)),
        next_delivery: null, amount_per_delivery: (Number(p.price) * qty).toFixed(2), remarks: '', created_at: dayOf(start).toISOString(),
      };
    }));
  }
  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return mockSubs.get(db)!.map((r) => {
    let next: string | null = null;
    for (let i = 0; i < 400 && !next; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      if (mockDelivers(r, d)) next = isoDay(d);
    }
    return { ...r, next_delivery: next };
  });
}
on('GET', '/vendor/dashboard/api/subscriptions/', ({ db, query }) => {
  const all = mockSubscriptions(db);
  const active = all.filter((r) => r.status === 'active');
  const today = new Date();
  const packing = (offset: number) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const map = new Map<number, { product_id: number; name: string; quantity: number; customers: number }>();
    for (const r of active.filter((x) => mockDelivers(x, day))) {
      const t = map.get(r.product.id) ?? { product_id: r.product.id, name: r.product.name, quantity: 0, customers: 0 };
      t.quantity += r.quantity;
      t.customers += 1;
      map.set(r.product.id, t);
    }
    return { date: isoDay(day), items: [...map.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  };
  const status = query.get('status') || 'active';
  const q = (query.get('q') || '').toLowerCase();
  const rows = all
    .filter((r) => (status === 'all' ? true : status === 'ended' ? r.status === 'cancelled' || r.status === 'expired' : r.status === status))
    .filter((r) => !q || r.product.name.toLowerCase().includes(q) || r.customer_name.toLowerCase().includes(q));
  return [200, {
    summary: { active: active.length, paused: all.filter((r) => r.status === 'paused').length, customers: new Set(active.map((r) => r.customer_key)).size, today: packing(0), tomorrow: packing(1) },
    ...paginate(rows, query, 25),
  }];
});
on('GET', '/vendor/dashboard/api/store/documents/', ({ db }) => [200, db.documents]);
on('PATCH', '/vendor/dashboard/api/store/documents/', ({ db, body }) => {
  db.documents = { id: 1, registration_number: '', gstin: '', pan_card: '', ...db.documents, ...body };
  return [200, db.documents];
});

// ─── Dashboard ───
on('GET', '/vendor/dashboard/api/dashboard/', ({ db }) => [200, db.dashboard()]);
on('GET', '/api/v2/vendors/service-dashboard/', ({ db }) => [200, db.serviceDashboard()]);

// ─── Orders ───
on('GET', '/vendor/dashboard/api/orders/', ({ db, query }) => {
  const status = query.get('status') ?? 'all';
  const q = (query.get('q') ?? '').toLowerCase();
  const rows = db.orders
    .filter((o) => status === 'all' || o.status === status)
    .filter((o) => !q || o.customer_name.toLowerCase().includes(q) || o.customer_phone.includes(q) || String(o.id) === q)
    .filter((o) => { const kind = query.get('kind'); return !kind || (kind === 'subscription') === Boolean(o.subscription); })
    .map(db.orderListItem);
  return [200, paginate(rows, query)];
});
on('GET', '/vendor/dashboard/api/orders/poll/', ({ db, query }) => {
  const since = Number(query.get('since') ?? 0);
  // Like the server: subscription orders are announced at opening time, not by the new-order poll.
  const rows = db.orders
    .filter((o) => o.id > since && !(o.subscription && Date.now() < new Date(o.subscription.actionable_from).getTime()))
    .map(db.orderListItem);
  return [200, { orders: rows, latest_id: rows[0]?.id ?? since }];
});
on('GET', '/vendor/dashboard/api/orders/:id/', ({ db, params }) => {
  const o = db.orders.find((x) => x.id === Number(params.id));
  return o ? [200, db.orderDetail(o)] : [404, { detail: 'Not found.' }];
});
on('POST', '/vendor/dashboard/api/orders/:id/action/', ({ db, params, body }) => {
  const o = db.orders.find((x) => x.id === Number(params.id));
  if (!o) return [404, { detail: 'Not found.' }];
  const result = db.applyOrderAction(o, body.action, body.note, { delivery_by: body.delivery_by, cash_collected: body.cash_collected });
  return result ? [400, { action: result }] : [200, db.orderDetail(o)];
});
on('GET', '/api/v2/vendors/orders/', ({ db, query }) => {
  const rows = (query.get('source') ? db.orders.filter((o) => o.source === query.get('source')) : db.orders)
    .slice()
    // Like the API: newest first (offline POS sales by when they were sold).
    .sort((a, b) => (Date.parse(b.source === 'pos' ? b.delivered_at ?? b.created_at : b.created_at) - Date.parse(a.source === 'pos' ? a.delivered_at ?? a.created_at : a.created_at)) || b.id - a.id);
  // Like the API: per-row counts are annotated, the items themselves are not listed.
  const counted = rows.map(({ items, ...o }) => ({
    ...o,
    item_count: (items ?? []).reduce((n, i) => n + i.quantity, 0),
    product_count: (items ?? []).length,
  }));
  return [200, paginate(counted, query)];
});
on('GET', '/api/v2/vendors/orders/:id/', ({ db, params }) => {
  const o = db.orders.find((x) => x.id === Number(params.id));
  return o ? [200, o] : [404, { detail: 'Not found.' }];
});
on('GET', '/api/v2/delivery/nearby-partners/', () => [200, [{ id: '5f1e2c1a-0000-4000-8000-000000000001', name: 'Ravi Kumar', vehicle_type: 'bike' }, { id: '5f1e2c1a-0000-4000-8000-000000000002', name: 'Sunita Devi', vehicle_type: 'scooter' }]]);
on('POST', '/api/v2/o/vendor-orders/:id/assign-delivery/', () => [200, { assignment_id: 11, status: 'assigned' }]);

// ─── Products / stock ───
on('GET', '/vendor/dashboard/api/products/', ({ db, query }) => {
  const s = (query.get('search') ?? '').toLowerCase();
  const status = query.get('status');
  const rows = db.products
    .filter((p) => !s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || (p.barcode ?? '').toLowerCase().includes(s))
    .filter((p) => (status === 'active' ? p.is_active : status === 'inactive' ? !p.is_active : status === 'low_stock' ? p.stock <= p.low_stock_threshold : true))
    .map(db.productListItem);
  return [200, paginate(rows, query)];
});
// Like the server, a barcode (or generate_barcode) sent with the create is saved with it, or nothing is saved.
on('POST', '/vendor/dashboard/api/products/', ({ db, body }) => {
  const code = typeof body?.barcode === 'string' ? body.barcode.trim() : '';
  if (code && db.products.some((p) => p.barcode === code)) return [400, { barcode: ['Another product in your shop already uses this barcode.'] }];
  const p = db.createProduct(body);
  if (code) Object.assign(p, { barcode: code, barcode_type: body.barcode_type ?? null });
  else if (body?.generate_barcode) Object.assign(p, { barcode: `TNBS001${String(p.id).padStart(6, '0')}`, barcode_type: 'CODE128' });
  return [201, p];
});
on('GET', '/api/v2/vendors/barcodes/settings/', () => [200, { auto_generate: false, default_config: {}, sheet_signature: '', next_position: 0, updated_at: new Date().toISOString() }]);
on('GET', '/vendor/dashboard/api/brands/', () => [200, [{ id: 1, name: 'Amul' }, { id: 2, name: 'Britannia' }, { id: 3, name: 'Mother Dairy' }]]);
on('GET', '/vendor/dashboard/api/products/:id/', ({ db, params }) => {
  const p = db.products.find((x) => x.id === Number(params.id));
  return p ? [200, p] : [404, { detail: 'Not found.' }];
});
on('PATCH', '/vendor/dashboard/api/products/:id/', ({ db, params, body }) => {
  const p = db.products.find((x) => x.id === Number(params.id));
  if (!p) return [404, { detail: 'Not found.' }];
  if (!(body instanceof FormData)) Object.assign(p, body, { updated_at: new Date().toISOString() });
  return [200, p];
});
on('DELETE', '/vendor/dashboard/api/products/:id/', ({ db, params }) => {
  db.products = db.products.filter((x) => x.id !== Number(params.id));
  return [204, null];
});
on('GET', '/api/v2/vendors/product/:id', ({ db, params }) => {
  const p = db.products.find((x) => x.id === Number(params.id));
  return p ? [200, db.v2Product(p)] : [404, { detail: 'Not found.' }];
});
on('GET', '/api/v2/vendors/products', ({ db, query }) => [200, paginate(db.products.map(db.v2Product), query)]);
// Like the server: only the shop's products are touched; delete is a soft delete (hidden from every list).
on('POST', '/vendor/dashboard/api/products/bulk/', ({ db, body }) => {
  const action = body?.action as 'activate' | 'deactivate' | 'delete';
  const ids: number[] = Array.isArray(body?.product_ids) ? body.product_ids : [];
  if (!['activate', 'deactivate', 'delete'].includes(action)) return [400, { action: ['"' + String(action) + '" is not a valid choice.'] }];
  if (!ids.length) return [400, { product_ids: ['Ensure this field has at least 1 elements.'] }];
  const found = new Set(db.products.filter((p) => ids.includes(p.id)).map((p) => p.id));
  if (action === 'delete') db.products = db.products.filter((p) => !found.has(p.id));
  else db.products.filter((p) => found.has(p.id)).forEach((p) => (p.is_active = action === 'activate'));
  return [200, { action, count: found.size, not_found: ids.filter((i) => !found.has(i)) }];
});
on('GET', '/api/v2/vendors/barcode/scan/', ({ db, query }) => {
  const p = db.products.find((x) => x.barcode === query.get('barcode'));
  return p ? [200, db.v2Product(p)] : [404, { found: false, message: 'No product found with this barcode' }];
});
on('POST', '/api/v2/vendors/barcode/register/vendor-product/', ({ db, body }) => {
  if (db.products.some((p) => p.barcode === body.barcode && p.id !== body.product_id)) return [400, { error: 'This barcode is already registered to another product in your shop' }];
  const p = db.products.find((x) => x.id === body.product_id);
  if (p) Object.assign(p, { barcode: body.barcode, barcode_type: body.barcode_type });
  return [200, { message: 'Barcode registered successfully' }];
});
on('GET', '/api/v2/categories/', ({ db, query }) => [200, paginate(db.categories, query, 100)]);
on('GET', '/api/v2/units/', ({ db }) => [200, db.units]);
on('GET', '/vendor/dashboard/api/products/master-catalog/', ({ db, query }) => {
  const q = (query.get('search') ?? '').toLowerCase();
  const added = new Set(db.products.map((p) => p.name));
  const rows = db.masterCatalog
    .filter((m) => !q || [m.name, m.sku, m.brand_name ?? '', m.barcode ?? ''].some((v) => v.toLowerCase().includes(q)))
    .map((m) => ({ ...m, already_added: m.already_added || added.has(m.name) }));
  return [200, paginate(rows, query)];
});
on('POST', '/vendor/dashboard/api/products/bulk-add/', ({ db, body }) => db.bulkAdd(body));
on('GET', '/vendor/dashboard/api/store/qr/', ({ db }) => [200, db.qrPayload()]);
on('POST', '/vendor/dashboard/api/store/qr/', ({ db, body }) => db.createQr(body?.table_number ?? ''));
on('POST', '/api/v2/vendors/orders/:id/delivery/retry/', ({ db, params }) => db.riderSearch(Number(params.id), 'retry'));
on('POST', '/api/v2/vendors/orders/:id/delivery/stop/', ({ db, params }) => db.riderSearch(Number(params.id), 'stop'));
on('GET', '/api/v2/vendors/stock/summary/', ({ db }) => [200, db.stockSummary()]);
on('GET', '/api/v2/vendors/stock/', ({ db, query }) => {
  const s = (query.get('search') ?? '').toLowerCase();
  let rows = db.products.filter((p) => !s || [p.name, p.sku, p.barcode ?? ''].some((v) => v.toLowerCase().includes(s)));
  if (query.get('low_stock')) rows = rows.filter((p) => p.stock > 0 && p.stock <= 10);
  if (query.get('out_of_stock') === 'true') rows = rows.filter((p) => p.stock === 0);
  return [200, paginate(rows.map(db.stockItem), query)];
});
on('POST', '/api/v2/vendors/stock/update/', ({ db, body }) => db.updateStock(body));
on('GET', '/api/v2/vendors/stock/movements/', ({ db, query }) => [200, paginate(db.listStockMovements(query), query, 25)]);

// ─── POS ───
on('GET', '/api/v2/vendors/pos/lookup/', ({ db, query }) => {
  const barcode = query.get('barcode');
  if (barcode) {
    const p = db.products.find((x) => x.barcode === barcode && x.is_active);
    return p ? [200, db.posProduct(p)] : [404, { detail: 'No product found for this barcode.' }];
  }
  const q = (query.get('q') ?? '').toLowerCase();
  return [200, db.products.filter((p) => p.is_active && p.name.toLowerCase().includes(q)).slice(0, 20).map(db.posProduct)];
});
on('POST', '/api/v2/vendors/pos/checkout/', ({ db, body, headers }) => db.posCheckout(body, headers['idempotency-key']));
on('POST', '/api/v2/vendors/pos/orders/:id/receipt/whatsapp/', ({ db, params, body }) => db.posSendReceipt(Number(params.id), body));
on('POST', '/api/v2/vendors/pos/orders/:id/refund/', ({ db, params, body, headers }) => db.posRefund(Number(params.id), body, headers['idempotency-key']));
on('POST', '/api/v2/vendors/pos/orders/:id/payment/', ({ db, params }) => db.confirmPosPayment(Number(params.id)));
on('GET', '/api/v2/vendors/pos/tabs/', ({ db, query }) => db.listPosTabs(query.get('status') || 'open'));
on('POST', '/api/v2/vendors/pos/tabs/', ({ db, body }) => db.openPosTab(body));
on('GET', '/api/v2/vendors/pos/tabs/:id/', ({ db, params }) => db.posTab(Number(params.id)));
on('POST', '/api/v2/vendors/pos/tabs/:id/settle/', ({ db, params, body }) => db.settlePosTab(Number(params.id), body));
on('POST', '/api/v2/vendors/pos/tabs/:id/cancel/', ({ db, params }) => db.cancelPosTab(Number(params.id)));

// ─── Services / bookings / employees ───
on('GET', '/vendor/dashboard/api/services/', ({ db, query }) =>
  [200, paginate(db.shopServices.map((s) => ({ ...s, service_name: s.custom_name || db.catalogName(s.service), catalogue_name: db.catalogName(s.service) })), query)],
);
// Like the server: the shop's own name/description, catalogue text alongside, and gallery photos.
const serviceDetail = (db: MockDb, s: any) => {
  const c = db.catalog.find((x: { id: string }) => x.id === s.service);
  return { custom_name: '', custom_description: '', images: [], ...s, catalogue_name: c?.name ?? '', catalogue_description: c?.description ?? '' };
};
on('GET', '/vendor/dashboard/api/services/:id/', ({ db, params }) => {
  const s = db.shopServices.find((x) => x.id === Number(params.id));
  return s ? [200, serviceDetail(db, s)] : [404, { detail: 'Not found.' }];
});
on('PATCH', '/vendor/dashboard/api/services/:id/', ({ db, params, body }) => {
  const s = db.shopServices.find((x) => x.id === Number(params.id));
  if (!s) return [404, { detail: 'Not found.' }];
  const data = body instanceof FormData ? Object.fromEntries([...body.entries()].filter(([k]) => k !== 'cover_image')) : body;
  for (const k of ['custom_name', 'custom_description'] as const) if (typeof data[k] === 'string') data[k] = data[k].trim();
  if ((data.custom_name ?? '').length > 120) return [400, { custom_name: ['Ensure this field has no more than 120 characters.'] }];
  Object.assign(s, data);
  return [200, serviceDetail(db, s)];
});
on('POST', '/vendor/dashboard/api/services/:id/images/', ({ db, params, body }) => {
  const s = db.shopServices.find((x) => x.id === Number(params.id));
  if (!s) return [404, { detail: 'Not found.' }];
  if (mockRole() === 'staff') return [403, { detail: 'Your role cannot do this.' }];
  s.images ??= [];
  if (s.images.length >= 8) return [400, { image: ['A service can have at most 8 photos.'] }];
  if (!(body instanceof FormData) || !body.get('image')) return [400, { image: ['Choose a photo.'] }];
  const img = { id: Date.now() + s.images.length, url: `https://placehold.co/600x400?text=Photo+${s.images.length + 1}` };
  s.images.push(img);
  return [201, img];
});
on('DELETE', '/vendor/dashboard/api/services/:id/images/:imageId/', ({ db, params }) => {
  const s = db.shopServices.find((x) => x.id === Number(params.id));
  const before = s?.images?.length ?? 0;
  if (s?.images) s.images = s.images.filter((i: { id: number }) => i.id !== Number(params.imageId));
  return s && s.images.length < before ? [204, null] : [404, { detail: 'Not found.' }];
});
on('POST', '/vendor/dashboard/api/services/', ({ db, body }) => {
  const s = { id: db.shopServices.length + 1, cover_image: null, created_at: new Date().toISOString(), ...body };
  db.shopServices.push(s);
  return [201, s];
});
on('GET', '/api/v2/services/', ({ db, query }) => [200, paginate(db.catalog, query, 100)]);
on('GET', '/vendor/dashboard/api/bookings/', ({ db, query }) => {
  const status = query.get('status') ?? 'all';
  return [200, paginate(db.bookings.filter((b) => status === 'all' || b.status === status), query)];
});
on('GET', '/vendor/dashboard/api/bookings/poll/', ({ db, query }) => {
  const since = Number(query.get('since') ?? 0);
  const rows = db.bookings.filter((b) => b.id > since);
  return [200, { bookings: rows, latest_id: rows[0]?.id ?? since }];
});
on('GET', '/vendor/dashboard/api/bookings/:id/', ({ db, params }) => {
  const b = db.bookings.find((x) => x.id === Number(params.id));
  return b ? [200, db.bookingDetail(b)] : [404, { detail: 'Not found.' }];
});
on('POST', '/vendor/dashboard/api/bookings/:id/action/', ({ db, params, body }) => {
  const b = db.bookings.find((x) => x.id === Number(params.id));
  if (!b) return [404, { detail: 'Not found.' }];
  const problem = db.applyBookingAction(b, body);
  return problem ? [400, problem] : [200, db.bookingDetail(b)];
});
on('GET', '/api/v2/shops/providers/list/', ({ db, query }) => [200, paginate(db.providers, query, 100)]);
on('POST', '/api/v2/shops/providers/create/', ({ db, body }) => db.createProvider(body));
on('PATCH', '/api/v2/shops/providers/:id/', ({ db, params, body }) => db.updateProvider(Number(params.id), body));
on('DELETE', '/api/v2/shops/providers/:id/', ({ db, params }) => db.removeProvider(Number(params.id)));
on('GET', '/api/v2/shops/providers/:id/availability/', ({ db, params, query }) => [200, db.providerAvailability(Number(params.id), query.get('date'))]);
on('POST', '/api/v2/shops/providers/:id/availability/', ({ db, params, body }) => {
  db.availability[Number(params.id)] = body.provider_availability.map((r: any, i: number) => ({ id: i + 1, ...r }));
  return [200, { message: 'Provider availability updated successfully' }];
});

// ─── Wallet ───
on('GET', '/vendor/dashboard/api/wallet/', ({ db }) => [200, { wallet: { id: 1, balance: db.balance.toFixed(2) }, pending_payout: db.pendingWithdrawals().toFixed(2), transactions: db.transactions }]);
// Like the server: ₹350 always stays in the wallet and can't be withdrawn.
on('GET', '/api/v2/vendors/wallet/balance/', ({ db }) => {
  // Lifetime totals like wallet/totals.py: recharges, other credits, completed withdrawals, refunds.
  const sum = (rows: { amount: string | number }[]) => rows.reduce((n, r) => n + Number(r.amount), 0).toFixed(2);
  const credits = db.transactions.filter((t) => t.transaction_type === 'credit');
  const isRecharge = (t: { description: string }) => /recharge/i.test(t.description);
  const isRefund = (t: { description: string }) => /^refund/i.test(t.description);
  return [200, {
    balance: db.balance.toFixed(2), available_balance: db.withdrawable().toFixed(2), pending_withdrawals: db.pendingWithdrawals().toFixed(2), minimum_balance: '350.00',
    total_added: sum(credits.filter(isRecharge)), total_earnings: sum(credits.filter((t) => !isRecharge(t) && !isRefund(t))),
    total_withdrawn: sum(db.withdrawals.filter((w) => w.status === 'completed')), total_subscription_charges: '0.00',
    total_refunds: sum(credits.filter(isRefund)), total_adjustments: '0.00',
  }];
});
// Mirrors wallet/recharge.py (recharge_quote / start_recharge / complete_recharge): 2% gateway charges + 18% GST on
// them, on top of the wallet amount. The mock has no Razorpay: its key tells the portal to skip the checkout.
const mockRecharges = new Map<string, { amount: number; done: boolean }>();
const paise = (rupees: number) => Math.round(rupees * 100);
function rechargeQuote(raw: string) {
  const amount = Number(raw);
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || amount < 10 || amount > 100000) return null;
  const fee = Math.round(paise(amount) * 0.02) / 100;
  const gst = Math.round(paise(fee) * 0.18) / 100;
  const total = (paise(amount) + paise(fee) + paise(gst)) / 100;
  return { wallet_amount: amount.toFixed(2), gateway_charges: fee.toFixed(2), gst_on_gateway_charges: gst.toFixed(2), total: total.toFixed(2) };
}
on('GET', '/api/v2/wallet/recharge/quote/', ({ query }) => {
  const quote = rechargeQuote(query.get('amount') ?? '');
  return quote ? [200, quote] : [400, { error: 'Add between ₹10 and ₹1,00,000 at a time.' }];
});
on('POST', '/api/v2/wallet/recharge/initiate/', ({ body }) => {
  const quote = rechargeQuote(String((body as { amount?: unknown } | null)?.amount ?? ''));
  if (!quote) return [400, { error: 'Add between ₹10 and ₹1,00,000 at a time.' }];
  const order_id = `order_mock_${Date.now()}`;
  mockRecharges.set(order_id, { amount: Number(quote.wallet_amount), done: false });
  return [200, { order_id, currency: 'INR', amount: paise(Number(quote.total)), razorpay_key: MOCK_RAZORPAY_KEY, ...quote }];
});
on('POST', '/api/v2/wallet/recharge/verify/', ({ db, body }) => {
  const b = (body ?? {}) as { razorpay_order_id?: string; razorpay_payment_id?: string };
  const r = b.razorpay_order_id ? mockRecharges.get(b.razorpay_order_id) : undefined;
  if (!r) return [400, { error: 'Unknown recharge.' }];
  if (!r.done) {
    r.done = true;
    db.recharge(r.amount, b.razorpay_payment_id ?? '');
  }
  return [200, { message: 'Wallet recharged successfully', balance: db.balance.toFixed(2) }];
});
on('GET', '/api/v2/wallet/transactions/', ({ db, query }) => [200, paginate(db.transactions, query)]);
on('GET', '/api/v2/vendors/bank-accounts/', ({ db }) => [200, db.bankAccounts]);
on('POST', '/vendor/dashboard/api/bank-accounts/', ({ db, body }) => [201, db.addBankAccount(body)]);
on('DELETE', '/vendor/dashboard/api/bank-accounts/:id/', ({ db, params }) => {
  db.bankAccounts = db.bankAccounts.filter((a) => a.id !== Number(params.id));
  return [204, null];
});
on('GET', '/api/v2/vendors/withdrawals/', ({ db, query }) => [200, paginate(db.withdrawals, query)]);
on('GET', '/api/v2/vendors/withdrawals/:id/', ({ db, params }) => {
  const w = db.withdrawals.find((x) => x.id === Number(params.id));
  return w ? [200, w] : [404, { detail: 'Not found.' }];
});
on('POST', '/api/v2/vendors/withdrawals/', ({ db, body, headers }) => db.createWithdrawal(body, headers['idempotency-key']));

// ─── Chat ───
on('GET', '/api/v2/chat/conversations/', ({ db, query }) => [200, paginate(db.threadList(), query, 20)]);
on('GET', '/api/v2/chat/conversations/:key/messages/', ({ db, params, query }) => [200, paginate([...(db.messages[params.key] ?? [])].reverse(), query, 20)]);
on('POST', '/api/v2/chat/conversations/:key/messages/', ({ db, params, body }) => [201, db.sendMessage(params.key, body instanceof FormData ? String(body.get('text') ?? '') : body.text)]);
on('POST', '/api/v2/chat/conversations/:key/read/', ({ db, params }) => [200, { message_ids: db.markRead(params.key) }]);
on('POST', '/api/v2/chat/conversations/:key/close/', ({ db, params }) => {
  const t = db.threads.find((x) => x.id === params.key);
  if (!t) return [404, { detail: 'Not found.' }];
  t.status = 'CLOSED';
  return [200, t];
});

// ─── Onboarding ───
on('GET', '/api/vendor-onboarding/categories/', ({ db }) => [200, db.onboardingCategories]);
on('POST', '/api/vendor-onboarding/send-otp/', () => [200, { detail: 'OTP has been sent to your phone.' }]);
on('POST', '/api/vendor-onboarding/verify-otp/', ({ body }) => (body.otp === '1234' ? [200, { verified: true }] : [400, { detail: 'Invalid or expired OTP.', verified: false }]));
on('POST', '/api/vendor-onboarding/applications/', ({ db, body }) => {
  const fd = body as FormData;
  if (!e164(fd.get('phone'))) return [400, { phone: ['Phone must be +91 followed by 10 digits.'] }];
  const categoryIds = fd.getAll('category_ids').map(Number);
  const product = categoryIds.some((id) => id === 10 || id === 11);
  const id = db.applications.length + 1;
  const app: ApplicantApplication = {
    id,
    application_number: `VA-MOCK-${String(id).padStart(4, '0')}`,
    vendor_type: product ? 'product' : 'service',
    vendor_name: String(fd.get('vendor_name')),
    business_name: String(fd.get('business_name')),
    phone: String(fd.get('phone')),
    status: 'under_review',
    status_display: 'Under Review',
    admin_review_note: '',
    requested_documents_note: '',
    product_selections: [],
    min_starter_products: 5,
    requires_starter_products: product,
    can_edit_products: product,
    can_sign_in: false,
    selection_token: product ? `mock-token-${id}` : null,
    created_at: new Date().toISOString(),
    approved_at: null,
    activated_at: null,
    rejected_at: null,
  };
  db.applications.push(app);
  // What the form sent, for the e2e tests (files by name only).
  (window as unknown as { __mockLastApplication?: Record<string, string> }).__mockLastApplication = Object.fromEntries(
    [...fd.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : `file:${v.name}`]),
  );
  return [201, app];
});
// The mock catalogue isn't filed under the onboarding categories, so the category filter is ignored here.
on('GET', '/api/vendor-onboarding/master-products/', ({ db, query }) => {
  const q = (query.get('search') ?? '').toLowerCase();
  const rows = db.masterCatalog
    .filter((m) => !q || [m.name, m.brand_name ?? ''].some((v) => v.toLowerCase().includes(q)))
    .map(({ id, name, image, brand_name, category_name, unit_name, selling_price, max_retail_price }) => ({ id, name, image, brand_name, category: null, category_name, unit_name, selling_price, max_retail_price }));
  return [200, paginate(rows, query, 24)];
});
on('POST', '/api/vendor-onboarding/applications/status/', ({ db, body }) => {
  if (body?.otp !== '1234') return [400, { detail: 'Invalid or expired OTP.' }];
  const digits = String(body.phone).replace(/\D/g, '').slice(-10);
  return [200, { applications: db.applications.filter((a) => a.phone.replace(/\D/g, '').slice(-10) === digits) }];
});
on('PUT', '/api/vendor-onboarding/applications/:id/products/', ({ db, params, body }) => {
  const app = db.applications.find((a) => a.id === Number(params.id));
  if (!app || body?.token !== `mock-token-${params.id}`) return [403, { detail: 'This link has expired. Check your application status again to continue.' }];
  if (!app.can_edit_products) return [409, { detail: 'This application has already been reviewed; starter products can no longer be changed.' }];
  const result = db.starterSelections(body.items);
  if ('error' in result) return result.error;
  app.product_selections = result.selections;
  return [200, app];
});

// ─── Printing orders ───
const PS = '/api/v1/print-shop/vendor';
on('GET', '/api/v1/print-shop/agent/latest/', () => [200, {
  version: '1.0.0',
  size: 18_350_080,
  sha256: 'a3f1c2d4e5b6a7980123456789abcdef0123456789abcdef0123456789abcdef',
  uploaded_at: '2026-12-12T10:00:00Z',
  download_url: 'https://api.example.com/api/v1/print-shop/agent/download/',
}]);
// ─── B2B wholesale (api-services apps.wholesale) ───
const WS = '/vendor/dashboard/api/wholesale';
on('GET', `${WS}/status/`, ({ db }) => db.wholesale.status());
on('GET', `${WS}/seller/`, ({ db }) => db.wholesale.seller());
on('PATCH', `${WS}/seller/`, ({ db, body }) => db.wholesale.updateSeller(body ?? {}));
on('POST', `${WS}/seller/submit/`, ({ db }) => db.wholesale.submit());
on('POST', `${WS}/seller/documents/`, ({ db, body }) => db.wholesale.uploadDocument(body));
on('DELETE', `${WS}/seller/documents/:id/`, ({ db, params }) => db.wholesale.deleteDocument(Number(params.id)));
on('GET', `${WS}/offers/`, ({ db, query }) => {
  const denied = db.wholesale.guard();
  return denied ?? [200, paginate(db.wholesale.listOffers(query), query, 20)];
});
on('POST', `${WS}/offers/`, ({ db, body }) => db.wholesale.createOffer(body ?? {}));
on('PATCH', `${WS}/offers/:id/`, ({ db, params, body }) => db.wholesale.updateOffer(Number(params.id), body ?? {}));
on('DELETE', `${WS}/offers/:id/`, ({ db, params }) => db.wholesale.deleteOffer(Number(params.id)));
on('GET', `${WS}/offers/:id/price/`, ({ db, params, query }) => db.wholesale.quote(Number(params.id), Number(query.get('quantity'))));

// Phases 2-4 (mock/wholesaleTrade.ts)
const T = (db: MockDb) => db.wholesaleTrade;
const pageOf = (db: MockDb, rows: () => unknown[], query: URLSearchParams, size = 20): [number, unknown] =>
  T(db).guard() ?? [200, paginate(rows(), query, size)];
on('GET', `${WS}/overview/`, ({ db }) => T(db).overview());
on('GET', `${WS}/buyer/`, ({ db }) => T(db).buyerProfile());
on('PATCH', `${WS}/buyer/`, ({ db, body }) => T(db).updateBuyerProfile(body ?? {}));
on('POST', `${WS}/buyer/submit/`, ({ db }) => T(db).submitBuyerProfile());
on('GET', `${WS}/market/`, ({ db, query }) => {
  const rows = T(db).market(query);
  return Array.isArray(rows) && typeof rows[0] !== 'number' ? [200, paginate(rows as unknown[], query, 20)] : (rows as [number, unknown]);
});
on('GET', `${WS}/market/compare/`, ({ db, query }) => T(db).compare(Number(query.get('master')), query.get('units') ? Number(query.get('units')) : null));
on('GET', `${WS}/market/suppliers/`, ({ db, query }) => T(db).suppliers(query));
on('GET', `${WS}/market/:id/`, ({ db, params, query }) => T(db).offer(Number(params.id), query.get('quantity') ? Number(query.get('quantity')) : null));
on('POST', `${WS}/suppliers/:id/`, ({ db, params, body }) => T(db).updateSupplier(Number(params.id), body));
on('GET', `${WS}/cart/`, ({ db }) => T(db).cart());
on('POST', `${WS}/cart/`, ({ db, body }) => T(db).addToCart(body));
on('PATCH', `${WS}/cart/:id/`, ({ db, params, body }) => T(db).updateCartItem(Number(params.id), body));
on('DELETE', `${WS}/cart/:id/`, ({ db, params }) => T(db).removeCartItem(Number(params.id)));
on('POST', `${WS}/checkout/`, ({ db, body, headers }) => T(db).checkout(body, headers['idempotency-key']));
on('POST', `${WS}/checkouts/:id/pay/`, ({ db, params }) => T(db).pay(Number(params.id)));
on('POST', `${WS}/checkouts/:id/verify/`, ({ db, params, body }) => {
  const res = T(db).verify(Number(params.id), body);
  // No supplier works behind the mock: its made-up suppliers dispatch at once, so goods receipt can be tried.
  if (res[0] === 200) T(db).orders().forEach((o) => o.checkout_id === Number(params.id) && T(db).simulateSupplier(o));
  return res;
});
on('POST', `${WS}/checkouts/:id/cancel/`, ({ db, params }) => T(db).cancelCheckout(Number(params.id)));
on('GET', `${WS}/purchases/`, ({ db, query }) => pageOf(db, () => T(db).listOrders('buyer', query), query));
on('GET', `${WS}/purchases/:id/`, ({ db, params }) => T(db).order('buyer', Number(params.id)));
on('POST', `${WS}/purchases/:id/shipments/:sid/receive/`, ({ db, params, body }) => T(db).receive(Number(params.id), Number(params.sid), body));
on('POST', `${WS}/purchases/:id/:action/`, ({ db, params, body }) => T(db).orderAction('buyer', Number(params.id), params.action, body));
on('GET', `${WS}/sales/`, ({ db, query }) => pageOf(db, () => T(db).listOrders('seller', query), query));
on('GET', `${WS}/sales/:id/`, ({ db, params }) => T(db).order('seller', Number(params.id)));
on('POST', `${WS}/sales/:id/shipments/`, ({ db, params, body }) => T(db).dispatch(Number(params.id), body));
on('POST', `${WS}/sales/:id/shipments/:sid/delivered/`, ({ db, params }) => T(db).delivered(Number(params.id), Number(params.sid)));
on('POST', `${WS}/sales/:id/:action/`, ({ db, params, body }) => T(db).orderAction('seller', Number(params.id), params.action, body));
on('GET', `${WS}/warehouses/`, ({ db }) => T(db).warehouses());
on('POST', `${WS}/warehouses/`, ({ db, body }) => T(db).saveWarehouse(null, body));
on('PATCH', `${WS}/warehouses/:id/`, ({ db, params, body }) => T(db).saveWarehouse(Number(params.id), body));
on('DELETE', `${WS}/warehouses/:id/`, ({ db, params }) => T(db).deleteWarehouse(Number(params.id)));
on('GET', `${WS}/buyers/`, ({ db, query }) => T(db).buyers(query));
on('POST', `${WS}/buyers/:id/:decision/`, ({ db, params }) => T(db).decideBuyer(Number(params.id), params.decision));
on('GET', `${WS}/prices/`, ({ db, query }) => pageOf(db, () => T(db).prices().filter((p) => !query.get('buyer') || p.buyer_shop_id === Number(query.get('buyer'))), query));
on('POST', `${WS}/prices/`, ({ db, body }) => T(db).savePrice(null, body ?? {}));
on('PATCH', `${WS}/prices/:id/`, ({ db, params, body }) => T(db).savePrice(Number(params.id), body ?? {}));
on('DELETE', `${WS}/prices/:id/`, ({ db, params }) => T(db).deletePrice(Number(params.id)));
on('GET', `${WS}/rfq/`, ({ db, query }) => pageOf(db, () => T(db).rfqList('buyer', query), query));
on('POST', `${WS}/rfq/`, ({ db, body }) => T(db).createRfq(body));
on('GET', `${WS}/rfq/:id/`, ({ db, params }) => T(db).rfq('buyer', Number(params.id)));
on('POST', `${WS}/rfq/:id/cancel/`, ({ db, params }) => T(db).cancelRfq(Number(params.id)));
on('POST', `${WS}/rfq/:id/quotations/:qid/accept/`, ({ db, params, headers }) => T(db).acceptQuotation(Number(params.id), Number(params.qid), headers['idempotency-key']));
on('GET', `${WS}/quotations/`, ({ db, query }) => pageOf(db, () => T(db).rfqList('seller', query), query));
on('GET', `${WS}/quotations/:id/`, ({ db, params }) => T(db).rfq('seller', Number(params.id)));
on('POST', `${WS}/quotations/:id/quote/`, ({ db, params, body }) => T(db).sendQuotation(Number(params.id), body));
on('POST', `${WS}/quotations/:id/withdraw/`, ({ db, params }) => T(db).withdrawQuotation(Number(params.id)));
on('GET', `${WS}/reports/sales/`, ({ db }) => T(db).report('sales'));
on('GET', `${WS}/reports/purchases/`, ({ db }) => T(db).report('purchases'));
on('GET', `${WS}/replenishment/`, ({ db, query }) => T(db).replenishment(Number(query.get('cover_days') ?? 14)));
// ─── Digital products (api-services apps.digital) ───
const DG = '/vendor/dashboard/api/digital-products';
on('GET', `${DG}/limits/`, ({ db }) => db.digital.limits());
on('GET', `${DG}/categories/`, ({ db }) => db.digital.categories());
on('GET', `${DG}/analytics/`, ({ db }) => db.digital.analytics());
on('GET', `${DG}/`, ({ db, query }) => {
  const rows = db.digital.list(query);
  return rows ? [200, paginate(rows, query)] : [404, { detail: 'Digital products are not available.' }];
});
on('POST', `${DG}/`, ({ db, body }) => db.digital.create(body));
on('GET', `${DG}/:id/`, ({ db, params }) => db.digital.detail(Number(params.id)));
on('PATCH', `${DG}/:id/`, ({ db, params, body }) => db.digital.update(Number(params.id), body));
on('DELETE', `${DG}/:id/`, ({ db, params }) => db.digital.remove(Number(params.id)));
on('POST', `${DG}/:id/upload/`, ({ db, params, body }) => db.digital.upload(Number(params.id), body));
on('GET', `${DG}/:id/status/`, ({ db, params }) => db.digital.status(Number(params.id)));
on('POST', `${DG}/:id/retry/`, ({ db, params }) => db.digital.retry(Number(params.id)));
on('POST', `${DG}/:id/publish/`, ({ db, params }) => db.digital.publish(Number(params.id)));
on('POST', `${DG}/:id/unpublish/`, ({ db, params }) => db.digital.unpublish(Number(params.id)));
on('GET', `${DG}/:id/pages/:page/`, ({ db, params }) => db.digital.page(Number(params.id)));

on('GET', `${PS}/stations/`, ({ db }) => db.printing.stations());
on('POST', `${PS}/stations/`, ({ db, body }) => db.printing.saveStation(body ?? {}));
on('PATCH', `${PS}/stations/:id/`, ({ db, body, params }) => db.printing.saveStation(body ?? {}, Number(params.id)));
on('DELETE', `${PS}/stations/:id/`, ({ db, params }) => db.printing.deleteStation(Number(params.id)));
on('POST', `${PS}/stations/:id/pairing-code/`, ({ db, params }) => db.printing.pairingCode(Number(params.id)));
on('POST', `${PS}/stations/:id/unpair/`, ({ db, params }) => db.printing.unpair(Number(params.id)));
on('GET', `${PS}/settings/`, ({ db }) => db.printing.settings());
on('GET', `${PS}/counter-qr/`, ({ db, query }) => db.printing.counterQr(query.get('download') ?? undefined));
on('PATCH', `${PS}/settings/`, ({ db, body }) => db.printing.updateSettings(body));
on('GET', `${PS}/rate-cards/`, ({ db }) => db.printing.rateCards());
on('POST', `${PS}/rate-cards/`, ({ db, body }) => db.printing.saveRateCard(body));
on('PATCH', `${PS}/rate-cards/:id/`, ({ db, body, params }) => db.printing.saveRateCard(body, Number(params.id)));
on('DELETE', `${PS}/rate-cards/:id/`, ({ db, params }) => db.printing.deleteRateCard(Number(params.id)));
on('GET', `${PS}/orders/summary/`, ({ db }) => db.printing.summary());
on('POST', `${PS}/orders/verify-pickup/`, ({ db, body }) => db.printing.verifyAny(body ?? {}));
on('GET', `${PS}/orders/`, ({ db, query }) => [200, paginate(db.printing.list(query), query, 20)]);
on('GET', `${PS}/orders/:key/`, ({ db, params }) => db.printing.detail(params.key));
on('GET', `${PS}/orders/:key/sheets/:which/`, ({ db, params }) => db.printing.sheet(params.key, params.which));
on('POST', `${PS}/orders/:key/jobs/:id/:jobAction/`, ({ db, params, body }) => db.printing.jobAction(params.key, Number(params.id), params.jobAction, body ?? {}));
on('POST', `${PS}/orders/:key/files/:id/link/`, ({ db, params, body }) => db.printing.link(params.key, Number(params.id), body?.disposition ?? 'inline'));
on('POST', `${PS}/orders/:key/:action/`, ({ db, params, body }) => db.printing.act(params.key, params.action, body ?? {}));

function fakeJwt() {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, user_id: 1 })).replace(/=+$/, '');
  return `eyJhbGciOiJub25lIn0.${payload}.mock`;
}

function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/');
  const a = path.split('/');
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) {
      // `:id` mirrors Django's <int:pk>; `:key` accepts any segment (uuids, codes).
      if (p[i] === ':id' && !/^\d+$/.test(a[i])) return null;
      params[p[i].slice(1)] = decodeURIComponent(a[i]);
    }
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

export function createMockAdapter(db: MockDb = createMockDb()) {
  return async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
    const url = new URL(config.url ?? '', 'http://mock.local');
    const path = url.pathname;
    const query = new URLSearchParams(url.search);
    Object.entries(config.params ?? {}).forEach(([k, v]) => v !== undefined && query.set(k, String(v)));
    let body: unknown = config.data;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* keep raw */
      }
    }
    const method = (config.method ?? 'get').toUpperCase();
    for (const [m, pattern, handler] of routes) {
      if (m !== method) continue;
      const params = match(pattern, path);
      if (!params) continue;
      const headers: Record<string, string> = {};
      Object.entries(AxiosHeaders.from(config.headers as never).toJSON()).forEach(([k, v]) => {
        if (v !== undefined && v !== null) headers[k.toLowerCase()] = String(v);
      });
      const [status, raw] = handler({ params, query, body, db, headers });
      // Clone so the store's frozen copies never alias the mock's mutable records.
      const data = raw === null || raw === undefined || raw instanceof Blob ? raw : structuredClone(raw);
      const response: AxiosResponse = { data, status, statusText: String(status), headers: {}, config: { ...config, headers: config.headers ?? new AxiosHeaders() } };
      if (status >= 400) throw new AxiosError(`Request failed with status code ${status}`, String(status), config, null, response);
      return response;
    }
    const response: AxiosResponse = { data: { detail: `Mock: no handler for ${method} ${path}` }, status: 404, statusText: 'Not Found', headers: {}, config };
    throw new AxiosError('Not found', '404', config, null, response);
  };
}

export function enableMockApi() {
  installMockAdapter(createMockAdapter());
  console.info('%c[mock api] enabled — sign in with any mobile number and OTP 1234', 'color:#C23C3C');
}
