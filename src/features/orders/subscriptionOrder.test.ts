import { describe, expect, it } from 'vitest';
import type { OrderSubscriptionInfo } from '@/types/api';
import { actionableLine, deliveryDay, isActionable, packText } from './subscriptionOrder';

const sub = (over: Partial<OrderSubscriptionInfo> = {}): OrderSubscriptionInfo => ({
  subscription_id: 7, delivery_date: '2026-12-11', actionable_from: new Date(2026, 11, 11, 9, 0).toISOString(),
  actionable: false, product_name: 'Milk 500ml', pack_label: 'Pack of 5', sku: 'MLK5', quantity: 2,
  unit_price: '140.00', amount: '280.00', payment_status: 'paid', payment_method: 'wallet', ...over,
});

describe('subscription orders', () => {
  it('reads the delivery date as a local day', () => {
    const d = deliveryDay('2026-12-11');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 11]);
  });

  it('can be acted on only from the opening time', () => {
    expect(isActionable(sub(), new Date(2026, 11, 11, 8, 59))).toBe(false);
    expect(isActionable(sub(), new Date(2026, 11, 11, 9, 0))).toBe(true);
    expect(isActionable(sub({ actionable: true }), new Date(2026, 11, 10))).toBe(true);
    expect(isActionable(null)).toBe(true); // regular order
  });

  it('says when and shows the pack', () => {
    expect(actionableLine(sub())).toMatch(/You can accept it from 9:00 am on 11 Dec/i);
    expect(packText(sub())).toBe('Milk 500ml · Pack of 5');
    expect(packText(sub({ pack_label: '' }))).toBe('Milk 500ml');
  });
});
