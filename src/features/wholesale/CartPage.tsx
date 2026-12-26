import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CreditCard, ShoppingCart, Store, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, Field, Input, Skeleton, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatDateTime, formatNumber } from '@/utils/format';
import { packLabel } from './offers';
import { Problems, Thumb, firstFieldError, useIdempotencyKey, usePayCheckout } from './common';
import {
  useCancelCheckoutMutation,
  useCheckoutMutation,
  useGetCartQuery,
  usePayCheckoutMutation,
  useRemoveCartItemMutation,
  useUpdateCartItemMutation,
  useVerifyCheckoutMutation,
  type CartLine,
  type Checkout,
  type DeliveryMethod,
} from './tradeApi';

function QuantityInput({ line }: { line: CartLine }) {
  const toast = useToast();
  const [value, setValue] = useState(String(line.quantity));
  const [update, state] = useUpdateCartItemMutation();
  useEffect(() => setValue(String(line.quantity)), [line.quantity]);
  const commit = async () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) return setValue(String(line.quantity));
    if (n === line.quantity) return;
    try {
      await update({ id: line.item_id, quantity: n }).unwrap();
    } catch (err) {
      toast.error('Could not change the quantity', err);
      setValue(String(line.quantity));
    }
  };
  return (
    <Input
      aria-label={`Quantity of ${line.offer.name}`}
      inputMode="numeric"
      className="w-20 text-right"
      value={value}
      disabled={state.isLoading}
      onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
      onBlur={() => void commit()}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** A checkout that was created but not paid (payment window closed, network lost): pay or cancel it. */
function PendingCheckout({ checkout, onDone }: { checkout: Checkout; onDone: (paid: boolean) => void }) {
  const toast = useToast();
  const pay = usePayCheckout();
  const [refresh, refreshState] = usePayCheckoutMutation();
  const [verify, verifyState] = useVerifyCheckoutMutation();
  const [cancel, cancelState] = useCancelCheckoutMutation();
  const payNow = async () => {
    try {
      const fresh = await refresh(checkout.id).unwrap();
      if (fresh.status !== 'pending') {
        toast.warning('This order can no longer be paid', `It is ${fresh.status_label.toLowerCase()}. Your cart is empty; add the items again.`);
        return onDone(false);
      }
      const proof = await pay(fresh, `Wholesale order (${fresh.orders.length} supplier${fresh.orders.length > 1 ? 's' : ''})`);
      await verify({ id: fresh.id, ...proof }).unwrap();
      toast.success('Paid', 'Your suppliers have your orders.');
      onDone(true);
    } catch (err) {
      if (err instanceof Error && err.message === 'cancelled') toast.info('Payment cancelled', 'No money was taken.');
      else toast.error('Payment did not go through', err);
    }
  };
  return (
    <Card className="mb-4 border-amber-300 p-4" role="status">
      <p className="font-medium">Waiting for your payment of {formatCurrency(checkout.total)}</p>
      <p className="text-sm text-ink-muted">
        The stock is held for you until {formatDateTime(checkout.expires_at)}. Orders: {checkout.orders.map((o) => o.number).join(', ')}.
      </p>
      <div className="mt-3 flex gap-2">
        <Button leftIcon={<CreditCard className="h-4 w-4" />} loading={refreshState.isLoading || verifyState.isLoading} onClick={() => void payNow()}>
          Pay now
        </Button>
        <Button
          variant="outline"
          loading={cancelState.isLoading}
          onClick={async () => {
            try {
              await cancel(checkout.id).unwrap();
              toast.info('Order cancelled', 'Nothing was charged.');
              onDone(false);
            } catch (err) {
              toast.error('Could not cancel', err);
            }
          }}
        >
          Cancel order
        </Button>
      </div>
    </Card>
  );
}

export function CartPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { data: cart, isLoading, error, refetch } = useGetCartQuery();
  const [remove] = useRemoveCartItemMutation();
  const [checkout, checkoutState] = useCheckoutMutation();
  const [verify, verifyState] = useVerifyCheckoutMutation();
  const pay = usePayCheckout();
  const [key, resetKey] = useIdempotencyKey();
  const [delivery, setDelivery] = useState<Record<string, DeliveryMethod>>({});
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<Checkout | null>(null);

  // Default each supplier to its first way of delivering that works.
  useEffect(() => {
    if (!cart) return;
    setDelivery((d) => {
      const next = { ...d };
      for (const g of cart.groups) {
        const key = String(g.seller.id);
        const current = g.delivery_options.find((o) => o.method === next[key] && o.available);
        if (!current) {
          const first = g.delivery_options.find((o) => o.available);
          if (first) next[key] = first.method;
          else delete next[key];
        }
      }
      return next;
    });
  }, [cart]);

  const total = useMemo(() => {
    if (!cart) return 0;
    return cart.groups.reduce((sum, g) => {
      const opt = g.delivery_options.find((o) => o.method === delivery[String(g.seller.id)]);
      return sum + Number(g.goods_total) + Number(opt?.charge ?? 0);
    }, 0);
  }, [cart, delivery]);

  const ready = Boolean(cart?.ok) && Boolean(cart?.groups.every((g) => delivery[String(g.seller.id)]));

  const placeOrder = async () => {
    let created: Checkout;
    try {
      created = await checkout({ key, delivery, note }).unwrap();
    } catch (err) {
      const fields = isApiError(err) ? err.fieldErrors : {};
      const msg = firstFieldError(fields);
      if (msg) toast.warning('Check your cart', msg);
      else toast.error('Could not place the order', err);
      refetch();
      return;
    }
    resetKey();
    try {
      const proof = await pay(created, `Wholesale order (${created.orders.length} supplier${created.orders.length > 1 ? 's' : ''})`);
      await verify({ id: created.id, ...proof }).unwrap();
      toast.success('Order placed and paid', `${created.orders.length} purchase order${created.orders.length > 1 ? 's' : ''} sent to your suppliers.`);
      navigate(created.orders.length === 1 ? `/wholesale/purchases/${created.orders[0].id}` : '/wholesale/purchases');
    } catch (err) {
      setPending(created);
      if (err instanceof Error && err.message === 'cancelled') toast.info('Payment not finished', 'Your order is saved. Pay now or cancel it below.');
      else toast.error('Payment did not go through', err);
    }
  };

  return (
    <>
      <PageHeader title="Wholesale cart" description="Each supplier's part becomes its own purchase order. You pay for all of them at once." backTo="/wholesale/market" />
      {pending && (
        <PendingCheckout
          checkout={pending}
          onDone={(paid) => {
            setPending(null);
            if (paid) navigate('/wholesale/purchases');
          }}
        />
      )}
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading || !cart ? (
        <Skeleton className="h-64 w-full" />
      ) : cart.groups.length === 0 ? (
        !pending && (
          <Card>
            <EmptyState
              icon={<ShoppingCart className="h-5 w-5" />}
              title="Your wholesale cart is empty"
              description="Find stock in the wholesale market."
              action={
                <Link to="/wholesale/market">
                  <Button>Go to the market</Button>
                </Link>
              }
            />
          </Card>
        )
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-4">
            {cart.groups.map((g) => {
              const sid = String(g.seller.id);
              return (
                <Card key={sid}>
                  <CardHeader
                    title={
                      <span className="flex items-center gap-2">
                        <Store className="h-4 w-4" /> {g.seller.name}
                      </span>
                    }
                    description={`${g.seller.city ? `${g.seller.city} · ` : ''}dispatches in ${g.seller.dispatch_days} day${g.seller.dispatch_days === 1 ? '' : 's'}${Number(g.seller.min_order_value) ? ` · minimum order ${formatCurrency(g.seller.min_order_value)}` : ''}`}
                  />
                  <ul className="divide-y divide-line">
                    {g.lines.map((l) => (
                      <li key={l.item_id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <Thumb src={l.offer.image} />
                          <div className="min-w-0">
                            <p className="font-medium">{l.offer.name}</p>
                            <p className="text-xs text-ink-subtle tabular">
                              {packLabel(l.offer)} · {formatCurrency(l.quote.unit_price)} each{l.quote.tier_min_quantity ? ' (bulk price)' : ''}
                              {l.quote.negotiated ? ' (your price)' : ''} · {formatNumber(l.quote.retail_units)} units
                            </p>
                            {Object.keys(l.problems).length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{Object.values(l.problems).join(' ')}</p>}
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <QuantityInput line={l} />
                          <span className="w-24 text-right font-medium tabular">{formatCurrency(l.quote.total)}</span>
                          <Button size="sm" variant="ghost" aria-label={`Remove ${l.offer.name}`} onClick={() => void remove(l.item_id)}>
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-3 border-t border-line p-4">
                    <fieldset>
                      <legend className="mb-2 text-sm font-medium">Delivery</legend>
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        {g.delivery_options.map((o) => (
                          <label
                            key={o.method}
                            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${o.available ? 'cursor-pointer border-line' : 'cursor-not-allowed border-line opacity-60'} ${delivery[sid] === o.method ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/30' : ''}`}
                            title={o.reason || undefined}
                          >
                            <input
                              type="radio"
                              name={`delivery-${sid}`}
                              disabled={!o.available}
                              checked={delivery[sid] === o.method}
                              onChange={() => setDelivery({ ...delivery, [sid]: o.method })}
                            />
                            {o.label} · {Number(o.charge) ? formatCurrency(o.charge) : 'Free'}
                            {!o.available && <span className="text-xs">({o.reason})</span>}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <Problems problems={g.problems} />
                    <p className="text-right text-sm tabular">
                      Goods {formatCurrency(g.subtotal)} + GST {formatCurrency(g.tax_amount)} = <span className="font-semibold">{formatCurrency(g.goods_total)}</span>
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
          <Card className="h-fit space-y-3 p-4 lg:sticky lg:top-4">
            <p className="text-sm text-ink-muted">
              {cart.groups.length} supplier{cart.groups.length > 1 ? 's' : ''} · {cart.count} product{cart.count > 1 ? 's' : ''}
            </p>
            <p className="flex items-baseline justify-between">
              <span className="font-medium">To pay</span>
              <span className="text-xl font-semibold tabular">{formatCurrency(total)}</span>
            </p>
            <p className="text-xs text-ink-subtle">Incl. GST and delivery. Paid now by UPI, card or net banking through Razorpay; there is no pay-later.</p>
            <Field label="Note for the suppliers">
              <Textarea rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button className="w-full" leftIcon={<CreditCard className="h-4 w-4" />} disabled={!ready || Boolean(pending)} loading={checkoutState.isLoading || verifyState.isLoading} onClick={() => void placeOrder()}>
              Place order and pay
            </Button>
            {!cart.ok && <p className="text-xs text-amber-700 dark:text-amber-400">Fix the items marked above first.</p>}
          </Card>
        </div>
      )}
    </>
  );
}
