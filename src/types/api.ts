/**
 * Types mirroring the Django serializers (see API_MAPPING.md for the source of each).
 * DRF DecimalFields serialise as strings; they are typed `Decimal` and parsed only for display.
 */
export type Decimal = string | number;
export type ISODateTime = string;

// ─── Auth ────────────────────────────────────────────────────────────────────

export interface VerifyOtpResponse {
  token: { access: string; refresh: string };
  user_id: number;
  vendorUserId: number | null;
  bdaUserId: number | null;
  /** Returned by /api/v1/login/verify-otp for vendors. */
  shopId?: number | null;
  shopSlug?: string | null;
  /** owner / manager / staff: who this login is in the shop (servers with vendor teams). */
  teamRole?: TeamRole;
}

// ─── Vendor / shop ───────────────────────────────────────────────────────────

export interface ApiUser {
  id: number;
  username: string;
  email: string;
  phone_number: string;
  role: string;
  is_phone_verified: boolean;
  is_email_verified: boolean;
}

export interface ShopLocation {
  shop?: number;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  latitude?: Decimal | null;
  longitude?: Decimal | null;
  address?: string;
}

export interface ShopDocumentRecord {
  id: number;
  registration_number: string;
  gstin: string;
  pan_card: string;
}

export interface VendorShopSummary {
  id: number;
  name: string;
  slug?: string | null;
  shop_image?: string | null;
  cover_image?: string | null;
  category?: unknown;
  category_name?: string;
  is_accepting_orders?: boolean;
  address?: string | null;
  location?: ShopLocation | null;
  documents?: ShopDocumentRecord[];
}

export interface BankDetailRecord {
  id: number;
  account_holder_name: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  upi_id?: string | null;
}

export interface VendorMe {
  id: number;
  business_name: string;
  slug: string | null;
  is_verified: boolean;
  user: ApiUser;
  bda: { id: number; region: string } | null;
  bank_details: BankDetailRecord[];
  shop: VendorShopSummary | null;
  wallet_balance: Decimal;
  created_at: ISODateTime;
}

export interface ShopProfile {
  id: number;
  name: string;
  tagline: string | null;
  description: string | null;
  shop_image: string | null;
  cover_image: string | null;
  delivery_time_min: number;
  delivery_time_max: number;
  minimum_order: Decimal;
  free_delivery_threshold: Decimal;
  /** Who delivers this shop's orders by default (api-services Shop.delivery_mode). Missing on older servers. */
  delivery_mode?: DeliveryMode;
  /** In-building delivery (api-services orders/services/in_building.py). Missing on older servers. */
  building_name?: string;
  /** The shop's floor: 0 = ground, negative = basement. */
  building_floor?: number | null;
  building_has_lift?: boolean | null;
  /** The shop's own charge for orders inside its building (0 = free); null = the platform's floor-based rate. */
  in_building_delivery_charge?: Decimal | null;
  /** How far the shop delivers from its pin (km); null = the platform default. Missing on older servers. */
  delivery_radius_km?: Decimal | null;
  default_delivery_radius_km?: number;
  is_accepting_orders: boolean;
  /** Billing closed the shop for overdue subscription dues; it can't be reopened until they're paid. */
  paused_for_dues?: boolean;
  is_service_provider: boolean;
  /** product / service / hybrid (both). Follows the shop's categories. Missing on older servers. */
  business_type?: 'product' | 'service' | 'hybrid';
  categories?: { id: number; name: string; category_type: 'product' | 'service' }[];
  /** Ways customers at the shop can order (after scanning its QR or when nearby). null = the category default. */
  offers_dine_in?: boolean | null;
  offers_takeaway?: boolean | null;
  offers_pickup?: boolean | null;
  /** What the shop's category gives when the switches above are null (food: dine-in + takeaway; others: pickup). */
  fulfilment_defaults?: Record<'dine_in' | 'takeaway' | 'pickup', boolean>;
  /** What customers are offered now. */
  fulfilment_options?: ('dine_in' | 'takeaway' | 'pickup')[];
}

export interface CategorySubscription {
  cost: Decimal;
  frequency: 'daily' | 'weekly' | 'monthly';
  grace_days: number;
  description: string;
}

export interface ShopCategoryOption {
  id: number;
  name: string;
  category_type: 'product' | 'service';
  parent: string | null;
  subscription: CategorySubscription | null;
}

/** GET/PUT /vendor/dashboard/api/store/categories/ */
export interface ShopCategories {
  business_type: 'product' | 'service' | 'hybrid';
  selected: ShopCategoryOption[];
  available: ShopCategoryOption[];
  subscription_monthly_estimate: Decimal;
  max_categories: number;
  added?: number[];
  removed?: number[];
}

export interface StoreHour {
  day_of_week: number; // 0 = Monday … 6 = Sunday
  day_label?: string;
  opening_time: string; // HH:MM[:SS]
  closing_time: string;
  is_open: boolean;
}

/** GET/POST /vendor/dashboard/api/store/open-status/ (accounts/shop_hours.open_state). */
export interface ShopOpenStatus {
  is_open_now: boolean;
  is_accepting_orders: boolean;
  /** The Open/Closed switch overrides the store hours until `override_until`. */
  override: '' | 'open' | 'closed';
  override_until: ISODateTime | null;
  schedule_open_now: boolean;
  has_hours: boolean;
  next_opening: ISODateTime | null;
  paused_for_dues: boolean;
}
export type ShopOpenAction = 'open' | 'close' | 'close_until_reopened';

// ─── Dashboard ───────────────────────────────────────────────────────────────

export interface DashboardStats {
  total_orders: number;
  pending_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  /** null for team members whose role doesn't see revenue (staff). */
  revenue_today: Decimal | null;
  revenue_month: Decimal | null;
  total_products: number;
  low_stock_products: number;
  /** null for team members: the wallet is the owner's. */
  wallet_balance: Decimal | null;
  pending_payout: Decimal | null;
  /** Customer chat messages the shop hasn't read (absent on older servers). */
  unread_messages?: number;
  unread_conversations?: number;
}

export interface DashboardResponse {
  stats: DashboardStats;
  daily_sales: { date: string; total: number }[];
  orders_by_category: { name: string; count: number }[];
}

export interface ServiceDashboardResponse {
  id: number;
  shop_id: string;
  shop_name: string;
  is_service_provider: boolean;
  active_shop_services: number;
  total_service_providers: number;
  active_service_providers: number;
  total_service_bookings: number;
  scheduled_service_bookings: number;
  completed_service_bookings: number;
  /** null for team members: the wallet is the owner's. */
  wallet_balance: Decimal | null;
  is_verified: boolean;
}

// ─── Orders ──────────────────────────────────────────────────────────────────

export type VendorOrderStatus =
  | 'created'
  | 'accepted'
  | 'rejected'
  | 'preparing'
  | 'processing'
  | 'ready-for-pickup'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled';

/** Shop setting: TheNearByShop riders, the shop's own delivery, or ask on each order. */
export type DeliveryMode = 'thenearbyshop' | 'self' | 'ask';
/** Who delivers one order (api-services VendorOrder.delivery_by). */
export type DeliveryBy = 'thenearbyshop' | 'shop';

/** `delivery_choice` on vendor orders (api-services orders/services/delivery_choice.summary); null for dine-in/POS. */
export interface DeliveryChoice {
  delivery_by: DeliveryBy | null;
  shop_mode: DeliveryMode;
  /** The Accept button must ask who delivers. */
  ask_on_accept: boolean;
  /** Suggested choice when accepting; null in "ask" mode. */
  default: DeliveryBy | null;
  can_switch_to_shop: boolean;
  can_switch_to_thenearbyshop: boolean;
  delivery_charge: Decimal;
  /** The delivery charge is the shop's when it delivers. */
  delivery_charge_to: 'shop' | 'thenearbyshop';
  /** The customer is in the shop's own building (in-building rate; the shop delivers by default). */
  in_building?: boolean;
}

/** Rider-search state from api-services delivery_platform/vendor_delivery.py. */
export type DeliveryState =
  | 'not_requested'
  | 'shop'
  | 'starting'
  | 'searching'
  | 'not_found'
  | 'rider_found'
  | 'assigned'
  | 'picked_up'
  | 'delivered'
  | 'stopped'
  | 'cancelled'
  | 'failed'
  | 'error';

export interface DeliverySummary {
  state: DeliveryState;
  platform_status: string | null;
  rider: { name: string; phone: string; vehicle_type: string } | null;
  can_retry: boolean;
  can_stop: boolean;
  updated_at?: ISODateTime;
  /** Rider's last position while heading to the shop or the customer (null otherwise). Missing on older servers. */
  location?: RiderLocation | null;
  /** Road ETA to where the rider is heading; order detail only, null when unknown. */
  eta?: { minutes: number; distance_km: Decimal; arrives_at: ISODateTime; heading_to: 'shop' | 'customer' } | null;
}

export interface RiderLocation {
  heading_to: 'shop' | 'customer';
  destination: { lat: number; lng: number } | null;
  available: boolean;
  /** live ≤ ~30 s, recent ≤ ~2 min, stale older; expired: too old, coordinates withheld. */
  freshness: 'live' | 'recent' | 'stale' | 'expired' | 'unavailable';
  updated_at: ISODateTime | null;
  age_seconds: number | null;
  lat?: number;
  lng?: number;
}

/** Set on orders made from a customer's product subscription (made at 10 PM, paid from the wallet). */
export interface OrderSubscriptionInfo {
  subscription_id: number;
  /** Date (YYYY-MM-DD) the customer gets this delivery. */
  delivery_date: string;
  /** The shop can accept / prepare it from this time (its opening time on the delivery date). */
  actionable_from: ISODateTime;
  actionable: boolean;
  product_name: string;
  pack_label: string;
  sku: string;
  quantity: number;
  unit_price: Decimal;
  amount: Decimal;
  payment_status: 'paid' | 'refunded';
  payment_method: 'wallet';
}

export interface OrderListItem {
  id: number;
  customer_name: string;
  customer_phone: string;
  items_count: number;
  total_amount: Decimal;
  status: VendorOrderStatus;
  status_display: string;
  is_paid: boolean;
  /** Present once the api-services vendor-portal update is deployed. */
  source?: 'online' | 'pos';
  delivery?: DeliverySummary;
  delivery_by?: DeliveryBy | '';
  delivery_choice?: DeliveryChoice | null;
  /** Dine-in / takeaway / pickup / home delivery; null for POS sales, absent on servers without order types. */
  fulfilment?: OrderFulfilment | null;
  subscription?: OrderSubscriptionInfo | null;
  created_at: ISODateTime;
}

export interface OrderHistoryEntry {
  id: number;
  from_status: string | null;
  to_status: string;
  note: string | null;
  changed_by: number | null;
  created_at: ISODateTime;
}

/** Present on vendor order/booking/print responses: the customer's contact is hidden some time after closing. */
export interface ContactPrivacy {
  contact_masked?: boolean;
  contact_visible_until?: ISODateTime | null;
}

export interface OrderDetail extends ContactPrivacy {
  id: number;
  external_id: string | null;
  customer_name: string;
  customer_phone: string;
  total_amount: Decimal;
  status: VendorOrderStatus;
  status_display: string;
  is_paid: boolean;
  rejection_reason: string;
  created_at: ISODateTime;
  delivered_at: ISODateTime | null;
  history: OrderHistoryEntry[];
  /** POS tab (table/customer bill) this sale was added to. */
  pos_tab?: number | null;
  pos_tab_name?: string | null;
  // Added by the api-services vendor-portal update (shop-scoped). Optional so older servers still work.
  customer_address?: Record<string, unknown> | null;
  item_total?: Decimal;
  discount_amount?: Decimal;
  tax_amount?: Decimal;
  /** Delivery charge for this shop's part of the order; already included in total_amount. */
  shipping_amount?: Decimal;
  source?: 'online' | 'pos';
  items?: VendorOrderItem[];
  payments?: { provider: string; amount: Decimal; status: string; created_at: ISODateTime }[];
  invoice_url?: string | null;
  platform_order_id?: number | null;
  delivery?: DeliverySummary;
  delivery_by?: DeliveryBy | '';
  delivery_choice?: DeliveryChoice | null;
  /** Dine-in / takeaway / pickup / home delivery; null for POS sales, absent on servers without order types. */
  fulfilment?: OrderFulfilment | null;
  subscription?: OrderSubscriptionInfo | null;
  accepted_at?: ISODateTime | null;
  ready_at?: ISODateTime | null;
  out_for_delivery_at?: ISODateTime | null;
  cancelled_at?: ISODateTime | null;
  /** POS refunds (api-services api/v2/pos_refunds.py). Missing on older servers. */
  refunded_amount?: Decimal;
  refunds?: PosRefund[];
  /** This user may cancel or refund this POS sale now. */
  can_refund?: boolean;
  /** POS: the receipt link can be sent on WhatsApp on this server (null for online orders, missing on older servers). */
  receipt_whatsapp_available?: boolean | null;
}

/** What happened to the WhatsApp receipt at checkout (null: not asked for, e.g. switched off or a tab round). */
export type ReceiptWhatsAppStatus = 'queued' | 'no_contact' | 'invalid_phone' | 'unavailable';

export interface PosReceiptWhatsAppRequest {
  customer_name?: string;
  customer_phone?: string;
}

export interface PosReceiptWhatsAppResponse {
  receipt_whatsapp: 'queued';
  receipt_url: string;
  customer_name: string;
  customer_phone: string;
}

export interface PosRefund {
  id: number;
  amount: Decimal;
  items: { item_id: number; name: string; quantity: number; amount: Decimal }[];
  reason: string;
  method: string;
  restocked: boolean;
  cancelled_sale: boolean;
  created_at: ISODateTime;
}

export interface PosRefundRequest {
  reason: string;
  /** Omit to refund everything left (cancels the sale). */
  items?: { item_id: number; quantity: number }[];
  restock: boolean;
  refund_method?: PosPaymentMethod;
}

export interface VendorOrderItem {
  id: number;
  order: number;
  product: number | null;
  /** `addons` (POS extras) are already included in `unit_price`; `base_price` is the product price without them. */
  product_snapshot: { id?: number; name?: string; sku?: string; base_price?: string; addons?: PosAddon[]; [k: string]: unknown };
  quantity: number;
  unit_price: Decimal;
  line_total: Decimal | null;
  /** POS units refunded so far. */
  refunded_quantity?: number;
}

/** Full VendorOrder from /api/v2/vendors/orders/<id>/ (vendor service / v2). */
export interface VendorOrderFull {
  id: number;
  /** POS checkout response only: what happened to the WhatsApp receipt. */
  receipt_whatsapp?: ReceiptWhatsAppStatus | null;
  order: number | null;
  vendor: number;
  shop: number | null;
  external_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_address: Record<string, unknown> | null;
  item_total: Decimal;
  discount_amount: Decimal;
  tax_amount: Decimal;
  shipping_amount?: Decimal;
  total_amount: Decimal;
  status: VendorOrderStatus;
  status_display: string;
  source: 'online' | 'pos';
  /** POS tab (table/customer bill) this sale was added to. */
  pos_tab?: number | null;
  pos_tab_name?: string | null;
  invoice_token: string;
  invoice_url?: string;
  is_paid: boolean;
  accepted_at: ISODateTime | null;
  rejected_at: ISODateTime | null;
  ready_at: ISODateTime | null;
  out_for_delivery_at: ISODateTime | null;
  delivered_at: ISODateTime | null;
  cancelled_at: ISODateTime | null;
  refunded_amount?: Decimal;
  rejection_reason: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  items?: VendorOrderItem[];
  /** Units sold / distinct lines; on list rows from an API that annotates them (absent or null otherwise). */
  item_count?: number | null;
  product_count?: number | null;
  /** Mock data only: the subscription info the vendor-dashboard endpoints return. */
  subscription?: OrderSubscriptionInfo | null;
  /** Mock data only: the order type the vendor-dashboard endpoints return. */
  fulfilment?: OrderFulfilment | null;
}

/** How an online order reaches the customer (api-services orders/services/fulfilment.py). */
export type FulfilmentType = 'delivery' | 'dine_in' | 'takeaway' | 'pickup';

export interface OrderFulfilment {
  type: FulfilmentType;
  label: string;
  /** From a table's QR code (dine-in). */
  table_number: string;
  /** Dine-in, takeaway or pickup: handed over at the counter, no rider. */
  at_shop: boolean;
}

export type OrderAction =
  | 'accept'
  | 'reject'
  | 'mark_preparing'
  | 'mark_processing'
  | 'mark_ready'
  /** Only for orders the shop delivers itself. */
  | 'mark_out_for_delivery'
  | 'mark_delivered'
  | 'cancel'
  /** Switch who delivers an accepted order (with delivery_by). */
  | 'set_delivery';

// ─── Delivery ────────────────────────────────────────────────────────────────

export interface DeliveryPartner {
  id: string;
  name?: string;
  user_name?: string;
  phone?: string;
  vehicle_type?: string;
  is_online?: boolean;
  is_available?: boolean;
  average_rating?: Decimal;
}

// ─── Catalogue ───────────────────────────────────────────────────────────────

export interface Category {
  id: number;
  name: string;
  parent_category: number | null;
  parent_category_name?: string | null;
  category_type?: 'product' | 'service';
  units?: Unit[];
  is_active?: boolean;
}

export interface Unit {
  id: number;
  name: string;
  code: string;
}

export interface ProductListItem {
  id: number;
  name: string;
  sku: string;
  category_name: string | null;
  price: Decimal;
  mrp: Decimal;
  stock: number;
  low_stock_threshold: number;
  is_active: boolean;
  image: string | null;
  created_at: ISODateTime;
}

export type DiscountType = 'percentage' | 'fixed';
export type ProductType = 'PRODUCT' | 'SERVICE' | 'DIGITAL';

export interface ProductDetail {
  id: number;
  name: string;
  category: number | null;
  description: string;
  price: Decimal;
  mrp: Decimal;
  unit: number | null;
  stock: number;
  low_stock_threshold: number;
  image: string | null;
  product_type: ProductType;
  discount_type: DiscountType | null;
  discount_value: Decimal | null;
  discount_start: string | null;
  discount_end: string | null;
  is_active: boolean;
  sku: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  // Same details as the admin's master-catalogue product (copied when added from the master catalogue).
  short_description?: string | null;
  tax_percentage?: Decimal | null;
  /** False: tax_percentage is added on top of the price at checkout. */
  price_includes_gst?: boolean;
  /** "Inclusive of GST" or "+ 5% GST" (read only). */
  gst_label?: string;
  brand?: number | null;
  brand_name?: string | null;
  manufacturer_name?: string | null;
  marketed_by?: string | null;
  country_of_origin?: string | null;
  fssai_license_no?: string | null;
  expiry_date?: string | null;
  pack_count?: number;
  net_quantity?: Decimal | null;
  net_unit?: number | null;
  weight?: Decimal | null;
  length?: Decimal | null;
  width?: Decimal | null;
  height?: Decimal | null;
  service_duration_minutes?: number | null;
  service_location_required?: boolean;
  is_returnable?: boolean;
  is_refundable?: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  seo_image?: string | null;
  master_product?: number | null;
}

/** v2 ProductSerializer (barcode scan endpoint). */
export interface ScannedProduct {
  id: number;
  name: string;
  sku: string;
  barcode: string | null;
  barcode_type: string | null;
  category: number | null;
  category_name: string | null;
  unit_name?: string | null;
  price: Decimal;
  mrp: Decimal;
  final_price: Decimal;
  stock: number;
  image: string | null;
  tax_percentage?: Decimal | null;
  price_includes_gst?: boolean;
}

export type BarcodeType = 'EAN13' | 'EAN8' | 'UPC' | 'UPCE' | 'CODE128' | 'CODE39' | 'QR' | 'OTHER';

export interface MasterCatalogItem {
  id: number;
  name: string;
  sku: string;
  barcode?: string | null;
  image: string | null;
  category_name: string | null;
  unit_name: string | null;
  brand_name: string | null;
  selling_price: Decimal | null;
  max_retail_price: Decimal | null;
  is_active: boolean;
  already_added: boolean;
}

// ─── Stock ───────────────────────────────────────────────────────────────────

export interface StockSummary {
  summary: {
    total_products: number;
    total_stock_value: number;
    out_of_stock_count: number;
    low_stock_count: number;
    in_stock_count: number;
  };
  low_stock_products: { id: number; name: string; stock: number; barcode: string | null }[];
}

export interface StockListItem {
  id: number;
  name: string;
  sku: string;
  barcode: string | null;
  stock: number;
  price: string;
  mrp: string;
  image: string | null;
  category: string | null;
  is_low_stock: boolean;
  is_out_of_stock: boolean;
}

export type StockOperation = 'add' | 'subtract' | 'set';

export interface StockUpdateResponse {
  message: string;
  product_id: number;
  product_name: string;
  previous_stock: number;
  new_stock: number;
  change: number;
  /** The stock-history row the server recorded for this change. */
  movement_id?: number;
}

/** Server-side stock movement types (products.StockMovement). */
export type StockMovementType = 'restock' | 'sale' | 'damaged' | 'expired' | 'returned' | 'correction' | 'other';

/** One row of the server's stock history: GET /api/v2/vendors/stock/movements/ */
export interface StockMovement {
  id: number;
  product_id: number;
  product_name: string;
  movement_type: StockMovementType;
  operation: StockOperation;
  quantity: number;
  delta: number;
  quantity_before: number;
  quantity_after: number;
  reason: string;
  reference: string;
  actor_name: string;
  vendor_order_id: number | null;
  created_at: ISODateTime;
}

// ─── POS ─────────────────────────────────────────────────────────────────────

export interface PosProduct {
  id: number;
  name: string;
  sku: string;
  barcode: string | null;
  category_name: string | null;
  price: Decimal;
  mrp: Decimal;
  final_price: Decimal;
  stock: number;
  image: string | null;
  /** GST %; when price_includes_gst is false it is added on top at checkout. Missing on older servers. */
  tax_percentage?: Decimal | null;
  price_includes_gst?: boolean;
}

export type PosPaymentMethod = 'cash' | 'card' | 'upi';

/** An extra on a POS line, priced by the cashier (e.g. "Special masala", "20.00" per unit). */
export interface PosAddon {
  name: string;
  amount: string;
}

export interface PosCheckoutRequest {
  items: { product_id: number; quantity: number; addons?: PosAddon[] }[];
  payment_method: PosPaymentMethod;
  customer_name: string;
  customer_phone: string;
  /** Idempotency key (also sent as the Idempotency-Key header): a retry returns the original sale. */
  client_reference?: string;
  /** When the sale happened -- set for sales recorded offline and uploaded later. */
  sold_at?: ISODateTime;
  /** Flat discount on the bill; checked by the server against the item total. */
  discount_amount?: string;
  /** `pending` = money not collected yet; confirm later with POST /api/v2/vendors/pos/orders/<id>/payment/. */
  payment_status?: 'paid' | 'pending';
  /** UPI transaction id / card slip number. */
  payment_reference?: string;
  /** Add this sale to an open tab (table or customer). The server records it unpaid; the tab is paid when settled. */
  tab_id?: number;
  /** WhatsApp the customer a link to their receipt (the server only sends it when both name and phone are given). */
  send_receipt?: boolean;
}

export type PosTabKind = 'table' | 'customer';
export type PosTabStatus = 'open' | 'settled' | 'cancelled';

/** A running bill for a table or a customer, paid once at the end (/api/v2/vendors/pos/tabs/). */
export interface PosTab {
  id: number;
  kind: PosTabKind;
  label: string;
  /** "Table 4" for a table tab, the label for a customer tab. */
  display_name: string;
  customer_name: string;
  customer_phone: string;
  note: string;
  status: PosTabStatus;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  last_activity: ISODateTime | null;
  /** Rounds added to the tab (one POS sale each). */
  order_count: number;
  item_count: number;
  total: Decimal;
  amount_due: Decimal;
  amount_paid: Decimal;
  settled_at: ISODateTime | null;
  payment_method: PosPaymentMethod | '';
  payment_reference: string;
  discount_amount: Decimal;
}

export interface PosTabLine {
  product_id: number;
  name: string;
  quantity: number;
  unit_price: Decimal;
  line_total: Decimal;
}

export interface PosTabDetail extends PosTab {
  orders: VendorOrderFull[];
  /** The combined bill: the same product at the same price across rounds is one line. */
  items: PosTabLine[];
  item_total: Decimal;
  round_discounts: Decimal;
}

export interface PosTabCreateRequest {
  kind: PosTabKind;
  label: string;
  customer_name?: string;
  customer_phone?: string;
  note?: string;
}

export interface PosTabSettleRequest {
  payment_method: PosPaymentMethod;
  payment_reference?: string;
  discount_amount?: string;
}

// ─── Services / bookings / employees ────────────────────────────────────────

export interface CatalogService {
  id: string;
  name: string;
  slug?: string | null;
  short_description?: string | null;
  description?: string | null;
  category?: unknown;
  category_name?: string | null;
  image?: string | null;
  service_type?: string;
  pricing_type?: 'FIXED' | 'HOURLY' | 'CUSTOM' | string;
}

export interface ShopServiceListItem {
  id: number;
  service: string;
  /** The shop's own name when it set one. */
  service_name: string;
  catalogue_name?: string;
  base_price: Decimal;
  is_available: boolean;
  cover_image: string | null;
}

export interface ShopServiceDetail {
  id: number;
  service: string;
  base_price: Decimal;
  minimum_price: Decimal | null;
  estimated_duration_minutes: number | null;
  service_radius_km: Decimal | null;
  is_available: boolean;
  cover_image: string | null;
  created_at: ISODateTime;
  /** The shop's own name and description; blank shows the catalogue's. Missing on older servers. */
  custom_name?: string;
  custom_description?: string;
  catalogue_name?: string;
  catalogue_description?: string;
  /** Gallery photos besides the cover (at most 8). */
  images?: { id: number; url: string }[];
}

export type BookingStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED' | 'FAILED';

export interface BookingListItem {
  id: number;
  customer_name: string;
  customer_phone: string;
  service_name: string;
  staff: string | null;
  start_time: ISODateTime;
  status: BookingStatus;
  status_display: string;
  booking_amount: Decimal;
  total_amount: Decimal;
  payment_status: PaymentStatus;
  payment_status_display: string;
  balance_due: Decimal;
  /** Set once the shop accepts the booking (status stays SCHEDULED). */
  vendor_confirmed_at?: ISODateTime | null;
}

export interface BookingDetail extends Omit<BookingListItem, 'balance_due'>, ContactPrivacy {
  end_time: ISODateTime;
  provider_id?: number | null;
  cancellation_reason?: string;
  /** What the shop can do next, decided by the server's status rules. */
  allowed_actions?: BookingAction[];
  amount_paid: Decimal;
  amount_due: Decimal;
  created_at: ISODateTime;
  payment_detail: {
    payment_id: string;
    payment_gateway: string;
    razorpay_order_id: string | null;
    currency: string;
    amount: Decimal;
    status: string;
    transaction_time: ISODateTime | null;
  } | null;
  service_detail: {
    id: number;
    service_id: string;
    name: string;
    category_name: string | null;
    service_type: string;
    pricing_type: string;
    base_price: Decimal;
    estimated_duration_minutes: number | null;
  } | null;
}

export type BookingAction = 'accept' | 'reject' | 'start' | 'complete' | 'cancel' | 'assign' | 'reschedule' | 'collect_balance';

export interface Provider {
  id: number;
  name: string;
  full_name?: string;
  email?: string;
  profile_image: string | null;
  role: string;
  shop: number;
  phone: string;
  specialties: string;
  specializations: string[];
  rating: Decimal;
  review_count: number;
  experience_years: number;
  is_available: boolean;
}

export interface ProviderAvailability {
  id: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_available: boolean;
}

export interface ProviderAvailabilityResponse {
  availability: ProviderAvailability[];
  breaks: { id: number; date: string; start_time: string; end_time: string }[];
  slots: unknown;
}

// ─── Wallet ──────────────────────────────────────────────────────────────────

export interface WalletTransaction {
  id: number;
  transaction_type: string;
  amount: Decimal;
  description: string;
  timestamp: ISODateTime;
  reference_id?: string;
  balance_after?: Decimal | null;
}

export interface WalletResponse {
  wallet: { id: number; balance: Decimal };
  pending_payout: Decimal;
  transactions: WalletTransaction[];
}

export interface WalletBalanceBreakdown {
  balance: string;
  /** What can be withdrawn: balance - withdrawals in progress - the minimum balance. */
  available_balance: string;
  pending_withdrawals: string;
  /** Always kept in the wallet (₹350): pays subscription charges, can't be withdrawn. Older servers omit it. */
  minimum_balance?: string;
  /** Lifetime totals (server-computed; absent on older servers). */
  total_added?: string;
  total_earnings?: string;
  total_withdrawn?: string;
  total_subscription_charges?: string;
  total_refunds?: string;
  total_adjustments?: string;
}

export interface BankAccount {
  id: number;
  account_holder_name: string;
  bank_name: string;
  /** Write-only on the v2 list endpoint; never rendered. */
  account_number?: string;
  /** Server-masked number (v2 list). */
  account_masked?: string;
  ifsc_code: string;
  account_type: 'savings' | 'current';
  upi_id: string | null;
  is_primary: boolean;
  is_verified?: boolean;
  created_at?: ISODateTime;
}

export type WithdrawalStatus = 'pending' | 'processing' | 'completed' | 'rejected';

export interface Withdrawal {
  id: number;
  amount: Decimal;
  status: WithdrawalStatus;
  status_display: string;
  notes: string;
  bank_account: number | null;
  bank_name: string | null;
  account_masked: string;
  transaction_id: string;
  created_at: ISODateTime;
  processed_at: ISODateTime | null;
  /** 'auto' = paid automatically from your order earnings (daily). */
  source?: 'vendor' | 'auto';
  /** Why the bank transfer failed (the money is back in the wallet). */
  payout_failure_reason?: string;
}

// ─── Chat ────────────────────────────────────────────────────────────────────

/** apps.chat ChatThreadSerializer (/api/v2/chat/conversations/). */
export interface ChatThread {
  id: string;
  customer: { id: number; name: string; phone_number: string };
  vendor: { id: number; business_name: string; slug: string | null };
  shop: { id: number; name: string } | null;
  /** Platform (customer) order id, not the vendor order id. */
  order_id: number | null;
  service_booking_id: number | null;
  status: 'ACTIVE' | 'CLOSED' | 'BLOCKED';
  last_message: ChatMessage | null;
  unread_count: number;
  last_message_at: ISODateTime | null;
  created_at: ISODateTime;
}

export type ChatMessageType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'AUDIO' | 'SYSTEM';

/** apps.chat ChatMessageSerializer. */
export interface ChatMessage {
  id: string;
  thread: string;
  sender: { id: number; name: string };
  sender_type: 'USER' | 'VENDOR' | 'SYSTEM';
  message_type: ChatMessageType;
  message: string;
  attachment: { url: string | null; file_type: string; file_size: number; original_filename: string } | null;
  reply_to: { id: string; message: string; message_type: ChatMessageType; sender_id: number; created_at: ISODateTime } | null;
  is_read: boolean;
  read_at: ISODateTime | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

// ─── Onboarding ──────────────────────────────────────────────────────────────

export interface OnboardingCategory {
  id: number;
  name: string;
  parent_category: number | null;
  category_type: 'product' | 'service';
  children: OnboardingCategory[];
}

/** A product an applicant can pick as a starter product (public catalogue endpoint). */
export interface StarterCatalogItem {
  id: number;
  name: string;
  image: string | null;
  brand_name: string | null;
  category?: number | null;
  category_name: string | null;
  unit_name: string | null;
  selling_price: Decimal | null;
  max_retail_price: Decimal | null;
}

/** A starter product saved on an application. Listed on the shop when the application is activated. */
export interface StarterProductSelection {
  master_product_id: number;
  name: string;
  image: string | null;
  brand_name: string | null;
  unit_name: string | null;
  max_retail_price: Decimal | null;
  catalogue_price: Decimal | null;
  price: Decimal | null;
  opening_stock: number;
}

export interface VendorApplication {
  id: number;
  vendor_name: string;
  business_name: string;
  phone: string;
  status: string;
  admin_review_note?: string;
  requested_documents_note?: string;
  created_at: ISODateTime;
  // Present on servers with the self-registration update (API_MAPPING → Required api-services version).
  application_number?: string;
  vendor_type?: 'product' | 'service' | 'hybrid' | '';
  product_selections?: StarterProductSelection[];
  min_starter_products?: number;
  requires_starter_products?: boolean;
  /** Short-lived token that authorises replacing the starter products. Only for product sellers before review. */
  selection_token?: string | null;
}

/** An applicant's own application, returned by the OTP-protected status lookup. */
export interface ApplicantApplication extends VendorApplication {
  status_display: string;
  can_edit_products: boolean;
  can_sign_in: boolean;
  approved_at: ISODateTime | null;
  activated_at: ISODateTime | null;
  rejected_at: ISODateTime | null;
}

export interface StarterProductInput {
  master_product_id: number;
  price: string;
  stock: number;
}

// ─── Shop QR ─────────────────────────────────────────────────────────────────

export interface ShopQrCode {
  code: string;
  scan_url: string;
  /** SVG data URI rendered by the server. */
  qr_svg: string;
  table_number: string | null;
  scan_count: number;
  last_scanned_at: ISODateTime | null;
  assigned_at: ISODateTime | null;
}

export interface ShopQrResponse {
  shop: { id: number; name: string; slug: string | null };
  shop_url: string | null;
  max_codes: number;
  codes: ShopQrCode[];
}

// ─── Printing & photocopy orders (/api/v1/print-shop/) ──────────────────────

export type PrintFulfilmentType = 'DELIVERY' | 'PICKUP';
export type PrintPaymentMethod = 'ONLINE' | 'COD';
export type PrintOrderStatus =
  | 'CREATED'
  | 'QUOTATION_PENDING'
  | 'AWAITING_APPROVAL'
  | 'PAYMENT_PENDING'
  | 'NEW_REQUEST'
  | 'RECEIVED'
  | 'PRINTING'
  | 'QUALITY_CHECK'
  | 'READY_FOR_PICKUP'
  | 'PICKUP_VERIFIED'
  | 'READY_FOR_DELIVERY'
  | 'PARTNER_ASSIGNED'
  | 'PICKED_UP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type PrintVendorAction =
  | 'accept'
  | 'reject'
  | 'quote'
  | 'revise_quote'
  | 'start_printing'
  | 'quality_check'
  | 'mark_ready'
  | 'back_to_printing'
  | 'request_delivery'
  | 'verify_pickup'
  | 'hand_over'
  | 'cancel'
  | 'request_clarification';

export type PrintDeliveryState = 'not_requested' | 'searching' | 'not_found' | 'assigned' | 'picked_up' | 'delivered' | 'cancelled' | 'error';

export interface PrintOrderListItem {
  id: string;
  order_number: string;
  status: PrintOrderStatus;
  status_display: string;
  fulfilment_type: PrintFulfilmentType;
  fulfilment_type_display: string;
  payment_method: PrintPaymentMethod;
  payment_status: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  total_pages: number;
  total_amount: Decimal;
  quotation_required: boolean;
  customer_name: string;
  file_count: number;
  delivery_state: PrintDeliveryState | null;
  created_at: ISODateTime;
  ready_at: ISODateTime | null;
}

export interface PrintOrderFile {
  id: number;
  original_filename: string;
  file_type: string;
  mime_type: string;
  file_size: number;
  copies: number;
  color_mode: 'BW' | 'COLOR';
  paper_size: string;
  sided: 'SINGLE' | 'DOUBLE';
  binding: string;
  page_range: string;
  special_instructions: string;
  total_pages: number | null;
  page_count_status: string;
  computed_price: Decimal;
  previewable: boolean;
  is_deleted: boolean;
  /** The customer marked it sensitive: priced with the shop's sensitive fees, deleted when the order closes. */
  is_sensitive?: boolean;
  /** False once a sensitive file was sent to a print station: only the print agent gets it. */
  hand_access?: boolean;
  /** Printed pages at or above the shop's ink threshold (photos, figures): charged the rate card's heavy_page_fee. */
  ink_heavy_pages?: number[];
  /** False when the ink check couldn't cover every page (Word/PowerPoint/Excel, unreadable or very long files). */
  ink_checked?: boolean;
}

export interface PrintOrderHistoryEntry {
  from_status: string | null;
  to_status: string;
  to_status_display: string;
  note: string;
  is_override: boolean;
  created_at: ISODateTime;
}

export interface PrintQuotation {
  id: number;
  quoted_amount: Decimal;
  details: string;
  estimated_completion_minutes: number | null;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'SUPERSEDED';
  created_at: ISODateTime;
  responded_at: ISODateTime | null;
}

export interface PrintJob {
  id: number;
  /** DOCUMENT prints a customer's file; COVER/BACK are the TheNearByShop order sheets around the bundle. */
  kind?: 'DOCUMENT' | 'COVER' | 'BACK';
  file_id: number | null;
  file_name: string;
  status: 'QUEUED' | 'PRINTING' | 'PRINTED' | 'FAILED';
  printer_name: string;
  retry_count: number;
  last_error: string;
  printed_at: ISODateTime | null;
  /** The print station it was sent to (self-service or auto-print), if any. */
  station_name?: string | null;
  released_at?: ISODateTime | null;
  claimed_at?: ISODateTime | null;
}

/** A shop printer driven by the TNBS Print Agent on a Windows PC beside it. */
export interface PrintStation {
  id: number;
  name: string;
  code: string;
  qr_url: string;
  supports_color: boolean;
  supports_duplex: boolean;
  paper_sizes: string[];
  is_active: boolean;
  /** Print delivery and pickup orders here as soon as they're accepted. */
  auto_print_orders: boolean;
  is_paired: boolean;
  online: boolean;
  paired_at: ISODateTime | null;
  last_seen_at: ISODateTime | null;
  printer_name: string;
  agent_version: string;
  agent_status: string;
  created_at: ISODateTime;
}

export type PrintStationInput = Pick<PrintStation, 'name' | 'supports_color' | 'supports_duplex' | 'paper_sizes' | 'is_active' | 'auto_print_orders'>;

export interface PrintDeliveryBlock {
  state: PrintDeliveryState;
  platform_status: string | null;
  delivery_order_id: string | null;
  rider: { name: string; phone: string; vehicle_type: string } | null;
  can_request: boolean;
  attempts: number;
  fee: Decimal;
  distance_km: Decimal | null;
  eta_minutes: number | null;
}

export interface PrintPickupBlock {
  waiting: boolean;
  code_expires_at: ISODateTime | null;
  failed_attempts: number;
  locked: boolean;
  verified_at: ISODateTime | null;
  picked_up_at: ISODateTime | null;
}

export interface PrintOrderDetail extends Omit<PrintOrderListItem, 'customer_name' | 'file_count' | 'delivery_state'>, ContactPrivacy {
  print_shop_name: string;
  payment_method_display: string;
  is_delivery: boolean;
  delivery_address_detail: {
    id: number;
    name: string | null;
    address_line: string;
    city: string;
    state: string | null;
    zip_code: string;
    phone_number: string;
    latitude: Decimal | null;
    longitude: Decimal | null;
  } | null;
  subtotal_amount: Decimal;
  delivery_fee: Decimal;
  quoted_amount: Decimal | null;
  quotation: PrintQuotation | null;
  quotations: PrintQuotation[];
  clarification_request: string;
  clarification_requested_at: ISODateTime | null;
  special_instructions: string;
  accepted_at: ISODateTime | null;
  pickup_verified_at: ISODateTime | null;
  picked_up_at: ISODateTime | null;
  delivered_at: ISODateTime | null;
  completed_at: ISODateTime | null;
  cancelled_at: ISODateTime | null;
  cancellation_reason: string;
  rejected_at: ISODateTime | null;
  rejection_reason: string;
  refund_status: 'NONE' | 'PENDING' | 'PROCESSED' | 'FAILED';
  refund_amount: Decimal;
  delivery: PrintDeliveryBlock | null;
  pickup: PrintPickupBlock | null;
  customer: { name: string; phone: string };
  files: PrintOrderFile[];
  print_jobs: PrintJob[];
  history: PrintOrderHistoryEntry[];
  allowed_actions: PrintVendorAction[];
  /** What the shop's minimum order amount added to the prints' price ("0.00" when it didn't apply). */
  minimum_charge?: Decimal;
  /** TheNearByShop cover (order details) and back sheets for delivery and pickup orders; null when they don't apply. */
  order_sheets?: PrintOrderSheets | null;
}

export interface PrintOrderSheets {
  available: boolean;
  reason: string;
  cover_url: string;
  back_url: string;
  both_url: string;
  instructions: string;
}

export interface PrintOrderSummary {
  new: number;
  quotes: number;
  in_progress: number;
  ready: number;
  out: number;
  done: number;
  closed: number;
  awaiting_pickup: number;
  delivery_attention: number;
}

export interface PrintShopSettings {
  id: number;
  shop_name: string;
  is_accepting_orders: boolean;
  auto_accept_orders: boolean;
  supports_pickup: boolean;
  supports_delivery: boolean;
  accepts_cash: boolean;
  pickup_instructions: string;
  service_radius_km: number;
  turnaround_minutes_min: number;
  turnaround_minutes_max: number;
  max_files_per_order: number;
  max_file_size_mb: number;
  /** Orders priced below this are charged this much. */
  minimum_order_amount?: Decimal;
  sensitive_fee_per_file?: Decimal;
  sensitive_fee_per_page?: Decimal;
  /** Print the TheNearByShop cover and back sheets with delivery and pickup orders. */
  print_order_sheets?: boolean;
  /** Measure each uploaded page's ink so ink-heavy pages can cost extra (off by default). */
  check_ink_coverage?: boolean;
  /** Ink coverage (%) from which a page counts as ink-heavy. A page of text is about 5-10%. */
  heavy_ink_threshold?: number;
}

/** From `min_pages` printed pages (on this card, across the order) every page costs `price_per_page`. */
export interface PrintVolumeTier {
  min_pages: number;
  price_per_page: Decimal;
}

export interface PrintRateCard {
  id: number;
  color_mode: 'BW' | 'COLOR';
  paper_size: 'A4' | 'A3' | 'A5' | 'LEGAL' | 'LETTER';
  sided: 'SINGLE' | 'DOUBLE';
  binding: 'NONE' | 'STAPLED' | 'SPIRAL' | 'HARDBOUND';
  price_per_page: Decimal;
  binding_fee: Decimal;
  volume_tiers?: PrintVolumeTier[];
  /** Extra per printed ink-heavy page (images, figures, dark backgrounds). */
  heavy_page_fee?: Decimal;
  is_active: boolean;
  created_at?: ISODateTime;
}

export interface PrintDocumentLink {
  url: string;
  disposition: 'inline' | 'attachment';
  expires_at: ISODateTime;
  previewable: boolean;
}

// ─── Customers (GET /vendor/dashboard/api/customers/) ───────────────────────

export interface CustomerRow {
  /** `u<user id>` for account holders, `p<last 10 digits>` for POS customers without an account. */
  key: string;
  name: string;
  /** Masked (e.g. +91•••••••678) when contact_masked. */
  phone: string;
  contact_masked: boolean;
  orders_count: number;
  bookings_count: number;
  /** Delivered orders + completed bookings. */
  total_spend: Decimal;
  last_activity_at: ISODateTime | null;
  last_order_id: number | null;
  last_booking_id: number | null;
}

/** GET /vendor/dashboard/api/subscriptions/ (vendor_dashboard/api/subscriptions.py). */
export type ProductSubscriptionStatus = 'active' | 'paused' | 'cancelled' | 'expired';
export interface ProductSubscriptionRow {
  id: number;
  customer_key: string;
  customer_name: string;
  /** Always masked. */
  customer_phone: string;
  product: { id: number; name: string; image: string | null; unit: string | null; is_active: boolean };
  quantity: number;
  frequency: 'daily' | 'alternate_day' | 'every_3_days' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
  frequency_display: string;
  status: ProductSubscriptionStatus;
  status_display: string;
  start_date: string;
  end_date: string | null;
  next_delivery: string | null;
  amount_per_delivery: Decimal;
  remarks: string;
  created_at: ISODateTime;
}
export interface SubscriptionPacking {
  date: string;
  items: { product_id: number; name: string; quantity: number; customers: number }[];
}
export interface ProductSubscriptionList {
  summary: { active: number; paused: number; customers: number; today: SubscriptionPacking; tomorrow: SubscriptionPacking };
  count: number;
  next: string | null;
  previous: string | null;
  results: ProductSubscriptionRow[];
}

export interface CustomerList {
  count: number;
  next: string | null;
  previous: string | null;
  results: CustomerRow[];
  totals: { customers: number; repeat_customers: number; total_spend: Decimal };
}

export interface CustomerDetail extends CustomerRow {
  orders: { id: number; status: string; source: string; total_amount: Decimal; created_at: ISODateTime }[];
  bookings: { id: number; status: string; service_name: string; total_amount: Decimal; start_time: ISODateTime }[];
}

// ─── Notification centre (GET /vendor/dashboard/api/notifications/) ─────────

export type ServerNotificationType = 'new_order' | 'new_booking' | 'billing' | 'withdrawal' | 'stock' | 'account';

export interface ServerNotification {
  id: number;
  type: ServerNotificationType;
  title: string;
  body: string;
  /** A path inside the portal, or ''. */
  link: string;
  is_read: boolean;
  created_at: ISODateTime;
}

/** GET/PATCH /vendor/dashboard/api/notifications/settings/ (each person's own). */
export interface NotificationSettings {
  language: string;
  languages: { code: string; label: string }[];
  /** The types this person receives; `push` false keeps them in the notification centre only. */
  types: { type: ServerNotificationType; label: string; hint: string; push: boolean }[];
}

export interface NotificationSettingsUpdate {
  language?: string;
  push?: Partial<Record<ServerNotificationType, boolean>>;
}

export interface ServerNotificationList {
  count: number;
  next: string | null;
  previous: string | null;
  unread_count: number;
  unread_by_type: Partial<Record<ServerNotificationType, number>>;
  results: ServerNotification[];
}

// ─── Reports (GET /vendor/dashboard/api/reports/summary/?from=&to=) ─────────

export interface ReportHeadline {
  revenue: Decimal;
  orders: {
    count: number;
    delivered: number;
    cancelled: number;
    revenue: Decimal;
    average_order_value: Decimal;
    pos: { count: number; revenue: Decimal };
    online: { count: number; revenue: Decimal };
  };
  bookings: { count: number; completed: number; cancelled: number; revenue: Decimal };
}

export interface ReportSummary extends ReportHeadline {
  range: { from: string; to: string; days: number };
  previous: ReportHeadline & { from: string; to: string };
  payment_methods: { method: string; count: number; amount: Decimal }[];
  top_products: { product_id: number | null; name: string; quantity: number; revenue: Decimal }[];
  top_services: { name: string; bookings: number; revenue: Decimal }[];
  staff: { provider_id: number; name: string; bookings: number; completed: number; revenue: Decimal }[];
  daily: { date: string; orders: number; order_revenue: Decimal; bookings: number; booking_revenue: Decimal; revenue: Decimal }[];
}

// ─── Subscription & billing (GET /vendor/dashboard/api/billing/) ────────────

export interface BillingCharge {
  id: number;
  category: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  period_start: string;
  amount: Decimal;
  status: 'pending' | 'paid' | 'failed' | 'waived';
  status_display: string;
  attempts: number;
  last_error: string;
  paid_at: ISODateTime | null;
  note: string;
}

export interface BillingState {
  plans: { category_id: number; category: string; cost: Decimal; frequency: 'daily' | 'weekly' | 'monthly'; grace_days: number; description: string }[];
  monthly_estimate: Decimal;
  due: Decimal;
  unpaid_count: number;
  oldest_unpaid: string | null;
  /** The shop stopped accepting orders because dues are past their grace period. */
  paused: boolean;
  paused_at: ISODateTime | null;
  wallet_balance: Decimal;
  charges: BillingCharge[];
  paid_count?: number;
  paid_amount?: Decimal;
  shop_reopened?: boolean;
}

// ─── Document files (GET/POST /vendor/dashboard/api/store/document-files/) ──

export interface DocumentFile {
  id: number;
  document_type: string;
  document_type_display: string;
  is_verified: boolean;
  file_name: string;
  created_at: ISODateTime;
}

export interface DocumentFiles {
  has_application: boolean;
  document_types: { value: string; label: string }[];
  max_size_mb: number;
  allowed_extensions: string[];
  results: DocumentFile[];
}

// ─── Team (people besides the owner who log in to this shop) ─────────────────

export type TeamRole = 'owner' | 'manager' | 'staff';

/** What the portal may show this login: GET /vendor/dashboard/api/me/. The API enforces the same split. */
export type TeamArea =
  | 'dashboard'
  | 'orders'
  | 'pos'
  | 'bookings'
  | 'printing'
  | 'chat'
  | 'notifications'
  | 'catalogue'
  | 'inventory'
  | 'services'
  | 'customers'
  | 'reports'
  | 'coupons'
  | 'rewards'
  | 'store_settings'
  | 'billing'
  | 'wallet'
  | 'team'
  | 'documents';

export interface TeamMe {
  role: TeamRole;
  role_label: string;
  name: string;
  phone: string;
  vendor_id: number;
  shop_id: number;
  shop_name: string;
  areas: TeamArea[];
}

export interface TeamMember {
  id: number;
  name: string;
  phone: string;
  role: Exclude<TeamRole, 'owner'>;
  role_label: string;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
}

export interface TeamPayload {
  members: TeamMember[];
  /** Seats the shop's plan allows (besides the owner). */
  limit: number;
  used: number;
  can_add: boolean;
}

/** A day or run of days the shop is closed (api-services store/holidays/). */
export interface ShopHoliday {
  id: number;
  start_date: string;
  end_date: string;
  note: string;
}

export interface ShopHolidays {
  results: ShopHoliday[];
  max_days: number;
}

/** The shop's address and map pin (store/location/); only the owner may change it. */
export interface ShopAddress {
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  latitude?: string | null;
  longitude?: string | null;
  can_edit: boolean;
}

/** The logged-in user's own contact details (me/contact/). */
export interface MyContact {
  phone_number: string;
  email: string;
  is_email_verified: boolean;
}

// ─── Shop coupons (GET/POST /vendor/dashboard/api/coupons/, PATCH/DELETE …/coupons/<id>/) ───

/** active: on and in date; scheduled: starts later; expired: end date passed; off: switched off. */
export type ShopCouponStatus = 'active' | 'scheduled' | 'expired' | 'off';

/**
 * A shop's own coupon. It works only on this shop's items (the minimum order counts them alone) and only this shop
 * pays for the discount.
 */
export interface ShopCoupon {
  id: number;
  /** Upper-case; unique across the whole marketplace. */
  code: string;
  description: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: Decimal;
  min_order_amount: Decimal;
  /** Cap on a percentage discount; null = no cap. */
  max_discount: Decimal | null;
  /** Total uses; 0 = no limit. */
  usage_limit: number;
  /** Uses per customer; null = no limit. */
  per_customer_limit: number | null;
  new_customers_only: boolean;
  valid_from: ISODateTime;
  valid_to: ISODateTime;
  active: boolean;
  status: ShopCouponStatus;
  /** Orders at this shop that used it (cancelled and failed ones left out). */
  used_count: number;
  /** Discount it gave on those orders. */
  discount_given: Decimal;
}

export type ShopCouponInput = Omit<ShopCoupon, 'id' | 'status' | 'used_count' | 'discount_given'>;

export interface ShopCouponList {
  count: number;
  next: string | null;
  previous: string | null;
  results: ShopCoupon[];
}
