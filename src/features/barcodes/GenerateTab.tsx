import { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Sparkles } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Checkbox, Dialog } from '@/components/ui';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { downloadCsv } from '@/utils/csv';
import { formatNumber } from '@/utils/format';
import { useBulkGenerateMutation, useGetBarcodeJobQuery, useListBarcodeProductsQuery } from './api';
import type { PrintLine } from './labelPlan';
import type { BarcodeCode, BarcodeJob, BarcodeProduct } from './types';

const PAGE_SIZE = 20;

type Made = BarcodeCode & { product_id: number; name?: string };

/**
 * Shop barcodes for products without one: Code 128, TNBS + shop number + running number. Never an EAN or UPC, which
 * only the brand owner may issue. The server hands out numbers under a lock, so two people generating at once never
 * get the same one.
 */
export function GenerateTab({ missing, onPrint }: { missing: number; onPrint: (lines: PrintLine[]) => void }) {
  const toast = useToast();
  const [scope, setScope] = useState<'missing' | 'all'>('missing');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [regenerate, setRegenerate] = useState(false);
  const [confirm, setConfirm] = useState<null | { ids?: number[]; all?: boolean }>(null);
  const [made, setMade] = useState<Made[]>([]);
  const [jobId, setJobId] = useState<number | null>(null);
  const q = useDebounce(search, 300);
  const list = useListBarcodeProductsQuery({ search: q, status: scope === 'missing' ? 'missing' : 'all', page, pageSize: PAGE_SIZE });
  const [generate, gen] = useBulkGenerateMutation();
  useEffect(() => setPage(1), [q, scope]);

  const names = useMemo(() => new Map((list.data?.results ?? []).map((p) => [p.id, p])), [list.data]);
  const ids = [...selected].map(Number);
  const selectedHaveGenerated = ids.some((id) => names.get(id)?.has_generated);

  const run = async (target: { ids?: number[]; all?: boolean }) => {
    setConfirm(null);
    try {
      const res = await generate(target.all ? { all_missing: true } : { product_ids: target.ids, regenerate }).unwrap();
      if (res.job) {
        setJobId(res.job.id);
        toast.success('Generating in the background', `${formatNumber(res.job.total)} products. You can keep working.`);
      } else {
        setMade(res.generated.map((g) => ({ ...g, name: g.product_name || names.get(g.product_id)?.name })));
        toast.success(
          res.generated.length ? `${res.generated.length} barcode${res.generated.length === 1 ? '' : 's'} generated` : 'Nothing to generate',
          res.skipped ? `${res.skipped} already had a barcode and were left as they are.` : undefined,
        );
      }
      setSelected(new Set());
    } catch (err) {
      toast.error('Barcodes not generated', err);
    }
  };

  const columns: Column<BarcodeProduct>[] = [
    {
      key: 'name',
      header: 'Product',
      cell: (p) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{p.name}</p>
          <p className="truncate text-xs text-ink-muted">{p.sku}{p.variant ? ` · ${p.variant}` : ''}</p>
        </div>
      ),
    },
    {
      key: 'current',
      header: 'Current barcode',
      cell: (p) =>
        p.lookup_barcode ? (
          <span className="font-mono text-sm">{p.lookup_barcode}</span>
        ) : (
          <Badge tone="warning">None</Badge>
        ),
    },
    { key: 'gen', header: 'Generated', hideOnMobile: true, cell: (p) => (p.has_generated ? <Badge tone="brand">Yes</Badge> : <span className="text-ink-subtle">—</span>) },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Generate shop barcodes" description="Code 128 barcodes that scan on any POS. Every product, and every variant, gets its own number." />
        <div className="flex flex-wrap items-center gap-3 px-4 pb-4">
          <Button leftIcon={<Sparkles className="h-4 w-4" />} disabled={!missing} loading={gen.isLoading && Boolean(confirm?.all)} onClick={() => setConfirm({ all: true })}>
            Generate for all {formatNumber(missing)} without a barcode
          </Button>
          <p className="text-sm text-ink-muted">Products that already have a manufacturer or shop barcode are left as they are.</p>
        </div>
      </Card>

      {jobId !== null && <JobProgress id={jobId} onDone={() => setJobId(null)} />}

      {made.length > 0 && (
        <Card>
          <CardHeader
            title={`${made.length} barcode${made.length === 1 ? '' : 's'} generated`}
            actions={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={() => downloadCsv('generated-barcodes.csv', made, [
                  { header: 'product_id', value: (m) => m.product_id },
                  { header: 'product', value: (m) => m.name ?? '' },
                  { header: 'barcode', value: (m) => m.value },
                  { header: 'format', value: (m) => m.format_label },
                ])}>
                  CSV
                </Button>
                <Button size="sm" leftIcon={<Printer className="h-4 w-4" />} onClick={() => onPrint(made.map((m) => ({ productId: m.product_id, name: m.name ?? m.value, stock: 0, quantity: 1, barcode: 'vendor' })))}>
                  Print labels
                </Button>
              </div>
            }
          />
          <ul className="divide-y divide-line px-4 pb-3 text-sm">
            {made.slice(0, 50).map((m) => (
              <li key={m.id} className="flex justify-between gap-3 py-1.5">
                <span className="truncate">{m.name ?? `Product ${m.product_id}`}</span>
                <span className="font-mono">{m.value}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Find products" className="w-full sm:w-72" />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={scope === 'all'} onChange={(e) => setScope(e.target.checked ? 'all' : 'missing')} /> Show products that already have a barcode
          </label>
          <div className="ml-auto flex items-center gap-3">
            {scope === 'all' && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={regenerate} onChange={(e) => setRegenerate(e.target.checked)} /> Replace generated barcodes
              </label>
            )}
            <Button disabled={!ids.length} loading={gen.isLoading && !confirm?.all} onClick={() => (regenerate && selectedHaveGenerated ? setConfirm({ ids }) : run({ ids }))}>
              Generate for {ids.length || ''} selected
            </Button>
          </div>
        </div>
        <DataTable
          caption="Products to generate barcodes for"
          columns={columns}
          rows={list.data?.results}
          rowKey={(r) => r.id}
          loading={list.isLoading}
          error={list.error}
          onRetry={list.refetch}
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          empty={<EmptyState icon={<Sparkles className="h-6 w-6" />} title={scope === 'missing' ? 'Every product has a barcode' : 'No products match'} />}
        />
        {list.data && <Pagination page={page} count={list.data.count} pageSize={PAGE_SIZE} hasNext={Boolean(list.data.next)} onPageChange={setPage} />}
      </Card>

      {confirm && (
        <Dialog
          open
          size="sm"
          onClose={() => setConfirm(null)}
          title={confirm.all ? 'Generate barcodes?' : 'Replace generated barcodes?'}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button variant={confirm.all ? 'primary' : 'danger'} onClick={() => run(confirm)}>{confirm.all ? 'Generate' : 'Replace them'}</Button>
            </>
          }
        >
          <p className="text-sm">
            {confirm.all
              ? `${formatNumber(missing)} products get a new shop barcode. Products that have one already are not changed.`
              : 'Labels already printed with the old numbers will stop scanning. The old numbers are retired and never reused.'}
          </p>
        </Dialog>
      )}
    </div>
  );
}

function JobProgress({ id, onDone }: { id: number; onDone: () => void }) {
  const [poll, setPoll] = useState(1500);
  const job = useGetBarcodeJobQuery(id, { pollingInterval: poll });
  const j: BarcodeJob | undefined = job.data;
  const finished = j?.status === 'done' || j?.status === 'failed';
  useEffect(() => {
    if (finished) setPoll(0);
  }, [finished]);
  const pct = j && j.total ? Math.round((j.processed / j.total) * 100) : 0;
  return (
    <Card>
      <CardHeader
        title={finished ? (j?.status === 'failed' ? 'Generation stopped' : 'Barcodes generated') : 'Generating barcodes…'}
        description={j ? `${formatNumber(j.succeeded)} generated · ${formatNumber(j.skipped)} skipped · ${formatNumber(j.failed)} failed of ${formatNumber(j.total)}` : undefined}
        actions={finished ? <Button size="sm" variant="ghost" onClick={onDone}>Close</Button> : undefined}
      />
      <div className="px-4 pb-4">
        <div className="h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
        </div>
        {j?.errors?.length ? (
          <ul className="mt-2 list-disc pl-5 text-xs text-red-700">
            {j.errors.slice(0, 10).map((e, i) => <li key={i}>{e.error}</li>)}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}
