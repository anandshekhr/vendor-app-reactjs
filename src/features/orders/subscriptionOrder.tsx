import type { ReactNode } from 'react';
import { Repeat } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader } from '@/components/ui';
import { formatCurrency, formatDate } from '@/utils/format';
import type { OrderSubscriptionInfo } from '@/types/api';

/** Delivery date YYYY-MM-DD as a local date (not UTC midnight, which can show the day before). */
export function deliveryDay(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Whether the shop may act on the order now. The server enforces this too; the clock check keeps the buttons in step
 * when the page stays open past opening time. */
export function isActionable(sub: OrderSubscriptionInfo | null | undefined, now: Date = new Date()): boolean {
  if (!sub) return true;
  if (sub.actionable) return true;
  const from = new Date(sub.actionable_from);
  return !Number.isNaN(from.getTime()) && now.getTime() >= from.getTime();
}

/** "You can accept it from 9:00 am on 11 Dec" style line. */
export function actionableLine(sub: OrderSubscriptionInfo): string {
  const from = new Date(sub.actionable_from);
  const time = from.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const day = from.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `Subscription order for ${formatDate(deliveryDay(sub.delivery_date))}. You can accept it from ${time} on ${day}, when your shop opens.`;
}

export function packText(sub: OrderSubscriptionInfo): string {
  return sub.pack_label ? `${sub.product_name} · ${sub.pack_label}` : sub.product_name;
}

export function SubscriptionBadge({ sub }: { sub: OrderSubscriptionInfo }) {
  return (
    <Badge tone="purple" className="gap-1">
      <Repeat className="h-3 w-3" aria-hidden /> Subscription · {formatDate(deliveryDay(sub.delivery_date))}
    </Badge>
  );
}

export function SubscriptionOrderCard({ sub, now = new Date() }: { sub: OrderSubscriptionInfo; now?: Date }) {
  const rows: [string, ReactNode][] = [
    ['Subscription', `#${sub.subscription_id}`],
    ['Product', packText(sub)],
    ['Quantity', sub.quantity],
    ['Price per pack', formatCurrency(sub.unit_price)],
    ['Amount', formatCurrency(sub.amount)],
    ['Delivery date', formatDate(deliveryDay(sub.delivery_date))],
    ['Payment', sub.payment_status === 'refunded' ? <Badge tone="warning">Refunded to wallet</Badge> : <Badge tone="success">Paid from wallet</Badge>],
  ];
  return (
    <Card>
      <CardHeader title="Subscription order" description="Made automatically at 10 PM from the customer's subscription." />
      <CardBody className="space-y-2 text-sm">
        {!isActionable(sub, now) && (
          <p role="status" className="rounded-md bg-violet-50 px-3 py-2 text-violet-800 dark:bg-violet-900/30 dark:text-violet-200">
            {actionableLine(sub)}
          </p>
        )}
        <dl className="space-y-1.5">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="text-right tabular">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-ink-subtle">A rider is requested when you mark it ready for pickup.</p>
      </CardBody>
    </Card>
  );
}
