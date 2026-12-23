import { useEffect, useRef, useState } from 'react';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { Button, Field, Input, Spinner, Textarea } from '@/components/ui';
import { LocationMap } from './LocationMap';
import { reverseGeocode, searchPlaces, type Place } from './geocode';
import type { OnboardingDraft } from './draft';

type Place5 = Pick<OnboardingDraft, 'address' | 'city' | 'state' | 'zipCode' | 'latitude' | 'longitude'>;
type Patch = Partial<Place5>;

interface Props {
  /** Onboarding's draft, or the business profile's address editor. */
  draft: Place5;
  errors: Record<string, string>;
  update: (patch: Patch) => void;
  /** Text above the search box; null hides it. */
  intro?: string | null;
}

const SEARCH_DELAY_MS = 450;

/**
 * Where the shop is: search for it, use the phone's location, or tap/drag the pin on the map. Moving the pin fills
 * in the address (the street line only while the vendor hasn't typed their own).
 */
export function LocationStep({ draft, errors, update, intro }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState<string>();
  const addressTyped = useRef(Boolean(draft.address));
  const lookup = useRef<AbortController | null>(null);

  // Search as they type (debounced), places in India only.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        setResults(await searchPlaces(q, ctrl.signal));
      } catch {
        if (!ctrl.signal.aborted) setResults([]);
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const fill = (place: Place) => {
    const patch: Patch = {};
    if (place.address && !addressTyped.current) patch.address = place.address;
    if (place.city) patch.city = place.city;
    if (place.state) patch.state = place.state;
    if (place.zipCode) patch.zipCode = place.zipCode;
    update(patch);
  };

  const pin = async (lat: number, lng: number) => {
    update({ latitude: lat.toFixed(6), longitude: lng.toFixed(6) });
    setNote(undefined);
    lookup.current?.abort();
    const ctrl = new AbortController();
    lookup.current = ctrl;
    try {
      const place = await reverseGeocode(lat, lng, ctrl.signal);
      if (place && !ctrl.signal.aborted) fill(place);
    } catch {
      /* the pin is what matters; the address can be typed */
    }
  };

  const choose = (place: Place) => {
    setResults([]);
    setQuery('');
    update({ latitude: place.lat.toFixed(6), longitude: place.lng.toFixed(6) });
    fill(place);
  };

  const locate = () => {
    if (!navigator.geolocation) return setNote('Location is not available in this browser. Search or tap the map instead.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        void pin(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLocating(false);
        setNote('Location permission was denied. Search for your shop or tap the map instead.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // The address typed below, placed on the map (without changing what they typed).
  const findTyped = async () => {
    const q = [draft.address, draft.city, draft.state, draft.zipCode].filter(Boolean).join(', ');
    if (q.length < 5) return setNote('Enter the address below first.');
    setFinding(true);
    setNote(undefined);
    try {
      const [first] = await searchPlaces(q);
      if (first) update({ latitude: first.lat.toFixed(6), longitude: first.lng.toFixed(6) });
      else setNote("We couldn't find that address. Drag the pin to your shop instead.");
    } catch {
      setNote("We couldn't look up the address. Drag the pin to your shop instead.");
    } finally {
      setFinding(false);
    }
  };

  const lat = draft.latitude ? Number(draft.latitude) : null;
  const lng = draft.longitude ? Number(draft.longitude) : null;

  return (
    <div className="space-y-4">
      {intro !== null && <p className="text-sm text-ink-muted">{intro ?? "Customers nearby find you by this location, so pin the exact spot of your shop's entrance."}</p>}
      <div className="relative">
        <Field label="Search your shop or address" controlId="place-search">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <Input
              id="place-search"
              className="pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Sharma Kirana, Sector 18 Noida"
              autoComplete="off"
              role="combobox"
              aria-expanded={results.length > 0}
              aria-controls="place-results"
            />
            {searching && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                <Spinner className="h-4 w-4" label="Searching" />
              </span>
            )}
          </div>
        </Field>
        {results.length > 0 && (
          <ul id="place-results" role="listbox" aria-label="Places" className="absolute inset-x-0 z-20 mt-1 max-h-64 overflow-auto rounded-md border border-line bg-surface shadow-lg">
            {results.map((r) => (
              <li key={`${r.lat},${r.lng}`} role="option" aria-selected={false}>
                <button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-ink/[0.04]" onClick={() => choose(r)}>
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden />
                  <span>{r.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={locate} loading={locating} leftIcon={<LocateFixed className="h-4 w-4" />}>
          Use my current location
        </Button>
        <Button variant="ghost" size="sm" onClick={findTyped} loading={finding} leftIcon={<MapPin className="h-4 w-4" />}>
          Find the address below on the map
        </Button>
      </div>
      <div>
        <LocationMap lat={lat} lng={lng} onPick={(a, b) => void pin(a, b)} />
        <p className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-ink-subtle">
          <span>Drag the pin or tap the map at the exact spot. The address below fills in automatically.</span>
          <span data-testid="pin-coords">{lat !== null && lng !== null ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'No pin yet'}</span>
        </p>
        {note && <p className="mt-1 text-xs text-amber-700" role="status">{note}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Shop address" error={errors.address} required className="sm:col-span-3" hint="Shop no., building, street, locality">
          <Textarea
            rows={2}
            value={draft.address}
            onChange={(e) => {
              addressTyped.current = e.target.value.trim().length > 0;
              update({ address: e.target.value });
            }}
          />
        </Field>
        <Field label="City" error={errors.city} required>
          <Input value={draft.city} onChange={(e) => update({ city: e.target.value })} />
        </Field>
        <Field label="State" error={errors.state} required>
          <Input value={draft.state} onChange={(e) => update({ state: e.target.value })} />
        </Field>
        <Field label="PIN code" error={errors.zipCode} required>
          <Input inputMode="numeric" maxLength={6} value={draft.zipCode} onChange={(e) => update({ zipCode: e.target.value.replace(/\D/g, '') })} />
        </Field>
      </div>
    </div>
  );
}
