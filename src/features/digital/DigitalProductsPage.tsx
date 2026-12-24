import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, BookOpen, FileText, ImageOff, Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Select, Tabs, type BadgeTone } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatCard } from '@/components/layout/StatCard';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useDebounce } from '@/hooks/useDebounce';
import { formatCurrency, formatNumber } from '@/utils/format';
import {
  formatBytes,
  useGetDigitalAnalyticsQuery,
  useGetDigitalLimitsQuery,
  useListDigitalProductsQuery,
  type AccessMode,
  type DigitalProduct,
  type ListingStatus,
  type ProcessingStatus,
} from './api';

export const LISTING_LABEL: Record<ListingStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  pending_review: { label: 'In review', tone: 'warning' },
  published: { label: 'Published', tone: 'success' },
  unpublished: { label: 'Unpublished', tone: 'neutral' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export const PROCESSING_LABEL: Record<ProcessingStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Waiting to process', tone: 'info' },
  processing: { label: 'Processing', tone: 'purple' },
  completed: { label: 'Ready', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

export const ACCESS_LABEL: Record<AccessMode, string> = {
  read: 'Read online',
  download: 'Download',
  both: 'Read online + download',
};

function FileState({ p }: { p: DigitalProduct }) {
  const v = p.current_version;
  if (!v) return <span className="text-ink-subtle">No PDF yet</span>;
  const s = PROCESSING_LABEL[v.processing_status];
  return (
    <div>
      <Badge tone={s.tone}>{s.label}</Badge>
      {v.page_count ? <p className="mt-0.5 text-xs text-ink-subtle">{v.page_count} pages · {formatBytes(v.size_bytes)}</p> : null}
    </div>
  );
}

function ProductsTab() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim());
  const [status, setStatus] = useState<ListingStatus | ''>('');
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, error, refetch } = useListDigitalProductsQuery({ q, status, page });

  return (
    <Card>
      <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Title or author"
          label="Search digital products"
        />
        <Select
          aria-label="Filter by status"
          className="sm:w-44"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ListingStatus | '');
            setPage(1);
          }}
        >
          <option value="">All</option>
          {(Object.keys(LISTING_LABEL) as ListingStatus[]).map((s) => (
            <option key={s} value={s}>
              {LISTING_LABEL[s].label}
            </option>
          ))}
        </Select>
      </div>
      <DataTable
        caption="Digital products"
        rows={data?.results}
        loading={isLoading || isFetching}
        error={error}
        onRetry={refetch}
        rowKey={(p) => p.id}
        onRowClick={(p) => navigate(`/digital-products/${p.id}`)}
        empty={
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title={q || status ? 'No matching products' : 'No digital products yet'}
            description={q || status ? 'Adjust the search or filter.' : 'Sell eBooks, notes, question papers or templates as PDFs that customers read online or download.'}
            action={
              !q && !status ? (
                <Link to="/digital-products/new">
                  <Button leftIcon={<Plus className="h-4 w-4" />}>Add a digital product</Button>
                </Link>
              ) : undefined
            }
          />
        }
        columns={[
          {
            key: 'name',
            header: 'Product',
            cell: (p) => (
              <div className="flex items-center gap-3">
                {p.cover_image_url ? (
                  <img src={p.cover_image_url} alt="" loading="lazy" className="h-12 w-9 shrink-0 rounded border border-line object-cover" />
                ) : (
                  <span className="flex h-12 w-9 shrink-0 items-center justify-center rounded bg-ink/5 text-ink-subtle">
                    <ImageOff className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate text-xs text-ink-subtle">{[p.author, ACCESS_LABEL[p.access_mode]].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
            ),
          },
          { key: 'file', header: 'PDF', cell: (p) => <FileState p={p} />, hideOnMobile: true },
          { key: 'price', header: 'Price', align: 'right', cell: (p) => <span className="tabular">{Number(p.final_price) > 0 ? formatCurrency(p.final_price) : 'Free'}</span> },
          { key: 'sales', header: 'Sales', align: 'right', cell: (p) => <span className="tabular">{formatNumber(p.sales_count)}</span>, hideOnMobile: true },
          {
            key: 'status',
            header: 'Status',
            cell: (p) => <Badge tone={LISTING_LABEL[p.status].tone}>{LISTING_LABEL[p.status].label}</Badge>,
          },
        ]}
      />
      {data && data.count > data.results.length && <Pagination page={page} count={data.count} onPageChange={setPage} />}
    </Card>
  );
}

function SalesTab() {
  const { data, isLoading, error, refetch } = useGetDigitalAnalyticsQuery();
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sales" value={formatNumber(data?.totals.sales ?? 0)} loading={isLoading} />
        <StatCard label="Revenue" value={formatCurrency(data?.totals.revenue ?? 0)} loading={isLoading} />
        <StatCard label="Downloads" value={formatNumber(data?.totals.downloads ?? 0)} loading={isLoading} />
        <StatCard label="Refunds" value={formatNumber(data?.totals.refunds ?? 0)} loading={isLoading} />
      </div>
      <Card>
        <CardHeader title="By product" description="Totals only. Customers' names and reading history are never shown." />
        <DataTable
          caption="Sales by product"
          rows={data?.products}
          loading={isLoading}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<BarChart3 className="h-5 w-5" />} title="No sales yet" />}
          columns={[
            { key: 'name', header: 'Product', cell: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'sales', header: 'Sales', align: 'right', cell: (r) => <span className="tabular">{formatNumber(r.sales)}</span> },
            { key: 'revenue', header: 'Revenue', align: 'right', cell: (r) => <span className="tabular">{formatCurrency(r.revenue)}</span> },
            { key: 'previews', header: 'Preview views', align: 'right', hideOnMobile: true, cell: (r) => <span className="tabular">{formatNumber(r.preview_views)}</span> },
            {
              key: 'conversion',
              header: 'Conversion',
              align: 'right',
              hideOnMobile: true,
              cell: (r) => <span className="tabular">{r.conversion_percent == null ? '—' : `${r.conversion_percent}%`}</span>,
            },
            { key: 'readers', header: 'Readers', align: 'right', hideOnMobile: true, cell: (r) => <span className="tabular">{formatNumber(r.readers)}</span> },
            { key: 'downloads', header: 'Downloads', align: 'right', hideOnMobile: true, cell: (r) => <span className="tabular">{formatNumber(r.downloads)}</span> },
            { key: 'refunds', header: 'Refunds', align: 'right', hideOnMobile: true, cell: (r) => <span className="tabular">{formatNumber(r.refunds)}</span> },
          ]}
        />
      </Card>
    </div>
  );
}

export function DigitalProductsPage() {
  const [tab, setTab] = useState<'products' | 'sales'>('products');
  const limits = useGetDigitalLimitsQuery();
  const l = limits.data;
  const usedPct = l && l.storage_quota_bytes ? Math.min(100, Math.round((100 * l.storage_used_bytes) / l.storage_quota_bytes)) : 0;

  return (
    <>
      <PageHeader
        title="Digital products"
        description="PDFs customers buy and read online or download. Each page is watermarked with the buyer's details."
        actions={
          l?.can_sell !== false ? (
            <Link to="/digital-products/new">
              <Button leftIcon={<Plus className="h-4 w-4" />}>Add digital product</Button>
            </Link>
          ) : undefined
        }
      />
      {l && !l.can_sell && (
        <Card className="mb-4 border-amber-400/60 bg-amber-50/60 dark:bg-amber-900/10">
          <CardBody className="text-sm">{l.reason}</CardBody>
        </Card>
      )}
      {l && (
        <Card className="mb-4">
          <CardBody className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-ink-muted">
              <FileText className="h-4 w-4" />
              <span>
                PDFs up to {l.max_upload_mb} MB and {formatNumber(l.max_pages)} pages.{' '}
                {l.review_before_publishing ? 'New listings are reviewed by TheNearByShop before they go live.' : ''}
              </span>
            </div>
            <div className="min-w-[12rem]">
              <p className="text-xs text-ink-subtle">
                Storage {formatBytes(l.storage_used_bytes)} of {formatBytes(l.storage_quota_bytes)}
              </p>
              <div className="mt-1 h-1.5 rounded bg-ink/10" role="progressbar" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
                <div className={`h-1.5 rounded ${usedPct > 90 ? 'bg-red-500' : 'bg-brand-500'}`} style={{ width: `${usedPct}%` }} />
              </div>
            </div>
          </CardBody>
        </Card>
      )}
      <Tabs
        className="mb-4"
        label="Digital products"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'products', label: 'Products' },
          { value: 'sales', label: 'Sales' },
        ]}
      />
      {tab === 'products' ? <ProductsTab /> : <SalesTab />}
    </>
  );
}
