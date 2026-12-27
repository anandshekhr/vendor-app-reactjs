import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Barcode, Download, Factory, PackageSearch, Printer, Sparkles, Store, Tags } from 'lucide-react';
import { Badge, Button, Card, Dialog, Select, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatCard } from '@/components/layout/StatCard';
import { DataTable, type Column, type SortState } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { useKeyboardWedge } from '@/services/scanner/useKeyboardWedge';
import { formatCurrency, formatNumber } from '@/utils/format';
import { downloadBarcodeCsv, useGetBarcodeSummaryQuery, useListBarcodeProductsQuery, type ProductStatusFilter } from './api';
import { BarcodePreview, ManageBarcodesDialog, sourceLabel } from './BarcodeWidgets';
import { GenerateTab } from './GenerateTab';
import { HistorySettingsTab } from './HistorySettingsTab';
import { PrintTab } from './PrintTab';
import { saveFile } from './files';
import type { PrintLine } from './labelPlan';
import type { BarcodeProduct } from './types';

type Tab = 'products' | 'generate' | 'print' | 'history';
const TABS: Tab[] = ['products', 'generate', 'print', 'history'];
const PAGE_SIZE = 20;

const STATUSES: { value: ProductStatusFilter; label: string }[] = [
  { value: 'all', label: 'All products' },
  { value: 'manufacturer', label: 'With manufacturer barcode' },
  { value: 'vendor', label: 'With shop barcode' },
  { value: 'both', label: 'With both' },
  { value: 'missing', label: 'Without any barcode' },
  { value: 'conflict', label: 'Barcode conflicts' },
];

export function toPrintLine(p: BarcodeProduct): PrintLine {
  return { productId: p.id, name: p.name, stock: p.stock, quantity: 1, barcode: 'auto' };
}

/** Barcodes and labels for the shop's products: see, generate, assign and print them. */
export function BarcodesPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS as string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'products';
  const setTab = (t: Tab) => setParams((p) => { p.set('tab', t); return p; }, { replace: true });
  const summary = useGetBarcodeSummaryQuery();
  const [queue, setQueue] = useState<PrintLine[]>([]);

  const sendToPrint = (lines: PrintLine[]) => {
    setQueue((current) => {
      const have = new Set(current.map((l) => l.productId));
      return [...current, ...lines.filter((l) => !have.has(l.productId))];
    });
    setTab('print');
  };

  const s = summary.data;
  return (
    <>
      <PageHeader
        title="Barcodes & labels"
        description="Manufacturer barcodes come from the catalogue. Add your own where a product has none, then print labels on any sheet or roll. Printing never changes stock."
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Listed products" value={formatNumber(s?.total_products)} icon={<PackageSearch className="h-4 w-4" />} loading={summary.isLoading} />
        <StatCard label="With manufacturer barcode" value={formatNumber(s?.with_manufacturer_barcode)} icon={<Factory className="h-4 w-4" />} loading={summary.isLoading} tone="success" />
        <StatCard label="With shop barcode" value={formatNumber(s?.with_vendor_barcode)} icon={<Store className="h-4 w-4" />} loading={summary.isLoading} />
        <StatCard
          label="Without any barcode"
          value={formatNumber(s?.without_barcode)}
          icon={<AlertTriangle className="h-4 w-4" />}
          loading={summary.isLoading}
          tone={s?.without_barcode ? 'warning' : 'neutral'}
          hint={s?.conflicts ? `${s.conflicts} barcode conflict${s.conflicts === 1 ? '' : 's'}` : undefined}
        />
        <StatCard label="Labels generated" value={formatNumber(s?.labels_generated)} icon={<Tags className="h-4 w-4" />} loading={summary.isLoading} hint={s ? `${formatNumber(s.labels_printed)} confirmed printed` : undefined} />
      </div>
      <Tabs
        label="Barcode sections"
        className="mb-4"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'products', label: 'My product barcodes' },
          { value: 'generate', label: 'Generate barcodes' },
          { value: 'print', label: 'Print barcodes', count: queue.length || undefined },
          { value: 'history', label: 'Print history & settings' },
        ]}
      />
      {tab === 'products' && <ProductsTab onPrint={sendToPrint} />}
      {tab === 'generate' && <GenerateTab missing={s?.without_barcode ?? 0} onPrint={sendToPrint} />}
      {tab === 'print' && <PrintTab lines={queue} onLinesChange={setQueue} />}
      {tab === 'history' && <HistorySettingsTab autoGenerate={s?.auto_generate ?? false} onReprint={(lines) => { setQueue(lines); setTab('print'); }} />}
    </>
  );
}

function ProductsTab({ onPrint }: { onPrint: (lines: PrintLine[]) => void }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ProductStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState>(null);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);
  const [preview, setPreview] = useState<BarcodeProduct | null>(null);
  const [exporting, setExporting] = useState(false);
  const q = useDebounce(search, 300);
  const ordering = sort ? `${sort.direction === 'desc' ? '-' : ''}${sort.key}` : undefined;
  const list = useListBarcodeProductsQuery({ search: q, status, page, pageSize: PAGE_SIZE, ordering });
  useEffect(() => setPage(1), [q, status, ordering]);
  // A scan anywhere on the page finds the product.
  useKeyboardWedge((code) => setSearch(code));

  const rows = list.data?.results;
  const chosen = (rows ?? []).filter((r) => selected.has(r.id));

  const columns: Column<BarcodeProduct>[] = [
    {
      key: 'name',
      header: 'Product',
      sortable: true,
      cell: (p) => (
        <div className="flex min-w-0 items-center gap-2">
          {p.image ? <img src={p.image} alt="" className="h-9 w-9 shrink-0 rounded object-cover" loading="lazy" /> : <div className="h-9 w-9 shrink-0 rounded bg-ink/5" />}
          <div className="min-w-0">
            <p className="truncate font-medium">{p.name}</p>
            <p className="truncate text-xs text-ink-muted">{p.sku}{p.variant ? ` · ${p.variant}` : ''}</p>
          </div>
          {p.conflict && <Badge tone="danger">Conflict</Badge>}
        </div>
      ),
    },
    { key: 'stock', header: 'Stock', align: 'right', sortable: true, hideOnMobile: true, cell: (p) => formatNumber(p.stock) },
    { key: 'mrp', header: 'MRP', align: 'right', hideOnMobile: true, cell: (p) => formatCurrency(p.mrp) },
    { key: 'price', header: 'Price', align: 'right', sortable: true, hideOnMobile: true, cell: (p) => formatCurrency(p.final_price || p.price) },
    {
      key: 'manufacturer',
      header: 'Manufacturer barcode',
      cell: (p) => (p.manufacturer_barcodes[0] ? <Code value={p.manufacturer_barcodes[0].value} label={p.manufacturer_barcodes[0].format_label} /> : <span className="text-ink-subtle">—</span>),
    },
    {
      key: 'vendor',
      header: 'Shop barcode',
      cell: (p) =>
        p.vendor_barcodes[0] ? (
          <Code value={p.vendor_barcodes[0].value} label={`${sourceLabel(p.vendor_barcodes[0])}${p.vendor_barcodes.length > 1 ? ` +${p.vendor_barcodes.length - 1}` : ''}`} />
        ) : (
          <span className="text-ink-subtle">—</span>
        ),
    },
    {
      key: 'preview',
      header: 'Preview',
      hideOnMobile: true,
      cell: (p) =>
        p.print_barcode ? (
          <Button size="sm" variant="ghost" leftIcon={<Barcode className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); setPreview(p); }}>
            View
          </Button>
        ) : null,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (p) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="outline" onClick={() => setOpen(p.id)}>{p.print_barcode ? 'Manage' : 'Add barcode'}</Button>
          <Button size="sm" variant="ghost" aria-label={`Print labels for ${p.name}`} disabled={!p.print_barcode} onClick={() => onPrint([toPrintLine(p)])}>
            <Printer className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  const exportCsv = async () => {
    setExporting(true);
    try {
      saveFile(await downloadBarcodeCsv(status, q), 'product-barcodes.csv');
    } catch (err) {
      toast.error('Export failed', err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <SearchInput value={search} onChange={setSearch} scan placeholder="Name, SKU or barcode" className="w-full sm:w-72" />
        <Select aria-label="Show" value={status} onChange={(e) => setStatus(e.target.value as ProductStatusFilter)} className="w-full sm:w-56">
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <div className="ml-auto flex flex-wrap gap-2">
          {chosen.length > 0 && (
            <Button
              variant="primary"
              leftIcon={<Printer className="h-4 w-4" />}
              onClick={() => {
                const printable = chosen.filter((p) => p.print_barcode);
                if (printable.length < chosen.length) toast.info('Some products skipped', 'Products without a barcode can’t be printed yet.');
                onPrint(printable.map(toPrintLine));
                setSelected(new Set());
              }}
            >
              Print {chosen.length} selected
            </Button>
          )}
          <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} loading={exporting} onClick={exportCsv}>Export CSV</Button>
        </div>
      </div>
      <DataTable
        caption="Products and their barcodes"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.isLoading}
        error={list.error}
        onRetry={list.refetch}
        sort={sort}
        onSortChange={setSort}
        selectable
        selected={selected}
        onSelectedChange={setSelected}
        onRowClick={(r) => setOpen(r.id)}
        empty={<EmptyState icon={<Sparkles className="h-6 w-6" />} title={q || status !== 'all' ? 'No products match' : 'No products yet'} description={q ? 'Try another name, SKU or barcode.' : 'Products you list appear here with their barcodes.'} />}
      />
      {list.data && <Pagination page={page} count={list.data.count} pageSize={PAGE_SIZE} hasNext={Boolean(list.data.next)} onPageChange={setPage} />}
      {open !== null && <ManageBarcodesDialog productId={open} onClose={() => setOpen(null)} />}
      {preview?.print_barcode && <PreviewDialog product={preview} onClose={() => setPreview(null)} />}
    </Card>
  );
}

function Code({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-mono text-sm">{value}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}


function PreviewDialog({ product, onClose }: { product: BarcodeProduct; onClose: () => void }) {
  const codes = [...product.manufacturer_barcodes, ...product.vendor_barcodes];
  return (
    <Dialog open onClose={onClose} title={product.name} description="These are drawn exactly as they print, with the quiet zones kept.">
      <div className="space-y-4">
        {codes.map((c) => (
          <div key={`${c.kind}-${c.id}`} className="flex flex-col items-center gap-1 rounded-md border border-line p-3">
            <BarcodePreview value={c.value} format={c.format} className="h-24 w-auto bg-white" />
            <p className="text-xs text-ink-muted">
              {sourceLabel(c)} · {c.format_label}
              {product.print_barcode?.id === c.id && product.print_barcode.kind === c.kind ? ' · printed on labels' : ''}
            </p>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
