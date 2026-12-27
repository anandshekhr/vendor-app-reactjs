import { useEffect, useMemo, useState } from 'react';
import { Printer, RotateCcw, Save, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Checkbox, Dialog, Field, Input, Select } from '@/components/ui';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { errorMessage } from '@/services/api/errors';
import { formatNumber } from '@/utils/format';
import {
  fetchLabels,
  useConfirmPrintedMutation,
  useGetBarcodeSettingsQuery,
  useGetLabelLayoutQuery,
  useGetLabelTemplatesQuery,
  useListBarcodeProductsQuery,
  useSaveLabelTemplateMutation,
  useDeleteLabelTemplateMutation,
  useUpdateBarcodeSettingsMutation,
} from './api';
import { LabelPdfPreview, SheetMap } from './LabelPreview';
import { printPdf, saveFile } from './files';
import {
  LABEL_SIZES,
  PAPERS,
  SHEET_PRESETS,
  applyToAll,
  cleanQuantity,
  isRoll,
  planSheets,
  positionFromRowColumn,
  quantitiesFromStock,
  rowColumnOf,
  toItems,
  totalLabels,
  withDefaults,
  type PrintLine,
} from './labelPlan';
import type { LabelConfig, LabelField, PaperKey } from './types';

const FIELD_LABELS: Record<LabelField, string> = {
  shop_name: 'Shop name',
  shop_logo: 'Shop logo',
  product_name: 'Product name',
  brand: 'Brand',
  sku: 'SKU',
  variant: 'Variant',
  size: 'Size / unit',
  mrp: 'MRP',
  price: 'Selling price',
  barcode_text: 'Barcode number',
  mfg_date: 'Mfg date',
  expiry_date: 'Expiry date',
  batch: 'Batch no.',
  custom_text: 'Custom text',
};

type Output = 'pdf' | 'png' | 'svg';

/** What decides where labels go; the PDF preview waits a moment after the last change. */
function layoutKey(config: LabelConfig, lines: PrintLine[]) {
  return JSON.stringify({ config, items: toItems(lines) });
}

export function PrintTab({ lines, onLinesChange }: { lines: PrintLine[]; onLinesChange: (lines: PrintLine[]) => void }) {
  const toast = useToast();
  const templates = useGetLabelTemplatesQuery();
  const settings = useGetBarcodeSettingsQuery();
  const [config, setConfig] = useState<LabelConfig | null>(null);
  const [allQty, setAllQty] = useState('1');
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Output | 'print' | null>(null);
  const [lastJob, setLastJob] = useState<{ id: number; labels: number } | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [confirmPrinted, confirmState] = useConfirmPrintedMutation();
  const [updateSettings] = useUpdateBarcodeSettingsMutation();

  // Start from the shop's saved defaults once they arrive.
  useEffect(() => {
    if (config || !settings.data) return;
    setConfig(withDefaults(settings.data.default_config));
  }, [settings.data, config]);

  const cfg = config ?? withDefaults(null);
  const set = (patch: Partial<LabelConfig>) => setConfig((c) => ({ ...(c ?? withDefaults(null)), ...patch }));
  const items = toItems(lines);
  const total = totalLabels(lines);

  // Grid without items: capacity and slot positions for the sheet map, valid even before any product is chosen.
  const gridCfg = useDebounce({ ...cfg, start_position: 0 }, 250);
  const layoutQ = useGetLabelLayoutQuery({ config: gridCfg });
  const layout = layoutQ.data;
  const capacity = layout?.capacity ?? 0;
  const plan = planSheets(total, cfg.start_position, capacity);

  // A remembered position applies to the same kind of sheet only.
  const remembered = settings.data && layout && settings.data.sheet_signature === layout.sheet_signature ? settings.data.next_position : 0;
  const [appliedRemembered, setAppliedRemembered] = useState('');
  useEffect(() => {
    if (!layout || !settings.data || layout.roll) return;
    if (appliedRemembered === layout.sheet_signature) return;
    setAppliedRemembered(layout.sheet_signature);
    if (remembered > 0 && remembered < layout.capacity) set({ start_position: remembered });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout?.sheet_signature, settings.data]);

  // Keep the start inside the sheet when the grid shrinks.
  useEffect(() => {
    if (capacity && cfg.start_position >= capacity) set({ start_position: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capacity]);

  // Live preview: the same PDF the print button sends, without a history entry.
  const key = useDebounce(layoutKey(cfg, lines), 450);
  useEffect(() => {
    const { config: c, items: its } = JSON.parse(key) as { config: LabelConfig; items: ReturnType<typeof toItems> };
    if (!its.length) {
      setPdf(null);
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    setPreviewing(true);
    fetchLabels('preview', { config: c, items: its })
      .then((f) => {
        if (cancelled) return;
        setPdf(f.blob);
        setPreviewError(null);
      })
      .catch((err) => !cancelled && setPreviewError(errorMessage(err)))
      .finally(() => !cancelled && setPreviewing(false));
    return () => {
      cancelled = true;
    };
  }, [key]);

  const templateName = useMemo(() => {
    const own = templates.data?.templates.find((t) => t.config.template === cfg.template && JSON.stringify(t.config.fields) === JSON.stringify(cfg.fields));
    return own?.name ?? templates.data?.system.find((t) => t.key === cfg.template)?.name ?? cfg.template;
  }, [templates.data, cfg.template, cfg.fields]);

  const render = async (output: Output, print = false) => {
    if (!items.length) return;
    setBusy(print ? 'print' : output);
    try {
      const file = await fetchLabels('render', { config: cfg, items, output, template_name: templateName });
      if (print) printPdf(file.blob);
      else saveFile(file.blob, file.filename);
      if (file.jobId) setLastJob({ id: file.jobId, labels: file.labels });
      if (file.warnings.length) toast.warning(file.warnings[0], file.warnings.slice(1).join(' '));
    } catch (err) {
      toast.error('Labels not made', err);
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!lastJob) return;
    try {
      const r = await confirmPrinted({ id: lastJob.id }).unwrap();
      toast.success('Marked as printed', r.next_position ? `Next time this sheet starts at label ${r.next_position + 1}.` : undefined);
      setLastJob(null);
      set({ start_position: layout?.roll ? 0 : r.next_position });
      setAppliedRemembered(r.sheet_signature);
    } catch (err) {
      toast.error('Not saved', err);
    }
  };

  const fields: LabelField[] = cfg.fields ?? (templates.data?.system.find((t) => t.key === cfg.template)?.config.fields as LabelField[] | undefined) ?? [];
  const toggleField = (f: LabelField) => set({ fields: fields.includes(f) ? fields.filter((x) => x !== f) : [...fields, f] });
  const rc = rowColumnOf(cfg.start_position, layout?.columns ?? 1);
  const roll = isRoll(cfg.paper);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <QuantitiesCard lines={lines} onLinesChange={onLinesChange} allQty={allQty} setAllQty={setAllQty} total={total} />

        <Card>
          <CardHeader
            title="Label setup"
            actions={
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" leftIcon={<Save className="h-4 w-4" />} onClick={() => setSaveOpen(true)}>Save as template</Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updateSettings({ default_config: { ...cfg, start_position: 0 } }).unwrap().then(() => toast.success('Saved as your default'), (e) => toast.error('Not saved', e))}
                >
                  Make default
                </Button>
              </div>
            }
          />
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <Field label="Template">
              <Select
                value={cfg.template}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith('own:')) {
                    const t = templates.data?.templates.find((x) => String(x.id) === v.slice(4));
                    if (t) setConfig(withDefaults({ ...cfg, ...t.config, start_position: cfg.start_position }));
                  } else {
                    const t = templates.data?.system.find((x) => x.key === v);
                    set({ template: v, fields: null, font_size: t?.config.font_size ?? cfg.font_size });
                  }
                }}
              >
                {templates.data?.system.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
                {templates.data?.templates.length ? (
                  <optgroup label="Your templates">
                    {templates.data.templates.map((t) => <option key={t.id} value={`own:${t.id}`}>{t.name}</option>)}
                  </optgroup>
                ) : null}
              </Select>
            </Field>
            <Field label="Sticker sheet" hint="Fills in size, margins and spacing for common sheets.">
              <Select
                value=""
                onChange={(e) => {
                  const p = SHEET_PRESETS[Number(e.target.value)];
                  if (p) set({ ...p.config, start_position: 0 });
                }}
              >
                <option value="">Choose a sheet…</option>
                {SHEET_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label="Paper">
              <Select value={cfg.paper} onChange={(e) => set({ paper: e.target.value as PaperKey, start_position: 0, ...(isRoll(e.target.value as PaperKey) ? { margin_top_mm: 2, margin_bottom_mm: 2, margin_left_mm: 2, margin_right_mm: 2, gap_y_mm: 0 } : {}) })}>
                {PAPERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </Field>
            {!roll && (
              <Field label="Orientation">
                <Select value={cfg.orientation} onChange={(e) => set({ orientation: e.target.value as LabelConfig['orientation'], start_position: 0 })}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </Select>
              </Field>
            )}
            {(cfg.paper === 'CUSTOM' || cfg.paper === 'ROLL') && (
              <>
                <Num label={cfg.paper === 'ROLL' ? 'Roll width (mm)' : 'Paper width (mm)'} value={cfg.paper_width_mm} onChange={(v) => set({ paper_width_mm: v })} />
                {cfg.paper === 'CUSTOM' && <Num label="Paper height (mm)" value={cfg.paper_height_mm} onChange={(v) => set({ paper_height_mm: v })} />}
              </>
            )}
            <Field label="Label size">
              <Select
                value={LABEL_SIZES.some(([w, h]) => w === cfg.label_width_mm && h === cfg.label_height_mm) ? `${cfg.label_width_mm}x${cfg.label_height_mm}` : 'custom'}
                onChange={(e) => {
                  if (e.target.value === 'custom') return;
                  const [w, h] = e.target.value.split('x').map(Number);
                  set({ label_width_mm: w, label_height_mm: h, start_position: 0 });
                }}
              >
                {LABEL_SIZES.map(([w, h]) => <option key={`${w}x${h}`} value={`${w}x${h}`}>{w} × {h} mm</option>)}
                <option value="custom">Custom</option>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Num label="Width (mm)" value={cfg.label_width_mm} onChange={(v) => set({ label_width_mm: v })} />
              <Num label="Height (mm)" value={cfg.label_height_mm} onChange={(v) => set({ label_height_mm: v })} />
            </div>
          </div>
          <details className="border-t border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">Margins, spacing and grid</summary>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label="Top" value={cfg.margin_top_mm} onChange={(v) => set({ margin_top_mm: v })} />
              <Num label="Bottom" value={cfg.margin_bottom_mm} onChange={(v) => set({ margin_bottom_mm: v })} />
              <Num label="Left" value={cfg.margin_left_mm} onChange={(v) => set({ margin_left_mm: v })} />
              <Num label="Right" value={cfg.margin_right_mm} onChange={(v) => set({ margin_right_mm: v })} />
              <Num label="Gap across" value={cfg.gap_x_mm} onChange={(v) => set({ gap_x_mm: v })} />
              <Num label="Gap down" value={cfg.gap_y_mm} onChange={(v) => set({ gap_y_mm: v })} />
              <Num label="Columns (0 = fit)" value={cfg.columns} step={1} onChange={(v) => set({ columns: Math.floor(v), start_position: 0 })} />
              {!roll && <Num label="Rows (0 = fit)" value={cfg.rows} step={1} onChange={(v) => set({ rows: Math.floor(v), start_position: 0 })} />}
            </div>
            <p className="mt-2 text-xs text-ink-muted">All in millimetres. Labels fill from the top-left corner and are never stretched.</p>
          </details>
          <details className="border-t border-line px-4 py-3" open>
            <summary className="cursor-pointer text-sm font-medium">What goes on the label</summary>
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
              {(templates.data?.fields ?? (Object.keys(FIELD_LABELS) as LabelField[])).map((f) => (
                <label key={f} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={fields.includes(f)} onChange={() => toggleField(f)} /> {FIELD_LABELS[f] ?? f}
                </label>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {fields.includes('mfg_date') && <Field label="Mfg date"><Input type="date" value={cfg.mfg_date} onChange={(e) => set({ mfg_date: e.target.value })} /></Field>}
              {fields.includes('expiry_date') && <Field label="Expiry date"><Input type="date" value={cfg.expiry_date} onChange={(e) => set({ expiry_date: e.target.value })} /></Field>}
              {fields.includes('batch') && <Field label="Batch no."><Input value={cfg.batch} maxLength={40} onChange={(e) => set({ batch: e.target.value })} /></Field>}
              {fields.includes('custom_text') && <Field label="Custom text"><Input value={cfg.custom_text} maxLength={80} onChange={(e) => set({ custom_text: e.target.value })} /></Field>}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label="Text size (pt)" value={cfg.font_size} step={0.5} onChange={(v) => set({ font_size: v })} />
              <Num label="Bar height (mm, 0 = fill)" value={cfg.barcode_height_mm} onChange={(v) => set({ barcode_height_mm: v })} />
              <Field label="Printer">
                <Select value={String(cfg.dpi)} onChange={(e) => set({ dpi: Number(e.target.value) as LabelConfig['dpi'] })}>
                  <option value="0">Office / laser</option>
                  <option value="203">Thermal 203 dpi</option>
                  <option value="300">Thermal 300 dpi</option>
                </Select>
              </Field>
              <div className="flex flex-col justify-end gap-1.5 pb-1 text-sm">
                <label className="flex items-center gap-2"><Checkbox checked={cfg.border} onChange={(e) => set({ border: e.target.checked })} /> Border</label>
                <label className="flex items-center gap-2"><Checkbox checked={cfg.cut_guides} onChange={(e) => set({ cut_guides: e.target.checked })} /> Cut guides</label>
              </div>
            </div>
          </details>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Start printing from" description={roll ? 'Rolls always start at the next label.' : 'For a sheet that already has some labels used. Applies to the first sheet only.'} />
          <div className="grid gap-4 p-4 md:grid-cols-[auto_minmax(0,1fr)]">
            {layout && !roll && <SheetMap layout={layout} start={cfg.start_position} printing={total} onStart={(i) => set({ start_position: i })} />}
            <div className="space-y-3">
              {!roll && layout && (
                <div className="grid grid-cols-3 gap-2">
                  <Num label="Labels used" value={cfg.start_position} step={1} onChange={(v) => set({ start_position: Math.min(Math.max(0, Math.floor(v)), Math.max(0, capacity - 1)) })} />
                  <Num label="Row" value={rc.row} step={1} onChange={(v) => set({ start_position: Math.min(positionFromRowColumn(v, rc.column, layout.columns), capacity - 1) })} />
                  <Num label="Column" value={rc.column} step={1} onChange={(v) => set({ start_position: Math.min(positionFromRowColumn(rc.row, v, layout.columns), capacity - 1) })} />
                </div>
              )}
              {layoutQ.error ? (
                <p className="text-sm text-red-700">{errorMessage(layoutQ.error)}</p>
              ) : (
                <dl className="grid grid-cols-3 gap-2 text-sm sm:grid-cols-5">
                  <Stat label={roll ? 'Per row' : 'Per sheet'} value={capacity} />
                  <Stat label="Used" value={plan.used} />
                  <Stat label="Printing" value={total} />
                  <Stat label="Left on last" value={total ? plan.remaining : '—'} />
                  <Stat label={roll ? 'Rows' : 'Sheets'} value={plan.sheets} />
                </dl>
              )}
              {layout && <p className="text-xs text-ink-muted">{layout.columns} × {layout.rows} labels of {layout.label_size} on {layout.paper}. {!roll && cfg.start_position > 0 && `Starts at row ${rc.row}, column ${rc.column} (label ${cfg.start_position + 1}).`}</p>}
              {!roll && (cfg.start_position > 0 || remembered > 0) && (
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<RotateCcw className="h-4 w-4" />}
                  onClick={() => {
                    set({ start_position: 0 });
                    if (remembered) void updateSettings({ next_position: 0 });
                  }}
                >
                  Start from the top-left (new sheet)
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Preview"
            description="Exactly what prints: the same file as the download."
            actions={
              <div className="flex flex-wrap gap-2">
                <Button leftIcon={<Printer className="h-4 w-4" />} disabled={!items.length} loading={busy === 'print'} onClick={() => render('pdf', true)}>Print</Button>
                <Select aria-label="Download as" className="w-auto" value="" disabled={!items.length || busy !== null} onChange={(e) => e.target.value && render(e.target.value as Output)}>
                  <option value="">Download…</option>
                  <option value="pdf">PDF</option>
                  <option value="png">PNG ({cfg.dpi || 300} dpi)</option>
                  <option value="svg">SVG</option>
                </Select>
              </div>
            }
          />
          <div className="p-4">
            {layout?.warnings.length ? (
              <ul className="mb-3 space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                {layout.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            ) : null}
            <LabelPdfPreview pdf={pdf} loading={previewing} error={previewError} />
            <p className="mt-2 text-xs text-ink-muted">In the print dialog choose “Actual size” (100%), not “Fit to page”, so labels line up with the sheet.</p>
          </div>
        </Card>
      </div>

      {lastJob && (
        <Dialog
          open
          size="sm"
          onClose={() => setLastJob(null)}
          title="Did the labels print correctly?"
          footer={
            <>
              <Button variant="outline" onClick={() => setLastJob(null)}>Not yet</Button>
              <Button loading={confirmState.isLoading} onClick={confirm}>Yes, mark as printed</Button>
            </>
          }
        >
          <p className="text-sm">
            {formatNumber(lastJob.labels)} labels were generated. Marking them printed records it in your history{!roll && ' and remembers where this sheet continues next time'}.
          </p>
        </Dialog>
      )}
      {saveOpen && <SaveTemplateDialog config={cfg} onClose={() => setSaveOpen(false)} />}
    </div>
  );
}

function QuantitiesCard({ lines: given, onLinesChange, allQty, setAllQty, total }: { lines: PrintLine[]; onLinesChange: (l: PrintLine[]) => void; allQty: string; setAllQty: (v: string) => void; total: number }) {
  // Current stock and names from the server (lines from Generate or a reprint don't carry them).
  const ids = useMemo(() => given.slice(0, 200).map((l) => l.productId).sort((a, b) => a - b), [given]);
  const live = useListBarcodeProductsQuery({ ids, pageSize: 200 }, { skip: !ids.length });
  const lines = useMemo(() => {
    const byId = new Map((live.data?.results ?? []).map((p) => [p.id, p]));
    return given.map((l) => {
      const p = byId.get(l.productId);
      return p ? { ...l, stock: p.stock, name: p.name } : l;
    });
  }, [given, live.data]);
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const found = useListBarcodeProductsQuery({ search: q, page: 1, pageSize: 8 }, { skip: q.trim().length < 2 });
  const add = (id: number, name: string, stock: number) => {
    if (!lines.some((l) => l.productId === id)) onLinesChange([...lines, { productId: id, name, stock, quantity: 1, barcode: 'auto' }]);
    setSearch('');
  };
  // A scanned barcode that matches exactly one product is added straight away.
  useEffect(() => {
    const r = found.data?.results;
    if (r && r.length === 1 && r[0].lookup_barcode === q.trim() && r[0].print_barcode) add(r[0].id, r[0].name, r[0].stock);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found.data]);
  const update = (id: number, patch: Partial<PrintLine>) => onLinesChange(lines.map((l) => (l.productId === id ? { ...l, ...patch } : l)));

  return (
    <Card>
      <CardHeader title="Products and quantities" description="One label each by default. Printing labels never changes stock." actions={<Badge tone="brand">{formatNumber(total)} labels</Badge>} />
      <div className="relative border-b border-line p-3">
        <SearchInput value={search} onChange={setSearch} scan placeholder="Add a product: name, SKU or scan" />
        {q.trim().length >= 2 && found.data && (
          <ul className="absolute inset-x-3 top-full z-10 mt-1 max-h-72 overflow-auto rounded-md border border-line bg-surface shadow-pop">
            {found.data.results.length === 0 && <li className="p-3 text-sm text-ink-muted">No products match.</li>}
            {found.data.results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={!p.print_barcode}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-ink/5 disabled:opacity-50"
                  onClick={() => add(p.id, p.name, p.stock)}
                >
                  <span className="truncate">{p.name}{p.variant ? ` · ${p.variant}` : ''}</span>
                  <span className="shrink-0 font-mono text-xs">{p.print_barcode?.value ?? 'no barcode'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {lines.length === 0 ? (
        <EmptyState title="No products yet" description="Add products here, or pick them on the My product barcodes tab and choose Print." />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
            <Field label="Quantity for all" className="w-32">
              <Input type="number" min={0} inputMode="numeric" value={allQty} onChange={(e) => setAllQty(e.target.value)} />
            </Field>
            <Button variant="outline" onClick={() => onLinesChange(applyToAll(lines, Number(allQty)))}>Apply to all</Button>
            <Button variant="outline" onClick={() => onLinesChange(quantitiesFromStock(lines))}>Use stock quantity</Button>
            <Button variant="ghost" className="ml-auto" onClick={() => onLinesChange([])}>Clear</Button>
          </div>
          <ul className="divide-y divide-line">
            {lines.map((l) => (
              <li key={l.productId} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.name}</p>
                  <p className="text-xs text-ink-muted">In stock: {formatNumber(l.stock)}</p>
                </div>
                <Select aria-label={`Barcode for ${l.name}`} className="w-40" value={l.barcode} onChange={(e) => update(l.productId, { barcode: e.target.value as PrintLine['barcode'] })}>
                  <option value="auto">Preferred barcode</option>
                  <option value="manufacturer">Manufacturer</option>
                  <option value="vendor">Shop barcode</option>
                </Select>
                <Input
                  aria-label={`Labels for ${l.name}`}
                  type="number"
                  min={0}
                  max={5000}
                  inputMode="numeric"
                  className="w-20 text-right"
                  value={l.quantity}
                  onChange={(e) => update(l.productId, { quantity: cleanQuantity(e.target.value) })}
                />
                <Button size="icon" variant="ghost" aria-label={`Remove ${l.name}`} onClick={() => onLinesChange(lines.filter((x) => x.productId !== l.productId))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function SaveTemplateDialog({ config, onClose }: { config: LabelConfig; onClose: () => void }) {
  const toast = useToast();
  const templates = useGetLabelTemplatesQuery();
  const [name, setName] = useState('');
  const [save, s] = useSaveLabelTemplateMutation();
  const [remove] = useDeleteLabelTemplateMutation();
  const submit = async () => {
    try {
      const { start_position: _ignored, mfg_date: _m, expiry_date: _e, batch: _b, ...keep } = config;
      await save({ name: name.trim(), config: keep }).unwrap();
      toast.success('Template saved', name.trim());
      onClose();
    } catch (err) {
      toast.error('Template not saved', err);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Save as template"
      description="Keeps the paper, label size, layout and fields so you can pick them again."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!name.trim()} loading={s.isLoading} onClick={submit}>Save</Button>
        </>
      }
    >
      <Field label="Template name">
        <Input value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} placeholder="e.g. Shelf price labels" />
      </Field>
      {templates.data?.templates.length ? (
        <div className="mt-4">
          <p className="mb-1 text-sm font-medium">Your templates</p>
          <ul className="divide-y divide-line rounded-md border border-line">
            {templates.data.templates.map((t) => (
              <li key={t.id} className="flex items-center justify-between px-3 py-1.5 text-sm">
                {t.name}
                <Button size="sm" variant="ghost" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => remove(t.id).unwrap().catch((e) => toast.error('Not deleted', e))}>Delete</Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Dialog>
  );
}

function Num({ label, value, onChange, step = 0.5 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <Field label={label}>
      <Input
        type="number"
        inputMode="decimal"
        step={step}
        min={0}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n) && n >= 0) onChange(n);
        }}
      />
    </Field>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md bg-ink/5 px-2 py-1.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="font-semibold tabular">{typeof value === 'number' ? formatNumber(value) : value}</dd>
    </div>
  );
}

