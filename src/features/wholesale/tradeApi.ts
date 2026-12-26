import { api } from '@/services/api';
import type { Paginated } from '@/services/api/pagination';
import type { OfferQuote, PriceTier, SellerKind, SellingUnit } from './api';

/** Wholesale phases 2-4 (api-services apps.wholesale, docs/wholesale/PLAN.md "Phases 2-4 API"). */
const BASE = '/vendor/dashboard/api/wholesale';

export type DeliveryMethod = 'seller' | 'platform' | 'pickup';
export type OrderStatus =
  | 'pending_payment' | 'confirmed' | 'accepted' | 'packed' | 'partially_dispatched' | 'dispatched' | 'delivered'
  | 'completed' | 'cancelled' | 'rejected' | 'disputed' | 'refunded';
export type BuyerStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type Approval = 'none' | 'requested' | 'approved' | 'rejected';
export type RfqStatus = 'open' | 'accepted' | 'closed' | 'cancelled';

export interface SellerCard {
  id: number;
  name: string;
  kinds: SellerKind[];
  dispatch_days: number;
  min_order_value: string;
  own_delivery: boolean;
  platform_delivery: boolean;
  allows_pickup: boolean;
  city: string;
  return_policy: string;
  cancellation_policy: string;
}

export interface MarketQuote extends OfferQuote {
  negotiated: boolean;
}

export interface MarketOffer {
  id: number;
  master_product_id: number;
  name: string;
  brand: string | null;
  category: string | null;
  image: string | null;
  mrp: string | null;
  vendor_sku: string;
  selling_unit: SellingUnit;
  unit_label: string;
  units_per_pack: number;
  price: string;
  tiers: PriceTier[];
  min_quantity: number;
  max_quantity: number | null;
  quantity_step: number;
  min_order_value: string;
  effective_tax_percentage: string;
  price_includes_gst: boolean;
  expiry_date: string | null;
  effective_dispatch_days: number;
  is_returnable: boolean;
  is_negotiable: boolean;
  available_quantity: number;
  seller: SellerCard;
  /** My price for the minimum order (or the quantity asked), worked out by the server. */
  quote: MarketQuote;
  serves_you: boolean;
  delivery_days: number;
  others?: number;
}

export interface MarketFilters {
  q?: string;
  seller?: number | '';
  master?: number | '';
  brand?: string;
  unit?: SellingUnit | '';
  sort?: '' | 'price' | 'price_desc' | 'newest' | 'name';
  serviceable?: boolean;
  saved?: boolean;
  negotiable?: boolean;
  page?: number;
}

export interface BuyerProfile {
  legal_name: string;
  gstin: string;
  billing_address: string;
  status: BuyerStatus;
  status_label: string;
  review_note: string;
  submitted_at: string | null;
  reviewed_at: string | null;
}

export interface DeliveryOption {
  method: DeliveryMethod;
  label: string;
  available: boolean;
  charge: string;
  reason: string;
}

export interface CartLine {
  item_id: number;
  offer: MarketOffer;
  quantity: number;
  quote: MarketQuote;
  problems: Record<string, string>;
}

export interface CartGroup {
  seller: SellerCard;
  lines: CartLine[];
  subtotal: string;
  tax_amount: string;
  goods_total: string;
  delivery_options: DeliveryOption[];
  problems: Record<string, string>;
  ok: boolean;
}

export interface Cart {
  groups: CartGroup[];
  goods_total: string;
  ok: boolean;
  count: number;
}

export interface PaymentDetails {
  checkout_id: number;
  razorpay_order_id: string;
  amount: number;
  currency: string;
  razorpay_key: string;
  expires_at: string;
}

export interface Checkout {
  id: number;
  status: 'pending' | 'paid' | 'cancelled' | 'expired';
  status_label: string;
  total: string;
  expires_at: string;
  paid_at: string | null;
  orders: { id: number; number: string; seller: string; total: string; status: OrderStatus }[];
  payment?: PaymentDetails;
}

export interface ShipmentItem {
  id: number;
  order_item_id: number;
  name: string;
  unit_label: string;
  units_per_pack: number;
  quantity: number;
  receipt: null | {
    received_quantity: number;
    damaged_quantity: number;
    missing_quantity: number;
    rejected_quantity: number;
    accepted_quantity: number;
    added_units: number;
    created_listing: boolean;
    buyer_product_id: number | null;
  };
}

export interface Shipment {
  id: number;
  number: number;
  status: 'dispatched' | 'delivered' | 'received';
  status_label: string;
  method: DeliveryMethod;
  method_label: string;
  packages: number;
  weight_kg: string | null;
  vehicle_number: string;
  driver_name: string;
  driver_phone: string;
  tracking_note: string;
  warehouse: string | null;
  delivery_order_id: string | null;
  dispatched_at: string;
  delivered_at: string | null;
  items: ShipmentItem[];
  receipt: null | { id: number; has_issues: boolean; note: string; created_at: string };
}

export interface OrderItem {
  id: number;
  name: string;
  master_product_id: number | null;
  vendor_sku: string;
  unit_label: string;
  units_per_pack: number;
  quantity: number;
  retail_units: number;
  unit_price: string;
  tax_percentage: string;
  subtotal: string;
  tax_amount: string;
  total: string;
  dispatched_quantity: number;
  received_quantity: number;
  accepted_quantity: number;
  negotiated: boolean;
  batch_number: string | null;
  expiry_date: string | null;
}

export interface WholesaleOrder {
  id: number;
  number: string;
  status: OrderStatus;
  status_label: string;
  role: 'buyer' | 'seller';
  checkout_id: number;
  payment_status: Checkout['status'];
  buyer: { shop_id: number; name: string; legal_name: string; gstin: string };
  seller: { id: number; name: string; gstin: string };
  delivery_method: DeliveryMethod;
  delivery_method_label: string;
  subtotal: string;
  tax_amount: string;
  delivery_charge: string;
  total: string;
  refunded_amount: string;
  item_count: number;
  expected_dispatch_date: string | null;
  reason: string;
  quotation_id: number | null;
  created_at: string;
  confirmed_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  settled_amount?: string | null;
}

export interface WholesaleOrderDetail extends WholesaleOrder {
  buyer_snapshot: Record<string, unknown>;
  seller_snapshot: Record<string, unknown>;
  buyer_note: string;
  items: OrderItem[];
  shipments: Shipment[];
  events: { from: string; to: OrderStatus; by: string; note: string; at: string }[];
  refunds: { id: number; amount: string; status: string; reason: string; created_at: string }[];
  /** The moves this side may make now (server's state machine). */
  actions: OrderStatus[];
}

export interface Warehouse {
  id: number;
  name: string;
  address: string;
  pincode: string;
  latitude: string | null;
  longitude: string | null;
  contact_phone: string;
  is_active: boolean;
  created_at: string;
}

export interface SupplierRow extends SellerCard {
  saved: boolean;
  approval: Approval;
  serves_you: boolean;
}

export interface BuyerRow {
  id: number | null;
  saved: boolean;
  approval: Approval;
  approval_label: string;
  requested_at: string | null;
  decided_at: string | null;
  buyer: { shop_id: number; name: string; legal_name: string; verified: boolean; city: string };
}

export interface NegotiatedPrice {
  id: number;
  offer_id: number;
  offer_name: string;
  unit_label: string;
  list_price: string;
  buyer_shop_id: number;
  buyer_name: string;
  price: string;
  valid_until: string | null;
  is_active: boolean;
  note: string;
  updated_at: string;
}

export interface QuotationLine {
  request_item: number;
  offer: number;
  name: string;
  unit_label: string;
  units_per_pack: number;
  quantity: number;
  unit_price: string;
  tax_percentage: string;
  subtotal: string;
  tax_amount: string;
  total: string;
  retail_units: number;
  retail_unit_cost: string;
}

export interface QuotationVersion {
  number: number;
  lines: QuotationLine[];
  subtotal: string;
  tax_amount: string;
  delivery_charge: string;
  total: string;
  delivery_method: DeliveryMethod;
  dispatch_days: number;
  valid_until: string;
  note: string;
  created_at: string;
}

export interface Quotation {
  id: number;
  seller: { id: number; name: string };
  status: 'submitted' | 'accepted' | 'declined' | 'withdrawn';
  status_label: string;
  versions: QuotationVersion[];
  order_ids: number[];
}

export interface Rfq {
  id: number;
  number: string;
  title: string;
  status: RfqStatus;
  status_label: string;
  needed_by: string | null;
  expires_at: string;
  created_at: string;
  buyer: { shop_id: number; name: string };
  item_count: number;
  quotation_count?: number;
  suppliers?: { id: number; name: string }[];
  my_quotation?: { id: number; status: Quotation['status'] } | null;
}

export interface RfqDetail extends Rfq {
  note: string;
  items: { id: number; master_product_id: number; name: string; quantity: number; target_price: string | null; note: string }[];
  quotations: Quotation[];
  my_offers?: { id: number; master_product_id: number; unit_label: string; units_per_pack: number; price: string; available_quantity: number; tax_percentage: string }[];
}

export interface RfqInput {
  title: string;
  note?: string;
  needed_by?: string;
  valid_days?: number;
  supplier_ids?: number[];
  items: { master_product_id: number; quantity: number; target_price?: string }[];
}

export interface QuoteInput {
  lines: { request_item: number; offer: number; quantity: number; unit_price: string }[];
  delivery_method: DeliveryMethod;
  delivery_charge: string;
  dispatch_days: number;
  valid_until: string;
  note: string;
}

export interface TradeReport {
  start: string;
  end: string;
  orders: number;
  value: string;
  refunds: string;
  net: string;
  tax: string;
  delivery: string;
  settled: string | null;
  cancelled: number;
  disputed: number;
  by_status: Partial<Record<OrderStatus, number>>;
  top_parties: { name: string; orders: number; value: string }[];
  top_products: { name: string; packs: number; value: string }[];
}

export interface RestockOption {
  offer_id: number;
  seller_id: number;
  seller_name: string;
  unit_label: string;
  units_per_pack: number;
  packs: number;
  retail_units: number;
  total: string;
  retail_unit_cost: string;
  margin: string;
  margin_percent: string | null;
  problems: Record<string, string>;
  negotiated: boolean;
}

export interface RestockItem {
  product_id: number;
  name: string;
  master_product_id: number;
  stock: number;
  low_stock_threshold: number;
  daily_sales: number;
  days_left: number | null;
  suggested_units: number;
  selling_price: string;
  options: RestockOption[];
}

export interface TradeOverview {
  cart: number;
  purchases_open: number;
  to_receive: number;
  low_stock: number;
  rfq_open: number;
  sales_new?: number;
  sales_open?: number;
  rfq_inbox?: number;
  buyers_waiting?: number;
}

export interface DispatchInput {
  id: number;
  items: Record<string, number>;
  warehouse_id?: number | null;
  packages?: number;
  weight_kg?: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  tracking_note?: string;
}

export type ReceiptCounts = Record<string, { damaged?: number; missing?: number; rejected?: number }>;

const ORDER_TAGS = ['WholesaleOrders', 'WholesaleOverview'] as const;

export const tradeApi = api.injectEndpoints({
  endpoints: (build) => ({
    getTradeOverview: build.query<TradeOverview, void>({
      query: () => `${BASE}/overview/`,
      providesTags: ['WholesaleOverview'],
    }),
    // Buyer profile
    getBuyerProfile: build.query<BuyerProfile, void>({ query: () => `${BASE}/buyer/`, providesTags: ['WholesaleNetwork'] }),
    updateBuyerProfile: build.mutation<BuyerProfile, Partial<Pick<BuyerProfile, 'legal_name' | 'gstin' | 'billing_address'>>>({
      query: (data) => ({ url: `${BASE}/buyer/`, method: 'PATCH', data }),
      invalidatesTags: ['WholesaleNetwork'],
    }),
    submitBuyerProfile: build.mutation<BuyerProfile, void>({
      query: () => ({ url: `${BASE}/buyer/submit/`, method: 'POST' }),
      invalidatesTags: ['WholesaleNetwork', 'WholesaleMarket'],
    }),
    // Marketplace
    listMarket: build.query<Paginated<MarketOffer>, MarketFilters>({
      query: ({ q, seller, master, brand, unit, sort, serviceable, saved, negotiable, page = 1 }) => ({
        url: `${BASE}/market/`,
        params: {
          q: q || undefined, seller: seller || undefined, master: master || undefined, brand: brand || undefined,
          unit: unit || undefined, sort: sort || undefined, serviceable: serviceable ? 1 : undefined,
          saved: saved ? 1 : undefined, negotiable: negotiable ? 1 : undefined, page,
        },
      }),
      providesTags: ['WholesaleMarket'],
    }),
    getMarketOffer: build.query<MarketOffer, { id: number; quantity?: number }>({
      query: ({ id, quantity }) => ({ url: `${BASE}/market/${id}/`, params: { quantity } }),
      providesTags: ['WholesaleMarket'],
    }),
    compareOffers: build.query<{ master_product: { id: number; name: string }; offers: MarketOffer[] }, { master: number; units?: number }>({
      query: ({ master, units }) => ({ url: `${BASE}/market/compare/`, params: { master, units: units || undefined } }),
      providesTags: ['WholesaleMarket'],
    }),
    listSupplierDirectory: build.query<SupplierRow[], { q?: string }>({
      query: ({ q }) => ({ url: `${BASE}/market/suppliers/`, params: { q: q || undefined } }),
      providesTags: ['WholesaleNetwork'],
    }),
    updateSupplier: build.mutation<unknown, { sellerId: number; saved?: boolean; request_approval?: boolean }>({
      query: ({ sellerId, ...data }) => ({ url: `${BASE}/suppliers/${sellerId}/`, method: 'POST', data }),
      invalidatesTags: ['WholesaleNetwork', 'WholesaleMarket'],
    }),
    // Cart and checkout
    getCart: build.query<Cart, void>({ query: () => `${BASE}/cart/`, providesTags: ['WholesaleCart'] }),
    addToCart: build.mutation<Cart, { offer_id: number; quantity: number; replace?: boolean }>({
      query: (data) => ({ url: `${BASE}/cart/`, method: 'POST', data }),
      invalidatesTags: ['WholesaleCart', 'WholesaleOverview'],
    }),
    updateCartItem: build.mutation<Cart, { id: number; quantity: number }>({
      query: ({ id, quantity }) => ({ url: `${BASE}/cart/${id}/`, method: 'PATCH', data: { quantity } }),
      invalidatesTags: ['WholesaleCart', 'WholesaleOverview'],
    }),
    removeCartItem: build.mutation<Cart, number>({
      query: (id) => ({ url: `${BASE}/cart/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['WholesaleCart', 'WholesaleOverview'],
    }),
    checkout: build.mutation<Checkout, { key: string; delivery: Record<string, DeliveryMethod>; note?: string }>({
      query: ({ key, delivery, note }) => ({ url: `${BASE}/checkout/`, method: 'POST', data: { delivery, note }, headers: { 'Idempotency-Key': key } }),
      invalidatesTags: ['WholesaleCart', ...ORDER_TAGS],
    }),
    payCheckout: build.mutation<Checkout, number>({
      query: (id) => ({ url: `${BASE}/checkouts/${id}/pay/`, method: 'POST' }),
    }),
    verifyCheckout: build.mutation<Checkout, { id: number; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }>({
      query: ({ id, ...data }) => ({ url: `${BASE}/checkouts/${id}/verify/`, method: 'POST', data }),
      invalidatesTags: [...ORDER_TAGS],
    }),
    cancelCheckout: build.mutation<Checkout, number>({
      query: (id) => ({ url: `${BASE}/checkouts/${id}/cancel/`, method: 'POST' }),
      invalidatesTags: [...ORDER_TAGS, 'WholesaleMarket'],
    }),
    // Orders
    listPurchases: build.query<Paginated<WholesaleOrder>, { status?: string; q?: string; page?: number }>({
      query: ({ status, q, page = 1 }) => ({ url: `${BASE}/purchases/`, params: { status: status || undefined, q: q || undefined, page } }),
      providesTags: ['WholesaleOrders'],
    }),
    getPurchase: build.query<WholesaleOrderDetail, number>({ query: (id) => `${BASE}/purchases/${id}/`, providesTags: ['WholesaleOrders'] }),
    purchaseAction: build.mutation<WholesaleOrderDetail, { id: number; action: 'cancel' | 'complete' | 'dispute'; reason?: string }>({
      query: ({ id, action, reason }) => ({ url: `${BASE}/purchases/${id}/${action}/`, method: 'POST', data: { reason } }),
      invalidatesTags: [...ORDER_TAGS, 'Products'],
    }),
    receiveShipment: build.mutation<WholesaleOrderDetail, { id: number; shipmentId: number; items: ReceiptCounts; note?: string }>({
      query: ({ id, shipmentId, items, note }) => ({ url: `${BASE}/purchases/${id}/shipments/${shipmentId}/receive/`, method: 'POST', data: { items, note } }),
      invalidatesTags: [...ORDER_TAGS, 'Products'],
    }),
    listSales: build.query<Paginated<WholesaleOrder>, { status?: string; q?: string; page?: number }>({
      query: ({ status, q, page = 1 }) => ({ url: `${BASE}/sales/`, params: { status: status || undefined, q: q || undefined, page } }),
      providesTags: ['WholesaleOrders'],
    }),
    getSale: build.query<WholesaleOrderDetail, number>({ query: (id) => `${BASE}/sales/${id}/`, providesTags: ['WholesaleOrders'] }),
    saleAction: build.mutation<WholesaleOrderDetail, { id: number; action: 'accept' | 'pack' | 'reject' | 'cancel'; reason?: string }>({
      query: ({ id, action, reason }) => ({ url: `${BASE}/sales/${id}/${action}/`, method: 'POST', data: { reason } }),
      invalidatesTags: [...ORDER_TAGS],
    }),
    dispatchSale: build.mutation<WholesaleOrderDetail, DispatchInput>({
      query: ({ id, ...data }) => ({ url: `${BASE}/sales/${id}/shipments/`, method: 'POST', data }),
      invalidatesTags: [...ORDER_TAGS],
    }),
    markShipmentDelivered: build.mutation<WholesaleOrderDetail, { id: number; shipmentId: number }>({
      query: ({ id, shipmentId }) => ({ url: `${BASE}/sales/${id}/shipments/${shipmentId}/delivered/`, method: 'POST' }),
      invalidatesTags: [...ORDER_TAGS],
    }),
    // Seller network
    listWarehouses: build.query<Warehouse[], void>({ query: () => `${BASE}/warehouses/`, providesTags: ['WholesaleNetwork'] }),
    saveWarehouse: build.mutation<Warehouse, Partial<Warehouse>>({
      query: ({ id, ...data }) => ({ url: id ? `${BASE}/warehouses/${id}/` : `${BASE}/warehouses/`, method: id ? 'PATCH' : 'POST', data }),
      invalidatesTags: ['WholesaleNetwork'],
    }),
    deleteWarehouse: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/warehouses/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['WholesaleNetwork'],
    }),
    listBuyers: build.query<BuyerRow[], { approval?: Approval | '' }>({
      query: ({ approval }) => ({ url: `${BASE}/buyers/`, params: { approval: approval || undefined } }),
      providesTags: ['WholesaleNetwork'],
    }),
    decideBuyer: build.mutation<BuyerRow, { shopId: number; decision: 'approve' | 'reject' }>({
      query: ({ shopId, decision }) => ({ url: `${BASE}/buyers/${shopId}/${decision}/`, method: 'POST' }),
      invalidatesTags: ['WholesaleNetwork', 'WholesaleOverview'],
    }),
    listPrices: build.query<Paginated<NegotiatedPrice>, { buyer?: number; page?: number }>({
      query: ({ buyer, page = 1 }) => ({ url: `${BASE}/prices/`, params: { buyer, page } }),
      providesTags: ['WholesaleNetwork'],
    }),
    savePrice: build.mutation<NegotiatedPrice, Partial<NegotiatedPrice>>({
      query: ({ id, ...data }) => ({ url: id ? `${BASE}/prices/${id}/` : `${BASE}/prices/`, method: id ? 'PATCH' : 'POST', data }),
      invalidatesTags: ['WholesaleNetwork'],
    }),
    deletePrice: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/prices/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['WholesaleNetwork'],
    }),
    // Quotations
    listRfqs: build.query<Paginated<Rfq>, { status?: string; page?: number }>({
      query: ({ status, page = 1 }) => ({ url: `${BASE}/rfq/`, params: { status: status || undefined, page } }),
      providesTags: ['WholesaleRfq'],
    }),
    getRfq: build.query<RfqDetail, number>({ query: (id) => `${BASE}/rfq/${id}/`, providesTags: ['WholesaleRfq'] }),
    createRfq: build.mutation<RfqDetail, RfqInput>({
      query: (data) => ({ url: `${BASE}/rfq/`, method: 'POST', data }),
      invalidatesTags: ['WholesaleRfq', 'WholesaleOverview'],
    }),
    cancelRfq: build.mutation<RfqDetail, number>({
      query: (id) => ({ url: `${BASE}/rfq/${id}/cancel/`, method: 'POST' }),
      invalidatesTags: ['WholesaleRfq', 'WholesaleOverview'],
    }),
    acceptQuotation: build.mutation<Checkout, { rfqId: number; quotationId: number; key: string }>({
      query: ({ rfqId, quotationId, key }) => ({ url: `${BASE}/rfq/${rfqId}/quotations/${quotationId}/accept/`, method: 'POST', headers: { 'Idempotency-Key': key } }),
      invalidatesTags: ['WholesaleRfq', ...ORDER_TAGS],
    }),
    listQuoteRequests: build.query<Paginated<Rfq>, { status?: string; page?: number }>({
      query: ({ status, page = 1 }) => ({ url: `${BASE}/quotations/`, params: { status: status || undefined, page } }),
      providesTags: ['WholesaleRfq'],
    }),
    getQuoteRequest: build.query<RfqDetail, number>({ query: (id) => `${BASE}/quotations/${id}/`, providesTags: ['WholesaleRfq'] }),
    sendQuotation: build.mutation<RfqDetail, { id: number } & QuoteInput>({
      query: ({ id, ...data }) => ({ url: `${BASE}/quotations/${id}/quote/`, method: 'POST', data }),
      invalidatesTags: ['WholesaleRfq', 'WholesaleOverview'],
    }),
    withdrawQuotation: build.mutation<RfqDetail, number>({
      query: (id) => ({ url: `${BASE}/quotations/${id}/withdraw/`, method: 'POST' }),
      invalidatesTags: ['WholesaleRfq'],
    }),
    // Reports and restock
    getTradeReport: build.query<TradeReport, { side: 'sales' | 'purchases'; start?: string; end?: string }>({
      query: ({ side, start, end }) => ({ url: `${BASE}/reports/${side}/`, params: { start: start || undefined, end: end || undefined } }),
      providesTags: ['WholesaleOrders'],
    }),
    getReplenishment: build.query<{ cover_days: number; items: RestockItem[] }, { cover_days?: number }>({
      query: ({ cover_days }) => ({ url: `${BASE}/replenishment/`, params: { cover_days } }),
      providesTags: ['WholesaleMarket', 'Products'],
    }),
  }),
});

export const {
  useGetTradeOverviewQuery,
  useGetBuyerProfileQuery,
  useUpdateBuyerProfileMutation,
  useSubmitBuyerProfileMutation,
  useListMarketQuery,
  useGetMarketOfferQuery,
  useCompareOffersQuery,
  useListSupplierDirectoryQuery,
  useUpdateSupplierMutation,
  useGetCartQuery,
  useAddToCartMutation,
  useUpdateCartItemMutation,
  useRemoveCartItemMutation,
  useCheckoutMutation,
  usePayCheckoutMutation,
  useVerifyCheckoutMutation,
  useCancelCheckoutMutation,
  useListPurchasesQuery,
  useGetPurchaseQuery,
  usePurchaseActionMutation,
  useReceiveShipmentMutation,
  useListSalesQuery,
  useGetSaleQuery,
  useSaleActionMutation,
  useDispatchSaleMutation,
  useMarkShipmentDeliveredMutation,
  useListWarehousesQuery,
  useSaveWarehouseMutation,
  useDeleteWarehouseMutation,
  useListBuyersQuery,
  useDecideBuyerMutation,
  useListPricesQuery,
  useSavePriceMutation,
  useDeletePriceMutation,
  useListRfqsQuery,
  useGetRfqQuery,
  useCreateRfqMutation,
  useCancelRfqMutation,
  useAcceptQuotationMutation,
  useListQuoteRequestsQuery,
  useGetQuoteRequestQuery,
  useSendQuotationMutation,
  useWithdrawQuotationMutation,
  useGetTradeReportQuery,
  useGetReplenishmentQuery,
} = tradeApi;

/** CSV export path (downloaded with the session's token, see downloadReport in ReportsPage). */
export const reportCsvPath = (side: 'sales' | 'purchases', start?: string, end?: string) =>
  `${BASE}/reports/${side}/?export=csv${start ? `&start=${start}` : ''}${end ? `&end=${end}` : ''}`;

export const STATUS_TONE: Record<OrderStatus, 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'purple'> = {
  pending_payment: 'warning',
  confirmed: 'brand',
  accepted: 'info',
  packed: 'info',
  partially_dispatched: 'purple',
  dispatched: 'purple',
  delivered: 'success',
  completed: 'success',
  cancelled: 'neutral',
  rejected: 'danger',
  disputed: 'danger',
  refunded: 'neutral',
};

export const DELIVERY_LABELS: Record<DeliveryMethod, string> = {
  seller: 'Supplier delivers',
  platform: 'TheNearByShop delivery',
  pickup: 'Collect from supplier',
};
