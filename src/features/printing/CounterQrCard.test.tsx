import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const counter = vi.hoisted(() => ({ accepts_cash: true }));
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  useGetCounterQrQuery: () => ({
    data: { url: 'https://thenearbyshop.com/print/counter/7-abc', accepts_cash: counter.accepts_cash, png_url: '', poster_url: '' },
    isLoading: false,
    error: undefined,
    refetch: vi.fn(),
  }),
  fetchCounterQr: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

import { CounterQrCard } from './CounterQrCard';

describe('counter QR card', () => {
  beforeEach(() => {
    counter.accepts_cash = true;
  });

  it('shows the link and the downloads, and that scanned orders can pay cash', () => {
    render(<CounterQrCard />);
    expect(screen.getByText('https://thenearbyshop.com/print/counter/7-abc')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Poster \(PDF\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /QR image/ })).toBeInTheDocument();
    expect(screen.getByText(/can be paid in cash at your counter/)).toBeInTheDocument();
  });

  it('asks to turn on cash when the shop does not take it', () => {
    counter.accepts_cash = false;
    render(<CounterQrCard />);
    expect(screen.getByText(/Turn on “Accept cash”/)).toBeInTheDocument();
  });
});
