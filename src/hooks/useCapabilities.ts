import { useMemo } from 'react';
import { areasAllow, capabilitiesFor, digitalAllowed, wholesaleCapabilities, type Capability } from '@/features/auth/capabilities';
import { useAppSelector } from './store';

export function useCapabilities() {
  const businessType = useAppSelector((s) => s.auth.business?.businessType ?? null);
  const isPrintShop = useAppSelector((s) => Boolean(s.auth.business?.isPrintShop));
  const sellsDigital = useAppSelector((s) => Boolean(s.auth.business?.digitalProducts));
  const areas = useAppSelector((s) => s.auth.business?.areas);
  const wholesale = useAppSelector((s) => s.auth.business?.wholesale);
  const role = useAppSelector((s) => s.auth.business?.role ?? 'owner');
  return useMemo(() => {
    const caps = capabilitiesFor(businessType, areas);
    if (businessType && isPrintShop && areasAllow(areas, 'printing')) caps.add('printing');
    if (digitalAllowed(businessType, sellsDigital, areas)) caps.add('digital');
    if (businessType) wholesaleCapabilities(wholesale, areas).forEach((c) => caps.add(c));
    return { businessType, caps, role, isOwner: role === 'owner', can: (c: Capability) => caps.has(c) };
  }, [businessType, isPrintShop, sellsDigital, wholesale, areas, role]);
}
