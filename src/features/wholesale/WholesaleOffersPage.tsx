import { useEffect, useState } from 'react';
import { Calculator, Container, Package, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, Checkbox, ConfirmDialog, Dialog, Field, Input, Select, Switch, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatNumber } from '@/utils/format';
import { useListMasterCatalogQuery } from '@/features/products/api';
import {
  UNIT_LABELS,
  VISIBILITY_LABELS,
  useCreateWholesaleOfferMutation,
  useDeleteWholesaleOfferMutation,
  useGetOfferQuoteQuery,
  useListWholesaleOffersQuery,
  useUpdateWholesaleOfferMutation,
  type OfferVisibility,
  type SellingUnit,
  type WholesaleOffer,
} from './api';
import { formErrors, formFrom, inputFrom, packLabel, units, type OfferForm } from './offers';

type Filter = '' | 'true' | 'false';
const FILTERS: { value: Filter; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'true', label: 'On sale' },
  { value: 'false', label: 'Switched off' },
];

export function ProductPicker({ onPick }: { onPick: (id: number, name: string) => void }) {
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const { data, isFetching } = useListMasterCatalogQuery({ search: q, page: 1 }, { skip: q.length < 2 });
  return (
    <div className="space-y-2">
      <SearchInput value={search} onChange={setSearch} placeholder="Search the catalogue by name, brand or barcode" label="Search the catalogue" />
      {q.length >= 2 && (
        <ul className="max-h-56 divide-y divide-line overflow-auto rounded-md border border-line" aria-busy={isFetching}>
          {(data?.results ?? []).map((m) => (
            <li key={m.id}>
              <button type="button" className="flex w-full items-center gap-3 p-2 text-left text-sm hover:bg-surface-muted" onClick={() => onPick(m.id, m.name)}>
                {m.image ? <img src={m.image} alt="" className="h-8 w-8 shrink-0 rounded object-cover" /> : <Package className="h-8 w-8 shrink-0 rounded bg-ink/5 p-1.5 text-ink-subtle" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.name}</span>
                  <span className="block text-xs text-ink-subtle">
                    {[m.brand_name, m.max_retail_price != null ? `MRP ${formatCurrency(m.max_retail_price)}` : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!isFetching && data && data.results.length === 0 && <li className="p-3 text-sm text-ink-subtle">Nothing matches. Try another name.</li>}
        </ul>
      )}
    </div>
  );
}

function OfferDialog({ open, offer, onClose }: { open: boolean; offer: WholesaleOffer | null; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<OfferForm>(() => formFrom(null));
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [create, createState] = useCreateWholesaleOfferMutation();
  const [update, updateState] = useUpdateWholesaleOfferMutation();

  useEffect(() => {
    if (!open) return;
    setForm(formFrom(offer));
    setTouched(false);
    setServerErrors({});
  }, [open, offer]);

  const set = <K extends keyof OfferForm>(key: K, value: OfferForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerErrors((e) => {
      const { [key]: _gone, ...rest } = e;
      return rest;
    });
  };
  const local = formErrors(form);
  const error = (key: string) => (touched ? local[key] : undefined) ?? serverErrors[key];
  const unitName = form.selling_unit === 'custom' ? form.custom_unit_label || 'unit' : UNIT_LABELS[form.selling_unit].toLowerCase();

  const save = async () => {
    setTouched(true);
    if (Object.keys(local).length) return;
    const body = inputFrom(form);
    try {
      if (offer) {
        const { master_product_id: _fixed, ...rest } = body;
        await update({ id: offer.id, ...rest }).unwrap();
        toast.success('Offer saved', offer.name);
      } else {
        await create(body).unwrap();
        toast.success('Offer added', `${form.master_name} is in your wholesale catalogue.`);
      }
      onClose();
    } catch (err) {
      const fields = isApiError(err) ? err.fieldErrors : {};
      if (Object.keys(fields).length) setServerErrors(fields);
      else toast.error(offer ? 'Could not save' : 'Could not add the offer', err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={offer ? `Edit ${offer.name}` : 'New wholesale offer'}
      description="Buyers see these terms. Prices and totals are always worked out by TheNearByShop from what you set here."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={createState.isLoading || updateState.isLoading} onClick={save}>
            {offer ? 'Save' : 'Add offer'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Product</h3>
          {form.master_product_id ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-line p-2 text-sm">
              <span className="font-medium">{form.master_name}</span>
              {!offer && (
                <Button size="sm" variant="ghost" aria-label="Choose another product" onClick={() => set('master_product_id', null)}>
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          ) : (
            <ProductPicker
              onPick={(id, name) => {
                setForm((f) => ({ ...f, master_product_id: id, master_name: name }));
                setServerErrors({});
              }}
            />
          )}
          {error('master_product_id') && <p className="text-xs text-red-600">{error('master_product_id')}</p>}
          <p className="text-xs text-ink-subtle">Stock comes from this product in your shop. If you don't sell it to customers yet, it is added hidden with 0 stock: add stock in Inventory.</p>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <h3 className="text-sm font-semibold sm:col-span-3">Pack</h3>
          <Field label="Sold by" required>
            <Select value={form.selling_unit} onChange={(e) => set('selling_unit', e.target.value as SellingUnit)}>
              {(Object.keys(UNIT_LABELS) as SellingUnit[]).map((u) => (
                <option key={u} value={u}>
                  {UNIT_LABELS[u]}
                </option>
              ))}
            </Select>
          </Field>
          {form.selling_unit === 'custom' && (
            <Field label="Unit name" required error={error('custom_unit_label')}>
              <Input value={form.custom_unit_label} onChange={(e) => set('custom_unit_label', e.target.value)} maxLength={30} placeholder="Crate" />
            </Field>
          )}
          <Field label="Retail units in one" required hint={`e.g. 24 packets in a ${unitName}.`} error={error('units_per_pack')}>
            <Input inputMode="numeric" value={form.units_per_pack} onChange={(e) => set('units_per_pack', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="Your SKU" error={error('vendor_sku')}>
            <Input value={form.vendor_sku} onChange={(e) => set('vendor_sku', e.target.value)} maxLength={60} />
          </Field>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <h3 className="text-sm font-semibold sm:col-span-3">Price and quantity</h3>
          <Field label={`Price per ${unitName} (₹)`} required error={error('price')}>
            <Input inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} />
          </Field>
          <Field label="GST %" hint="Empty = the product's rate." error={error('tax_percentage')}>
            <Input inputMode="decimal" value={form.tax_percentage} onChange={(e) => set('tax_percentage', e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox checked={form.price_includes_gst} onChange={(e) => set('price_includes_gst', e.target.checked)} />
            Price includes GST
          </label>
          <Field label="Minimum order" required hint={`In ${unitName}s.`} error={error('min_quantity')}>
            <Input inputMode="numeric" value={form.min_quantity} onChange={(e) => set('min_quantity', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="Maximum per order" hint="Empty = no limit." error={error('max_quantity')}>
            <Input inputMode="numeric" value={form.max_quantity} onChange={(e) => set('max_quantity', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="Order in multiples of" error={error('quantity_step')}>
            <Input inputMode="numeric" value={form.quantity_step} onChange={(e) => set('quantity_step', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="Minimum order value (₹)" hint="For this product. Empty = none." error={error('min_order_value')}>
            <Input inputMode="decimal" value={form.min_order_value} onChange={(e) => set('min_order_value', e.target.value)} />
          </Field>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Bulk price slabs</h3>
            <Button size="sm" variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={() => set('tiers', [...form.tiers, { min_quantity: '', price: '' }])} disabled={form.tiers.length >= 20}>
              Add slab
            </Button>
          </div>
          <p className="text-xs text-ink-subtle">Lower prices for bigger orders. The base price applies from the minimum order up to the first slab.</p>
          {form.tiers.map((t, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field label={i === 0 ? `From (${unitName}s)` : <span className="sr-only">From</span>} className="flex-1">
                <Input
                  aria-label={`Slab ${i + 1} from quantity`}
                  inputMode="numeric"
                  value={t.min_quantity}
                  onChange={(e) => set('tiers', form.tiers.map((x, j) => (j === i ? { ...x, min_quantity: e.target.value.replace(/\D/g, '') } : x)))}
                />
              </Field>
              <Field label={i === 0 ? `Price per ${unitName} (₹)` : <span className="sr-only">Price</span>} className="flex-1">
                <Input
                  aria-label={`Slab ${i + 1} price`}
                  inputMode="decimal"
                  value={t.price}
                  onChange={(e) => set('tiers', form.tiers.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                />
              </Field>
              <Button size="sm" variant="ghost" aria-label={`Remove slab ${i + 1}`} onClick={() => set('tiers', form.tiers.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4 text-red-600" />
              </Button>
            </div>
          ))}
          {error('tiers') && <p className="text-xs text-red-600">{error('tiers')}</p>}
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <h3 className="text-sm font-semibold sm:col-span-3">Stock details and terms</h3>
          <Field label="Batch number" error={error('batch_number')}>
            <Input value={form.batch_number} onChange={(e) => set('batch_number', e.target.value)} maxLength={60} />
          </Field>
          <Field label="Expiry date" error={error('expiry_date')}>
            <Input type="date" value={form.expiry_date} onChange={(e) => set('expiry_date', e.target.value)} />
          </Field>
          <Field label="Days to dispatch" hint="Empty = your usual time." error={error('dispatch_days')}>
            <Input inputMode="numeric" value={form.dispatch_days} onChange={(e) => set('dispatch_days', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="Who can see it" className="sm:col-span-2">
            <Select value={form.visibility} onChange={(e) => set('visibility', e.target.value as OfferVisibility)}>
              {(Object.keys(VISIBILITY_LABELS) as OfferVisibility[]).map((v) => (
                <option key={v} value={v}>
                  {VISIBILITY_LABELS[v]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-2 sm:col-span-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={form.is_returnable} onChange={(e) => set('is_returnable', e.target.checked)} />
              Returnable
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={form.is_negotiable} onChange={(e) => set('is_negotiable', e.target.checked)} />
              Open to price negotiation
            </label>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-md border border-line p-3 sm:col-span-3">
            <div className="text-sm">
              <p className="font-medium">On sale</p>
              <p className="text-xs text-ink-subtle">Switch off to hide it from buyers without losing the terms.</p>
            </div>
            <Switch checked={form.is_active} onChange={(v) => set('is_active', v)} label="Offer on sale" />
          </div>
        </section>
      </div>
    </Dialog>
  );
}

function PriceCheckDialog({ offer, onClose }: { offer: WholesaleOffer | null; onClose: () => void }) {
  const [quantity, setQuantity] = useState('');
  useEffect(() => setQuantity(offer ? String(offer.min_quantity) : ''), [offer]);
  const q = useDebounce(quantity, 300);
  const n = Number(q);
  const { data, isFetching, error } = useGetOfferQuoteQuery({ id: offer?.id ?? 0, quantity: n }, { skip: !offer || !(n >= 1) });
  const unit = offer?.unit_label.toLowerCase() ?? '';
  return (
    <Dialog open={Boolean(offer)} onClose={onClose} title={offer ? `Price check: ${offer.name}` : ''} description="What a buyer would pay, worked out by the server from your offer.">
      {offer && (
        <div className="space-y-4">
          <Field label={`Quantity (${unit}s)`}>
            <Input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))} autoFocus />
          </Field>
          {error && <p className="text-sm text-red-600">{isApiError(error) ? error.message : 'Could not work out the price.'}</p>}
          {data && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular" aria-busy={isFetching}>
              <dt className="text-ink-subtle">Price per {unit}</dt>
              <dd className="text-right font-medium">
                {formatCurrency(data.unit_price)}
                {data.tier_min_quantity && <span className="block text-xs font-normal text-ink-subtle">slab from {data.tier_min_quantity}</span>}
              </dd>
              <dt className="text-ink-subtle">Before GST</dt>
              <dd className="text-right">{formatCurrency(data.subtotal)}</dd>
              <dt className="text-ink-subtle">GST ({Number(data.tax_percentage)}%)</dt>
              <dd className="text-right">{formatCurrency(data.tax_amount)}</dd>
              <dt className="font-medium">Total</dt>
              <dd className="text-right font-semibold">{formatCurrency(data.total)}</dd>
              <dt className="text-ink-subtle">Retail units</dt>
              <dd className="text-right">
                {formatNumber(data.retail_units)} at {formatCurrency(data.retail_unit_cost)} each
              </dd>
            </dl>
          )}
          {data && !data.ok && (
            <ul className="list-disc space-y-0.5 rounded-md bg-amber-50 p-3 pl-7 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
              {Object.values(data.problems).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  );
}

function slabSummary(o: WholesaleOffer): string {
  if (!o.tiers.length) return `Min ${o.min_quantity}`;
  const last = o.tiers[o.tiers.length - 1];
  return `Min ${o.min_quantity} · down to ${formatCurrency(last.price)} from ${last.min_quantity}`;
}

export function WholesaleOffersPage() {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, error, refetch } = useListWholesaleOffersQuery({ search: q, active: filter, page });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WholesaleOffer | null>(null);
  const [checking, setChecking] = useState<WholesaleOffer | null>(null);
  const [removing, setRemoving] = useState<WholesaleOffer | null>(null);
  const [update] = useUpdateWholesaleOfferMutation();
  const [remove, removeState] = useDeleteWholesaleOfferMutation();

  useEffect(() => setPage(1), [filter, q]);

  const openDialog = (o: WholesaleOffer | null) => {
    setEditing(o);
    setDialogOpen(true);
  };
  const toggle = async (o: WholesaleOffer) => {
    try {
      await update({ id: o.id, is_active: !o.is_active }).unwrap();
      toast.success(o.is_active ? 'Offer switched off' : 'Offer on sale', o.name);
    } catch (err) {
      toast.error('Could not change the offer', err);
    }
  };
  const filtered = filter !== '' || Boolean(q);

  return (
    <>
      <PageHeader
        title="Wholesale catalogue"
        description="Bulk offers other shops can buy. Each one sells from your own stock of that product."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => openDialog(null)}>
            New offer
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Tabs label="Offer status" items={FILTERS} value={filter} onChange={setFilter} className="border-b-0" />
          <SearchInput value={search} onChange={setSearch} placeholder="Search products or SKU" label="Search offers" />
        </div>
        <DataTable
          rows={data?.results}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          rowKey={(o) => o.id}
          caption="Your wholesale offers"
          empty={
            <EmptyState
              icon={<Container className="h-5 w-5" />}
              title={filtered ? 'No offers here' : 'No wholesale offers yet'}
              description={filtered ? 'Try another tab or search.' : 'Pick a product from the catalogue, set the pack, price and minimum order, and add bulk slabs.'}
            />
          }
          columns={[
            {
              key: 'product',
              header: 'Product',
              cell: (o) => (
                <div className="flex items-center gap-3">
                  {o.image ? (
                    <img src={o.image} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-ink/5 text-ink-subtle">
                      <Package className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-medium">{o.name}</p>
                    <p className="text-xs text-ink-subtle">
                      {packLabel(o)}
                      {o.vendor_sku && ` · ${o.vendor_sku}`}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 md:hidden">
                      {!o.is_active && <Badge>Switched off</Badge>}
                      <span className="text-xs text-ink-subtle tabular">{units(o.available_quantity, o.unit_label)} in stock</span>
                    </div>
                  </div>
                </div>
              ),
            },
            {
              key: 'price',
              header: 'Price',
              cell: (o) => (
                <div className="tabular">
                  <p className="font-medium">
                    {formatCurrency(o.price)} <span className="text-xs font-normal text-ink-subtle">/ {o.unit_label.toLowerCase()}</span>
                  </p>
                  <p className="text-xs text-ink-subtle">{slabSummary(o)}</p>
                </div>
              ),
            },
            {
              key: 'stock',
              header: 'Stock',
              align: 'right',
              hideOnMobile: true,
              cell: (o) => (
                <div className="tabular">
                  <p className={o.available_quantity < o.min_quantity ? 'font-medium text-amber-700 dark:text-amber-400' : 'font-medium'}>
                    {units(o.available_quantity, o.unit_label)}
                  </p>
                  <p className="text-xs text-ink-subtle">{formatNumber(o.stock_units)} units</p>
                </div>
              ),
            },
            { key: 'visibility', header: 'Who sees it', hideOnMobile: true, cell: (o) => <span className="text-sm">{VISIBILITY_LABELS[o.visibility]}</span> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              cell: (o) => (
                <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
                  <Switch checked={o.is_active} onChange={() => void toggle(o)} label={o.is_active ? `Switch off ${o.name}` : `Put ${o.name} on sale`} />
                  <Button size="sm" variant="ghost" aria-label={`Price check ${o.name}`} onClick={() => setChecking(o)}>
                    <Calculator className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Edit ${o.name}`} onClick={() => openDialog(o)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${o.name}`} onClick={() => setRemoving(o)}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
        {data && <Pagination page={page} count={data.count} pageSize={20} hasNext={Boolean(data.next)} onPageChange={setPage} />}
      </Card>
      <OfferDialog open={dialogOpen} offer={editing} onClose={() => setDialogOpen(false)} />
      <PriceCheckDialog offer={checking} onClose={() => setChecking(null)} />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        tone="danger"
        loading={removeState.isLoading}
        title={removing ? `Delete the offer for ${removing.name}?` : ''}
        description="Buyers can no longer order it. Your shop's product and stock stay as they are."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove(removing.id).unwrap();
            toast.success('Offer deleted', removing.name);
            setRemoving(null);
          } catch (err) {
            toast.error('Could not delete', err);
          }
        }}
      />
    </>
  );
}
