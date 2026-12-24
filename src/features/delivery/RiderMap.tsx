import { useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';

type Point = { lat: number; lng: number };

const dot = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8" fill="${color}" stroke="#fff" stroke-width="3"/></svg>`;

/** OpenStreetMap with the rider and where they are heading. Leaflet loads only with this component. */
export default function RiderMap({ rider, destination, headingTo }: { rider: Point; destination: Point | null; headingTo: 'shop' | 'customer' }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef<{ rider?: Marker; dest?: Marker }>({});
  const L = useRef<typeof import('leaflet') | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [lib] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
        if (cancelled || !el.current) return;
        L.current = lib;
        const m = lib.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
        lib.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(m);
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
      markers.current = {};
    };
  }, []);

  useEffect(() => {
    const lib = L.current;
    const m = map.current;
    if (!ready || !lib || !m) return;
    const icon = (color: string) => lib.divIcon({ html: dot(color), className: 'rider-dot', iconSize: [22, 22], iconAnchor: [11, 11] });
    if (!markers.current.rider) markers.current.rider = lib.marker([rider.lat, rider.lng], { icon: icon('#2563eb'), title: 'Rider' }).addTo(m);
    else markers.current.rider.setLatLng([rider.lat, rider.lng]);
    if (destination) {
      const title = headingTo === 'shop' ? 'Your shop' : 'Customer';
      if (!markers.current.dest) markers.current.dest = lib.marker([destination.lat, destination.lng], { icon: icon('#dc2626'), title }).addTo(m);
      else markers.current.dest.setLatLng([destination.lat, destination.lng]);
      m.fitBounds(lib.latLngBounds([rider.lat, rider.lng], [destination.lat, destination.lng]).pad(0.3), { maxZoom: 16 });
    } else {
      m.setView([rider.lat, rider.lng], 15);
    }
  }, [ready, rider.lat, rider.lng, destination?.lat, destination?.lng, headingTo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return null;
  return (
    <div>
      <div ref={el} className="h-48 w-full overflow-hidden rounded" role="img" aria-label={`Map: rider (blue) and ${headingTo === 'shop' ? 'your shop' : 'the customer'} (red)`} />
    </div>
  );
}
