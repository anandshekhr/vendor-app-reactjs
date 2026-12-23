import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';
import { estimateTax, type CartLine } from './posSlice';
import type { PosProduct } from '@/types/api';

const product = (over: Partial<PosProduct>): PosProduct => ({
  id: 1, name: 'Soap', sku: 'S', barcode: null, category_name: null, price: '100', mrp: '100', final_price: '100', stock: 9, image: null, ...over,
});

describe('POS GST estimate', () => {
  it('adds GST only for products priced without it', () => {
    const lines: CartLine[] = [
      { id: 'a', product: product({ tax_percentage: '18.00', price_includes_gst: false }), quantity: 2, addons: [] },
      { id: 'b', product: product({ id: 2, tax_percentage: '5.00', price_includes_gst: true }), quantity: 1, addons: [] },
      { id: 'c', product: product({ id: 3 }), quantity: 1, addons: [] },
    ];
    expect(estimateTax(lines)).toBe(36);
  });
});

describe('Cancelling and refunding a POS sale', () => {
  afterEach(() => localStorage.removeItem('tnbs.mock.role'));

  function sale(db: ReturnType<typeof renderApp>['db'], key: string) {
    const [a, b] = db.products.filter((p) => p.is_active && p.stock > 5);
    a.tax_percentage = '18.00';
    a.price_includes_gst = false;
    const [, s] = db.posCheckout({ items: [{ product_id: a.id, quantity: 2 }, { product_id: b.id, quantity: 1 }], payment_method: 'cash' }, key) as [number, { id: number; total_amount: string; tax_amount: string }];
    return { s, a, b };
  }

  it('refunds some items, puts them back in stock, then cancels the rest', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/pos/sales', { authenticated: true });
    const { s, a } = sale(db, 'refund-1');
    expect(Number(s.tax_amount)).toBeGreaterThan(0);
    const stockBefore = a.stock;
    await act(() => router.navigate(`/pos/sales/${s.id}`));

    await user.click(await screen.findByRole('button', { name: 'Refund items' }));
    const dialog = await screen.findByRole('dialog');
    const qty = within(dialog).getByRole('spinbutton', { name: `Refund quantity for ${a.name}` });
    await user.clear(qty);
    await user.type(qty, '1');
    await user.type(within(dialog).getByLabelText('Reason'), 'Damaged pack');
    await user.click(within(dialog).getByRole('button', { name: 'Refund' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Items refunded')).toBeInTheDocument();
    expect(a.stock).toBe(stockBefore + 1);

    await user.click(screen.getByRole('button', { name: 'Cancel sale' }));
    const cancel = await screen.findByRole('dialog');
    await user.type(within(cancel).getByLabelText('Reason'), 'Customer changed their mind');
    await user.click(within(cancel).getByRole('button', { name: 'Cancel sale' }));
    expect(await screen.findByText('Sale cancelled')).toBeInTheDocument();
    const order = db.orders.find((o) => o.id === s.id)!;
    expect(order.status).toBe('cancelled');
    expect(Number(order.total_amount)).toBe(0);
    expect(Number(order.refunded_amount)).toBe(Number(s.total_amount));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel sale' })).not.toBeInTheDocument());
  });

  it('staff do not see the refund buttons', async () => {
    localStorage.setItem('tnbs.mock.role', 'staff');
    const { db, router } = renderApp('/pos/sales', { authenticated: true });
    const { s } = sale(db, 'refund-staff');
    await act(() => router.navigate(`/pos/sales/${s.id}`));
    expect(await screen.findAllByText(`Sale #${s.id}`)).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Refund items' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel sale' })).not.toBeInTheDocument();
  });
});
