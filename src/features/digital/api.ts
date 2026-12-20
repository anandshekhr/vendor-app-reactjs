import { api } from '@/services/api';
import { clients } from '@/services/api/client';
import { normalizePage, type Paginated } from '@/services/api/pagination';

/** api-services apps/digital (vendor side): /vendor/dashboard/api/digital-products/. */
export const DIGITAL_BASE = '/vendor/dashboard/api/digital-products';

export type AccessMode = 'read' | 'download' | 'both';
export type ListingStatus = 'draft' | 'pending_review' | 'published' | 'unpublished' | 'rejected';
export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface DigitalVersion {
  id: number;
  number: number;
  original_filename: string;
  size_bytes: number;
  size_mb: number | null;
  page_count: number | null;
  processing_status: ProcessingStatus;
  processing_error: string;
  processing_attempts: number;
  processed_at: string | null;
  created_at: string;
}

export interface DigitalProduct {
  id: number;
  product_id: number;
  name: string;
  description: string;
  short_description: string | null;
  category: number;
  price: string;
  mrp: string;
  tax_percentage: string | null;
  price_includes_gst: boolean;
  final_price: string;
  cover_image_url: string | null;
  author: string;
  publisher: string;
  language: string;
  edition: string;
  tags: string;
  access_mode: AccessMode;
  download_limit: number | null;
  access_days: number | null;
  preview_enabled: boolean;
  preview_first_pages: number;
  preview_pages: string;
  preview_watermark: boolean;
  watermark_online: boolean;
  watermark_downloads: boolean;
  status: ListingStatus;
  review_note: string;
  rights_confirmed_at: string | null;
  published_at: string | null;
  current_version: DigitalVersion | null;
  page_count: number | null;
  is_ready: boolean;
  preview_page_numbers: number[];
  sales_count: number;
  created_at: string;
  updated_at: string;
}

/** Fields the form writes. `cover_image` goes as multipart; everything else as JSON or form fields. */
export type DigitalProductWrite = Partial<
  Pick<
    DigitalProduct,
    | 'name' | 'description' | 'short_description' | 'category' | 'price' | 'mrp' | 'tax_percentage' | 'price_includes_gst'
    | 'author' | 'publisher' | 'language' | 'edition' | 'tags' | 'access_mode' | 'download_limit' | 'access_days'
    | 'preview_enabled' | 'preview_first_pages' | 'preview_pages' | 'preview_watermark' | 'watermark_online' | 'watermark_downloads'
  >
> & { rights_confirmed?: boolean };

export interface DigitalStatus {
  status: ListingStatus;
  is_ready: boolean;
  current_version: number | null;
  versions: DigitalVersion[];
}

export interface DigitalLimits {
  can_sell: boolean;
  reason: string | null;
  max_upload_mb: number;
  max_pages: number;
  storage_used_bytes: number;
  storage_quota_bytes: number;
  review_before_publishing: boolean;
}

export interface DigitalAnalyticsRow {
  id: number;
  name: string;
  status: ListingStatus;
  sales: number;
  revenue: string;
  preview_views: number;
  readers: number;
  downloads: number;
  refunds: number;
  conversion_percent: number | null;
}

export interface DigitalAnalytics {
  products: DigitalAnalyticsRow[];
  totals: { sales: number; revenue: string; downloads: number; refunds: number };
}

export interface DigitalCategory {
  id: number;
  name: string;
  slug: string | null;
}

export const digitalApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** 200 when the shop may use digital products; 404 while the feature is off on the server, 403 for staff. */
    getDigitalLimits: build.query<DigitalLimits, void>({
      query: () => `${DIGITAL_BASE}/limits/`,
      providesTags: [{ type: 'DigitalProducts', id: 'LIMITS' }],
    }),
    getDigitalCategories: build.query<DigitalCategory[], void>({
      query: () => `${DIGITAL_BASE}/categories/`,
      keepUnusedDataFor: 3600,
    }),
    listDigitalProducts: build.query<Paginated<DigitalProduct>, { q?: string; status?: ListingStatus | ''; page?: number }>({
      query: ({ q, status, page = 1 }) => ({ url: `${DIGITAL_BASE}/`, params: { q, status, page } }),
      transformResponse: (data: unknown) => normalizePage<DigitalProduct>(data),
      providesTags: (res) => [{ type: 'DigitalProducts', id: 'LIST' }, ...(res?.results ?? []).map((p) => ({ type: 'DigitalProduct' as const, id: p.id }))],
    }),
    getDigitalProduct: build.query<DigitalProduct, number>({
      query: (id) => `${DIGITAL_BASE}/${id}/`,
      providesTags: (_r, _e, id) => [{ type: 'DigitalProduct', id }],
    }),
    createDigitalProduct: build.mutation<DigitalProduct, DigitalProductWrite | FormData>({
      query: (data) => ({ url: `${DIGITAL_BASE}/`, method: 'POST', data }),
      invalidatesTags: [{ type: 'DigitalProducts', id: 'LIST' }],
    }),
    updateDigitalProduct: build.mutation<DigitalProduct, { id: number; data: DigitalProductWrite | FormData }>({
      query: ({ id, data }) => ({ url: `${DIGITAL_BASE}/${id}/`, method: 'PATCH', data }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'DigitalProduct', id }, { type: 'DigitalProducts', id: 'LIST' }],
    }),
    deleteDigitalProduct: build.mutation<void, number>({
      query: (id) => ({ url: `${DIGITAL_BASE}/${id}/`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'DigitalProducts', id: 'LIST' }, { type: 'DigitalProducts', id: 'LIMITS' }],
    }),
    getDigitalStatus: build.query<DigitalStatus, number>({
      query: (id) => `${DIGITAL_BASE}/${id}/status/`,
    }),
    retryDigitalProcessing: build.mutation<DigitalVersion, number>({
      query: (id) => ({ url: `${DIGITAL_BASE}/${id}/retry/`, method: 'POST' }),
      invalidatesTags: (_r, _e, id) => [{ type: 'DigitalProduct', id }],
    }),
    publishDigitalProduct: build.mutation<DigitalProduct, { id: number; resubmit?: boolean }>({
      query: ({ id, resubmit }) => ({ url: `${DIGITAL_BASE}/${id}/publish/`, method: 'POST', data: resubmit ? { resubmit: true } : {} }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'DigitalProduct', id }, { type: 'DigitalProducts', id: 'LIST' }],
    }),
    unpublishDigitalProduct: build.mutation<DigitalProduct, number>({
      query: (id) => ({ url: `${DIGITAL_BASE}/${id}/unpublish/`, method: 'POST' }),
      invalidatesTags: (_r, _e, id) => [{ type: 'DigitalProduct', id }, { type: 'DigitalProducts', id: 'LIST' }],
    }),
    getDigitalAnalytics: build.query<DigitalAnalytics, void>({
      query: () => `${DIGITAL_BASE}/analytics/`,
      providesTags: [{ type: 'DigitalProducts', id: 'ANALYTICS' }],
    }),
  }),
});

export const {
  useGetDigitalLimitsQuery,
  useGetDigitalCategoriesQuery,
  useListDigitalProductsQuery,
  useGetDigitalProductQuery,
  useCreateDigitalProductMutation,
  useUpdateDigitalProductMutation,
  useDeleteDigitalProductMutation,
  useGetDigitalStatusQuery,
  useRetryDigitalProcessingMutation,
  usePublishDigitalProductMutation,
  useUnpublishDigitalProductMutation,
  useGetDigitalAnalyticsQuery,
} = digitalApi;

/**
 * Uploads a PDF with progress (RTK Query can't report it). The upload can be cancelled with `signal`;
 * the server checks the file and processes it in the background (poll getDigitalStatus).
 */
export async function uploadDigitalPdf(
  id: number,
  file: File,
  { onProgress, signal, rightsConfirmed }: { onProgress?: (fraction: number) => void; signal?: AbortSignal; rightsConfirmed?: boolean } = {},
): Promise<DigitalVersion> {
  const form = new FormData();
  form.append('file', file);
  if (rightsConfirmed) form.append('rights_confirmed', 'true');
  const res = await clients.main.post<DigitalVersion>(`${DIGITAL_BASE}/${id}/upload/`, form, {
    signal,
    timeout: 0, // big PDFs on slow connections: no client-side timeout, the vendor can cancel
    onUploadProgress: (e) => {
      if (onProgress && e.total) onProgress(Math.min(1, e.loaded / e.total));
    },
  });
  return res.data;
}

/** A page image of the vendor's own product (thumb or sd), as an object URL. The caller revokes it. */
export async function fetchDigitalPageUrl(id: number, page: number, size: 'thumb' | 'sd' = 'thumb'): Promise<string> {
  const res = await clients.main.get<Blob>(`${DIGITAL_BASE}/${id}/pages/${page}/`, { params: { size }, responseType: 'blob' });
  return URL.createObjectURL(res.data);
}

/** "1-3, 7" → valid? Same rules as the server (apps.digital.models.parse_page_spec). */
export function pageSpecError(spec: string): string | null {
  for (const part of spec.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(p);
    if (!m) return `"${p}" is not a page or range.`;
    const start = Number(m[1]);
    const end = Number(m[2] ?? m[1]);
    if (start < 1 || end < start) return `"${p}" is not a valid range.`;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
