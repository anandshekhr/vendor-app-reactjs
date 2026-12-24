import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, MapPin, MessageSquare, Printer, Store, Truck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Field, Skeleton, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatusBadge } from '@/components/feedback/StatusBadge';
import { CustomerContact } from '@/components/feedback/CustomerContact';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { useCapabilities } from '@/hooks/useCapabilities';
import { formatCurrency, formatDateTime, titleCase } from '@/utils/format';
import { orderView } from './orderView';
import { AssignPartnerDialog } from '@/features/delivery/AssignPartnerDialog';
import { DeliveryProgress } from '@/features/delivery/DeliveryProgress';
import { DeliveryStatusCard } from '@/features/delivery/DeliveryStatusCard';
import { useGetOrderFullQuery, useGetOrderQuery, useOrderActionMutation } from './api';
import { allowedActions, fulfilmentLabel, type ActionSpec } from './transitions';
import { DeliveryByPicker, DeliveryChoicePanel } from './DeliveryChoicePanel';
import type { DeliveryBy } from '@/types/api';
import { SubscriptionBadge, SubscriptionOrderCard, actionableLine, isActionable } from './subscriptionOrder';
import { useAppSelector } from '@/hooks/store';
import { autoPrintAcceptedOrder } from '@/services/autoprint/autoPrint';
import { orderSlip } from '@/services/autoprint/document';
import { runPrintJob } from '@/services/autoprint/printer';

const RIDER_POLL_MS = 30_000;

export function OrderDetailPage() {
  const { id } = useParams();
  const orderId = Number(id);
  const toast = useToast();
  const { can } = useCapabilities();
  // While a rider is on the way, refresh every 30 s so their position and ETA stay current.
  const [riderMoving, setRiderMoving] = useState(false);
  const { data: order, isLoading, error, refetch } = useGetOrderQuery(orderId, {
    skip: !orderId,
    pollingInterval: riderMoving ? RIDER_POLL_MS : 0,
    skipPollingIfUnfocused: true,
  });
  const moving = order?.delivery?.state === 'assigned' || order?.delivery?.state === 'picked_up';
  useEffect(() => setRiderMoving(moving), [moving]);
  // Servers without the vendor-portal update return no items on the scoped detail; only then fall back to the
  // unscoped v2 detail, and only after the scoped call confirmed the order belongs to this shop.
  const full = useGetOrderFullQuery(orderId, { skip: !order || order.items !== undefined });
  const [doAction, actionState] = useOrderActionMutation();
  const business = useAppSelector((s) => s.auth.business);
  const [pending, setPending] = useState<ActionSpec | null>(null);
  const [note, setNote] = useState('');
  const [deliveryBy, setDeliveryBy] = useState<DeliveryBy | null>(null);
  const [cashCollected, setCashCollected] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !order) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // Home deliveries carry `delivery_choice` (who delivers); null/absent for dine-in, POS and older servers.
  const choice = order.delivery_choice ?? null;
  const byShop = choice?.delivery_by === 'shop';
  // Dine-in, takeaway and pickup orders are handed over at the counter: no rider, no delivery steps.
  const atShop = Boolean(order.fulfilment?.at_shop);
  const orderType = fulfilmentLabel(order.fulfilment);
  const actions = allowedActions(order.status, byShop, atShop);
  // Subscription orders are made at 10 PM; the shop acts on them from its opening time on the delivery date.
  const waiting = !isActionable(order.subscription);
  const v = orderView(order, full.data);
  const address = v.addressText;

  const run = async (spec: ActionSpec, actionNote = '') => {
    try {
      const updated = await doAction({
        id: order.id,
        action: spec.action,
        note: actionNote,
        delivery_by: spec.action === 'accept' && choice && deliveryBy ? deliveryBy : undefined,
        cash_collected: spec.action === 'mark_delivered' && cashCollected ? true : undefined,
      }).unwrap();
      toast.success(`Order #${order.id} updated`, `Now: ${titleCase(spec.to)}`);
      if (spec.action === 'accept') void autoPrintAcceptedOrder({ ...order, ...updated }, business);
      closeDialog();
    } catch (err) {
      toast.error('Status change rejected by server', err);
    }
  };

  const closeDialog = () => {
    setPending(null);
    setNote('');
    setDeliveryBy(null);
    setCashCollected(false);
  };

  const onActionClick = (spec: ActionSpec) => {
    if (spec.action === 'accept') setDeliveryBy(choice?.default ?? null);
    if (spec.confirm) setPending(spec);
    else void run(spec);
  };
  const askWho = pending?.action === 'accept' && Boolean(choice);
  const needsCash = pending?.action === 'mark_delivered' && !order.is_paid;

  return (
    <>
      <PageHeader
        backTo="/orders"
        title={
          <span className="flex items-center gap-3">
            Order #{order.id} <StatusBadge status={order.status} />
            {order.subscription && <SubscriptionBadge sub={order.subscription} />}
            {orderType && (
              <Badge tone="purple">
                <Store className="h-3 w-3" aria-hidden /> {orderType}
              </Badge>
            )}
          </span>
        }
        description={`Placed ${formatDateTime(order.created_at)}${order.external_id ? ` · Ref ${order.external_id}` : ''}${v.source === 'pos' ? ' · In-store POS sale' : ''}`}
        actions={
          <>
            <Button
              variant="outline"
              leftIcon={<Printer className="h-4 w-4" />}
              onClick={async () => {
                const ok = await runPrintJob(`order:${order.id}:manual:${Date.now()}`, () => orderSlip({ ...order, items: v.items, item_total: v.itemTotal ?? undefined, discount_amount: v.discount ?? undefined, shipping_amount: v.shipping ?? undefined, customer_address: v.address }, business, 'ORDER'), { auto: false });
                if (ok) toast.success('Order slip sent to the printer');
                else toast.error('Could not print', 'Check Settings → Printer.');
              }}
            >
              Print slip
            </Button>
            <Link to={`/orders/${order.id}/invoice`}>
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />}>
                Print invoice
              </Button>
            </Link>
            {v.invoiceUrl && (
              <a href={v.invoiceUrl} target="_blank" rel="noreferrer" title="Invoice page hosted by TheNearByShop">
                <Button variant="ghost" leftIcon={<ExternalLink className="h-4 w-4" />}>
                  Online invoice
                </Button>
              </a>
            )}
            {actions.map((a) => (
              <Button
                key={a.action}
                variant={a.tone}
                onClick={() => onActionClick(a)}
                disabled={waiting}
                title={waiting && order.subscription ? actionableLine(order.subscription) : undefined}
                loading={actionState.isLoading && actionState.originalArgs?.action === a.action}
              >
                {a.label}
              </Button>
            ))}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card>
            <CardHeader title="Items" description={v.items ? `${v.items.length} line(s)` : undefined} />
            {full.isLoading ? (
              <CardBody>
                <Skeleton className="h-24 w-full" />
              </CardBody>
            ) : full.error ? (
              <ErrorState error={full.error} onRetry={full.refetch} title="Could not load order items" />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-subtle">
                      <th className="px-4 py-2 font-medium">Product</th>
                      <th className="px-4 py-2 text-right font-medium">Qty</th>
                      <th className="px-4 py-2 text-right font-medium">Unit price</th>
                      <th className="px-4 py-2 text-right font-medium">Line total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {(v.items ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{item.product_snapshot?.name ?? `Product #${item.product}`}</p>
                          {item.product_snapshot?.sku && <p className="text-xs text-ink-subtle">SKU {item.product_snapshot.sku}</p>}
                          {item.product_snapshot?.addons?.map((a, ai) => (
                            <p key={ai} className="text-xs text-ink-subtle">
                              + {a.name} ({formatCurrency(a.amount)})
                            </p>
                          ))}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular">{item.quantity}</td>
                        <td className="px-4 py-2.5 text-right tabular">{formatCurrency(item.unit_price)}</td>
                        <td className="px-4 py-2.5 text-right tabular">{formatCurrency(item.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <dl className="ml-auto max-w-xs space-y-1 border-t border-line px-4 py-3 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-ink-muted">Items total</dt>
                    <dd className="tabular">{formatCurrency(v.itemTotal)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-muted">Discount</dt>
                    <dd className="tabular">− {formatCurrency(v.discount)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-muted">Delivery charges</dt>
                    <dd className="tabular">{v.shipping === null ? '—' : formatCurrency(v.shipping)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-muted">Tax</dt>
                    <dd className="tabular">{formatCurrency(v.tax)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-line pt-1 font-semibold">
                    <dt>Total</dt>
                    <dd className="tabular">{formatCurrency(order.total_amount)}</dd>
                  </div>
                </dl>
              </div>
            )}
          </Card>

          {atShop ? (
            <Card>
              <CardHeader title={orderType} />
              <CardBody className="text-sm text-ink-muted">
                {order.fulfilment?.type === 'dine_in'
                  ? `Serve it${order.fulfilment.table_number ? ` at table ${order.fulfilment.table_number}` : ' at the table'}. `
                  : 'The customer collects it at the counter. '}
                No rider is sent: mark it <span className="font-medium text-ink">Handed over</span> once the customer has it
                {order.is_paid ? '.' : ', after taking the payment.'}
              </CardBody>
            </Card>
          ) : (
          <Card>
            <CardHeader
              title="Delivery"
              actions={
                can('delivery') && order.status === 'ready-for-pickup' && v.source !== 'pos' && !order.delivery && !byShop ? (
                  <Button size="sm" variant="outline" leftIcon={<Truck className="h-4 w-4" />} onClick={() => setAssignOpen(true)}>
                    Assign partner
                  </Button>
                ) : undefined
              }
            />
            <CardBody className="space-y-4">
              <DeliveryProgress status={order.status} source={v.source} byShop={byShop} />
              {choice && <DeliveryChoicePanel orderId={order.id} choice={choice} />}
              {v.source !== 'pos' &&
                !byShop &&
                order.delivery &&
                order.delivery.state !== 'not_requested' && <DeliveryStatusCard vendorOrderId={order.id} delivery={order.delivery} showMap />}
            </CardBody>
          </Card>
          )}

          <Card>
            <CardHeader title="Timeline" />
            <CardBody>
              {order.history.length === 0 ? (
                <p className="text-sm text-ink-muted">No status changes recorded yet.</p>
              ) : (
                <ol className="relative space-y-4 border-l border-line pl-5">
                  {[...order.history]
                    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                    .map((h) => (
                      <li key={h.id}>
                        <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-surface bg-brand-600" aria-hidden />
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <StatusBadge status={h.to_status} />
                          {h.from_status && <span className="text-xs text-ink-subtle">from {titleCase(h.from_status)}</span>}
                          <span className="text-xs text-ink-subtle">{formatDateTime(h.created_at)}</span>
                        </div>
                        {h.note && <p className="mt-1 text-sm text-ink-muted">{h.note}</p>}
                      </li>
                    ))}
                </ol>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          {order.subscription && <SubscriptionOrderCard sub={order.subscription} />}
          <Card>
            <CardHeader title="Customer" />
            <CardBody className="space-y-3 text-sm">
              <p className="font-medium">{order.customer_name || 'Walk-in / unknown'}</p>
              <CustomerContact phone={order.customer_phone} masked={order.contact_masked} visibleUntil={order.contact_visible_until} />
              {address && (
                <p className="flex gap-2 text-ink-muted">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {address}
                </p>
              )}
              {can('chat') && (
                <Link to={order.platform_order_id ? `/chat?order=${order.platform_order_id}` : '/chat'} className="inline-flex">
                  <Button size="sm" variant="outline" leftIcon={<MessageSquare className="h-4 w-4" />}>
                    Message customer
                  </Button>
                </Link>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Payment" />
            <CardBody className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Status</span>
                {order.is_paid ? <Badge tone="success">Paid</Badge> : <Badge tone="warning">Not paid</Badge>}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Amount</span>
                <span className="font-semibold tabular">{formatCurrency(order.total_amount)}</span>
              </div>
              {order.delivered_at && (
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">{atShop ? 'Handed over' : 'Delivered'}</span>
                  <span>{formatDateTime(order.delivered_at)}</span>
                </div>
              )}
            </CardBody>
          </Card>
          {(order.status === 'rejected' || order.status === 'cancelled') && (
            <Card>
              <CardHeader title={order.status === 'rejected' ? 'Rejection' : 'Cancellation'} />
              <CardBody className="text-sm text-ink-muted">{order.rejection_reason || 'No reason recorded.'}</CardBody>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pending)}
        onClose={closeDialog}
        onConfirm={() => pending && run(pending, note.trim())}
        loading={actionState.isLoading}
        title={pending ? `${pending.label}?` : ''}
        description={
          pending?.action === 'mark_delivered' && atShop
            ? `Order #${order.id} is complete once the customer has it.`
            : pending ? `Order #${order.id} will move to “${titleCase(pending.to)}”. The customer will see this change.` : undefined
        }
        tone={pending?.tone === 'danger' ? 'danger' : 'primary'}
        confirmLabel={pending?.label}
        confirmDisabled={(Boolean(pending?.requiresNote) && note.trim().length < 3) || (askWho && !deliveryBy) || (needsCash && !cashCollected)}
      >
        {askWho && choice && <DeliveryByPicker value={deliveryBy} onChange={setDeliveryBy} charge={choice.delivery_charge} />}
        {needsCash && (
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={cashCollected} onChange={(e) => setCashCollected(e.target.checked)} className="mt-0.5" />
            <span>I collected {formatCurrency(order.total_amount)} in cash from the customer.</span>
          </label>
        )}
        {pending?.requiresNote && (
          <Field label="Reason" required hint="Shared with the customer and support.">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} data-autofocus />
          </Field>
        )}
      </ConfirmDialog>
      <AssignPartnerDialog open={assignOpen} onClose={() => setAssignOpen(false)} vendorOrderId={order.id} />
    </>
  );
}
