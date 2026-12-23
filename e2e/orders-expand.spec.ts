import { test, expect } from '@playwright/test';
import { login } from './helpers';

test('orders list: a row opens to show its products', async ({ page }) => {
  await login(page);
  await page.goto('/orders');
  const toggle = page.getByRole('button', { name: 'Show products in order #1100' });
  await toggle.click();
  await expect(page.getByRole('table', { name: 'Products in order #1100' })).toBeVisible();
});
