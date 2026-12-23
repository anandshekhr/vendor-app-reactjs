import { api } from '@/services/api';
import type { DocumentFile, DocumentFiles, MyContact, ShopAddress, ShopHoliday, ShopHolidays, ShopCategories, ShopDocumentRecord, ShopOpenAction, ShopOpenStatus, ShopProfile, ShopQrResponse, StoreHour, VendorMe } from '@/types/api';

export const profileApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMe: build.query<VendorMe, void>({
      query: () => '/api/v2/vendors/me/',
      providesTags: ['Me'],
    }),
    getShopProfile: build.query<ShopProfile, void>({
      query: () => '/vendor/dashboard/api/store/profile/',
      providesTags: ['Shop'],
    }),
    updateShopProfile: build.mutation<ShopProfile, Partial<ShopProfile> | FormData>({
      query: (data) => ({ url: '/vendor/dashboard/api/store/profile/', method: 'PATCH', data }),
      invalidatesTags: ['Shop', 'Me', 'OpenStatus'],
    }),
    getOpenStatus: build.query<ShopOpenStatus, void>({
      query: () => '/vendor/dashboard/api/store/open-status/',
      providesTags: ['OpenStatus'],
    }),
    setOpenStatus: build.mutation<ShopOpenStatus, ShopOpenAction>({
      query: (action) => ({ url: '/vendor/dashboard/api/store/open-status/', method: 'POST', data: { action } }),
      invalidatesTags: ['OpenStatus', 'Shop', 'Me'],
    }),
    getShopCategories: build.query<ShopCategories, void>({
      query: () => '/vendor/dashboard/api/store/categories/',
      providesTags: ['ShopCategories'],
    }),
    updateShopCategories: build.mutation<ShopCategories, number[]>({
      query: (ids) => ({ url: '/vendor/dashboard/api/store/categories/', method: 'PUT', data: { category_ids: ids } }),
      invalidatesTags: ['ShopCategories', 'Shop', 'Me'],
    }),
    getDocumentFiles: build.query<DocumentFiles, void>({
      query: () => '/vendor/dashboard/api/store/document-files/',
      providesTags: ['Documents'],
    }),
    uploadDocumentFile: build.mutation<DocumentFile, FormData>({
      query: (data) => ({ url: '/vendor/dashboard/api/store/document-files/', method: 'POST', data }),
      invalidatesTags: ['Documents'],
    }),
    getStoreHours: build.query<StoreHour[], void>({
      query: () => '/vendor/dashboard/api/store/hours/',
      providesTags: ['StoreHours'],
    }),
    updateStoreHours: build.mutation<StoreHour[], Omit<StoreHour, 'day_label'>[]>({
      // The view accepts either a list or {rows}; rows use `day` as the key (vendor_dashboard/api/services.py).
      query: (rows) => ({
        url: '/vendor/dashboard/api/store/hours/',
        method: 'PUT',
        data: rows.map((r) => ({ day: r.day_of_week, opening_time: r.opening_time, closing_time: r.closing_time, is_open: r.is_open })),
      }),
      invalidatesTags: ['StoreHours', 'OpenStatus'],
    }),
    getHolidays: build.query<ShopHolidays, void>({
      query: () => '/vendor/dashboard/api/store/holidays/',
      providesTags: ['Holidays'],
    }),
    addHoliday: build.mutation<ShopHoliday, Omit<ShopHoliday, 'id'>>({
      query: (data) => ({ url: '/vendor/dashboard/api/store/holidays/', method: 'POST', data }),
      invalidatesTags: ['Holidays', 'OpenStatus'],
    }),
    deleteHoliday: build.mutation<void, number>({
      query: (id) => ({ url: `/vendor/dashboard/api/store/holidays/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['Holidays', 'OpenStatus'],
    }),
    getShopAddress: build.query<ShopAddress, void>({
      query: () => '/vendor/dashboard/api/store/location/',
      providesTags: ['ShopAddress'],
    }),
    updateShopAddress: build.mutation<ShopAddress, Partial<Omit<ShopAddress, 'can_edit'>>>({
      query: (data) => ({ url: '/vendor/dashboard/api/store/location/', method: 'PATCH', data }),
      invalidatesTags: ['ShopAddress', 'Me'],
    }),
    getMyContact: build.query<MyContact, void>({
      query: () => '/vendor/dashboard/api/me/contact/',
      providesTags: ['MyContact'],
    }),
    updateMyEmail: build.mutation<MyContact, string>({
      query: (email) => ({ url: '/vendor/dashboard/api/me/contact/', method: 'PATCH', data: { email } }),
      invalidatesTags: ['MyContact', 'Me'],
    }),
    sendPhoneCode: build.mutation<{ detail: string; phone_number: string }, string>({
      query: (phone_number) => ({ url: '/vendor/dashboard/api/me/contact/phone/', method: 'POST', data: { phone_number } }),
    }),
    verifyPhoneCode: build.mutation<MyContact, { phone_number: string; otp: string }>({
      query: (data) => ({ url: '/vendor/dashboard/api/me/contact/phone/verify/', method: 'POST', data }),
      invalidatesTags: ['MyContact', 'Me'],
    }),
    getStoreDocuments: build.query<ShopDocumentRecord | null, void>({
      query: () => '/vendor/dashboard/api/store/documents/',
      providesTags: ['Documents'],
    }),
    updateStoreDocuments: build.mutation<ShopDocumentRecord, Partial<Omit<ShopDocumentRecord, 'id'>>>({
      query: (data) => ({ url: '/vendor/dashboard/api/store/documents/', method: 'PATCH', data }),
      invalidatesTags: ['Documents', 'Me'],
    }),
    /** The shop's QR stickers (stable /qr/r/<code>/ scan URLs managed by api-services qrgenration). */
    getShopQr: build.query<ShopQrResponse, void>({
      query: () => '/vendor/dashboard/api/store/qr/',
      providesTags: ['ShopQr'],
    }),
    createShopQr: build.mutation<ShopQrResponse, { table_number?: string }>({
      query: (data) => ({ url: '/vendor/dashboard/api/store/qr/', method: 'POST', data }),
      invalidatesTags: ['ShopQr'],
    }),
  }),
});

export const {
  useGetMeQuery,
  useGetShopProfileQuery,
  useUpdateShopProfileMutation,
  useGetOpenStatusQuery,
  useSetOpenStatusMutation,
  useGetShopCategoriesQuery,
  useGetDocumentFilesQuery,
  useUploadDocumentFileMutation,
  useUpdateShopCategoriesMutation,
  useGetStoreHoursQuery,
  useUpdateStoreHoursMutation,
  useGetStoreDocumentsQuery,
  useUpdateStoreDocumentsMutation,
  useGetShopQrQuery,
  useCreateShopQrMutation,
  useGetHolidaysQuery,
  useAddHolidayMutation,
  useDeleteHolidayMutation,
  useGetShopAddressQuery,
  useUpdateShopAddressMutation,
  useGetMyContactQuery,
  useUpdateMyEmailMutation,
  useSendPhoneCodeMutation,
  useVerifyPhoneCodeMutation,
} = profileApi;
