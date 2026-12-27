import { useCallback, useEffect, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';
import { ScanBarcode } from 'lucide-react';
import { Button, Dialog } from '@/components/ui';
import { CameraError, startCameraScanner } from '@/services/scanner/camera';
import { normalizeBarcode } from '@/services/scanner/dedupe';
import { cn } from '@/utils/cn';

/** ZXing's BarcodeFormat number -> the product form's barcode type. */
const FORMAT_TYPES: Record<string, string> = { '7': 'EAN13', '6': 'EAN8', '14': 'UPC', '15': 'UPCE', '4': 'CODE128', '2': 'CODE39', '11': 'QR' };
export function barcodeTypeFromFormat(format: string): string {
  return FORMAT_TYPES[format] ?? 'OTHER';
}

interface CameraScanButtonProps {
  /** Called once with the first barcode read; the camera closes. */
  onScan: (code: string, barcodeType: string) => void;
  label?: string;
  /** Icon-only button, e.g. inside a search box. */
  iconOnly?: boolean;
  className?: string;
  disabled?: boolean;
}

/** A button that opens the phone/laptop camera, reads one barcode and hands it back. */
export function CameraScanButton({ onScan, label = 'Scan barcode with camera', iconOnly, className, disabled }: CameraScanButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {iconOnly ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={disabled}
          aria-label={label}
          title={label}
          className={cn('rounded p-1 text-ink-subtle hover:bg-ink/5 hover:text-ink disabled:opacity-50', className)}
        >
          <ScanBarcode className="h-4 w-4" />
        </button>
      ) : (
        <Button type="button" variant="outline" onClick={() => setOpen(true)} disabled={disabled} aria-label={label} title={label} className={className} leftIcon={<ScanBarcode className="h-4 w-4" />}>
          Scan
        </Button>
      )}
      {open && (
        <CameraScanDialog
          onClose={() => setOpen(false)}
          onScan={(code, type) => {
            setOpen(false);
            onScan(code, type);
          }}
        />
      )}
    </>
  );
}

function CameraScanDialog({ onClose, onScan }: { onClose: () => void; onScan: (code: string, barcodeType: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controls = useRef<IScannerControls | null>(null);
  const done = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const stop = useCallback(() => {
    controls.current?.stop();
    controls.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    // The dialog renders the video first; start on the next frame.
    const t = window.setTimeout(async () => {
      if (!videoRef.current) return;
      try {
        const c = await startCameraScanner(videoRef.current, (raw, format) => {
          const code = normalizeBarcode(raw);
          if (!code || done.current) return;
          done.current = true;
          if ('vibrate' in navigator) navigator.vibrate?.(40);
          stop();
          onScanRef.current(code, barcodeTypeFromFormat(format));
        });
        if (cancelled || done.current) c.stop();
        else controls.current = c;
      } catch (err) {
        if (!cancelled) setError(err instanceof CameraError ? err.message : 'Could not start the camera.');
      } finally {
        if (!cancelled) setStarting(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      stop();
    };
  }, [stop]);

  return (
    <Dialog
      open
      onClose={onClose}
      title="Scan a barcode"
      description="Point the camera at the barcode. It is read by itself."
      footer={
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black">
        <video ref={videoRef} className="h-full w-full object-cover" muted playsInline aria-label="Camera preview" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-brand-500/80 shadow-[0_0_12px_rgba(194,60,60,0.9)]" aria-hidden />
        {starting && !error && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/80">Starting camera…</p>}
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </p>
      )}
    </Dialog>
  );
}
