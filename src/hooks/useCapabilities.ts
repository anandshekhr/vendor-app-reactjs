import { useMemo } from 'react';
import { areasAllow, capabilitiesFor, type Capability } from '@/features/auth/capabilities';
import { useAppSelector } from './store';

export function useCapabilities() {
  const businessType = useAppSelector((s) => s.auth.business?.businessType ?? null);
  const isPrintShop = useAppSelector((s) => Boolean(s.auth.business?.isPrintShop));
  const areas = useAppSelector((s) => s.auth.business?.areas);
  const role = useAppSelector((s) => s.auth.business?.role ?? 'owner');
  return useMemo(() => {
    const caps = capabilitiesFor(businessType, areas);
    if (businessType && isPrintShop && areasAllow(areas, 'printing')) caps.add('printing');
    return { businessType, caps, role, isOwner: role === 'owner', can: (c: Capability) => caps.has(c) };
  }, [businessType, isPrintShop, areas, role]);
}
