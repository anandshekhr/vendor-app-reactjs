import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';
import { capabilitiesFor } from '@/features/auth/capabilities';
import { discountLabel, formErrors, formFrom, inputFrom, rulesLabel } from './coupons';

describe('coupon helpers', () => {
  it('describes the discount and the rules in plain words', () => {
    expect(discountLabel({ discount_type: 'percentage', discount_value: '20.00', max_discount: '150.00' })).toMatch(/^20% off \(up to ₹150/);
    expect(discountLabel({ discount_type: 'fixed', discount_value: '50.00', max_discount: null })).toMatch(/^₹50(\.00)? off$/);
    expect(rulesLabel({ min_order_amount: '0', new_customers_only: false, per_customer_limit: null, usage_limit: 0 })).toBe('Any order');
    expect(rulesLabel({ min_order_amount: '300', new_customers_only: true, per_customer_limit: 1, usage_limit: 100 })).toMatch(
      /^Orders of ₹300(\.00)? or more · first order only · once per customer · 100 uses in all$/,
    );
  });

  it('checks the form and sends whole days in local time', () => {
    const blank = formFrom(null, new Date(2026, 11, 25, 15, 0));
    expect(blank.starts).toBe('2026-12-25');
    expect(blank.ends).toBe('2027-01-24');
    expect(formErrors(blank)).toMatchObject({ code: expect.any(String), discount_value: expect.any(String) });

    const form = { ...blank, code: 'diwali20', discount_value: '20', max_discount: '150', usage_limit: '', per_customer_limit: '1' };
    expect(formErrors(form)).toEqual({});
    expect(formErrors({ ...form, discount_value: '120' }).discount_value).toMatch(/at most 100/);
    expect(formErrors({ ...form, code: 'has space' }).code).toBeDefined();
    expect(formErrors({ ...form, ends: '2026-12-01' }).ends).toBeDefined();
    expect(formErrors({ ...form, per_customer_limit: '1.5' }).per_customer_limit).toBeDefined();

    const body = inputFrom(form);
    expect(body).toMatchObject({ code: 'DIWALI20', discount_value: '20', max_discount: '150', usage_limit: 0, per_customer_limit: 1, min_order_amount: '0' });
    expect(new Date(body.valid_from).getHours()).toBe(0);
    expect(new Date(body.valid_to).getHours()).toBe(23);
    // A cap only makes sense for a percentage discount.
    expect(inputFrom({ ...form, discount_type: 'fixed' }).max_discount).toBeNull();
  });

  it('is offered to owners and managers of product shops, not to counter staff', () => {
    expect(capabilitiesFor('product').has('coupons')).toBe(true);
    expect(capabilitiesFor('hybrid', ['dashboard', 'orders', 'coupons']).has('coupons')).toBe(true);
    expect(capabilitiesFor('product', ['dashboard', 'orders', 'pos']).has('coupons')).toBe(false);
    expect(capabilitiesFor('service').has('coupons')).toBe(false);
  });
});

describe('Coupons page', () => {
  afterEach(() => localStorage.removeItem('tnbs.mock.role'));

  it('lists the shop coupons with usage and filters by status', async () => {
    const user = userEvent.setup();
    renderApp('/coupons', { authenticated: true });
    const table = await screen.findByRole('table', { name: 'Your coupons' });
    expect(await within(table).findByText('DIWALI20')).toBeInTheDocument();
    expect(within(table).getByText('FIRST50')).toBeInTheDocument();
    expect(within(table).getByText(/₹1,830(\.00)? given/)).toBeInTheDocument();
    expect(within(table).getAllByText('Live').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('Ended').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Ended' }));
    await waitFor(() => expect(within(table).queryByText('DIWALI20')).not.toBeInTheDocument());
    expect(within(table).getByText('FIRST50')).toBeInTheDocument();
  });

  it('creates a coupon and shows the reason when the code is taken', async () => {
    const user = userEvent.setup();
    renderApp('/coupons', { authenticated: true });
    await screen.findByText('DIWALI20');
    await user.click(screen.getByRole('button', { name: 'New coupon' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Code/), 'welcome50');
    await user.type(within(dialog).getByLabelText(/^Discount \(%\)/), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Create coupon' }));
    expect(await within(dialog).findByText('This code is already in use. Choose another one.')).toBeInTheDocument();

    const code = within(dialog).getByLabelText(/^Code/);
    await user.clear(code);
    await user.type(code, 'weekend10');
    await user.type(within(dialog).getByLabelText(/^Most it can take off/), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Create coupon' }));
    expect(await screen.findByText('WEEKEND10 created')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const table = screen.getByRole('table', { name: 'Your coupons' });
    expect(await within(table).findByText('WEEKEND10')).toBeInTheDocument();
    expect(within(table).getAllByText(/^10% off \(up to ₹100/).length).toBeGreaterThan(0);
  });

  it('checks the form before sending', async () => {
    const user = userEvent.setup();
    renderApp('/coupons', { authenticated: true });
    await screen.findByText('DIWALI20');
    await user.click(screen.getByRole('button', { name: 'New coupon' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Discount \(%\)/), '150');
    await user.click(within(dialog).getByRole('button', { name: 'Create coupon' }));
    expect(within(dialog).getByText('Enter a code customers will type.')).toBeInTheDocument();
    expect(within(dialog).getByText('A percentage discount can be at most 100.')).toBeInTheDocument();
  });

  it('switches a coupon off, edits it and deletes it', async () => {
    const user = userEvent.setup();
    renderApp('/coupons', { authenticated: true });
    const table = await screen.findByRole('table', { name: 'Your coupons' });
    await within(table).findByText('DIWALI20');

    await user.click(within(table).getByRole('switch', { name: 'Switch off DIWALI20' }));
    expect(await screen.findByText('DIWALI20 switched off')).toBeInTheDocument();
    expect((await within(table).findAllByText('Switched off')).length).toBeGreaterThan(0);

    await user.click(within(table).getByRole('button', { name: 'Edit DIWALI20' }));
    const dialog = await screen.findByRole('dialog');
    const value = within(dialog).getByLabelText(/^Discount \(%\)/);
    expect(value).toHaveValue('20');
    await user.clear(value);
    await user.type(value, '25');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Coupon saved')).toBeInTheDocument();
    expect(await within(table).findByText(/^25% off \(up to ₹150/)).toBeInTheDocument();

    await user.click(within(table).getByRole('button', { name: 'Delete FIRST50' }));
    expect(await screen.findByText(/Past orders keep showing the code/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Coupon deleted')).toBeInTheDocument();
    await waitFor(() => expect(within(table).queryByText('FIRST50')).not.toBeInTheDocument());
  });

  it('is in the menu for owners', async () => {
    renderApp('/dashboard', { authenticated: true });
    expect((await screen.findAllByRole('link', { name: 'Coupons' })).length).toBeGreaterThan(0);
  });

  it('is not in the menu for counter staff', async () => {
    localStorage.setItem('tnbs.mock.role', 'staff');
    renderApp('/dashboard', { authenticated: true });
    expect((await screen.findAllByRole('link', { name: 'Orders' })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Coupons' })).not.toBeInTheDocument();
  });
});
