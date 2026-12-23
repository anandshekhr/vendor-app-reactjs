import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';

function isoIn(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('business profile: shop settings', () => {
  afterEach(() => localStorage.removeItem('tnbs.mock.role'));

  it('adds and removes a holiday, with no "not available" notices left', async () => {
    const user = userEvent.setup();
    renderApp('/profile', { authenticated: true });
    expect(await screen.findByText('Holidays')).toBeInTheDocument();
    expect(screen.queryByText(/\[G-2\]|\[S-3\]/)).toBeNull();
    const day = isoIn(5);
    const from = screen.getByLabelText('From');
    await user.clear(from);
    await user.type(from, day);
    await user.type(screen.getByLabelText('Note (optional)'), 'Diwali');
    await user.click(screen.getByRole('button', { name: 'Add holiday' }));
    const list = await screen.findByRole('list', { name: 'Upcoming holidays' });
    expect(within(list).getByText(/Diwali/)).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: `Remove holiday ${day}` }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Upcoming holidays' })).toBeNull());
  });

  it('saves the delivery radius', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/profile', { authenticated: true });
    const input = await screen.findByLabelText('Delivery radius (km)');
    await user.type(input, '80');
    const card = input.closest('div.rounded-lg, section, [class*="card"]') ?? document.body;
    await user.click(within(card as HTMLElement).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Between 0.5 and 50 km')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, '3.5');
    await user.click(within(card as HTMLElement).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(db.shop.delivery_radius_km).toBe('3.5'));
  });

  it('changes the phone number with a code sent to the new number', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/profile', { authenticated: true });
    await user.click(await screen.findByRole('button', { name: 'Change phone number' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('New mobile number'), '9123456789');
    await user.click(within(dialog).getByRole('button', { name: 'Send code' }));
    await user.type(await within(dialog).findByLabelText(/Code sent to/), '000000');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await within(dialog).findByText(/Invalid or expired code/)).toBeInTheDocument();
    const code = within(dialog).getByLabelText(/Code sent to/);
    await user.clear(code);
    await user.type(code, '123456');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(db.me.user.phone_number).toBe('9123456789'));
  });

  it('only the owner can change the shop address', async () => {
    localStorage.setItem('tnbs.mock.role', 'manager');
    renderApp('/profile', { authenticated: true });
    expect(await screen.findByText('Only the shop owner can change the address.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change shop address' })).toBeNull();
  });
});
