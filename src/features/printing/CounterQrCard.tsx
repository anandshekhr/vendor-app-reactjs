import { useEffect, useState } from 'react';
import { Copy, FileDown, ImageDown } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Skeleton } from '@/components/ui';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { saveFile } from '@/features/profile/qrExport';
import { fetchCounterQr, useGetCounterQrQuery } from './api';

/**
 * The "Order prints at this shop" QR for the counter. Customers who scan it order in the web app with this shop
 * selected, and only those orders can be paid in cash; every other print order is paid online.
 */
export function CounterQrCard() {
  const toast = useToast();
  const { data, isLoading, error, refetch } = useGetCounterQrQuery();
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);

  useEffect(() => {
    if (!data) return undefined;
    let url: string | null = null;
    let live = true;
    fetchCounterQr('png')
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setImage(url);
      })
      .catch(() => live && setImage(null));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [data]);

  const download = async (kind: 'png' | 'pdf') => {
    setBusy(kind);
    try {
      const blob = await fetchCounterQr(kind);
      await saveFile(blob, kind === 'png' ? 'print-counter-qr.png' : 'print-counter-poster.pdf');
    } catch {
      toast.error('Could not download the QR code. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link.');
    }
  };

  return (
    <Card>
      <CardHeader
        title="Counter QR code"
        description="Put this at your counter. Customers scan it to send you their documents from their phone."
      />
      <CardBody>
        {error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : isLoading || !data ? (
          <Skeleton className="h-40" />
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="grid h-36 w-36 shrink-0 place-items-center rounded-lg border border-line bg-white p-2">
              {image ? (
                <img src={image} alt="Counter QR code" className="h-full w-full object-contain" data-testid="counter-qr-image" />
              ) : (
                <Skeleton className="h-full w-full" />
              )}
            </div>
            <div className="min-w-0 space-y-3 text-sm">
              <p>
                {data.accepts_cash
                  ? 'Orders placed by scanning this code can be paid in cash at your counter. Orders placed any other way are paid online.'
                  : 'Turn on “Accept cash” to let customers who scan this code pay you in cash. Right now they pay online.'}
              </p>
              <p className="break-all text-xs text-ink-subtle">{data.url}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => download('pdf')} loading={busy === 'pdf'} leftIcon={<FileDown className="h-4 w-4" />}>
                  Poster (PDF)
                </Button>
                <Button size="sm" variant="secondary" onClick={() => download('png')} loading={busy === 'png'} leftIcon={<ImageDown className="h-4 w-4" />}>
                  QR image
                </Button>
                <Button size="sm" variant="ghost" onClick={copy} leftIcon={<Copy className="h-4 w-4" />}>
                  Copy link
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
