import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BadgeCheck, FileQuestion, Scale, ShoppingCart, Store, Truck } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Dialog, Field, Input, Select, Skeleton, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatNumber } from '@/utils/format';
import { packLabel, units } from './offers';
import { Problems, Thumb } from './common';
import {
  useAddToCartMutation,
  useCompareOffersQuery,
  useGetBuyerProfileQuery,
  useGetCartQuery,
  useGetMarketOfferQuery,
  useListMarketQuery,
  useSubmitBuyerProfileMutation,
  useUpdateBuyerProfileMutation,
  type MarketFilters,
  type MarketOffer,
} from './tradeApi';

const SORTS: { value: NonNullable<MarketFilters['sort']>; label: string }[] = [
  { value: '', label: 'Name' },
  { value: 'price', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'newest', label: 'Newest' },
];

/** Quantity picker with the server's price for exactly that quantity. */
export function AddToCartDialog({ offer, onClose }: { offer: MarketOffer | null; onClose: () => void }) {
  const toast = useToast();
  const [qty, setQty] = useState('');
  const [add, addState] = useAddToCartMutation();
  useEffect(() => {
    if (offer) setQty(String(offer.min_quantity));
  }, [offer]);
  const n = Number(qty);
  const valid = Number.isInteger(n) && n >= 1;
  const debounced = useDebounce(valid ? n : 0, 300);
  const { data, isFetching } = useGetMarketOfferQuery({ id: offer?.id ?? 0, quantity: debounced }, { skip: !offer || !debounced });
  const quote = data && debounced === n ? data.quote : null;

  const save = async () => {
    if (!offer || !valid) return;
    try {
      await add({ offer_id: offer.id, quantity: n }).unwrap();
      toast.success('Added to the wholesale cart', `${units(n, offer.unit_label)} of ${offer.name}`);
      onClose();
    } catch (err) {
      toast.error('Could not add it', err);
    }
  };

  return (
    <Dialog
      open={Boolean(offer)}
      onClose={onClose}
      title={offer ? offer.name : ''}
      description={offer ? `${packLabel(offer)} from ${offer.seller.name}` : undefined}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button leftIcon={<ShoppingCart className="h-4 w-4" />} loading={addState.isLoading} disabled={!valid} onClick={() => void save()}>
            Add to cart
          </Button>
        </>
      }
    >
      {offer && (
        <div className="space-y-4">
          <Field
            label={`How many ${offer.unit_label.toLowerCase()}s?`}
            hint={`Minimum ${offer.min_quantity}${offer.quantity_step > 1 ? `, in steps of ${offer.quantity_step}` : ''}${offer.max_quantity ? `, at most ${offer.max_quantity}` : ''}. ${formatNumber(offer.available_quantity)} available.`}
            error={qty && !valid ? 'Enter a whole number.' : undefined}
          >
            <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} />
          </Field>
          {offer.tiers.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-medium">Bulk prices</p>
              <ul className="flex flex-wrap gap-2 text-sm">
                <li className="rounded-md border border-line px-2 py-1">
                  {offer.min_quantity}+ · {formatCurrency(offer.price)}
                </li>
                {offer.tiers.map((t) => (
                  <li key={t.min_quantity} className="rounded-md border border-line px-2 py-1">
                    {t.min_quantity}+ · {formatCurrency(t.price)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div aria-live="polite" aria-busy={isFetching}>
            {quote ? (
              <dl className="grid grid-cols-2 gap-y-1 rounded-md bg-surface-muted p-3 text-sm tabular">
                <dt className="text-ink-subtle">Price</dt>
                <dd className="text-right">
                  {formatCurrency(quote.unit_price)} / {offer.unit_label.toLowerCase()}
                  {quote.negotiated && <Badge tone="success" className="ml-2">Your price</Badge>}
                </dd>
                <dt className="text-ink-subtle">GST ({Number(quote.tax_percentage)}%)</dt>
                <dd className="text-right">{formatCurrency(quote.tax_amount)}</dd>
                <dt className="font-medium">Total</dt>
                <dd className="text-right font-semibold">{formatCurrency(quote.total)}</dd>
                <dt className="text-ink-subtle">You get</dt>
                <dd className="text-right">
                  {formatNumber(quote.retail_units)} units at {formatCurrency(quote.retail_unit_cost)} each
                </dd>
              </dl>
            ) : (
              <Skeleton className="h-24 w-full" />
            )}
          </div>
          {quote && <Problems problems={quote.problems} />}
        </div>
      )}
    </Dialog>
  );
}

function CompareDialog({ offer, onClose, onPick }: { offer: MarketOffer | null; onClose: () => void; onPick: (o: MarketOffer) => void }) {
  const [unitsWanted, setUnitsWanted] = useState('');
  const debounced = useDebounce(Number(unitsWanted) || 0, 300);
  const { data, isFetching, error, refetch } = useCompareOffersQuery({ master: offer?.master_product_id ?? 0, units: debounced || undefined }, { skip: !offer });
  return (
    <Dialog open={Boolean(offer)} onClose={onClose} size="xl" title={offer ? `Compare suppliers: ${offer.name}` : ''} description="Cheapest per retail unit first, priced for your shop.">
      <div className="space-y-3">
        <Field label="Units you need (optional)" hint="Each supplier is priced for enough packs to cover this.">
          <Input inputMode="numeric" value={unitsWanted} onChange={(e) => setUnitsWanted(e.target.value.replace(/\D/g, ''))} className="max-w-[12rem]" />
        </Field>
        {error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : !data || isFetching ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Suppliers for {data.master_product.name}</caption>
              <thead className="text-left text-xs text-ink-subtle">
                <tr>
                  <th className="py-2 pr-3 font-medium">Supplier</th>
                  <th className="py-2 pr-3 font-medium">Pack</th>
                  <th className="py-2 pr-3 text-right font-medium">Order</th>
                  <th className="py-2 pr-3 text-right font-medium">Per unit</th>
                  <th className="py-2 pr-3 font-medium">Delivery</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.offers.map((o, i) => (
                  <tr key={o.id}>
                    <td className="py-2 pr-3">
                      <p className="font-medium">{o.seller.name}</p>
                      <p className="text-xs text-ink-subtle">{o.seller.city}</p>
                      {i === 0 && !Object.keys(o.quote.problems).length && <Badge tone="success">Best price</Badge>}
                    </td>
                    <td className="py-2 pr-3">{packLabel(o)}</td>
                    <td className="py-2 pr-3 text-right tabular">
                      {units(o.quote.quantity, o.unit_label)}
                      <span className="block text-xs text-ink-subtle">{formatCurrency(o.quote.total)}</span>
                    </td>
                    <td className="py-2 pr-3 text-right font-medium tabular">{formatCurrency(o.quote.retail_unit_cost)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {o.serves_you ? 'Delivers to you' : o.seller.platform_delivery ? 'TheNearByShop delivery' : o.seller.allows_pickup ? 'Pickup only' : 'Not to your area'}
                      <span className="block text-ink-subtle">~{o.delivery_days} days</span>
                    </td>
                    <td className="py-2 text-right">
                      <Button size="sm" variant="outline" onClick={() => onPick(o)}>
                        Choose
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function BuyerProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const { data } = useGetBuyerProfileQuery(undefined, { skip: !open });
  const [form, setForm] = useState({ legal_name: '', gstin: '', billing_address: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [update, updateState] = useUpdateBuyerProfileMutation();
  const [submit, submitState] = useSubmitBuyerProfileMutation();
  useEffect(() => {
    if (open && data) setForm({ legal_name: data.legal_name, gstin: data.gstin, billing_address: data.billing_address });
  }, [open, data]);
  const save = async () => {
    setErrors({});
    try {
      await update(form).unwrap();
      const res = await submit().unwrap();
      toast.success(res.status === 'verified' ? 'You are a verified business buyer' : 'Sent for verification', res.status === 'verified' ? undefined : 'We check your GSTIN, usually within a working day.');
      onClose();
    } catch (err) {
      if (isApiError(err) && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error('Could not save', err);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Business buyer details"
      description="Some suppliers sell only to verified businesses. These details also go on your purchase orders."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={updateState.isLoading || submitState.isLoading} onClick={() => void save()}>
            {data?.status === 'verified' ? 'Save' : 'Save and verify'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {data?.status === 'rejected' && data.review_note && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{data.review_note}</p>}
        <Field label="Registered business name" required error={errors.legal_name}>
          <Input value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} />
        </Field>
        <Field label="GSTIN" required error={errors.gstin} hint="15 characters, e.g. 07ABCDE1234F1Z5">
          <Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} maxLength={15} />
        </Field>
        <Field label="Billing address" error={errors.billing_address}>
          <Textarea rows={2} value={form.billing_address} onChange={(e) => setForm({ ...form, billing_address: e.target.value })} />
        </Field>
      </div>
    </Dialog>
  );
}

function OfferCard({ o, onAdd, onCompare }: { o: MarketOffer; onAdd: () => void; onCompare: () => void }) {
  const perUnit = o.quote.retail_unit_cost;
  const lastTier = o.tiers[o.tiers.length - 1];
  return (
    <Card className="flex flex-col p-4">
      <div className="flex gap-3">
        <Thumb src={o.image} className="h-14 w-14" />
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{o.name}</p>
          <p className="text-xs text-ink-subtle">{[o.brand, packLabel(o)].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="mt-3 tabular">
        <p className="text-lg font-semibold">
          {formatCurrency(o.quote.unit_price)} <span className="text-xs font-normal text-ink-subtle">/ {o.unit_label.toLowerCase()} + GST</span>
        </p>
        <p className="text-xs text-ink-subtle">
          {formatCurrency(perUnit)} a unit incl. GST{o.mrp ? ` · MRP ${formatCurrency(o.mrp)}` : ''}
        </p>
        {lastTier && <p className="text-xs text-emerald-700 dark:text-emerald-400">{formatCurrency(lastTier.price)} from {lastTier.min_quantity}</p>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {o.quote.negotiated && <Badge tone="success">Your price</Badge>}
        <Badge>Min {o.min_quantity}</Badge>
        {o.serves_you ? <Badge tone="info">Delivers to you</Badge> : o.seller.platform_delivery ? <Badge tone="info">TheNearByShop delivery</Badge> : <Badge tone="warning">{o.seller.allows_pickup ? 'Pickup only' : 'Not to your area'}</Badge>}
        {o.is_negotiable && <Badge tone="purple">Negotiable</Badge>}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
        <Store className="h-3.5 w-3.5" />
        <Link className="truncate hover:underline" to={`/wholesale/market?seller=${o.seller.id}`}>
          {o.seller.name}
        </Link>
        <span aria-hidden>·</span>
        <Truck className="h-3.5 w-3.5" /> ~{o.delivery_days} days
      </p>
      <div className="mt-auto flex gap-2 pt-3">
        <Button size="sm" className="flex-1" leftIcon={<ShoppingCart className="h-4 w-4" />} onClick={onAdd}>
          Add
        </Button>
        <Button size="sm" variant="outline" aria-label={`Compare suppliers for ${o.name}`} onClick={onCompare}>
          <Scale className="h-4 w-4" />
        </Button>
      </div>
    </Card>
  );
}

export function MarketplacePage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounce(search.trim(), 300);
  const [sort, setSort] = useState<NonNullable<MarketFilters['sort']>>('');
  const [serviceable, setServiceable] = useState(false);
  const [saved, setSaved] = useState(false);
  const [negotiable, setNegotiable] = useState(false);
  const [page, setPage] = useState(1);
  const seller = Number(params.get('seller')) || '';
  const { data, isLoading, isFetching, error, refetch } = useListMarketQuery({ q, sort, serviceable, saved, negotiable, seller, page });
  const { data: cart } = useGetCartQuery();
  const { data: profile } = useGetBuyerProfileQuery();
  const [adding, setAdding] = useState<MarketOffer | null>(null);
  const [comparing, setComparing] = useState<MarketOffer | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  useEffect(() => setPage(1), [q, sort, serviceable, saved, negotiable, seller]);

  const filtered = Boolean(q || serviceable || saved || negotiable || seller);
  const sellerName = seller ? data?.results[0]?.seller.name : null;

  return (
    <>
      <PageHeader
        title="Wholesale market"
        description="Buy stock in bulk from wholesalers, distributors and manufacturers. Prices shown are yours, worked out by TheNearByShop."
        actions={
          <>
            <Link to="/wholesale/rfq">
              <Button variant="outline" leftIcon={<FileQuestion className="h-4 w-4" />}>
                Ask for prices
              </Button>
            </Link>
            <Link to="/wholesale/cart">
              <Button leftIcon={<ShoppingCart className="h-4 w-4" />}>Cart{cart?.count ? ` (${cart.count})` : ''}</Button>
            </Link>
          </>
        }
      />
      {profile && profile.status !== 'verified' && (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-sm">
            <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            {profile.status === 'pending' ? 'Your business details are being verified.' : 'Verify your business (GSTIN) to see offers for verified buyers.'}
          </p>
          {profile.status !== 'pending' && (
            <Button size="sm" variant="outline" onClick={() => setProfileOpen(true)}>
              Verify my business
            </Button>
          )}
        </div>
      )}
      <Card className="mb-4 space-y-3 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex-1">
            <SearchInput value={search} onChange={setSearch} placeholder="Product, brand, SKU, barcode or supplier" label="Search the wholesale market" />
          </div>
          <Select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="md:w-52">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox checked={serviceable} onChange={(e) => setServiceable(e.target.checked)} /> Can reach my shop
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={saved} onChange={(e) => setSaved(e.target.checked)} /> My suppliers only
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={negotiable} onChange={(e) => setNegotiable(e.target.checked)} /> Price negotiable
          </label>
          {seller !== '' && (
            <button type="button" className="text-brand-700 hover:underline" onClick={() => setParams({})}>
              Showing {sellerName ?? 'one supplier'} · show all
            </button>
          )}
        </div>
      </Card>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : data && data.results.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Store className="h-5 w-5" />}
            title={filtered ? 'Nothing matches' : 'No wholesale offers yet'}
            description={filtered ? 'Try fewer filters or another word.' : 'Suppliers are joining. Ask for prices and they will quote you.'}
            action={
              <Link to="/wholesale/rfq">
                <Button variant="outline">Ask for prices</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div aria-busy={isFetching} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data?.results.map((o) => (
            <OfferCard key={o.id} o={o} onAdd={() => setAdding(o)} onCompare={() => setComparing(o)} />
          ))}
        </div>
      )}
      {data && <Pagination page={page} count={data.count} pageSize={20} hasNext={Boolean(data.next)} onPageChange={setPage} />}
      <AddToCartDialog offer={adding} onClose={() => setAdding(null)} />
      <CompareDialog
        offer={comparing}
        onClose={() => setComparing(null)}
        onPick={(o) => {
          setComparing(null);
          setAdding(o);
        }}
      />
      <BuyerProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
}
