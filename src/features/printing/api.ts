import { api } from '@/services/api';
import { clients } from '@/services/api/client';
import type { Paginated } from '@/services/api/pagination';
import type {
  PrintDocumentLink,
  PrintFulfilmentType,
  PrintOrderDetail,
  PrintOrderListItem,
  PrintOrderStatus,
  PrintOrderSummary,
  PrintRateCard,
  PrintShopSettings,
  PrintStation,
  PrintStationInput,
} from '@/types/api';

const BASE = '/api/v1/print-shop/vendor';

export type PrintBucket = 'new' | 'quotes' | 'in_progress' | 'ready' | 'out' | 'done' | 'closed';

export interface PrintOrderListParams {
  bucket?: PrintBucket | '';
  fulfilment_type?: PrintFulfilmentType | '';
  q?: string;
  page?: number;
}

const orderTags = (id: string) => [
  { type: 'PrintOrder' as const, id },
  { type: 'PrintOrders' as const, id: 'LIST' },
];

/** Vendor actions that take the order id plus an optional body and return the updated order. */
const action = (path: string) => ({
  query: ({ id, ...data }: { id: string } & Record<string, unknown>) => ({ url: `${BASE}/orders/${id}/${path}/`, method: 'POST', data }),
  invalidatesTags: (_r: unknown, _e: unknown, { id }: { id: string }) => orderTags(id),
});

export const printingApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCounterQr: build.query<PrintCounterQr, void>({
      query: () => ({ url: `${BASE}/counter-qr/` }),
      providesTags: ['PrintSettings'],
    }),
    listPrintStations: build.query<PrintStation[], void>({
      query: () => ({ url: `${BASE}/stations/` }),
      providesTags: ['PrintStations'],
    }),
    savePrintStation: build.mutation<PrintStation, Partial<PrintStationInput> & { id?: number }>({
      query: ({ id, ...data }) => (id ? { url: `${BASE}/stations/${id}/`, method: 'PATCH', data } : { url: `${BASE}/stations/`, method: 'POST', data }),
      // Switches (e.g. auto-print) flip at once and roll back if the save fails.
      async onQueryStarted({ id, ...patch }, { dispatch, queryFulfilled }) {
        if (!id) return;
        const undo = dispatch(
          printingApi.util.updateQueryData('listPrintStations', undefined, (draft) => {
            const st = draft.find((x) => x.id === id);
            if (st) Object.assign(st, patch);
          }),
        );
        queryFulfilled.catch(undo.undo);
      },
      invalidatesTags: ['PrintStations'],
    }),
    deletePrintStation: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/stations/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['PrintStations'],
    }),
    /** Newest published print agent build (public); 404 until TheNearByShop publishes one. */
    printAgentRelease: build.query<PrintAgentRelease, void>({
      query: () => ({ url: '/api/v1/print-shop/agent/latest/' }),
    }),
    stationPairingCode: build.mutation<{ pairing_code: string; expires_at: string }, number>({
      query: (id) => ({ url: `${BASE}/stations/${id}/pairing-code/`, method: 'POST' }),
    }),
    unpairPrintStation: build.mutation<PrintStation, number>({
      query: (id) => ({ url: `${BASE}/stations/${id}/unpair/`, method: 'POST' }),
      invalidatesTags: ['PrintStations'],
    }),
    getPrintSettings: build.query<PrintShopSettings, void>({
      query: () => ({ url: `${BASE}/settings/` }),
      providesTags: ['PrintSettings'],
    }),
    updatePrintSettings: build.mutation<PrintShopSettings, Partial<PrintShopSettings>>({
      query: (data) => ({ url: `${BASE}/settings/`, method: 'PATCH', data }),
      invalidatesTags: ['PrintSettings'],
    }),
    listRateCards: build.query<PrintRateCard[], void>({
      query: () => ({ url: `${BASE}/rate-cards/` }),
      transformResponse: (data: unknown) => (Array.isArray(data) ? data : ((data as { results?: PrintRateCard[] })?.results ?? [])),
      providesTags: ['PrintRateCards'],
    }),
    saveRateCard: build.mutation<PrintRateCard, Partial<PrintRateCard>>({
      query: ({ id, ...data }) => (id ? { url: `${BASE}/rate-cards/${id}/`, method: 'PATCH', data } : { url: `${BASE}/rate-cards/`, method: 'POST', data }),
      invalidatesTags: ['PrintRateCards'],
    }),
    deleteRateCard: build.mutation<void, number>({
      query: (id) => ({ url: `${BASE}/rate-cards/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['PrintRateCards'],
    }),

    printSummary: build.query<PrintOrderSummary, void>({
      query: () => ({ url: `${BASE}/orders/summary/` }),
      providesTags: [{ type: 'PrintOrders', id: 'LIST' }],
    }),
    listPrintOrders: build.query<Paginated<PrintOrderListItem>, PrintOrderListParams>({
      query: ({ bucket, fulfilment_type, q, page }) => ({
        url: `${BASE}/orders/`,
        params: { bucket: bucket || undefined, fulfilment_type: fulfilment_type || undefined, q: q || undefined, page },
      }),
      providesTags: [{ type: 'PrintOrders', id: 'LIST' }],
    }),
    getPrintOrder: build.query<PrintOrderDetail, string>({
      query: (id) => ({ url: `${BASE}/orders/${id}/` }),
      providesTags: (_r, _e, id) => [{ type: 'PrintOrder', id }],
    }),

    acceptPrintOrder: build.mutation<PrintOrderDetail, { id: string }>(action('accept')),
    rejectPrintOrder: build.mutation<PrintOrderDetail, { id: string; reason: string }>(action('reject')),
    quotePrintOrder: build.mutation<PrintOrderDetail, { id: string; quoted_amount: string; details?: string; estimated_completion_minutes?: number | null }>(action('quote')),
    requestPrintClarification: build.mutation<PrintOrderDetail, { id: string; message: string }>(action('request-clarification')),
    setPrintStatus: build.mutation<PrintOrderDetail, { id: string; status: PrintOrderStatus; note?: string }>(action('status')),
    markPrintReady: build.mutation<PrintOrderDetail, { id: string }>(action('ready')),
    requestPrintDelivery: build.mutation<PrintOrderDetail, { id: string }>(action('request-delivery')),
    verifyPrintPickup: build.mutation<PrintOrderDetail, { id: string; code?: string; qr_payload?: string }>(action('verify-pickup')),
    handOverPrintOrder: build.mutation<PrintOrderDetail, { id: string; cash_collected?: boolean }>(action('hand-over')),
    cancelPrintOrder: build.mutation<PrintOrderDetail, { id: string; reason: string }>(action('cancel')),
    printJobAction: build.mutation<PrintOrderDetail, { id: string; jobId: number; action: 'printed' | 'failed' | 'reprint'; printer_name?: string; error?: string; reason?: string }>({
      query: ({ id, jobId, action: jobAction, ...data }) => ({ url: `${BASE}/orders/${id}/jobs/${jobId}/${jobAction}/`, method: 'POST', data }),
      invalidatesTags: (_r, _e, { id }) => orderTags(id),
    }),
    /** Counter mode: verify a pickup by code or QR without opening the order first. */
    verifyAnyPickup: build.mutation<PrintOrderDetail, { code?: string; qr_payload?: string }>({
      query: (data) => ({ url: `${BASE}/orders/verify-pickup/`, method: 'POST', data }),
      invalidatesTags: (r) => (r ? orderTags(r.id) : [{ type: 'PrintOrders', id: 'LIST' }]),
    }),
    printDocumentLink: build.mutation<PrintDocumentLink, { id: string; fileId: number; disposition: 'inline' | 'attachment' }>({
      query: ({ id, fileId, disposition }) => ({ url: `${BASE}/orders/${id}/files/${fileId}/link/`, method: 'POST', data: { disposition } }),
    }),
  }),
});

/** The shop's counter QR: customers who scan it at the shop order from the web app and may pay in cash. */
export interface PrintCounterQr {
  url: string;
  accepts_cash: boolean;
  png_url: string;
  poster_url: string;
}

/** The counter QR as a PNG image or an A5 poster PDF, fetched with the vendor's login. */
export async function fetchCounterQr(kind: 'png' | 'pdf'): Promise<Blob> {
  const res = await clients.main.get<Blob>(`${BASE}/counter-qr/`, { params: { download: kind }, responseType: 'blob' });
  return res.data;
}

/** An order sheet PDF (cover, back or both), fetched with the vendor's login. */
export async function fetchOrderSheet(url: string): Promise<Blob> {
  const res = await clients.main.get<Blob>(url, { responseType: 'blob', headers: { Accept: 'application/pdf' } });
  return res.data;
}

export interface PrintAgentRelease {
  version: string;
  size: number;
  sha256: string;
  uploaded_at: string;
  download_url: string;
}

export const {
  useGetCounterQrQuery,
  usePrintAgentReleaseQuery,
  useListPrintStationsQuery,
  useSavePrintStationMutation,
  useDeletePrintStationMutation,
  useStationPairingCodeMutation,
  useUnpairPrintStationMutation,
  useGetPrintSettingsQuery,
  useUpdatePrintSettingsMutation,
  useListRateCardsQuery,
  useSaveRateCardMutation,
  useDeleteRateCardMutation,
  usePrintSummaryQuery,
  useListPrintOrdersQuery,
  useGetPrintOrderQuery,
  useAcceptPrintOrderMutation,
  useRejectPrintOrderMutation,
  useQuotePrintOrderMutation,
  useRequestPrintClarificationMutation,
  useSetPrintStatusMutation,
  useMarkPrintReadyMutation,
  useRequestPrintDeliveryMutation,
  useVerifyPrintPickupMutation,
  useHandOverPrintOrderMutation,
  useCancelPrintOrderMutation,
  usePrintJobActionMutation,
  useVerifyAnyPickupMutation,
  usePrintDocumentLinkMutation,
} = printingApi;
