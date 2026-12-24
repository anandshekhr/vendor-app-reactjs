import { describe, expect, it } from 'vitest';
import { deliveryStage } from '@/features/delivery/state';
import { allowedActions, fulfilmentLabel } from './transitions';

describe('order transitions (mirrors backend VENDOR_ORDER_TRANSITIONS)', () => {
  it('offers accept/reject/cancel for new orders', () => {
    expect(allowedActions('created').map((a) => a.action)).toEqual(['accept', 'reject', 'cancel']);
  });
  it('never offers delivery-driven transitions to vendors', () => {
    expect(allowedActions('ready-for-pickup').map((a) => a.action)).toEqual(['cancel']);
    expect(allowedActions('out-for-delivery')).toEqual([]);
    expect(allowedActions('delivered')).toEqual([]);
    expect(allowedActions('cancelled')).toEqual([]);
  });
  it('offers out-for-delivery and delivered only when the shop delivers itself', () => {
    expect(allowedActions('ready-for-pickup', true).map((a) => a.action)).toEqual(['mark_out_for_delivery', 'cancel']);
    expect(allowedActions('preparing', true).map((a) => a.action)).toContain('mark_out_for_delivery');
    expect(allowedActions('out-for-delivery', true).map((a) => a.action)).toEqual(['mark_delivered', 'cancel']);
    expect(allowedActions('preparing').map((a) => a.action)).not.toContain('mark_out_for_delivery');
  });
  it('requires a reason for reject and cancel', () => {
    const specs = allowedActions('created');
    expect(specs.find((s) => s.action === 'reject')?.requiresNote).toBe(true);
    expect(specs.find((s) => s.action === 'cancel')?.requiresNote).toBe(true);
    expect(specs.find((s) => s.action === 'accept')?.requiresNote).toBeFalsy();
  });
});

describe('delivery stage', () => {
  it('maps order status to delivery stage without inventing data', () => {
    expect(deliveryStage('preparing').stage).toBe('not_ready');
    expect(deliveryStage('ready-for-pickup').stage).toBe('awaiting_pickup');
    expect(deliveryStage('out-for-delivery').stage).toBe('in_transit');
    expect(deliveryStage('delivered').stage).toBe('delivered');
    expect(deliveryStage('rejected').stage).toBe('cancelled');
    expect(deliveryStage('delivered', 'pos').stage).toBe('in_store');
  });
  it('describes the shop delivering its own order', () => {
    expect(deliveryStage('out-for-delivery', 'online', true).description).toMatch(/Mark it delivered/);
    expect(deliveryStage('ready-for-pickup', 'online', true).description).toMatch(/out for delivery/);
  });

  it('hands over orders collected at the shop once ready, and never sends them out for delivery', () => {
    expect(allowedActions('ready-for-pickup', false, true).map((a) => a.action)).toEqual(['mark_delivered', 'cancel']);
    expect(allowedActions('ready-for-pickup', true, true).map((a) => a.action)).toEqual(['mark_delivered', 'cancel']);
    expect(allowedActions('preparing', true, true).map((a) => a.action)).not.toContain('mark_out_for_delivery');
    expect(allowedActions('ready-for-pickup', false, true)[0].label).toBe('Handed over');
  });

  it('labels orders collected at the shop, with the table', () => {
    expect(fulfilmentLabel({ label: 'Dine-in', table_number: '4', at_shop: true })).toBe('Dine-in · Table 4');
    expect(fulfilmentLabel({ label: 'Store pickup', table_number: '', at_shop: true })).toBe('Store pickup');
    expect(fulfilmentLabel({ label: 'Home delivery', table_number: '', at_shop: false })).toBe('');
    expect(fulfilmentLabel(null)).toBe('');
  });
});
