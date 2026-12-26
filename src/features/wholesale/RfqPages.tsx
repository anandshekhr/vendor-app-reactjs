import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileQuestion, Plus, Send, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Field, Input, Select, Skeleton, Tabs, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import { units } from './offers';
import { ProductPicker } from './WholesaleOffersPage';
import { useIdempotencyKey, usePayCheckout } from './common';
import {
  DELIVERY_LABELS,
  useAcceptQuotationMutation,
  useCancelRfqMutation,
  useCreateRfqMutation,
  useGetQuoteRequestQuery,
  useGetRfqQuery,
  useListQuoteRequestsQuery,
  useListRfqsQuery,
  useListSupplierDirectoryQuery,
  useSendQuotationMutation,
  useVerifyCheckoutMutation,
  useWithdrawQuotationMutation,
  type DeliveryMethod,
  type Quotation,
  type Rfq,
  type RfqDetail,
} from './tradeApi';

const RFQ_TONE: Record<Rfq['status'], 'success' | 'neutral' | 'warning' | 'info'> = { open: 'info', accepted: 'success', closed: 'neutral', cancelled: 'neutral' };
const QUOTE_TONE: Record<Quotation['status'], 'success' | 'neutral' | 'warning' | 'info'> = { submitted: 'info', accepted: 'success', declined: 'neutral', withdrawn: 'warning' };
const TABS = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'closed', label: 'Closed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function RfqList({ side }: { side: 'buyer' | 'seller' }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const mine = useListRfqsQuery({ status, page }, { skip: side !== 'buyer' });
  const inbox = useListQuoteRequestsQuery({ status, page }, { skip: side !== 'seller' });
  const { data, isLoading, isFetching, error, refetch } = side === 'buyer' ? mine : inbox;
  useEffect(() => setPage(1), [status]);
  const base = side === 'buyer' ? '/wholesale/rfq' : '/wholesale/quotations';
  return (
    <>
      <PageHeader
        title={side === 'buyer' ? 'Price requests' : 'Quote requests'}
        description={side === 'buyer' ? 'Ask several suppliers for a price on what you need, then accept the best quote.' : 'Shops asking you for a price. Quote from your wholesale offers.'}
        actions={
          side === 'buyer' ? (
            <Link to="/wholesale/rfq/new">
              <Button leftIcon={<Plus className="h-4 w-4" />}>New request</Button>
            </Link>
          ) : undefined
        }
      />
      <Card>
        <div className="p-4">
          <Tabs label="Request status" items={TABS} value={status} onChange={setStatus} className="border-b-0" />
        </div>
        <DataTable
          rows={data?.results}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`${base}/${r.id}`)}
          caption={side === 'buyer' ? 'Price requests' : 'Quote requests'}
          empty={
            <EmptyState
              icon={<FileQuestion className="h-5 w-5" />}
              title={side === 'buyer' ? 'No price requests' : 'No quote requests'}
              description={side === 'buyer' ? 'Ask suppliers for a price on bulk quantities.' : 'Requests from shops for products you sell show here.'}
            />
          }
          columns={[
            {
              key: 'title',
              header: 'Request',
              cell: (r) => (
                <div>
                  <Link to={`${base}/${r.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                    {r.title}
                  </Link>
                  <p className="text-xs text-ink-subtle">
                    {r.number}
                    {side === 'seller' ? ` · ${r.buyer.name}` : ''}
                  </p>
                </div>
              ),
            },
            { key: 'items', header: 'Products', align: 'right', hideOnMobile: true, cell: (r) => <span className="tabular">{r.item_count}</span> },
            side === 'buyer'
              ? { key: 'quotes', header: 'Quotes', align: 'right', cell: (r: Rfq) => <span className="tabular">{r.quotation_count ?? 0}</span> }
              : {
                  key: 'mine',
                  header: 'Your quote',
                  cell: (r: Rfq) => (r.my_quotation ? <Badge tone={QUOTE_TONE[r.my_quotation.status]}>{r.my_quotation.status}</Badge> : <span className="text-xs text-ink-subtle">Not sent</span>),
                },
            { key: 'expires', header: 'Closes', hideOnMobile: true, cell: (r) => <span className="text-sm">{formatDate(r.expires_at)}</span> },
            { key: 'status', header: 'Status', cell: (r) => <Badge tone={RFQ_TONE[r.status]}>{r.status_label}</Badge> },
          ]}
        />
        {data && <Pagination page={page} count={data.count} pageSize={20} hasNext={Boolean(data.next)} onPageChange={setPage} />}
      </Card>
    </>
  );
}

export const RfqListPage = () => <RfqList side="buyer" />;
export const QuoteRequestsPage = () => <RfqList side="seller" />;

interface Line {
  master_product_id: number;
  name: string;
  quantity: string;
  target_price: string;
}

export function NewRfqPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [validDays, setValidDays] = useState('7');
  const [lines, setLines] = useState<Line[]>([]);
  const [suppliers, setSuppliers] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: directory } = useListSupplierDirectoryQuery({});
  const [create, state] = useCreateRfqMutation();

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!title.trim()) e.title = 'Give the request a title, e.g. "Diwali stock".';
    if (!lines.length) e.items = 'Add at least one product.';
    if (lines.some((l) => !(Number(l.quantity) >= 1))) e.items = 'Enter how many units you need of each product.';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      const rfq = await create({
        title: title.trim(), note, needed_by: neededBy || undefined, valid_days: Number(validDays) || 7, supplier_ids: suppliers.length ? suppliers : undefined,
        items: lines.map((l) => ({ master_product_id: l.master_product_id, quantity: Number(l.quantity), target_price: l.target_price || undefined })),
      }).unwrap();
      toast.success('Request sent', `${rfq.suppliers?.length ?? 0} supplier${rfq.suppliers?.length === 1 ? '' : 's'} can now quote.`);
      navigate(`/wholesale/rfq/${rfq.id}`);
    } catch (err) {
      if (isApiError(err) && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error('Could not send the request', err);
    }
  };

  return (
    <>
      <PageHeader title="Ask suppliers for a price" description="Suppliers who sell these products are asked to quote. Nothing is ordered until you accept a quote and pay." backTo="/wholesale/rfq" />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <Field label="Title" required error={errors.title}>
              <Input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Details for the suppliers" hint="Delivery timing, packing, brands you accept…">
              <Textarea rows={2} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Needed by">
                <Input type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
              </Field>
              <Field label="Suppliers can quote for">
                <Select value={validDays} onChange={(e) => setValidDays(e.target.value)}>
                  {[2, 3, 7, 14, 30].map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Products" description="Quantities are in single units (pieces, packets) so suppliers with different pack sizes can quote." />
            <div className="space-y-3 p-4 pt-0">
              {lines.map((l, i) => (
                <div key={l.master_product_id} className="flex flex-col gap-2 rounded-md border border-line p-3 sm:flex-row sm:items-end">
                  <p className="flex-1 text-sm font-medium">{l.name}</p>
                  <Field label="Units needed" className="sm:w-32">
                    <Input inputMode="numeric" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value.replace(/\D/g, '') } : x)))} />
                  </Field>
                  <Field label="Target price / unit" className="sm:w-36">
                    <Input inputMode="decimal" value={l.target_price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, target_price: e.target.value.replace(/[^\d.]/g, '') } : x)))} />
                  </Field>
                  <Button variant="ghost" aria-label={`Remove ${l.name}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              ))}
              {lines.length < 50 && (
                <ProductPicker
                  onPick={(id, name) => {
                    if (!lines.some((l) => l.master_product_id === id)) setLines([...lines, { master_product_id: id, name, quantity: '', target_price: '' }]);
                  }}
                />
              )}
              {errors.items && (
                <p className="text-sm text-red-600" role="alert">
                  {errors.items}
                </p>
              )}
            </div>
          </Card>
        </div>
        <Card className="h-fit space-y-3 p-4">
          <p className="text-sm font-medium">Who to ask</p>
          <p className="text-xs text-ink-subtle">Leave all unticked to ask every supplier that sells these products (up to 10).</p>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {(directory ?? []).map((s) => (
              <li key={s.id}>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={suppliers.includes(s.id)}
                    disabled={!suppliers.includes(s.id) && suppliers.length >= 10}
                    onChange={(e) => setSuppliers(e.target.checked ? [...suppliers, s.id] : suppliers.filter((x) => x !== s.id))}
                  />
                  {s.name}
                </label>
              </li>
            ))}
          </ul>
          {errors.suppliers && <p className="text-sm text-red-600">{errors.suppliers}</p>}
          <Button className="w-full" leftIcon={<Send className="h-4 w-4" />} loading={state.isLoading} onClick={() => void submit()}>
            Send request
          </Button>
        </Card>
      </div>
    </>
  );
}

function QuotationCard({ rfq, q, onAccept, accepting }: { rfq: RfqDetail; q: Quotation; onAccept?: () => void; accepting?: boolean }) {
  const v = q.versions[0];
  if (!v) return null;
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {q.seller.name} <Badge tone={QUOTE_TONE[q.status]}>{q.status_label}</Badge>
            {q.versions.length > 1 && <span className="text-xs font-normal text-ink-subtle">revised {q.versions.length - 1}×</span>}
          </span>
        }
        description={`${DELIVERY_LABELS[v.delivery_method]} · dispatch in ${v.dispatch_days} day${v.dispatch_days === 1 ? '' : 's'} · valid until ${formatDate(v.valid_until)}`}
        actions={
          onAccept && q.status === 'submitted' && rfq.status === 'open' ? (
            <Button size="sm" loading={accepting} onClick={onAccept}>
              Accept and pay {formatCurrency(v.total)}
            </Button>
          ) : undefined
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Quote from {q.seller.name}</caption>
          <thead className="text-left text-xs text-ink-subtle">
            <tr>
              <th className="px-4 py-1 font-medium">Product</th>
              <th className="px-4 py-1 text-right font-medium">Quantity</th>
              <th className="px-4 py-1 text-right font-medium">Price</th>
              <th className="px-4 py-1 text-right font-medium">Per unit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {v.lines.map((l) => (
              <tr key={l.request_item}>
                <td className="px-4 py-2">{l.name}</td>
                <td className="px-4 py-2 text-right tabular">
                  {units(l.quantity, l.unit_label)} <span className="block text-xs text-ink-subtle">{formatNumber(l.retail_units)} units</span>
                </td>
                <td className="px-4 py-2 text-right tabular">{formatCurrency(l.unit_price)}</td>
                <td className="px-4 py-2 text-right font-medium tabular">{formatCurrency(l.retail_unit_cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-line p-4 text-sm">
        <span className="text-ink-muted">{v.note}</span>
        <span className="tabular">
          {formatCurrency(v.subtotal)} + GST {formatCurrency(v.tax_amount)} + delivery {formatCurrency(v.delivery_charge)} = <span className="font-semibold">{formatCurrency(v.total)}</span>
        </span>
      </div>
      {rfq.items.some((it) => !v.lines.some((l) => l.request_item === it.id)) && <p className="px-4 pb-3 text-xs text-amber-700 dark:text-amber-400">Does not quote every product you asked for.</p>}
    </Card>
  );
}

export function RfqDetailPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const id = Number(useParams().id);
  const { data: rfq, isLoading, error, refetch } = useGetRfqQuery(id);
  const [cancel, cancelState] = useCancelRfqMutation();
  const [accept, acceptState] = useAcceptQuotationMutation();
  const [verify] = useVerifyCheckoutMutation();
  const pay = usePayCheckout();
  const [key, resetKey] = useIdempotencyKey();
  const [accepting, setAccepting] = useState<number | null>(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !rfq) return <Skeleton className="h-96 w-full" />;

  const doAccept = async (q: Quotation) => {
    setAccepting(q.id);
    try {
      const checkout = await accept({ rfqId: rfq.id, quotationId: q.id, key }).unwrap();
      resetKey();
      const order = checkout.orders[0];
      try {
        const proof = await pay(checkout, `Quote ${rfq.number}`);
        await verify({ id: checkout.id, ...proof }).unwrap();
        toast.success('Quote accepted and paid', `${q.seller.name} has your purchase order.`);
      } catch (err) {
        if (err instanceof Error && err.message === 'cancelled') toast.info('Payment not finished', 'Pay from the purchase order before it expires.');
        else toast.error('Payment did not go through', err);
      }
      if (order) navigate(`/wholesale/purchases/${order.id}`);
    } catch (err) {
      const msg = isApiError(err) ? Object.values(err.fieldErrors).join(' ') : '';
      if (msg) toast.warning('Could not accept this quote', msg);
      else toast.error('Could not accept this quote', err);
    } finally {
      setAccepting(null);
    }
  };

  const live = rfq.quotations.filter((q) => q.status !== 'withdrawn');
  return (
    <>
      <PageHeader
        backTo="/wholesale/rfq"
        title={
          <span className="flex flex-wrap items-center gap-2">
            {rfq.title} <Badge tone={RFQ_TONE[rfq.status]}>{rfq.status_label}</Badge>
          </span>
        }
        description={`${rfq.number} · closes ${formatDate(rfq.expires_at)}${rfq.needed_by ? ` · needed by ${formatDate(rfq.needed_by)}` : ''}`}
        actions={
          rfq.status === 'open' ? (
            <Button
              variant="outline"
              loading={cancelState.isLoading}
              onClick={async () => {
                try {
                  await cancel(rfq.id).unwrap();
                  toast.info('Request cancelled');
                } catch (err) {
                  toast.error('Could not cancel', err);
                }
              }}
            >
              Cancel request
            </Button>
          ) : undefined
        }
      />
      <div className="space-y-4">
        <Card>
          <CardHeader title="What you asked for" description={rfq.suppliers?.length ? `Asked: ${rfq.suppliers.map((s) => s.name).join(', ')}` : undefined} />
          <ul className="divide-y divide-line text-sm">
            {rfq.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-2 px-4 py-2">
                <span>{i.name}</span>
                <span className="tabular text-ink-muted">
                  {formatNumber(i.quantity)} units{i.target_price ? ` · target ${formatCurrency(i.target_price)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        {live.length === 0 ? (
          <Card>
            <EmptyState icon={<FileQuestion className="h-5 w-5" />} title="No quotes yet" description="We let you know as soon as a supplier quotes." />
          </Card>
        ) : (
          [...live]
            .sort((a, b) => Number(a.versions[0]?.total ?? 0) - Number(b.versions[0]?.total ?? 0))
            .map((q) => <QuotationCard key={q.id} rfq={rfq} q={q} accepting={accepting === q.id && acceptState.isLoading} onAccept={() => void doAccept(q)} />)
        )}
      </div>
    </>
  );
}

interface QuoteLine {
  request_item: number;
  offer: string;
  quantity: string;
  unit_price: string;
}

export function QuoteRequestDetailPage() {
  const toast = useToast();
  const id = Number(useParams().id);
  const { data: rfq, isLoading, error, refetch } = useGetQuoteRequestQuery(id);
  const [send, sendState] = useSendQuotationMutation();
  const [withdraw, withdrawState] = useWithdrawQuotationMutation();
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [form, setForm] = useState({ delivery_method: 'seller' as DeliveryMethod, delivery_charge: '0', dispatch_days: '1', valid_until: '', note: '' });
  const [formError, setFormError] = useState('');
  const mine = rfq?.quotations[0];

  useEffect(() => {
    if (!rfq) return;
    const latest = mine?.versions[0];
    setLines(
      rfq.items.map((it) => {
        const prev = latest?.lines.find((l) => l.request_item === it.id);
        const offer = rfq.my_offers?.find((o) => o.master_product_id === it.master_product_id);
        return {
          request_item: it.id,
          offer: String(prev?.offer ?? offer?.id ?? ''),
          quantity: String(prev?.quantity ?? (offer ? Math.ceil(it.quantity / offer.units_per_pack) : '')),
          unit_price: prev?.unit_price ?? offer?.price ?? '',
        };
      }),
    );
    if (latest) setForm({ delivery_method: latest.delivery_method, delivery_charge: latest.delivery_charge, dispatch_days: String(latest.dispatch_days), valid_until: latest.valid_until ?? '', note: latest.note });
  }, [rfq, mine]);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !rfq) return <Skeleton className="h-96 w-full" />;
  const canQuote = rfq.status === 'open' && mine?.status !== 'accepted';

  const submit = async () => {
    const chosen = lines.filter((l) => l.offer && Number(l.quantity) >= 1 && Number(l.unit_price) > 0);
    if (!chosen.length) return setFormError('Quote at least one product: choose your offer, the packs and your price.');
    setFormError('');
    try {
      await send({
        id: rfq.id,
        lines: chosen.map((l) => ({ request_item: l.request_item, offer: Number(l.offer), quantity: Number(l.quantity), unit_price: l.unit_price })),
        delivery_method: form.delivery_method, delivery_charge: form.delivery_charge || '0', dispatch_days: Number(form.dispatch_days) || 1, valid_until: form.valid_until, note: form.note,
      }).unwrap();
      toast.success(mine ? 'Quote revised' : 'Quote sent', 'The buyer is told right away.');
    } catch (err) {
      const msg = isApiError(err) ? Object.values(err.fieldErrors).join(' ') : '';
      if (msg) setFormError(msg);
      else toast.error('Could not send the quote', err);
    }
  };

  return (
    <>
      <PageHeader
        backTo="/wholesale/quotations"
        title={
          <span className="flex flex-wrap items-center gap-2">
            {rfq.title} <Badge tone={RFQ_TONE[rfq.status]}>{rfq.status_label}</Badge>
          </span>
        }
        description={`${rfq.number} from ${rfq.buyer.name} · closes ${formatDate(rfq.expires_at)}${rfq.needed_by ? ` · needed by ${formatDate(rfq.needed_by)}` : ''}`}
        actions={
          mine?.status === 'submitted' ? (
            <Button
              variant="outline"
              loading={withdrawState.isLoading}
              onClick={async () => {
                try {
                  await withdraw(rfq.id).unwrap();
                  toast.info('Quote withdrawn');
                } catch (err) {
                  toast.error('Could not withdraw', err);
                }
              }}
            >
              Withdraw quote
            </Button>
          ) : undefined
        }
      />
      {rfq.note && <p className="mb-4 rounded-md bg-surface-muted p-3 text-sm">{rfq.note}</p>}
      {mine && <div className="mb-4"><QuotationCard rfq={rfq} q={mine} /></div>}
      {canQuote ? (
        <Card>
          <CardHeader title={mine ? 'Revise your quote' : 'Your quote'} description="Prices are per pack before GST. The buyer sees GST and the cost per unit worked out by TheNearByShop." />
          <div className="space-y-3 p-4 pt-0">
            {rfq.items.map((it, i) => {
              const offers = (rfq.my_offers ?? []).filter((o) => o.master_product_id === it.master_product_id);
              const line = lines[i];
              if (!line) return null;
              const set = (patch: Partial<QuoteLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
              const offer = offers.find((o) => String(o.id) === line.offer);
              return (
                <fieldset key={it.id} className="rounded-md border border-line p-3">
                  <legend className="px-1 text-sm font-medium">
                    {it.name} · {formatNumber(it.quantity)} units wanted{it.target_price ? ` at ${formatCurrency(it.target_price)}` : ''}
                  </legend>
                  {offers.length === 0 ? (
                    <p className="text-sm text-ink-subtle">
                      You have no active wholesale offer for this product. <Link className="text-brand-700 hover:underline" to="/wholesale/offers">Add one</Link> to quote it.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Field label="Offer">
                        <Select value={line.offer} onChange={(e) => set({ offer: e.target.value })}>
                          <option value="">Don't quote</option>
                          {offers.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.unit_label} of {o.units_per_pack} ({formatCurrency(o.price)})
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Packs" hint={offer ? `${formatNumber((Number(line.quantity) || 0) * offer.units_per_pack)} units` : undefined}>
                        <Input inputMode="numeric" value={line.quantity} disabled={!line.offer} onChange={(e) => set({ quantity: e.target.value.replace(/\D/g, '') })} />
                      </Field>
                      <Field label="Price per pack">
                        <Input inputMode="decimal" value={line.unit_price} disabled={!line.offer} onChange={(e) => set({ unit_price: e.target.value.replace(/[^\d.]/g, '') })} />
                      </Field>
                    </div>
                  )}
                </fieldset>
              );
            })}
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Delivery">
                <Select value={form.delivery_method} onChange={(e) => setForm({ ...form, delivery_method: e.target.value as DeliveryMethod })}>
                  {(Object.keys(DELIVERY_LABELS) as DeliveryMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {DELIVERY_LABELS[m]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Delivery charge">
                <Input inputMode="decimal" value={form.delivery_charge} onChange={(e) => setForm({ ...form, delivery_charge: e.target.value.replace(/[^\d.]/g, '') })} />
              </Field>
              <Field label="Dispatch in (days)">
                <Input inputMode="numeric" value={form.dispatch_days} onChange={(e) => setForm({ ...form, dispatch_days: e.target.value.replace(/\D/g, '') })} />
              </Field>
              <Field label="Valid until">
                <Input type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} />
              </Field>
            </div>
            <Field label="Note for the buyer">
              <Textarea rows={2} value={form.note} maxLength={1000} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
            {formError && (
              <p className="text-sm text-red-600" role="alert">
                {formError}
              </p>
            )}
            <Button leftIcon={<Send className="h-4 w-4" />} loading={sendState.isLoading} onClick={() => void submit()}>
              {mine ? 'Send revised quote' : 'Send quote'}
            </Button>
          </div>
        </Card>
      ) : (
        !mine && <p className="text-sm text-ink-muted">This request is closed.</p>
      )}
    </>
  );
}
