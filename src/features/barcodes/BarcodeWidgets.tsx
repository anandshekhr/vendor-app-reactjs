import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Lock, RefreshCw, Sparkles, Star, Trash2, XCircle } from 'lucide-react';
import { Badge, Button, Dialog, Field, Input, Select, Skeleton, Spinner } from '@/components/ui';
import { ErrorState } from '@/components/feedback/ErrorState';
import { CameraScanButton } from '@/features/scanner/CameraScanButton';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { normalizeBarcode } from '@/services/scanner/dedupe';
import type { ApiError } from '@/services/api/errors';
import {
  useAssignBarcodeMutation,
  useGenerateBarcodeMutation,
  useGetBarcodeProductQuery,
  useGetBarcodeSvgQuery,
  useMakeVendorBarcodePrimaryMutation,
  useRemoveVendorBarcodeMutation,
  useSetBarcodePreferenceMutation,
  useValidateBarcodeMutation,
} from './api';
import { BARCODE_FORMATS, type BarcodeCode, type BarcodeValidation } from './types';

/** The barcode drawn by the server, as an image (no markup from the response reaches the page). */
export function BarcodePreview({ value, format, className }: { value: string; format?: string; className?: string }) {
  const q = useGetBarcodeSvgQuery({ value, format });
  if (q.isLoading) return <Skeleton className="h-16 w-40" />;
  if (q.error || !q.data) return <p className="text-xs text-red-600">{(q.error as ApiError | undefined)?.message ?? 'No preview.'}</p>;
  return <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(q.data.svg)}`} alt={`Barcode ${value}`} className={className ?? 'h-20 w-auto bg-white'} />;
}

export function sourceLabel(code: BarcodeCode): string {
  if (code.kind === 'manufacturer') return 'Manufacturer';
  return code.source === 'generated' ? 'Generated' : code.source === 'legacy' ? 'Shop (earlier)' : 'Shop';
}

/**
 * Store-specific barcode entry: typing, a USB/Bluetooth scanner (it types into the focused box) or the camera.
 * The server checks the format, the check digit and that no other product in the shop uses it.
 */
export function BarcodeEntry({ productId, value, format, onChange, onResult, autoFocus }: {
  productId?: number;
  value: string;
  format: string;
  onChange: (value: string, format: string) => void;
  onResult?: (r: BarcodeValidation | null) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [validate] = useValidateBarcodeMutation();
  const [result, setResult] = useState<BarcodeValidation | null>(null);
  const [checking, setChecking] = useState(false);
  const key = useDebounce(`${value}\u0000${format}`, 300);
  const seq = useRef(0);

  useEffect(() => {
    const [v, f] = key.split('\u0000');
    if (!v.trim()) {
      setResult(null);
      onResult?.(null);
      return;
    }
    const n = ++seq.current;
    setChecking(true);
    validate({ value: v, format: f || undefined, product_id: productId })
      .unwrap()
      .then((r) => {
        if (n !== seq.current) return;
        setResult(r);
        onResult?.(r);
      })
      .catch(() => undefined)
      .finally(() => n === seq.current && setChecking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, productId]);

  const current = result && result.value === normalizeBarcode(value) ? result : null;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">Barcode</label>
      <div className="flex gap-2">
        <Input
          id={id}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
          placeholder="Scan or type"
          value={value}
          data-scanner-input="true"
          onChange={(e) => onChange(e.target.value, format)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
        <Select aria-label="Barcode format" value={format} onChange={(e) => onChange(value, e.target.value)} className="w-36">
          <option value="">Detect</option>
          {BARCODE_FORMATS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </Select>
        <CameraScanButton iconOnly onScan={(code, type) => onChange(normalizeBarcode(code), BARCODE_FORMATS.some((f) => f.value === type) ? type : '')} />
      </div>
      <p className="min-h-[1rem] text-xs" aria-live="polite">
        {!value.trim() ? (
          <span className="text-ink-subtle">Leading zeros are kept.</span>
        ) : checking || !current ? (
          <span className="inline-flex items-center gap-1 text-ink-muted"><Spinner className="h-3 w-3" /> Checking…</span>
        ) : !current.valid ? (
          <span className="inline-flex items-center gap-1 text-red-600"><XCircle className="h-3.5 w-3.5" /> {current.error}</span>
        ) : current.conflict ? (
          <span className="inline-flex items-center gap-1 text-red-600"><XCircle className="h-3.5 w-3.5" /> {current.conflict.message}</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Valid {current.format_label}</span>
        )}
      </p>
    </div>
  );
}

/** Everything about one product's barcodes: manufacturer (read-only), the shop's own, generating and print choice. */
export function ManageBarcodesDialog({ productId, onClose }: { productId: number; onClose: () => void }) {
  const toast = useToast();
  const q = useGetBarcodeProductQuery(productId);
  const [generate, gen] = useGenerateBarcodeMutation();
  const [assign, asg] = useAssignBarcodeMutation();
  const [remove] = useRemoveVendorBarcodeMutation();
  const [makePrimary] = useMakeVendorBarcodePrimaryMutation();
  const [setPreference] = useSetBarcodePreferenceMutation();
  const [value, setValue] = useState('');
  const [format, setFormat] = useState('');
  const [check, setCheck] = useState<BarcodeValidation | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'regenerate' | 'extra' | 'remove'; message: string; codeId?: number } | null>(null);
  const p = q.data;

  const runGenerate = async (opts: { regenerate?: boolean; confirm?: boolean } = {}) => {
    try {
      const code = await generate({ productId, ...opts }).unwrap();
      toast.success('Barcode generated', code.value);
      setConfirm(null);
    } catch (err) {
      const e = err as ApiError & { raw?: { needs_confirmation?: boolean; detail?: string } };
      if (e.status === 409) {
        setConfirm({ kind: p?.has_generated ? 'regenerate' : 'extra', message: e.message });
      } else toast.error('Could not generate', err);
    }
  };

  const runAssign = async () => {
    try {
      await assign({ productId, value: normalizeBarcode(value), format: format || undefined }).unwrap();
      toast.success('Barcode saved', 'It scans to this product from now on.');
      setValue('');
      setFormat('');
    } catch (err) {
      toast.error('Barcode not saved', err);
    }
  };

  const doConfirm = async () => {
    if (!confirm) return;
    if (confirm.kind === 'remove' && confirm.codeId) {
      try {
        await remove(confirm.codeId).unwrap();
        toast.success('Barcode removed');
      } catch (err) {
        toast.error('Could not remove', err);
      }
      setConfirm(null);
      return;
    }
    await runGenerate(confirm.kind === 'regenerate' ? { regenerate: true } : { confirm: true });
  };

  return (
    <Dialog open onClose={onClose} size="lg" title={p?.name ?? 'Barcodes'} description={p ? `SKU ${p.sku}${p.variant ? ` · ${p.variant}` : ''}` : undefined}>
      {q.isLoading ? (
        <Skeleton className="h-48" />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : p ? (
        <div className="space-y-5">
          {p.conflict && (
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              One of this product's shop barcodes is now the manufacturer barcode of another product you sell. Scans find the other product first: remove or replace this shop barcode.
            </p>
          )}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Lock className="h-3.5 w-3.5" /> Manufacturer barcode</h3>
            {p.manufacturer_barcodes.length ? (
              <ul className="space-y-2">
                {p.manufacturer_barcodes.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-md border border-line p-2">
                    <BarcodePreview value={b.value} format={b.format} className="h-14 w-auto bg-white" />
                    <span className="font-mono text-sm">{b.value}</span>
                    <Badge>{b.format_label}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{p.master_product_id ? 'The catalogue has no manufacturer barcode for this product yet. When it gets one, it appears here and scans too.' : 'Your own product (not from the catalogue): use a shop barcode.'}</p>
            )}
            <p className="mt-1 text-xs text-ink-subtle">Kept by TheNearByShop for every shop selling this product. You can't change it here.</p>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Your shop's barcodes</h3>
            {p.vendor_barcodes.length ? (
              <ul className="space-y-2">
                {p.vendor_barcodes.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-md border border-line p-2">
                    <BarcodePreview value={b.value} format={b.format} className="h-14 w-auto bg-white" />
                    <span className="font-mono text-sm">{b.value}</span>
                    <Badge tone={b.source === 'generated' ? 'brand' : 'neutral'}>{sourceLabel(b)}</Badge>
                    {b.is_primary && p.vendor_barcodes.length > 1 && <Badge tone="success">Primary</Badge>}
                    <span className="ml-auto flex gap-1">
                      {!b.is_primary && <Button size="sm" variant="ghost" leftIcon={<Star className="h-3.5 w-3.5" />} onClick={() => makePrimary(b.id)}>Primary</Button>}
                      <Button size="sm" variant="ghost" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirm({ kind: 'remove', codeId: b.id, message: `Labels with ${b.value} will stop scanning to this product. Remove it?` })}>
                        Remove
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">None yet.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" leftIcon={p.has_generated ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />} loading={gen.isLoading} onClick={() => runGenerate()}>
                {p.has_generated ? 'Regenerate barcode' : 'Generate barcode'}
              </Button>
            </div>
            <div className="mt-4 rounded-md border border-line p-3">
              <p className="mb-2 text-sm font-medium">Add a store-specific barcode</p>
              <BarcodeEntry productId={productId} value={value} format={format} onResult={setCheck} onChange={(v, f) => { setValue(v); setFormat(f); }} />
              <Button className="mt-2" size="sm" disabled={!check?.valid || Boolean(check.conflict)} loading={asg.isLoading} onClick={runAssign}>Save barcode</Button>
            </div>
          </section>

          {p.manufacturer_barcodes.length > 0 && p.vendor_barcodes.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Print on labels</h3>
              <Field label="Barcode for labels" hint="Both barcodes scan to this product; this only decides which one is printed.">
                <Select value={p.preference} onChange={(e) => setPreference({ productId, preferred: e.target.value as 'manufacturer' | 'vendor' })}>
                  <option value="manufacturer">Manufacturer barcode ({p.manufacturer_barcodes[0].value})</option>
                  <option value="vendor">Shop barcode ({p.vendor_barcodes[0].value})</option>
                </Select>
              </Field>
            </section>
          )}
        </div>
      ) : null}
      {confirm && (
        <Dialog
          open
          size="sm"
          onClose={() => setConfirm(null)}
          title={confirm.kind === 'remove' ? 'Remove barcode?' : confirm.kind === 'regenerate' ? 'Replace the generated barcode?' : 'Generate another barcode?'}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button variant={confirm.kind === 'extra' ? 'primary' : 'danger'} loading={gen.isLoading} onClick={doConfirm}>
                {confirm.kind === 'remove' ? 'Remove' : confirm.kind === 'regenerate' ? 'Replace it' : 'Generate'}
              </Button>
            </>
          }
        >
          <p className="text-sm">{confirm.message}</p>
          {confirm.kind === 'regenerate' && <p className="mt-2 text-sm text-ink-muted">The old number is retired for good and never given to another product.</p>}
        </Dialog>
      )}
    </Dialog>
  );
}
