import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';
import { wholesaleCapabilities } from '@/features/auth/capabilities';
import { formErrors, formFrom, inputFrom, packLabel, units } from './offers';

afterEach(() => {
  localStorage.removeItem('tnbs.mock.wholesale');
  localStorage.removeItem('tnbs.mock.role');
});

describe('wholesale helpers', () => {
  it('checks offers the same way the server does', () => {
    const base = { ...formFrom(null), master_product_id: 7000, master_name: 'Tata Salt 1kg', units_per_pack: '24', price: '600', min_quantity: '5' };
    expect(formErrors(formFrom(null))).toMatchObject({ master_product_id: expect.any(String), price: expect.any(String) });
    expect(formErrors(base)).toEqual({});
    expect(formErrors({ ...base, selling_unit: 'custom' }).custom_unit_label).toBeDefined();
    expect(formErrors({ ...base, max_quantity: '2' }).max_quantity).toBeDefined();
    expect(formErrors({ ...base, quantity_step: '2' }).min_quantity).toMatch(/multiple of the order step/);
    expect(formErrors({ ...base, tiers: [{ min_quantity: '5', price: '550' }] }).tiers).toMatch(/above the minimum/);
    expect(formErrors({ ...base, tiers: [{ min_quantity: '20', price: '650' }] }).tiers).toMatch(/same or less/);
    expect(formErrors({ ...base, tiers: [{ min_quantity: '50', price: '560' }, { min_quantity: '20', price: '580' }] })).toEqual({});
    expect(formErrors({ ...base, tiers: [{ min_quantity: '20', price: '580' }, { min_quantity: '20', price: '570' }] }).tiers).toBeDefined();

    const body = inputFrom({ ...base, tiers: [{ min_quantity: '50', price: '560' }, { min_quantity: '20', price: '580' }, { min_quantity: '', price: '' }] });
    expect(body.tiers).toEqual([{ min_quantity: 20, price: '580' }, { min_quantity: 50, price: '560' }]);
    expect(body).toMatchObject({ units_per_pack: 24, min_quantity: 5, max_quantity: null, tax_percentage: null, min_order_value: '0' });
    expect(packLabel({ unit_label: 'Carton', units_per_pack: 24 })).toBe('Carton of 24');
    expect(packLabel({ unit_label: 'Kilogram', units_per_pack: 1 })).toBe('Kilogram');
    expect([units(1, 'Carton'), units(0, 'Carton'), units(2, 'Box')]).toEqual(['1 carton', '0 cartons', '2 boxes']);
  });

  it('shows wholesale only when the server has it on, and the catalogue only once approved', () => {
    expect(wholesaleCapabilities(undefined)).toEqual([]);
    expect(wholesaleCapabilities({ canSell: false })).toEqual(['wholesale']);
    expect(wholesaleCapabilities({ canSell: true })).toEqual(['wholesale', 'wholesaleOffers', 'wholesaleSell']);
    expect(wholesaleCapabilities({ canSell: false, canBuy: true })).toEqual(['wholesale', 'wholesaleBuy']);
    // A manager with the Orders area handles wholesale orders, but not the catalogue or the application.
    expect(wholesaleCapabilities({ canSell: true }, ['dashboard', 'orders', 'pos'])).toEqual(['wholesaleSell']);
    expect(wholesaleCapabilities({ canSell: true }, ['dashboard', 'pos'])).toEqual([]);
  });
});

describe('Wholesale selling', () => {
  it('stays out of the menu while the server has it off', async () => {
    localStorage.setItem('tnbs.mock.wholesale', 'off');
    renderApp('/dashboard', { authenticated: true });
    expect(await screen.findAllByRole('link', { name: /Dashboard/ })).not.toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Wholesale selling/ })).not.toBeInTheDocument();
  });

  it('fills in the application, shows what is missing and sends it for review', async () => {
    const user = userEvent.setup();
    renderApp('/wholesale/seller', { authenticated: true });
    expect(await screen.findByText('Sell to other businesses')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Wholesale catalogue/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByText('Enter your GSTIN.')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Distributor'));
    await user.type(screen.getByLabelText(/GSTIN/), '07abcde1234f1z5');
    await user.type(screen.getByLabelText(/Dispatch address/), 'Plot 4, Okhla Phase 2');
    await user.type(screen.getByLabelText(/Dispatch PIN code/), '110020');
    await user.type(screen.getByLabelText(/PIN codes you deliver to/), '110020 11001');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Not valid PIN codes: 11001/)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/PIN codes you deliver to/));
    await user.type(screen.getByLabelText(/PIN codes you deliver to/), '110020, 110019');
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByText('Waiting for review', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send for review' })).not.toBeInTheDocument();
  });

  it('adds the catalogue to the menu as soon as the application is approved', async () => {
    const user = userEvent.setup();
    renderApp('/wholesale/seller', { authenticated: true });
    await screen.findByText('Sell to other businesses');
    const name = screen.getByLabelText(/Registered business name/);
    await user.clear(name);
    await user.type(name, 'Auto Approve');
    await user.click(screen.getByLabelText('Wholesaler'));
    await user.type(screen.getByLabelText(/GSTIN/), '07ABCDE1234F1Z5');
    await user.type(screen.getByLabelText(/Dispatch address/), 'Okhla');
    await user.type(screen.getByLabelText(/Dispatch PIN code/), '110020');
    await user.type(screen.getByLabelText(/PIN codes you deliver to/), '110020');
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByText('You can sell wholesale')).toBeInTheDocument();
    expect((await screen.findAllByRole('link', { name: /Wholesale catalogue/ })).length).toBeGreaterThan(0);
  });

  it('uploads documents (owner only) and refuses other file types', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderApp('/wholesale/seller', { authenticated: true });
    await screen.findByText('Sell to other businesses');
    const input = screen.getByLabelText('Choose document file');
    await user.upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(await screen.findByText('Upload a PDF, JPG or PNG.')).toBeInTheDocument();
    await user.upload(input, new File(['%PDF'], 'gst.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(/gst\.pdf/)).toBeInTheDocument();
  });

  it('is not offered to counter staff', async () => {
    localStorage.setItem('tnbs.mock.role', 'staff');
    renderApp('/dashboard', { authenticated: true });
    expect(await screen.findAllByRole('link', { name: /Dashboard/ })).not.toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Wholesale/ })).not.toBeInTheDocument();
  });
});

describe('Wholesale catalogue', () => {
  it('lists offers, adds one with slabs and shows server errors next to the field', async () => {
    localStorage.setItem('tnbs.mock.wholesale', 'approved');
    const user = userEvent.setup();
    renderApp('/wholesale/offers', { authenticated: true });
    const table = await screen.findByRole('table', { name: 'Your wholesale offers' });
    expect(await within(table).findByText('Tata Salt 1kg')).toBeInTheDocument();
    expect(within(table).getByText('Carton of 24')).toBeInTheDocument();
    expect(within(table).getByText(/down to ₹560(\.00)? from 50/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New offer' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Add offer' }));
    expect(within(dialog).getByText('Choose a product from the catalogue.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Search the catalogue'), 'atta');
    await user.click(await within(dialog).findByRole('button', { name: /Aashirvaad Atta 5kg/ }));
    await user.type(within(dialog).getByLabelText(/Retail units in one/), '0');
    await user.clear(within(dialog).getByLabelText(/Retail units in one/));
    await user.type(within(dialog).getByLabelText(/Retail units in one/), '4');
    await user.type(within(dialog).getByLabelText(/Price per carton/), '950');
    await user.clear(within(dialog).getByLabelText(/Minimum order(?! value)/));
    await user.type(within(dialog).getByLabelText(/Minimum order(?! value)/), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Add slab' }));
    await user.type(within(dialog).getByLabelText('Slab 1 from quantity'), '10');
    await user.type(within(dialog).getByLabelText('Slab 1 price'), '990');
    await user.click(within(dialog).getByRole('button', { name: 'Add offer' }));
    expect(within(dialog).getByText(/same or less/)).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Slab 1 price'));
    await user.type(within(dialog).getByLabelText('Slab 1 price'), '920');
    await user.click(within(dialog).getByRole('button', { name: 'Add offer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await within(table).findByText('Aashirvaad Atta 5kg')).toBeInTheDocument();

    // The same pack again: the server refuses it, shown on the pack field.
    await user.click(screen.getByRole('button', { name: 'New offer' }));
    const again = await screen.findByRole('dialog');
    await user.type(within(again).getByLabelText('Search the catalogue'), 'tata salt');
    await user.click(await within(again).findByRole('button', { name: /Tata Salt 1kg/ }));
    await user.clear(within(again).getByLabelText(/Retail units in one/));
    await user.type(within(again).getByLabelText(/Retail units in one/), '24');
    await user.type(within(again).getByLabelText(/Price per carton/), '600');
    await user.click(within(again).getByRole('button', { name: 'Add offer' }));
    expect(await within(again).findByText(/already offer this product in this pack/)).toBeInTheDocument();
  });

  it('checks a price with the server, including the slab and the problems', async () => {
    localStorage.setItem('tnbs.mock.wholesale', 'approved');
    const user = userEvent.setup();
    renderApp('/wholesale/offers', { authenticated: true });
    await user.click(await screen.findByRole('button', { name: 'Price check Tata Salt 1kg' }));
    const dialog = await screen.findByRole('dialog');
    const qty = within(dialog).getByLabelText(/Quantity/);
    await user.clear(qty);
    await user.type(qty, '20');
    expect(await within(dialog).findByText('slab from 20')).toBeInTheDocument();
    expect(within(dialog).getByText(/480 at/)).toBeInTheDocument();
    await user.clear(qty);
    await user.type(qty, '3');
    expect(await within(dialog).findByText('The minimum order is 5 cartons.')).toBeInTheDocument();
  });

  it('is not reachable before approval', async () => {
    renderApp('/wholesale/offers', { authenticated: true });
    expect(await screen.findByText(/don.t have access|not available|isn.t available/i)).toBeInTheDocument();
  });
});
