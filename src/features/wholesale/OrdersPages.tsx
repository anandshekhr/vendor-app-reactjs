import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, CreditCard, PackageCheck, Truck } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Dialog, Field, Input, Select, Skeleton, Tabs, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/utils/format';
import { units } from './offers';
import { OrderStatusBadge, ReasonDialog, usePayCheckout } from './common';
import {
  useDispatchSaleMutation,
  useGetPurchaseQuery,
  useGetSaleQuery,
  useListPurchasesQuery,
  useListSalesQuery,
  useListWarehousesQuery,
  useMarkShipmentDeliveredMutation,
  usePayCheckoutMutation,
  usePurchaseActionMutation,
  useReceiveShipmentMutation,
  useSaleActionMutation,
  useVerifyCheckoutMutation,
  type ReceiptCounts,
  type Shipment,
  type WholesaleOrderDetail,
} from './tradeApi';

type Side = 'buyer' | 'seller';

const BUYER_TABS = [
  { value: '', label: 'All' },
  { value: 'confirmed,accepted,packed', label: 'Ordered' },
  { value: 'partially_dispatched,dispatched,delivered', label: 'To receive' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled,rejected,refunded,pending_payment', label: 'Other' },
];
const SELLER_TABS = [
  { value: '', label: 'All' },
  { value: 'confirmed', label: 'New' },
  { value: 'accepted,packed,partially_dispatched', label: 'To dispatch' },
  { value: 'dispatched,delivered', label: 'On the way' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled,rejected,refunded', label: 'Cancelled' },
];

function OrderList({ side }: { side: Side }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [page, setPage] = useState(1);
  const purchases = useListPurchasesQuery({ status, q, page }, { skip: side !== 'buyer' });
  const sales = useListSalesQuery({ status, q, page }, { skip: side !== 'seller' });
  const { data, isLoading, isFetching, error, refetch } = side === 'buyer' ? purchases : sales;
  useEffect(() => setPage(1), [status, q]);
  const base = side === 'buyer' ? '/wholesale/purchases' : '/wholesale/sales';
  return (
    <>
      <PageHeader
        title={side === 'buyer' ? 'Purchase orders' : 'Wholesale orders'}
        description={side === 'buyer' ? 'What you bought wholesale. Count each delivery to add the stock to your shop.' : 'Orders other shops placed with you. Accept, pack and dispatch them.'}
        actions={
          side === 'buyer' ? (
            <Link to="/wholesale/market">
              <Button variant="outline">Buy more</Button>
            </Link>
          ) : undefined
        }
      />
      <Card>
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <Tabs label="Order status" items={side === 'buyer' ? BUYER_TABS : SELLER_TABS} value={status} onChange={setStatus} className="border-b-0" />
          <SearchInput value={search} onChange={setSearch} placeholder={side === 'buyer' ? 'Order number or supplier' : 'Order number or buyer'} label="Search orders" />
        </div>
        <DataTable
          rows={data?.results}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          rowKey={(o) => o.id}
          onRowClick={(o) => navigate(`${base}/${o.id}`)}
          caption={side === 'buyer' ? 'Purchase orders' : 'Wholesale orders'}
          empty={<EmptyState icon={<ClipboardCheck className="h-5 w-5" />} title="No orders here" description={status || q ? 'Try another tab or search.' : side === 'buyer' ? 'Your wholesale purchases will show here.' : 'Orders from shops will show here.'} />}
          columns={[
            {
              key: 'number',
              header: 'Order',
              cell: (o) => (
                <div>
                  <Link to={`${base}/${o.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                    {o.number}
                  </Link>
                  <p className="text-xs text-ink-subtle">{side === 'buyer' ? o.seller.name : o.buyer.name}</p>
                  <div className="mt-1 md:hidden">
                    <OrderStatusBadge status={o.status} label={o.status_label} />
                  </div>
                </div>
              ),
            },
            { key: 'date', header: 'Placed', hideOnMobile: true, cell: (o) => <span className="text-sm">{formatDate(o.created_at)}</span> },
            { key: 'items', header: 'Items', hideOnMobile: true, align: 'right', cell: (o) => <span className="tabular">{o.item_count}</span> },
            { key: 'status', header: 'Status', hideOnMobile: true, cell: (o) => <OrderStatusBadge status={o.status} label={o.status_label} /> },
            { key: 'total', header: 'Total', align: 'right', cell: (o) => <span className="font-medium tabular">{formatCurrency(o.total)}</span> },
          ]}
        />
        {data && <Pagination page={page} count={data.count} pageSize={20} hasNext={Boolean(data.next)} onPageChange={setPage} />}
      </Card>
    </>
  );
}

export const PurchasesPage = () => <OrderList side="buyer" />;
export const SalesOrdersPage = () => <OrderList side="seller" />;

function DispatchDialog({ order, open, onClose }: { order: WholesaleOrderDetail; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const { data: warehouses } = useListWarehousesQuery(undefined, { skip: !open });
  const [qty, setQty] = useState<Record<number, string>>({});
  const [form, setForm] = useState({ warehouse_id: '', packages: '1', weight_kg: '', vehicle_number: '', driver_name: '', driver_phone: '', tracking_note: '' });
  const [error, setError] = useState('');
  const [dispatch, state] = useDispatchSaleMutation();
  useEffect(() => {
    if (!open) return;
    setQty(Object.fromEntries(order.items.map((i) => [i.id, String(i.quantity - i.dispatched_quantity)])));
    setError('');
  }, [open, order]);
  const save = async () => {
    const items = Object.fromEntries(Object.entries(qty).map(([k, v]) => [k, Number(v) || 0]));
    if (!Object.values(items).some(Boolean)) return setError('Enter how many packs go in this shipment.');
    try {
      await dispatch({
        id: order.id, items, warehouse_id: form.warehouse_id ? Number(form.warehouse_id) : null, packages: Number(form.packages) || 1,
        weight_kg: form.weight_kg || undefined, vehicle_number: form.vehicle_number, driver_name: form.driver_name,
        driver_phone: form.driver_phone, tracking_note: form.tracking_note,
      }).unwrap();
      toast.success('Dispatched', order.delivery_method === 'platform' ? 'A TheNearByShop rider has been requested.' : 'The buyer can now track it.');
      onClose();
    } catch (err) {
      const msg = isApiError(err) ? Object.values(err.fieldErrors).join(' ') : '';
      if (msg) setError(msg);
      else toast.error('Could not dispatch', err);
    }
  };
  const activeWarehouses = (warehouses ?? []).filter((w) => w.is_active);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={`Dispatch ${order.number}`}
      description="Send everything now, or part of it; send the rest later as another shipment."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button leftIcon={<Truck className="h-4 w-4" />} loading={state.isLoading} onClick={() => void save()}>
            Dispatch
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <table className="w-full text-sm">
          <caption className="sr-only">Packs in this shipment</caption>
          <thead className="text-left text-xs text-ink-subtle">
            <tr>
              <th className="py-1 font-medium">Product</th>
              <th className="py-1 text-right font-medium">Left</th>
              <th className="py-1 text-right font-medium">This shipment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {order.items.map((i) => {
              const left = i.quantity - i.dispatched_quantity;
              return (
                <tr key={i.id}>
                  <td className="py-2">{i.name}</td>
                  <td className="py-2 text-right tabular">{units(left, i.unit_label)}</td>
                  <td className="py-2 text-right">
                    <Input
                      aria-label={`Packs of ${i.name} to dispatch`}
                      inputMode="numeric"
                      className="ml-auto w-20 text-right"
                      disabled={!left}
                      value={qty[i.id] ?? ''}
                      onChange={(e) => setQty({ ...qty, [i.id]: e.target.value.replace(/\D/g, '') })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="grid gap-3 sm:grid-cols-2">
          {activeWarehouses.length > 0 && (
            <Field label="From warehouse">
              <Select value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })}>
                <option value="">Main address</option>
                {activeWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Packages">
            <Input inputMode="numeric" value={form.packages} onChange={(e) => setForm({ ...form, packages: e.target.value.replace(/\D/g, '') })} />
          </Field>
          <Field label="Weight (kg)" hint={order.delivery_method === 'platform' ? 'Decides the vehicle for TheNearByShop delivery.' : undefined}>
            <Input inputMode="decimal" value={form.weight_kg} onChange={(e) => setForm({ ...form, weight_kg: e.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
          {order.delivery_method !== 'platform' && (
            <>
              <Field label="Vehicle number">
                <Input value={form.vehicle_number} maxLength={20} onChange={(e) => setForm({ ...form, vehicle_number: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Driver name">
                <Input value={form.driver_name} maxLength={100} onChange={(e) => setForm({ ...form, driver_name: e.target.value })} />
              </Field>
              <Field label="Driver phone">
                <Input inputMode="tel" value={form.driver_phone} maxLength={20} onChange={(e) => setForm({ ...form, driver_phone: e.target.value })} />
              </Field>
            </>
          )}
        </div>
        <Field label="Note for the buyer">
          <Input value={form.tracking_note} maxLength={255} onChange={(e) => setForm({ ...form, tracking_note: e.target.value })} />
        </Field>
        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function ReceiveDialog({ order, shipment, onClose }: { order: WholesaleOrderDetail; shipment: Shipment | null; onClose: () => void }) {
  const toast = useToast();
  const [counts, setCounts] = useState<Record<number, { damaged: string; missing: string; rejected: string }>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [receive, state] = useReceiveShipmentMutation();
  useEffect(() => {
    if (!shipment) return;
    setCounts(Object.fromEntries(shipment.items.map((i) => [i.id, { damaged: '', missing: '', rejected: '' }])));
    setNote('');
    setError('');
  }, [shipment]);
  if (!shipment) return null;
  const n = (v: string) => Number(v) || 0;
  const save = async () => {
    for (const i of shipment.items) {
      const c = counts[i.id];
      if (c && n(c.damaged) + n(c.missing) + n(c.rejected) > i.quantity) return setError(`${i.name}: more counted than the ${units(i.quantity, i.unit_label)} sent.`);
    }
    const items: ReceiptCounts = Object.fromEntries(
      Object.entries(counts)
        .filter(([, c]) => n(c.damaged) || n(c.missing) || n(c.rejected))
        .map(([k, c]) => [k, { damaged: n(c.damaged), missing: n(c.missing), rejected: n(c.rejected) }]),
    );
    try {
      const res = await receive({ id: order.id, shipmentId: shipment.id, items, note }).unwrap();
      const added = res.shipments.find((s) => s.id === shipment.id)?.items.reduce((s, i) => s + (i.receipt?.added_units ?? 0), 0) ?? 0;
      const created = res.shipments.find((s) => s.id === shipment.id)?.items.some((i) => i.receipt?.created_listing);
      toast.success(
        `${formatNumber(added)} units added to your stock`,
        res.status === 'disputed' ? 'We have told the supplier about the problem; TheNearByShop will settle it.' : created ? 'New products were added as hidden listings: set their price in Products to start selling.' : undefined,
      );
      onClose();
    } catch (err) {
      const msg = isApiError(err) ? Object.values(err.fieldErrors).join(' ') : '';
      if (msg) setError(msg);
      else toast.error('Could not save the count', err);
    }
  };
  const set = (id: number, k: 'damaged' | 'missing' | 'rejected', v: string) => setCounts({ ...counts, [id]: { ...counts[id], [k]: v.replace(/\D/g, '') } });
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={`Count shipment ${shipment.number}`}
      description="Everything you don't mark is taken as received in good condition. Accepted packs go into your stock as single units; your selling prices don't change."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button leftIcon={<PackageCheck className="h-4 w-4" />} loading={state.isLoading} onClick={() => void save()}>
            Add to my stock
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {shipment.items.map((i) => {
          const c = counts[i.id] ?? { damaged: '', missing: '', rejected: '' };
          const accepted = Math.max(0, i.quantity - n(c.damaged) - n(c.missing) - n(c.rejected));
          return (
            <fieldset key={i.id} className="rounded-md border border-line p-3">
              <legend className="px-1 text-sm font-medium">{i.name}</legend>
              <p className="mb-2 text-xs text-ink-subtle">
                Sent {units(i.quantity, i.unit_label)} of {i.units_per_pack} · accepting {units(accepted, i.unit_label)} = {formatNumber(accepted * i.units_per_pack)} units
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['damaged', 'missing', 'rejected'] as const).map((k) => (
                  <Field key={k} label={k[0].toUpperCase() + k.slice(1)}>
                    <Input inputMode="numeric" value={c[k]} onChange={(e) => set(i.id, k, e.target.value)} />
                  </Field>
                ))}
              </div>
            </fieldset>
          );
        })}
        <Field label="Note (what was wrong, if anything)">
          <Textarea rows={2} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function ShipmentCard({ order, s, side, onReceive }: { order: WholesaleOrderDetail; s: Shipment; side: Side; onReceive: () => void }) {
  const toast = useToast();
  const [delivered, state] = useMarkShipmentDeliveredMutation();
  return (
    <div className="rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          Shipment {s.number} <Badge tone={s.status === 'received' ? 'success' : s.status === 'delivered' ? 'info' : 'purple'}>{s.status_label}</Badge>
        </p>
        <p className="text-xs text-ink-subtle">
          {s.method_label} · {formatDateTime(s.dispatched_at)}
        </p>
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        {[`${s.packages} package${s.packages > 1 ? 's' : ''}`, s.weight_kg && `${s.weight_kg} kg`, s.warehouse, s.vehicle_number, s.driver_name && `${s.driver_name}${s.driver_phone ? ` (${s.driver_phone})` : ''}`, s.tracking_note]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <ul className="mt-2 space-y-0.5 text-sm">
        {s.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2">
            <span>{i.name}</span>
            <span className="tabular text-ink-muted">
              {units(i.quantity, i.unit_label)}
              {i.receipt && ` · ${i.receipt.accepted_quantity} accepted${i.receipt.damaged_quantity ? `, ${i.receipt.damaged_quantity} damaged` : ''}${i.receipt.missing_quantity ? `, ${i.receipt.missing_quantity} missing` : ''}${i.receipt.rejected_quantity ? `, ${i.receipt.rejected_quantity} rejected` : ''}`}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        {side === 'seller' && s.status === 'dispatched' && s.method !== 'platform' && (
          <Button
            size="sm"
            variant="outline"
            loading={state.isLoading}
            onClick={async () => {
              try {
                await delivered({ id: order.id, shipmentId: s.id }).unwrap();
                toast.success('Marked delivered');
              } catch (err) {
                toast.error('Could not update', err);
              }
            }}
          >
            Mark delivered
          </Button>
        )}
        {side === 'buyer' && !s.receipt && ['dispatched', 'delivered'].includes(s.status) && !['cancelled', 'refunded'].includes(order.status) && (
          <Button size="sm" leftIcon={<PackageCheck className="h-4 w-4" />} onClick={onReceive}>
            Count and receive
          </Button>
        )}
      </div>
    </div>
  );
}

function OrderDetail({ side }: { side: Side }) {
  const toast = useToast();
  const id = Number(useParams().id);
  const purchase = useGetPurchaseQuery(id, { skip: side !== 'buyer' });
  const sale = useGetSaleQuery(id, { skip: side !== 'seller' });
  const { data: order, isLoading, error, refetch } = side === 'buyer' ? purchase : sale;
  const [buyerAction, buyerState] = usePurchaseActionMutation();
  const [sellerAction, sellerState] = useSaleActionMutation();
  const [refresh] = usePayCheckoutMutation();
  const [verify, verifyState] = useVerifyCheckoutMutation();
  const pay = usePayCheckout();
  const [reasonFor, setReasonFor] = useState<null | 'reject' | 'cancel' | 'dispute'>(null);
  const [dispatching, setDispatching] = useState(false);
  const [receiving, setReceiving] = useState<Shipment | null>(null);
  const back = side === 'buyer' ? '/wholesale/purchases' : '/wholesale/sales';

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !order) return <Skeleton className="h-96 w-full" />;

  const run = async (action: string, reason?: string) => {
    try {
      if (side === 'buyer') await buyerAction({ id: order.id, action: action as 'cancel' | 'complete' | 'dispute', reason }).unwrap();
      else await sellerAction({ id: order.id, action: action as 'accept' | 'pack' | 'reject' | 'cancel', reason }).unwrap();
      toast.success(
        { accept: 'Order accepted', pack: 'Marked packed', reject: 'Order rejected; the buyer is refunded', cancel: 'Order cancelled; the money goes back', complete: 'Order completed', dispute: 'Problem reported' }[action] ?? 'Done',
      );
      setReasonFor(null);
    } catch (err) {
      toast.error('Could not update the order', err);
    }
  };
  const can = (s: string) => order.actions.includes(s as never);
  const payNow = async () => {
    try {
      const fresh = await refresh(order.checkout_id).unwrap();
      if (fresh.status !== 'pending') return toast.warning('This order can no longer be paid', `It is ${fresh.status_label.toLowerCase()}.`);
      const proof = await pay(fresh, `Wholesale ${order.number}`);
      await verify({ id: fresh.id, ...proof }).unwrap();
      toast.success('Paid', 'Your supplier has the order.');
    } catch (err) {
      if (err instanceof Error && err.message === 'cancelled') toast.info('Payment cancelled', 'No money was taken.');
      else toast.error('Payment did not go through', err);
    }
  };
  const busy = buyerState.isLoading || sellerState.isLoading;
  const left = order.items.some((i) => i.dispatched_quantity < i.quantity);

  return (
    <>
      <PageHeader
        backTo={back}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {order.number} <OrderStatusBadge status={order.status} label={order.status_label} />
          </span>
        }
        description={`${side === 'buyer' ? `From ${order.seller.name}` : `For ${order.buyer.name}`} · placed ${formatDateTime(order.created_at)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {side === 'buyer' && order.status === 'pending_payment' && order.payment_status === 'pending' && (
              <Button leftIcon={<CreditCard className="h-4 w-4" />} loading={verifyState.isLoading} onClick={() => void payNow()}>
                Pay {formatCurrency(order.total)}
              </Button>
            )}
            {side === 'seller' && can('accepted') && (
              <Button leftIcon={<CheckCircle2 className="h-4 w-4" />} loading={busy} onClick={() => void run('accept')}>
                Accept
              </Button>
            )}
            {side === 'seller' && can('packed') && (
              <Button variant="outline" loading={busy} onClick={() => void run('pack')}>
                Mark packed
              </Button>
            )}
            {side === 'seller' && ['accepted', 'packed', 'partially_dispatched'].includes(order.status) && left && (
              <Button leftIcon={<Truck className="h-4 w-4" />} onClick={() => setDispatching(true)}>
                Dispatch
              </Button>
            )}
            {side === 'buyer' && can('completed') && (
              <Button leftIcon={<CheckCircle2 className="h-4 w-4" />} loading={busy} onClick={() => void run('complete')}>
                All received, complete
              </Button>
            )}
            {side === 'buyer' && can('disputed') && (
              <Button variant="outline" onClick={() => setReasonFor('dispute')}>
                Report a problem
              </Button>
            )}
            {side === 'seller' && can('rejected') && (
              <Button variant="danger" onClick={() => setReasonFor('reject')}>
                Reject
              </Button>
            )}
            {side === 'seller' && !can('rejected') && can('cancelled') && (
              <Button variant="danger" onClick={() => setReasonFor('cancel')}>
                Cancel
              </Button>
            )}
            {side === 'buyer' && can('cancelled') && order.status !== 'pending_payment' && (
              <Button variant="outline" onClick={() => setReasonFor('cancel')}>
                Cancel order
              </Button>
            )}
          </div>
        }
      />
      {order.reason && ['cancelled', 'rejected', 'disputed', 'refunded'].includes(order.status) && (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{order.reason}</p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Items" />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Items on {order.number}</caption>
                <thead className="text-left text-xs text-ink-subtle">
                  <tr>
                    <th className="px-4 py-2 font-medium">Product</th>
                    <th className="px-4 py-2 text-right font-medium">Quantity</th>
                    <th className="px-4 py-2 text-right font-medium">Price</th>
                    <th className="px-4 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2">
                        <p className="font-medium">{i.name}</p>
                        <p className="text-xs text-ink-subtle">
                          {i.unit_label} of {i.units_per_pack} · {formatNumber(i.retail_units)} units{i.negotiated ? ' · your price' : ''}
                          {i.batch_number ? ` · batch ${i.batch_number}` : ''}
                          {i.expiry_date ? ` · best before ${formatDate(i.expiry_date)}` : ''}
                        </p>
                        {(i.dispatched_quantity > 0 || i.accepted_quantity > 0) && (
                          <p className="text-xs text-ink-subtle">
                            Dispatched {i.dispatched_quantity}/{i.quantity}
                            {i.received_quantity ? ` · accepted ${i.accepted_quantity}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right tabular">{units(i.quantity, i.unit_label)}</td>
                      <td className="px-4 py-2 text-right tabular">{formatCurrency(i.unit_price)}</td>
                      <td className="px-4 py-2 text-right font-medium tabular">{formatCurrency(i.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card>
            <CardHeader title="Shipments" description={order.shipments.length ? undefined : side === 'seller' ? 'Nothing dispatched yet.' : 'The supplier has not dispatched yet.'} />
            {order.shipments.length > 0 && (
              <div className="space-y-3 p-4 pt-0">
                {order.shipments.map((s) => (
                  <ShipmentCard key={s.id} order={order} s={s} side={side} onReceive={() => setReceiving(s)} />
                ))}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="History" />
            <ol className="space-y-2 p-4 pt-0 text-sm">
              {order.events.map((e, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-36 shrink-0 text-xs text-ink-subtle">{formatDateTime(e.at)}</span>
                  <span>
                    {e.to.replace(/_/g, ' ')}
                    {e.by !== 'system' ? ` by ${e.by === side ? 'you' : e.by}` : ''}
                    {e.note ? ` · ${e.note}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <div className="space-y-4">
          <Card className="p-4">
            <dl className="grid grid-cols-2 gap-y-1 text-sm tabular">
              <dt className="text-ink-subtle">Goods</dt>
              <dd className="text-right">{formatCurrency(order.subtotal)}</dd>
              <dt className="text-ink-subtle">GST</dt>
              <dd className="text-right">{formatCurrency(order.tax_amount)}</dd>
              <dt className="text-ink-subtle">Delivery</dt>
              <dd className="text-right">{formatCurrency(order.delivery_charge)}</dd>
              <dt className="font-medium">Total</dt>
              <dd className="text-right font-semibold">{formatCurrency(order.total)}</dd>
              {Number(order.refunded_amount) > 0 && (
                <>
                  <dt className="text-ink-subtle">Refunded</dt>
                  <dd className="text-right">{formatCurrency(order.refunded_amount)}</dd>
                </>
              )}
              {side === 'seller' && order.settled_amount && (
                <>
                  <dt className="text-ink-subtle">Paid to your wallet</dt>
                  <dd className="text-right font-medium text-emerald-700 dark:text-emerald-400">{formatCurrency(order.settled_amount)}</dd>
                </>
              )}
            </dl>
            {side === 'seller' && !order.settled_amount && !['cancelled', 'rejected', 'refunded'].includes(order.status) && (
              <p className="mt-2 text-xs text-ink-subtle">You are paid to your wallet when the buyer has received the goods.</p>
            )}
          </Card>
          <Card className="space-y-2 p-4 text-sm">
            <p>
              <span className="text-ink-subtle">Delivery: </span>
              {order.delivery_method_label}
            </p>
            {order.expected_dispatch_date && (
              <p>
                <span className="text-ink-subtle">Dispatch by: </span>
                {formatDate(order.expected_dispatch_date)}
              </p>
            )}
            <p>
              <span className="text-ink-subtle">{side === 'buyer' ? 'Supplier' : 'Buyer'}: </span>
              {side === 'buyer' ? order.seller.name : order.buyer.legal_name || order.buyer.name}
              {(side === 'buyer' ? order.seller.gstin : order.buyer.gstin) && <span className="block text-xs text-ink-subtle">GSTIN {side === 'buyer' ? order.seller.gstin : order.buyer.gstin}</span>}
            </p>
            {side === 'seller' && typeof order.buyer_snapshot.address === 'string' && (
              <p>
                <span className="text-ink-subtle">Deliver to: </span>
                {order.buyer_snapshot.address}
              </p>
            )}
            {order.buyer_note && (
              <p>
                <span className="text-ink-subtle">Note: </span>
                {order.buyer_note}
              </p>
            )}
            {order.refunds.map((r) => (
              <p key={r.id} className="text-xs text-ink-muted">
                Refund {formatCurrency(r.amount)} · {r.status} · {formatDate(r.created_at)}
              </p>
            ))}
          </Card>
        </div>
      </div>
      {side === 'seller' && <DispatchDialog order={order} open={dispatching} onClose={() => setDispatching(false)} />}
      <ReceiveDialog order={order} shipment={receiving} onClose={() => setReceiving(null)} />
      <ReasonDialog
        open={reasonFor !== null}
        onClose={() => setReasonFor(null)}
        loading={busy}
        required={!(side === 'buyer' && reasonFor === 'cancel')}
        title={reasonFor === 'reject' ? 'Reject this order?' : reasonFor === 'dispute' ? 'Report a problem' : 'Cancel this order?'}
        description={reasonFor === 'dispute' ? 'TheNearByShop looks at it with the supplier and settles any refund.' : 'The buyer is refunded in full and the stock goes back.'}
        label={reasonFor === 'dispute' ? 'What is wrong?' : 'Reason'}
        confirmLabel={reasonFor === 'reject' ? 'Reject order' : reasonFor === 'dispute' ? 'Report' : 'Cancel order'}
        onConfirm={(reason) => void run(reasonFor!, reason)}
      />
    </>
  );
}

export const PurchaseDetailPage = () => <OrderDetail side="buyer" />;
export const SalesOrderDetailPage = () => <OrderDetail side="seller" />;
