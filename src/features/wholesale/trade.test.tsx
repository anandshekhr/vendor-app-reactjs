import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';

afterEach(() => {
  localStorage.removeItem('tnbs.mock.wholesale');
});

describe('Buying wholesale', () => {
  it('shows only offers the shop may see, priced by the server', async () => {
    renderApp('/wholesale/market', { authenticated: true });
    expect(await screen.findByRole('heading', { name: 'Wholesale market' })).toBeInTheDocument();
    expect((await screen.findAllByText('Gupta Traders Pvt Ltd')).length).toBeGreaterThan(0);
    // The "verified buyers" and "approved buyers" offers stay hidden until the shop qualifies.
    expect(await screen.findByText(/Verify your business/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Add$/ })).toHaveLength(7);
  });

  it('adds to the cart, places one order per supplier, pays and receives the goods into stock', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/wholesale/market', { authenticated: true });
    await user.click((await screen.findAllByRole('button', { name: /^Add$/ }))[0]);
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByRole('heading').textContent ?? '';
    const before = db.products.find((p) => p.name === name)?.stock ?? 0;
    const packs = Number((within(dialog).getByRole('textbox') as HTMLInputElement).value);
    const perPack = Number(/of (\d+) from/.exec(within(dialog).getByText(/ from /).textContent ?? '')?.[1] ?? 1);
    expect(await within(dialog).findByText('Total')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add to cart' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await router.navigate('/wholesale/cart');
    expect(await screen.findByRole('heading', { name: 'Wholesale cart' })).toBeInTheDocument();
    expect(await screen.findByText('Delivery')).toBeInTheDocument();
    const place = screen.getByRole('button', { name: 'Place order and pay' });
    await waitFor(() => expect(place).toBeEnabled());
    await user.click(place);

    // One supplier: straight to its purchase order, paid; the mock supplier delivers at once.
    expect(await screen.findByRole('button', { name: 'Count and receive' }, { timeout: 3000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Count and receive' }));
    const receipt = await screen.findByRole('dialog');
    await user.type(within(receipt).getByLabelText('Damaged'), '1');
    await user.click(within(receipt).getByRole('button', { name: 'Add to my stock' }));
    expect(await screen.findByText(/units added to your stock/)).toBeInTheDocument();
    expect(await screen.findAllByText('Disputed')).not.toHaveLength(0);
    // Everything sent but one damaged pack goes into the shop's stock, as single units.
    const after = db.products.find((p) => p.name === name)?.stock ?? 0;
    expect(after - before).toBe((packs - 1) * perPack);
    expect(packs).toBeGreaterThan(1);
  });

  it('asks suppliers for a price and accepts a quote into a purchase order', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/wholesale/rfq/new', { authenticated: true });
    await user.type(await screen.findByLabelText(/Title/), 'Festival stock');
    await user.type(screen.getByLabelText('Search the catalogue'), db.masterCatalog[0].name.slice(0, 6));
    await user.click(await screen.findByRole('button', { name: new RegExp(db.masterCatalog[0].name) }));
    await user.type(screen.getByLabelText('Units needed'), '240');
    await user.click(screen.getByRole('button', { name: 'Send request' }));

    const accept = await screen.findByRole('button', { name: /Accept and pay/ });
    await user.click(accept);
    expect(await screen.findByText(/Quote accepted and paid/)).toBeInTheDocument();
  });

  it('suggests restocking from the cheapest offers without ordering anything', async () => {
    const { db } = renderApp('/wholesale/restock', { authenticated: true });
    db.products[0].stock = 1;
    expect(await screen.findByRole('heading', { name: 'Restock' })).toBeInTheDocument();
    expect(await screen.findByText(db.products[0].name)).toBeInTheDocument();
  });
});

describe('Selling wholesale', () => {
  it('accepts, dispatches in part and marks a shipment delivered', async () => {
    localStorage.setItem('tnbs.mock.wholesale', 'approved');
    const user = userEvent.setup();
    renderApp('/wholesale/sales', { authenticated: true });
    await user.click(await screen.findByRole('link', { name: /^WPO-/ }));
    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    await user.click(await screen.findByRole('button', { name: 'Dispatch' }));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getAllByRole('textbox')[0];
    const all = Number((input as HTMLInputElement).value);
    await user.clear(input);
    await user.type(input, String(all - 1));
    await user.click(within(dialog).getByRole('button', { name: 'Dispatch' }));
    expect(await screen.findAllByText('Partly dispatched')).not.toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Mark delivered' }));
    expect(await screen.findByText('Marked delivered')).toBeInTheDocument();
  });

  it('needs a reason to reject an order', async () => {
    localStorage.setItem('tnbs.mock.wholesale', 'approved');
    const user = userEvent.setup();
    renderApp('/wholesale/sales', { authenticated: true });
    await user.click(await screen.findByRole('link', { name: /^WPO-/ }));
    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reject order' }));
    expect(await within(dialog).findByText('Write a few words.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Out of stock');
    await user.click(within(dialog).getByRole('button', { name: 'Reject order' }));
    expect(await screen.findAllByText('Rejected by supplier')).not.toHaveLength(0);
  });

  it('quotes a price request from its own offers', async () => {
    localStorage.setItem('tnbs.mock.wholesale', 'approved');
    const user = userEvent.setup();
    renderApp('/wholesale/quotations', { authenticated: true });
    await user.click(await screen.findByRole('link', { name: 'Festival stock' }));
    await user.click(await screen.findByRole('button', { name: 'Send quote' }));
    expect(await screen.findByText('Quote sent')).toBeInTheDocument();
  });
});
