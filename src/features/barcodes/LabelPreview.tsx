import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { Button, Spinner } from '@/components/ui';
import type { PDFDocumentProxy } from '@/features/printing/pdf';
import { cn } from '@/utils/cn';
import type { LabelLayout } from './types';

/** 0 = fit the width; the rest are multiples of the paper's real size. */
const ZOOMS = [0, 1, 1.5, 2, 3];

/**
 * The label PDF from the server, drawn with pdf.js: the preview is the very file that downloads and prints.
 * "100%" shows it at its real size on a screen with a standard pixel density.
 */
export function LabelPdfPreview({ pdf, loading, error }: { pdf: Blob | null; loading: boolean; error: string | null }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!pdf) {
      setDoc(null);
      return;
    }
    let cancelled = false;
    let close: (() => void) | null = null;
    (async () => {
      const { openPdf } = await import('@/features/printing/pdf');
      const opened = await openPdf(await pdf.arrayBuffer());
      close = opened.close;
      if (cancelled) close();
      else {
        setDoc(opened.doc);
        setPage((p) => Math.min(p, opened.doc.numPages));
      }
    })().catch(() => !cancelled && setDoc(null));
    return () => {
      cancelled = true;
      close?.();
    };
  }, [pdf]);

  const draw = useCallback(async () => {
    if (!doc || !canvas.current || !frame.current) return;
    try {
      const p = await doc.getPage(Math.min(page, doc.numPages));
      const base = p.getViewport({ scale: 1 }); // PDF points: 1 pt = 1/72 in
      const actual = 96 / 72;
      const fit = Math.min(Math.max(frame.current.clientWidth - 24, 160) / base.width, actual * 1.5);
      const scale = ZOOMS[zoom] === 0 ? fit : actual * ZOOMS[zoom];
      const viewport = p.getViewport({ scale });
      const ratio = window.devicePixelRatio || 1;
      const c = canvas.current;
      c.width = Math.floor(viewport.width * ratio);
      c.height = Math.floor(viewport.height * ratio);
      c.style.width = `${Math.floor(viewport.width)}px`;
      c.style.height = `${Math.floor(viewport.height)}px`;
      await p.render({ canvas: c, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined }).promise;
    } catch {
      /* the next change redraws */
    }
  }, [doc, page, zoom]);

  useEffect(() => {
    void draw();
  }, [draw]);

  const pages = doc?.numPages ?? 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[6rem] text-center tabular" aria-live="polite">{pages ? `Page ${Math.min(page, pages)} of ${pages}` : '—'}</span>
          <Button size="sm" variant="outline" aria-label="Next page" disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          {loading && <Spinner className="h-4 w-4" />}
          <Button size="sm" variant="ghost" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="w-16 text-center tabular">{ZOOMS[zoom] === 0 ? 'Fit' : `${ZOOMS[zoom] * 100}%`}</span>
          <Button size="sm" variant="ghost" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}>
            <ZoomIn className="h-4 w-4" />
          </Button>
          <Button size="sm" variant={zoom === 1 ? 'secondary' : 'ghost'} onClick={() => setZoom(1)}>Actual size</Button>
        </div>
      </div>
      <div ref={frame} className="flex max-h-[75vh] min-h-[16rem] justify-center overflow-auto rounded-md border border-line bg-ink/10 p-3">
        {error ? (
          <p className="self-center text-center text-sm text-red-700">{error}</p>
        ) : !pdf && !loading ? (
          <p className="self-center text-center text-sm text-ink-muted">Add products with a barcode to see the labels.</p>
        ) : (
          <canvas ref={canvas} className={cn('bg-white shadow', loading && 'opacity-60')} aria-label="Label sheet preview" />
        )}
      </div>
    </div>
  );
}

/**
 * The first sheet's label positions, to the paper's proportions. Click a position to start printing there (labels
 * before it are already used). Only the first sheet is affected; the following sheets start at the top-left.
 */
export function SheetMap({ layout, start, printing, onStart }: { layout: LabelLayout; start: number; printing: number; onStart: (position: number) => void }) {
  const width = 220;
  const scale = width / layout.page_width_mm;
  const height = layout.page_height_mm * scale;
  return (
    <div>
      <svg
        role="group"
        aria-label="Choose where to start on the first sheet"
        width={width}
        height={height}
        viewBox={`0 0 ${layout.page_width_mm} ${layout.page_height_mm}`}
        className="mx-auto block rounded border border-line bg-white"
      >
        {layout.slots.map((s) => {
          const used = s.index < start;
          const filled = !used && s.index < start + printing;
          return (
            <g key={s.index}>
              <rect
                role="button"
                tabIndex={0}
                aria-label={`Start at label ${s.index + 1}${used ? ' (used)' : ''}`}
                x={s.x_mm}
                y={s.y_mm}
                width={s.w_mm}
                height={s.h_mm}
                rx={Math.min(s.w_mm, s.h_mm) * 0.08}
                className={cn('cursor-pointer stroke-ink/40 transition-colors', used ? 'fill-ink/25' : filled ? 'fill-brand-500/70' : 'fill-white hover:fill-brand-100')}
                strokeWidth={0.3}
                onClick={() => onStart(s.index)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onStart(s.index))}
              />
              {s.index === start && <circle cx={s.x_mm + s.w_mm / 2} cy={s.y_mm + s.h_mm / 2} r={Math.min(s.w_mm, s.h_mm) * 0.18} className="pointer-events-none fill-white" />}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex justify-center gap-3 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-ink/25" /> Used</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-brand-500/70" /> Printing</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-line bg-white" /> Free</span>
      </div>
    </div>
  );
}
