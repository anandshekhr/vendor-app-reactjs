import { expect, test, type Page } from '@playwright/test';

// A 1×1 PNG for map tiles and photo uploads.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const PLACE = {
  display_name: 'Ravi Stores, 12, MG Road, Shanthala Nagar, Bengaluru, Karnataka, 560001, India',
  lat: '12.9716',
  lon: '77.5946',
  address: { shop: 'Ravi Stores', house_number: '12', road: 'MG Road', suburb: 'Shanthala Nagar', city: 'Bengaluru', state: 'Karnataka', postcode: '560001' },
};

/** OpenStreetMap tiles and Nominatim, answered locally. */
async function stubMaps(page: Page) {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.route('https://nominatim.openstreetmap.org/search**', (r) => r.fulfill({ json: [PLACE] }));
  await page.route('https://nominatim.openstreetmap.org/reverse**', (r) => {
    const u = new URL(r.request().url());
    r.fulfill({ json: { ...PLACE, display_name: `Pinned, ${PLACE.display_name}`, lat: u.searchParams.get('lat'), lon: u.searchParams.get('lon') } });
  });
}

test('registration link with a BDE referral: landing, map pin, hours, photos, submit', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubMaps(page);
  await page.goto('/onboarding?ref=bde-token-abc123');

  await expect(page.getByRole('heading', { name: /Bring your shop online/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Who can join' })).toBeVisible();
  await page.getByRole('button', { name: 'Register your shop' }).first().click();

  await page.getByLabel('Mobile number').fill('9812345600');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('OTP').fill('1234');
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Your name').fill('Ravi Kumar');
  await page.getByLabel('Email').fill('ravi@example.com');
  await page.getByLabel('Business / shop name').fill('Ravi Stores');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('checkbox', { name: 'Grocery' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  // Search fills the address and drops the pin.
  await page.getByLabel('Search your shop or address').fill('Ravi Stores MG Road');
  await page.getByRole('option').first().click();
  await expect(page.getByTestId('pin-coords')).toHaveText('12.97160, 77.59460');
  await expect(page.getByLabel('Shop address')).toHaveValue('Ravi Stores, 12, MG Road, Shanthala Nagar');
  await expect(page.getByLabel('City')).toHaveValue('Bengaluru');
  await expect(page.getByLabel('PIN code')).toHaveValue('560001');
  await expect(page.locator('.leaflet-marker-icon')).toBeVisible();

  // Tapping the map moves the pin (the address they now have stays).
  const map = page.getByTestId('location-map');
  const box = (await map.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await expect(page.getByTestId('pin-coords')).not.toHaveText('12.97160, 77.59460');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Hours for every vendor, with presets; photos optional.
  await expect(page.getByRole('heading', { name: /Opening hours/ })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Monday' }).uncheck();
  await page.getByRole('checkbox', { name: 'Tuesday' }).uncheck();
  await page.getByRole('checkbox', { name: 'Wednesday' }).uncheck();
  await page.getByRole('checkbox', { name: 'Thursday' }).uncheck();
  await page.getByRole('checkbox', { name: 'Friday' }).uncheck();
  await page.getByRole('checkbox', { name: 'Saturday' }).uncheck();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Select at least one day your shop is open.')).toBeVisible();
  await page.getByRole('button', { name: 'All days 9–9' }).click();
  await page.getByLabel('Logo photo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByAltText('Logo preview')).toBeVisible();
  await page.getByLabel('Cover photo photo').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('store-preview')).toContainText('Ravi Stores');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Product sellers skip the staff step.
  await expect(page.getByLabel('GSTIN / tax ID')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Every day 09:00–21:00')).toBeVisible();
  await expect(page.getByText('logo and cover photo')).toBeVisible();
  await page.getByRole('checkbox', { name: /I confirm/ }).check();
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByRole('heading', { name: 'Choose at least 5 products to start selling' })).toBeVisible();

  const sent = await page.evaluate<Record<string, string>>('window.__mockLastApplication');
  expect(sent.attribution_token).toBe('bde-token-abc123');
  expect(JSON.parse(sent.shop_hours_payload)).toHaveLength(7);
  expect(sent.logo).toMatch(/^file:logo\./);
  expect(sent.cover_image).toMatch(/^file:front\./);
  expect(sent.google_maps_link).toMatch(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=\d+\.\d{6},\d+\.\d{6}$/);
  expect(sent.employees_payload).toBeUndefined();
  // The referral is used once.
  expect(await page.evaluate("sessionStorage.getItem('tnbs.onboarding.ref')")).toBeNull();
  expect(errors).toEqual([]);
});

test('?start opens the form directly, and the map degrades to typed addresses when lookups fail', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 503, body: '' }));
  await page.goto('/onboarding?start');
  await expect(page.getByRole('heading', { name: 'Register your business' })).toBeVisible();
  await page.getByLabel('Mobile number').fill('9812345601');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('OTP').fill('1234');
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Asha Rao');
  await page.getByLabel('Email').fill('asha@example.com');
  await page.getByLabel('Business / shop name').fill('Asha Salon');
  await page.getByText('I provide services').click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('checkbox', { name: /Home repair/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Shop address').fill('4 Park Street');
  await page.getByLabel('City').fill('Kolkata');
  await page.getByLabel('State').fill('West Bengal');
  await page.getByLabel('PIN code').fill('700016');
  await page.getByRole('button', { name: 'Find the address below on the map' }).click();
  await expect(page.getByRole('status').filter({ hasText: /couldn't look up the address/ })).toBeVisible();
  await expect(page.getByTestId('pin-coords')).toHaveText('No pin yet');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: /Opening hours/ })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  // Services: staff step, bookable during the shop's hours.
  await expect(page.getByRole('heading', { name: 'Employees' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Onboarding progress' }).getByText(/Staff$/)).toBeVisible();
});
