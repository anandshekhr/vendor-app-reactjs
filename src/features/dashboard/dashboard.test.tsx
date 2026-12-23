import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/renderApp';

describe('dashboard', () => {
  it('shows best sellers and payment methods for the chart range, every range included', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/dashboard', { authenticated: true });
    await screen.findByText('Best sellers & payment methods');
    const sellers = await screen.findByRole('region', { name: 'Best sellers' });
    const methods = screen.getByRole('region', { name: 'Payment methods' });
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const report = db.report(iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13)), iso(today));
    expect(report.top_products.length).toBeGreaterThan(0);
    await waitFor(() => expect(within(sellers).getByText(report.top_products[0].name)).toBeInTheDocument());
    expect(report.payment_methods.length).toBeGreaterThan(0);
    expect(within(methods).getAllByRole('listitem')).toHaveLength(report.payment_methods.length);

    // 30 days and Custom are available now.
    const range = screen.getByRole('group', { name: 'Chart date range' });
    await user.click(within(range).getByRole('button', { name: '30 days' }));
    expect(within(range).getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(range).getByRole('button', { name: 'Custom' }));
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.queryByText(/Not yet available/)).toBeNull();
    expect(screen.queryByText(/\[G-4\]|\[G-13\]/)).toBeNull();
  });

  it('counts unread customer messages and links to chat', async () => {
    renderApp('/dashboard', { authenticated: true });
    const label = await screen.findByText('Unread messages');
    const link = label.closest('a');
    expect(link).toHaveAttribute('href', '/chat');
  });
});
