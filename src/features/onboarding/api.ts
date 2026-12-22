import { api } from '@/services/api';
import type { Paginated } from '@/services/api/pagination';
import type { ApplicantApplication, OnboardingCategory, StarterCatalogItem, StarterProductInput, VendorApplication } from '@/types/api';

export const onboardingApi = api.injectEndpoints({
  endpoints: (build) => ({
    getOnboardingCategories: build.query<OnboardingCategory[], void>({
      query: () => ({ url: '/api/vendor-onboarding/categories/', params: { page_size: 100 }, skipAuth: true }),
      transformResponse: (data: unknown) => (Array.isArray(data) ? data : ((data as { results?: OnboardingCategory[] })?.results ?? [])),
    }),
    sendOnboardingOtp: build.mutation<void, { phone: string; attribution_token?: string }>({
      // Older servers echo the OTP in this response (API_MAPPING S-1). The body is deliberately discarded so the code
      // is never stored in state or rendered.
      // attribution_token: the BDE referral, so the BDE funnel counts this sign-up as started.
      query: (data) => ({ url: '/api/vendor-onboarding/send-otp/', method: 'POST', data, skipAuth: true }),
      transformResponse: () => undefined,
    }),
    verifyOnboardingOtp: build.mutation<{ verified: boolean }, { phone: string; otp: string; attribution_token?: string }>({
      query: (data) => ({ url: '/api/vendor-onboarding/verify-otp/', method: 'POST', data, skipAuth: true }),
    }),
    submitApplication: build.mutation<VendorApplication, FormData>({
      query: (data) => ({ url: '/api/vendor-onboarding/applications/', method: 'POST', data, skipAuth: true }),
    }),
    listStarterCatalog: build.query<Paginated<StarterCatalogItem>, { search?: string; categories?: number[]; page?: number }>({
      query: ({ search, categories, page }) => ({
        url: '/api/vendor-onboarding/master-products/',
        params: { search: search || undefined, category: categories?.length ? categories.join(',') : undefined, page, page_size: 24 },
        skipAuth: true,
      }),
    }),
    lookupApplications: build.mutation<{ applications: ApplicantApplication[] }, { phone: string; otp: string }>({
      query: (data) => ({ url: '/api/vendor-onboarding/applications/status/', method: 'POST', data, skipAuth: true }),
    }),
    saveStarterProducts: build.mutation<ApplicantApplication, { id: number; token: string; items: StarterProductInput[] }>({
      query: ({ id, ...data }) => ({ url: `/api/vendor-onboarding/applications/${id}/products/`, method: 'PUT', data, skipAuth: true }),
    }),
  }),
});

export const {
  useGetOnboardingCategoriesQuery,
  useSendOnboardingOtpMutation,
  useVerifyOnboardingOtpMutation,
  useSubmitApplicationMutation,
  useListStarterCatalogQuery,
  useLookupApplicationsMutation,
  useSaveStarterProductsMutation,
} = onboardingApi;
