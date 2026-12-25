import { api } from '@/services/api';
import type { ShopCoupon, ShopCouponInput, ShopCouponList, ShopCouponStatus } from '@/types/api';

export interface ShopCouponQuery {
  status?: ShopCouponStatus;
  search?: string;
  page?: number;
}

export const couponsApi = api.injectEndpoints({
  endpoints: (build) => ({
    listCoupons: build.query<ShopCouponList, ShopCouponQuery>({
      query: ({ status, search, page = 1 }) => ({
        url: '/vendor/dashboard/api/coupons/',
        params: { status: status || undefined, search: search || undefined, page },
      }),
      providesTags: ['Coupons'],
    }),
    createCoupon: build.mutation<ShopCoupon, ShopCouponInput>({
      query: (data) => ({ url: '/vendor/dashboard/api/coupons/', method: 'POST', data }),
      invalidatesTags: ['Coupons'],
    }),
    updateCoupon: build.mutation<ShopCoupon, { id: number } & Partial<ShopCouponInput>>({
      query: ({ id, ...data }) => ({ url: `/vendor/dashboard/api/coupons/${id}/`, method: 'PATCH', data }),
      invalidatesTags: ['Coupons'],
    }),
    deleteCoupon: build.mutation<void, number>({
      query: (id) => ({ url: `/vendor/dashboard/api/coupons/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['Coupons'],
    }),
  }),
});

export const { useListCouponsQuery, useCreateCouponMutation, useUpdateCouponMutation, useDeleteCouponMutation } = couponsApi;
