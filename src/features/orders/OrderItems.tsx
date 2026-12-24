import { Skeleton } from '@/components/ui';
import { ErrorState } from '@/components/feedback/ErrorState';
import { formatCurrency } from '@/utils/format';
import { lineLabel } from '@/features/pos/lineItems';
import { useGetOrderFullQuery, useGetOrderQuery } from './api';

/**
 * The products in one order or POS sale, loaded when its row is opened: the list endpoint has no items, so this uses the same
 * request as the order/sale page (shop-scoped first, then the v2 detail on servers without items there). Cached, so opening
 * it afterwards needs no new request.
 */
export function OrderItems({ orderId, caption }: { orderId: number; caption: string }) {
  const scoped = useGetOrderQuery(orderId);
  const full = useGetOrderFullQuery(orderId, { skip: !scoped.data || scoped.data.items !== undefined });
  if (scoped.error || full.error)
    return <ErrorState error={scoped.error ?? full.error} onRetry={scoped.error ? scoped.refetch : full.refetch} />;
  const items = scoped.data?.items ?? full.data?.items;
  if (!items) return <Skeleton className="h-16 w-full" />;
  if (items.length === 0) return <p className="py-2 text-sm text-ink-muted">No items recorded on this order.</p>;
  const units = items.reduce((n, i) => n + i.quantity, 0);
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-xs text-ink-subtle">
          <th scope="col" className="py-1.5 text-left font-medium">
            Product
          </th>
          <th scope="col" className="py-1.5 text-center font-medium">
            Qty
          </th>
          <th scope="col" className="hidden py-1.5 text-right font-medium sm:table-cell">
            Price
          </th>
          <th scope="col" className="py-1.5 text-right font-medium">
            Amount
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {items.map((i) => (
          <tr key={i.id}>
            <td className="py-1.5 pr-2">{lineLabel(i.product_snapshot?.name ?? `Product #${i.product ?? '?'}`, i.product_snapshot?.addons)}</td>
            <td className="py-1.5 text-center tabular">{i.quantity}</td>
            <td className="hidden py-1.5 text-right tabular sm:table-cell">{formatCurrency(i.unit_price)}</td>
            <td className="py-1.5 text-right tabular">{formatCurrency(i.line_total ?? Number(i.unit_price) * i.quantity)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-line text-xs text-ink-muted">
          <td colSpan={4} className="pt-1.5">
            {items.length} product{items.length === 1 ? '' : 's'} · {units} unit{units === 1 ? '' : 's'}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
