/**
 * Mock of the wholesale phases 2-4 endpoints (marketplace, cart, checkout, orders, shipments, goods receipt, RFQ,
 * suppliers, buyers, prices, warehouses, reports, restock). Three made-up suppliers sell from the master catalogue;
 * an approved seller also gets one paid sales order from a made-up buyer. Prices always come from quoteOffer.
 * Razorpay is skipped: the payment key is 'mock' and verify accepts any proof.
 */
import type { MasterCatalogItem } from '@/types/api';
import type { MockProduct as Product } from './data';
import type { WholesaleOffer, WholesaleSeller } from '@/features/wholesale/api';
import type {
  BuyerProfile, BuyerRow, Cart, CartGroup, Checkout, DeliveryMethod, DeliveryOption, MarketOffer, NegotiatedPrice,
  OrderStatus, Quotation, QuotationLine, RestockItem, Rfq, RfqDetail, SellerCard, Shipment, SupplierRow, TradeReport,
  Warehouse, WholesaleOrderDetail,
} from '@/features/wholesale/tradeApi';
import { quoteOffer } from './wholesale';

type Result = [number, unknown];
const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
const now = () => new Date().toISOString();
const bad = (field: string, msg: string): Result => [400, { [field]: [msg] }];
const notFound: Result = [404, { detail: 'Not found.' }];

interface Ctx {
  guard: () => Result | null;
  current: () => { seller: WholesaleSeller | null; offers: WholesaleOffer[] };
  masters: () => MasterCatalogItem[];
  products: () => Product[];
  addProduct: (p: Product) => void;
}

interface CartRow { id: number; offer_id: number; quantity: number }
interface CheckoutRow { id: number; key: string; status: Checkout['status']; total: number; expires_at: string; paid_at: string | null; order_ids: number[] }

const TRANSITIONS: Record<string, Partial<Record<'buyer' | 'seller', OrderStatus[]>>> = {
  pending_payment: { buyer: ['cancelled'] },
  confirmed: { buyer: ['cancelled'], seller: ['accepted', 'rejected', 'cancelled'] },
  accepted: { seller: ['packed', 'cancelled'] },
  packed: { seller: ['cancelled'] },
  dispatched: { buyer: ['disputed'], seller: ['delivered'] },
  delivered: { buyer: ['completed', 'disputed'] },
};

export function createWholesaleTradeMock(ctx: Ctx) {
  const SUPPLIERS: SellerCard[] = [
    { id: 901, name: 'Gupta Traders Pvt Ltd', kinds: ['wholesaler', 'distributor'], dispatch_days: 1, min_order_value: '2000.00', own_delivery: true, platform_delivery: true, allows_pickup: true, city: 'Delhi', return_policy: 'Damaged goods replaced within 3 days.', cancellation_policy: 'Free cancellation until dispatch.' },
    { id: 902, name: 'Shree Balaji Distributors', kinds: ['distributor'], dispatch_days: 2, min_order_value: '5000.00', own_delivery: true, platform_delivery: false, allows_pickup: false, city: 'Noida', return_policy: '', cancellation_policy: '' },
    { id: 903, name: 'Annapurna Foods (Manufacturer)', kinds: ['manufacturer'], dispatch_days: 4, min_order_value: '10000.00', own_delivery: false, platform_delivery: true, allows_pickup: true, city: 'Gurugram', return_policy: 'No returns on food items.', cancellation_policy: '' },
  ];
  let initialised = false;
  let market: (MarketOffer & { visibility: 'all' | 'verified' | 'approved' })[] = [];
  let cart: CartRow[] = [];
  let checkouts: CheckoutRow[] = [];
  let orders: WholesaleOrderDetail[] = [];
  let rfqs: RfqDetail[] = [];
  let warehouses: Warehouse[] = [];
  let prices: NegotiatedPrice[] = [];
  const relationships = new Map<number, { saved: boolean; approval: SupplierRow['approval'] }>();
  let buyers: BuyerRow[] = [];
  let profile: BuyerProfile = { legal_name: 'Sharma General Store', gstin: '', billing_address: '', status: 'unverified', status_label: 'Not verified', review_note: '', submitted_at: null, reviewed_at: null };
  let seq = 1;
  const id = () => seq++;

  function init() {
    if (initialised) return;
    initialised = true;
    const ms = ctx.masters();
    const plan: [number, number, string, number, number, number, 'all' | 'verified' | 'approved'][] = [
      // supplier, master index, unit, units per pack, price, min quantity, visibility
      [901, 0, 'carton', 24, 600, 5, 'all'], [902, 0, 'carton', 24, 590, 10, 'all'], [901, 1, 'sack', 10, 2300, 2, 'all'],
      [903, 1, 'pallet', 40, 8800, 1, 'all'], [901, 2, 'carton', 12, 1700, 3, 'all'], [902, 4, 'carton', 48, 1750, 4, 'all'],
      [901, 5, 'box', 24, 1250, 5, 'all'], [903, 9, 'carton', 12, 950, 10, 'verified'], [902, 3, 'carton', 40, 1000, 5, 'approved'],
    ];
    market = plan.map(([sid, mi, unit, upp, price, min, visibility]) => {
      const m = ms[mi % ms.length];
      const seller = SUPPLIERS.find((s) => s.id === sid)!;
      const offer = {
        id: id(), master_product_id: m.id, name: m.name, brand: m.brand_name, category: m.category_name ?? null, image: m.image,
        mrp: m.max_retail_price != null ? money(Number(m.max_retail_price)) : null, vendor_sku: `${sid}-${m.id}`,
        selling_unit: unit as MarketOffer['selling_unit'], unit_label: unit[0].toUpperCase() + unit.slice(1), units_per_pack: upp,
        price: money(price), tiers: [{ min_quantity: min * 4, price: money(price * 0.96) }], min_quantity: min, max_quantity: null,
        quantity_step: 1, min_order_value: '0.00', effective_tax_percentage: '18.00', price_includes_gst: false, expiry_date: null,
        effective_dispatch_days: seller.dispatch_days, is_returnable: sid !== 903, is_negotiable: sid !== 902,
        available_quantity: 400, seller, serves_you: sid !== 902, delivery_days: seller.dispatch_days + 1, visibility,
      } as MarketOffer & { visibility: 'all' | 'verified' | 'approved' };
      offer.quote = quoteOffer(offer, min);
      return offer;
    });
    const me = ctx.current();
    if (me.seller?.can_sell && me.offers.length) {
      const o = me.offers[0];
      const q = quoteOffer(o, Math.max(o.min_quantity, 10));
      buyers = [{ id: id(), saved: false, approval: 'requested', approval_label: 'Requested', requested_at: now(), decided_at: null,
        buyer: { shop_id: 5001, name: 'Ravi Kirana Store', legal_name: 'Ravi Stores', verified: true, city: 'Delhi' } }];
      orders.push(makeOrder('seller', { shop_id: 5001, name: 'Ravi Kirana Store' }, { id: 0, name: me.seller.legal_name },
        [{ name: o.name, master: o.master_product_id, unit: o.unit_label, upp: o.units_per_pack, quantity: q.quantity, unit_price: q.unit_price, tax: q.tax_percentage }],
        150, 'seller', 'confirmed'));
      rfqs.push({ id: id(), number: 'RFQ-2612-7Q1C2A', title: 'Festival stock', status: 'open', status_label: 'Open', needed_by: null,
        expires_at: new Date(Date.now() + 6 * 864e5).toISOString(), created_at: now(), buyer: { shop_id: 5001, name: 'Ravi Kirana Store' },
        item_count: 1, my_quotation: null, note: 'Need delivery before Friday.',
        items: [{ id: id(), master_product_id: o.master_product_id, name: o.name, quantity: o.units_per_pack * 30, target_price: null, note: '' }],
        quotations: [], _side: 'seller' } as RfqDetail & { _side: string });
    }
  }

  function guard(): Result | null {
    const denied = ctx.guard();
    if (denied) return denied;
    init();
    return null;
  }

  function visible() {
    const verified = profile.status === 'verified';
    return market.filter((o) => o.visibility === 'all' || relationships.get(o.seller.id)?.approval === 'approved' || (o.visibility === 'verified' && verified));
  }

  function priced(o: MarketOffer, quantity: number): MarketOffer {
    // The made-up suppliers have no negotiated prices for you.
    return { ...o, quote: quoteOffer(o, quantity) };
  }

  function options(seller: SellerCard, subtotal: number, serves: boolean): DeliveryOption[] {
    const out: DeliveryOption[] = [];
    if (seller.own_delivery) out.push({ method: 'seller', label: 'Seller delivers', available: serves, charge: subtotal >= 5000 ? '0.00' : '150.00', reason: serves ? '' : 'This supplier does not deliver to your area.' });
    if (seller.platform_delivery) out.push({ method: 'platform', label: 'TheNearByShop delivery', available: true, charge: '120.00', reason: '' });
    if (seller.allows_pickup) out.push({ method: 'pickup', label: 'Collect from supplier', available: true, charge: '0.00', reason: '' });
    return out;
  }

  function cartView(): Cart {
    const groups = new Map<number, CartGroup>();
    const vis = new Set(visible().map((o) => o.id));
    for (const row of cart) {
      const offer = market.find((o) => o.id === row.offer_id);
      if (!offer) continue;
      const line = priced(offer, row.quantity);
      const problems = vis.has(offer.id) ? { ...line.quote.problems } : { unavailable: 'This offer is no longer available to you.' };
      const g = groups.get(offer.seller.id) ?? { seller: offer.seller, lines: [], subtotal: '0', tax_amount: '0', goods_total: '0', delivery_options: [], problems: {}, ok: true };
      g.lines.push({ item_id: row.id, offer: line, quantity: row.quantity, quote: line.quote, problems });
      groups.set(offer.seller.id, g);
    }
    let total = 0;
    let ok = groups.size > 0;
    for (const g of groups.values()) {
      const sub = g.lines.reduce((s, l) => s + Number(l.quote.subtotal), 0);
      const goods = g.lines.reduce((s, l) => s + Number(l.quote.total), 0);
      g.subtotal = money(sub);
      g.tax_amount = money(goods - sub);
      g.goods_total = money(goods);
      if (sub < Number(g.seller.min_order_value)) g.problems.min_order_value = `Orders from this supplier start at ₹${g.seller.min_order_value}.`;
      g.delivery_options = options(g.seller, sub, g.lines[0].offer.serves_you);
      if (!g.delivery_options.some((o) => o.available)) g.problems.delivery = 'No way to get this order to you. Remove it or ask the supplier.';
      g.ok = !Object.keys(g.problems).length && g.lines.every((l) => !Object.keys(l.problems).length);
      ok = ok && g.ok;
      total += goods;
    }
    return { groups: [...groups.values()], goods_total: money(total), ok, count: cart.length };
  }

  function makeOrder(role: 'buyer' | 'seller', buyer: { shop_id: number; name: string }, seller: { id: number; name: string },
    lines: { name: string; master: number; unit: string; upp: number; quantity: number; unit_price: string; tax: string }[],
    delivery: number, method: DeliveryMethod, status: OrderStatus): WholesaleOrderDetail {
    const items = lines.map((l) => {
      const sub = Number(l.unit_price) * l.quantity;
      const tax = (sub * Number(l.tax)) / 100;
      return { id: id(), name: l.name, master_product_id: l.master, vendor_sku: '', unit_label: l.unit, units_per_pack: l.upp, quantity: l.quantity,
        retail_units: l.quantity * l.upp, unit_price: l.unit_price, tax_percentage: l.tax, subtotal: money(sub), tax_amount: money(tax),
        total: money(sub + tax), dispatched_quantity: 0, received_quantity: 0, accepted_quantity: 0, negotiated: false, batch_number: null, expiry_date: null };
    });
    const subtotal = items.reduce((s, i) => s + Number(i.subtotal), 0);
    const tax = items.reduce((s, i) => s + Number(i.tax_amount), 0);
    const oid = id();
    return {
      id: oid, number: `WPO-2612-${String(oid).padStart(6, '0')}`, status, status_label: LABEL[status], role, checkout_id: 0,
      payment_status: status === 'pending_payment' ? 'pending' : 'paid', buyer: { ...buyer, legal_name: '', gstin: '' },
      seller: { ...seller, gstin: '07ABCDE1234F1Z5' }, delivery_method: method, delivery_method_label: METHOD[method],
      subtotal: money(subtotal), tax_amount: money(tax), delivery_charge: money(delivery), total: money(subtotal + tax + delivery),
      refunded_amount: '0.00', item_count: items.length, expected_dispatch_date: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10),
      reason: '', quotation_id: null, created_at: now(), confirmed_at: status === 'pending_payment' ? null : now(), dispatched_at: null,
      delivered_at: null, completed_at: null, settled_amount: null, buyer_snapshot: { name: buyer.name, address: '12 Market Road, Delhi 110019' },
      seller_snapshot: { legal_name: seller.name }, buyer_note: '', items, shipments: [],
      events: [{ from: '', to: status, by: 'system', note: '', at: now() }], refunds: [], actions: [],
    };
  }

  const LABEL: Record<OrderStatus, string> = {
    pending_payment: 'Waiting for payment', confirmed: 'New', accepted: 'Accepted', packed: 'Packed', partially_dispatched: 'Partly dispatched',
    dispatched: 'Dispatched', delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled', rejected: 'Rejected by supplier',
    disputed: 'Disputed', refunded: 'Refunded',
  };
  const METHOD: Record<DeliveryMethod, string> = { seller: 'Seller delivers', platform: 'TheNearByShop delivery', pickup: 'Buyer collects' };

  function move(o: WholesaleOrderDetail, to: OrderStatus, by: string, note = '') {
    o.events.push({ from: o.status, to, by, note, at: now() });
    o.status = to;
    o.status_label = LABEL[to];
    if (['cancelled', 'rejected', 'disputed'].includes(to) && note) o.reason = note;
    if (to === 'delivered') o.delivered_at = now();
    if (to === 'completed') {
      o.completed_at = now();
      if (o.role === 'seller') o.settled_amount = money(Number(o.total) - Number(o.refunded_amount));
    }
  }

  function view(o: WholesaleOrderDetail): WholesaleOrderDetail {
    return { ...o, actions: TRANSITIONS[o.status]?.[o.role] ?? [], item_count: o.items.length };
  }

  function findOrder(role: 'buyer' | 'seller', oid: number) {
    return orders.find((o) => o.id === oid && o.role === role && !(role === 'seller' && o.status === 'pending_payment'));
  }

  function checkoutView(c: CheckoutRow): Checkout {
    const os = orders.filter((o) => c.order_ids.includes(o.id));
    return {
      id: c.id, status: c.status, status_label: { pending: 'Waiting for payment', paid: 'Paid', cancelled: 'Cancelled', expired: 'Expired' }[c.status],
      total: money(c.total), expires_at: c.expires_at, paid_at: c.paid_at,
      orders: os.map((o) => ({ id: o.id, number: o.number, seller: o.seller.name, total: o.total, status: o.status })),
      ...(c.status === 'pending' ? { payment: { checkout_id: c.id, razorpay_order_id: `order_mock_${c.id}`, amount: Math.round(c.total * 100), currency: 'INR', razorpay_key: 'mock', expires_at: c.expires_at } } : {}),
    };
  }

  function receive(o: WholesaleOrderDetail, s: Shipment, counts: Record<string, { damaged?: number; missing?: number; rejected?: number }>): Result | null {
    let issues = false;
    for (const si of s.items) {
      const c = counts[String(si.id)] ?? {};
      const damaged = Number(c.damaged ?? 0), missing = Number(c.missing ?? 0), rejected = Number(c.rejected ?? 0);
      if (damaged + missing + rejected > si.quantity) return bad('items', `${si.name}: more counted than were sent.`);
      const accepted = si.quantity - damaged - missing - rejected;
      issues = issues || damaged + missing + rejected > 0;
      const products = ctx.products();
      let product = products.find((p) => p.name === si.name);
      let created = false;
      if (!product && accepted) {
        const ref = products[0];
        product = { ...ref, id: Math.max(...products.map((p) => p.id)) + 1, name: si.name, stock: 0, is_active: false, sku: `WS-${si.id}`, barcode: null, created_at: now(), updated_at: now() };
        ctx.addProduct(product);
        created = true;
      }
      const added = accepted * si.units_per_pack;
      if (product) product.stock += added;
      si.receipt = { received_quantity: si.quantity - missing, damaged_quantity: damaged, missing_quantity: missing, rejected_quantity: rejected,
        accepted_quantity: accepted, added_units: added, created_listing: created, buyer_product_id: product?.id ?? null };
      const item = o.items.find((i) => i.id === si.order_item_id)!;
      item.received_quantity += si.quantity - missing;
      item.accepted_quantity += accepted;
    }
    s.status = 'received';
    s.receipt = { id: id(), has_issues: issues, note: '', created_at: now() };
    if (issues) move(o, 'disputed', 'system', 'Damaged or missing goods');
    else if (o.items.every((i) => i.dispatched_quantity >= i.quantity) && o.shipments.every((x) => x.status === 'received')) {
      if (o.status === 'dispatched') move(o, 'delivered', 'system');
      move(o, 'completed', 'system', 'All goods received');
    }
    return null;
  }

  function report(side: 'sales' | 'purchases'): TradeReport {
    const rows = orders.filter((o) => o.role === (side === 'sales' ? 'seller' : 'buyer') && o.payment_status === 'paid');
    const value = rows.reduce((s, o) => s + Number(o.total), 0);
    const refunds = rows.reduce((s, o) => s + Number(o.refunded_amount), 0);
    const parties = new Map<string, { orders: number; value: number }>();
    const products = new Map<string, { packs: number; value: number }>();
    for (const o of rows) {
      const name = side === 'sales' ? o.buyer.name : o.seller.name;
      const p = parties.get(name) ?? { orders: 0, value: 0 };
      parties.set(name, { orders: p.orders + 1, value: p.value + Number(o.total) });
      for (const i of o.items) {
        const q = products.get(i.name) ?? { packs: 0, value: 0 };
        products.set(i.name, { packs: q.packs + i.quantity, value: q.value + Number(i.total) });
      }
    }
    const end = new Date().toISOString().slice(0, 10);
    return {
      start: new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10), end, orders: rows.length, value: money(value), refunds: money(refunds),
      net: money(value - refunds), tax: money(rows.reduce((s, o) => s + Number(o.tax_amount), 0)), delivery: money(rows.reduce((s, o) => s + Number(o.delivery_charge), 0)),
      settled: side === 'sales' ? money(rows.reduce((s, o) => s + Number(o.settled_amount ?? 0), 0)) : null,
      cancelled: rows.filter((o) => o.status === 'cancelled' || o.status === 'rejected').length, disputed: rows.filter((o) => o.status === 'disputed').length,
      by_status: {}, top_parties: [...parties].map(([name, v]) => ({ name, orders: v.orders, value: money(v.value) })),
      top_products: [...products].map(([name, v]) => ({ name, packs: v.packs, value: money(v.value) })),
    };
  }

  function rfqView(r: RfqDetail, side: 'buyer' | 'seller', detail: boolean): Rfq | RfqDetail {
    const base: Rfq = { id: r.id, number: r.number, title: r.title, status: r.status, status_label: r.status_label, needed_by: r.needed_by,
      expires_at: r.expires_at, created_at: r.created_at, buyer: r.buyer, item_count: r.items.length };
    if (side === 'buyer') Object.assign(base, { quotation_count: r.quotations.filter((q) => q.status !== 'withdrawn').length, suppliers: r.suppliers });
    else Object.assign(base, { my_quotation: r.quotations[0] ? { id: r.quotations[0].id, status: r.quotations[0].status } : null });
    if (!detail) return base;
    const me = ctx.current();
    return { ...base, note: r.note, items: r.items, quotations: r.quotations,
      ...(side === 'seller' ? { my_offers: me.offers.filter((o) => r.items.some((i) => i.master_product_id === o.master_product_id)).map((o) => ({
        id: o.id, master_product_id: o.master_product_id, unit_label: o.unit_label, units_per_pack: o.units_per_pack, price: o.price,
        available_quantity: o.available_quantity, tax_percentage: o.effective_tax_percentage })) } : {}) };
  }

  const sideOf = (r: RfqDetail) => (r as RfqDetail & { _side?: string })._side ?? 'buyer';

  return {
    guard,
    overview(): Result {
      const g = guard();
      if (g) return g;
      const me = ctx.current();
      const buyerOrders = orders.filter((o) => o.role === 'buyer');
      return [200, {
        cart: cart.length, purchases_open: buyerOrders.filter((o) => !['completed', 'cancelled', 'rejected', 'refunded', 'pending_payment'].includes(o.status)).length,
        to_receive: buyerOrders.filter((o) => ['dispatched', 'partially_dispatched', 'delivered'].includes(o.status)).length,
        low_stock: ctx.products().filter((p) => p.is_active && p.stock <= p.low_stock_threshold).length,
        rfq_open: rfqs.filter((r) => sideOf(r) === 'buyer' && r.status === 'open').length,
        ...(me.seller ? { sales_new: orders.filter((o) => o.role === 'seller' && o.status === 'confirmed').length,
          sales_open: orders.filter((o) => o.role === 'seller' && !['completed', 'cancelled', 'rejected', 'refunded', 'pending_payment'].includes(o.status)).length,
          rfq_inbox: rfqs.filter((r) => sideOf(r) === 'seller' && r.status === 'open' && !r.quotations.length).length,
          buyers_waiting: buyers.filter((b) => b.approval === 'requested').length } : {}),
      }];
    },
    buyerProfile(): Result {
      return guard() ?? [200, profile];
    },
    updateBuyerProfile(body: any): Result {
      const g = guard();
      if (g) return g;
      const gstin = String(body?.gstin ?? profile.gstin).trim().toUpperCase();
      if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return bad('gstin', 'Enter a valid 15-character GSTIN, e.g. 07ABCDE1234F1Z5.');
      const material = profile.status === 'verified' && (gstin !== profile.gstin || (body?.legal_name !== undefined && body.legal_name !== profile.legal_name));
      profile = { ...profile, ...body, gstin, ...(material ? { status: 'pending', status_label: 'Waiting for verification' } : {}) };
      return [200, profile];
    },
    submitBuyerProfile(): Result {
      const g = guard();
      if (g) return g;
      if (!profile.legal_name.trim() || !profile.gstin) return bad('gstin', 'Enter the registered business name and GSTIN to get verified.');
      // The mock verifies at once so the "verified buyers" offers can be tried.
      profile = { ...profile, status: 'verified', status_label: 'Verified', submitted_at: now(), reviewed_at: now() };
      return [200, profile];
    },
    market(query: URLSearchParams): Result | MarketOffer[] {
      const g = guard();
      if (g) return g;
      const q = (query.get('q') ?? '').toLowerCase();
      let rows = visible().filter((o) => !q || o.name.toLowerCase().includes(q) || (o.brand ?? '').toLowerCase().includes(q) || o.seller.name.toLowerCase().includes(q) || o.vendor_sku.toLowerCase() === q);
      if (query.get('seller')) rows = rows.filter((o) => o.seller.id === Number(query.get('seller')));
      if (query.get('master')) rows = rows.filter((o) => o.master_product_id === Number(query.get('master')));
      if (query.get('unit')) rows = rows.filter((o) => o.selling_unit === query.get('unit'));
      if (query.get('serviceable')) rows = rows.filter((o) => o.serves_you || o.seller.platform_delivery || o.seller.allows_pickup);
      if (query.get('saved')) rows = rows.filter((o) => relationships.get(o.seller.id)?.saved);
      if (query.get('negotiable')) rows = rows.filter((o) => o.is_negotiable);
      const sort = query.get('sort');
      rows = [...rows].sort((a, b) => (sort === 'price' ? Number(a.price) - Number(b.price) : sort === 'price_desc' ? Number(b.price) - Number(a.price) : sort === 'newest' ? b.id - a.id : a.name.localeCompare(b.name)));
      return rows.map((o) => priced(o, o.min_quantity));
    },
    offer(oid: number, quantity: number | null): Result {
      const g = guard();
      if (g) return g;
      const o = visible().find((x) => x.id === oid);
      if (!o) return notFound;
      return [200, { ...priced(o, quantity || o.min_quantity), others: visible().filter((x) => x.master_product_id === o.master_product_id && x.id !== o.id).length }];
    },
    compare(master: number, unitsWanted: number | null): Result {
      const g = guard();
      if (g) return g;
      const m = ctx.masters().find((x) => x.id === master);
      if (!m) return notFound;
      const rows = visible().filter((o) => o.master_product_id === master).map((o) => {
        let packs = o.min_quantity;
        if (unitsWanted) packs = Math.max(o.min_quantity, Math.ceil(unitsWanted / o.units_per_pack));
        return priced(o, packs);
      }).sort((a, b) => Number(a.quote.retail_unit_cost) - Number(b.quote.retail_unit_cost));
      return [200, { master_product: { id: m.id, name: m.name }, offers: rows }];
    },
    suppliers(query: URLSearchParams): Result {
      const g = guard();
      if (g) return g;
      const q = (query.get('q') ?? '').toLowerCase();
      const ids = new Set(visible().map((o) => o.seller.id));
      return [200, SUPPLIERS.filter((s) => ids.has(s.id) || relationships.has(s.id)).filter((s) => !q || s.name.toLowerCase().includes(q)).map((s) => ({
        ...s, saved: relationships.get(s.id)?.saved ?? false, approval: relationships.get(s.id)?.approval ?? 'none', serves_you: s.id !== 902,
      }))];
    },
    updateSupplier(sid: number, body: any): Result {
      const g = guard();
      if (g) return g;
      const s = SUPPLIERS.find((x) => x.id === sid);
      if (!s) return notFound;
      const rel = relationships.get(sid) ?? { saved: false, approval: 'none' as const };
      if (body && 'saved' in body) rel.saved = Boolean(body.saved);
      // The made-up suppliers approve requests at once.
      if (body?.request_approval) rel.approval = 'approved';
      relationships.set(sid, rel);
      return [200, { id: sid, ...rel, seller: s }];
    },
    cart(): Result {
      return guard() ?? [200, cartView()];
    },
    addToCart(body: any): Result {
      const g = guard();
      if (g) return g;
      const o = visible().find((x) => x.id === Number(body?.offer_id));
      if (!o) return notFound;
      const qty = Number(body?.quantity ?? o.min_quantity);
      if (!Number.isInteger(qty) || qty < 1) return bad('quantity', 'Must be at least 1.');
      const row = cart.find((r) => r.offer_id === o.id);
      if (row) row.quantity = body?.replace ? qty : row.quantity + qty;
      else cart.push({ id: id(), offer_id: o.id, quantity: qty });
      return [200, cartView()];
    },
    updateCartItem(rid: number, body: any): Result {
      const g = guard();
      if (g) return g;
      const row = cart.find((r) => r.id === rid);
      if (!row) return notFound;
      const qty = Number(body?.quantity);
      if (!Number.isInteger(qty) || qty < 1) return bad('quantity', 'Must be at least 1.');
      row.quantity = qty;
      return [200, cartView()];
    },
    removeCartItem(rid: number): Result {
      const g = guard();
      if (g) return g;
      cart = cart.filter((r) => r.id !== rid);
      return [200, cartView()];
    },
    checkout(body: any, key: string | undefined): Result {
      const g = guard();
      if (g) return g;
      if (!key) return bad('idempotency_key', 'Send an Idempotency-Key so a retry does not order twice.');
      const existing = checkouts.find((c) => c.key === key);
      if (existing) return [200, checkoutView(existing)];
      const view = cartView();
      if (!view.groups.length) return bad('cart', 'Your wholesale cart is empty.');
      const errors: Record<string, string[]> = {};
      const plan: { g: CartGroup; method: DeliveryMethod; charge: number }[] = [];
      for (const grp of view.groups) {
        const method = body?.delivery?.[String(grp.seller.id)] as DeliveryMethod | undefined;
        const option = grp.delivery_options.find((o) => o.method === method && o.available);
        grp.lines.forEach((l) => { if (Object.keys(l.problems).length) errors[`offer_${l.offer.id}`] = [Object.values(l.problems).join('; ')]; });
        if (Object.keys(grp.problems).length) errors[`seller_${grp.seller.id}`] = [Object.values(grp.problems).join('; ')];
        if (!option) errors[`delivery_${grp.seller.id}`] = [`Choose how ${grp.seller.name}'s order reaches you.`];
        else plan.push({ g: grp, method: option.method, charge: Number(option.charge) });
      }
      if (Object.keys(errors).length) return [400, errors];
      const c: CheckoutRow = { id: id(), key, status: 'pending', total: 0, expires_at: new Date(Date.now() + 30 * 60e3).toISOString(), paid_at: null, order_ids: [] };
      for (const { g: grp, method, charge } of plan) {
        const o = makeOrder('buyer', { shop_id: 1, name: 'Sharma General Store' }, { id: grp.seller.id, name: grp.seller.name },
          grp.lines.map((l) => ({ name: l.offer.name, master: l.offer.master_product_id, unit: l.offer.unit_label, upp: l.offer.units_per_pack, quantity: l.quantity, unit_price: l.quote.unit_price, tax: l.quote.tax_percentage })),
          charge, method, 'pending_payment');
        o.checkout_id = c.id;
        o.buyer_note = String(body?.note ?? '');
        orders.unshift(o);
        c.order_ids.push(o.id);
        c.total += Number(o.total);
      }
      checkouts.push(c);
      cart = [];
      return [201, checkoutView(c)];
    },
    pay(cid: number): Result {
      const g = guard();
      if (g) return g;
      const c = checkouts.find((x) => x.id === cid);
      return c ? [200, checkoutView(c)] : notFound;
    },
    verify(cid: number, body: any): Result {
      const g = guard();
      if (g) return g;
      const c = checkouts.find((x) => x.id === cid);
      if (!c) return notFound;
      if (body?.razorpay_order_id !== `order_mock_${c.id}`) return bad('payment', 'This payment is for another checkout.');
      if (c.status === 'pending') {
        c.status = 'paid';
        c.paid_at = now();
        orders.filter((o) => c.order_ids.includes(o.id)).forEach((o) => {
          o.payment_status = 'paid';
          o.confirmed_at = now();
          move(o, 'confirmed', 'system', 'Payment received');
        });
      }
      return [200, checkoutView(c)];
    },
    cancelCheckout(cid: number): Result {
      const g = guard();
      if (g) return g;
      const c = checkouts.find((x) => x.id === cid);
      if (!c) return notFound;
      if (c.status !== 'pending') return bad('status', 'This checkout is already paid.');
      c.status = 'cancelled';
      orders.filter((o) => c.order_ids.includes(o.id)).forEach((o) => { o.payment_status = 'cancelled'; move(o, 'cancelled', 'buyer', 'Cancelled before payment'); });
      return [200, checkoutView(c)];
    },
    listOrders(role: 'buyer' | 'seller', query: URLSearchParams) {
      const status = query.get('status')?.split(',');
      const q = (query.get('q') ?? '').toLowerCase();
      return orders
        .filter((o) => o.role === role && !(role === 'seller' && o.status === 'pending_payment'))
        .filter((o) => !status || status.includes(o.status))
        .filter((o) => !q || o.number.toLowerCase().includes(q) || o.buyer.name.toLowerCase().includes(q) || o.seller.name.toLowerCase().includes(q))
        .map(view);
    },
    order(role: 'buyer' | 'seller', oid: number): Result {
      const g = guard();
      if (g) return g;
      const o = findOrder(role, oid);
      return o ? [200, view(o)] : notFound;
    },
    orderAction(role: 'buyer' | 'seller', oid: number, action: string, body: any): Result {
      const g = guard();
      if (g) return g;
      const o = findOrder(role, oid);
      if (!o) return notFound;
      const reason = String(body?.reason ?? '').trim();
      const target: Record<string, OrderStatus> = { accept: 'accepted', pack: 'packed', reject: 'rejected', cancel: 'cancelled', complete: 'completed', dispute: 'disputed' };
      const to = action === 'cancel' && role === 'seller' && o.status === 'confirmed' ? 'rejected' : target[action];
      if (!to) return bad('action', 'Unknown action.');
      if (!(TRANSITIONS[o.status]?.[role] ?? []).includes(to)) return bad('status', `An order that is ${o.status_label.toLowerCase()} cannot become ${LABEL[to].toLowerCase()}.`);
      if ((role === 'seller' && (to === 'rejected' || to === 'cancelled')) || to === 'disputed') {
        if (!reason) return bad('reason', to === 'disputed' ? 'Say what is wrong.' : 'Say why, so the buyer knows.');
      }
      move(o, to, role, reason || (to === 'cancelled' ? 'Cancelled by the buyer' : ''));
      if (to === 'cancelled' || to === 'rejected') {
        o.refunded_amount = o.total;
        o.refunds.push({ id: id(), amount: o.total, status: 'processed', reason: reason || 'Order cancelled', created_at: now() });
      }
      return [200, view(o)];
    },
    dispatch(oid: number, body: any): Result {
      const g = guard();
      if (g) return g;
      const o = findOrder('seller', oid);
      if (!o) return notFound;
      if (!['accepted', 'packed', 'partially_dispatched'].includes(o.status)) return bad('status', 'Accept the order before dispatching it.');
      let lines: Record<string, number> = body?.items ?? {};
      if (!Object.keys(lines).length) lines = Object.fromEntries(o.items.filter((i) => i.quantity > i.dispatched_quantity).map((i) => [String(i.id), i.quantity - i.dispatched_quantity]));
      const items = [];
      for (const [k, raw] of Object.entries(lines)) {
        const item = o.items.find((i) => i.id === Number(k));
        const qty = Number(raw);
        if (!item) return bad('items', 'An item is not on this order.');
        if (qty < 0 || qty > item.quantity - item.dispatched_quantity) return bad('items', `${item.name}: at most ${item.quantity - item.dispatched_quantity} left to dispatch.`);
        if (qty) items.push({ item, qty });
      }
      if (!items.length) return bad('items', 'Nothing to dispatch.');
      const s: Shipment = {
        id: id(), number: o.shipments.length + 1, status: 'dispatched', status_label: 'On the way', method: o.delivery_method,
        method_label: METHOD[o.delivery_method], packages: Number(body?.packages ?? 1), weight_kg: body?.weight_kg ?? null,
        vehicle_number: body?.vehicle_number ?? '', driver_name: body?.driver_name ?? '', driver_phone: body?.driver_phone ?? '',
        tracking_note: body?.tracking_note ?? '', warehouse: warehouses.find((w) => w.id === Number(body?.warehouse_id))?.name ?? null,
        delivery_order_id: o.delivery_method === 'platform' ? `mock-${id()}` : null, dispatched_at: now(), delivered_at: null,
        items: items.map(({ item, qty }) => ({ id: id(), order_item_id: item.id, name: item.name, unit_label: item.unit_label, units_per_pack: item.units_per_pack, quantity: qty, receipt: null })),
        receipt: null,
      };
      items.forEach(({ item, qty }) => { item.dispatched_quantity += qty; });
      o.shipments.push(s);
      const done = o.items.every((i) => i.dispatched_quantity >= i.quantity);
      move(o, done ? 'dispatched' : 'partially_dispatched', 'system', `Shipment ${s.number}`);
      if (done) o.dispatched_at = now();
      return [200, view(o)];
    },
    delivered(oid: number, sid: number): Result {
      const g = guard();
      if (g) return g;
      const o = findOrder('seller', oid);
      const s = o?.shipments.find((x) => x.id === sid);
      if (!o || !s) return notFound;
      if (s.method === 'platform') return bad('status', 'TheNearByShop delivery updates this itself.');
      if (s.status === 'dispatched') {
        s.status = 'delivered';
        s.status_label = 'Delivered';
        s.delivered_at = now();
      }
      if (o.status === 'dispatched' && o.shipments.every((x) => x.status !== 'dispatched')) move(o, 'delivered', 'system', 'All shipments delivered');
      return [200, view(o)];
    },
    receive(oid: number, sid: number, body: any): Result {
      const g = guard();
      if (g) return g;
      const o = findOrder('buyer', oid);
      const s = o?.shipments.find((x) => x.id === sid);
      if (!o || !s) return notFound;
      if (s.receipt) return [200, view(o)];
      return receive(o, s, body?.items ?? {}) ?? [200, view(o)];
    },
    /** Demo only: the made-up supplier dispatches all of a purchase order (there is no supplier screen behind the mock). */
    simulateSupplier(o: WholesaleOrderDetail) {
      if (o.status !== 'confirmed') return;
      move(o, 'accepted', 'seller');
      const s: Shipment = { id: id(), number: 1, status: 'delivered', status_label: 'Delivered', method: o.delivery_method, method_label: METHOD[o.delivery_method],
        packages: 2, weight_kg: null, vehicle_number: 'DL1LA1234', driver_name: 'Suresh', driver_phone: '', tracking_note: '', warehouse: null,
        delivery_order_id: null, dispatched_at: now(), delivered_at: now(), receipt: null,
        items: o.items.map((i) => ({ id: id(), order_item_id: i.id, name: i.name, unit_label: i.unit_label, units_per_pack: i.units_per_pack, quantity: i.quantity, receipt: null })) };
      o.items.forEach((i) => { i.dispatched_quantity = i.quantity; });
      o.shipments.push(s);
      move(o, 'dispatched', 'system', 'Shipment 1');
      move(o, 'delivered', 'system', 'All shipments delivered');
    },
    orders: () => orders,
    warehouses(): Result {
      return guard() ?? [200, warehouses];
    },
    saveWarehouse(wid: number | null, body: any): Result {
      const g = guard();
      if (g) return g;
      if (!ctx.current().seller) return [403, { detail: 'Set up wholesale selling first.' }];
      if (!wid && (!String(body?.name ?? '').trim() || !String(body?.address ?? '').trim())) return [400, { name: ['This field is required.'], address: ['This field is required.'] }];
      if (body?.pincode && !/^[1-9]\d{5}$/.test(String(body.pincode))) return bad('pincode', 'Enter a 6-digit PIN code.');
      if (wid) {
        const w = warehouses.find((x) => x.id === wid);
        if (!w) return notFound;
        Object.assign(w, body);
        return [200, w];
      }
      const w: Warehouse = { id: id(), name: body.name, address: body.address, pincode: body.pincode ?? '', latitude: null, longitude: null, contact_phone: body.contact_phone ?? '', is_active: body.is_active !== false, created_at: now() };
      warehouses.push(w);
      return [201, w];
    },
    deleteWarehouse(wid: number): Result {
      const g = guard();
      if (g) return g;
      const w = warehouses.find((x) => x.id === wid);
      if (!w) return notFound;
      w.is_active = false;
      return [204, null];
    },
    buyers(query: URLSearchParams): Result {
      const g = guard();
      if (g) return g;
      const a = query.get('approval');
      return [200, buyers.filter((b) => !a || b.approval === a)];
    },
    decideBuyer(shopId: number, decision: string): Result {
      const g = guard();
      if (g) return g;
      const b = buyers.find((x) => x.buyer.shop_id === shopId);
      if (!b) return notFound;
      b.approval = decision === 'approve' ? 'approved' : 'rejected';
      b.approval_label = decision === 'approve' ? 'Approved' : 'Declined';
      b.decided_at = now();
      return [200, b];
    },
    prices: () => prices,
    savePrice(pid: number | null, body: any): Result {
      const g = guard();
      if (g) return g;
      if (body?.price !== undefined && !(Number(body.price) > 0)) return bad('price', 'Must be more than 0.');
      if (pid) {
        const p = prices.find((x) => x.id === pid);
        if (!p) return notFound;
        Object.assign(p, { ...body, price: body.price !== undefined ? money(Number(body.price)) : p.price, updated_at: now() });
        return [200, p];
      }
      const offer = ctx.current().offers.find((o) => o.id === Number(body?.offer_id));
      const buyer = buyers.find((b) => b.buyer.shop_id === Number(body?.buyer_shop_id));
      if (!offer || !buyer) return notFound;
      const existing = prices.find((p) => p.offer_id === offer.id && p.buyer_shop_id === buyer.buyer.shop_id);
      if (existing) return this.savePrice(existing.id, body);
      const p: NegotiatedPrice = { id: id(), offer_id: offer.id, offer_name: offer.name, unit_label: offer.unit_label, list_price: offer.price,
        buyer_shop_id: buyer.buyer.shop_id, buyer_name: buyer.buyer.name, price: money(Number(body.price)), valid_until: body.valid_until || null,
        is_active: body.is_active !== false, note: body.note ?? '', updated_at: now() };
      prices.unshift(p);
      return [201, p];
    },
    deletePrice(pid: number): Result {
      const g = guard();
      if (g) return g;
      prices = prices.filter((p) => p.id !== pid);
      return [204, null];
    },
    rfqList(side: 'buyer' | 'seller', query: URLSearchParams) {
      const status = query.get('status');
      return rfqs.filter((r) => sideOf(r) === side && (!status || r.status === status)).map((r) => rfqView(r, side, false));
    },
    rfq(side: 'buyer' | 'seller', rid: number): Result {
      const g = guard();
      if (g) return g;
      const r = rfqs.find((x) => x.id === rid && sideOf(x) === side);
      return r ? [200, rfqView(r, side, true)] : notFound;
    },
    createRfq(body: any): Result {
      const g = guard();
      if (g) return g;
      if (!String(body?.title ?? '').trim()) return bad('title', 'Give the request a title.');
      const items = (body?.items ?? []) as { master_product_id: number; quantity: number; target_price?: string }[];
      if (!items.length) return bad('items', 'Add at least one product.');
      const masters = ctx.masters();
      if (items.some((i) => !masters.some((m) => m.id === Number(i.master_product_id)) || !(Number(i.quantity) >= 1))) return bad('items', 'Choose products from the catalogue and a quantity of at least 1.');
      const sellerIds = new Set(market.filter((o) => items.some((i) => i.master_product_id === o.master_product_id)).map((o) => o.seller.id));
      const chosen = (body?.supplier_ids?.length ? SUPPLIERS.filter((s) => body.supplier_ids.includes(s.id)) : SUPPLIERS.filter((s) => sellerIds.has(s.id)));
      if (!chosen.length) return bad('suppliers', 'No supplier sells these products yet. Choose suppliers yourself.');
      const r: RfqDetail = {
        id: id(), number: `RFQ-2612-${String(seq).padStart(6, '0')}`, title: body.title, status: 'open', status_label: 'Open', needed_by: body.needed_by || null,
        expires_at: new Date(Date.now() + (Number(body.valid_days) || 7) * 864e5).toISOString(), created_at: now(), buyer: { shop_id: 1, name: 'Sharma General Store' },
        item_count: items.length, note: body.note ?? '', suppliers: chosen.map((s) => ({ id: s.id, name: s.name })),
        items: items.map((i) => ({ id: id(), master_product_id: Number(i.master_product_id), name: masters.find((m) => m.id === Number(i.master_product_id))!.name, quantity: Number(i.quantity), target_price: i.target_price || null, note: '' })),
        quotations: [],
      };
      // The first matching supplier answers at once, so the flow can be tried end to end.
      const first = chosen[0];
      const lines: QuotationLine[] = r.items.flatMap((it) => {
        const o = market.find((x) => x.seller.id === first.id && x.master_product_id === it.master_product_id);
        if (!o) return [];
        const packs = Math.max(o.min_quantity, Math.ceil(it.quantity / o.units_per_pack));
        const q = quoteOffer(o, packs, { unitPrice: Number(o.price) * 0.95 });
        return [{ request_item: it.id, offer: o.id, name: o.name, unit_label: o.unit_label, units_per_pack: o.units_per_pack, quantity: packs, unit_price: q.unit_price,
          tax_percentage: q.tax_percentage, subtotal: q.subtotal, tax_amount: q.tax_amount, total: q.total, retail_units: q.retail_units, retail_unit_cost: q.retail_unit_cost }];
      });
      if (lines.length) {
        const sub = lines.reduce((s, l) => s + Number(l.subtotal), 0);
        const total = lines.reduce((s, l) => s + Number(l.total), 0);
        r.quotations.push({ id: id(), seller: { id: first.id, name: first.name }, status: 'submitted', status_label: 'Sent', order_ids: [], versions: [{
          number: 1, lines, subtotal: money(sub), tax_amount: money(total - sub), delivery_charge: '0.00', total: money(total), delivery_method: first.own_delivery ? 'seller' : 'platform',
          dispatch_days: first.dispatch_days, valid_until: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), note: 'Free delivery on this quote.', created_at: now() }] });
      }
      rfqs.unshift(r);
      return [201, rfqView(r, 'buyer', true)];
    },
    cancelRfq(rid: number): Result {
      const g = guard();
      if (g) return g;
      const r = rfqs.find((x) => x.id === rid && sideOf(x) === 'buyer');
      if (!r) return notFound;
      if (r.status !== 'open') return bad('status', 'Only an open request can be cancelled.');
      r.status = 'cancelled';
      r.status_label = 'Cancelled';
      return [200, rfqView(r, 'buyer', true)];
    },
    acceptQuotation(rid: number, qid: number, key: string | undefined): Result {
      const g = guard();
      if (g) return g;
      if (!key) return bad('idempotency_key', 'Send an Idempotency-Key so a retry does not order twice.');
      const existing = checkouts.find((c) => c.key === key);
      if (existing) return [200, checkoutView(existing)];
      const r = rfqs.find((x) => x.id === rid && sideOf(x) === 'buyer');
      const q = r?.quotations.find((x) => x.id === qid);
      if (!r || !q) return notFound;
      if (q.status !== 'submitted' || r.status !== 'open') return bad('status', 'This quotation can no longer be accepted.');
      const v = q.versions[0];
      const o = makeOrder('buyer', { shop_id: 1, name: 'Sharma General Store' }, q.seller,
        v.lines.map((l) => ({ name: l.name, master: r.items.find((i) => i.id === l.request_item)!.master_product_id, unit: l.unit_label, upp: l.units_per_pack, quantity: l.quantity, unit_price: l.unit_price, tax: l.tax_percentage })),
        Number(v.delivery_charge), v.delivery_method, 'pending_payment');
      const c: CheckoutRow = { id: id(), key, status: 'pending', total: Number(o.total), expires_at: new Date(Date.now() + 30 * 60e3).toISOString(), paid_at: null, order_ids: [o.id] };
      o.checkout_id = c.id;
      o.quotation_id = q.id;
      orders.unshift(o);
      checkouts.push(c);
      q.status = 'accepted';
      q.status_label = 'Accepted';
      q.order_ids = [o.id];
      r.quotations.filter((x) => x.id !== q.id && x.status === 'submitted').forEach((x) => { x.status = 'declined'; x.status_label = 'Declined'; });
      r.status = 'accepted';
      r.status_label = 'Quote accepted';
      return [201, checkoutView(c)];
    },
    sendQuotation(rid: number, body: any): Result {
      const g = guard();
      if (g) return g;
      const r = rfqs.find((x) => x.id === rid && sideOf(x) === 'seller');
      if (!r) return notFound;
      if (r.status !== 'open') return bad('status', 'This request is closed.');
      const me = ctx.current();
      const raw = (body?.lines ?? []) as { request_item: number; offer: number; quantity: number; unit_price: string }[];
      if (!raw.length) return bad('lines', 'Quote at least one product.');
      const lines: QuotationLine[] = [];
      for (const l of raw) {
        const o = me.offers.find((x) => x.id === Number(l.offer));
        const item = r.items.find((i) => i.id === Number(l.request_item));
        if (!o || !item || o.master_product_id !== item.master_product_id) return bad('lines', 'Quote from one of your active wholesale offers.');
        if (!(Number(l.quantity) >= 1) || !(Number(l.unit_price) > 0)) return bad('lines', 'Quantity and price must be more than 0.');
        const q = quoteOffer(o, Number(l.quantity), { unitPrice: Number(l.unit_price) });
        lines.push({ request_item: item.id, offer: o.id, name: o.name, unit_label: o.unit_label, units_per_pack: o.units_per_pack, quantity: Number(l.quantity), unit_price: q.unit_price,
          tax_percentage: q.tax_percentage, subtotal: q.subtotal, tax_amount: q.tax_amount, total: q.total, retail_units: q.retail_units, retail_unit_cost: q.retail_unit_cost });
      }
      const sub = lines.reduce((s, l) => s + Number(l.subtotal), 0);
      const goods = lines.reduce((s, l) => s + Number(l.total), 0);
      const charge = Number(body?.delivery_charge ?? 0);
      let q: Quotation | undefined = r.quotations[0];
      if (q?.status === 'accepted') return bad('status', 'Your quotation was accepted; it can no longer be changed.');
      if (!q) {
        q = { id: id(), seller: { id: 0, name: me.seller?.legal_name ?? '' }, status: 'submitted', status_label: 'Sent', versions: [], order_ids: [] };
        r.quotations.push(q);
      }
      q.status = 'submitted';
      q.status_label = 'Sent';
      q.versions.unshift({ number: q.versions.length + 1, lines, subtotal: money(sub), tax_amount: money(goods - sub), delivery_charge: money(charge), total: money(goods + charge),
        delivery_method: body?.delivery_method ?? 'seller', dispatch_days: Number(body?.dispatch_days ?? 1), valid_until: body?.valid_until || new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
        note: body?.note ?? '', created_at: now() });
      return [201, rfqView(r, 'seller', true)];
    },
    withdrawQuotation(rid: number): Result {
      const g = guard();
      if (g) return g;
      const r = rfqs.find((x) => x.id === rid && sideOf(x) === 'seller');
      const q = r?.quotations[0];
      if (!r || !q) return notFound;
      if (q.status !== 'submitted') return bad('status', 'Only a sent quotation can be withdrawn.');
      q.status = 'withdrawn';
      q.status_label = 'Withdrawn';
      return [200, rfqView(r, 'seller', true)];
    },
    report(side: 'sales' | 'purchases'): Result {
      return guard() ?? [200, report(side)];
    },
    replenishment(coverDays: number): Result {
      const g = guard();
      if (g) return g;
      const vis = visible();
      const items: RestockItem[] = ctx.products().filter((p) => p.is_active && p.stock <= p.low_stock_threshold).map((p) => {
        const need = Math.max(p.low_stock_threshold * 2 - p.stock, 1);
        const options = vis.filter((o) => o.name === p.name).map((o) => {
          const packs = Math.max(o.min_quantity, Math.ceil(need / o.units_per_pack));
          const q = quoteOffer(o, packs);
          const margin = Number(p.price) - Number(q.retail_unit_cost);
          return { offer_id: o.id, seller_id: o.seller.id, seller_name: o.seller.name, unit_label: o.unit_label, units_per_pack: o.units_per_pack, packs, retail_units: q.retail_units,
            total: q.total, retail_unit_cost: q.retail_unit_cost, margin: money(margin), margin_percent: Number(p.price) ? money((margin / Number(p.price)) * 100) : null, problems: q.problems, negotiated: false };
        }).sort((a, b) => Number(a.retail_unit_cost) - Number(b.retail_unit_cost)).slice(0, 3);
        return { product_id: p.id, name: p.name, master_product_id: 0, stock: p.stock, low_stock_threshold: p.low_stock_threshold, daily_sales: 0, days_left: null,
          suggested_units: need, selling_price: String(p.price), options };
      });
      return [200, { cover_days: coverDays || 14, items }];
    },
  };
}
