import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';
import type { PosTabDetail } from '@/types/api';
import { productAdded } from './posSlice';
import { settleAmount, tabReceipt, toPaise } from './tabs';

describe('tab maths', () => {
  it('works in paise and refuses a discount above the amount due', () => {
    expect(toPaise('0.1') + toPaise('0.2')).toBe(30);
    expect(settleAmount({ amount_due: '120.00' }, '10')).toEqual({ payable: 110, discountInvalid: false });
    expect(settleAmount({ amount_due: '120.00' }, '120.01').discountInvalid).toBe(true);
    expect(settleAmount({ amount_due: '120.00' }, '')).toEqual({ payable: 120, discountInvalid: false });
  });

  it('builds one bill for the whole tab from the server figures', () => {
    const tab = {
      id: 7,
      kind: 'table',
      label: '4',
      display_name: 'Table 4',
      customer_name: '',
      customer_phone: '',
      status: 'settled',
      created_at: '2026-12-12T10:00:00Z',
      last_activity: '2026-12-12T10:30:00Z',
      settled_at: '2026-12-12T11:00:00Z',
      payment_method: 'upi',
      total: '110.00',
      item_total: '120.00',
      round_discounts: '10.00',
      orders: [
        { id: 101, tax_amount: '0.00' },
        { id: 102, tax_amount: '0.00' },
      ],
      items: [{ product_id: 1, name: 'Tea', quantity: 3, unit_price: '20.00', line_total: '60.00' }],
    } as unknown as PosTabDetail;
    const r = tabReceipt(tab);
    expect(r).toMatchObject({ orderId: 7, reference: 'Tab #7 · sales #101, #102', billFor: 'Table 4', total: '110.00', discount: '10.00', paymentMethod: 'upi', paidConfirmed: true });
    expect(r.lines).toEqual([{ name: 'Tea', quantity: 3, unitPrice: '20.00', lineTotal: '60.00' }]);
  });
});

describe('POS tabs page', () => {
  it('opens a tab for a table and sends the cashier to the POS with it chosen', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/pos/tabs', { authenticated: true });
    expect(await screen.findByText('No open tabs')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'New tab' })[0]);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Table number or name/), '4');
    await user.click(within(dialog).getByRole('button', { name: 'Open tab' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/pos'));
    expect(router.state.location.search).toBe('?tab=1');
  });

  it('offers the open tab instead of a second one under the same name', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/pos/tabs', { authenticated: true });
    db.openPosTab({ kind: 'table', label: 'Table 4' });
    await user.click(await screen.findByRole('button', { name: 'New tab' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Table number or name/), ' table  4 ');
    await user.click(within(dialog).getByRole('button', { name: 'Open tab' }));
    expect(await within(dialog).findByText(/"Table 4" already has an open tab/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Use the open tab' })).toBeInTheDocument();
  });

  it('settles every round of a tab with one payment', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/pos/tabs', { authenticated: true });
    const [, opened] = db.openPosTab({ kind: 'table', label: '4' }) as [number, PosTabDetail];
    const product = db.products.find((p) => p.is_active && p.stock > 5)!;
    // Two rounds; the second says "paid" but a tab round is always recorded unpaid.
    db.posCheckout({ items: [{ product_id: product.id, quantity: 2 }], payment_method: 'cash', payment_status: 'pending', tab_id: opened.id }, 'k1');
    db.posCheckout({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'cash', tab_id: opened.id }, 'k2');
    const [, before] = db.posTab(opened.id) as [number, PosTabDetail];
    expect(before.orders.every((o) => !o.is_paid)).toBe(true);
    const due = Number(before.amount_due);

    const card = (await screen.findByText('Table 4')).closest('li')!;
    expect(within(card).getByText('2 rounds · 3 items', { exact: false })).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Bill & settle' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByLabelText('Discount (₹)'), '5');
    await user.selectOptions(within(dialog).getByLabelText('Payment method'), 'upi');
    const settle = within(dialog).getByRole('button', { name: /^Settle/ });
    expect(settle).toBeDisabled(); // UPI needs the cashier to confirm the money arrived
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(settle);

    expect(await screen.findByText('Table 4 settled')).toBeInTheDocument();
    const [, after] = db.posTab(opened.id) as [number, PosTabDetail];
    expect(after.status).toBe('settled');
    expect(after.payment_method).toBe('upi');
    expect(after.orders.every((o) => o.is_paid)).toBe(true);
    expect(Number(after.total)).toBeCloseTo(due - 5, 2);
    await waitFor(() => expect(screen.getByText('No open tabs')).toBeInTheDocument());
  });

  it('adds the cart to the chosen tab as an unpaid round', async () => {
    const user = userEvent.setup();
    const { db, store, router } = renderApp('/pos?tab=1', { authenticated: true });
    db.openPosTab({ kind: 'table', label: '4' });
    const product = db.products.find((p) => p.is_active && p.stock > 5)!;
    store.dispatch(productAdded(db.posProduct(product)));
    const add = (await screen.findAllByRole('button', { name: /^Add to Table 4 · / }))[0];
    expect(screen.queryByRole('button', { name: /^Charge/ })).not.toBeInTheDocument();
    await user.click(add);
    expect(await screen.findByText(/^Added .* to Table 4$/)).toBeInTheDocument();
    const [, tab] = db.posTab(1) as [number, PosTabDetail];
    expect(tab.orders).toHaveLength(1);
    expect(tab.orders[0]).toMatchObject({ is_paid: false, pos_tab: 1, customer_name: 'Table 4' });
    // Back to "Pay now" for the next customer.
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(store.getState().pos.lines).toHaveLength(0);
  });
});
