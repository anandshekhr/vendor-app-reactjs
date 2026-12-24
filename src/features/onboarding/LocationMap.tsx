import { useEffect, useRef, useState } from 'react';
import type { LeafletMouseEvent, Map as LeafletMap, Marker } from 'leaflet';

const INDIA = { lat: 22.5, lng: 79.0, zoom: 5 };
const PIN_ZOOM = 17;

const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44" aria-hidden="true">' +
  '<path d="M17 43s15-14.2 15-26A15 15 0 0 0 2 17c0 11.8 15 26 15 26z" fill="#dc2626" stroke="#fff" stroke-width="2"/>' +
  '<circle cx="17" cy="17" r="6" fill="#fff"/></svg>';

interface Props {
  lat: number | null;
  lng: number | null;
  /** The pin was dropped or dragged to a new spot. */
  onPick: (lat: number, lng: number) => void;
}

/**
 * OpenStreetMap with one draggable pin. Tap the map or drag the pin to place it. Leaflet is loaded only when this
 * step is shown, so it isn't part of the portal's main bundle.
 */
export function LocationMap({ lat, lng, onPick }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const leaflet = useRef<typeof import('leaflet') | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [L] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
        if (cancelled || !el.current) return;
        leaflet.current = L;
        const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([INDIA.lat, INDIA.lng], INDIA.zoom);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(m);
        m.on('click', (e: LeafletMouseEvent) => pick.current(e.latlng.lat, e.latlng.lng));
        map.current = m;
        setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, []);

  // Keep the pin where the form says it is.
  useEffect(() => {
    const L = leaflet.current;
    const m = map.current;
    if (!ready || !L || !m) return;
    if (lat === null || lng === null) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const icon = L.divIcon({ html: PIN_SVG, className: 'shop-pin', iconSize: [34, 44], iconAnchor: [17, 43] });
      marker.current = L.marker([lat, lng], { draggable: true, icon, keyboard: true, title: 'Shop location' }).addTo(m);
      marker.current.on('dragend', () => {
        const p = marker.current!.getLatLng();
        pick.current(p.lat, p.lng);
      });
    } else {
      marker.current.setLatLng([lat, lng]);
    }
    if (!m.getBounds().pad(-0.2).contains([lat, lng]) || m.getZoom() < 14) m.setView([lat, lng], Math.max(m.getZoom(), PIN_ZOOM));
  }, [lat, lng, ready]);

  if (failed) {
    return (
      <div className="flex h-64 items-center justify-center rounded-md border border-dashed border-line p-4 text-center text-sm text-ink-muted">
        The map couldn't load. Use your current location or enter the address; we'll place it on the map for you.
      </div>
    );
  }
  return (
    <div
      ref={el}
      className="relative z-0 h-72 w-full overflow-hidden rounded-md border border-line bg-ink/5 sm:h-80"
      role="application"
      aria-label="Map: tap or drag the pin to your shop's entrance"
      data-testid="location-map"
    />
  );
}
