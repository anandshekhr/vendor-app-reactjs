import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';

describe('Orders list', () => {
  it('shows the products of an order when its row is expanded, without leaving the list', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/orders', { authenticated: true });
    const toggle = await screen.findByRole('button', { name: 'Show products in order #1100' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const items = await screen.findByRole('table', { name: 'Products in order #1100' });
    const order = db.orders.find((o) => o.id === 1100)!;
    for (const item of order.items ?? []) {
      expect(within(items).getByText(new RegExp(item.product_snapshot?.name ?? 'Product'))).toBeInTheDocument();
    }
    expect(within(items).getByText(/\d+ products? · \d+ units?/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/orders'); // the toggle doesn't open the order

    await user.click(screen.getByRole('button', { name: 'Hide products in order #1100' }));
    await waitFor(() => expect(screen.queryByRole('table', { name: /products in order/i })).not.toBeInTheDocument());
  });
});
