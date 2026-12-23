import { lazy, Suspense } from 'react';
import { MapPin, Navigation } from 'lucide-react';
import { Badge } from '@/components/ui';
import { formatRelative } from '@/utils/format';
import type { DeliverySummary } from '@/types/api';

const RiderMap = lazy(() => import('./RiderMap'));

const FRESHNESS: Record<string, { label: string; tone: 'success' | 'neutral' | 'warning' }> = {
  live: { label: 'Live', tone: 'success' },
  recent: { label: 'A minute ago', tone: 'neutral' },
  stale: { label: 'Not updated recently', tone: 'warning' },
  expired: { label: 'Location too old', tone: 'warning' },
  unavailable: { label: 'No location yet', tone: 'neutral' },
};

/** Where the rider is and when they arrive: at the shop before pickup, at the customer after. */
export function RiderTracking({ delivery, showMap = false }: { delivery: DeliverySummary; showMap?: boolean }) {
  const loc = delivery.location;
  if (!loc) return null;
  const where = loc.heading_to === 'shop' ? 'your shop' : 'the customer';
  const fresh = FRESHNESS[loc.freshness] ?? FRESHNESS.unavailable;
  const eta = delivery.eta;
  return (
    <div className="space-y-2 rounded-md bg-ink/[0.03] p-2 text-sm" aria-label="Rider location">
      <div className="flex flex-wrap items-center gap-2">
        <Navigation className="h-4 w-4 text-ink-subtle" aria-hidden />
        <span className="font-medium">
          Heading to {where}
          {eta && ` · about ${eta.minutes} min`}
        </span>
        {eta && <span className="text-ink-muted">({Number(eta.distance_km).toFixed(1)} km)</span>}
        <Badge tone={fresh.tone} className="ml-auto">
          {fresh.label}
        </Badge>
      </div>
      {loc.updated_at && (
        <p className="text-xs text-ink-muted">
          <MapPin className="mr-1 inline h-3 w-3" aria-hidden />
          Position from {formatRelative(loc.updated_at)}
          {!eta && loc.available && ' · arrival time not available right now'}
        </p>
      )}
      {showMap && loc.available && loc.lat !== undefined && loc.lng !== undefined && (
        <Suspense fallback={<div className="h-48 rounded bg-ink/5" />}>
          <RiderMap rider={{ lat: loc.lat, lng: loc.lng }} destination={loc.destination} headingTo={loc.heading_to} />
        </Suspense>
      )}
    </div>
  );
}
