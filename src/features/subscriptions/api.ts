import { api } from '@/services/api';
import type { ProductSubscriptionList } from '@/types/api';

export type SubscriptionFilter = 'active' | 'paused' | 'ended' | 'all';

export const subscriptionsApi = api.injectEndpoints({
  endpoints: (build) => ({
    listSubscriptions: build.query<ProductSubscriptionList, { status?: SubscriptionFilter; q?: string; page?: number }>({
      query: ({ status = 'active', q, page = 1 }) => ({ url: '/vendor/dashboard/api/subscriptions/', params: { status, q: q || undefined, page } }),
      providesTags: ['Subscriptions'],
    }),
  }),
});

export const { useListSubscriptionsQuery } = subscriptionsApi;
