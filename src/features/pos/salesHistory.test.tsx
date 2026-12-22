import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';

describe('POS sales history', () => {
  it('shows the products of a sale when its row is expanded, without leaving the list', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/pos/sales', { authenticated: true });
    const [tea, biscuit] = db.products.filter((p) => p.is_active && p.stock > 5);
    const [, sale] = db.posCheckout(
      {
        items: [
          { product_id: tea.id, quantity: 2 },
          { product_id: biscuit.id, quantity: 1 },
        ],
        payment_method: 'cash',
      },
      'history-1',
    ) as [number, { id: number }];
    const orderId = sale.id;

    const toggle = await screen.findByRole('button', { name: `Show products sold in sale #${orderId}` });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const items = await screen.findByRole('table', { name: `Products sold in sale #${orderId}` });
    expect(within(items).getByText(tea.name)).toBeInTheDocument();
    expect(within(items).getByText(biscuit.name)).toBeInTheDocument();
    expect(within(items).getByText('2 products · 3 units')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/pos/sales'); // the toggle doesn't open the sale

    await user.click(screen.getByRole('button', { name: `Hide products sold in sale #${orderId}` }));
    await waitFor(() => expect(screen.queryByRole('table', { name: /products sold/i })).not.toBeInTheDocument());
  });
});
