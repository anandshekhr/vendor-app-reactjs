import { expect, test } from '@playwright/test';
import { login } from './helpers';

// 1x1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('vendor can ask for the photo background to be removed', async ({ page }) => {
  const errors = await login(page);
  await page.goto('/products/new');

  const removeBg = page.getByRole('checkbox', { name: /Remove background/ });
  await expect(removeBg).toBeDisabled();
  await expect(page.getByText('Choose a new photo to use this.')).toBeVisible();
  await expect(page.getByText(/made smaller on your phone before upload/)).toBeVisible();

  await page.getByLabel('Product photo').setInputFiles({ name: 'kettle.png', mimeType: 'image/png', buffer: PNG });
  await expect(removeBg).toBeEnabled();
  await expect(page.getByText(/plain white background/)).toBeVisible();
  await removeBg.check();
  await expect(removeBg).toBeChecked();

  // Something that isn't a decodable photo can't be shrunk, so the 15 MB limit still applies.
  await page.getByLabel('Product photo').setInputFiles({
    name: 'huge.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(16 * 1024 * 1024),
  });
  await expect(page.getByText('Image is larger than 15 MB')).toBeVisible();
  expect(errors).toEqual([]);
});

/** A noisy 3000×2000 PNG made in the page: several MB, like a camera photo. */
async function bigPhoto(page: import('@playwright/test').Page): Promise<Buffer> {
  // Passed as a string: the e2e TypeScript config has no DOM types.
  const b64 = await page.evaluate<string>(`(async () => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2000;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(3000, 2000);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = (i * 7) % 255;
      img.data[i + 1] = (i * 13) % 251;
      img.data[i + 2] = Math.random() * 255;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  })()`);
  return Buffer.from(b64, 'base64');
}

test('a big photo is made smaller on the device before upload', async ({ page }) => {
  await login(page);
  await page.goto('/products/new');
  const photo = await bigPhoto(page);
  expect(photo.length).toBeGreaterThan(1024 * 1024);
  await page.getByLabel('Product photo').setInputFiles({ name: 'camera.png', mimeType: 'image/png', buffer: photo });
  const note = page.getByText(/Compressed .* MB → \d+ KB/);
  await expect(note).toBeVisible();
  const kb = Number((await note.textContent())!.match(/→ (\d+) KB/)![1]);
  expect(kb).toBeLessThanOrEqual(250);
});

test('slow or no internet: the product saves and its photo uploads later by itself', async ({ page, context }) => {
  await login(page);
  await page.goto('/products'); // load the products page's code while online
  await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();
  await page.getByRole('link', { name: 'Add product' }).click();
  await page.getByLabel('Product photo').setInputFiles({ name: 'paratha.png', mimeType: 'image/png', buffer: PNG });
  await page.getByLabel('Product name').fill('Aloo paratha');
  await page.getByLabel('Selling price (₹)').fill('40');
  await page.getByLabel('MRP (₹)').fill('40');
  await page.getByLabel('Initial stock').fill('10');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByText(/The photo will upload when your internet is better/)).toBeVisible();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByTestId('pending-photos')).toContainText('1 product photo waiting to upload');
  await expect(page.getByTestId('pending-photos')).toContainText('Aloo paratha');

  await context.setOffline(false);
  await expect(page.getByText('1 product photo uploaded')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('pending-photos')).toHaveCount(0);
});
