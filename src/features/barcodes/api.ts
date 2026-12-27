/**
 * Barcodes and labels for the shop's own products (api-services apps.barcodes, /api/v2/vendors/barcodes/).
 *
 * Manufacturer barcodes come from the master catalogue and are read-only here; the shop adds its own (generated
 * TNBS… Code 128, or a store-specific code). Label files (PDF / PNG / SVG) are drawn on the server, so the preview,
 * the download and what reaches the printer are the same file. Printing never changes stock.
 */
import { api } from '@/services/api';
import { clients } from '@/services/api/client';
import { normalizePage, type Paginated } from '@/services/api/pagination';
import type { ApiError } from '@/services/api/errors';
import type {
  BarcodeCode,
  BarcodeJob,
  BarcodeLookup,
  BarcodeProduct,
  BarcodeSettings,
  BarcodeSummary,
  BarcodeValidation,
  LabelConfig,
  LabelItem,
  LabelLayout,
  LabelTemplates,
  PrintHistoryDetail,
  PrintHistoryRow,
  SavedTemplate,
} from './types';

const BASE = '/api/v2/vendors/barcodes';

export type ProductStatusFilter = 'all' | 'manufacturer' | 'vendor' | 'both' | 'missing' | 'conflict';

export const barcodesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getBarcodeSummary: build.query<BarcodeSummary, void>({
      query: () => `${BASE}/summary/`,
      providesTags: ['Barcodes'],
    }),
    listBarcodeProducts: build.query<Paginated<BarcodeProduct>, { search?: string; status?: ProductStatusFilter; page?: number; pageSize?: number; ordering?: string; ids?: number[] }>({
      query: ({ search, status = 'all', page = 1, pageSize = 20, ordering, ids }) => ({
        url: `${BASE}/products/`,
        params: { q: search, status, page, page_size: pageSize, ordering, ids: ids?.length ? ids.join(',') : undefined },
      }),
      transformResponse: (data: unknown) => normalizePage<BarcodeProduct>(data),
      providesTags: ['Barcodes'],
    }),
    getBarcodeProduct: build.query<BarcodeProduct, number>({
      query: (id) => `${BASE}/products/${id}/`,
      providesTags: ['Barcodes'],
    }),
    generateBarcode: build.mutation<BarcodeCode, { productId: number; regenerate?: boolean; confirm?: boolean }>({
      query: ({ productId, regenerate, confirm }) => ({ url: `${BASE}/products/${productId}/generate/`, method: 'POST', data: { regenerate, confirm } }),
      invalidatesTags: ['Barcodes', { type: 'Products', id: 'LIST' }],
    }),
    bulkGenerate: build.mutation<
      { generated: (BarcodeCode & { product_id: number; product_name: string })[]; skipped: number; job: BarcodeJob | null },
      { product_ids?: number[]; all_missing?: boolean; regenerate?: boolean }
    >({
      query: (data) => ({ url: `${BASE}/generate/`, method: 'POST', data }),
      invalidatesTags: ['Barcodes', { type: 'Products', id: 'LIST' }],
    }),
    getBarcodeJob: build.query<BarcodeJob, number>({
      query: (id) => `${BASE}/jobs/${id}/`,
    }),
    assignBarcode: build.mutation<BarcodeCode, { productId: number; value: string; format?: string; primary?: boolean }>({
      query: ({ productId, ...data }) => ({ url: `${BASE}/products/${productId}/assign/`, method: 'POST', data }),
      invalidatesTags: ['Barcodes', { type: 'Products', id: 'LIST' }],
    }),
    setBarcodePreference: build.mutation<{ preferred: string }, { productId: number; preferred: 'manufacturer' | 'vendor' }>({
      query: ({ productId, preferred }) => ({ url: `${BASE}/products/${productId}/preference/`, method: 'POST', data: { preferred } }),
      invalidatesTags: ['Barcodes'],
    }),
    removeVendorBarcode: build.mutation<{ ok: true }, number>({
      query: (id) => ({ url: `${BASE}/codes/${id}/deactivate/`, method: 'POST', data: { confirm: true } }),
      invalidatesTags: ['Barcodes', { type: 'Products', id: 'LIST' }],
    }),
    makeVendorBarcodePrimary: build.mutation<BarcodeCode, number>({
      query: (id) => ({ url: `${BASE}/codes/${id}/make-primary/`, method: 'POST' }),
      invalidatesTags: ['Barcodes'],
    }),
    validateBarcode: build.mutation<BarcodeValidation, { value: string; format?: string; product_id?: number }>({
      query: (data) => ({ url: `${BASE}/validate/`, method: 'POST', data }),
    }),
    lookupBarcode: build.query<BarcodeLookup, string>({
      query: (code) => ({ url: `${BASE}/lookup/`, params: { code } }),
    }),
    getBarcodeConflicts: build.query<
      { vendor_vs_manufacturer: { barcode_id: number; value: string; product: { product_id: number; product_name: string; sku: string }; manufacturer_product: { product_id: number; product_name: string; sku: string } | null }[]; duplicate_listings: { product_id: number; product_name: string; sku: string; master_product_id: number }[] },
      void
    >({
      query: () => `${BASE}/conflicts/`,
      providesTags: ['Barcodes'],
    }),
    getBarcodeSvg: build.query<{ svg: string }, { value: string; format?: string }>({
      query: ({ value, format }) => ({ url: `${BASE}/image/`, params: { value, format } }),
      keepUnusedDataFor: 600,
    }),
    getLabelLayout: build.query<LabelLayout, { config: LabelConfig; items?: LabelItem[] }>({
      query: (data) => ({ url: `${BASE}/labels/layout/`, method: 'POST', data }),
    }),
    listPrintHistory: build.query<Paginated<PrintHistoryRow>, { page?: number; status?: string; search?: string }>({
      query: ({ page = 1, status, search }) => ({ url: `${BASE}/history/`, params: { page, status, q: search } }),
      transformResponse: (data: unknown) => normalizePage<PrintHistoryRow>(data),
      providesTags: ['BarcodeHistory'],
    }),
    getPrintHistory: build.query<PrintHistoryDetail, number>({
      query: (id) => `${BASE}/history/${id}/`,
      providesTags: ['BarcodeHistory'],
    }),
    confirmPrinted: build.mutation<PrintHistoryRow & { next_position: number; sheet_signature: string }, { id: number; remember_position?: boolean }>({
      query: ({ id, remember_position = true }) => ({ url: `${BASE}/history/${id}/confirm/`, method: 'POST', data: { remember_position } }),
      invalidatesTags: ['BarcodeHistory', 'BarcodeSettings', 'Barcodes'],
    }),
    getLabelTemplates: build.query<LabelTemplates, void>({
      query: () => `${BASE}/templates/`,
      providesTags: ['BarcodeTemplates'],
      keepUnusedDataFor: 600,
    }),
    saveLabelTemplate: build.mutation<SavedTemplate, { id?: number; name?: string; config?: Partial<LabelConfig> }>({
      query: ({ id, ...data }) => ({ url: id ? `${BASE}/templates/${id}/` : `${BASE}/templates/`, method: id ? 'PATCH' : 'POST', data }),
      invalidatesTags: ['BarcodeTemplates'],
    }),
    deleteLabelTemplate: build.mutation<null, number>({
      query: (id) => ({ url: `${BASE}/templates/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['BarcodeTemplates'],
    }),
    getBarcodeSettings: build.query<BarcodeSettings, void>({
      query: () => `${BASE}/settings/`,
      providesTags: ['BarcodeSettings'],
    }),
    updateBarcodeSettings: build.mutation<BarcodeSettings, Partial<Pick<BarcodeSettings, 'auto_generate' | 'default_config' | 'next_position' | 'sheet_signature'>>>({
      query: (data) => ({ url: `${BASE}/settings/`, method: 'PATCH', data }),
      invalidatesTags: ['BarcodeSettings', 'Barcodes'],
    }),
  }),
});

export const {
  useGetBarcodeSummaryQuery,
  useListBarcodeProductsQuery,
  useGetBarcodeProductQuery,
  useGenerateBarcodeMutation,
  useBulkGenerateMutation,
  useGetBarcodeJobQuery,
  useAssignBarcodeMutation,
  useSetBarcodePreferenceMutation,
  useRemoveVendorBarcodeMutation,
  useMakeVendorBarcodePrimaryMutation,
  useValidateBarcodeMutation,
  useLazyLookupBarcodeQuery,
  useGetBarcodeConflictsQuery,
  useGetBarcodeSvgQuery,
  useGetLabelLayoutQuery,
  useListPrintHistoryQuery,
  useGetPrintHistoryQuery,
  useConfirmPrintedMutation,
  useGetLabelTemplatesQuery,
  useSaveLabelTemplateMutation,
  useDeleteLabelTemplateMutation,
  useGetBarcodeSettingsQuery,
  useUpdateBarcodeSettingsMutation,
} = barcodesApi;

export interface LabelFile {
  blob: Blob;
  filename: string;
  pages: number;
  labels: number;
  warnings: string[];
  jobId: number | null;
}

async function errorFromBlob(error: unknown): Promise<ApiError> {
  const e = error as { response?: { status?: number; data?: unknown } };
  let message = 'The labels could not be made.';
  const data = e.response?.data;
  if (data instanceof Blob) {
    try {
      const body = JSON.parse(await data.text()) as { detail?: string };
      if (body.detail) message = body.detail;
    } catch {
      /* not JSON */
    }
  }
  return { status: e.response?.status ?? null, message, fieldErrors: {}, isNetworkError: !e.response, isAmbiguous: false };
}

/** The label file, drawn on the server. `preview` records nothing; `render` adds a print history entry. */
export async function fetchLabels(kind: 'preview' | 'render', body: { config: LabelConfig; items: LabelItem[]; output?: 'pdf' | 'png' | 'svg'; template_name?: string }): Promise<LabelFile> {
  try {
    const res = await clients.main.post<Blob>(`${BASE}/labels/${kind}/`, body, { responseType: 'blob' });
    const h = res.headers as Record<string, string | undefined>;
    const disposition = h['content-disposition'] ?? '';
    const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `labels.${body.output ?? 'pdf'}`;
    return {
      blob: res.data,
      filename,
      pages: Number(h['x-label-pages'] ?? 0),
      labels: Number(h['x-label-count'] ?? 0),
      warnings: (h['x-label-warnings'] ?? '').split(' | ').filter(Boolean),
      jobId: h['x-print-job-id'] ? Number(h['x-print-job-id']) : null,
    };
  } catch (error) {
    throw await errorFromBlob(error);
  }
}

export async function downloadBarcodeCsv(status: ProductStatusFilter, search?: string): Promise<Blob> {
  const res = await clients.main.get<Blob>(`${BASE}/export.csv`, { params: { status, q: search || undefined }, responseType: 'blob' });
  return res.data;
}
