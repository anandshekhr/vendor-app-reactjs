import { expect, test } from '@playwright/test';
import { login, openNav } from './helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const pdf = (kb: number) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(kb * 1024 - 9, 32)]);

test('vendor creates a digital product, uploads the PDF and publishes it', async ({ page }) => {
  const errors = await login(page);
  await openNav(page);
  await page.getByRole('link', { name: 'Digital products' }).click();
  await expect(page.getByRole('heading', { name: 'Digital products' })).toBeVisible();
  await page.getByRole('link', { name: 'Add digital product' }).click();

  await page.getByLabel('Title').fill('SSC maths notes');
  await page.getByLabel('Category').selectOption({ label: 'Study Notes' });
  await page.getByLabel('Selling price (₹)').fill('49');
  await page.getByText('Read online + download').click();
  await page.getByLabel('Downloads per purchase').fill('3');
  // Rights must be confirmed before the first save.
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Confirm your rights')).toBeVisible();
  await page.getByRole('checkbox', { name: /I own this content/ }).check();
  await page.getByLabel('Cover image').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Saved as draft')).toBeVisible();
  await expect(page).toHaveURL(/\/digital-products\/\d+$/);

  // Publish waits for a processed PDF.
  await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled();
  await page.getByLabel('PDF file', { exact: true }).setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: pdf(6) });
  await expect(page.getByText('PDF ready')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('img', { name: 'Page 1' })).toBeVisible();
  await expect(page.getByText(/6 pages/).first()).toBeVisible();

  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Customers can find and buy it now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unpublish' })).toBeVisible();

  await page.getByRole('link', { name: /Back|Digital products/ }).first().click();
  await expect(page.getByRole('cell', { name: /SSC maths notes/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /SSC maths notes/ }).getByText('Published', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a PDF that fails to process can be retried, and wrong files are refused', async ({ page }) => {
  await login(page);
  await page.goto('/digital-products/new');
  await page.getByLabel('Title').fill('Broken one');
  await page.getByLabel('Category').selectOption({ label: 'eBooks' });
  await page.getByLabel('Selling price (₹)').fill('10');
  await page.getByRole('checkbox', { name: /I own this content/ }).check();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/digital-products\/\d+$/);

  await page.getByLabel('PDF file', { exact: true }).setInputFiles({ name: 'notes.docx', mimeType: 'application/octet-stream', buffer: PNG });
  await expect(page.getByText('Choose a PDF file')).toBeVisible();

  await page.getByLabel('PDF file', { exact: true }).setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: pdf(2) });
  await expect(page.getByText('PDF could not be processed')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('hidden while the server has digital products switched off', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tnbs.mock.digital', 'off'));
  await login(page);
  await openNav(page);
  await expect(page.getByRole('link', { name: 'Products', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Digital products' })).toHaveCount(0);
});
