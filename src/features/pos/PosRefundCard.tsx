import { useMemo, useRef, useState } from 'react';
import { uuid } from '@/utils/id';
import { RotateCcw, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Field, Input, Select } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { formatCurrency, formatDateTime } from '@/utils/format';
import type { OrderDetail, PosPaymentMethod } from '@/types/api';
import { usePosRefundMutation } from './api';

/** Refunds made so far, and (for the owner and managers) cancelling the sale or refunding some of its items. */
export function PosRefundCard({ order }: { order: OrderDetail }) {
  const refunds = order.refunds ?? [];
  const [mode, setMode] = useState<'items' | 'all' | null>(null);
  if (order.can_refund === undefined) return null; // older server
  if (!order.can_refund && refunds.length === 0) return null;
  return (
    <Card>
      <CardHeader
        title="Refunds"
        description={order.status === 'cancelled' ? 'This sale was cancelled.' : 'Give money back for returned items, or cancel the sale.'}
      />
      <CardBody className="space-y-3">
        {refunds.length > 0 && (
          <ul className="divide-y divide-line rounded-md border border-line text-sm" aria-label="Refunds made">
            {refunds.map((r) => (
              <li key={r.id} className="space-y-0.5 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{r.cancelled_sale ? 'Sale cancelled' : 'Items refunded'}</span>
                  <span className="tabular">{Number(r.amount) ? `${formatCurrency(r.amount)} by ${r.method.toUpperCase()}` : 'Nothing to give back'}</span>
                </div>
                <p className="text-xs text-ink-muted">
                  {r.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')} · {r.reason} · {formatDateTime(r.created_at)}
                  {!r.restocked && ' · not restocked'}
                </p>
              </li>
            ))}
          </ul>
        )}
        {order.can_refund && (
          <div className="flex flex-wrap gap-2">
            {order.is_paid && (
              <Button variant="outline" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={() => setMode('items')}>
                Refund items
              </Button>
            )}
            <Button variant="danger" leftIcon={<XCircle className="h-4 w-4" />} onClick={() => setMode('all')}>
              Cancel sale
            </Button>
          </div>
        )}
      </CardBody>
      {mode && <RefundDialog order={order} mode={mode} onClose={() => setMode(null)} />}
    </Card>
  );
}

function RefundDialog({ order, mode, onClose }: { order: OrderDetail; mode: 'items' | 'all'; onClose: () => void }) {
  const toast = useToast();
  const [refund, { isLoading }] = usePosRefundMutation();
  const items = useMemo(() => (order.items ?? []).filter((i) => i.quantity > (i.refunded_quantity ?? 0)), [order.items]);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const firstMethod = (order.payments?.find((p) => Number(p.amount) > 0)?.provider ?? 'cash') as PosPaymentMethod;
  const [method, setMethod] = useState<PosPaymentMethod>(['cash', 'card', 'upi'].includes(firstMethod) ? firstMethod : 'cash');
  const [error, setError] = useState<string>();
  // One key per dialog: a retried tap refunds once.
  const key = useRef(uuid());

  const chosen = Object.entries(qty).filter(([, q]) => q > 0).map(([id, q]) => ({ item_id: Number(id), quantity: q }));
  const submit = async () => {
    if (reason.trim().length < 3) return setError('Say why (at least 3 characters).');
    if (mode === 'items' && chosen.length === 0) return setError('Choose what is being returned.');
    setError(undefined);
    try {
      const res = await refund({
        orderId: order.id,
        idempotencyKey: key.current,
        request: { reason: reason.trim(), restock, ...(mode === 'items' ? { items: chosen } : {}), ...(order.is_paid ? { refund_method: method } : {}) },
      }).unwrap();
      const back = Number(res.refunded_amount ?? 0) - Number(order.refunded_amount ?? 0);
      toast.success(mode === 'all' ? 'Sale cancelled' : 'Items refunded', back > 0 ? `Give back ${formatCurrency(back)}` : undefined);
      onClose();
    } catch (err) {
      toast.error(mode === 'all' ? 'Could not cancel the sale' : 'Could not refund', err);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={mode === 'all' ? `Cancel sale #${order.id}` : `Refund items on sale #${order.id}`}
      description={
        mode === 'all'
          ? order.is_paid
            ? 'Everything not refunded yet is given back and the sale is cancelled.'
            : 'This sale was not paid, so nothing is given back. The sale is cancelled.'
          : 'Each unit is refunded at its price, plus GST charged on top, less its share of the discount.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant={mode === 'all' ? 'danger' : 'primary'} onClick={submit} loading={isLoading}>
            {mode === 'all' ? 'Cancel sale' : 'Refund'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {mode === 'items' && (
          <ul className="space-y-2" aria-label="Items to refund">
            {items.map((i) => {
              const left = i.quantity - (i.refunded_quantity ?? 0);
              const name = i.product_snapshot?.name ?? `Item ${i.id}`;
              return (
                <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    {name} <span className="text-ink-muted">· {left} left</span>
                  </span>
                  <Input
                    type="number"
                    min={0}
                    max={left}
                    aria-label={`Refund quantity for ${name}`}
                    className="h-8 w-20 text-right"
                    value={qty[i.id] ?? 0}
                    onChange={(e) => setQty((q) => ({ ...q, [i.id]: Math.max(0, Math.min(left, Math.floor(Number(e.target.value) || 0))) }))}
                  />
                </li>
              );
            })}
          </ul>
        )}
        <Field label="Reason" error={error}>
          <Input value={reason} maxLength={255} placeholder="e.g. Damaged pack returned" onChange={(e) => setReason(e.target.value)} />
        </Field>
        {order.is_paid && (
          <Field label="Give money back by">
            <Select value={method} onChange={(e) => setMethod(e.target.value as PosPaymentMethod)}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
            </Select>
          </Field>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          Put the items back in stock
        </label>
        {!restock && <Badge tone="warning">Stock stays as it is (damaged or thrown away)</Badge>}
      </div>
    </Dialog>
  );
}
