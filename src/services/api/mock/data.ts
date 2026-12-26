/* Development-only fixture data for the mock API. Shapes follow the Django serializers. */
import { allowedBookingActions } from '@/features/bookings/transitions';
import type {
  PosRefund,
  ApplicantApplication,
  BillingCharge,
  BillingState,
  ReportHeadline,
  ReportSummary,
  ServerNotification,
  CustomerDetail,
  CustomerRow,
  ShopCategories,
  ShopCategoryOption,
  StockMovement,
  StarterProductSelection,
  BankAccount,
  BookingListItem,
  Category,
  ChatMessage,
  ChatThread,
  DeliveryBy,
  DeliveryChoice,
  DeliverySummary,
  MasterCatalogItem,
  CatalogService,
  OnboardingCategory,
  ProductDetail,
  Provider,
  ShopProfile,
  StoreHour,
  VendorMe,
  VendorOrderFull,
  VendorOrderStatus,
  WalletTransaction,
  Withdrawal,
} from '@/types/api';
import { createPrintingMock } from './printing';
import { createDigitalMock } from './digital';
import { createWholesaleMock } from './wholesale';
import { createWholesaleTradeMock } from './wholesaleTrade';

export type MockProduct = ProductDetail & { barcode: string | null; barcode_type: string | null; category_name: string | null };
type Product = MockProduct;
type Booking = BookingListItem & { end_time: string; created_at: string };

const TRANSITIONS: Record<string, string[]> = {
  created: ['accepted', 'rejected', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['processing', 'ready-for-pickup', 'out-for-delivery', 'cancelled'],
  processing: ['ready-for-pickup', 'out-for-delivery', 'cancelled'],
  'ready-for-pickup': ['out-for-delivery', 'cancelled'],
  'out-for-delivery': ['delivered', 'cancelled'],
};
const ACTION_TO_STATUS: Record<string, VendorOrderStatus> = {
  accept: 'accepted',
  reject: 'rejected',
  mark_preparing: 'preparing',
  mark_processing: 'processing',
  mark_ready: 'ready-for-pickup',
  mark_out_for_delivery: 'out-for-delivery',
  mark_delivered: 'delivered',
  cancel: 'cancelled',
};

function finalPrice(p: Product): number {
  const price = Number(p.price);
  if (!p.discount_type || p.discount_value == null) return price;
  const d = Number(p.discount_value);
  const v = p.discount_type === 'percentage' ? price - (price * d) / 100 : price - d;
  return Math.max(0, v);
}

const PRODUCT_DETAIL_KEYS = [
  'short_description', 'tax_percentage', 'price_includes_gst', 'brand_name', 'manufacturer_name', 'marketed_by', 'country_of_origin',
  'fssai_license_no', 'expiry_date', 'pack_count', 'net_quantity', 'net_unit', 'weight', 'length', 'width', 'height',
  'service_duration_minutes', 'service_location_required', 'is_returnable', 'is_refundable', 'seo_title',
  'seo_description', 'seo_keywords',
] as const;

export function createMockDb() {
  /** 'product' (default), 'service' or 'hybrid' -- set localStorage 'tnbs.mock.type' and reload. */
  const mockType = (() => {
    try {
      const t = localStorage.getItem('tnbs.mock.type');
      return t === 'service' || t === 'hybrid' ? t : 'product';
    } catch {
      return 'product';
    }
  })() as 'product' | 'service' | 'hybrid';
  const isService = mockType === 'service';
  const shopCategoryOptions: ShopCategoryOption[] = [
    { id: 10, name: 'Grocery', category_type: 'product', parent: null, subscription: { cost: '10.00', frequency: 'daily', grace_days: 3, description: '' } },
    { id: 11, name: 'Dairy', category_type: 'product', parent: 'Grocery', subscription: null },
    { id: 12, name: 'Bakery', category_type: 'product', parent: null, subscription: { cost: '150.00', frequency: 'monthly', grace_days: 3, description: '' } },
    { id: 20, name: 'Salon', category_type: 'service', parent: null, subscription: { cost: '70.00', frequency: 'weekly', grace_days: 3, description: '' } },
    { id: 21, name: 'Home repair', category_type: 'service', parent: null, subscription: null },
  ];
  let shopCategoryIds = mockType === 'service' ? [20] : mockType === 'hybrid' ? [10, 20] : [10, 11];
  const now = Date.now();
  const iso = (offsetMin: number) => new Date(now - offsetMin * 60_000).toISOString();

  const categories: Category[] = [
    // Dairy limits its units (Category.units); the others use every unit.
    { id: 1, name: 'Dairy', parent_category: null, category_type: 'product', units: [{ id: 3, name: 'Litre', code: 'l' }, { id: 1, name: 'Piece', code: 'pc' }] },
    { id: 2, name: 'Bakery', parent_category: null, category_type: 'product' },
    { id: 3, name: 'Beverages', parent_category: null, category_type: 'product' },
    { id: 4, name: 'Snacks', parent_category: null, category_type: 'product' },
  ];
  const names: [string, number, number, number, number][] = [
    ['Amul Taaza Milk 500ml', 1, 27, 28, 40],
    ['Amul Butter 100g', 1, 56, 58, 18],
    ['Mother Dairy Curd 400g', 1, 45, 50, 4],
    ['Paneer 200g', 1, 90, 95, 0],
    ['Brown Bread', 2, 45, 50, 12],
    ['Butter Croissant', 2, 60, 60, 7],
    ['Chocolate Muffin', 2, 40, 45, 22],
    ['Masala Chai Premix', 3, 120, 130, 9],
    ['Fresh Orange Juice 1L', 3, 110, 125, 15],
    ['Coca-Cola 750ml', 3, 40, 40, 48],
    ['Lays Classic 52g', 4, 20, 20, 60],
    ['Haldiram Bhujia 200g', 4, 55, 60, 3],
  ];
  const products: Product[] = names.map(([name, cat, price, mrp, stock], i) => ({
    id: i + 1,
    name,
    category: cat,
    category_name: categories.find((c) => c.id === cat)!.name,
    description: '',
    price: price.toFixed(2),
    mrp: mrp.toFixed(2),
    unit: 1,
    stock,
    low_stock_threshold: 5,
    image: null,
    product_type: 'PRODUCT',
    discount_type: i === 6 ? 'percentage' : null,
    discount_value: i === 6 ? '10.00' : null,
    discount_start: null,
    discount_end: null,
    is_active: i !== 11,
    sku: `SKU-${String(1000 + i)}`,
    barcode: `890100000${String(100 + i)}`,
    barcode_type: 'EAN13',
    created_at: iso(60 * 24 * (30 - i)),
    updated_at: iso(60),
  }));

  const statuses: VendorOrderStatus[] = ['created', 'created', 'accepted', 'preparing', 'ready-for-pickup', 'out-for-delivery', 'delivered', 'delivered', 'delivered', 'rejected', 'cancelled', 'delivered'];
  const customers = [
    ['Priya Sharma', '9876543210'],
    ['Rahul Verma', '9812345678'],
    ['Anita Desai', '9898989898'],
    ['', ''],
  ];
  const orders: VendorOrderFull[] = statuses.map((status, i) => {
    const [cname, cphone] = customers[i % customers.length];
    const lines = [products[i % products.length], products[(i + 3) % products.length]].map((p, j) => ({
      id: i * 10 + j,
      order: 100 + i,
      product: p.id,
      product_snapshot: { id: p.id, name: p.name, sku: p.sku },
      quantity: j + 1,
      unit_price: finalPrice(p).toFixed(2),
      line_total: (finalPrice(p) * (j + 1)).toFixed(2),
    }));
    const itemTotal = lines.reduce((s, l) => s + Number(l.line_total), 0);
    const pos = !cname;
    const shipping = pos ? 0 : 25;
    const total = itemTotal + shipping;
    return {
      id: 1100 - i,
      order: pos ? null : 5000 + i,
      vendor: 1,
      shop: 1,
      external_id: pos ? null : `TNBS-${5000 + i}`,
      customer_name: cname,
      customer_phone: cphone,
      customer_address: pos ? null : { address_line1: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
      item_total: itemTotal.toFixed(2),
      discount_amount: '0.00',
      tax_amount: '0.00',
      shipping_amount: shipping.toFixed(2),
      total_amount: total.toFixed(2),
      status: pos ? 'delivered' : status,
      status_display: status,
      source: pos ? 'pos' : 'online',
      invoice_token: crypto.randomUUID(),
      is_paid: pos || status === 'delivered',
      accepted_at: null,
      rejected_at: null,
      ready_at: null,
      out_for_delivery_at: null,
      // Order 1092 (Priya Sharma) was delivered 5 days ago, so its customer contact is past the 72 h window (masked).
      delivered_at: status === 'delivered' || pos ? iso(i === 8 ? 5 * 24 * 60 : i * 90) : null,
      cancelled_at: null,
      rejection_reason: status === 'rejected' ? 'Item out of stock' : '',
      created_at: iso(i * 95 + 5),
      updated_at: iso(i * 60),
      items: lines,
      fulfilment: pos ? null : { type: 'delivery' as const, label: 'Home delivery', table_number: '', at_shop: false },
    };
  });
  // Placed from table 4's QR code: dine-in, ready, handed over at the counter (no rider, no delivery charge).
  {
    const ready = orders[4];
    orders.push({
      ...ready,
      id: 1080,
      order: 5080,
      external_id: 'TNBS-5080',
      customer_address: null,
      shipping_amount: '0.00',
      total_amount: Number(ready.item_total).toFixed(2),
      invoice_token: crypto.randomUUID(),
      items: ready.items?.map((l) => ({ ...l, id: l.id + 1000, order: 1080 })),
      fulfilment: { type: 'dine_in', label: 'Dine-in', table_number: '4', at_shop: true },
    });
  }
  // A subscription order made at 10 PM last night for tomorrow; the shop can act on it from 7 AM tomorrow.
  {
    const p = products[0];
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    const opens = new Date(tomorrow);
    opens.setHours(7, 0, 0, 0);
    const amount = (finalPrice(p) * 2).toFixed(2);
    orders.unshift({
      ...orders[0],
      id: 1101,
      order: 5100,
      external_id: 'ORD-SUB-5100',
      customer_name: 'Meera Nair',
      customer_phone: '9845012345',
      item_total: amount,
      shipping_amount: '0.00',
      total_amount: amount,
      status: 'created',
      status_display: 'created',
      source: 'online',
      is_paid: true,
      delivered_at: null,
      rejection_reason: '',
      created_at: iso(60),
      updated_at: iso(60),
      invoice_token: crypto.randomUUID(),
      items: [{ id: 11010, order: 5100, product: p.id, product_snapshot: { id: p.id, name: p.name, sku: p.sku }, quantity: 2, unit_price: finalPrice(p).toFixed(2), line_total: amount }],
      subscription: {
        subscription_id: 42, delivery_date: day, actionable_from: opens.toISOString(), actionable: false,
        product_name: p.name, pack_label: '', sku: p.sku, quantity: 2, unit_price: finalPrice(p).toFixed(2), amount,
        payment_status: 'paid', payment_method: 'wallet',
      },
    });
  }
  const history: Record<number, { id: number; from_status: string | null; to_status: string; note: string | null; changed_by: number | null; created_at: string }[]> = {};

  const catalog: CatalogService[] = [
    { id: 'svc-1', name: 'Haircut', category_name: 'Salon', pricing_type: 'FIXED', service_type: 'ON_SITE' },
    { id: 'svc-2', name: 'AC Service', category_name: 'Appliance repair', pricing_type: 'FIXED', service_type: 'HOME_SERVICE' },
    { id: 'svc-3', name: 'Deep Cleaning', category_name: 'Cleaning', pricing_type: 'HOURLY', service_type: 'HOME_SERVICE' },
  ];
  const shopServices: any[] = [
    { id: 1, service: 'svc-1', base_price: '250.00', minimum_price: '200.00', estimated_duration_minutes: 45, service_radius_km: null, is_available: true, cover_image: null, created_at: iso(5000) },
    { id: 2, service: 'svc-2', base_price: '599.00', minimum_price: null, estimated_duration_minutes: 90, service_radius_km: '8.00', is_available: true, cover_image: null, created_at: iso(4000) },
  ];
  const providers: Provider[] = [
    { id: 1, name: 'Arjun Mehta', profile_image: null, role: 'Senior stylist', shop: 1, phone: '9900112233', specialties: 'Haircut, Beard', specializations: ['Haircut', 'Beard'], rating: '4.70', review_count: 32, experience_years: 6, is_available: true },
    { id: 2, name: 'Meena Iyer', profile_image: null, role: 'Technician', shop: 1, phone: '9900445566', specialties: 'AC, Fridge', specializations: ['AC', 'Fridge'], rating: '4.40', review_count: 12, experience_years: 3, is_available: true },
  ];
  const availability: Record<number, any[]> = {
    1: [0, 1, 2, 3, 4, 5].map((d) => ({ id: d + 1, day_of_week: d, start_time: '10:00', end_time: '19:00', is_available: true })),
    2: [],
  };
  const bookingStatuses: Booking['status'][] = ['SCHEDULED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'SCHEDULED'];
  const bookings: Booking[] = bookingStatuses.map((status, i) => ({
    id: 300 - i,
    customer_name: ['Kavya Rao', 'Imran Khan', 'Neha Gupta'][i % 3],
    customer_phone: '98450' + String(10000 + i),
    service_name: catalog[i % 2].name,
    staff: providers[i % 2].name,
    start_time: new Date(now + (i - 2) * 3 * 3600_000).toISOString(),
    end_time: new Date(now + (i - 2) * 3 * 3600_000 + 3600_000).toISOString(),
    status,
    status_display: status.replace('_', ' ').toLowerCase(),
    booking_amount: '100.00',
    total_amount: i % 2 ? '599.00' : '250.00',
    payment_status: status === 'COMPLETED' ? 'PAID' : 'PARTIALLY_PAID',
    payment_status_display: status === 'COMPLETED' ? 'Paid' : 'Partially paid',
    balance_due: i % 2 ? '499.00' : '150.00',
    created_at: iso(i * 300),
  }));

  const bookingAllowedActions = (b: Booking) => allowedBookingActions(b.status, b.payment_status, Boolean(b.vendor_confirmed_at));
  const stockMovements: StockMovement[] = [];
  const recordMovement = (p: { id: number; name: string }, type: StockMovement['movement_type'], operation: StockMovement['operation'], quantity: number, before: number, after: number, extra: Partial<StockMovement> = {}) => {
    const m: StockMovement = {
      id: stockMovements.length + 1,
      product_id: p.id,
      product_name: p.name,
      movement_type: type,
      operation,
      quantity,
      delta: after - before,
      quantity_before: before,
      quantity_after: after,
      reason: '',
      reference: '',
      actor_name: 'Ramesh Sharma',
      vendor_order_id: null,
      created_at: new Date().toISOString(),
      ...extra,
    };
    stockMovements.unshift(m);
    return m;
  };
  const posKeys = new Map<string, number>();
  const posRefunds: Record<number, { key?: string; refund: PosRefund }[]> = {};
  // Same switch as mock/index.ts: localStorage tnbs.mock.role = manager | staff.
  const mockRole = () => {
    try {
      return localStorage.getItem('tnbs.mock.role') ?? 'owner';
    } catch {
      return 'owner';
    }
  };
  // POS tabs: a running bill per table or customer (mirrors api-services /api/v2/vendors/pos/tabs/).
  type MockTab = { id: number; kind: 'table' | 'customer'; label: string; customer_name: string; customer_phone: string; note: string; status: 'open' | 'settled' | 'cancelled'; created_at: string; updated_at: string; settled_at: string | null; payment_method: string; payment_reference: string; discount_amount: string };
  const posTabs: MockTab[] = [];
  const tabName = (t: MockTab) => (t.kind === 'table' && !t.label.toLowerCase().startsWith('table') ? `Table ${t.label}` : t.label);
  const tabKey = (label: string) => label.split(/\s+/).filter(Boolean).join(' ').toLowerCase();
  const tabSummary = (t: MockTab) => {
    const rounds = orders.filter((o) => o.pos_tab === t.id);
    const sum = (xs: VendorOrderFull[]) => xs.reduce((s, o) => s + Number(o.total_amount), 0);
    const total = sum(rounds);
    const paid = sum(rounds.filter((o) => o.is_paid));
    return {
      ...t,
      display_name: tabName(t),
      order_count: rounds.length,
      item_count: rounds.reduce((s, o) => s + (o.items ?? []).reduce((n, i) => n + i.quantity, 0), 0),
      last_activity: rounds[0]?.created_at ?? null,
      total: total.toFixed(2),
      amount_paid: paid.toFixed(2),
      amount_due: (total - paid).toFixed(2),
    };
  };
  const tabDetail = (t: MockTab) => {
    const rounds = orders.filter((o) => o.pos_tab === t.id).slice().reverse();
    const lines = new Map<string, { product_id: number | null; name: string; quantity: number; unit_price: string | number; line_total: number }>();
    for (const o of rounds)
      for (const i of o.items ?? []) {
        const addons = i.product_snapshot?.addons ?? [];
        const k = `${i.product}:${i.unit_price}:${addons.map((a) => a.name).join('|')}`;
        const base = String(i.product_snapshot?.name ?? `#${i.product}`);
        const name = addons.length ? `${base} + ${addons.map((a) => a.name).join(', ')}` : base;
        const line = lines.get(k) ?? { product_id: i.product, name, quantity: 0, unit_price: i.unit_price, line_total: 0 };
        line.quantity += i.quantity;
        line.line_total += Number(i.unit_price) * i.quantity;
        lines.set(k, line);
      }
    return {
      ...tabSummary(t),
      orders: rounds,
      items: [...lines.values()].map((l) => ({ ...l, line_total: l.line_total.toFixed(2) })),
      item_total: rounds.reduce((s, o) => s + Number(o.item_total ?? 0), 0).toFixed(2),
      round_discounts: rounds.reduce((s, o) => s + Number(o.discount_amount ?? 0), 0).toFixed(2),
    };
  };
  const withdrawalKeys = new Map<string, number>();

  const serverNotifications: ServerNotification[] = [
    { id: 3, type: 'new_order', title: 'Order Created', body: 'New order TNBS-1094 has been created.', link: '/orders/1094', is_read: false, created_at: iso(5) },
    { id: 2, type: 'billing', title: 'Subscription paid', body: 'Grocery: ₹10.00 for today.', link: '/billing', is_read: false, created_at: iso(240) },
    { id: 1, type: 'withdrawal', title: 'Withdrawal paid', body: '₹1500.00 has been sent to your bank account.', link: '/wallet/withdrawals', is_read: true, created_at: iso(3000) },
  ];

  /** Set localStorage 'tnbs.mock.billing' = 'overdue' to start with unpaid dues and a paused shop. */
  const billingOverdue = (() => {
    try {
      return localStorage.getItem('tnbs.mock.billing') === 'overdue';
    } catch {
      return false;
    }
  })();
  const billingCharges: BillingCharge[] = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now - i * 86400_000);
    const unpaid = billingOverdue && i < 3;
    return {
      id: 600 - i,
      category: 'Grocery',
      frequency: 'daily' as const,
      period_start: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      amount: '10.00',
      status: unpaid ? ('failed' as const) : ('paid' as const),
      status_display: unpaid ? 'Unpaid (insufficient balance)' : 'Paid',
      attempts: 1,
      last_error: unpaid ? 'Insufficient wallet balance.' : '',
      paid_at: unpaid ? null : new Date(d.getTime() + 6 * 3600_000).toISOString(),
      note: '',
    };
  });
  let billingPausedAt: string | null = billingOverdue ? iso(60) : null;

  let balance = 12450.5;
  const transactions: WalletTransaction[] = Array.from({ length: 14 }, (_, i) => ({
    id: 900 - i,
    transaction_type: i % 4 === 3 ? 'debit' : 'credit',
    amount: (i % 4 === 3 ? 1500 : 320 + i * 41).toFixed(2),
    description: i % 4 === 3 ? 'Withdrawal payout' : `Order settlement #${1100 - i}`,
    timestamp: iso(i * 600),
    reference_id: `REF${900 - i}`,
    balance_after: null,
  }));
  let bankAccounts: BankAccount[] = [
    { id: 1, account_holder_name: 'Sharma General Store', bank_name: 'State Bank of India', account_masked: '********4521', ifsc_code: 'SBIN0001234', account_type: 'current', upi_id: null, is_primary: true, is_verified: true },
    { id: 2, account_holder_name: 'R Sharma', bank_name: 'HDFC Bank', account_masked: '********9087', ifsc_code: 'HDFC0000123', account_type: 'savings', upi_id: 'rsharma@hdfc', is_primary: false, is_verified: false },
  ];
  const withdrawals: Withdrawal[] = [
    { id: 41, amount: '1500.00', status: 'completed', status_display: 'Completed', notes: '', bank_account: 1, bank_name: 'State Bank of India', account_masked: '********4521', transaction_id: 'UTR123456789', created_at: iso(6000), processed_at: iso(5000) },
    { id: 42, amount: '2000.00', status: 'pending', status_display: 'Pending', notes: '', bank_account: 1, bank_name: 'State Bank of India', account_masked: '********4521', transaction_id: '', created_at: iso(300), processed_at: null },
  ];
  const msg = (id: string, thread: string, senderId: number, name: string, text: string, minutesAgo: number, read = true): ChatMessage => ({
    id,
    thread,
    sender: { id: senderId, name },
    sender_type: senderId === 1 ? 'VENDOR' : 'USER',
    message_type: 'TEXT',
    message: text,
    attachment: null,
    reply_to: null,
    is_read: read,
    read_at: null,
    created_at: iso(minutesAgo),
    updated_at: iso(minutesAgo),
  });
  const messages: Record<string, ChatMessage[]> = {
    'thread-1': [msg('m1', 'thread-1', 2, 'Priya Sharma', 'Is the paneer fresh today?', 12, false)],
    'thread-2': [
      msg('m2', 'thread-2', 3, 'Rahul Verma', 'Order received', 320),
      msg('m3', 'thread-2', 1, 'You', 'Glad it reached you!', 310),
      msg('m4', 'thread-2', 3, 'Rahul Verma', 'Thanks!', 300),
    ],
  };
  const threads: ChatThread[] = [
    { id: 'thread-1', customer: { id: 2, name: 'Priya Sharma', phone_number: '9876543210' }, vendor: { id: 1, business_name: 'Shop', slug: 'shop' }, shop: { id: 1, name: 'Shop' }, order_id: 5000, service_booking_id: null, status: 'ACTIVE', last_message: null, unread_count: 0, last_message_at: iso(12), created_at: iso(500) },
    { id: 'thread-2', customer: { id: 3, name: 'Rahul Verma', phone_number: '9812345678' }, vendor: { id: 1, business_name: 'Shop', slug: 'shop' }, shop: { id: 1, name: 'Shop' }, order_id: null, service_booking_id: null, status: 'ACTIVE', last_message: null, unread_count: 0, last_message_at: iso(300), created_at: iso(900) },
  ];
  const masterCatalog: MasterCatalogItem[] = [
    ['Tata Salt 1kg', 'Tata', 'Grocery', 28, 30],
    ['Aashirvaad Atta 5kg', 'ITC', 'Grocery', 245, 265],
    ['Fortune Sunflower Oil 1L', 'Adani Wilmar', 'Grocery', 155, 170],
    ['Amul Taaza Milk 500ml', 'Amul', 'Dairy', 27, 28],
    ['Britannia Good Day 200g', 'Britannia', 'Snacks', 40, 45],
    ['Maggi Noodles 280g', 'Nestle', 'Snacks', 56, 60],
    ['Red Label Tea 500g', 'Tata', 'Beverages', 270, 290],
    ['Surf Excel 1kg', 'HUL', 'Household', 135, 145],
    ['Colgate Strong Teeth 200g', 'Colgate', 'Personal care', 105, 110],
    ['Parle-G 800g', 'Parle', 'Snacks', 85, 90],
    ['Bisleri 1L', 'Bisleri', 'Beverages', 20, 20],
    ['Dettol Soap 125g', 'Reckitt', 'Personal care', 45, 50],
  ].map(([name, brand, cat, sp, mrp], i) => ({
    id: 7000 + i,
    name: String(name),
    sku: `MSTR-${7000 + i}`,
    barcode: `89040000${String(10 + i)}`,
    image: null,
    category_name: String(cat),
    unit_name: 'Piece',
    brand_name: String(brand),
    selling_price: Number(sp).toFixed(2),
    max_retail_price: Number(mrp).toFixed(2),
    is_active: true,
    already_added: i === 3,
  }));
  const qrCodes: { code: string; table_number: string | null; scan_count: number; assigned_at: string }[] = [];

  const shop: ShopProfile = {
    id: 1,
    name: isService ? 'Glow Salon & Home Services' : 'Sharma General Store',
    tagline: 'Fresh every day',
    description: 'Neighbourhood store since 1998.',
    shop_image: null,
    cover_image: null,
    delivery_time_min: 20,
    delivery_time_max: 45,
    minimum_order: '99.00',
    free_delivery_threshold: '499.00',
    delivery_mode: 'thenearbyshop',
    building_name: '',
    building_floor: null,
    building_has_lift: null,
    in_building_delivery_charge: null,
    delivery_radius_km: null,
    default_delivery_radius_km: 5,
    is_accepting_orders: !billingOverdue, // billing closed it for overdue dues
    is_service_provider: mockType !== 'product',
    business_type: mockType,
    offers_dine_in: null,
    offers_takeaway: null,
    offers_pickup: null,
    fulfilment_defaults: { dine_in: false, takeaway: false, pickup: true },
  };
  const me: VendorMe = {
    id: 1,
    business_name: shop.name,
    slug: 'sharma-general-store',
    is_verified: true,
    user: { id: 1, username: 'vendor1', email: 'owner@example.com', phone_number: '9876500000', role: 'vendor', is_phone_verified: true, is_email_verified: false },
    bda: null,
    bank_details: [],
    shop: {
      id: 1,
      name: shop.name,
      category_name: isService ? 'Salon' : 'Grocery',
      address: '12 MG Road, Bengaluru, Karnataka, 560001',
      location: { latitude: '12.975', longitude: '77.605' },
      documents: [{ id: 1, registration_number: 'REG-001', gstin: '29ABCDE1234F1Z5', pan_card: 'ABCDE1234F' }],
      is_accepting_orders: true,
    },
    wallet_balance: balance.toFixed(2),
    created_at: iso(100000),
  };

  const wholesale = createWholesaleMock(() => masterCatalog, (name) => products.find((p) => p.name === name)?.stock ?? 0);
  const db = {
    me,
    shop,
    hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, opening_time: '08:00:00', closing_time: '21:00:00', is_open: d !== 6 })) as StoreHour[],
    documents: me.shop!.documents![0] as { id: number; registration_number: string; gstin: string; pan_card: string } | null,
    categories,
    units: [{ id: 1, name: 'Piece', code: 'pc' }, { id: 2, name: 'Kilogram', code: 'kg' }, { id: 3, name: 'Litre', code: 'l' }],
    products,
    orders,
    catalog,
    shopServices,
    providers,
    availability,
    bookings,
    stockMovements,
    serverNotifications,
    transactions,
    get bankAccounts() {
      return bankAccounts;
    },
    set bankAccounts(v: BankAccount[]) {
      bankAccounts = v;
    },
    withdrawals,
    threads,
    messages,
    masterCatalog,
    qrCodes,
    get balance() {
      return balance;
    },
    printing: createPrintingMock(),
    digital: createDigitalMock(),
    wholesale,
    wholesaleTrade: createWholesaleTradeMock({
      guard: () => wholesale.guard(),
      current: () => wholesale.current(),
      masters: () => masterCatalog,
      products: () => products,
      addProduct: (p) => products.push(p),
    }),
    onboardingCategories: [
      { id: 10, name: 'Grocery', parent_category: null, category_type: 'product', children: [{ id: 11, name: 'Dairy', parent_category: 10, category_type: 'product', children: [] }] },
      { id: 20, name: 'Salon', parent_category: null, category_type: 'service', children: [] },
      { id: 21, name: 'Home repair', parent_category: null, category_type: 'service', children: [] },
    ] as OnboardingCategory[],
    applications: [] as ApplicantApplication[],

    /** Mirrors vendor_dashboard/api/categories.py. */
    shopCategories(): ShopCategories {
      const selected = shopCategoryOptions.filter((c) => shopCategoryIds.includes(c.id));
      const kinds = new Set(selected.map((c) => c.category_type));
      const type = kinds.has('product') && kinds.has('service') ? 'hybrid' : kinds.has('service') ? 'service' : 'product';
      shop.business_type = type;
      shop.is_service_provider = type !== 'product';
      shop.categories = selected.map(({ id, name, category_type }) => ({ id, name, category_type }));
      const perDay = { daily: 1, weekly: 1 / 7, monthly: 1 / 30 } as const;
      const estimate = selected.reduce((s, c) => (c.subscription ? s + Number(c.subscription.cost) * perDay[c.subscription.frequency] * 30 : s), 0);
      return { business_type: type, selected, available: shopCategoryOptions, subscription_monthly_estimate: estimate.toFixed(2), max_categories: 20 };
    },
    setShopCategories(ids: number[]): [number, unknown] {
      if (!Array.isArray(ids) || ids.length === 0) return [400, { category_ids: ['This list may not be empty.'] }];
      if (ids.some((id) => !shopCategoryOptions.some((c) => c.id === id))) return [400, { category_ids: ['Some categories do not exist or are not open to vendors.'] }];
      const before = shopCategoryIds;
      shopCategoryIds = [...new Set(ids)];
      return [200, { ...db.shopCategories(), added: shopCategoryIds.filter((i) => !before.includes(i)), removed: before.filter((i) => !shopCategoryIds.includes(i)) }];
    },

    /** Mirrors StarterProductService in api-services: ≥ 5 distinct catalogue products, price ≤ MRP. */
    starterSelections(items: { master_product_id: number; price?: string; stock?: number }[]): { error: [number, unknown] } | { selections: StarterProductSelection[] } {
      if (!Array.isArray(items) || items.length < 5) return { error: [400, { items: ['Select at least 5 products to start selling.'] }] };
      if (new Set(items.map((i) => i.master_product_id)).size !== items.length) return { error: [400, { items: ['A product is selected more than once.'] }] };
      const out: StarterProductSelection[] = [];
      for (const i of items) {
        const m = masterCatalog.find((x) => x.id === i.master_product_id);
        if (!m) return { error: [400, { items: [`These products are not available in the catalogue: ${i.master_product_id}.`] }] };
        if (i.price != null && m.max_retail_price != null && Number(i.price) > Number(m.max_retail_price)) return { error: [400, { items: [`${m.name}: selling price ${i.price} is above MRP ${m.max_retail_price}.`] }] };
        out.push({ master_product_id: m.id, name: m.name, image: m.image, brand_name: m.brand_name, unit_name: m.unit_name, max_retail_price: m.max_retail_price, catalogue_price: m.selling_price, price: i.price ?? null, opening_stock: Number(i.stock ?? 0) });
      }
      return { selections: out };
    },

    pendingWithdrawals: () => withdrawals.filter((w) => w.status === 'pending' || w.status === 'processing').reduce((s, w) => s + Number(w.amount), 0),
    catalogName: (id: string) => catalog.find((c) => c.id === id)?.name ?? 'Service',

    /** Mirrors api-services common/contact_privacy.py: contact hidden 72 h after the order closes. */
    contactPrivacy: (o: VendorOrderFull) => {
      const closed = o.status === 'delivered' ? o.delivered_at : o.status === 'cancelled' || o.status === 'rejected' ? o.updated_at : null;
      const until = closed ? new Date(new Date(closed).getTime() + 72 * 3600_000) : null;
      const masked = Boolean(until && until.getTime() <= Date.now());
      const mask = (v?: string | null) => (v ? `${v.replace(/\D/g, '').length > 10 ? '+91' : ''}${'\u2022'.repeat(7)}${v.replace(/\D/g, '').slice(-3)}` : v);
      return {
        masked,
        until: until ? until.toISOString() : null,
        phone: masked ? mask(o.customer_phone) : o.customer_phone,
        address: masked && o.customer_address ? { ...o.customer_address, phone_number: mask((o.customer_address as { phone_number?: string }).phone_number) } : o.customer_address,
      };
    },
    /** Mirrors vendor_dashboard/api/reports.py (local days; delivered orders and completed bookings count). */
    report(from: string, to: string): ReportSummary {
      const day = (iso: string) => {
        const d = new Date(iso);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const days: string[] = [];
      for (let d = new Date(`${from}T00:00:00`); day(d.toISOString()) <= to; d.setDate(d.getDate() + 1)) days.push(day(d.toISOString()));
      const headline = (f: string, t: string): ReportHeadline => {
        const os = orders.filter((o) => day(o.created_at) >= f && day(o.created_at) <= t);
        const bs = bookings.filter((b) => day(b.start_time) >= f && day(b.start_time) <= t);
        const delivered = os.filter((o) => o.status === 'delivered');
        const sum = (xs: { total_amount: string | number }[]) => xs.reduce((n, x) => n + Number(x.total_amount), 0);
        const orev = sum(delivered);
        const brev = sum(bs.filter((b) => b.status === 'COMPLETED'));
        const pos = os.filter((o) => o.source === 'pos');
        return {
          revenue: (orev + brev).toFixed(2),
          orders: {
            count: os.length, delivered: delivered.length, cancelled: os.filter((o) => o.status === 'cancelled' || o.status === 'rejected').length,
            revenue: orev.toFixed(2), average_order_value: (delivered.length ? orev / delivered.length : 0).toFixed(2),
            pos: { count: pos.length, revenue: sum(pos.filter((o) => o.status === 'delivered')).toFixed(2) },
            online: { count: os.length - pos.length, revenue: sum(delivered.filter((o) => o.source !== 'pos')).toFixed(2) },
          },
          bookings: { count: bs.length, completed: bs.filter((b) => b.status === 'COMPLETED').length, cancelled: bs.filter((b) => b.status === 'CANCELLED').length, revenue: brev.toFixed(2) },
        };
      };
      const n = days.length;
      const prevTo = new Date(`${from}T00:00:00`);
      prevTo.setDate(prevTo.getDate() - 1);
      const prevFrom = new Date(prevTo);
      prevFrom.setDate(prevFrom.getDate() - (n - 1));
      const pf = day(prevFrom.toISOString());
      const pt = day(prevTo.toISOString());
      const inRange = orders.filter((o) => o.status === 'delivered' && day(o.created_at) >= from && day(o.created_at) <= to);
      const products = new Map<string, { name: string; quantity: number; revenue: number; id: number | null }>();
      for (const o of inRange) {
        for (const i of o.items ?? []) {
          const name = i.product_snapshot?.name ?? 'Item';
          const row = products.get(name) ?? { name, quantity: 0, revenue: 0, id: i.product ?? null };
          row.quantity += i.quantity;
          row.revenue += Number(i.line_total ?? Number(i.unit_price) * i.quantity);
          products.set(name, row);
        }
      }
      const methods = new Map<string, { count: number; amount: number }>();
      inRange.forEach((o) => {
        const m = o.source === 'pos' ? 'cash' : 'cod';
        const row = methods.get(m) ?? { count: 0, amount: 0 };
        row.count += 1;
        row.amount += Number(o.total_amount);
        methods.set(m, row);
      });
      const completed = bookings.filter((b) => b.status === 'COMPLETED' && day(b.start_time) >= from && day(b.start_time) <= to);
      const services = new Map<string, { bookings: number; revenue: number }>();
      completed.forEach((b) => {
        const row = services.get(b.service_name) ?? { bookings: 0, revenue: 0 };
        row.bookings += 1;
        row.revenue += Number(b.total_amount);
        services.set(b.service_name, row);
      });
      const staff = new Map<string, { bookings: number; completed: number; revenue: number }>();
      bookings.filter((b) => b.staff && day(b.start_time) >= from && day(b.start_time) <= to).forEach((b) => {
        const row = staff.get(b.staff!) ?? { bookings: 0, completed: 0, revenue: 0 };
        row.bookings += 1;
        if (b.status === 'COMPLETED') {
          row.completed += 1;
          row.revenue += Number(b.total_amount);
        }
        staff.set(b.staff!, row);
      });
      return {
        range: { from, to, days: n },
        ...headline(from, to),
        previous: { from: pf, to: pt, ...headline(pf, pt) },
        payment_methods: [...methods].map(([method, v]) => ({ method, count: v.count, amount: v.amount.toFixed(2) })),
        top_products: [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10).map((p) => ({ product_id: p.id, name: p.name, quantity: p.quantity, revenue: p.revenue.toFixed(2) })),
        top_services: [...services].map(([name, v]) => ({ name, bookings: v.bookings, revenue: v.revenue.toFixed(2) })),
        staff: [...staff].map(([name, v], i) => ({ provider_id: i + 1, name, bookings: v.bookings, completed: v.completed, revenue: v.revenue.toFixed(2) })),
        daily: days.map((d) => {
          const os = orders.filter((o) => day(o.created_at) === d);
          const bs = bookings.filter((b) => day(b.start_time) === d);
          const orev = os.filter((o) => o.status === 'delivered').reduce((t, o) => t + Number(o.total_amount), 0);
          const brev = bs.filter((b) => b.status === 'COMPLETED').reduce((t, b) => t + Number(b.total_amount), 0);
          return { date: d, orders: os.length, order_revenue: orev.toFixed(2), bookings: bs.length, booking_revenue: brev.toFixed(2), revenue: (orev + brev).toFixed(2) };
        }),
      };
    },
    /** Mirrors vendor_dashboard/api/billing.py. */
    billing(): BillingState {
      const selected = shopCategoryOptions.filter((c) => shopCategoryIds.includes(c.id) && c.subscription);
      const perMonth = { daily: 30, weekly: 30 / 7, monthly: 1 } as const;
      const unpaid = billingCharges.filter((c) => c.status === 'failed' || c.status === 'pending');
      return {
        plans: selected.map((c) => ({ category_id: c.id, category: c.name, cost: c.subscription!.cost, frequency: c.subscription!.frequency, grace_days: c.subscription!.grace_days, description: '' })),
        monthly_estimate: selected.reduce((s, c) => s + Number(c.subscription!.cost) * perMonth[c.subscription!.frequency], 0).toFixed(2),
        due: unpaid.reduce((s, c) => s + Number(c.amount), 0).toFixed(2),
        unpaid_count: unpaid.length,
        oldest_unpaid: unpaid.length ? unpaid[unpaid.length - 1].period_start : null,
        paused: billingPausedAt !== null,
        paused_at: billingPausedAt,
        wallet_balance: (billingOverdue && unpaid.length ? 0 : balance).toFixed(2),
        charges: billingCharges,
      };
    },
    billingPaused: () => billingPausedAt !== null,
    /** Mirrors wallet/recharge.py: credit once, then (like the server's signal) pay any dues. */
    recharge(amount: number, paymentId: string) {
      balance += amount;
      transactions.unshift({ id: Date.now(), transaction_type: 'credit', amount: amount.toFixed(2), description: 'Wallet recharge', timestamp: new Date().toISOString(), reference_id: paymentId, balance_after: balance.toFixed(2) });
      const unpaid = billingCharges.filter((c) => c.status === 'failed' || c.status === 'pending');
      if (unpaid.length && balance >= unpaid.reduce((s, c) => s + Number(c.amount), 0)) db.settleBilling();
    },
    settleBilling(): [number, unknown] {
      const unpaid = billingCharges.filter((c) => c.status === 'failed' || c.status === 'pending');
      if (!unpaid.length) return [400, { detail: 'Nothing is due.' }];
      const due = unpaid.reduce((s, c) => s + Number(c.amount), 0);
      if (balance < due) return [409, { ...db.billing(), detail: 'Your wallet balance is not enough for the oldest due charge. Add money to your wallet first.' }];
      balance -= due;
      unpaid.forEach((c) => Object.assign(c, { status: 'paid', status_display: 'Paid', paid_at: new Date().toISOString(), last_error: '' }));
      const reopened = billingPausedAt !== null;
      billingPausedAt = null;
      if (reopened) db.shop.is_accepting_orders = true;
      return [200, { ...db.billing(), paid_count: unpaid.length, paid_amount: due.toFixed(2), shop_reopened: reopened }];
    },
    /** Mirrors vendor_dashboard/api/customers.py: one row per customer (by phone in the mock). */
    customers(): (CustomerRow & { orders: CustomerDetail['orders']; bookings: CustomerDetail['bookings'] })[] {
      const map = new Map<string, CustomerRow & { orders: CustomerDetail['orders']; bookings: CustomerDetail['bookings']; visible: boolean; raw: string }>();
      const row = (phone: string, name: string) => {
        const digits = phone.replace(/\D/g, '').slice(-10);
        if (digits.length < 10) return null;
        const key = `p${digits}`;
        if (!map.has(key)) {
          map.set(key, { key, name, phone, raw: phone, contact_masked: false, visible: false, orders_count: 0, bookings_count: 0, total_spend: '0.00', last_activity_at: null, last_order_id: null, last_booking_id: null, orders: [], bookings: [] });
        }
        return map.get(key)!;
      };
      for (const o of orders) {
        const c = row(o.customer_phone ?? '', o.customer_name);
        if (!c) continue;
        c.orders_count += 1;
        c.visible = c.visible || !db.contactPrivacy(o).masked;
        if (o.status === 'delivered') c.total_spend = (Number(c.total_spend) + Number(o.total_amount)).toFixed(2);
        if (!c.last_activity_at || o.created_at > c.last_activity_at) c.last_activity_at = o.created_at;
        c.last_order_id = Math.max(c.last_order_id ?? 0, o.id);
        c.orders.push({ id: o.id, status: o.status, source: o.source ?? 'online', total_amount: o.total_amount, created_at: o.created_at });
      }
      for (const b of bookings) {
        const c = row(b.customer_phone, b.customer_name);
        if (!c) continue;
        c.bookings_count += 1;
        c.visible = c.visible || b.status === 'SCHEDULED' || b.status === 'IN_PROGRESS';
        if (b.status === 'COMPLETED') c.total_spend = (Number(c.total_spend) + Number(b.total_amount)).toFixed(2);
        const created = (b as { created_at?: string }).created_at ?? b.start_time;
        if (!c.last_activity_at || created > c.last_activity_at) c.last_activity_at = created;
        c.last_booking_id = Math.max(c.last_booking_id ?? 0, b.id);
        c.bookings.push({ id: b.id, status: b.status, service_name: b.service_name, total_amount: b.total_amount, start_time: b.start_time });
      }
      return [...map.values()].map(({ visible, raw, ...c }) => ({
        ...c,
        contact_masked: !visible,
        phone: visible ? raw : `${raw.replace(/\D/g, '').length > 10 ? '+91' : ''}${'\u2022'.repeat(7)}${raw.replace(/\D/g, '').slice(-3)}`,
      }));
    },
    orderListItem: (o: VendorOrderFull) => ({
      id: o.id,
      customer_name: o.customer_name,
      customer_phone: db.contactPrivacy(o).phone,
      contact_masked: db.contactPrivacy(o).masked,
      items_count: o.items?.length ?? 0,
      total_amount: o.total_amount,
      status: o.status,
      status_display: o.status,
      is_paid: o.is_paid,
      source: o.source,
      delivery: db.delivery(o),
      delivery_by: db.deliveryBy[o.id] ?? '',
      delivery_choice: db.deliveryChoice(o),
      subscription: o.subscription ?? null,
      fulfilment: o.fulfilment ?? null,
      created_at: o.created_at,
    }),
    orderDetail: (o: VendorOrderFull) => ({
      id: o.id,
      external_id: o.external_id,
      customer_name: o.customer_name,
      customer_phone: db.contactPrivacy(o).phone,
      customer_address: db.contactPrivacy(o).address,
      contact_masked: db.contactPrivacy(o).masked,
      contact_visible_until: db.contactPrivacy(o).until,
      item_total: o.item_total,
      discount_amount: o.discount_amount,
      tax_amount: o.tax_amount,
      shipping_amount: o.shipping_amount,
      total_amount: o.total_amount,
      status: o.status,
      status_display: o.status,
      source: o.source,
      is_paid: o.is_paid,
      rejection_reason: o.rejection_reason,
      created_at: o.created_at,
      delivered_at: o.delivered_at,
      items: o.items,
      payments: o.source === 'pos' ? [{ provider: 'cash', amount: o.total_amount, status: 'paid', created_at: o.created_at }] : [],
      refunded_amount: o.refunded_amount ?? '0.00',
      refunds: (posRefunds[o.id] ?? []).map((r) => r.refund),
      can_refund: o.source === 'pos' && o.status !== 'cancelled' && mockRole() !== 'staff' && !(o.pos_tab && posTabs.find((t) => t.id === o.pos_tab)?.status === 'open'),
      invoice_url: o.source === 'pos' ? `https://api.example.com/vendors/orders/${o.invoice_token ?? o.id}/invoice/` : null,
      receipt_whatsapp_available: o.source === 'pos' ? true : null,
      platform_order_id: o.order,
      delivery: db.delivery(o),
      delivery_by: db.deliveryBy[o.id] ?? '',
      delivery_choice: db.deliveryChoice(o),
      subscription: o.subscription ?? null,
      fulfilment: o.fulfilment ?? null,
      history: history[o.id] ?? [{ id: o.id * 10, from_status: null, to_status: 'created', note: null, changed_by: null, created_at: o.created_at }],
    }),
    deliveryOverrides: {} as Record<number, DeliverySummary['state']>,
    /** Who delivers each order (VendorOrder.delivery_by); set on accept. */
    deliveryBy: {} as Record<number, DeliveryBy>,
    /** Mirrors api-services orders/services/delivery_choice.summary. */
    deliveryChoice(o: VendorOrderFull): DeliveryChoice | null {
      if (!o.order || o.source === 'pos' || o.fulfilment?.at_shop) return null;
      const mode = db.shop.delivery_mode ?? 'thenearbyshop';
      const accepted = o.status !== 'created' && o.status !== 'rejected';
      const by = db.deliveryBy[o.id] ?? (accepted ? 'thenearbyshop' : null);
      const switchable = ['accepted', 'preparing', 'processing', 'ready-for-pickup'].includes(o.status);
      const riderCommitted = ['assigned', 'picked_up', 'delivered'].includes(db.deliveryOverrides[o.id] ?? '');
      return {
        delivery_by: by,
        shop_mode: mode,
        ask_on_accept: o.status === 'created' && mode === 'ask',
        default: mode === 'ask' ? null : mode === 'self' ? 'shop' : 'thenearbyshop',
        can_switch_to_shop: accepted && switchable && by !== 'shop' && !riderCommitted,
        can_switch_to_thenearbyshop: accepted && switchable && by === 'shop',
        delivery_charge: o.shipping_amount ?? '0.00',
        delivery_charge_to: by === 'shop' ? 'shop' : 'thenearbyshop',
      };
    },
    delivery(o: VendorOrderFull): DeliverySummary {
      if (db.deliveryBy[o.id] === 'shop') return { state: 'shop', platform_status: null, rider: null, can_retry: false, can_stop: false };
      const fulfilment = ['ready-for-pickup', 'out-for-delivery', 'delivered'].includes(o.status);
      if (!o.order || !fulfilment || o.fulfilment?.at_shop) return { state: 'not_requested', platform_status: null, rider: null, can_retry: false, can_stop: false };
      const state = db.deliveryOverrides[o.id] ?? (o.status === 'delivered' ? 'delivered' : o.status === 'out-for-delivery' ? 'picked_up' : 'not_found');
      const rider = ['assigned', 'picked_up', 'delivered'].includes(state) ? { name: 'Ravi Kumar', phone: '9900000001', vehicle_type: 'bike' } : null;
      // While on the way, the rider's last position (a few hundred metres off) and a road ETA, like the server.
      const headingTo = state === 'assigned' ? 'shop' : state === 'picked_up' ? 'customer' : null;
      const destination = headingTo === 'shop' ? { lat: 12.9716, lng: 77.5946 } : { lat: 12.9352, lng: 77.6245 };
      const seen = new Date(Date.now() - 20_000).toISOString();
      return {
        state,
        platform_status: state.toUpperCase(),
        rider,
        can_retry: ['not_found', 'stopped', 'cancelled', 'error'].includes(state) && o.status === 'ready-for-pickup',
        can_stop: ['searching', 'not_found', 'rider_found'].includes(state),
        updated_at: new Date(now - 120_000).toISOString(),
        location: headingTo
          ? { heading_to: headingTo, destination, available: true, freshness: 'live', updated_at: seen, age_seconds: 20, lat: destination.lat + 0.012, lng: destination.lng - 0.008 }
          : null,
        eta: headingTo ? { minutes: 7, distance_km: '1.9', arrives_at: new Date(Date.now() + 7 * 60_000).toISOString(), heading_to: headingTo } : null,
      };
    },
    applyOrderAction(o: VendorOrderFull, action: string, note: string, extra: { delivery_by?: string; cash_collected?: boolean } = {}): string | null {
      const choice = db.deliveryChoice(o);
      const wanted = extra.delivery_by === 'shop' || extra.delivery_by === 'thenearbyshop' ? extra.delivery_by : undefined;
      if (extra.delivery_by && !wanted) return 'Choose TheNearByShop or your own delivery.';
      if (action === 'set_delivery') {
        if (!choice || !wanted) return 'Choose TheNearByShop or your own delivery.';
        if (wanted === 'shop' ? !choice.can_switch_to_shop : !choice.can_switch_to_thenearbyshop) return "Who delivers this order can't be changed now.";
        db.deliveryBy[o.id] = wanted;
        delete db.deliveryOverrides[o.id];
        (history[o.id] ??= [...db.orderDetail(o).history]).push({ id: Date.now(), from_status: o.status, to_status: o.status, note: wanted === 'shop' ? 'The shop will deliver this order itself.' : 'Handed to TheNearByShop delivery.', changed_by: 1, created_at: new Date().toISOString() });
        return null;
      }
      const to = ACTION_TO_STATUS[action];
      if (!to) return 'Unknown action.';
      // Like the server: an order collected at the shop never goes out for delivery; once ready it is handed over.
      const atShop = Boolean(o.fulfilment?.at_shop);
      const handover = atShop && o.status === 'ready-for-pickup' && to === 'delivered';
      if (atShop && to === 'out-for-delivery') return 'This order is collected at the shop: mark it handed over once ready.';
      if (!handover && !(TRANSITIONS[o.status] ?? []).includes(to)) return `Cannot change vendor order from '${o.status}' to '${to}'.`;
      if (o.subscription && Date.now() < new Date(o.subscription.actionable_from).getTime()) {
        return 'This is a subscription order. You can act on it from your opening time on the delivery date.';
      }
      if (!handover && (to === 'out-for-delivery' || to === 'delivered') && db.deliveryBy[o.id] !== 'shop') {
        return "TheNearByShop's delivery partner updates this order once they pick it up. To deliver it yourself, switch it to your own delivery first.";
      }
      if (to === 'delivered' && !o.is_paid) {
        if (!extra.cash_collected) return 'Confirm you collected the cash from the customer.';
        o.is_paid = true;
      }
      if (to === 'accepted' && choice) {
        if (choice.ask_on_accept && !wanted) return 'Choose who delivers this order: TheNearByShop or your own delivery.';
        db.deliveryBy[o.id] = wanted ?? choice.default ?? 'thenearbyshop';
      }
      if (to === 'delivered') o.delivered_at = new Date().toISOString();
      (history[o.id] ??= [...db.orderDetail(o).history]).push({ id: Date.now(), from_status: o.status, to_status: to, note, changed_by: 1, created_at: new Date().toISOString() });
      o.status = to;
      if (to === 'rejected') o.rejection_reason = note;
      return null;
    },

    productListItem: (p: Product) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      category_name: p.category_name,
      price: p.price,
      mrp: p.mrp,
      stock: p.stock,
      low_stock_threshold: p.low_stock_threshold,
      is_active: p.is_active,
      image: p.image,
      created_at: p.created_at,
    }),
    v2Product: (p: Product) => ({ ...p, final_price: finalPrice(p).toFixed(2), unit_name: 'Piece' }),
    posProduct: (p: Product) => ({ id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, category_name: p.category_name, price: p.price, mrp: p.mrp, final_price: finalPrice(p).toFixed(2), stock: p.stock, image: p.image, tax_percentage: p.tax_percentage ?? null, price_includes_gst: p.price_includes_gst ?? true }),
    stockItem: (p: Product) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      stock: p.stock,
      price: p.price,
      mrp: p.mrp,
      image: p.image,
      category: p.category_name,
      is_low_stock: p.stock <= 10 && p.stock > 0,
      is_out_of_stock: p.stock === 0,
    }),
    createProduct(body: any) {
      const data = body instanceof FormData ? Object.fromEntries(body.entries()) : body;
      const p: Product = {
        id: Math.max(0, ...products.map((x) => x.id)) + 1,
        name: String(data.name),
        category: data.category ? Number(data.category) : null,
        category_name: categories.find((c) => c.id === Number(data.category))?.name ?? null,
        description: String(data.description ?? ''),
        price: String(data.price),
        mrp: String(data.mrp),
        unit: data.unit ? Number(data.unit) : null,
        stock: Number(data.stock ?? 0),
        low_stock_threshold: Number(data.low_stock_threshold ?? 5),
        image: null,
        product_type: 'PRODUCT',
        discount_type: data.discount_type || null,
        discount_value: data.discount_value || null,
        discount_start: data.discount_start || null,
        discount_end: data.discount_end || null,
        is_active: data.is_active === true || data.is_active === 'true',
        sku: `SKU-${2000 + products.length}`,
        barcode: null,
        barcode_type: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      // The admin-form details (brand, pack size, GST, dimensions, SEO, ...), as sent.
      for (const k of PRODUCT_DETAIL_KEYS) if (data[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = data[k];
      if (data.product_type) p.product_type = data.product_type;
      products.unshift(p);
      return p;
    },
    updateStock(body: any): [number, unknown] {
      const p = products.find((x) => (body.product_id ? x.id === body.product_id : x.barcode === body.barcode));
      if (!p) return [404, { error: 'Product not found' }];
      const prev = p.stock;
      if (body.operation === 'set') p.stock = body.quantity;
      else if (body.operation === 'add') p.stock += body.quantity;
      else {
        if (p.stock - body.quantity < 0) return [400, { error: `Cannot subtract ${body.quantity} from current stock ${p.stock}` }];
        p.stock -= body.quantity;
      }
      const type = body.movement_type ?? (body.operation === 'add' ? 'restock' : body.operation === 'set' ? 'correction' : 'other');
      const m = recordMovement(p, type, body.operation, body.quantity, prev, p.stock, { reason: body.reason ?? '', reference: body.reference ?? '' });
      return [200, { message: 'Stock updated successfully', product_id: p.id, product_name: p.name, previous_stock: prev, new_stock: p.stock, change: p.stock - prev, movement_id: m.id }];
    },
    listStockMovements(query: URLSearchParams) {
      return stockMovements.filter(
        (m) =>
          (!query.get('product') || m.product_id === Number(query.get('product'))) &&
          (!query.get('type') || m.movement_type === query.get('type')) &&
          (!query.get('from') || m.created_at.slice(0, 10) >= query.get('from')!) &&
          (!query.get('to') || m.created_at.slice(0, 10) <= query.get('to')!),
      );
    },
    stockSummary: () => ({
      summary: {
        total_products: products.length,
        total_stock_value: products.reduce((s, p) => s + p.stock * Number(p.price), 0),
        out_of_stock_count: products.filter((p) => p.stock === 0).length,
        low_stock_count: products.filter((p) => p.stock > 0 && p.stock <= 10).length,
        in_stock_count: products.filter((p) => p.stock > 10).length,
      },
      low_stock_products: products.filter((p) => p.stock <= 10).sort((a, b) => a.stock - b.stock).slice(0, 10).map((p) => ({ id: p.id, name: p.name, stock: p.stock, barcode: p.barcode })),
    }),
    posCheckout(body: any, key?: string): [number, unknown] {
      const ref = key || body.client_reference || '';
      if (ref && posKeys.has(ref)) {
        const existing = orders.find((o) => o.id === posKeys.get(ref));
        if (existing) return [200, { ...existing, replayed: true }];
      }
      const tab = body.tab_id ? posTabs.find((t) => t.id === body.tab_id) : undefined;
      if (body.tab_id && !tab) return [400, { tab_id: ['Unknown tab.'] }];
      if (tab && tab.status !== 'open') return [400, { tab_id: [`The tab "${tabName(tab)}" is already ${tab.status}.`] }];
      const qty = new Map<number, number>();
      for (const it of body.items) qty.set(it.product_id, (qty.get(it.product_id) ?? 0) + it.quantity);
      for (const [id, q] of qty) {
        const p = products.find((x) => x.id === id);
        if (!p) return [400, { items: `Unknown product id(s): ${id}` }];
        if (p.stock < q) return [400, { items: `Insufficient stock for "${p.name}" (available: ${p.stock}).` }];
      }
      const orderId = Math.max(...orders.map((o) => o.id)) + 1;
      // Like the server: one line per product + extras; the extras are added to the unit price.
      const lineQty = new Map<string, { id: number; addons: { name: string; amount: string }[]; q: number }>();
      for (const it of body.items) {
        const addons = (it.addons ?? []).map((a: { name: string; amount: string | number }) => ({ name: String(a.name).trim(), amount: Number(a.amount).toFixed(2) }));
        if (addons.length > 10 || addons.some((a: { name: string; amount: string }) => !a.name || Number(a.amount) < 0 || Number.isNaN(Number(a.amount)))) {
          return [400, { items: [{ addons: ['Each extra needs a name and an amount of 0 or more (at most 10).'] }] }];
        }
        const k = `${it.product_id}|${JSON.stringify(addons)}`;
        const line = lineQty.get(k) ?? { id: it.product_id, addons, q: 0 };
        line.q += it.quantity;
        lineQty.set(k, line);
      }
      for (const [id, q] of qty) {
        const p = products.find((x) => x.id === id)!;
        recordMovement(p, 'sale', 'subtract', q, p.stock, p.stock - q, { reference: `POS order #${orderId}`, vendor_order_id: orderId });
        p.stock -= q;
      }
      const items = [...lineQty.values()].map(({ id, addons, q }, i) => {
        const p = products.find((x) => x.id === id)!;
        const unit = finalPrice(p) + addons.reduce((s, a) => s + Number(a.amount), 0);
        const snapshot = addons.length ? { id, name: p.name, sku: p.sku, base_price: finalPrice(p).toFixed(2), addons } : { id, name: p.name, sku: p.sku };
        // GST on top for products priced without it, like the server (per line, before the bill discount).
        const rate = p.price_includes_gst === false ? Number(p.tax_percentage ?? 0) : 0;
        const tax = Math.round(unit * q * rate) / 100;
        const snap = tax ? { ...snapshot, tax_percentage: Number(rate).toFixed(2), price_includes_gst: false, tax_amount: tax.toFixed(2) } : snapshot;
        return { id: Date.now() + i, order: 0, product: id, product_snapshot: snap, quantity: q, unit_price: unit.toFixed(2), line_total: (unit * q).toFixed(2), refunded_quantity: 0, tax };
      });
      const taxTotal = items.reduce((s, i) => s + i.tax, 0);
      items.forEach((i) => delete (i as { tax?: number }).tax);
      const itemTotal = items.reduce((s, i) => s + Number(i.line_total), 0);
      const discount = Number(body.discount_amount ?? 0);
      if (discount > itemTotal) return [400, { discount_amount: ['Discount cannot be more than the bill.'] }];
      const total = (itemTotal - discount + taxTotal).toFixed(2);
      const soldAt = body.sold_at ?? new Date().toISOString();
      const order: VendorOrderFull = {
        id: orderId,
        order: null,
        vendor: 1,
        shop: 1,
        external_id: null,
        customer_name: body.customer_name || (tab ? tab.customer_name || tabName(tab) : ''),
        customer_phone: body.customer_phone || tab?.customer_phone || '',
        customer_address: null,
        item_total: itemTotal.toFixed(2),
        discount_amount: discount.toFixed(2),
        tax_amount: taxTotal.toFixed(2),
        total_amount: total,
        status: 'delivered',
        status_display: 'Delivered',
        source: 'pos',
        invoice_token: crypto.randomUUID(),
        invoice_url: undefined,
        is_paid: body.payment_status !== 'pending' && !tab,
        pos_tab: tab?.id ?? null,
        pos_tab_name: tab ? tabName(tab) : null,
        accepted_at: null,
        rejected_at: null,
        ready_at: null,
        out_for_delivery_at: null,
        delivered_at: soldAt,
        cancelled_at: null,
        rejection_reason: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        items,
      };
      orders.unshift(order);
      if (ref) posKeys.set(ref, order.id);
      // Like the server: the receipt goes on WhatsApp only with both a name and a valid number, never for a tab round.
      const wantsReceipt = body.send_receipt !== false && !tab;
      const digits = order.customer_phone.replace(/\D/g, '');
      const validPhone = digits.length === 10 || (digits.length === 12 && digits.startsWith('91')) || (digits.length === 11 && digits.startsWith('0'));
      const receipt = !wantsReceipt ? null : !(order.customer_name.trim() && order.customer_phone.trim()) ? 'no_contact' : validPhone ? 'queued' : 'invalid_phone';
      if (receipt === 'queued') history[order.id] = [...db.orderDetail(order).history, { id: Date.now(), from_status: 'delivered', to_status: 'delivered', note: 'Receipt sent on WhatsApp.', changed_by: 1, created_at: new Date().toISOString() }];
      return [201, { ...order, replayed: false, receipt_whatsapp: receipt }];
    },
    listPosTabs(status = 'open'): [number, unknown] {
      const tabs = posTabs.filter((t) => t.status === status);
      return [200, (status === 'open' ? tabs : tabs.slice().reverse().slice(0, 50)).map(tabSummary)];
    },
    openPosTab(body: any): [number, unknown] {
      const label = String(body?.label ?? '').split(/\s+/).filter(Boolean).join(' ');
      if (!label) return [400, { label: ['Enter a table number or a customer name.'] }];
      const existing = posTabs.find((t) => t.status === 'open' && tabKey(t.label) === tabKey(label));
      if (existing) return [409, { detail: `"${tabName(existing)}" already has an open tab.`, code: 'tab_exists', tab_id: existing.id }];
      const at = new Date().toISOString();
      const tab: MockTab = {
        id: posTabs.length + 1,
        kind: body.kind === 'customer' ? 'customer' : 'table',
        label,
        customer_name: body.customer_name ?? '',
        customer_phone: body.customer_phone ?? '',
        note: body.note ?? '',
        status: 'open',
        created_at: at,
        updated_at: at,
        settled_at: null,
        payment_method: '',
        payment_reference: '',
        discount_amount: '0.00',
      };
      posTabs.push(tab);
      return [201, tabDetail(tab)];
    },
    posTab(id: number): [number, unknown] {
      const t = posTabs.find((x) => x.id === id);
      return t ? [200, tabDetail(t)] : [404, { detail: 'Not found.' }];
    },
    settlePosTab(id: number, body: any): [number, unknown] {
      const t = posTabs.find((x) => x.id === id);
      if (!t) return [404, { detail: 'Not found.' }];
      if (t.status === 'settled') return [200, tabDetail(t)];
      if (t.status === 'cancelled') return [409, { detail: 'This tab was cancelled.' }];
      const unpaid = orders.filter((o) => o.pos_tab === id && !o.is_paid);
      if (!orders.some((o) => o.pos_tab === id)) return [400, { detail: 'Nothing has been added to this tab. Cancel it instead.' }];
      const due = Math.round(unpaid.reduce((s, o) => s + Number(o.total_amount), 0) * 100);
      let left = Math.round(Number(body?.discount_amount ?? 0) * 100);
      if (left > due) return [400, { discount_amount: ['The discount cannot be more than the amount due.'] }];
      const totalDiscount = left;
      unpaid.forEach((o, i) => {
        const share = i === unpaid.length - 1 ? left : Math.min(left, Math.round((totalDiscount * Math.round(Number(o.total_amount) * 100)) / (due || 1)));
        left -= share;
        o.discount_amount = (Number(o.discount_amount ?? 0) + share / 100).toFixed(2);
        o.total_amount = (Number(o.total_amount) - share / 100).toFixed(2);
        o.is_paid = true;
      });
      Object.assign(t, { status: 'settled', settled_at: new Date().toISOString(), payment_method: body.payment_method, payment_reference: body.payment_reference ?? '', discount_amount: (totalDiscount / 100).toFixed(2) });
      return [200, tabDetail(t)];
    },
    cancelPosTab(id: number): [number, unknown] {
      const t = posTabs.find((x) => x.id === id);
      if (!t) return [404, { detail: 'Not found.' }];
      if (t.status === 'settled') return [409, { detail: 'This tab is already settled.' }];
      if (orders.some((o) => o.pos_tab === id)) return [400, { detail: 'Items were added to this tab. Settle it to close it.' }];
      t.status = 'cancelled';
      return [200, tabDetail(t)];
    },
    /** Cancel a POS sale or refund some items (api-services api/v2/pos_refunds.py). */
    posSendReceipt(id: number, body: any): [number, unknown] {
      const o = orders.find((x) => x.id === id);
      if (!o) return [404, { detail: 'Not found.' }];
      if (o.source !== 'pos') return [409, { detail: 'Only POS sales have a receipt to send here.', code: 'not_pos' }];
      if (body?.customer_name?.trim()) o.customer_name = body.customer_name.trim();
      if (body?.customer_phone?.trim()) {
        if (body.customer_phone.replace(/\D/g, '').length < 10) return [400, { detail: 'That is not a valid Indian mobile number.', code: 'invalid_phone' }];
        o.customer_phone = body.customer_phone.trim();
      }
      if (!o.customer_phone) return [400, { detail: "Add the customer's WhatsApp number.", code: 'no_contact' }];
      (history[o.id] ??= [...db.orderDetail(o).history]).push({ id: Date.now(), from_status: o.status, to_status: o.status, note: 'Receipt sent on WhatsApp.', changed_by: 1, created_at: new Date().toISOString() });
      return [200, { receipt_whatsapp: 'queued', receipt_url: `https://api.example.com/vendors/orders/${o.invoice_token ?? o.id}/invoice/`, customer_name: o.customer_name, customer_phone: o.customer_phone }];
    },
    posRefund(id: number, body: any, key?: string): [number, unknown] {
      const o = orders.find((x) => x.id === id);
      if (!o) return [404, { detail: 'Not found.' }];
      const done = (status: number): [number, unknown] => [status, db.orderDetail(o)];
      const refunds = (posRefunds[id] ??= []);
      if (key && refunds.some((r) => r.key === key)) return done(200);
      if (mockRole() === 'staff') return [403, { detail: 'Only the owner or a manager can cancel or refund a sale.' }];
      if (o.source !== 'pos') return [409, { detail: 'Only in-store (POS) sales are refunded here.' }];
      if (o.status === 'cancelled') return [409, { detail: 'This sale has already been cancelled.' }];
      if (o.pos_tab && posTabs.find((t) => t.id === o.pos_tab)?.status === 'open') return [409, { detail: 'This round is on an open tab. Settle the tab first.' }];
      const reason = String(body?.reason ?? '').trim();
      if (reason.length < 3) return [400, { reason: ['Say why (at least 3 characters).'] }];
      const items = o.items ?? [];
      const left = (i: (typeof items)[number]) => i.quantity - (i.refunded_quantity ?? 0);
      let wanted: Map<number, number>;
      if (body.items?.length) {
        if (!o.is_paid) return [400, { items: ['This sale was not paid yet: cancel the whole sale instead.'] }];
        wanted = new Map();
        for (const l of body.items) wanted.set(l.item_id, (wanted.get(l.item_id) ?? 0) + l.quantity);
        for (const [itemId, q] of wanted) {
          const it = items.find((i) => i.id === itemId);
          if (!it) return [400, { items: [`Item ${itemId} is not on this sale.`] }];
          if (q > left(it)) return [400, { items: [`Only ${left(it)} of "${it.product_snapshot?.name}" can still be refunded.`] }];
        }
      } else {
        wanted = new Map(items.filter((i) => left(i) > 0).map((i) => [i.id, left(i)]));
      }
      const everything = items.every((i) => (wanted.get(i.id) ?? 0) === left(i));
      const unit = (i: (typeof items)[number]) =>
        Number(i.unit_price) + Number(i.product_snapshot?.tax_amount ?? 0) / i.quantity - (Number(o.discount_amount ?? 0) * Number(i.unit_price)) / Number(o.item_total || 1);
      const lines = [...wanted].map(([itemId, q]) => {
        const it = items.find((i) => i.id === itemId)!;
        return { item_id: itemId, name: String(it.product_snapshot?.name ?? 'Item'), quantity: q, amount: o.is_paid ? (Math.round(unit(it) * q * 100) / 100).toFixed(2) : '0.00', it };
      });
      const total = Number(o.total_amount);
      const amount = !o.is_paid ? 0 : everything ? total : Math.min(total, Math.round(lines.reduce((s, l) => s + unit(l.it) * l.quantity, 0) * 100) / 100);
      for (const l of lines) {
        l.it.refunded_quantity = (l.it.refunded_quantity ?? 0) + l.quantity;
        const p = l.it.product ? products.find((x) => x.id === l.it.product) : undefined;
        if (p && body.restock !== false) {
          recordMovement(p, 'returned', 'add', l.quantity, p.stock, p.stock + l.quantity, { reference: `POS refund, sale #${o.id}`, vendor_order_id: o.id });
          p.stock += l.quantity;
        }
      }
      o.total_amount = (total - amount).toFixed(2);
      o.refunded_amount = (Number(o.refunded_amount ?? 0) + amount).toFixed(2);
      if (everything) {
        o.status = 'cancelled';
        o.cancelled_at = new Date().toISOString();
      }
      refunds.push({
        key,
        refund: { id: Date.now(), amount: amount.toFixed(2), items: lines.map(({ it: _it, ...l }) => l), reason, method: amount ? body.refund_method ?? 'cash' : '', restocked: body.restock !== false, cancelled_sale: everything, created_at: new Date().toISOString() },
      });
      return done(201);
    },
    confirmPosPayment(id: number): [number, unknown] {
      const o = orders.find((x) => x.id === id && x.source === 'pos');
      if (!o) return [404, { detail: 'Not found.' }];
      o.is_paid = true;
      return [201, o];
    },
    dashboard() {
      const delivered = orders.filter((o) => o.status === 'delivered');
      const days = Array.from({ length: 14 }, (_, i) => {
        const d = new Date(now - (13 - i) * 86400_000);
        return { date: d.toISOString().slice(0, 10), total: Math.round(800 + 600 * Math.sin(i / 2) + i * 70) };
      });
      return {
        stats: {
          total_orders: orders.length,
          pending_orders: orders.filter((o) => ['created', 'accepted', 'preparing', 'processing', 'ready-for-pickup', 'out-for-delivery'].includes(o.status)).length,
          completed_orders: delivered.length,
          cancelled_orders: orders.filter((o) => ['rejected', 'cancelled'].includes(o.status)).length,
          revenue_today: delivered.slice(0, 2).reduce((s, o) => s + Number(o.total_amount), 0).toFixed(2),
          revenue_month: delivered.reduce((s, o) => s + Number(o.total_amount), 0).toFixed(2),
          total_products: products.length,
          low_stock_products: products.filter((p) => p.stock <= p.low_stock_threshold).length,
          wallet_balance: balance.toFixed(2),
          pending_payout: db.pendingWithdrawals().toFixed(2),
          // Like the server: customer messages the shop hasn't read, and in how many conversations.
          unread_messages: db.threadList().reduce((n, t) => n + t.unread_count, 0),
          unread_conversations: db.threadList().filter((t) => t.unread_count > 0).length,
        },
        daily_sales: days,
        orders_by_category: categories.map((c, i) => ({ name: c.name, count: 9 - i * 2 })),
      };
    },
    serviceDashboard: () => ({
      id: 1,
      shop_id: '1',
      shop_name: shop.name,
      is_service_provider: shop.is_service_provider,
      active_shop_services: shopServices.filter((s) => s.is_available).length,
      total_service_providers: providers.length,
      active_service_providers: providers.filter((p) => p.is_available).length,
      total_service_bookings: bookings.length,
      scheduled_service_bookings: bookings.filter((b) => b.status === 'SCHEDULED').length,
      completed_service_bookings: bookings.filter((b) => b.status === 'COMPLETED').length,
      wallet_balance: balance.toFixed(2),
      is_verified: true,
    }),
    bookingDetail: (b: Booking) => ({
      ...b,
      allowed_actions: bookingAllowedActions(b),
      amount_paid: b.payment_status === 'PAID' ? b.total_amount : b.booking_amount,
      amount_due: b.payment_status === 'PAID' ? '0.00' : (Number(b.total_amount) - Number(b.booking_amount)).toFixed(2),
      payment_detail: null,
      service_detail: { id: 1, service_id: 'svc-1', name: b.service_name, category_name: 'Salon', service_type: 'ON_SITE', pricing_type: 'FIXED', base_price: b.total_amount, estimated_duration_minutes: 60 },
    }),
    /** Mirrors apps.services.booking_flow: returns an error body when the server would refuse. */
    applyBookingAction(b: Booking, body: any): Record<string, string> | null {
      const open = b.status === 'SCHEDULED' || b.status === 'IN_PROGRESS';
      const allowed = bookingAllowedActions(b);
      if (!allowed.includes(body.action)) return { action: `A ${b.status.toLowerCase().replace('_', ' ')} booking cannot do "${body.action}".` };
      if ((body.action === 'reject' || body.action === 'cancel') && !(body.reason ?? '').trim()) return { reason: 'Tell the customer why.' };
      if (body.action === 'accept') b.vendor_confirmed_at = new Date().toISOString();
      if (body.action === 'start') b.status = 'IN_PROGRESS';
      if (body.action === 'complete') b.status = 'COMPLETED';
      if (body.action === 'reject' || body.action === 'cancel') {
        b.status = 'CANCELLED';
        (b as any).cancellation_reason = body.reason;
      }
      if (body.action === 'collect_balance') b.payment_status = 'PAID';
      if (body.action === 'assign' && open) {
        const p = providers.find((x) => x.id === Number(body.provider_id));
        if (!p) return { provider_id: 'Choose a staff member of this shop.' };
        b.staff = p.name;
        (b as any).provider_id = p.id;
      }
      if (body.action === 'reschedule') Object.assign(b, { start_time: body.start_time, end_time: body.end_time });
      b.status_display = b.status.replace('_', ' ').toLowerCase();
      return null;
    },
    createProvider(body: any): [number, unknown] {
      const digits = String(body.phone ?? '').replace(/\D/g, '');
      if (digits.length < 10) return [400, { phone: ['Enter a valid 10-digit mobile number.'] }];
      if (providers.some((p) => p.phone.replace(/\D/g, '').endsWith(digits.slice(-10)))) return [400, { phone: ['This number is already a staff member of your shop.'] }];
      const p: Provider = {
        id: Math.max(0, ...providers.map((x) => x.id)) + 1,
        name: body.full_name,
        full_name: body.full_name,
        email: body.email,
        profile_image: null,
        role: body.role ?? '',
        shop: 1,
        phone: `+91${digits.slice(-10)}`,
        specialties: body.specialties ?? '',
        specializations: (body.specialties ?? '').split(',').map((x: string) => x.trim()).filter(Boolean),
        rating: '0.00',
        review_count: 0,
        experience_years: Number(body.experience_years ?? 0),
        is_available: body.is_available ?? true,
      };
      providers.push(p);
      return [201, p];
    },
    updateProvider(id: number, body: any): [number, unknown] {
      const p = providers.find((x) => x.id === id);
      if (!p) return [404, { detail: 'Not found.' }];
      Object.assign(p, body);
      if (body.full_name) p.name = body.full_name;
      if (body.specialties !== undefined) p.specializations = String(body.specialties).split(',').map((x) => x.trim()).filter(Boolean);
      return [200, p];
    },
    removeProvider(id: number): [number, unknown] {
      const i = providers.findIndex((x) => x.id === id);
      if (i < 0) return [404, { detail: 'Not found.' }];
      const busy = bookings.some((b) => (b.status === 'SCHEDULED' || b.status === 'IN_PROGRESS') && b.staff === providers[i].name && new Date(b.end_time).getTime() > Date.now());
      if (busy) return [400, { detail: `${providers[i].name} still has upcoming bookings. Reassign them first.` }];
      providers.splice(i, 1);
      return [204, null];
    },
    providerAvailability: (id: number, date: string | null) => {
      const availabilityRows = availability[id] ?? [];
      if (!date) return { availability: availabilityRows, breaks: [], slots: {} };
      const day = (new Date(`${date}T00:00:00`).getDay() + 6) % 7;
      const row = availabilityRows.find((a) => a.day_of_week === day && a.is_available);
      const slots = row ? ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00'].map((t) => ({ start_time: t, end_time: `${String(Number(t.slice(0, 2)) + 1).padStart(2, '0')}:00`, is_available: t !== '12:00' })) : [];
      return { availability: availabilityRows.filter((a) => a.day_of_week === day), breaks: [], slots };
    },
    addBankAccount(body: any) {
      const a: BankAccount = {
        id: Math.max(0, ...bankAccounts.map((x) => x.id)) + 1,
        account_holder_name: body.account_holder_name,
        bank_name: body.bank_name,
        account_masked: '*'.repeat(Math.max(0, body.account_number.length - 4)) + body.account_number.slice(-4),
        ifsc_code: body.ifsc_code,
        account_type: body.account_type,
        upi_id: body.upi_id ?? null,
        is_primary: Boolean(body.is_primary) || bankAccounts.length === 0,
        is_verified: false,
      };
      if (a.is_primary) bankAccounts.forEach((x) => (x.is_primary = false));
      bankAccounts.push(a);
      return a;
    },
    bulkAdd(body: any): [number, unknown] {
      const overrides = new Map<number, { price?: string; stock?: number }>((body.items ?? []).map((i: any) => [i.master_product_id, i]));
      const ids: number[] = [...new Set<number>([...(body.product_ids ?? []), ...overrides.keys()])];
      if (ids.length === 0) return [400, { product_ids: ['Select at least one product to add.'] }];
      const masters = ids.map((id) => masterCatalog.find((m) => m.id === id));
      if (masters.some((m) => !m)) return [400, { product_ids: 'Unknown master product id(s)' }];
      const tooHigh = masters.filter((m) => {
        const p = overrides.get(m!.id)?.price;
        return p !== undefined && Number(p) > Number(m!.max_retail_price);
      });
      if (tooHigh.length) return [400, { items: tooHigh.map((m) => `${m!.name}: selling price is above MRP ${m!.max_retail_price}`) }];
      const created: unknown[] = [];
      let skipped = 0;
      for (const m of masters) {
        if (m!.already_added || products.some((p) => p.name === m!.name)) {
          skipped += 1;
          continue;
        }
        const o = overrides.get(m!.id) ?? {};
        const p = db.createProduct({ name: m!.name, price: o.price ?? m!.selling_price, mrp: m!.max_retail_price, stock: o.stock ?? 0, is_active: true, low_stock_threshold: 5 });
        p.barcode = m!.barcode ?? null;
        created.push(db.productListItem(p));
      }
      return [201, { created_count: created.length, skipped_count: skipped, created }];
    },
    qrPayload() {
      return {
        shop: { id: 1, name: shop.name, slug: 'sharma-general-store' },
        shop_url: 'https://thenearbyshop.com/shop/sharma-general-store?utm_source=qr',
        max_codes: 20,
        codes: qrCodes.map((q) => ({
          ...q,
          scan_url: `https://api.thenearbyshop.com/qr/r/${q.code}/`,
          // Placeholder graphic for development only; the real server renders a scannable QR SVG.
          qr_svg:
            'data:image/svg+xml;base64,' +
            btoa(
              `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><rect width="29" height="29" fill="#fff"/><path d="M2 2h7v7H2zM20 2h7v7h-7zM2 20h7v7H2z" fill="none" stroke="#000" stroke-width="2"/><rect x="12" y="12" width="5" height="5"/><text x="14.5" y="26" font-size="2" text-anchor="middle">${q.code}</text></svg>`,
            ),
          last_scanned_at: null,
        })),
      };
    },
    createQr(table: string): [number, unknown] {
      if (qrCodes.length >= 20) return [409, { detail: 'You already have 20 QR codes. Reuse an existing one.' }];
      const code = Array.from({ length: 8 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
      qrCodes.push({ code, table_number: table || null, scan_count: 0, assigned_at: new Date().toISOString() });
      return [201, db.qrPayload()];
    },
    riderSearch(id: number, action: 'retry' | 'stop'): [number, unknown] {
      const o = orders.find((x) => x.id === id);
      if (!o || !o.order) return [409, { detail: 'This order has no delivery.' }];
      const d = db.delivery(o);
      if (action === 'retry' && !d.can_retry) return [409, { detail: 'A new search cannot be started right now.' }];
      if (action === 'stop' && !d.can_stop) return [409, { detail: 'There is no search to stop.' }];
      db.deliveryOverrides[id] = action === 'retry' ? 'searching' : 'stopped';
      return [200, { id, status: o.status, delivery: db.delivery(o) }];
    },
    threadList() {
      return threads.map((t) => {
        const msgs = messages[t.id] ?? [];
        return { ...t, last_message: msgs[msgs.length - 1] ?? null, unread_count: msgs.filter((m) => !m.is_read && m.sender.id !== 1).length };
      });
    },
    sendMessage(threadId: string, text: string): ChatMessage {
      const m: ChatMessage = {
        id: crypto.randomUUID(),
        thread: threadId,
        sender: { id: 1, name: 'You' },
        sender_type: 'VENDOR',
        message_type: 'TEXT',
        message: text,
        attachment: null,
        reply_to: null,
        is_read: false,
        read_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      (messages[threadId] ??= []).push(m);
      const t = threads.find((x) => x.id === threadId);
      if (t) t.last_message_at = m.created_at;
      return m;
    },
    markRead(threadId: string): string[] {
      const ids: string[] = [];
      for (const m of messages[threadId] ?? []) {
        if (!m.is_read && m.sender.id !== 1) {
          m.is_read = true;
          ids.push(m.id);
        }
      }
      return ids;
    },
    /** Like the server: balance - open requests - the ₹350 every vendor wallet keeps. */
    withdrawable: () => Math.max(0, balance - db.pendingWithdrawals() - 350),
    createWithdrawal(body: any, key?: string): [number, unknown] {
      if (key && withdrawalKeys.has(key)) {
        const existing = withdrawals.find((w) => w.id === withdrawalKeys.get(key));
        if (existing) return [200, existing];
      }
      const amount = Number(body.amount);
      if (amount < 100) return [400, { amount: ['Ensure this value is greater than or equal to 100.'] }];
      if (amount > db.withdrawable()) return [409, { detail: 'Amount exceeds what you can withdraw (your balance minus requests in progress and the ₹350 minimum balance).' }];
      const acct = bankAccounts.find((a) => a.id === body.bank_account_id);
      if (!acct) return [400, { bank_account: ['Invalid bank account.'] }];
      if (!acct.is_verified) return [400, { bank_account: ['This bank account has not been verified yet.'] }];
      const w: Withdrawal = {
        id: Math.max(...withdrawals.map((x) => x.id)) + 1,
        amount: amount.toFixed(2),
        status: 'pending',
        status_display: 'Pending',
        notes: body.notes ?? '',
        bank_account: acct.id,
        bank_name: acct.bank_name,
        account_masked: acct.account_masked ?? '',
        transaction_id: '',
        created_at: new Date().toISOString(),
        processed_at: null,
      };
      withdrawals.unshift(w);
      if (key) withdrawalKeys.set(key, w.id);
      return [201, w];
    },
  };
  return db;
}

export type MockDb = ReturnType<typeof createMockDb>;
