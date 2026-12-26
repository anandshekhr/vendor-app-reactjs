import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Plus, ShoppingCart, Star, Trash2, Users, Warehouse as WarehouseIcon } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Dialog, Field, Input, Select, Skeleton, Switch, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatCard } from '@/components/layout/StatCard';
import { DataTable } from '@/components/tables/DataTable';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import { useListWholesaleOffersQuery } from './api';
import { packLabel, units } from './offers';
import { downloadFile } from './common';
import {
  reportCsvPath,
  useAddToCartMutation,
  useDecideBuyerMutation,
  useDeletePriceMutation,
  useDeleteWarehouseMutation,
  useGetReplenishmentQuery,
  useGetTradeReportQuery,
  useListBuyersQuery,
  useListPricesQuery,
  useListSupplierDirectoryQuery,
  useListWarehousesQuery,
  useSavePriceMutation,
  useSaveWarehouseMutation,
  useUpdateSupplierMutation,
  type BuyerRow,
  type NegotiatedPrice,
  type Warehouse,
} from './tradeApi';

const APPROVAL_TONE = { none: 'neutral', requested: 'warning', approved: 'success', rejected: 'danger' } as const;

export function SuppliersPage() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const { data, isLoading, isFetching, error, refetch } = useListSupplierDirectoryQuery({ q });
  const [update] = useUpdateSupplierMutation();
  const act = async (sellerId: number, body: { saved?: boolean; request_approval?: boolean }, done: string) => {
    try {
      await update({ sellerId, ...body }).unwrap();
      toast.success(done);
    } catch (err) {
      toast.error('Could not update', err);
    }
  };
  return (
    <>
      <PageHeader title="Suppliers" description="Save the suppliers you buy from, and ask for approval where a supplier sells only to approved shops." />
      <Card>
        <div className="p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Supplier name" label="Search suppliers" />
        </div>
        <DataTable
          rows={data}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          rowKey={(s) => s.id}
          caption="Suppliers"
          empty={<EmptyState icon={<Users className="h-5 w-5" />} title="No suppliers found" />}
          columns={[
            {
              key: 'name',
              header: 'Supplier',
              cell: (s) => (
                <div>
                  <Link to={`/wholesale/market?seller=${s.id}`} className="font-medium hover:underline">
                    {s.name}
                  </Link>
                  <p className="text-xs text-ink-subtle">
                    {[s.kinds.join(', '), s.city, `dispatch ${s.dispatch_days}d`, Number(s.min_order_value) ? `min ${formatCurrency(s.min_order_value)}` : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
              ),
            },
            {
              key: 'delivery',
              header: 'Delivery',
              hideOnMobile: true,
              cell: (s) => <span className="text-sm">{s.serves_you ? 'Delivers to you' : s.platform_delivery ? 'TheNearByShop delivery' : s.allows_pickup ? 'Pickup' : 'Not to your area'}</span>,
            },
            { key: 'approval', header: 'Approval', cell: (s) => (s.approval === 'none' ? <span className="text-xs text-ink-subtle">—</span> : <Badge tone={APPROVAL_TONE[s.approval]}>{s.approval}</Badge>) },
            {
              key: 'actions',
              header: <span className="sr-only">Actions</span>,
              align: 'right',
              cell: (s) => (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" aria-label={s.saved ? `Remove ${s.name} from my suppliers` : `Save ${s.name}`} aria-pressed={s.saved} onClick={() => void act(s.id, { saved: !s.saved }, s.saved ? 'Removed from your suppliers' : 'Saved to your suppliers')}>
                    <Star className={`h-4 w-4 ${s.saved ? 'fill-amber-400 text-amber-500' : ''}`} />
                  </Button>
                  {(s.approval === 'none' || s.approval === 'rejected') && (
                    <Button size="sm" variant="outline" onClick={() => void act(s.id, { request_approval: true }, 'Approval requested')}>
                      Ask for approval
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}

function PriceDialog({ open, price, buyers, onClose }: { open: boolean; price: NegotiatedPrice | null; buyers: BuyerRow[]; onClose: () => void }) {
  const toast = useToast();
  const { data: offers } = useListWholesaleOffersQuery({ page: 1, active: 'true' }, { skip: !open });
  const [form, setForm] = useState({ offer_id: '', buyer_shop_id: '', price: '', valid_until: '', note: '', is_active: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [save, state] = useSavePriceMutation();
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(price ? { offer_id: String(price.offer_id), buyer_shop_id: String(price.buyer_shop_id), price: price.price, valid_until: price.valid_until ?? '', note: price.note, is_active: price.is_active } : { offer_id: '', buyer_shop_id: '', price: '', valid_until: '', note: '', is_active: true });
  }, [open, price]);
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!form.offer_id) e.offer_id = 'Choose an offer.';
    if (!form.buyer_shop_id) e.buyer_shop_id = 'Choose a buyer.';
    if (!(Number(form.price) > 0)) e.price = 'Enter a price above zero.';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      await save({ id: price?.id, offer_id: Number(form.offer_id), buyer_shop_id: Number(form.buyer_shop_id), price: form.price, valid_until: form.valid_until || null, note: form.note, is_active: form.is_active }).unwrap();
      toast.success('Price saved', 'The buyer sees it the next time they look at this offer.');
      onClose();
    } catch (err) {
      if (isApiError(err) && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error('Could not save the price', err);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={price ? 'Change negotiated price' : 'Give a buyer their own price'}
      description="Used only while it is lower than your bulk price for the quantity they order."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={state.isLoading} onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Offer" required error={errors.offer_id}>
          <Select value={form.offer_id} disabled={Boolean(price)} onChange={(e) => setForm({ ...form, offer_id: e.target.value })}>
            <option value="">Choose…</option>
            {(offers?.results ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({packLabel(o)}, {formatCurrency(o.price)})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Buyer" required error={errors.buyer_shop_id}>
          <Select value={form.buyer_shop_id} disabled={Boolean(price)} onChange={(e) => setForm({ ...form, buyer_shop_id: e.target.value })}>
            <option value="">Choose…</option>
            {buyers.map((b) => (
              <option key={b.buyer.shop_id} value={b.buyer.shop_id}>
                {b.buyer.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Price per pack (before GST)" required error={errors.price}>
            <Input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
          <Field label="Valid until" error={errors.valid_until}>
            <Input type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} />
          </Field>
        </div>
        <Field label="Note (only you see it)">
          <Input value={form.note} maxLength={255} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <Switch checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Price in use" />
      </div>
    </Dialog>
  );
}

export function BuyersPage() {
  const toast = useToast();
  const [approval, setApproval] = useState<'' | 'requested' | 'approved' | 'rejected'>('');
  const { data: buyers, isLoading, isFetching, error, refetch } = useListBuyersQuery({ approval });
  const { data: allBuyers } = useListBuyersQuery({ approval: '' });
  const { data: prices, isLoading: pricesLoading } = useListPricesQuery({ page: 1 });
  const [decide] = useDecideBuyerMutation();
  const [remove] = useDeletePriceMutation();
  const [editing, setEditing] = useState<NegotiatedPrice | null>(null);
  const [priceOpen, setPriceOpen] = useState(false);
  return (
    <>
      <PageHeader title="Buyers and prices" description="Shops that buy from you or asked for approval. Approved buyers see offers you keep for approved shops." />
      <Card className="mb-4">
        <div className="p-4">
          <Tabs
            label="Approval"
            value={approval}
            onChange={(v) => setApproval(v as typeof approval)}
            items={[
              { value: '', label: 'All' },
              { value: 'requested', label: 'Waiting' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Declined' },
            ]}
            className="border-b-0"
          />
        </div>
        <DataTable
          rows={buyers}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          rowKey={(b) => b.buyer.shop_id}
          caption="Buyers"
          empty={<EmptyState icon={<Users className="h-5 w-5" />} title="No buyers yet" description="Shops that order from you or ask for approval show here." />}
          columns={[
            {
              key: 'name',
              header: 'Buyer',
              cell: (b) => (
                <div>
                  <p className="font-medium">
                    {b.buyer.name} {b.buyer.verified && <Badge tone="success">GST verified</Badge>}
                  </p>
                  <p className="text-xs text-ink-subtle">{[b.buyer.legal_name, b.buyer.city].filter(Boolean).join(' · ')}</p>
                </div>
              ),
            },
            { key: 'since', header: 'Asked', hideOnMobile: true, cell: (b) => <span className="text-sm">{b.requested_at ? formatDate(b.requested_at) : '—'}</span> },
            { key: 'approval', header: 'Approval', cell: (b) => (b.approval === 'none' ? <span className="text-xs text-ink-subtle">Not asked</span> : <Badge tone={APPROVAL_TONE[b.approval]}>{b.approval_label}</Badge>) },
            {
              key: 'actions',
              header: <span className="sr-only">Actions</span>,
              align: 'right',
              cell: (b) => (
                <div className="flex justify-end gap-2">
                  {b.approval !== 'approved' && (
                    <Button
                      size="sm"
                      onClick={async () => {
                        try {
                          await decide({ shopId: b.buyer.shop_id, decision: 'approve' }).unwrap();
                          toast.success('Buyer approved');
                        } catch (err) {
                          toast.error('Could not approve', err);
                        }
                      }}
                    >
                      Approve
                    </Button>
                  )}
                  {b.approval === 'requested' || b.approval === 'approved' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await decide({ shopId: b.buyer.shop_id, decision: 'reject' }).unwrap();
                          toast.info(b.approval === 'approved' ? 'Approval removed' : 'Request declined');
                        } catch (err) {
                          toast.error('Could not update', err);
                        }
                      }}
                    >
                      {b.approval === 'approved' ? 'Remove approval' : 'Decline'}
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Card>
        <CardHeader
          title="Negotiated prices"
          description="A buyer's own price for one of your offers."
          actions={
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} disabled={!allBuyers?.length} onClick={() => { setEditing(null); setPriceOpen(true); }}>
              Add price
            </Button>
          }
        />
        <DataTable
          rows={prices?.results}
          loading={pricesLoading}
          rowKey={(p) => p.id}
          caption="Negotiated prices"
          empty={<EmptyState title="No negotiated prices" description="Everyone pays your list and bulk prices." />}
          onRowClick={(p) => { setEditing(p); setPriceOpen(true); }}
          columns={[
            { key: 'offer', header: 'Offer', cell: (p) => <span className="font-medium">{p.offer_name}</span> },
            { key: 'buyer', header: 'Buyer', cell: (p) => p.buyer_name },
            {
              key: 'price',
              header: 'Price',
              align: 'right',
              cell: (p) => (
                <span className="tabular">
                  {formatCurrency(p.price)} <span className="block text-xs text-ink-subtle line-through">{formatCurrency(p.list_price)}</span>
                </span>
              ),
            },
            { key: 'valid', header: 'Until', hideOnMobile: true, cell: (p) => (p.valid_until ? formatDate(p.valid_until) : 'No end') },
            { key: 'active', header: 'In use', hideOnMobile: true, cell: (p) => (p.is_active ? <Badge tone="success">Yes</Badge> : <Badge>No</Badge>) },
            {
              key: 'remove',
              header: <span className="sr-only">Remove</span>,
              align: 'right',
              cell: (p) => (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${p.buyer_name}'s price for ${p.offer_name}`}
                  onClick={async (e) => {
                    e.stopPropagation();
                    try {
                      await remove(p.id).unwrap();
                      toast.info('Price removed');
                    } catch (err) {
                      toast.error('Could not remove', err);
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <PriceDialog open={priceOpen} price={editing} buyers={allBuyers ?? []} onClose={() => setPriceOpen(false)} />
    </>
  );
}

const EMPTY_WAREHOUSE = { name: '', address: '', pincode: '', contact_phone: '', is_active: true };

export function WarehousesPage() {
  const toast = useToast();
  const { data, isLoading, error, refetch } = useListWarehousesQuery();
  const [save, saveState] = useSaveWarehouseMutation();
  const [remove] = useDeleteWarehouseMutation();
  const [editing, setEditing] = useState<Warehouse | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_WAREHOUSE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (open) {
      setErrors({});
      setForm(editing ? { name: editing.name, address: editing.address, pincode: editing.pincode, contact_phone: editing.contact_phone, is_active: editing.is_active } : EMPTY_WAREHOUSE);
    }
  }, [open, editing]);
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Name the warehouse.';
    if (!form.address.trim()) e.address = 'Enter the address.';
    if (form.pincode && !/^[1-9]\d{5}$/.test(form.pincode)) e.pincode = 'Enter a 6-digit PIN code.';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      await save({ id: editing?.id, ...form }).unwrap();
      toast.success('Warehouse saved');
      setOpen(false);
    } catch (err) {
      if (isApiError(err) && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error('Could not save', err);
    }
  };
  return (
    <>
      <PageHeader
        title="Warehouses"
        description="Places you dispatch wholesale orders from. Link offers to a warehouse so TheNearByShop delivery picks up from the right place."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => { setEditing(null); setOpen(true); }}>
            Add warehouse
          </Button>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !data?.length ? (
        <Card>
          <EmptyState icon={<WarehouseIcon className="h-5 w-5" />} title="No warehouses" description="Orders are dispatched from your shop's address until you add one." />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((w) => (
            <Card key={w.id} className="p-4">
              <p className="font-medium">
                {w.name} {!w.is_active && <Badge>Not in use</Badge>}
              </p>
              <p className="text-sm text-ink-muted">
                {w.address}
                {w.pincode ? ` · ${w.pincode}` : ''}
              </p>
              {w.contact_phone && <p className="text-xs text-ink-subtle">{w.contact_phone}</p>}
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { setEditing(w); setOpen(true); }}>
                  Edit
                </Button>
                {w.is_active && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await remove(w.id).unwrap();
                        toast.info('Warehouse switched off', 'Offers linked to it ship from your shop address.');
                      } catch (err) {
                        toast.error('Could not switch it off', err);
                      }
                    }}
                  >
                    Switch off
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit warehouse' : 'Add warehouse'}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button loading={saveState.isLoading} onClick={() => void submit()}>
              Save
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Name" required error={errors.name}>
            <Input value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Address" required error={errors.address}>
            <Input value={form.address} maxLength={500} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="PIN code" error={errors.pincode} hint="Used to find the pickup point.">
              <Input inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} />
            </Field>
            <Field label="Contact phone" error={errors.contact_phone}>
              <Input inputMode="tel" maxLength={20} value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} />
            </Field>
          </div>
          <Switch checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="In use" />
        </div>
      </Dialog>
    </>
  );
}

export function RestockPage() {
  const toast = useToast();
  const [cover, setCover] = useState('14');
  const { data, isLoading, isFetching, error, refetch } = useGetReplenishmentQuery({ cover_days: Number(cover) });
  const [add] = useAddToCartMutation();
  return (
    <>
      <PageHeader
        title="Restock"
        description="Products running low, with the best wholesale offers to restock them. Nothing is ordered until you add it to the cart and pay."
        actions={
          <Select aria-label="Stock to cover" value={cover} onChange={(e) => setCover(e.target.value)} className="w-44">
            {[7, 14, 30].map((d) => (
              <option key={d} value={d}>
                Cover {d} days
              </option>
            ))}
          </Select>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState icon={<ShoppingCart className="h-5 w-5" />} title="Nothing is running low" description="Products at or below their low-stock level show here." />
        </Card>
      ) : (
        <div className="space-y-4" aria-busy={isFetching}>
          {data.items.map((it) => (
            <Card key={it.product_id}>
              <CardHeader
                title={it.name}
                description={`${formatNumber(it.stock)} in stock (alert at ${it.low_stock_threshold})${it.daily_sales ? ` · sells ${it.daily_sales}/day` : ''}${it.days_left != null ? ` · ~${it.days_left} days left` : ''} · suggest ${formatNumber(it.suggested_units)} units`}
              />
              {it.options.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-ink-subtle">
                  No wholesale offer for this product yet. <Link to="/wholesale/rfq/new" className="text-brand-700 hover:underline">Ask suppliers for a price</Link>.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {it.options.map((o, i) => (
                    <li key={o.offer_id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                      <div className="flex-1 text-sm">
                        <p className="font-medium">
                          {o.seller_name} {i === 0 && <Badge tone="success">Cheapest</Badge>} {o.negotiated && <Badge tone="success">Your price</Badge>}
                        </p>
                        <p className="text-xs text-ink-subtle tabular">
                          {units(o.packs, o.unit_label)} of {o.units_per_pack} = {formatNumber(o.retail_units)} units · {formatCurrency(o.total)} · {formatCurrency(o.retail_unit_cost)}/unit
                          {o.margin != null && ` · margin ${formatCurrency(o.margin)}${o.margin_percent != null ? ` (${o.margin_percent}%)` : ''} at ${formatCurrency(it.selling_price)}`}
                        </p>
                        {Object.keys(o.problems).length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{Object.values(o.problems).join(' ')}</p>}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<ShoppingCart className="h-4 w-4" />}
                        onClick={async () => {
                          try {
                            await add({ offer_id: o.offer_id, quantity: o.packs }).unwrap();
                            toast.success('Added to the wholesale cart', `${units(o.packs, o.unit_label)} from ${o.seller_name}`);
                          } catch (err) {
                            toast.error('Could not add it', err);
                          }
                        }}
                      >
                        Add to cart
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

export function TradeReportsPage({ canSell, canBuy }: { canSell: boolean; canBuy: boolean }) {
  const toast = useToast();
  const [side, setSide] = useState<'purchases' | 'sales'>(canBuy ? 'purchases' : 'sales');
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10));
  const [end, setEnd] = useState(today);
  const { data, isLoading, isFetching, error, refetch } = useGetTradeReportQuery({ side, start, end });
  const [downloading, setDownloading] = useState(false);
  return (
    <>
      <PageHeader
        title="Wholesale reports"
        description="What you bought and sold wholesale, with GST and refunds."
        actions={
          <Button
            variant="outline"
            leftIcon={<Download className="h-4 w-4" />}
            loading={downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                await downloadFile(reportCsvPath(side, start, end), `wholesale-${side}-${start}-to-${end}.csv`);
              } catch (err) {
                toast.error('Could not download', err);
              } finally {
                setDownloading(false);
              }
            }}
          >
            Download CSV
          </Button>
        }
      />
      <Card className="mb-4 flex flex-col gap-3 p-4 md:flex-row md:items-end">
        {canBuy && canSell && (
          <Tabs
            label="Report"
            value={side}
            onChange={(v) => setSide(v as typeof side)}
            items={[
              { value: 'purchases', label: 'Purchases' },
              { value: 'sales', label: 'Sales' },
            ]}
            className="border-b-0"
          />
        )}
        <Field label="From">
          <Input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" value={end} min={start} max={today} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </Card>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy={isFetching}>
            <StatCard loading={isLoading} label="Orders" value={formatNumber(data?.orders ?? 0)} hint={data ? `${data.cancelled} cancelled · ${data.disputed} disputed` : undefined} />
            <StatCard loading={isLoading} label={side === 'sales' ? 'Sold' : 'Bought'} value={formatCurrency(data?.value ?? 0)} hint={data ? `GST ${formatCurrency(data.tax)}` : undefined} />
            <StatCard loading={isLoading} label="Refunds" value={formatCurrency(data?.refunds ?? 0)} />
            <StatCard loading={isLoading} label={side === 'sales' ? 'Paid to your wallet' : 'Net spend'} value={formatCurrency(side === 'sales' ? (data?.settled ?? 0) : (data?.net ?? 0))} tone="success" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title={side === 'sales' ? 'Top buyers' : 'Top suppliers'} />
              <ul className="divide-y divide-line text-sm">
                {(data?.top_parties ?? []).map((p) => (
                  <li key={p.name} className="flex justify-between px-4 py-2">
                    <span>{p.name}</span>
                    <span className="tabular text-ink-muted">
                      {p.orders} · {formatCurrency(p.value)}
                    </span>
                  </li>
                ))}
                {data && !data.top_parties.length && <li className="px-4 py-3 text-ink-subtle">No orders in these dates.</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Top products" />
              <ul className="divide-y divide-line text-sm">
                {(data?.top_products ?? []).map((p) => (
                  <li key={p.name} className="flex justify-between px-4 py-2">
                    <span>{p.name}</span>
                    <span className="tabular text-ink-muted">
                      {formatNumber(p.packs)} packs · {formatCurrency(p.value)}
                    </span>
                  </li>
                ))}
                {data && !data.top_products.length && <li className="px-4 py-3 text-ink-subtle">No orders in these dates.</li>}
              </ul>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
