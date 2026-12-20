import { describe, expect, it } from 'vitest';
import { PosDatabase } from '@/services/offline/db';
import type { PosProduct } from '@/types/api';
import reducer, { addonAdded, addonRemoved, cartCleared, checkoutItems, estimateTotal, itemCount, lineIncremented, lineLabel, productAdded, quantitySet } from './posSlice';
import { toCheckoutRequest } from '@/services/offline/syncEngine';
import { createOfflineSale, isCatalogueStale, isOfflinePaymentAllowed, OfflinePolicyError } from './offlineSale';

const milk: PosProduct = { id: 1, name: 'Milk', sku: 'S1', barcode: '111', category_name: 'Dairy', price: '30.00', mrp: '30.00', final_price: '27.00', stock: 5, image: null };
const bread: PosProduct = { ...milk, id: 2, name: 'Bread', barcode: '222', final_price: '45.00' };

describe('POS cart', () => {
  it('increments quantity when the same product is scanned again', () => {
    let s = reducer(undefined, productAdded(milk));
    s = reducer(s, productAdded(milk));
    s = reducer(s, productAdded(bread));
    expect(s.lines).toHaveLength(2);
    expect(s.lines[0].quantity).toBe(2);
    expect(itemCount(s.lines)).toBe(3);
    expect(estimateTotal(s.lines)).toBe(99);
  });

  it('removes a line when quantity is set to zero and clears', () => {
    let s = reducer(undefined, productAdded(milk));
    s = reducer(s, quantitySet({ lineId: s.lines[0].id, quantity: 0 }));
    expect(s.lines).toHaveLength(0);
    s = reducer(reducer(s, productAdded(bread)), cartCleared());
    expect(s.lines).toHaveLength(0);
  });
});

describe('POS extras (add-ons)', () => {
  const paratha: PosProduct = { ...milk, id: 3, name: 'Paratha', final_price: '40.00', stock: 50 };

  it('adds a priced extra to a line and to the total', () => {
    let s = reducer(undefined, productAdded(paratha));
    s = reducer(s, addonAdded({ lineId: s.lines[0].id, name: ' Special masala ', amount: 20 }));
    s = reducer(s, lineIncremented(s.lines[0].id));
    expect(s.lines[0].addons).toEqual([{ name: 'Special masala', amount: '20.00' }]);
    expect(estimateTotal(s.lines)).toBe(120);
    expect(lineLabel('Paratha', s.lines[0].addons)).toBe('Paratha + Special masala');
    expect(checkoutItems(s.lines)).toEqual([{ product_id: 3, quantity: 2, addons: [{ name: 'Special masala', amount: '20.00' }] }]);
  });

  it('a plain tap after extras starts a new plain line', () => {
    let s = reducer(undefined, productAdded(paratha));
    s = reducer(s, addonAdded({ lineId: s.lines[0].id, name: 'Masala', amount: 20 }));
    s = reducer(s, productAdded(paratha));
    expect(s.lines).toHaveLength(2);
    expect(s.lines[1].addons).toEqual([]);
    expect(itemCount(s.lines)).toBe(2);
    expect(estimateTotal(s.lines)).toBe(100);
    expect(checkoutItems(s.lines)[1]).toEqual({ product_id: 3, quantity: 1 });
  });

  it('merges lines that end up with the same extras, and ignores bad amounts', () => {
    let s = reducer(undefined, productAdded(paratha));
    s = reducer(s, addonAdded({ lineId: s.lines[0].id, name: 'Masala', amount: 20 }));
    s = reducer(s, productAdded(paratha));
    s = reducer(s, addonAdded({ lineId: s.lines[1].id, name: 'Masala', amount: -1 }));
    s = reducer(s, addonAdded({ lineId: s.lines[1].id, name: '  ', amount: 5 }));
    expect(s.lines[1].addons).toEqual([]);
    s = reducer(s, addonAdded({ lineId: s.lines[1].id, name: 'Masala', amount: 20 }));
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0].quantity).toBe(2);
    s = reducer(s, addonRemoved({ lineId: s.lines[0].id, index: 0 }));
    expect(s.lines[0].addons).toEqual([]);
    expect(estimateTotal(s.lines)).toBe(80);
  });

  it('keeps extras on an offline sale and sends them when it syncs', async () => {
    const database = new PosDatabase(`pos-${Math.random()}`);
    const lines = [{ id: 'a', product: paratha, quantity: 2, addons: [{ name: 'Masala', amount: '20.00' }] }];
    const sale = await createOfflineSale({ shopId: 1, lines, paymentMethod: 'cash', customerName: '', customerPhone: '' }, { database, allowedMethods: ['cash'] });
    expect(sale.items[0].unitPrice).toBe('60.00');
    expect(sale.provisionalTotal).toBe('120.00');
    expect(toCheckoutRequest(sale).items).toEqual([{ product_id: 3, quantity: 2, addons: [{ name: 'Masala', amount: '20.00' }] }]);
  });
});

describe('offline sale policy', () => {
  it('allows only configured payment methods offline', () => {
    expect(isOfflinePaymentAllowed('cash', ['cash'])).toBe(true);
    expect(isOfflinePaymentAllowed('upi', ['cash'])).toBe(false);
    expect(isOfflinePaymentAllowed('card', ['cash'])).toBe(false);
  });

  it('flags a missing or old catalogue as stale', () => {
    const now = 10_000_000;
    expect(isCatalogueStale(null, now, 60)).toBe(true);
    expect(isCatalogueStale(now - 30 * 60_000, now, 60)).toBe(false);
    expect(isCatalogueStale(now - 90 * 60_000, now, 60)).toBe(true);
  });

  it('creates a pending sale with a unique idempotency key and provisional total', async () => {
    const database = new PosDatabase(`pos-${Math.random()}`);
    const lines = [{ id: 'a', product: milk, quantity: 2, addons: [] }];
    const a = await createOfflineSale({ shopId: 4, lines, paymentMethod: 'cash', customerName: ' Asha ', customerPhone: '' }, { database, allowedMethods: ['cash'] });
    const b = await createOfflineSale({ shopId: 4, lines, paymentMethod: 'cash', customerName: '', customerPhone: '' }, { database, allowedMethods: ['cash'] });
    expect(a.status).toBe('pending');
    expect(a.provisionalTotal).toBe('54.00');
    expect(a.customerName).toBe('Asha');
    expect(a.shopId).toBe(4);
    expect(a.clientReference).not.toBe(b.clientReference);
    expect(await database.sales.count()).toBe(2);
  });

  it('refuses UPI/card offline and empty carts', async () => {
    const database = new PosDatabase(`pos-${Math.random()}`);
    await expect(createOfflineSale({ shopId: 1, lines: [{ id: 'a', product: milk, quantity: 1, addons: [] }], paymentMethod: 'upi', customerName: '', customerPhone: '' }, { database, allowedMethods: ['cash'] })).rejects.toBeInstanceOf(OfflinePolicyError);
    await expect(createOfflineSale({ shopId: 1, lines: [], paymentMethod: 'cash', customerName: '', customerPhone: '' }, { database, allowedMethods: ['cash'] })).rejects.toThrow('empty');
    expect(await database.sales.count()).toBe(0);
  });
});
