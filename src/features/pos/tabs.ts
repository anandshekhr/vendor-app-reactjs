import type { ReceiptData } from "@/services/printing/Receipt";
import type { PosPaymentMethod, PosTab, PosTabDetail } from "@/types/api";

/** Money as paise, so discount and due checks don't drift on floating point. */
export function toPaise(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** What the customer pays when the tab is settled with `discount` off the amount due. */
export function settleAmount(
  tab: Pick<PosTab, "amount_due">,
  discount: string,
): { payable: number; discountInvalid: boolean } {
  const due = toPaise(tab.amount_due);
  const off = Math.max(0, toPaise(discount));
  return { payable: Math.max(0, due - off) / 100, discountInvalid: off > due };
}

export function tabKindLabel(tab: Pick<PosTab, "kind">): string {
  return tab.kind === "table" ? "Table" : "Customer";
}

/** The combined bill for a settled (or about-to-be-printed) tab, from the server's totals. */
export function tabReceipt(
  tab: PosTabDetail,
  paymentMethod?: PosPaymentMethod,
): ReceiptData {
  const orderIds = tab.orders.map((o) => `#${o.id}`);
  return {
    orderId: tab.id,
    reference: `Tab #${tab.id}${orderIds.length ? ` · sales ${orderIds.join(", ")}` : ""}`,
    billFor: tab.display_name,
    createdAt: tab.settled_at ?? tab.last_activity ?? tab.created_at,
    lines: tab.items.map((l) => ({
      name: l.name,
      quantity: l.quantity,
      unitPrice: l.unit_price,
      lineTotal: l.line_total,
    })),
    itemTotal: tab.item_total,
    // Sum of the rounds' discounts; settling spreads its discount over the rounds, so this includes it.
    discount: tab.round_discounts,
    tax: tab.orders.reduce((sum, o) => sum + toPaise(o.tax_amount), 0) / 100,
    total: tab.total,
    paymentMethod: tab.payment_method || paymentMethod || "cash",
    customerName: tab.customer_name || undefined,
    customerPhone: tab.customer_phone || undefined,
    paidConfirmed: tab.status === "settled",
  };
}
