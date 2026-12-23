import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '@/test/renderApp';

vi.mock('@/features/delivery/RiderMap', () => ({ default: () => <div data-testid="rider-map" /> }));
vi.mock('@/utils/imageCompress', () => ({ compressImage: async (file: File) => ({ file, compressed: false, bytes: file.size, originalBytes: file.size }) }));

afterEach(() => {
  localStorage.removeItem('tnbs.mock.role');
  localStorage.removeItem('tnbs.mock.type');
});

describe('Rider position and ETA', () => {
  it('shows where the rider is heading, the ETA and a map on the order page', async () => {
    const { db, router } = renderApp('/deliveries', { authenticated: true });
    const o = db.orders.find((x) => x.order && x.source !== 'pos')!;
    o.status = 'ready-for-pickup';
    db.deliveryOverrides[o.id] = 'assigned';
    await act(() => router.navigate(`/orders/${o.id}`));
    const box = await screen.findByLabelText('Rider location');
    expect(within(box).getByText(/Heading to your shop · about 7 min/)).toBeInTheDocument();
    expect(within(box).getByText('Live')).toBeInTheDocument();
    expect(await screen.findByTestId('rider-map')).toBeInTheDocument();
  });
});

describe('Notification settings', () => {
  it('turns off push for a type and changes the language', async () => {
    const user = userEvent.setup();
    renderApp('/settings', { authenticated: true });
    const billing = await screen.findByRole('switch', { name: 'Push: Subscription & billing' });
    expect(billing).toHaveAttribute('aria-checked', 'true');
    await user.click(billing);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Push: Subscription & billing' })).toHaveAttribute('aria-checked', 'false'));
    await user.selectOptions(screen.getByLabelText('Notification language'), 'hi');
    await waitFor(() => expect(screen.getByLabelText('Notification language')).toHaveValue('hi'));
  });

  it('staff only see the types they receive', async () => {
    localStorage.setItem('tnbs.mock.role', 'staff');
    renderApp('/settings', { authenticated: true });
    await screen.findByRole('switch', { name: 'Push: New order' });
    expect(screen.queryByRole('switch', { name: 'Push: Subscription & billing' })).not.toBeInTheDocument();
  });
});

describe('Service details', () => {
  it('saves a custom name and description and manages photos', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/services/1', { authenticated: true, businessType: 'service' });
    const name = await screen.findByLabelText('Name shown to customers');
    await user.type(name, 'Signature haircut');
    await user.type(screen.getByLabelText('Description shown to customers'), 'Wash, cut and style.');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(db.shopServices[0].custom_name).toBe('Signature haircut'));
    expect(db.shopServices[0].custom_description).toBe('Wash, cut and style.');
  });

  it('adds and removes a gallery photo', async () => {
    const user = userEvent.setup();
    const { db } = renderApp('/services/1', { authenticated: true, businessType: 'service' });
    const input = await screen.findByLabelText('Add service photos');
    await user.upload(input, new File(['x'], 'cut.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByAltText('Photo 1')).toBeInTheDocument();
    expect(db.shopServices[0].images).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    await waitFor(() => expect(screen.queryByAltText('Photo 1')).not.toBeInTheDocument());
  });
});
