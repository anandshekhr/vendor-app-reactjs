import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownToLine,
  Ban,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  IndianRupee,
  Library,
  MessageSquare,
  Package,
  PackagePlus,
  ScanBarcode,
  ShoppingCart,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { Card, CardBody, CardHeader, Button, Input } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatCard } from '@/components/layout/StatCard';
import { BarsChart, TrendChart } from '@/components/charts/Charts';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/feedback/StatusBadge';
import { ErrorState } from '@/components/feedback/ErrorState';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { notificationsAdded } from '@/features/notifications/notificationsSlice';
import type { Capability } from '@/features/auth/capabilities';
import { useListOrdersQuery } from '@/features/orders/api';
import { useListBookingsQuery } from '@/features/bookings/api';
import { formatCurrency, formatDateTime, formatNumber, formatTime } from '@/utils/format';
import { useGetDashboardQuery, useGetServiceDashboardQuery } from './api';
import { useGetReportSummaryQuery } from '@/features/reports/api';
import type { ReportSummary } from '@/types/api';
import { rangeDates, reportSeries, sumSeries, RANGE_OPTIONS, type RangeKey } from './range';

interface QuickAction {
  label: string;
  to: string;
  icon: LucideIcon;
  capability: Capability;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'Open POS', to: '/pos', icon: ShoppingCart, capability: 'pos' },
  { label: 'Add product', to: '/products/new', icon: PackagePlus, capability: 'products' },
  { label: 'Add from catalogue', to: '/products/catalog', icon: Library, capability: 'products' },
  { label: 'Scan stock', to: '/scanner', icon: ScanBarcode, capability: 'scanner' },
  { label: 'View orders', to: '/orders', icon: ClipboardList, capability: 'orders' },
  { label: 'Manage bookings', to: '/bookings', icon: CalendarClock, capability: 'bookings' },
  { label: 'Add service', to: '/services/new', icon: Wrench, capability: 'services' },
  { label: 'View wallet', to: '/wallet', icon: Wallet, capability: 'wallet' },
  { label: 'Withdraw funds', to: '/wallet/withdrawals?new=1', icon: ArrowDownToLine, capability: 'wallet' },
  { label: 'Customer chat', to: '/chat', icon: MessageSquare, capability: 'chat' },
];

function QuickActions() {
  const { can } = useCapabilities();
  return (
    <Card>
      <CardHeader title="Quick actions" />
      <CardBody className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {QUICK_ACTIONS.filter((a) => can(a.capability)).map((a) => (
          <Link
            key={a.to}
            to={a.to}
            className="flex items-center gap-2 rounded-md border border-line px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:border-brand-300 hover:bg-brand-50/50 dark:hover:bg-brand-900/10"
          >
            <a.icon className="h-4 w-4 text-brand-600" aria-hidden />
            {a.label}
          </Link>
        ))}
      </CardBody>
    </Card>
  );
}

function RangePicker({
  value,
  onChange,
  custom,
  onCustomChange,
}: {
  value: RangeKey;
  onChange: (r: RangeKey) => void;
  custom: { from: string; to: string };
  onCustomChange: (c: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <div className="flex flex-wrap items-center gap-1 rounded-md border border-line bg-surface p-0.5" role="group" aria-label="Chart date range">
        {RANGE_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            aria-pressed={value === opt.key}
            className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              value === opt.key ? 'bg-brand-600 text-white' : 'text-ink-muted hover:bg-ink/5'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {value === 'custom' && (
        <div className="flex items-center gap-1 text-xs">
          <Input type="date" aria-label="From" className="h-8 w-36 text-xs" value={custom.from} max={custom.to} onChange={(e) => onCustomChange({ ...custom, from: e.target.value })} />
          <span className="text-ink-subtle">to</span>
          <Input type="date" aria-label="To" className="h-8 w-36 text-xs" value={custom.to} min={custom.from} onChange={(e) => onCustomChange({ ...custom, to: e.target.value })} />
        </div>
      )}
    </div>
  );
}

const METHOD_LABEL: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', online: 'Online', wallet: 'Wallet', cod: 'Cash on delivery' };

/** Best sellers and payment methods for the chart's range (delivered orders), from the same report. */
function SalesBreakdown({ report, loading }: { report?: ReportSummary; loading: boolean }) {
  const top = report?.top_products.slice(0, 5) ?? [];
  const methods = report?.payment_methods ?? [];
  const methodTotal = methods.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  return (
    <Card>
      <CardHeader title="Best sellers & payment methods" description="Delivered orders in the chart's range" actions={<Link to="/reports" className="text-xs font-medium text-brand-700 hover:underline">Reports</Link>} />
      <CardBody className="space-y-4">
        {loading && !report ? (
          <div className="h-40 animate-pulse rounded bg-ink/5" />
        ) : (
          <>
            <section aria-label="Best sellers">
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-ink-subtle">Best sellers</h3>
              {top.length ? (
                <ol className="divide-y divide-line text-sm">
                  {top.map((p, i) => (
                    <li key={`${p.product_id}-${p.name}`} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 text-ink-subtle">{i + 1}.</span>
                        {p.name}
                      </span>
                      <span className="shrink-0 tabular text-ink-muted">
                        {formatNumber(p.quantity)} sold · <span className="font-medium text-ink">{formatCurrency(p.revenue)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-ink-muted">No sales in this range.</p>
              )}
            </section>
            <section aria-label="Payment methods">
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-ink-subtle">Payment methods</h3>
              {methods.length ? (
                <ul className="space-y-1.5 text-sm">
                  {methods.map((m) => {
                    const share = methodTotal ? Math.round(((Number(m.amount) || 0) / methodTotal) * 100) : 0;
                    return (
                      <li key={m.method}>
                        <div className="flex justify-between gap-3">
                          <span>{METHOD_LABEL[m.method.toLowerCase()] ?? m.method}</span>
                          <span className="tabular text-ink-muted">
                            {formatNumber(m.count)} order{m.count === 1 ? '' : 's'} · <span className="font-medium text-ink">{formatCurrency(m.amount)}</span>
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-ink/5" aria-hidden>
                          <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${share}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">No payments in this range.</p>
              )}
            </section>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function ProductDashboard() {
  const navigate = useNavigate();
  const [range, setRange] = useState<RangeKey>('14d');
  const [custom, setCustom] = useState(() => rangeDates('30d', { from: '', to: '' }));
  const { data, isLoading, error, refetch } = useGetDashboardQuery();
  const orders = useListOrdersQuery({ page: 1 });
  const stats = data?.stats;
  // Team members: staff don't see revenue, and the wallet is the owner's (the API leaves those fields null).
  const { can } = useCapabilities();
  const showRevenue = can('reports');
  const showWallet = can('wallet');
  const dates = rangeDates(range, custom);
  const datesValid = Boolean(dates.from && dates.to && dates.from <= dates.to);
  const report = useGetReportSummaryQuery(dates, { skip: !showRevenue || !datesValid });
  const series = useMemo(() => reportSeries(report.data?.daily ?? []), [report.data]);
  const seriesTotal = sumSeries(series);
  const dispatch = useAppDispatch();
  const lowStock = stats?.low_stock_products ?? 0;
  useEffect(() => {
    if (lowStock > 0) {
      const day = new Date().toISOString().slice(0, 10);
      dispatch(
        notificationsAdded([
          { id: `low-stock-${day}`, category: 'low_stock', title: `${lowStock} product(s) low on stock`, body: 'At or below their low-stock threshold.', link: '/inventory/low-stock', createdAt: Date.now() },
        ]),
      );
    }
  }, [lowStock, dispatch]);

  if (error) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {showRevenue && (
          <>
            <StatCard label="Revenue today" value={formatCurrency(stats?.revenue_today)} icon={<IndianRupee className="h-4 w-4" />} loading={isLoading} hint="Delivered orders" />
            <StatCard label="Revenue this month" value={formatCurrency(stats?.revenue_month)} icon={<IndianRupee className="h-4 w-4" />} loading={isLoading} />
          </>
        )}
        <StatCard label="Total orders" value={formatNumber(stats?.total_orders)} icon={<ClipboardList className="h-4 w-4" />} loading={isLoading} to="/orders" />
        <StatCard
          label="Pending orders"
          value={formatNumber(stats?.pending_orders)}
          icon={<Clock className="h-4 w-4" />}
          loading={isLoading}
          to="/orders?status=created"
          tone={stats && stats.pending_orders > 0 ? 'warning' : 'neutral'}
          hint="All active statuses"
        />
        <StatCard label="Completed" value={formatNumber(stats?.completed_orders)} icon={<CheckCircle2 className="h-4 w-4" />} loading={isLoading} />
        <StatCard label="Cancelled / rejected" value={formatNumber(stats?.cancelled_orders)} icon={<Ban className="h-4 w-4" />} loading={isLoading} />
        {showWallet && (
          <>
            <StatCard label="Wallet balance" value={formatCurrency(stats?.wallet_balance)} icon={<Wallet className="h-4 w-4" />} loading={isLoading} to="/wallet" />
            <StatCard label="Pending payout" value={formatCurrency(stats?.pending_payout)} icon={<ArrowDownToLine className="h-4 w-4" />} loading={isLoading} to="/wallet/withdrawals" hint="Withdrawals in progress" />
          </>
        )}
        {can('chat') && stats?.unread_messages !== undefined && (
          <StatCard
            label="Unread messages"
            value={formatNumber(stats.unread_messages)}
            icon={<MessageSquare className="h-4 w-4" />}
            loading={isLoading}
            to="/chat"
            tone={stats.unread_messages > 0 ? 'warning' : 'neutral'}
            hint={stats.unread_conversations ? `${formatNumber(stats.unread_conversations)} conversation${stats.unread_conversations === 1 ? '' : 's'}` : 'From customers'}
          />
        )}
        <StatCard label="Products" value={formatNumber(stats?.total_products)} icon={<Package className="h-4 w-4" />} loading={isLoading} to="/products" />
        <StatCard
          label="Low stock"
          value={formatNumber(stats?.low_stock_products)}
          icon={<AlertTriangle className="h-4 w-4" />}
          loading={isLoading}
          to="/inventory/low-stock"
          tone={stats && stats.low_stock_products > 0 ? 'danger' : 'neutral'}
        />
      </div>

      <QuickActions />

      <div className="grid gap-5 xl:grid-cols-3">
        {showRevenue && (
        <Card className="xl:col-span-2">
          <CardHeader
            title="Revenue trend"
            description={`Delivered orders, by the day placed · ${formatCurrency(seriesTotal)} in range`}
            actions={<RangePicker value={range} onChange={setRange} custom={custom} onCustomChange={setCustom} />}
          />
          <CardBody>
            {report.error ? (
              <ErrorState error={report.error} onRetry={report.refetch} />
            ) : report.isFetching && !report.data ? (
              <div className="h-[240px] animate-pulse rounded bg-ink/5" />
            ) : (
              <TrendChart data={series} xKey="label" yKey="total" />
            )}
          </CardBody>
        </Card>
        )}
        <Card>
          <CardHeader title="Orders by category" description="Top categories, all time" />
          <CardBody>
            {data && data.orders_by_category.length > 0 ? (
              <BarsChart data={data.orders_by_category} xKey="name" yKey="count" horizontal />
            ) : (
              <EmptyState title="No category data yet" description="Appears once orders contain categorised products." />
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Recent orders"
            actions={
              <Link to="/orders">
                <Button variant="ghost" size="sm">
                  View all
                </Button>
              </Link>
            }
          />
          <DataTable
            rows={orders.data?.results.slice(0, 6)}
            loading={orders.isLoading}
            error={orders.error}
            onRetry={orders.refetch}
            rowKey={(o) => o.id}
            onRowClick={(o) => navigate(`/orders/${o.id}`)}
            empty={<EmptyState title="No orders yet" />}
            columns={[
              { key: 'id', header: 'Order', cell: (o) => <span className="font-medium">#{o.id}</span> },
              { key: 'customer', header: 'Customer', cell: (o) => o.customer_name || '—' },
              { key: 'time', header: 'Placed', cell: (o) => formatDateTime(o.created_at), hideOnMobile: true },
              { key: 'total', header: 'Total', cell: (o) => formatCurrency(o.total_amount), align: 'right' },
              { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
            ]}
          />
        </Card>
        {showRevenue && <SalesBreakdown report={report.data} loading={report.isFetching} />}
      </div>
    </div>
  );
}

function ServiceDashboard() {
  const navigate = useNavigate();
  const svc = useGetServiceDashboardQuery();
  const main = useGetDashboardQuery();
  const upcoming = useListBookingsQuery({ status: 'SCHEDULED', page: 1 });
  const d = svc.data;
  const { can } = useCapabilities();

  if (svc.error) return <ErrorState error={svc.error} onRetry={svc.refetch} />;

  const now = Date.now();
  const startOfTomorrow = new Date();
  startOfTomorrow.setHours(24, 0, 0, 0);
  const todays = (upcoming.data?.results ?? []).filter((b) => {
    const t = new Date(b.start_time).getTime();
    return t >= now - 6 * 3600_000 && t < startOfTomorrow.getTime();
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Today's bookings" value={upcoming.isLoading ? '…' : formatNumber(todays.length)} icon={<CalendarCheck className="h-4 w-4" />} loading={upcoming.isLoading} hint="From the first page of scheduled bookings" />
        <StatCard
          label="Scheduled"
          value={formatNumber(d?.scheduled_service_bookings)}
          icon={<CalendarClock className="h-4 w-4" />}
          loading={svc.isLoading}
          to="/bookings?status=SCHEDULED"
        />
        <StatCard label="Completed" value={formatNumber(d?.completed_service_bookings)} icon={<CheckCircle2 className="h-4 w-4" />} loading={svc.isLoading} />
        <StatCard label="Active services" value={formatNumber(d?.active_shop_services)} icon={<Wrench className="h-4 w-4" />} loading={svc.isLoading} to="/services" />
        <StatCard
          label="Staff available"
          value={d ? `${d.active_service_providers} / ${d.total_service_providers}` : '—'}
          icon={<Users className="h-4 w-4" />}
          loading={svc.isLoading}
          to="/employees"
        />
        {can('wallet') && (
          <>
            <StatCard label="Wallet balance" value={formatCurrency(d?.wallet_balance)} icon={<Wallet className="h-4 w-4" />} loading={svc.isLoading} to="/wallet" />
            <StatCard label="Pending payout" value={formatCurrency(main.data?.stats.pending_payout)} icon={<ArrowDownToLine className="h-4 w-4" />} loading={main.isLoading} to="/wallet/withdrawals" />
          </>
        )}
        {can('reports') && (
          <StatCard label="Revenue this month" value={formatCurrency(main.data?.stats.revenue_month)} icon={<IndianRupee className="h-4 w-4" />} loading={main.isLoading} hint="Delivered orders only" />
        )}
      </div>

      <QuickActions />

      <Card>
        <CardHeader
          title="Upcoming appointments"
          actions={
            <Link to="/bookings">
              <Button variant="ghost" size="sm">
                View all
              </Button>
            </Link>
          }
        />
        <DataTable
          rows={upcoming.data?.results}
          loading={upcoming.isLoading}
          error={upcoming.error}
          onRetry={upcoming.refetch}
          rowKey={(b) => b.id}
          onRowClick={(b) => navigate(`/bookings/${b.id}`)}
          empty={<EmptyState title="No scheduled bookings" />}
          columns={[
            { key: 'when', header: 'When', cell: (b) => `${formatDateTime(b.start_time).split(',')[0]} · ${formatTime(b.start_time)}` },
            { key: 'customer', header: 'Customer', cell: (b) => b.customer_name },
            { key: 'service', header: 'Service', cell: (b) => b.service_name, hideOnMobile: true },
            { key: 'staff', header: 'Staff', cell: (b) => b.staff ?? <span className="text-ink-subtle">Unassigned</span>, hideOnMobile: true },
            { key: 'status', header: 'Payment', cell: (b) => <StatusBadge status={b.payment_status} label={b.payment_status_display} /> },
          ]}
        />
      </Card>
    </div>
  );
}

export function DashboardPage() {
  const { businessType } = useCapabilities();
  const business = useAppSelector((s) => s.auth.business);
  return (
    <>
      <PageHeader title={`Welcome back${business?.businessName ? `, ${business.businessName}` : ''}`} description="Live figures from TheNearByShop." />
      {businessType === 'service' ? (
        <ServiceDashboard />
      ) : businessType === 'hybrid' ? (
        <div className="space-y-8">
          <ProductDashboard />
          <ServiceDashboard />
        </div>
      ) : (
        <ProductDashboard />
      )}
    </>
  );
}
