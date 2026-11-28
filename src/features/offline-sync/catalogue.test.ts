import { describe, expect, it } from 'vitest';
import { PosDatabase } from '@/services/offline/db';
import type { PosProduct } from '@/types/api';
import { deductCachedStock, refreshCachedProduct, searchCached, toCached } from './catalogue';

const product = (id: number, stock: number): PosProduct => ({
  id, name: `Item ${id}`, sku: `SKU${id}`, barcode: `89${id}`, category_name: 'Grocery', price: '10.00', mrp: '12.00', final_price: '10.00', stock, image: null,
});

describe('POS device catalogue stock', () => {
  it('takes sold quantities off after a sale, never below zero', async () => {
    const database = new PosDatabase(`cat-${Math.random()}`);
    await database.products.bulkPut([toCached(product(1, 10), 0), toCached(product(2, 1), 0)]);
    await deductCachedStock([{ productId: 1, quantity: 3 }, { productId: 2, quantity: 5 }, { productId: 99, quantity: 1 }], database);
    expect((await database.products.get(1))?.stock).toBe(7);
    expect((await database.products.get(2))?.stock).toBe(0);
    expect(await database.products.get(99)).toBeUndefined();
  });

  it('a product fetched from the server replaces the device copy', async () => {
    const database = new PosDatabase(`cat-${Math.random()}`);
    await database.products.put(toCached(product(1, 10), 0));
    await refreshCachedProduct(product(1, 4), database);
    const [row] = await searchCached('item 1', 5, database);
    expect(row.stock).toBe(4);
  });
});
