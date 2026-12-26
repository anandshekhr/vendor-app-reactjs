import { api } from '@/services/api';
import type { Paginated } from '@/services/api/pagination';

/** B2B wholesale (api-services apps.wholesale, docs/wholesale/PLAN.md). Every endpoint answers 404 while it's off. */
const BASE = '/vendor/dashboard/api/wholesale';

export type SellerKind = 'wholesaler' | 'distributor' | 'manufacturer';
export type SellerStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'suspended';
export type SellingUnit = 'piece' | 'packet' | 'box' | 'carton' | 'dozen' | 'kg' | 'g' | 'litre' | 'sack' | 'pallet' | 'custom';
export type OfferVisibility = 'all' | 'verified' | 'approved';
export type DocumentKind = 'gst_certificate' | 'business_registration' | 'trade_licence' | 'fssai' | 'drug_licence' | 'other';

export interface WholesaleStatus {
  enabled: boolean;
  seller: { status: SellerStatus; status_label: string; kinds: SellerKind[]; review_note: string } | null;
  can_sell: boolean;
  can_buy: boolean;
  capabilities: string[];
}

export interface WholesaleDocument {
  id: number;
  kind: DocumentKind;
  kind_label: string;
  original_name: string;
  uploaded_at: string;
}

export interface WholesaleSeller {
  kinds: SellerKind[];
  status: SellerStatus;
  status_label: string;
  can_sell: boolean;
  legal_name: string;
  registration_type: string;
  registration_number: string;
  gstin: string;
  warehouse_address: string;
  warehouse_pincode: string;
  category_ids: number[];
  brands: string;
  min_order_value: string;
  serviceable_pincodes: string[];
  service_radius_km: string | null;
  own_delivery: boolean;
  platform_delivery: boolean;
  /** Charge per order when you deliver yourself; free above free_delivery_above. */
  delivery_charge?: string;
  free_delivery_above?: string | null;
  /** Buyers may collect orders from you. */
  allows_pickup?: boolean;
  dispatch_days: number;
  return_policy: string;
  cancellation_policy: string;
  payment_terms: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  review_note: string;
  /** What still stops the application being sent (field → message). */
  missing: Record<string, string>;
  documents: WholesaleDocument[];
}

export type WholesaleSellerInput = Partial<Omit<WholesaleSeller, 'status' | 'status_label' | 'can_sell' | 'submitted_at' | 'reviewed_at' | 'review_note' | 'missing' | 'documents'>>;

export interface PriceTier {
  min_quantity: number;
  price: string;
}

export interface WholesaleOffer {
  id: number;
  master_product_id: number;
  product_id: number;
  name: string;
  brand: string | null;
  image: string | null;
  mrp: string | null;
  vendor_sku: string;
  selling_unit: SellingUnit;
  custom_unit_label: string;
  unit_label: string;
  units_per_pack: number;
  price: string;
  tiers: PriceTier[];
  min_quantity: number;
  max_quantity: number | null;
  quantity_step: number;
  min_order_value: string;
  tax_percentage: string | null;
  effective_tax_percentage: string;
  price_includes_gst: boolean;
  batch_number: string;
  expiry_date: string | null;
  dispatch_days: number | null;
  effective_dispatch_days: number;
  is_returnable: boolean;
  is_negotiable: boolean;
  visibility: OfferVisibility;
  is_active: boolean;
  /** The seller's own stock, in retail units. */
  stock_units: number;
  /** Whole selling units that stock covers. */
  available_quantity: number;
  created_at: string;
  updated_at: string;
}

export type WholesaleOfferInput = Partial<
  Pick<
    WholesaleOffer,
    | 'master_product_id' | 'vendor_sku' | 'selling_unit' | 'custom_unit_label' | 'units_per_pack' | 'price' | 'tiers'
    | 'min_quantity' | 'max_quantity' | 'quantity_step' | 'min_order_value' | 'tax_percentage' | 'price_includes_gst'
    | 'batch_number' | 'expiry_date' | 'dispatch_days' | 'is_returnable' | 'is_negotiable' | 'visibility' | 'is_active'
  >
>;

export interface OfferQuote {
  quantity: number;
  unit_price: string;
  tier_min_quantity: number | null;
  subtotal: string;
  tax_percentage: string;
  tax_amount: string;
  total: string;
  retail_units: number;
  retail_unit_cost: string;
  ok: boolean;
  problems: Record<string, string>;
}

export const wholesaleApi = api.injectEndpoints({
  endpoints: (build) => ({
    getWholesaleStatus: build.query<WholesaleStatus, void>({
      query: () => `${BASE}/status/`,
      providesTags: ['Wholesale'],
    }),
    getWholesaleSeller: build.query<WholesaleSeller, void>({
      query: () => `${BASE}/seller/`,
      providesTags: ['Wholesale'],
    }),
    updateWholesaleSeller: build.mutation<WholesaleSeller, WholesaleSellerInput>({
      query: (data) => ({ url: `${BASE}/seller/`, method: 'PATCH', data }),
      invalidatesTags: ['Wholesale'],
    }),
    submitWholesaleSeller: build.mutation<WholesaleSeller, void>({
      query: () => ({ url: `${BASE}/seller/submit/`, method: 'POST' }),
      invalidatesTags: ['Wholesale'],
    }),
    uploadWholesaleDocument: build.mutation<WholesaleDocument, { kind: DocumentKind; file: File }>({
      query: ({ kind, file }) => {
        const data = new FormData();
        data.append('kind', kind);
        data.append('file', file);
        return { url: `${BASE}/seller/documents/`, method: 'POST', data };
      },
      invalidatesTags: ['Wholesale'],
    }),
    deleteWholesaleDocument: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/seller/documents/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['Wholesale'],
    }),
    listWholesaleOffers: build.query<Paginated<WholesaleOffer>, { search?: string; active?: '' | 'true' | 'false'; page?: number }>({
      query: ({ search, active, page = 1 }) => ({
        url: `${BASE}/offers/`,
        params: { search: search || undefined, active: active || undefined, page },
      }),
      providesTags: ['WholesaleOffers'],
    }),
    createWholesaleOffer: build.mutation<WholesaleOffer, WholesaleOfferInput>({
      query: (data) => ({ url: `${BASE}/offers/`, method: 'POST', data }),
      invalidatesTags: ['WholesaleOffers'],
    }),
    updateWholesaleOffer: build.mutation<WholesaleOffer, { id: number } & WholesaleOfferInput>({
      query: ({ id, ...data }) => ({ url: `${BASE}/offers/${id}/`, method: 'PATCH', data }),
      invalidatesTags: ['WholesaleOffers'],
    }),
    deleteWholesaleOffer: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/offers/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['WholesaleOffers'],
    }),
    getOfferQuote: build.query<OfferQuote, { id: number; quantity: number }>({
      query: ({ id, quantity }) => ({ url: `${BASE}/offers/${id}/price/`, params: { quantity } }),
      providesTags: ['WholesaleOffers'],
    }),
  }),
});

export const {
  useGetWholesaleStatusQuery,
  useGetWholesaleSellerQuery,
  useUpdateWholesaleSellerMutation,
  useSubmitWholesaleSellerMutation,
  useUploadWholesaleDocumentMutation,
  useDeleteWholesaleDocumentMutation,
  useListWholesaleOffersQuery,
  useCreateWholesaleOfferMutation,
  useUpdateWholesaleOfferMutation,
  useDeleteWholesaleOfferMutation,
  useGetOfferQuoteQuery,
} = wholesaleApi;

export const KIND_LABELS: Record<SellerKind, string> = {
  wholesaler: 'Wholesaler',
  distributor: 'Distributor',
  manufacturer: 'Manufacturer',
};

export const UNIT_LABELS: Record<SellingUnit, string> = {
  piece: 'Piece', packet: 'Packet', box: 'Box', carton: 'Carton', dozen: 'Dozen', kg: 'Kilogram', g: 'Gram',
  litre: 'Litre', sack: 'Sack', pallet: 'Pallet', custom: 'Custom',
};

export const DOCUMENT_LABELS: Record<DocumentKind, string> = {
  gst_certificate: 'GST certificate',
  business_registration: 'Business registration',
  trade_licence: 'Trade licence',
  fssai: 'FSSAI licence',
  drug_licence: 'Drug licence',
  other: 'Other',
};

export const VISIBILITY_LABELS: Record<OfferVisibility, string> = {
  all: 'All business buyers',
  verified: 'Verified business buyers',
  approved: 'Buyers I approve',
};
