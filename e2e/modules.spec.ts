import { expect, test } from '@playwright/test';
import { login, openNav } from './helpers';

test('hybrid vendor: products and services in one portal', async ({ page }) => {
  const errors = await login(page, { businessType: 'hybrid' });
  await openNav(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).last();
  for (const name of ['Point of Sale', 'Products', 'Bookings', 'Employees']) {
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('categories: adding a service category makes a product shop hybrid', async ({ page }) => {
  await login(page);
  await openNav(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).last();
  await expect(nav.getByRole('link', { name: 'Bookings' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/profile');
  await expect(page.getByText('Your shop offers')).toBeVisible();
  await page.getByRole('button', { name: 'Change categories' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Salon/).check();
  await expect(dialog.getByText('Products and services')).toBeVisible();
  await expect(dialog.getByText(/\+₹300\.00/)).toBeVisible(); // ₹70/week ≈ ₹300 per month
  await dialog.getByRole('button', { name: /Save 3 categories/ }).click();
  await expect(page.getByText('Categories saved')).toBeVisible();
  await openNav(page);
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: 'Bookings' })).toBeVisible();
});

test('self-registration: a hybrid application needs a product and a service category, then hours & staff', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Register your business' }).click();
  await page.getByRole('button', { name: 'Register your shop' }).first().click();
  await page.getByLabel('Mobile number').fill('9812345679');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('OTP').fill('1234');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('Phone verified')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Your name').fill('Asha Rao');
  await page.getByLabel('Email').fill('asha@example.com');
  await page.getByLabel('Business / shop name').fill('Asha Mobiles & Repairs');
  await page.getByText('Both products and services').click();
  await page.getByRole('button', { name: 'Continue' }).click();

  // Both kinds are listed; one kind alone is not enough.
  await page.getByRole('checkbox', { name: /Grocery/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Choose at least one product category and one service category.' })).toBeVisible();
  await page.getByRole('checkbox', { name: /Home repair/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Shop address')).toBeVisible();
  // Hybrid applications get both extra steps.
  await expect(page.getByText('Hours & photos').first()).toBeVisible();
  await expect(page.getByRole('list', { name: 'Onboarding progress' }).getByText(/Staff$/)).toBeVisible();
  await expect(page.getByText('Starter products').first()).toBeVisible();
});

test('customers: server directory with masked contacts and a detail page', async ({ page }) => {
  await login(page);
  await page.goto('/customers');
  await expect(page.getByRole('heading', { name: 'Customers', exact: true })).toBeVisible();
  const priya = page.getByRole('row').filter({ hasText: 'Priya Sharma' });
  await expect(priya).toBeVisible();
  await page.getByRole('combobox', { name: 'Sort customers' }).selectOption('-spend');
  await page.getByLabel('Search customers').fill('Priya');
  await expect(page.getByRole('row').filter({ hasText: 'Priya Sharma' })).toHaveCount(1);
  await page.getByRole('row').filter({ hasText: 'Priya Sharma' }).click();
  await expect(page.getByRole('heading', { name: 'Priya Sharma' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible();
});

test('notifications: server feed, unread filter, open and mark all read', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: /Notifications, \d+ unread/ })).toBeVisible();
  await page.goto('/notifications');
  await expect(page.getByText('Withdrawal paid')).toBeVisible();
  await page.getByRole('tab', { name: /Unread/ }).click();
  await expect(page.getByText('Withdrawal paid')).toHaveCount(0);
  await expect(page.getByText('Subscription paid')).toBeVisible();
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByText('No unread notifications')).toBeVisible();
  await page.getByRole('tab', { name: 'All' }).click();
  await page.getByText('Order Created').click();
  await expect(page).toHaveURL(/\/orders\/1094$/);
});

test('reports: date range presets, custom range and best sellers', async ({ page }) => {
  await login(page);
  await page.goto('/reports');
  await expect(page.getByText('Order revenue')).toBeVisible();
  await expect(page.getByText(/compared with/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Best sellers' })).toBeVisible();
  await page.getByLabel('Period').selectOption('custom');
  await expect(page.getByLabel('From')).toBeVisible();
  await page.getByLabel('Period').selectOption('yesterday');
  await expect(page.getByText(/\(1 day\)/)).toBeVisible();
});

test('reports: hybrid vendor gets sales and bookings & staff tabs', async ({ page }) => {
  await login(page, { businessType: 'hybrid' });
  await page.goto('/reports');
  await expect(page.getByRole('tab', { name: 'Sales' })).toBeVisible();
  await page.getByRole('tab', { name: 'Bookings & staff' }).click();
  await expect(page.getByRole('heading', { name: 'Staff performance' })).toBeVisible();
});

test('billing: overdue dues pause the shop until paid from the wallet', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tnbs.mock.billing', 'overdue'));
  await login(page);
  const banner = page.getByRole('alert').filter({ hasText: 'Your shop is not taking orders' });
  await expect(banner).toBeVisible();
  await banner.getByRole('link', { name: 'Pay now' }).click();
  await expect(page.getByRole('heading', { name: 'Subscription & billing' })).toBeVisible();
  await expect(page.getByText('Grocery').first()).toBeVisible();
  await expect(page.getByText('Unpaid (insufficient balance)').first()).toBeVisible();
});

test('documents: re-upload a document for review', async ({ page }) => {
  await login(page);
  await page.goto('/profile/documents');
  await expect(page.getByRole('heading', { name: 'Document files' })).toBeVisible();
  await page.getByLabel('Document type').selectOption('gst_certificate');
  await page.getByLabel('Document file').setInputFiles({ name: 'gst.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByText('Document uploaded')).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: 'GST Certificate' });
  await expect(row.getByText('In review')).toBeVisible();
});

test('help: searchable answers for this shop, linked to the right screen', async ({ page }) => {
  const errors = await login(page);
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: 'Help & FAQ' }).click();
  await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeVisible();
  await expect(page.getByText('What do I do with a new booking?')).toHaveCount(0); // product shop: no bookings topic
  await page.getByLabel('Search help').fill('withdraw minimum');
  await expect(page.getByText('How do I withdraw money to my bank?')).toBeVisible();
  await expect(page.getByText(/minimum ₹100/)).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Withdrawals', exact: true }).click();
  await expect(page).toHaveURL(/\/wallet\/withdrawals$/);
  await page.goto('/help#reopen-shop');
  await expect(page.getByText('press Add money first; then press Pay from wallet', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('products: bulk deactivate, activate and delete selected products', async ({ page }) => {
  const errors = await login(page);
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: 'Products', exact: true }).click();
  const row = (name: string) => page.getByRole('row').filter({ hasText: name });
  await row('Amul Butter 100g').getByRole('checkbox').check();
  await row('Brown Bread').getByRole('checkbox').check();
  const toolbar = page.getByRole('toolbar', { name: 'Bulk actions' });
  await expect(toolbar.getByText('2 selected')).toBeVisible();

  await toolbar.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByText('2 product(s) deactivated')).toBeVisible();
  // The status column is hidden on phones, so check the row's text rather than visibility.
  await expect(row('Amul Butter 100g')).toContainText('Inactive');
  await expect(row('Brown Bread')).toContainText('Inactive');

  await row('Amul Butter 100g').getByRole('checkbox').check();
  await toolbar.getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(page.getByText('1 product(s) activated')).toBeVisible();
  // On phones the notification sits over the dialog's buttons: close it first.
  const dismiss = page.getByRole('button', { name: 'Dismiss notification' });
  while ((await dismiss.count()) > 0) await dismiss.first().click({ timeout: 2000 }).catch(() => undefined);
  await expect(row('Amul Butter 100g')).not.toContainText('Inactive');

  await row('Brown Bread').getByRole('checkbox').check();
  await toolbar.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('1 product(s) deleted')).toBeVisible();
  await expect(row('Brown Bread')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('table pages fit the screen width (dialogs stay fully on screen on phones)', async ({ page }) => {
  await login(page);
  for (const path of ['/products', '/orders', '/inventory', '/customers', '/pos/sales']) {
    await page.goto(path);
    await expect(page.getByRole('table').first()).toBeVisible();
    const { scroll, client } = await page.locator('html').evaluate((el) => {
      const root = el as unknown as { scrollWidth: number; clientWidth: number };
      return { scroll: root.scrollWidth, client: root.clientWidth };
    });
    expect(scroll, `${path} is wider than the screen`).toBeLessThanOrEqual(client);
  }
});

test('shop status: close from the top bar (asks how long) and open again', async ({ page }) => {
  // Mock store hours: 8 am to 9 pm, Monday to Saturday. Wednesday 11 am is inside them.
  await page.clock.setFixedTime(new Date(2026, 11, 9, 11, 0));
  const errors = await login(page);
  const toggle = page.getByRole('switch', { name: 'Shop open' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Close your shop?')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: /Until it opens tomorrow/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Close shop' }).click();
  await expect(page.getByText('Your shop is closed')).toBeVisible();
  await expect(page.getByText(/It opens again by itself tomorrow/)).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click(); // opening needs no confirmation
  await expect(page.getByText('Your shop is open')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  // Closed until I open it again: stays closed, whatever the hours say.
  await toggle.click();
  await dialog.getByRole('radio', { name: 'Until I open it again' }).check();
  await dialog.getByRole('button', { name: 'Close shop' }).click();
  await expect(page.getByText('No new orders until you open it again.')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(errors).toEqual([]);
});

test('shop status: opening outside store hours overrides them until the next opening', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 9, 22, 30)); // Wednesday 10:30 pm, after closing
  const errors = await login(page);
  const toggle = page.getByRole('switch', { name: 'Shop open' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(toggle).toHaveAttribute('title', /Closed · store hours, opens tomorrow/);
  await toggle.click();
  await expect(page.getByText(/outside your store hours. Your hours apply again from tomorrow/)).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});

test('wallet: add money', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/wallet');
  await page.getByRole('button', { name: 'Add money' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '₹1,000.00' }).click();
  // ₹1,000 + ₹20 gateway charges + ₹3.60 GST on them.
  await expect(dialog.getByLabel('Payment summary')).toContainText('₹1,023.60');
  await dialog.getByRole('button', { name: 'Pay ₹1,023.60' }).click();
  await expect(page.getByText('₹1,000.00 added to your wallet')).toBeVisible();
  await expect(page.getByText('₹11,100.50')).toBeVisible();
  expect(errors).toEqual([]);
});

test('shop status: closed for overdue dues links to billing and cannot be reopened', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tnbs.mock.billing', 'overdue'));
  await login(page);
  const toggle = page.getByRole('switch', { name: 'Shop open' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(toggle).toBeDisabled();
  await page.getByRole('link', { name: /Pay dues|pay dues to reopen/ }).click();
  await expect(page.getByRole('heading', { name: 'Subscription & billing' })).toBeVisible();
  await page.goto('/profile');
  await expect(page.getByRole('switch', { name: 'Accepting orders' })).toBeDisabled();
  await expect(page.getByText(/Paused because subscription dues are overdue/)).toBeVisible();
});

test('product form: the same details as the admin form, saved and shown again', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/products/new');
  await expect(page.getByRole('heading', { name: 'Service details' })).toHaveCount(0);
  await page.getByLabel('Product type').selectOption('SERVICE');
  await expect(page.getByRole('heading', { name: 'Service details' })).toBeVisible();
  await page.getByLabel('Product type').selectOption('PRODUCT');

  await page.getByLabel('Product name').fill('Masala Chips Family Pack');
  await page.getByLabel('Short description').fill('Crunchy and spicy');
  await page.getByLabel('Brand').fill('Amul');
  await page.getByLabel('Manufacturer').fill('Amul Dairy');
  await page.getByLabel('Country of origin').fill('India');
  await page.getByLabel('FSSAI licence no.').fill('10012345000123');
  await page.getByLabel('Expiry date').fill('2027-06-30');
  await page.getByLabel('Items in pack').fill('5');
  await page.getByLabel('Size of one item').fill('100');
  await page.getByLabel('Selling price (₹)').fill('90');
  await page.getByLabel('MRP (₹)').fill('100');
  await page.getByLabel('GST %').fill('120');
  await page.getByLabel('Shipping weight (kg)').fill('0.55');
  await page.getByLabel('SEO title').fill('Masala chips 5 x 100 g');
  await page.getByLabel('Returnable').check();
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByText('GST cannot be more than 100%')).toBeVisible();
  await page.getByLabel('GST %').fill('12');
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByText('Product created')).toBeVisible();

  await page.getByRole('row').filter({ hasText: 'Masala Chips Family Pack' }).first().click();
  await expect(page.getByLabel('Brand')).toHaveValue('Amul');
  await expect(page.getByLabel('Short description')).toHaveValue('Crunchy and spicy');
  await expect(page.getByLabel('FSSAI licence no.')).toHaveValue('10012345000123');
  await expect(page.getByLabel('Items in pack')).toHaveValue('5');
  await expect(page.getByLabel('GST %')).toHaveValue('12');
  await expect(page.getByLabel('SEO title')).toHaveValue('Masala chips 5 x 100 g');
  await expect(page.getByLabel('Returnable')).toBeChecked();
  expect(errors).toEqual([]);
});

test('subscriptions: from the menu, with what to keep ready today and tomorrow', async ({ page }) => {
  const errors = await login(page);
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: 'Subscriptions' }).click();
  await expect(page.getByRole('heading', { name: 'Subscriptions', exact: true })).toBeVisible();
  await expect(page.getByText('To keep ready today')).toBeVisible();
  await expect(page.getByText('To keep ready tomorrow')).toBeVisible();
  await expect(page.getByRole('table').getByText('Ravi Kumar')).toBeVisible();
  expect(errors).toEqual([]);
});

test('barcode fields: a camera scan button on the product form and the product, stock and catalogue searches', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/products/new');
  await page.getByRole('button', { name: 'Scan barcode with camera' }).click();
  const dialog = page.getByRole('dialog', { name: 'Scan a barcode' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  for (const path of ['/products', '/inventory', '/products/catalog']) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: 'Scan a barcode to search' })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('delivery choice: ask on each order, deliver it yourself and collect the cash', async ({ page }) => {
  await login(page);
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /Business profile|Profile/ }).first().click();
  await page.getByLabel('Who delivers your orders').selectOption('ask');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Business profile saved')).toBeVisible();

  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /^Orders/ }).first().click();
  await page.getByText('#1099').first().click();
  await expect(page.getByTestId('delivery-choice')).toContainText('You choose who delivers when you accept');

  await page.getByRole('button', { name: 'Accept order' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Accept order' })).toBeDisabled();
  await dialog.getByRole('radio', { name: /Your own delivery/ }).check();
  await dialog.getByRole('button', { name: 'Accept order' }).click();
  await expect(page.getByTestId('delivery-choice')).toContainText('Delivered by Your own delivery');
  await expect(page.getByText(/delivery charge to you/)).toBeVisible();

  await page.getByRole('button', { name: 'Start preparing' }).click();
  await page.getByRole('button', { name: 'Out for delivery' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Out for delivery' }).click();
  await page.getByRole('button', { name: 'Mark delivered' }).click();
  const done = page.getByRole('dialog');
  await done.getByRole('checkbox').check();
  await done.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(page.getByRole('heading', { name: /Order #1099/ })).toContainText(/Delivered/i);
  await expect(page.getByText('Paid', { exact: true })).toBeVisible();
});

test('delivery choice: take over an order no rider was found for, then hand it back', async ({ page }) => {
  await login(page);
  await page.goto('/orders/1096'); // ready for pickup, no rider found
  await page.getByRole('button', { name: 'Deliver it myself' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deliver it myself' }).click();
  await expect(page.getByTestId('delivery-choice')).toContainText('Delivered by Your own delivery');
  await expect(page.getByRole('button', { name: 'Out for delivery' })).toBeVisible();
  await page.getByRole('button', { name: 'Hand to TheNearByShop' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hand to TheNearByShop' }).click();
  await expect(page.getByTestId('delivery-choice')).toContainText('TheNearByShop delivery partner');
  await expect(page.getByRole('button', { name: 'Out for delivery' })).toHaveCount(0);
});

test('business profile: the shop building, floor, lift and its own in-building charge are saved', async ({ page }) => {
  await login(page);
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /Business profile|Profile/ }).first().click();
  const box = page.getByTestId('in-building');
  await box.getByLabel('Building / society name').fill('Green Heights Tower B');
  await box.getByLabel("Your shop's floor").fill('abc');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(box.getByText('Floor number (0 = ground, -1 = basement)')).toBeVisible();
  await box.getByLabel("Your shop's floor").fill('1');
  await box.getByLabel('Lift in the building').selectOption('no');
  await box.getByLabel('Your charge inside the building (₹)').fill('15');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Business profile saved')).toBeVisible();
  // Leave and come back (the mock API keeps its data until a full reload).
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /^Orders/ }).first().click();
  await openNav(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).last().getByRole('link', { name: /Business profile|Profile/ }).first().click();
  await expect(page.getByTestId('in-building').getByLabel('Building / society name')).toHaveValue('Green Heights Tower B');
  await expect(page.getByTestId('in-building').getByLabel('Lift in the building')).toHaveValue('no');
  await expect(page.getByTestId('in-building').getByLabel('Your charge inside the building (₹)')).toHaveValue('15');
});
