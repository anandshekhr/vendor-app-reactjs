import { afterEach, describe, expect, it } from 'vitest';
import { buildApplicationFormData, validateStep, type OnboardingDraft } from './draft';
import { mapsLink, toPlace } from './geocode';
import { clearReferral, referralToken, rememberReferral } from './referral';

const draft = (over: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  phone: '9812345678',
  otp: '',
  phoneVerified: true,
  vendorName: 'Ravi Kumar',
  email: 'ravi@example.com',
  businessName: 'Ravi Stores',
  businessType: 'product',
  categoryIds: [10],
  address: '12 MG Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  zipCode: '560001',
  latitude: '',
  longitude: '',
  gstTaxId: '',
  bankHolder: '',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  upiId: '',
  shopHours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, start_time: '09:00', end_time: '21:00', open: d < 6 })),
  logo: null,
  coverImage: null,
  employees: [],
  files: { business_license_files: [], id_proof_files: [], bank_detail_files: [], supporting_files: [] },
  acceptTerms: true,
  ...over,
});

describe('storefront step', () => {
  it('needs at least one open day, for product sellers too', () => {
    const closed = draft({ shopHours: draft().shopHours.map((h) => ({ ...h, open: false })) });
    expect(validateStep('storefront', closed).shopHours).toMatch(/at least one day/);
    expect(validateStep('review', closed).shopHours).toBeDefined();
    expect(validateStep('storefront', draft())).toEqual({});
  });

  it('rejects a closing time before the opening time', () => {
    const bad = draft({ shopHours: draft().shopHours.map((h) => (h.day_of_week === 0 ? { ...h, start_time: '21:00', end_time: '09:00' } : h)) });
    expect(validateStep('storefront', bad).shopHours).toMatch(/Closing time/);
  });
});

describe('buildApplicationFormData', () => {
  it('sends opening hours for every vendor, and no staff for product sellers', () => {
    const fd = buildApplicationFormData(draft());
    expect(JSON.parse(String(fd.get('shop_hours_payload')))).toHaveLength(6);
    expect(fd.get('employees_payload')).toBeNull();
    expect(fd.get('attribution_token')).toBeNull();
    expect(fd.get('google_maps_link')).toBeNull();
  });

  it('sends the photos, the map link and the BDE referral', () => {
    const logo = new File(['l'], 'logo.webp', { type: 'image/webp' });
    const cover = new File(['c'], 'cover.webp', { type: 'image/webp' });
    const fd = buildApplicationFormData(draft({ logo, coverImage: cover, latitude: '12.971600', longitude: '77.594600' }), 'ref-token-123');
    expect(fd.get('logo')).toBeInstanceOf(File);
    expect((fd.get('cover_image') as File).name).toBe('cover.webp');
    expect(fd.get('latitude')).toBe('12.971600');
    expect(fd.get('google_maps_link')).toBe('https://www.google.com/maps/search/?api=1&query=12.971600,77.594600');
    expect(fd.get('attribution_token')).toBe('ref-token-123');
  });

  it("gives service staff the shop's opening hours", () => {
    const fd = buildApplicationFormData(
      draft({ businessType: 'service', employees: [{ client_id: 'a', full_name: 'Asha', phone: '9812345670', role: '', specialties: '' }] }),
    );
    const [emp] = JSON.parse(String(fd.get('employees_payload')));
    expect(emp.availability).toHaveLength(6);
    expect(emp.availability[0]).toEqual({ day_of_week: 0, start_time: '09:00', end_time: '21:00' });
  });
});

describe('referral', () => {
  afterEach(() => clearReferral());

  it('keeps ?ref= for the session and ignores junk', () => {
    rememberReferral('?ref=abc.DEF-123:xyz');
    expect(referralToken()).toBe('abc.DEF-123:xyz');
    rememberReferral('?ref=<script>');
    expect(referralToken()).toBe('abc.DEF-123:xyz');
    rememberReferral('?other=1');
    expect(referralToken()).toBe('abc.DEF-123:xyz');
    clearReferral();
    expect(referralToken()).toBeUndefined();
  });
});

describe('geocode', () => {
  it('turns a Nominatim result into form fields', () => {
    const place = toPlace({
      display_name: 'Ravi Stores, 12, MG Road, Shanthala Nagar, Bengaluru, Karnataka, 560001, India',
      lat: '12.9716',
      lon: '77.5946',
      address: { shop: 'Ravi Stores', house_number: '12', road: 'MG Road', suburb: 'Shanthala Nagar', city: 'Bengaluru', state: 'Karnataka', postcode: '560 001' },
    });
    expect(place).toMatchObject({ address: 'Ravi Stores, 12, MG Road, Shanthala Nagar', city: 'Bengaluru', state: 'Karnataka', zipCode: '560001', lat: 12.9716 });
  });

  it('falls back to town or district and drops a malformed PIN', () => {
    const place = toPlace({ display_name: 'Somewhere, Rural, India', lat: '1', lon: '2', address: { village: 'Kodur', state: 'Andhra Pradesh', postcode: '5161' } });
    expect(place.city).toBe('Kodur');
    expect(place.zipCode).toBe('');
    expect(place.address).toBe('Somewhere, Rural, India');
  });

  it('builds a Google Maps link from the pin', () => {
    expect(mapsLink('12.5', 77)).toBe('https://www.google.com/maps/search/?api=1&query=12.500000,77.000000');
  });
});
