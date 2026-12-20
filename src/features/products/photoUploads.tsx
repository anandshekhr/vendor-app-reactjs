import { useCallback, useEffect, useState } from 'react';
import { CloudUpload, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { pushToast } from '@/app/uiSlice';
import { api } from '@/services/api';
import { db } from '@/services/offline/db';
import { discardPendingImage, drainImageQueue } from '@/services/upload/productImages';
import { formatBytes } from '@/utils/imageCompress';

type Dispatch = ReturnType<typeof useAppDispatch>;

/** Send the photos waiting on this device and tell the vendor what happened. */
export async function syncPhotos(dispatch: Dispatch) {
  if (!navigator.onLine) return;
  if ((await db.imageUploads.count().catch(() => 0)) === 0) return;
  const res = await drainImageQueue();
  if (res.uploaded.length) {
    dispatch(api.util.invalidateTags([{ type: 'Products', id: 'LIST' }, ...res.uploaded.map((id) => ({ type: 'Product' as const, id }))]));
    dispatch(pushToast({ tone: 'success', title: `${res.uploaded.length} product photo${res.uploaded.length > 1 ? 's' : ''} uploaded` }));
  }
  if (res.dropped) dispatch(pushToast({ tone: 'warning', title: 'A waiting product photo was refused by the server', description: 'Open the product and add the photo again.' }));
}

/** Mounted once in the app shell: sends product photos left on the device when the connection comes back. */
export function usePhotoUploadSync() {
  const dispatch = useAppDispatch();
  const authenticated = useAppSelector((s) => s.auth.status === 'authenticated');
  const sync = useCallback(() => void syncPhotos(dispatch), [dispatch]);

  useEffect(() => {
    if (!authenticated) return;
    sync();
    const id = window.setInterval(sync, 60_000);
    window.addEventListener('online', sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', sync);
    };
  }, [authenticated, sync]);
}

/** "N photos waiting to upload" with Upload now / discard, on the products page. */
export function PendingPhotosBanner() {
  const pending = useLiveQuery(() => db.imageUploads.orderBy('createdAt').toArray().catch(() => []), [], []);
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  if (pending.length === 0) return null;
  return (
    <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10" role="status" data-testid="pending-photos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-medium">
          <CloudUpload className="h-4 w-4" aria-hidden />
          {pending.length} product photo{pending.length > 1 ? 's' : ''} waiting to upload. They upload by themselves when your internet is better.
        </p>
        <Button
          size="sm"
          variant="outline"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await syncPhotos(dispatch);
            } finally {
              setBusy(false);
            }
          }}
        >
          Upload now
        </Button>
      </div>
      <ul className="mt-2 space-y-1 text-xs text-ink-muted">
        {pending.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <span>
              {p.productName} · {p.field === 'image' ? 'photo' : 'SEO image'} · {formatBytes(p.blob.size)}
              {p.lastError ? ` · ${p.lastError}` : ''}
            </span>
            <button type="button" className="text-ink-subtle hover:text-red-600" aria-label={`Discard waiting photo for ${p.productName}`} onClick={() => void discardPendingImage(p.id!)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
