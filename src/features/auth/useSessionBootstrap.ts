import { useEffect } from 'react';
import { profileApi } from '@/features/profile/api';
import { printingApi } from '@/features/printing/api';
import { digitalApi } from '@/features/digital/api';
import { wholesaleApi } from '@/features/wholesale/api';
import { teamApi } from '@/features/team/api';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { isApiError } from '@/services/api/errors';
import { businessLoaded, offlineSessionResumed, signedOut } from './authSlice';
import { businessTypeFromShop } from './capabilities';

/**
 * Resolves the vendor's shop and business type after login or on reload. When the network is unavailable and a
 * cached business snapshot exists, the session resumes in offline mode (so the POS keeps working).
 */
export function useSessionBootstrap() {
  const dispatch = useAppDispatch();
  const status = useAppSelector((s) => s.auth.status);
  const cached = useAppSelector((s) => s.auth.business);
  const phone = useAppSelector((s) => s.auth.phone);

  useEffect(() => {
    if (status !== 'checking') return;
    let cancelled = false;
    (async () => {
      const shopReq = dispatch(profileApi.endpoints.getShopProfile.initiate(undefined, { forceRefetch: true }));
      const meReq = dispatch(profileApi.endpoints.getMe.initiate(undefined, { forceRefetch: true }));
      // Only print shops have print settings (403 otherwise). Never blocks sign-in.
      const printReq = dispatch(printingApi.endpoints.getPrintSettings.initiate(undefined, { forceRefetch: true }));
      // Role and areas for team members. A server without vendor teams answers 404: the login is the owner.
      // Digital products: 404 while the feature is off on the server, 403 for staff. Never blocks sign-in.
      const digitalReq = dispatch(digitalApi.endpoints.getDigitalLimits.initiate(undefined, { forceRefetch: true }));
      // Wholesale: 404 while off on the server, 403 for staff. Never blocks sign-in.
      const wholesaleReq = dispatch(wholesaleApi.endpoints.getWholesaleStatus.initiate(undefined, { forceRefetch: true }));
      const teamReq = dispatch(teamApi.endpoints.getTeamMe.initiate(undefined, { forceRefetch: true }));
      try {
        const [shop, me, team] = await Promise.all([
          shopReq.unwrap(),
          meReq.unwrap(),
          teamReq.unwrap().catch((err) => {
            if (isApiError(err) && err.status === 404) return null;
            throw err;
          }),
        ]);
        const isPrintShop = await printReq.unwrap().then(
          () => true,
          (err) => (isApiError(err) && err.isNetworkError ? Boolean(cached?.isPrintShop) : false),
        );
        const digitalProducts = await digitalReq.unwrap().then(
          () => true,
          (err) => (isApiError(err) && err.isNetworkError ? Boolean(cached?.digitalProducts) : false),
        );
        const wholesale = await wholesaleReq.unwrap().then(
          (w) => ({ canSell: w.can_sell, canBuy: w.can_buy, status: w.seller?.status ?? null }),
          (err) => (isApiError(err) && err.isNetworkError ? cached?.wholesale : undefined),
        );
        if (cancelled) return;
        const type = businessTypeFromShop(shop);
        const loc = me.shop?.location;
        const doc = me.shop?.documents?.[0];
        dispatch(
          businessLoaded({
            shopId: shop.id,
            shopName: shop.name,
            businessName: me.business_name || shop.name,
            businessType: type ?? 'product',
            address: me.shop?.address ?? '',
            phone: me.user?.phone_number || phone,
            gstin: doc?.gstin ?? '',
            isVerified: Boolean(me.is_verified),
            latitude: loc?.latitude != null ? Number(loc.latitude) : null,
            longitude: loc?.longitude != null ? Number(loc.longitude) : null,
            isPrintShop,
            digitalProducts,
            wholesale,
            role: team?.role ?? 'owner',
            roleLabel: team?.role_label ?? 'Owner',
            areas: team && team.role !== 'owner' ? team.areas : undefined,
            cachedAt: Date.now(),
          }),
        );
      } catch (error) {
        if (cancelled) return;
        if (isApiError(error) && error.isNetworkError && cached) {
          dispatch(offlineSessionResumed());
        } else if (isApiError(error) && error.status === 403) {
          // A team member whose access was paused or removed also lands here.
          dispatch(signedOut('This login has no access to an active shop. Complete onboarding, or ask the shop owner if you are on their team.'));
        } else if (isApiError(error) && error.status === 401) {
          dispatch(signedOut('Your session has expired. Please sign in again.'));
        } else if (cached) {
          dispatch(offlineSessionResumed());
        } else {
          dispatch(signedOut(isApiError(error) ? error.message : 'Could not load your vendor profile.'));
        }
      } finally {
        shopReq.unsubscribe();
        meReq.unsubscribe();
        printReq.unsubscribe();
        digitalReq.unsubscribe();
        wholesaleReq.unsubscribe();
        teamReq.unsubscribe();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, dispatch, cached, phone]);
}
