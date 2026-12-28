import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Badge, Button, Skeleton } from '@/components/ui';
import { useGetBarcodeProductQuery } from './api';
import { BarcodePreview, ManageBarcodesDialog, sourceLabel } from './BarcodeWidgets';

/** The product form's barcode section: manufacturer barcode (read-only), the shop's own, and a way to change them. */
export function ProductBarcodesPanel({ productId }: { productId: number }) {
  const q = useGetBarcodeProductQuery(productId);
  const [open, setOpen] = useState(false);
  const p = q.data;
  if (q.isLoading) return <Skeleton className="h-24" />;
  if (!p) return <p className="text-sm text-ink-muted">Barcodes can't be loaded right now.</p>;
  const codes = [...p.manufacturer_barcodes, ...p.vendor_barcodes];
  return (
    <div className="rounded-md border border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Barcodes</p>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
          {codes.length ? 'Manage barcodes' : 'Generate or add a barcode'}
        </Button>
      </div>
      {codes.length ? (
        <ul className="flex flex-wrap gap-3">
          {codes.map((c) => (
            <li key={`${c.kind}-${c.id}`} className="flex flex-col items-center gap-1 rounded border border-line p-2">
              <BarcodePreview value={c.value} format={c.format} className="h-12 w-auto bg-white" />
              <span className="flex items-center gap-1 text-xs text-ink-muted">
                {c.kind === 'manufacturer' && <Lock className="h-3 w-3" aria-label="Read-only" />}
                {sourceLabel(c)} · {c.format_label}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">This product has no barcode yet.</p>
      )}
      {p.conflict && <Badge tone="warning" className="mt-2">Barcode conflict: open Manage barcodes</Badge>}
      {open && <ManageBarcodesDialog productId={productId} onClose={() => setOpen(false)} />}
    </div>
  );
}
