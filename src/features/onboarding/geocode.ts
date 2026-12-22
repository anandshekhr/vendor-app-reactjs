/**
 * Address search and reverse geocoding for the registration map, with OpenStreetMap's Nominatim (no key, as the
 * old registration page used). Only called on a person's action (typing a search, moving the pin), well within
 * Nominatim's usage policy.
 */
const NOMINATIM = 'https://nominatim.openstreetmap.org';

export interface Place {
  label: string;
  lat: number;
  lng: number;
  address: string;
  city: string;
  state: string;
  zipCode: string;
}

interface NominatimAddress {
  house_number?: string;
  building?: string;
  shop?: string;
  amenity?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
}

interface NominatimResult {
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
  address?: NominatimAddress;
}

export function toPlace(r: NominatimResult): Place {
  const a = r.address ?? {};
  const city = a.city || a.town || a.municipality || a.village || a.state_district || a.county || '';
  const line = [a.shop || a.amenity || a.building || r.name, a.house_number, a.road, a.neighbourhood || a.quarter, a.suburb]
    .filter((p, i, all): p is string => Boolean(p) && all.indexOf(p) === i)
    .join(', ');
  const zip = (a.postcode ?? '').replace(/\s/g, '');
  return {
    label: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
    address: line || r.display_name.split(',').slice(0, 3).join(',').trim(),
    city,
    state: a.state ?? '',
    zipCode: /^\d{6}$/.test(zip) ? zip : '',
  };
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const url = `${NOMINATIM}${path}?${new URLSearchParams({ format: 'json', addressdetails: '1', 'accept-language': 'en', ...params })}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) throw new Error(`Address lookup failed (${res.status})`);
  return (await res.json()) as T;
}

/** Up to five places in India matching what was typed. */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const results = await get<NominatimResult[]>('/search', { q, countrycodes: 'in', limit: '5' }, signal);
  return results.map(toPlace).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

/** The address at a point, or null when there's none. */
export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<Place | null> {
  const r = await get<NominatimResult | { error: string }>('/reverse', { lat: String(lat), lon: String(lng), zoom: '18' }, signal);
  return 'error' in r ? null : { ...toPlace(r), lat, lng };
}

export function mapsLink(lat: string | number, lng: string | number): string {
  return `https://www.google.com/maps/search/?api=1&query=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
}
