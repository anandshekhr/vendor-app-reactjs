import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { renderApp } from './renderApp';

describe('authentication', () => {
  it('redirects protected routes to login when signed out', async () => {
    const { router } = renderApp('/wallet');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('logs in with mobile number and OTP, then lands on the dashboard', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText(/^Mobile number/), '9876500000');
    await user.click(screen.getByRole('button', { name: 'Send OTP' }));
    await user.type(await screen.findByLabelText(/^One-time password/), '1234');
    await user.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByRole('heading', { name: /Welcome back/ })).toBeInTheDocument();
  });

  it('rejects an invalid mobile number before calling the server', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText(/^Mobile number/), '12345');
    await user.click(screen.getByRole('button', { name: 'Send OTP' }));
    expect(await screen.findByText('Enter a valid 10-digit mobile number.')).toBeInTheDocument();
  });

  it('shows an error for a wrong OTP', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText(/^Mobile number/), '9876500000');
    await user.click(screen.getByRole('button', { name: 'Send OTP' }));
    await user.type(await screen.findByLabelText(/^One-time password/), '9999');
    await user.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByText('Invalid OTP.')).toBeInTheDocument();
  });
});

describe('capability gating', () => {
  it('blocks product routes for service providers', async () => {
    renderApp('/inventory', { authenticated: true, businessType: 'service' });
    expect(await screen.findByText('Not available for your business type')).toBeInTheDocument();
  });
});

describe('wallet', () => {
  it('shows server balances and signed transaction amounts', async () => {
    renderApp('/wallet', { authenticated: true });
    expect(await screen.findByText('Available to withdraw')).toBeInTheDocument();
    expect(await screen.findByText('₹10,100.50')).toBeInTheDocument(); // 12,450.50 − 2,000 pending − 350 kept (server value)
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('Debit').length).toBeGreaterThan(0);
  });

  it('adds money (mock mode skips Razorpay) and the available balance goes up', async () => {
    const user = userEvent.setup();
    renderApp('/wallet', { authenticated: true });
    expect(await screen.findByText('₹10,100.50')).toBeInTheDocument();
    // Lifetime totals come from the server, with no "not provided" notice.
    expect(await screen.findByText('Lifetime totals')).toBeInTheDocument();
    for (const label of ['Money added', 'Earnings', 'Withdrawn', 'Subscription charges', 'Refunds', 'Adjustments']) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText(/\[G-4\]/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add money' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Amount \(₹\)/), '5');
    expect(within(dialog).getByText(/Add between ₹10/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '₹500.00' }));
    // Charges are shown as amounts only (2% gateway charges + 18% GST on them), never as percentages.
    const summary = await within(dialog).findByLabelText('Payment summary');
    expect(within(summary).getByText('Added to wallet').nextSibling).toHaveTextContent('₹500.00');
    expect(within(summary).getByText('Payment gateway charges').nextSibling).toHaveTextContent('₹10.00');
    expect(within(summary).getByText('GST on gateway charges').nextSibling).toHaveTextContent('₹1.80');
    expect(within(summary).getByText('You pay').nextSibling).toHaveTextContent('₹511.80');
    expect(within(dialog).queryByText(/%/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Pay ₹511.80' }));
    // The wallet gets the amount chosen; the charges go to the gateway.
    expect(await screen.findByText('₹500.00 added to your wallet')).toBeInTheDocument();
    expect(await screen.findByText('₹10,600.50')).toBeInTheDocument();
  });
});

describe('chat', () => {
  it('surfaces a backend failure instead of hiding it', async () => {
    renderApp('/chat', {
      authenticated: true,
      adapterOverride: (cfg) => {
        if (cfg.url?.startsWith('/api/v2/chat/conversations/')) {
          const response = { status: 500, statusText: 'err', data: '<html></html>', headers: {}, config: cfg };
          return Promise.reject(new AxiosError('fail', '500', cfg, null, response));
        }
        return undefined;
      },
    });
    expect(await screen.findByText('Chat service unavailable')).toBeInTheDocument();
  });

  it('denies access with a permission message on 403', async () => {
    renderApp('/chat/thread-1', {
      authenticated: true,
      adapterOverride: (cfg) => {
        if (cfg.url?.includes('/messages/')) {
          const response = { status: 403, statusText: 'Forbidden', data: { detail: 'You are not a participant.' }, headers: {}, config: { ...cfg, headers: new AxiosHeaders() } };
          return Promise.reject(new AxiosError('forbidden', '403', cfg, null, response));
        }
        return undefined;
      },
    });
    expect(await screen.findByText('You are not a participant.')).toBeInTheDocument();
  });
});

describe('scanner', () => {
  it('offers to create a product for an unknown barcode', async () => {
    const user = userEvent.setup();
    renderApp('/scanner', { authenticated: true });
    await user.type(await screen.findByLabelText('Barcode'), '0000000000');
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByRole('heading', { name: 'Unknown barcode' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create product with this barcode/ })).toHaveAttribute('href', '/products/new?barcode=0000000000');
  });

  it('looks up a known barcode and shows server stock', async () => {
    const user = userEvent.setup();
    renderApp('/scanner', { authenticated: true });
    await user.type(await screen.findByLabelText('Barcode'), '890100000101');
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('Stock on server')).toBeInTheDocument();
    expect(screen.getAllByText('Amul Butter 100g').length).toBeGreaterThan(0);
    expect(screen.getByText('Stock on server')).toBeInTheDocument();
  });
});

describe('orders', () => {
  it('lists orders and shows only permitted actions on detail', async () => {
    const user = userEvent.setup();
    renderApp('/orders?status=ready-for-pickup', { authenticated: true });
    const row = await screen.findByText('#1096');
    await user.click(row);
    expect(await screen.findByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept order' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Awaiting pickup', { selector: 'span' })).toBeInTheDocument());
  });
});

describe('withdrawals', () => {
  it('validates the minimum amount', async () => {
    const user = userEvent.setup();
    renderApp('/wallet/withdrawals?new=1', { authenticated: true });
    await user.type(await screen.findByLabelText(/^Amount \(₹\)/), '20');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByText('Minimum withdrawal is ₹100')).toBeInTheDocument();
  });
});

describe('product creation', () => {
  it('creates a product with its barcode in one request to the server', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/products/new?barcode=8900000099999', { authenticated: true });
    await user.type(await screen.findByLabelText(/^Product name/), 'Test Ghee 500ml');
    await user.type(screen.getByLabelText(/^Selling price/), '310');
    await user.type(screen.getByLabelText(/^MRP/), '320');
    await user.clear(screen.getByLabelText(/^Initial stock/));
    await user.type(screen.getByLabelText(/^Initial stock/), '8');
    expect(screen.getByLabelText(/^Barcode$/)).toHaveValue('8900000099999');
    await user.click(screen.getByRole('button', { name: 'Create product' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/products'));
    const created = db.products.find((p) => p.name === 'Test Ghee 500ml')!;
    expect(created).toMatchObject({ stock: 8, barcode: '8900000099999' });
    expect(created.sku).toMatch(/^SKU-/); // server-generated
  });

  it('generates a shop barcode with the new product when asked', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/products/new', { authenticated: true });
    await user.type(await screen.findByLabelText(/^Product name/), 'Loose Jaggery 1kg');
    await user.type(screen.getByLabelText(/^Selling price/), '90');
    await user.type(screen.getByLabelText(/^MRP/), '95');
    await user.click(screen.getByLabelText('Generate a shop barcode for this product'));
    await user.click(screen.getByRole('button', { name: 'Create product' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/products'));
    const created = db.products.find((p) => p.name === 'Loose Jaggery 1kg')!;
    expect(created.barcode).toMatch(/^TNBS\d{9}$/);
    expect(created.barcode_type).toBe('CODE128');
  });

  it('shows validation errors without calling the server', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/products/new', { authenticated: true });
    const before = db.products.length;
    await user.type(await screen.findByLabelText(/^Product name/), 'X Item');
    await user.type(screen.getByLabelText(/^Selling price/), '100');
    await user.type(screen.getByLabelText(/^MRP/), '90');
    await user.click(screen.getByRole('button', { name: 'Create product' }));
    expect(await screen.findByText('MRP cannot be lower than the selling price')).toBeInTheDocument();
    expect(db.products.length).toBe(before);
  });
});

describe('POS checkout', () => {
  it('checks out a cash sale and decrements server stock', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/pos', { authenticated: true });
    const milk = db.products.find((p) => p.barcode === '890100000100')!;
    const before = milk.stock;
    await user.type(await screen.findByLabelText('Barcode'), '890100000100');
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    const charge = (await screen.findAllByRole('button', { name: /Charge/ }))[0];
    await waitFor(() => expect(charge).toBeEnabled());
    await user.click(charge);
    expect(await screen.findByRole('heading', { name: /Sale #\d+ completed/ })).toBeInTheDocument();
    expect(milk.stock).toBe(before - 1);
  });

  it('requires cashier confirmation before charging UPI', async () => {
    const user = userEvent.setup();
    renderApp('/pos', { authenticated: true });
    await user.type(await screen.findByLabelText('Barcode'), '890100000100');
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    await screen.findAllByLabelText('Quantity of Amul Taaza Milk 500ml');
    const method = (await screen.findAllByLabelText(/^Payment method/))[0];
    await user.selectOptions(method, 'upi');
    const charge = screen.getAllByRole('button', { name: /Charge/ })[0];
    expect(charge).toBeDisabled();
    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(charge).toBeEnabled();
  });
});

describe('booking management', () => {
  it('starts a scheduled booking after confirmation', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/bookings/300', { authenticated: true, businessType: 'service' });
    await user.click(await screen.findByRole('button', { name: 'Mark in progress' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Mark in progress' }));
    await waitFor(() => expect(db.bookings.find((b) => b.id === 300)!.status).toBe('IN_PROGRESS'));
    expect(await screen.findByRole('button', { name: 'Mark completed' })).toBeInTheDocument();
  });
});

describe('master catalogue import', () => {
  it('adds selected products with the vendor price and opening stock', async () => {
    const user = userEvent.setup();
    const { db, router } = renderApp('/products/catalog', { authenticated: true });
    await user.click(await screen.findByLabelText('Select Tata Salt 1kg'));
    await user.click(screen.getByLabelText('Select Maggi Noodles 280g'));
    const price = screen.getByLabelText('Selling price for Tata Salt 1kg');
    await user.clear(price);
    await user.type(price, '29');
    const stock = screen.getByLabelText('Opening stock for Tata Salt 1kg');
    await user.clear(stock);
    await user.type(stock, '40');
    await user.click(screen.getByRole('button', { name: /Add 2 to my shop/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/products'));
    expect(db.products.find((p) => p.name === 'Tata Salt 1kg')).toMatchObject({ price: '29.00', stock: 40 });
    expect(db.products.find((p) => p.name === 'Maggi Noodles 280g')).toMatchObject({ price: '56.00', stock: 0 });
  });

  it('blocks a selling price above MRP and marks catalogue items already in the shop', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/products/catalog', { authenticated: true });
    expect(await screen.findByLabelText('Select Amul Taaza Milk 500ml')).toBeDisabled();
    await user.type(screen.getByLabelText('Search catalogue'), 'Bisleri');
    await user.click(await screen.findByLabelText('Select Bisleri 1L'));
    const price = screen.getByLabelText('Selling price for Bisleri 1L');
    await user.clear(price);
    await user.type(price, '25');
    expect(screen.getByText('Above MRP ₹20.00')).toBeInTheDocument();
    const before = db.products.length;
    await user.click(screen.getByRole('button', { name: /Add 1 to my shop/ }));
    expect(await screen.findByText('Fix the highlighted prices or stock first')).toBeInTheDocument();
    expect(db.products.length).toBe(before);
  });
});

describe('invoice', () => {
  it('prints delivery charges and a grand total that adds up', async () => {
    renderApp('/orders/1100/invoice', { authenticated: true });
    expect(await screen.findByText('INVOICE')).toBeInTheDocument();
    const totals = screen.getByText('Delivery charges').closest('dl')!;
    expect(within(totals).getByText('25.00')).toBeInTheDocument();
    expect(within(totals).getByText('Grand total')).toBeInTheDocument();
    expect(within(totals).queryByText('Adjustment')).not.toBeInTheDocument();
    expect(screen.getByText(/^Rupees .* Only$/)).toBeInTheDocument();
  });

  it('is reachable from the order page', async () => {
    renderApp('/orders/1100', { authenticated: true });
    expect(await screen.findByRole('link', { name: /Print invoice/ })).toHaveAttribute('href', '/orders/1100/invoice');
    expect(await screen.findByText('Delivery charges')).toBeInTheDocument();
  });
});

describe('subscription orders', () => {
  it('are listed with a badge and can be filtered', async () => {
    const user = userEvent.setup();
    renderApp('/orders', { authenticated: true });
    const row = (await screen.findByText('#1101')).closest('tr')!;
    expect(within(row).getByText(/Subscription ·/)).toBeInTheDocument();
    expect(within(row).getByText('Paid · wallet')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Order type'), 'regular');
    await waitFor(() => expect(screen.queryByText('#1101')).not.toBeInTheDocument());
    expect(await screen.findByText('#1100')).toBeInTheDocument();
  });

  it('wait for the shop to open before they can be accepted', async () => {
    renderApp('/orders/1101', { authenticated: true });
    expect(await screen.findByText('Subscription order')).toBeInTheDocument();
    expect(screen.getByText('#42')).toBeInTheDocument();
    expect(screen.getByText('Paid from wallet')).toBeInTheDocument();
    expect(screen.getByText(/You can accept it from 7:00 am/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept order' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled();
  });

  it('regular orders keep their actions', async () => {
    renderApp('/orders/1100', { authenticated: true });
    expect(await screen.findByRole('button', { name: 'Accept order' })).toBeEnabled();
    expect(screen.queryByText('Subscription order')).not.toBeInTheDocument();
  });
});

describe('shop QR code', () => {
  it('creates a QR code and offers printing', async () => {
    const user = userEvent.setup();
    renderApp('/profile/qr', { authenticated: true });
    await user.click(await screen.findByRole('button', { name: 'Create my shop QR code' }));
    const img = await screen.findByAltText(/^QR code [A-Z0-9]{8} for Sharma General Store$/);
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(screen.getByRole('link', { name: /^Print$/ }).getAttribute('href')).toMatch(/^\/profile\/qr\/print\?code=/);
  });

  it('explains when QR codes are not available', async () => {
    renderApp('/profile/qr', {
      authenticated: true,
      adapterOverride: (cfg) => {
        if (cfg.url === '/vendor/dashboard/api/store/qr/') {
          const response = { status: 404, statusText: 'Not Found', data: { detail: 'Not found.' }, headers: {}, config: cfg };
          return Promise.reject(new AxiosError('nf', '404', cfg, null, response));
        }
        return undefined;
      },
    });
    expect(await screen.findByText(/Shop QR codes aren’t available right now/)).toBeInTheDocument();
  });
});

describe('delivery rider search', () => {
  it('shows rider-search state and restarts the search when no rider was found', async () => {
    const user = userEvent.setup();
    renderApp('/orders/1096', { authenticated: true });
    expect(await screen.findByText('No rider found')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search for a rider again' }));
    expect(await screen.findByText('Searching for rider')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign partner' })).not.toBeInTheDocument();
  });

  it('shows the assigned rider with a phone link', async () => {
    renderApp('/orders/1095', { authenticated: true });
    expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /9900000001/ })).toHaveAttribute('href', 'tel:9900000001');
  });
});

describe('chat conversations', () => {
  it('lists threads with unread counts, opens one and sends a message', async () => {
    const user = userEvent.setup();
    renderApp('/chat', { authenticated: true });
    expect(await screen.findByLabelText('1 unread')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Priya Sharma/ }));
    expect(await screen.findByText('Is the paneer fresh today?')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'Yes, made this morning');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Yes, made this morning')).toBeInTheDocument();
  });

  it('opens the conversation linked to an order', async () => {
    const { router } = renderApp('/chat?order=5000', { authenticated: true });
    await waitFor(() => expect(router.state.location.pathname).toBe('/chat/thread-1'));
  });
});

describe('subscriptions', () => {
  it('shows active subscriptions and what to keep ready', async () => {
    const user = userEvent.setup();
    renderApp('/subscriptions', { authenticated: true });
    expect(await screen.findByText('To keep ready today')).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('Asha Verma').length).toBe(2);
    expect(within(table).queryByText('Kabir Singh')).toBeNull(); // paused: not in the active list
    await user.selectOptions(screen.getByLabelText('Show subscriptions'), 'paused');
    expect(await within(await screen.findByRole('table')).findByText('Kabir Singh')).toBeInTheDocument();
  });
});

describe('vendor team', () => {
  it('owner adds a staff member within the plan limit', async () => {
    const user = userEvent.setup();
    renderApp('/team', { authenticated: true });
    expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
    expect(screen.getByText(/of 3/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add member' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Name/), 'Meena');
    await user.type(within(dialog).getByLabelText(/^Mobile number/), '98765 43210');
    await user.click(within(dialog).getByRole('button', { name: 'Add member' }));
    expect(await within(dialog).findByText("That's your own number: you are already the owner.")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Mobile number/));
    await user.type(within(dialog).getByLabelText(/^Mobile number/), '9833333333');
    await user.click(within(dialog).getByRole('button', { name: 'Add member' }));
    expect(await screen.findByText('Meena')).toBeInTheDocument();
    expect(await screen.findByText(/team limit is reached/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add member' })).toBeDisabled();
  });

  it('staff see the counter work only', async () => {
    localStorage.setItem('tnbs.mock.role', 'staff');
    try {
      renderApp('/dashboard', { authenticated: true });
      const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
      await waitFor(() => expect(within(nav).getByRole('link', { name: 'Point of Sale' })).toBeInTheDocument());
      for (const hidden of ['Wallet', 'Team', 'Products', 'Reports']) expect(within(nav).queryByRole('link', { name: hidden })).toBeNull();
      expect(screen.queryByText('Wallet balance')).toBeNull();
      expect(screen.queryByText('Revenue today')).toBeNull();
    } finally {
      localStorage.removeItem('tnbs.mock.role');
    }
  });

  it('tells staff a section is for the owner', async () => {
    localStorage.setItem('tnbs.mock.role', 'staff');
    try {
      renderApp('/wallet', { authenticated: true });
      expect(await screen.findByText('Not available to staff')).toBeInTheDocument();
    } finally {
      localStorage.removeItem('tnbs.mock.role');
    }
  });
});
