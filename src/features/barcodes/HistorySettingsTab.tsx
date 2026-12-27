import { useState } from 'react';
import { CheckCircle2, History, Printer, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Dialog, Select, Skeleton, Switch } from '@/components/ui';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { formatDateTime, formatNumber } from '@/utils/format';
import {
  useConfirmPrintedMutation,
  useGetBarcodeSettingsQuery,
  useGetPrintHistoryQuery,
  useListPrintHistoryQuery,
  useUpdateBarcodeSettingsMutation,
} from './api';
import type { PrintLine } from './labelPlan';
import type { PrintHistoryRow } from './types';

const PAGE = 10;

export function HistorySettingsTab({ autoGenerate, onReprint }: { autoGenerate: boolean; onReprint: (lines: PrintLine[]) => void }) {
  const toast = useToast();
  const settings = useGetBarcodeSettingsQuery();
  const [update, upd] = useUpdateBarcodeSettingsMutation();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const list = useListPrintHistoryQuery({ page, status: status || undefined, search: q });
  const [open, setOpen] = useState<number | null>(null);
  const [confirm] = useConfirmPrintedMutation();

  const columns: Column<PrintHistoryRow>[] = [
    { key: 'when', header: 'Date', cell: (r) => <span className="whitespace-nowrap">{formatDateTime(r.created_at)}</span> },
    {
      key: 'what',
      header: 'Products',
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate">{r.first_product}{r.products > 1 ? ` +${r.products - 1} more` : ''}</p>
          <p className="truncate font-mono text-xs text-ink-muted">{r.first_barcode}</p>
        </div>
      ),
    },
    { key: 'qty', header: 'Labels', align: 'right', cell: (r) => formatNumber(r.total_labels) },
    { key: 'size', header: 'Label / paper', hideOnMobile: true, cell: (r) => <span className="text-sm">{r.label_size} · {r.paper}</span> },
    { key: 'tpl', header: 'Template', hideOnMobile: true, cell: (r) => r.template_name || '—' },
    { key: 'by', header: 'By', hideOnMobile: true, cell: (r) => r.created_by ?? '—' },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => (r.status === 'printed' ? <Badge tone="success">Printed</Badge> : <Badge tone="neutral">Generated</Badge>),
    },
  ];

  const s = settings.data;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Print history" description="“Generated” means the label file was made; “Printed” means someone confirmed it came out right." />
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Product or barcode" className="w-full sm:w-64" />
          <Select aria-label="Status" className="w-full sm:w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="generated">Generated only</option>
            <option value="printed">Printed</option>
          </Select>
        </div>
        <DataTable
          caption="Label print history"
          columns={columns}
          rows={list.data?.results}
          rowKey={(r) => r.id}
          loading={list.isLoading}
          error={list.error}
          onRetry={list.refetch}
          onRowClick={(r) => setOpen(r.id)}
          empty={<EmptyState icon={<History className="h-6 w-6" />} title="Nothing printed yet" description="Labels you print or download are listed here." />}
        />
        {list.data && <Pagination page={page} count={list.data.count} pageSize={PAGE} hasNext={Boolean(list.data.next)} onPageChange={setPage} />}
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Barcode settings" />
          <div className="space-y-4 p-4">
            {settings.isLoading ? (
              <Skeleton className="h-20" />
            ) : settings.error ? (
              <ErrorState error={settings.error} onRetry={settings.refetch} />
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">Automatically generate barcodes for products without barcodes</p>
                    <p className="text-xs text-ink-muted">New products you add, or add from the catalogue, get a shop barcode if they have none.</p>
                  </div>
                  <Switch
                    label="Automatically generate barcodes"
                    checked={s?.auto_generate ?? autoGenerate}
                    disabled={upd.isLoading}
                    onChange={(v) => update({ auto_generate: v }).unwrap().catch((e) => toast.error('Not saved', e))}
                  />
                </div>
                <div className="flex items-start justify-between gap-3 border-t border-line pt-4">
                  <div>
                    <p className="text-sm font-medium">Remembered sheet position</p>
                    <p className="text-xs text-ink-muted">
                      {s?.next_position ? `The next print on your last sheet starts at label ${s.next_position + 1}.` : 'Prints start at the top-left of a new sheet.'}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" leftIcon={<RotateCcw className="h-4 w-4" />} disabled={!s?.next_position} onClick={() => update({ next_position: 0 }).unwrap().then(() => toast.success('Starts on a new sheet next time'), (e) => toast.error('Not saved', e))}>
                    Reset
                  </Button>
                </div>
                {s && Object.keys(s.default_config).length > 0 && (
                  <div className="flex items-start justify-between gap-3 border-t border-line pt-4">
                    <div>
                      <p className="text-sm font-medium">Default label setup</p>
                      <p className="text-xs text-ink-muted">
                        {String(s.default_config.label_width_mm ?? '')} × {String(s.default_config.label_height_mm ?? '')} mm on {String(s.default_config.paper ?? '')}. Change it from Print barcodes → Make default.
                      </p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => update({ default_config: {} }).unwrap().then(() => toast.success('Default cleared'), (e) => toast.error('Not saved', e))}>
                      Clear
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      </div>

      {open !== null && (
        <HistoryDialog
          id={open}
          onClose={() => setOpen(null)}
          onConfirm={(id) => confirm({ id, remember_position: false }).unwrap().then(() => toast.success('Marked as printed'), (e) => toast.error('Not saved', e))}
          onReprint={(lines) => {
            setOpen(null);
            onReprint(lines);
          }}
        />
      )}
    </div>
  );
}

function HistoryDialog({ id, onClose, onConfirm, onReprint }: { id: number; onClose: () => void; onConfirm: (id: number) => void; onReprint: (lines: PrintLine[]) => void }) {
  const q = useGetPrintHistoryQuery(id);
  const h = q.data;
  const reprint = () => {
    if (!h) return;
    const seen = new Map<number, PrintLine>();
    for (const it of h.items) {
      if (it.product_id == null) continue;
      const line = seen.get(it.product_id);
      if (line) line.quantity += it.quantity;
      else seen.set(it.product_id, { productId: it.product_id, name: it.product_name, stock: 0, quantity: it.quantity, barcode: 'auto' });
    }
    onReprint([...seen.values()]);
  };
  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title="Label print"
      description={h ? `${formatDateTime(h.created_at)}${h.created_by ? ` · ${h.created_by}` : ''}` : undefined}
      footer={
        h ? (
          <>
            {h.status !== 'printed' && <Button variant="outline" leftIcon={<CheckCircle2 className="h-4 w-4" />} onClick={() => onConfirm(h.id)}>Mark as printed</Button>}
            <Button leftIcon={<Printer className="h-4 w-4" />} disabled={!h.items.some((i) => i.product_id != null)} onClick={reprint}>Reprint</Button>
          </>
        ) : undefined
      }
    >
      {q.isLoading ? (
        <Skeleton className="h-40" />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : h ? (
        <div className="space-y-3 text-sm">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Info label="Labels" value={formatNumber(h.total_labels)} />
            <Info label="Pages" value={formatNumber(h.pages)} />
            <Info label="Label size" value={h.label_size} />
            <Info label="Paper" value={h.paper} />
            <Info label="Template" value={h.template_name || '—'} />
            <Info label="File" value={h.output.toUpperCase()} />
            <Info label="Started at label" value={String(h.start_position + 1)} />
            <Info label="Status" value={h.status === 'printed' ? `Printed${h.confirmed_at ? ` ${formatDateTime(h.confirmed_at)}` : ''}` : 'Generated'} />
          </dl>
          <table className="w-full text-left">
            <thead className="text-xs text-ink-muted">
              <tr><th className="py-1">Product</th><th>Barcode</th><th className="text-right">Qty</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {h.items.map((it, i) => (
                <tr key={i}>
                  <td className="py-1.5">{it.product_name}</td>
                  <td className="font-mono text-xs">{it.barcode}</td>
                  <td className="text-right">{formatNumber(it.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-ink-muted">Reprint uses each product's barcode as it is now and your current label setup.</p>
        </div>
      ) : null}
    </Dialog>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-ink/5 px-2 py-1.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
    </div>
  );
}
