import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { PosAddon, PosPaymentMethod, PosProduct } from '@/types/api';
import { addonsTotal } from './lineItems';

export { addonsTotal, lineLabel } from './lineItems';

export interface CartLine {
  /** Lines are told apart by id: the same product can be on two lines with different extras. */
  id: string;
  product: PosProduct;
  quantity: number;
  /** Extras the cashier priced for this line (e.g. "Special masala" 20.00), added to each unit. */
  addons: PosAddon[];
}

export const MAX_ADDONS_PER_LINE = 10;
export const MAX_ADDON_AMOUNT = 100000;

let lineSeq = 0;
const newLineId = () => `l${Date.now().toString(36)}${(lineSeq++).toString(36)}`;

export interface PosState {
  lines: CartLine[];
  customerName: string;
  customerPhone: string;
  paymentMethod: PosPaymentMethod;
}

const initialState: PosState = { lines: [], customerName: '', customerPhone: '', paymentMethod: 'cash' };

const posSlice = createSlice({
  name: 'pos',
  initialState,
  reducers: {
    /**
     * Adds a product, or increments its plain line (the one without extras) when scanned/selected again. A product
     * whose only line has extras gets a new plain line, so "1 masala paratha + 1 plain" is two taps.
     */
    productAdded: {
      reducer(state, action: PayloadAction<{ product: PosProduct; lineId: string }>) {
        const { product, lineId } = action.payload;
        const line = state.lines.find((l) => l.product.id === product.id && l.addons.length === 0);
        if (line) {
          line.quantity += 1;
          line.product = product; // keep the freshest price/stock snapshot
        } else {
          state.lines.push({ id: lineId, product, quantity: 1, addons: [] });
        }
      },
      prepare(product: PosProduct) {
        return { payload: { product, lineId: newLineId() } };
      },
    },
    /** One more unit of exactly this line (same extras). */
    lineIncremented(state, action: PayloadAction<string>) {
      const line = state.lines.find((l) => l.id === action.payload);
      if (line) line.quantity = Math.min(line.quantity + 1, 9999);
    },
    quantitySet(state, action: PayloadAction<{ lineId: string; quantity: number }>) {
      const q = Math.floor(action.payload.quantity);
      if (q <= 0) {
        state.lines = state.lines.filter((l) => l.id !== action.payload.lineId);
        return;
      }
      const line = state.lines.find((l) => l.id === action.payload.lineId);
      if (line) line.quantity = Math.min(q, 9999);
    },
    lineRemoved(state, action: PayloadAction<string>) {
      state.lines = state.lines.filter((l) => l.id !== action.payload);
    },
    addonAdded(state, action: PayloadAction<{ lineId: string; name: string; amount: number }>) {
      const line = state.lines.find((l) => l.id === action.payload.lineId);
      const name = action.payload.name.trim().slice(0, 60);
      const amount = action.payload.amount;
      if (!line || !name || !Number.isFinite(amount) || amount < 0 || amount > MAX_ADDON_AMOUNT) return;
      if (line.addons.length >= MAX_ADDONS_PER_LINE) return;
      line.addons.push({ name, amount: amount.toFixed(2) });
      // Two lines of the same product with the same extras are one line.
      const twin = state.lines.find((l) => l !== line && l.product.id === line.product.id && sameAddons(l.addons, line.addons));
      if (twin) {
        twin.quantity = Math.min(twin.quantity + line.quantity, 9999);
        state.lines = state.lines.filter((l) => l !== line);
      }
    },
    addonRemoved(state, action: PayloadAction<{ lineId: string; index: number }>) {
      const line = state.lines.find((l) => l.id === action.payload.lineId);
      if (!line) return;
      line.addons.splice(action.payload.index, 1);
      const twin = state.lines.find((l) => l !== line && l.product.id === line.product.id && sameAddons(l.addons, line.addons));
      if (twin) {
        twin.quantity = Math.min(twin.quantity + line.quantity, 9999);
        state.lines = state.lines.filter((l) => l !== line);
      }
    },
    customerChanged(state, action: PayloadAction<{ name?: string; phone?: string }>) {
      if (action.payload.name !== undefined) state.customerName = action.payload.name;
      if (action.payload.phone !== undefined) state.customerPhone = action.payload.phone;
    },
    paymentMethodChanged(state, action: PayloadAction<PosPaymentMethod>) {
      state.paymentMethod = action.payload;
    },
    cartCleared() {
      return initialState;
    },
  },
});

export const {
  productAdded,
  lineIncremented,
  quantitySet,
  lineRemoved,
  addonAdded,
  addonRemoved,
  customerChanged,
  paymentMethodChanged,
  cartCleared,
} = posSlice.actions;
export default posSlice.reducer;

/** Display-only estimate from server-provided `final_price`; the server prices the sale at checkout. */
export function estimateTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + lineUnitPrice(l) * l.quantity, 0);
}

/**
 * GST the server adds on top for products whose price doesn't include it (per line, rounded to the paisa, on the
 * line before the bill discount -- api-services POSCheckoutAPI). Estimate only: the server's figure is final.
 */
export function estimateTax(lines: CartLine[]): number {
  return lines.reduce((sum, l) => {
    const rate = Number(l.product.tax_percentage ?? 0);
    if (l.product.price_includes_gst !== false || !rate) return sum;
    return sum + Math.round(lineUnitPrice(l) * l.quantity * rate) / 100;
  }, 0);
}

function sameAddons(a: PosAddon[], b: PosAddon[]): boolean {
  return a.length === b.length && a.every((x, i) => x.name === b[i].name && Number(x.amount) === Number(b[i].amount));
}

/** Price of one unit of this line: the product's price plus its extras. */
export function lineUnitPrice(line: Pick<CartLine, 'product' | 'addons'>): number {
  return Number(line.product.final_price) + addonsTotal(line.addons);
}

/** The checkout `items` for these lines (extras only when the line has some). */
export function checkoutItems(lines: CartLine[]) {
  return lines.map((l) => ({
    product_id: l.product.id,
    quantity: l.quantity,
    ...(l.addons.length ? { addons: l.addons.map((a) => ({ name: a.name, amount: a.amount })) } : {}),
  }));
}

export function itemCount(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0);
}
