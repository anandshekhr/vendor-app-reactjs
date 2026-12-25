import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';
import { toCheckoutRequest } from '@/services/offline/syncEngine';
import type { OfflineSale } from '@/services/offline/db';

describe('POS sales history order', () => {
  it('lists the newest sale first, with an offline sale placed at when it was sold', async () => {
    const { db } = renderApp('/pos/sales', { authenticated: true });
    const [item] = db.products.filter((p) => p.is_active && p.stock > 5);
    const sell = (key: string, extra = {}) =>
      (db.posCheckout({ items: [{ product_id: item.id, quantity: 1 }], payment_method: 'cash', ...extra }, key) as [number, { id: number }])[1].id;
    const older = sell('order-1');
    const offline = sell('order-2', { sold_at: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    const newest = sell('order-3');
    const toggles = await screen.findAllByRole('button', { name: /Show products sold in sale #\d+/ });
    const ids = toggles.map((t) => Number(t.getAttribute('aria-label')!.match(/#(\d+)/)![1]));
    expect(ids.slice(0, 2)).toEqual([newest, older]);
    expect(ids.indexOf(offline)).toBeGreaterThan(ids.indexOf(older));
  });
});

describe('WhatsApp receipts', () => {
  it('offers to WhatsApp the receipt at checkout once a name and number are entered', async () => {
    const user = userEvent.setup();
    renderApp('/pos', { authenticated: true });
    await user.type(await screen.findByLabelText('Barcode'), '890100000100');
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    await screen.findAllByLabelText('Quantity of Amul Taaza Milk 500ml');
    expect(screen.queryByLabelText('Send the receipt on WhatsApp')).not.toBeInTheDocument();
    await user.type(screen.getAllByLabelText('Customer name')[0], 'Asha Rao');
    await user.type(screen.getAllByLabelText('Customer phone')[0], '9876543210');
    expect(screen.getAllByLabelText('Send the receipt on WhatsApp')[0]).toBeChecked();
    const charge = screen.getAllByRole('button', { name: /Charge/ })[0];
    await waitFor(() => expect(charge).toBeEnabled());
    await user.click(charge);
    expect(await screen.findByText('Receipt sent on WhatsApp')).toBeInTheDocument();
  });

  it('sends or resends the receipt from the sale, and links to it online', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/pos/sales', { authenticated: true });
    const [item] = db.products.filter((p) => p.is_active && p.stock > 5);
    const [, sale] = db.posCheckout({ items: [{ product_id: item.id, quantity: 1 }], payment_method: 'cash' }, 'receipt-1') as [number, { id: number }];
    await act(() => router.navigate(`/pos/sales/${sale.id}`));

    await screen.findByText('Customer receipt');
    expect(screen.getByRole('link', { name: 'View receipt online' })).toHaveAttribute('href', expect.stringMatching(/\/invoice\/$/));
    const send = screen.getByRole('button', { name: 'Send receipt on WhatsApp' });
    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText('Customer name'), 'Ravi');
    await user.type(screen.getByLabelText('WhatsApp number'), '98765 43210');
    await user.click(send);
    expect(await screen.findByText('Receipt sent on WhatsApp')).toBeInTheDocument();
    const order = db.orders.find((o) => o.id === sale.id)!;
    expect(order.customer_phone).toBe('9876543210');
    expect(await screen.findByRole('button', { name: 'Send receipt again' })).toBeInTheDocument();
  });

  it('keeps the cashier\'s choice for offline sales when they sync', () => {
    const base = { clientReference: 'r', shopId: 1, createdAt: Date.now(), items: [], paymentMethod: 'cash', customerName: 'A', customerPhone: '9876543210', provisionalTotal: '1', status: 'pending', attempts: 0, catalogueSyncedAt: null } as OfflineSale;
    expect(toCheckoutRequest({ ...base, sendReceipt: true }).send_receipt).toBe(true);
    expect(toCheckoutRequest(base).send_receipt).toBe(false); // saved before the option existed
  });
});
