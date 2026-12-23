import { expect, test } from '@playwright/test';
import { login, openNav } from './helpers';

test('unauthenticated users are redirected to login', async ({ page }) => {
  await page.goto('/orders');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('product vendor: login, dashboard and product-only navigation', async ({ page }) => {
  const errors = await login(page);
  await expect(page.getByText('Revenue today')).toBeVisible();
  await openNav(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).last();
  await expect(nav.getByRole('link', { name: 'Point of Sale' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Products', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Bookings' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('service provider: service navigation, no product features', async ({ page }) => {
  const errors = await login(page, { businessType: 'service' });
  await expect(page.getByText("Today's bookings")).toBeVisible();
  await openNav(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).last();
  await expect(nav.getByRole('link', { name: 'Bookings' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Point of Sale' })).toHaveCount(0);
  await page.goto('/pos');
  await expect(page.getByText('Not available for your business type')).toBeVisible();
  expect(errors).toEqual([]);
});

test('order lifecycle: accept a pending order', async ({ page }) => {
  await login(page);
  await page.goto('/orders?status=created&kind=regular'); // subscription orders wait for the opening time
  await page.getByRole('row').nth(1).click();
  await page.getByRole('button', { name: 'Accept order', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Accept order' }).click();
  await expect(page.getByText(/updated/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start preparing' })).toBeVisible();
});

test('POS: scan by barcode entry and check out with cash', async ({ page }) => {
  await login(page);
  await page.goto('/pos');
  await expect(page.getByText(/Catalogue: \d+ products/)).toBeVisible({ timeout: 15_000 });
  const milkTile = page.getByRole('button', { name: /^Add Amul Taaza Milk 500ml/ }).first();
  await expect(milkTile).toContainText('40 left');
  await page.getByLabel('Barcode').fill('890100000100');
  await page.getByRole('button', { name: 'Look up' }).click();
  await page.getByLabel('Barcode').fill('890100000100');
  await page.getByRole('button', { name: 'Look up' }).click();
  const cartButton = page.getByRole('button', { name: /View cart/ });
  if (await cartButton.isVisible()) await cartButton.click();
  await expect(page.getByLabel('Quantity of Amul Taaza Milk 500ml').first()).toHaveValue('2');
  await page.getByRole('button', { name: /Charge/ }).first().click();
  await expect(page.getByRole('heading', { name: /Sale #\d+ completed/ })).toBeVisible();
  await expect(page.getByText('Cash · PAID')).toBeVisible(); // the receipt (not the cart's "Not paid yet" option)
  // The till shows the stock left straight after the sale.
  await page.keyboard.press('Escape');
  await expect(milkTile).toContainText('38 left');
});

test('product form: units follow the chosen category', async ({ page }) => {
  await login(page);
  await page.goto('/products/new');
  const unit = page.getByLabel('Unit of measurement');
  const options = () => unit.locator('option').allTextContents();
  await expect.poll(options).toEqual(['Not specified', 'Piece (pc)', 'Kilogram (kg)', 'Litre (l)']);
  await unit.selectOption({ label: 'Kilogram (kg)' });
  await page.getByLabel('Category').selectOption({ label: 'Dairy' });
  await expect.poll(options).toEqual(['Not specified', 'Litre (l)', 'Piece (pc)']);
  await expect(unit).toHaveValue(''); // kilogram isn't used for Dairy, so it was cleared
  await expect(page.getByText('Units used for this category.')).toBeVisible();
  await page.getByLabel('Category').selectOption({ label: 'Bakery' });
  await expect.poll(options).toEqual(['Not specified', 'Piece (pc)', 'Kilogram (kg)', 'Litre (l)']);
});

test('POS offline: cash sale is queued with a provisional receipt and syncs when back online', async ({ page, context }) => {
  await login(page);
  await page.goto('/pos');
  await expect(page.getByText(/Catalogue: \d+ products/)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(true);
  await expect(page.getByText('Offline: cash sales are queued')).toBeVisible();
  await page.getByRole('button', { name: /Add Brown Bread/ }).click();
  const cartButton = page.getByRole('button', { name: /View cart/ });
  if (await cartButton.isVisible()) await cartButton.click();
  await page.getByRole('button', { name: /Save offline sale/ }).first().click();
  await expect(page.getByText('PROVISIONAL RECEIPT — PENDING SYNC')).toBeVisible();
  await page.getByRole('button', { name: 'New sale' }).click();
  await page.goto('/pos/sales?tab=offline').catch(() => undefined);
  await context.setOffline(false);
  await page.goto('/pos/sales?tab=offline');
  await expect(page.getByText('Synced').first()).toBeVisible({ timeout: 20_000 });
});

test('inventory: adjust stock shows server before/after quantities', async ({ page }) => {
  await login(page);
  await page.goto('/inventory');
  await page.getByRole('button', { name: 'Adjust', exact: true }).first().click();
  await page.getByLabel('Quantity').fill('5');
  await page.getByRole('button', { name: 'Confirm adjustment' }).click();
  await expect(page.getByText('Authoritative quantity from the server')).toBeVisible();
});

test('withdrawal flow requires a verified account and confirms a request', async ({ page }) => {
  await login(page);
  await page.goto('/wallet/withdrawals?new=1');
  await page.getByLabel('Amount (₹)').fill('50');
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByText('Minimum withdrawal is ₹100')).toBeVisible();
  await page.getByLabel('Amount (₹)').fill('500');
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Confirm withdrawal' }).click();
  await expect(page.getByText(/This is a request, not a completed payout/)).toBeVisible();
});

test('every main route renders without crashing', async ({ page }) => {
  const errors = await login(page);
  for (const path of ['/deliveries', '/products', '/products/new', '/inventory/low-stock', '/inventory/movements', '/scanner', '/customers', '/chat', '/wallet', '/wallet/transactions', '/bank-accounts', '/profile', '/profile/documents', '/settings', '/notifications', '/reports']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('This page failed to load')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('refreshing a nested route keeps the session', async ({ page }) => {
  await login(page);
  await page.goto('/orders');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
});

test('master catalogue: add products with own price and stock', async ({ page }) => {
  await login(page);
  await page.goto('/products');
  await page.getByRole('link', { name: 'Add from master catalogue' }).click();
  await page.getByLabel('Select Tata Salt 1kg').check();
  await page.getByLabel('Opening stock for Tata Salt 1kg').fill('24');
  await page.getByRole('button', { name: /Add 1 to my shop/ }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByText('Tata Salt 1kg')).toBeVisible();
});

test('invoice: A4 invoice with delivery charges', async ({ page }) => {
  await login(page);
  await page.goto('/orders/1100');
  await page.getByRole('link', { name: /Print invoice/ }).click();
  await expect(page.getByText('INVOICE', { exact: true })).toBeVisible();
  await expect(page.getByText('Delivery charges')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print / Save as PDF' })).toBeVisible();
});

test('shop QR: create and open the print layout', async ({ page }) => {
  await login(page);
  await page.goto('/profile/qr');
  await page.getByRole('button', { name: 'Create my shop QR code' }).click();
  await page.getByRole('link', { name: 'Print', exact: true }).click();
  // Three example designs, all saying it's not a payment QR.
  for (const name of ['Classic', 'Notice', 'Minimal']) await expect(page.getByRole('radio', { name })).toBeVisible();
  await page.getByRole('radio', { name: 'Notice' }).click();
  await expect(page.getByRole('radio', { name: 'Notice' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: /A4 · 10 cards/ }).click();
  const printed = page.locator('[data-print-page] [data-design="notice"]');
  await expect(printed.first()).toBeVisible();
  await expect(printed.first()).toContainText('Not a payment QR');
  // The card is 4 in × 2 in (96 CSS px per inch).
  const box = await printed.first().boundingBox();
  expect(Math.round(box!.width)).toBe(384);
  expect(Math.round(box!.height)).toBe(192);
});

test('shop QR: save the card as an image and the print sheet as a PDF (works on phones)', async ({ page }) => {
  await login(page);
  await page.goto('/profile/qr');
  await page.getByRole('button', { name: 'Create my shop QR code' }).click();
  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save image' }).click()]);
  expect(png.suggestedFilename()).toMatch(/-qr\.png$/);
  const pngHead = (await (await import('node:fs/promises')).readFile((await png.path())!)).subarray(0, 8);
  expect(pngHead.toString('hex')).toBe('89504e470d0a1a0a');
  await page.getByRole('link', { name: 'Print', exact: true }).click();
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as PDF' }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  const pdfText = (await (await import('node:fs/promises')).readFile((await pdf.path())!)).toString('latin1');
  expect(pdfText.startsWith('%PDF-')).toBe(true);
  expect(pdfText).toContain('/Subtype /Image');
});

test('self-registration: apply, pick 5 starter products, then check status', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/login');
  await page.getByRole('link', { name: 'Register your business' }).click();
  await page.getByRole('button', { name: 'Register your shop' }).first().click();

  await page.getByLabel('Mobile number').fill('9812345678');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('OTP').fill('1234');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('Phone verified')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Your name').fill('Ravi Kumar');
  await page.getByLabel('Email').fill('ravi@example.com');
  await page.getByLabel('Business / shop name').fill('Ravi Stores');
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByRole('checkbox', { name: 'Grocery' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Shop address').fill('12 MG Road, Indiranagar');
  await page.getByLabel('City').fill('Bengaluru');
  await page.getByLabel('State').fill('Karnataka');
  await page.getByLabel('PIN code').fill('560001');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Opening hours default to Mon–Sat 9–9; photos are optional.
  await expect(page.getByRole('heading', { name: /Opening hours/ })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Account number').fill('12AB');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('IFSC is 11 characters')).toBeVisible();
  await page.getByLabel('Account number').fill('123456789012');
  await page.getByLabel('IFSC').fill('hdfc0001234');
  await page.getByLabel('Account holder name').fill('Ravi Kumar');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('•••• 9012 · HDFC0001234')).toBeVisible();
  await page.getByRole('checkbox', { name: /I confirm/ }).check();
  await page.getByRole('button', { name: 'Submit application' }).click();

  await expect(page.getByRole('heading', { name: 'Choose at least 5 products to start selling' })).toBeVisible();
  const catalogue = page.getByRole('list', { name: 'Catalogue products' });
  for (const name of ['Tata Salt 1kg', 'Aashirvaad Atta 5kg', 'Fortune Sunflower Oil 1L', 'Amul Taaza Milk 500ml']) {
    await catalogue.getByRole('checkbox', { name: `Select ${name}` }).check();
  }
  await page.getByRole('button', { name: 'Save and finish' }).click();
  await expect(page.getByText('Select 1 more product (at least 5).')).toBeVisible();

  await catalogue.getByRole('checkbox', { name: 'Select Maggi Noodles 280g' }).check();
  await page.getByLabel('Selling price for Maggi Noodles 280g').fill('65');
  await page.getByRole('button', { name: 'Save and finish' }).click();
  await expect(page.getByText(/need a valid price|needs a valid price/)).toBeVisible();
  await page.getByLabel('Selling price for Maggi Noodles 280g').fill('58');
  await page.getByLabel('Opening stock for Maggi Noodles 280g').fill('24');
  await page.getByRole('button', { name: 'Save and finish' }).click();

  await expect(page.getByRole('heading', { name: 'Application submitted' })).toBeVisible();
  await expect(page.getByText('5 starter products saved')).toBeVisible();
  await expect(page.getByText('You will start selling once the team approves your application.')).toBeVisible();

  // In-app navigation keeps the in-memory mock's saved application.
  await page.getByRole('button', { name: 'Check application status' }).click();
  await page.getByLabel('Mobile number').fill('9812345678');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('OTP').fill('1234');
  await page.getByRole('button', { name: 'Check status' }).click();
  await expect(page.getByText('Ravi Stores')).toBeVisible();
  await expect(page.getByText(/start selling once the TheNearByShop team approves/)).toBeVisible();
  await expect(page.getByText('Starter products (5)')).toBeVisible();
  await expect(page.getByText('₹58.00 · stock 24')).toBeVisible();

  await page.getByRole('button', { name: 'Change products' }).click();
  await page.getByRole('list', { name: 'Catalogue products' }).getByRole('checkbox', { name: 'Select Parle-G 800g' }).check();
  await page.getByRole('button', { name: 'Save starter products' }).click();
  await expect(page.getByText('Starter products (6)')).toBeVisible();
  expect(errors).toEqual([]);
});

test('printing: pickup order verified by OTP and handed over', async ({ page }) => {
  const errors = await login(page);
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /Printing orders/ }).click();
  await expect(page.getByRole('heading', { name: 'Printing orders' })).toBeVisible();
  await expect(page.getByText('PRT-RIDER-ASSIGNED')).toBeVisible();
  await expect(page.locator('tr', { hasText: 'PRT-RIDER-ASSIGNED' }).getByText('Home delivery')).toBeVisible();
  await expect(page.locator('tr', { hasText: 'PRT-VERIFY-ME' }).getByText('Self pickup')).toBeVisible();

  await page.getByText('PRT-VERIFY-ME').click();
  await expect(page.getByRole('heading', { name: /PRT-VERIFY-ME/ })).toBeVisible();
  await expect(page.getByText('Waiting for the customer')).toBeVisible();
  // Can't hand over before verification: there is no such button yet
  await expect(page.getByRole('button', { name: 'Documents handed over' })).toHaveCount(0);

  await page.getByLabel('Pickup code').fill('000000');
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByText('Wrong pickup code. 4 attempt(s) left.')).toBeVisible();
  await page.getByLabel('Pickup code').fill('135790');
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByText(/Code verified/)).toBeVisible();

  // Cash order: the cash confirmation is required
  const handOver = page.getByRole('button', { name: 'Documents handed over' });
  await expect(handOver).toBeDisabled();
  await page.getByRole('checkbox', { name: /I collected/ }).check();
  await handOver.click();
  await expect(page.getByText(/Picked up/).first()).toBeVisible();
  await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('printing: counter verification, delivery order with rider, and ready for delivery', async ({ page }) => {
  await login(page);
  await page.goto('/printing');
  await page.getByRole('button', { name: 'Verify pickup' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Pickup code').fill('246810');
  await dialog.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByRole('heading', { name: /PRT-READY-PICKUP/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Documents handed over' })).toBeEnabled();

  await page.goto('/printing');
  await page.getByText('PRT-RIDER-ASSIGNED').click();
  await expect(page.getByText('Ravi Kumar')).toBeVisible();
  await expect(page.getByText('Partner assigned').first()).toBeVisible();
  await expect(page.getByText('44 Sarabha Nagar', { exact: false })).toBeVisible();

  await page.goto('/printing');
  await page.getByText('PRT-QC-DELIVERY').click();
  await page.getByRole('button', { name: 'Ready for delivery' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Request delivery partner' }).click();
  await expect(page.getByText('Finding a partner')).toBeVisible();
});

test('printing: quotation and per-page prices', async ({ page }) => {
  await login(page);
  await page.goto('/printing?bucket=quotes');
  await page.getByText('PRT-NEEDS-QUOTE').click();
  await page.getByLabel('Printing amount (₹)').fill('180');
  await page.getByLabel('Ready in (minutes)').fill('90');
  await page.getByRole('button', { name: 'Send quotation' }).click();
  await expect(page.getByText('Waiting for customer')).toBeVisible();

  await page.goto('/printing/settings');
  await expect(page.getByRole('list', { name: 'Per-page prices' }).getByText('₹2.00/page')).toBeVisible();
  await page.getByRole('button', { name: 'Add price' }).click();
  await page.getByRole('dialog').getByLabel('Print').selectOption('BW');
  await page.getByRole('dialog').getByLabel('Sides').selectOption('DOUBLE');
  await page.getByRole('dialog').getByLabel('Price per page (₹)').fill('3');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('₹3.00/page')).toBeVisible();
});

test('customer contact is hidden some time after an order is delivered', async ({ page }) => {
  await login(page);
  await page.goto('/orders/1094'); // delivered 9 h ago
  await expect(page.locator('a[href^="tel:"]').first()).toBeVisible();
  await expect(page.getByText(/Visible until/)).toBeVisible();

  await page.goto('/orders/1092'); // delivered 5 days ago
  await expect(page.getByText(/•••••••\d{3}/).first()).toBeVisible();
  // Priya's number (9876543210) appears nowhere, as text or as a call link. (A rider's tel: link may still exist.)
  await expect(page.locator('a[href*="9876543210"]')).toHaveCount(0);
  await expect(page.getByText('9876543210')).toHaveCount(0);
  await expect(page.getByText(/hidden for the customer’s privacy/)).toBeVisible();
});

test('printing: preview a customer PDF page by page inside the portal', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/printing');
  await page.getByText('PRT-RIDER-ASSIGNED').click();
  await page.getByRole('button', { name: 'Preview Assignment_Chapter3.pdf' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Page 1 of 2')).toBeVisible();
  await expect(dialog.getByText('Customer asked for pages 1-5,8.')).toBeVisible();
  await expect(dialog.getByText('To print')).toBeVisible();
  const canvas = dialog.getByLabel('Page 1 of Assignment_Chapter3.pdf');
  await expect(canvas).toBeVisible();
  // Something was drawn: the page has dark (text) pixels, not just white.
  await expect
    .poll(() =>
      canvas.evaluate((c) => {
        const el = c as unknown as { width: number; height: number; getContext(t: '2d'): { getImageData(...a: number[]): { data: Uint8ClampedArray } } };
        const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
        for (let i = 0; i < d.length; i += 4) if (d[i] < 128) return true;
        return false;
      }),
    )
    .toBe(true);
  await expect(page.getByText('Ink-heavy page: 2')).toBeVisible();
  await expect(dialog.getByText('Ink-heavy', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Next page' }).click();
  await expect(dialog.getByText('Page 2 of 2')).toBeVisible();
  await expect(dialog.getByText('Ink-heavy', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Next page' })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('printing: a paired printer prints accepted orders automatically', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/printing/settings');
  const printers = page.getByRole('main');
  await expect(printers.getByText('Counter printer', { exact: true })).toBeVisible();
  await expect(printers.getByText('Online', { exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Print accepted orders automatically on Counter printer' }).check();
  await expect(page.getByText('Counter printer prints accepted orders automatically')).toBeVisible();

  // Pairing a new printer shows a code for the agent.
  await page.getByRole('button', { name: 'Add printer' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Colour printer');
  await dialog.getByRole('checkbox', { name: 'Prints in colour' }).check();
  await dialog.getByRole('button', { name: 'Save printer' }).click();
  await expect(printers.getByText('Not paired')).toBeVisible();
  await page.getByRole('button', { name: 'Pair agent' }).click();
  await expect(page.getByLabel('Pairing code')).toHaveText('K7QM-3XPA');
  await expect(page.getByRole('list', { name: 'Set up the print agent' })).toContainText('Double-click TNBSPrintAgent.exe');
  await expect(page.getByRole('link', { name: /Download print agent \(Windows, version 1\.0\.0/ })).toBeVisible();
  await page.keyboard.press('Escape');

  // Accepting an order sends it to the counter printer (navigate in the app: the mock API lives in the page).
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /Printing orders/ }).click();
  await page.getByText('PRT-NEW-PICKUP').click();
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByText('Waiting for Counter printer').first()).toBeVisible();
  await expect(page.getByText(/Sent to Counter printer automatically/).first()).toBeVisible();
  // The TheNearByShop cover sheet prints first and the back sheet last.
  await expect(page.getByText('(goes on top)')).toBeVisible();
  await expect(page.getByText('(goes at the bottom)')).toBeVisible();
  expect(errors).toEqual([]);
});

test('printing: volume prices, minimum order, sensitive files and order sheets', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/printing/settings');
  const prices = page.getByRole('list', { name: 'Per-page prices' });
  await expect(prices.getByText('100+ pages: ₹1.50')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Black & white A4 Single-sided' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add volume price' }).click();
  await dialog.getByLabel('Volume price 2 per page').fill('5');
  await expect(dialog.getByText('A volume price should not be more than the normal price.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByLabel('Volume price 2 per page').fill('1');
  await dialog.getByLabel('Extra per ink-heavy page').fill('2.5');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(prices.getByText('100+ pages: ₹1.50 · 200+ pages: ₹1.00')).toBeVisible();
  await expect(prices.getByText(/\+₹2\.50 per ink-heavy page/)).toBeVisible();

  const inkCheck = page.getByRole('checkbox', { name: /Check ink on uploaded pages/ });
  await expect(inkCheck).toBeChecked();
  await inkCheck.uncheck();
  await expect(page.getByLabel('Ink-heavy threshold')).toHaveCount(0);
  await inkCheck.check();
  await page.getByLabel('Ink-heavy threshold').fill('2');
  await expect(page.getByText('Ink-heavy needs a value from 5 to 95%.')).toBeVisible();
  await page.getByLabel('Ink-heavy threshold').fill('40');

  await page.getByLabel('Minimum order amount').fill('30');
  await page.getByLabel('Sensitive fee per file').fill('10');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Printing settings saved')).toBeVisible();

  // A sensitive ID scan sent to the printer: staff can't open it, and the order sheets are listed.
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /Printing orders/ }).click();
  await page.getByText('PRT-QC-DELIVERY').click();
  await expect(page.getByText('Sensitive', { exact: true })).toBeVisible();
  await expect(page.getByText('Only the printer gets this file.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Aadhaar_card.pdf' })).toHaveCount(0);
  await expect(page.getByText('Cover sheet')).toBeVisible();

  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Print order sheets' }).click();
  await expect.poll(async () => (await popup).url()).toMatch(/^blob:/);
  expect(errors).toEqual([]);
});

test('POS: an extra with its own price is added to a line and printed on the receipt', async ({ page }) => {
  await login(page);
  await page.goto('/pos');
  await expect(page.getByText(/Catalogue: \d+ products/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Add Brown Bread/ }).click();
  const cartButton = page.getByRole('button', { name: /View cart/ });
  if (await cartButton.isVisible()) await cartButton.click();
  const line = page.locator('[data-testid="cart-line"]:visible').first();
  const before = Number((await line.locator('.tabular').innerText()).replace(/[^\d.]/g, ''));
  await line.getByRole('button', { name: /Add an extra to Brown Bread/ }).click();
  await line.getByLabel('Extra name').fill('Butter');
  await line.getByLabel('Extra amount').fill('15');
  await line.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(line.getByText('+ Butter')).toBeVisible();
  await expect(line.locator('.tabular')).toHaveText(new RegExp(String(before + 15)));
  await page.getByRole('button', { name: /Charge/ }).first().click();
  await expect(page.getByRole('heading', { name: /Sale #\d+ completed/ })).toBeVisible();
  await expect(page.getByText('Brown Bread + Butter')).toBeVisible();
});
