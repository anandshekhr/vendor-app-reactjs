import { useState } from 'react';
import { Lock, PackageCheck, PauseCircle, Repeat, Users } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, Select, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatCard } from '@/components/layout/StatCard';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import type { ProductSubscriptionRow, SubscriptionPacking } from '@/types/api';
import { useListSubscriptionsQuery, type SubscriptionFilter } from './api';

const FILTERS: { value: SubscriptionFilter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'ended', label: 'Cancelled / ended' },
  { value: 'all', label: 'All' },
];
const TONE: Record<ProductSubscriptionRow['status'], 'success' | 'warning' | 'neutral'> = { active: 'success', paused: 'warning', cancelled: 'neutral', expired: 'neutral' };

/** "Today", "Tomorrow" or the date, for a YYYY-MM-DD day in the shop's time zone. */
export function dayLabel(day: string | null, today: Date = new Date()): string {
  if (!day) return '—';
  const [y, m, d] = day.split('-').map(Number);
  const diff = Math.round((new Date(y, m - 1, d).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return formatDate(new Date(y, m - 1, d));
}

function PackingCard({ title, packing, loading }: { title: string; packing?: SubscriptionPacking; loading: boolean }) {
  const total = packing?.items.reduce((s, i) => s + i.quantity, 0) ?? 0;
  return (
    <Card>
      <CardHeader title={title} description={packing ? `${dayLabel(packing.date)} · ${formatNumber(total)} item(s) for subscribers` : undefined} />
      {loading || !packing ? (
        <CardBody>
          <Skeleton className="h-16 w-full" />
        </CardBody>
      ) : packing.items.length === 0 ? (
        <CardBody>
          <p className="text-sm text-ink-muted">No subscription deliveries.</p>
        </CardBody>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {packing.items.map((i) => (
            <li key={i.product_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0 truncate font-medium">{i.name}</span>
              <span className="shrink-0 text-ink-muted">
                <span className="font-semibold text-ink">× {i.quantity}</span> · {i.customers} customer{i.customers === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Customers' repeat (subscription) purchases of this shop's products, and what to keep ready for them. */
export function SubscriptionsPage() {
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [status, setStatus] = useState<SubscriptionFilter>('active');
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, error, refetch } = useListSubscriptionsQuery({ status, q, page });
  const s = data?.summary;

  if (error && !data) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <>
      <PageHeader title="Subscriptions" description="Customers who subscribed to your products for regular delivery (daily, weekly, monthly…)." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Active subscriptions" value={formatNumber(s?.active)} icon={<Repeat className="h-4 w-4" />} loading={isLoading} />
        <StatCard label="Subscribers" value={formatNumber(s?.customers)} icon={<Users className="h-4 w-4" />} loading={isLoading} hint="With an active subscription" />
        <StatCard label="Paused" value={formatNumber(s?.paused)} icon={<PauseCircle className="h-4 w-4" />} loading={isLoading} />
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <PackingCard title="To keep ready today" packing={s?.today} loading={isLoading} />
        <PackingCard title="To keep ready tomorrow" packing={s?.tomorrow} loading={isLoading} />
      </div>
      <Card>
        <CardHeader title="All subscriptions" />
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Product or customer"
            label="Search subscriptions"
          />
          <Select
            aria-label="Show subscriptions"
            className="sm:w-48"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as SubscriptionFilter);
              setPage(1);
            }}
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </div>
        <DataTable
          rows={data?.results}
          loading={isLoading || (isFetching && !data)}
          error={error}
          onRetry={refetch}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<PackageCheck className="h-5 w-5" />} title={q ? 'No matching subscriptions' : 'No subscriptions here yet'} description="Customers subscribe from a product page in the TheNearByShop app." />}
          columns={[
            {
              key: 'product',
              header: 'Product',
              cell: (r) => (
                <div className="flex items-center gap-3">
                  {r.product.image ? (
                    <img src={r.product.image} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
                  ) : (
                    <span className="h-9 w-9 shrink-0 rounded bg-ink/5" aria-hidden />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.product.name}</p>
                    <p className="text-xs text-ink-subtle">
                      × {r.quantity} · {r.frequency_display}
                      {!r.product.is_active && ' · product inactive'}
                    </p>
                  </div>
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Customer',
              cell: (r) => (
                <div>
                  <p className="font-medium">{r.customer_name}</p>
                  <p className="flex items-center gap-1 text-xs text-ink-subtle">
                    <Lock className="h-3 w-3" aria-label="Contact hidden" />
                    {r.customer_phone || 'No phone'}
                  </p>
                </div>
              ),
            },
            { key: 'next', header: 'Next delivery', cell: (r) => (r.status === 'active' ? dayLabel(r.next_delivery) : '—') },
            { key: 'amount', header: 'Per delivery', align: 'right', cell: (r) => formatCurrency(r.amount_per_delivery) },
            { key: 'status', header: 'Status', cell: (r) => <Badge tone={TONE[r.status]}>{r.status_display}</Badge>, hideOnMobile: true },
            { key: 'since', header: 'Since', cell: (r) => dayLabel(r.start_date), hideOnMobile: true },
          ]}
        />
        {data && <Pagination page={page} count={data.count} hasNext={Boolean(data.next)} onPageChange={setPage} />}
        <p className="px-4 pb-3 text-xs text-ink-subtle">Amounts use today&apos;s price. Subscribers&apos; phone numbers are hidden.</p>
      </Card>
    </>
  );
}
