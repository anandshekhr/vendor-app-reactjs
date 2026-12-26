/**
 * Mock of /vendor/dashboard/api/wholesale/* (api-services apps.wholesale) for development and e2e tests.
 * Mirrors the server's rules: approval before offers, slab checks, server-side prices.
 * localStorage 'tnbs.mock.wholesale': 'off' (feature off: 404), 'approved' (start as an approved seller), else a new vendor.
 * Staff get 403, as on the server. An application submitted with legal name "Auto Approve" is approved at once.
 */
import type {
  OfferQuote, PriceTier, SellerStatus, WholesaleDocument, WholesaleOffer, WholesaleSeller, WholesaleStatus,
} from '@/features/wholesale/api';
import { DOCUMENT_LABELS, UNIT_LABELS } from '@/features/wholesale/api';
import { units as countUnits } from '@/features/wholesale/offers';
import type { MasterCatalogItem } from '@/types/api';

type Result = [number, unknown];
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PIN_RE = /^[1-9]\d{5}$/;

function mode(): string {
  try {
    return localStorage.getItem('tnbs.mock.wholesale') ?? '';
  } catch {
    return '';
  }
}

const list = (errors: Record<string, string>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, [v]]));
const money = (v: unknown) => Number(v ?? 0).toFixed(2);

export function createWholesaleMock(masters: () => MasterCatalogItem[], stockFor: (masterName: string) => number) {
  let seller: WholesaleSeller | null = null;
  let offers: WholesaleOffer[] = [];
  let nextOffer = 1;
  let nextDoc = 1;
  let initialised = false;

  function blank(): WholesaleSeller {
    return {
      kinds: [], status: 'draft', status_label: 'Draft', can_sell: false, legal_name: 'Sharma General Store',
      registration_type: '', registration_number: '', gstin: '', warehouse_address: '', warehouse_pincode: '',
      category_ids: [], brands: '', min_order_value: '0.00', serviceable_pincodes: [], service_radius_km: null,
      own_delivery: true, platform_delivery: false, delivery_charge: '0.00', free_delivery_above: null, allows_pickup: false, dispatch_days: 1, return_policy: '', cancellation_policy: '',
      payment_terms: '', submitted_at: null, reviewed_at: null, review_note: '', missing: {}, documents: [],
    };
  }

  const LABELS: Record<SellerStatus, string> = {
    draft: 'Draft', pending: 'Waiting for review', approved: 'Approved', rejected: 'Changes needed', suspended: 'Suspended',
  };

  function init() {
    if (initialised) return;
    initialised = true;
    if (mode() === 'approved') {
      seller = { ...blank(), kinds: ['wholesaler'], status: 'approved', status_label: 'Approved', can_sell: true,
        gstin: '07ABCDE1234F1Z5', warehouse_address: 'Plot 4, Okhla Phase 2', warehouse_pincode: '110020',
        serviceable_pincodes: ['110020'], submitted_at: new Date().toISOString() };
      const m = masters()[0];
      offers = [offerFrom({ master_product_id: m.id, selling_unit: 'carton', units_per_pack: 24, price: '600.00',
        min_quantity: 5, tiers: [{ min_quantity: 20, price: '580.00' }, { min_quantity: 50, price: '560.00' }] })];
    }
  }

  function missing(s: WholesaleSeller): Record<string, string> {
    const m: Record<string, string> = {};
    if (!s.kinds.length) m.kinds = 'Choose at least one: wholesaler, distributor or manufacturer.';
    if (!s.legal_name.trim()) m.legal_name = 'Enter the registered business name.';
    if (!s.gstin) m.gstin = 'Enter your GSTIN.';
    if (!s.warehouse_address.trim() || !s.warehouse_pincode) m.warehouse_address = 'Enter the address and PIN code you dispatch from.';
    if (!s.serviceable_pincodes.length && !s.service_radius_km) m.serviceable_pincodes = 'Add the PIN codes you deliver to, or a delivery distance.';
    return m;
  }

  function view(s: WholesaleSeller): WholesaleSeller {
    return { ...s, status_label: LABELS[s.status], can_sell: s.status === 'approved',
      missing: s.status === 'draft' || s.status === 'rejected' ? missing(s) : {} };
  }

  function guard(): Result | null {
    if (mode() === 'off') return [404, { detail: 'Wholesale is not available.' }];
    try {
      if (localStorage.getItem('tnbs.mock.role') === 'staff') return [403, { detail: "Your role (Staff) can't use this. Ask the shop owner." }];
    } catch {
      /* ignore */
    }
    init();
    return null;
  }

  function offerFrom(body: Partial<WholesaleOffer>, prev?: WholesaleOffer): WholesaleOffer {
    const merged = { ...(prev ?? {}), ...body } as WholesaleOffer;
    const master = masters().find((m) => m.id === Number(merged.master_product_id))!;
    const upp = Number(merged.units_per_pack) || 1;
    const stock = stockFor(master.name);
    const unit = merged.selling_unit ?? 'carton';
    return {
      id: prev?.id ?? nextOffer++,
      master_product_id: master.id, product_id: 1000 + master.id, name: master.name, brand: master.brand_name,
      image: master.image, mrp: master.max_retail_price != null ? money(master.max_retail_price) : null,
      vendor_sku: merged.vendor_sku ?? '', selling_unit: unit, custom_unit_label: merged.custom_unit_label ?? '',
      unit_label: unit === 'custom' && merged.custom_unit_label ? merged.custom_unit_label : UNIT_LABELS[unit],
      units_per_pack: upp, price: money(merged.price), tiers: (merged.tiers ?? []).map((t) => ({ min_quantity: Number(t.min_quantity), price: money(t.price) })),
      min_quantity: Number(merged.min_quantity ?? 1), max_quantity: merged.max_quantity ? Number(merged.max_quantity) : null,
      quantity_step: Number(merged.quantity_step ?? 1) || 1, min_order_value: money(merged.min_order_value),
      tax_percentage: merged.tax_percentage != null && merged.tax_percentage !== '' ? money(merged.tax_percentage) : null,
      effective_tax_percentage: merged.tax_percentage != null && merged.tax_percentage !== '' ? money(merged.tax_percentage) : '18.00',
      price_includes_gst: Boolean(merged.price_includes_gst), batch_number: merged.batch_number ?? '',
      expiry_date: merged.expiry_date || null, dispatch_days: merged.dispatch_days ?? null,
      effective_dispatch_days: merged.dispatch_days ?? seller?.dispatch_days ?? 1,
      is_returnable: Boolean(merged.is_returnable), is_negotiable: Boolean(merged.is_negotiable),
      visibility: merged.visibility ?? 'all', is_active: merged.is_active !== false,
      stock_units: stock, available_quantity: Math.floor(stock / upp),
      created_at: prev?.created_at ?? new Date().toISOString(), updated_at: new Date().toISOString(),
    };
  }

  function offerErrors(o: WholesaleOffer, tiers: PriceTier[] | undefined): Record<string, string> | null {
    const e: Record<string, string> = {};
    if (!(Number(o.price) > 0)) e.price = 'Enter a price above zero.';
    if (o.selling_unit === 'custom' && !o.custom_unit_label.trim()) e.custom_unit_label = 'Name the unit, e.g. "Crate".';
    if (o.max_quantity != null && o.max_quantity < o.min_quantity) e.max_quantity = 'Must be at least the minimum quantity.';
    if (o.quantity_step > 1 && o.min_quantity % o.quantity_step) e.min_quantity = `Must be a multiple of the order step (${o.quantity_step}).`;
    if (tiers) {
      const qs = tiers.map((t) => Number(t.min_quantity));
      let prev = Number(o.price);
      if (new Set(qs).size !== qs.length) e.tiers = 'Each slab needs a different starting quantity.';
      else
        for (const t of [...tiers].sort((a, b) => a.min_quantity - b.min_quantity)) {
          if (t.min_quantity <= o.min_quantity) { e.tiers = `Slabs start above the minimum order (${o.min_quantity}); the base price covers that.`; break; }
          if (Number(t.price) > prev) { e.tiers = 'Each slab should cost the same or less than the one before.'; break; }
          prev = Number(t.price);
        }
    }
    if (offers.some((x) => x.id !== o.id && x.master_product_id === o.master_product_id && x.selling_unit === o.selling_unit && x.units_per_pack === o.units_per_pack))
      e.units_per_pack = 'You already offer this product in this pack. Edit that offer instead.';
    return Object.keys(e).length ? e : null;
  }

  return {
    status(): Result {
      const denied = guard();
      if (denied) return denied;
      const s: WholesaleStatus = {
        enabled: true,
        seller: seller ? { status: seller.status, status_label: LABELS[seller.status], kinds: seller.kinds, review_note: seller.review_note } : null,
        can_sell: seller?.status === 'approved', can_buy: true,
        capabilities: ['retailer', ...(seller?.status === 'approved' ? seller.kinds : [])],
      };
      return [200, s];
    },
    seller(): Result {
      return guard() ?? [200, view(seller ?? blank())];
    },
    updateSeller(body: any): Result {
      const denied = guard();
      if (denied) return denied;
      const s = seller ?? blank();
      if (s.status === 'suspended') return [400, { non_field_errors: ['Wholesale selling is suspended. Contact support to change it.'] }];
      const e: Record<string, string> = {};
      const next = { ...s, ...body } as WholesaleSeller;
      next.gstin = String(next.gstin ?? '').trim().toUpperCase();
      if (next.gstin && !GSTIN_RE.test(next.gstin)) e.gstin = 'Enter a valid 15-character GSTIN, e.g. 07ABCDE1234F1Z5.';
      const pins = (next.serviceable_pincodes ?? []).map((p) => String(p).trim()).filter(Boolean);
      const bad = pins.filter((p) => !PIN_RE.test(p));
      if (bad.length) e.serviceable_pincodes = `Not valid PIN codes: ${bad.slice(0, 5).join(', ')}.`;
      next.serviceable_pincodes = [...new Set(pins)].sort();
      if (next.warehouse_pincode && !PIN_RE.test(next.warehouse_pincode)) e.warehouse_pincode = 'Enter a 6-digit PIN code.';
      if (!next.own_delivery && !next.platform_delivery) e.own_delivery = 'Choose at least one way to deliver.';
      if (Object.keys(e).length) return [400, list(e)];
      if (s.status === 'approved' && (body.kinds || body.gstin !== undefined && next.gstin !== s.gstin || body.legal_name !== undefined && body.legal_name !== s.legal_name))
        next.status = 'pending';
      seller = next;
      return [200, view(seller)];
    },
    submit(): Result {
      const denied = guard();
      if (denied) return denied;
      if (!seller) return [400, { legal_name: ['Fill in the application first.'] }];
      if (seller.status !== 'draft' && seller.status !== 'rejected') return [400, { status: [`The application is already ${LABELS[seller.status].toLowerCase()}.`] }];
      const m = missing(seller);
      if (Object.keys(m).length) return [400, list(m)];
      seller = { ...seller, status: seller.legal_name === 'Auto Approve' ? 'approved' : 'pending', submitted_at: new Date().toISOString(), review_note: '' };
      return [200, view(seller)];
    },
    uploadDocument(body: unknown): Result {
      const denied = guard();
      if (denied) return denied;
      const form = body instanceof FormData ? body : null;
      const file = form?.get('file') as File | null;
      const kind = String(form?.get('kind') ?? 'other') as WholesaleDocument['kind'];
      if (!file) return [400, { file: ['Choose a file.'] }];
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return [400, { file: ['Upload a PDF, JPG or PNG.'] }];
      if (file.size > 10 * 1024 * 1024) return [400, { file: ['Files can be up to 10 MB.'] }];
      seller = seller ?? blank();
      const doc: WholesaleDocument = { id: nextDoc++, kind, kind_label: DOCUMENT_LABELS[kind] ?? 'Other', original_name: file.name, uploaded_at: new Date().toISOString() };
      seller = { ...seller, documents: [doc, ...seller.documents] };
      return [201, doc];
    },
    deleteDocument(id: number): Result {
      const denied = guard();
      if (denied) return denied;
      if (!seller) return [404, { detail: 'Not found.' }];
      if (seller.status === 'pending' || seller.status === 'approved') return [400, ['Documents of an application under review or approved cannot be removed.']];
      seller = { ...seller, documents: seller.documents.filter((d) => d.id !== id) };
      return [204, null];
    },
    guard,
    /** For the trade mock: this vendor's own seller record and offers. */
    current(): { seller: WholesaleSeller | null; offers: WholesaleOffer[] } {
      init();
      return { seller: seller ? view(seller) : null, offers: offers.map((o) => offerFrom({}, o)) };
    },
    /** Call guard() first. */
    listOffers(query: URLSearchParams): WholesaleOffer[] {
      const q = (query.get('search') ?? '').toLowerCase();
      const active = query.get('active');
      return offers
        .map((o) => offerFrom({}, o))
        .filter((o) => (!q || o.name.toLowerCase().includes(q) || o.vendor_sku.toLowerCase().includes(q)) && (!active || String(o.is_active) === active))
        .sort((a, b) => b.id - a.id);
    },
    createOffer(body: any): Result {
      const denied = guard();
      if (denied) return denied;
      if (seller?.status !== 'approved') return [403, { detail: 'Your wholesale application has to be approved before you can add offers.' }];
      if (!masters().some((m) => m.id === Number(body?.master_product_id))) return [400, { master_product_id: ['Choose a product.'] }];
      const draft = offerFrom(body);
      const e = offerErrors(draft, body?.tiers);
      if (e) {
        nextOffer--;
        return [400, list(e)];
      }
      draft.tiers.sort((a, b) => a.min_quantity - b.min_quantity);
      offers.push(draft);
      return [201, draft];
    },
    updateOffer(id: number, body: any): Result {
      const denied = guard();
      if (denied) return denied;
      const i = offers.findIndex((o) => o.id === id);
      if (i < 0) return [404, { detail: 'Not found.' }];
      if (body?.master_product_id && Number(body.master_product_id) !== offers[i].master_product_id) return [400, { master_product_id: ['The product of an offer cannot be changed.'] }];
      const next = offerFrom(body, offers[i]);
      const e = offerErrors(next, body?.tiers);
      if (e) return [400, list(e)];
      next.tiers.sort((a, b) => a.min_quantity - b.min_quantity);
      offers[i] = next;
      return [200, next];
    },
    deleteOffer(id: number): Result {
      const denied = guard();
      if (denied) return denied;
      const before = offers.length;
      offers = offers.filter((o) => o.id !== id);
      return before === offers.length ? [404, { detail: 'Not found.' }] : [204, null];
    },
    quote(id: number, quantity: number): Result {
      const denied = guard();
      if (denied) return denied;
      const o = offers.find((x) => x.id === id);
      if (!o) return [404, { detail: 'Not found.' }];
      if (!Number.isInteger(quantity) || quantity < 1) return [400, { quantity: ['Enter a quantity between 1 and 1,000,000.'] }];
      return [200, quoteOffer(offerFrom({}, o), quantity)];
    },
  };
}

/** The server's pricing.quote, for the mock: slab, GST, retail units and every rule the quantity breaks. */
export function quoteOffer(
  o: Pick<WholesaleOffer, 'tiers' | 'price' | 'effective_tax_percentage' | 'price_includes_gst' | 'unit_label' | 'min_quantity' | 'max_quantity' | 'quantity_step' | 'available_quantity' | 'units_per_pack'>,
  quantity: number,
  fixed?: { negotiated?: number | null; unitPrice?: number },
): OfferQuote & { negotiated: boolean } {
  let tier: PriceTier | undefined = [...o.tiers].filter((t) => t.min_quantity <= quantity).sort((a, b) => b.min_quantity - a.min_quantity)[0];
  let unit = Number(tier ? tier.price : o.price);
  let negotiated = false;
  if (fixed?.unitPrice != null) {
    unit = fixed.unitPrice;
    tier = undefined;
  } else if (fixed?.negotiated != null && fixed.negotiated < unit) {
    unit = fixed.negotiated;
    tier = undefined;
    negotiated = true;
  }
  const line = Math.round(unit * quantity * 100) / 100;
  const rate = Number(o.effective_tax_percentage);
  const subtotal = o.price_includes_gst ? Math.round((line * 100 * 100) / (100 + rate)) / 100 : line;
  const total = o.price_includes_gst ? line : Math.round((line + (line * rate) / 100) * 100) / 100;
  const problems: Record<string, string> = {};
  const label = o.unit_label;
  if (quantity < o.min_quantity) problems.min_quantity = `The minimum order is ${countUnits(o.min_quantity, label)}.`;
  else if (o.max_quantity && quantity > o.max_quantity) problems.max_quantity = `At most ${countUnits(o.max_quantity, label)} per order.`;
  if (o.quantity_step > 1 && quantity % o.quantity_step) problems.quantity_step = `Order in multiples of ${countUnits(o.quantity_step, label)}.`;
  if (quantity > o.available_quantity) problems.stock = `Only ${countUnits(o.available_quantity, label)} in stock.`;
  const units = quantity * o.units_per_pack;
  return {
    quantity, unit_price: unit.toFixed(2), tier_min_quantity: tier?.min_quantity ?? null, subtotal: subtotal.toFixed(2),
    tax_percentage: rate.toFixed(2), tax_amount: (total - subtotal).toFixed(2), total: total.toFixed(2),
    retail_units: units, retail_unit_cost: (total / units).toFixed(2), ok: !Object.keys(problems).length, problems, negotiated,
  };
}
