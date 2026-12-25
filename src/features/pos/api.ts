import { api } from '@/services/api';
import type { OrderDetail, PosCheckoutRequest, PosProduct, PosReceiptWhatsAppRequest, PosReceiptWhatsAppResponse, PosRefundRequest, PosTab, PosTabCreateRequest, PosTabDetail, PosTabSettleRequest, PosTabStatus, VendorOrderFull } from '@/types/api';

// POS is served by api-services (/api/v2/vendors/pos/*). `target: 'vendor'` resolves to the same origin unless
// VITE_VENDOR_API_BASE_URL points it at a separate deployment.

export const posApi = api.injectEndpoints({
  endpoints: (build) => ({
    posLookupBarcode: build.query<PosProduct, string>({
      query: (barcode) => ({ url: '/api/v2/vendors/pos/lookup/', params: { barcode }, target: 'vendor' }),
    }),
    posSearch: build.query<PosProduct[], string>({
      query: (q) => ({ url: '/api/v2/vendors/pos/lookup/', params: { q }, target: 'vendor' }),
    }),
    posCheckout: build.mutation<VendorOrderFull, { request: PosCheckoutRequest; idempotencyKey: string }>({
      query: ({ request, idempotencyKey }) => ({
        url: '/api/v2/vendors/pos/checkout/',
        method: 'POST',
        data: request,
        target: 'vendor',
        // The server dedupes by this key: a retry returns the original sale instead of selling twice.
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
      invalidatesTags: (_r, _e, { request }) => [
        'Stock',
        'StockMovements',
        'Dashboard',
        { type: 'Products', id: 'LIST' },
        { type: 'PosSales', id: 'LIST' },
        ...(request.tab_id ? [{ type: 'PosTabs' as const, id: 'LIST' }, { type: 'PosTabs' as const, id: request.tab_id }] : []),
      ],
    }),
    /** Mark a sale recorded as payment pending as paid. */
    posConfirmPayment: build.mutation<VendorOrderFull, { orderId: number; paymentReference?: string }>({
      query: ({ orderId, paymentReference }) => ({
        url: `/api/v2/vendors/pos/orders/${orderId}/payment/`,
        method: 'POST',
        data: { payment_reference: paymentReference ?? '' },
        target: 'vendor',
      }),
      invalidatesTags: (_r, _e, { orderId }) => [{ type: 'PosSales', id: 'LIST' }, { type: 'Order', id: orderId }, 'Dashboard'],
    }),
    /** Cancel a POS sale, or refund some of its items. Owner and managers only. */
    posRefund: build.mutation<OrderDetail, { orderId: number; request: PosRefundRequest; idempotencyKey: string }>({
      query: ({ orderId, request, idempotencyKey }) => ({
        url: `/api/v2/vendors/pos/orders/${orderId}/refund/`,
        method: 'POST',
        data: request,
        target: 'vendor',
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
      invalidatesTags: (_r, _e, { orderId }) => [
        { type: 'PosSales', id: 'LIST' },
        { type: 'Order', id: orderId },
        'Dashboard',
        'Stock',
        'StockMovements',
        { type: 'Products', id: 'LIST' },
      ],
    }),
    /** WhatsApp the customer the link to this sale's receipt (fills in a name/number given here). Once a minute at most. */
    posSendReceipt: build.mutation<PosReceiptWhatsAppResponse, { orderId: number } & PosReceiptWhatsAppRequest>({
      query: ({ orderId, ...data }) => ({ url: `/api/v2/vendors/pos/orders/${orderId}/receipt/whatsapp/`, method: 'POST', data, target: 'vendor' }),
      invalidatesTags: (_r, _e, { orderId }) => [{ type: 'Order', id: orderId }, { type: 'PosSales', id: 'LIST' }],
    }),
    /** Tabs: a running bill per table or customer, settled (paid) once at the end. Open tabs by default. */
    posTabs: build.query<PosTab[], PosTabStatus | void>({
      query: (status) => ({ url: '/api/v2/vendors/pos/tabs/', params: { status: status || 'open' }, target: 'vendor' }),
      providesTags: (r) => [{ type: 'PosTabs', id: 'LIST' }, ...(r ?? []).map((t) => ({ type: 'PosTabs' as const, id: t.id }))],
    }),
    posTab: build.query<PosTabDetail, number>({
      query: (id) => ({ url: `/api/v2/vendors/pos/tabs/${id}/`, target: 'vendor' }),
      providesTags: (_r, _e, id) => [{ type: 'PosTabs', id }],
    }),
    /** 409 with `{code: 'tab_exists', tab_id}` when that table/customer already has an open tab. */
    posOpenTab: build.mutation<PosTabDetail, PosTabCreateRequest>({
      query: (data) => ({ url: '/api/v2/vendors/pos/tabs/', method: 'POST', data, target: 'vendor' }),
      invalidatesTags: [{ type: 'PosTabs', id: 'LIST' }],
    }),
    posSettleTab: build.mutation<PosTabDetail, { id: number } & PosTabSettleRequest>({
      query: ({ id, ...data }) => ({ url: `/api/v2/vendors/pos/tabs/${id}/settle/`, method: 'POST', data, target: 'vendor' }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'PosTabs', id: 'LIST' }, { type: 'PosTabs', id }, { type: 'PosSales', id: 'LIST' }, 'Dashboard'],
    }),
    /** Only an empty tab can be cancelled. */
    posCancelTab: build.mutation<PosTabDetail, number>({
      query: (id) => ({ url: `/api/v2/vendors/pos/tabs/${id}/cancel/`, method: 'POST', target: 'vendor' }),
      invalidatesTags: (_r, _e, id) => [{ type: 'PosTabs', id: 'LIST' }, { type: 'PosTabs', id }],
    }),
  }),
});

export const { usePosTabsQuery, usePosTabQuery, usePosOpenTabMutation, usePosSettleTabMutation, usePosCancelTabMutation, usePosRefundMutation, usePosSendReceiptMutation } = posApi;

export const { useLazyPosLookupBarcodeQuery, usePosSearchQuery, usePosCheckoutMutation, usePosConfirmPaymentMutation } = posApi;
