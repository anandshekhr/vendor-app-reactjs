import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { compressImage } from '@/utils/imageCompress';
import { MAX_SERVICE_PHOTOS, useAddShopServicePhotoMutation, useDeleteShopServicePhotoMutation } from './api';

/** Photos of a service besides its cover, shown to customers in this order. Shrunk in the browser before upload. */
export function ServicePhotos({ serviceId, images }: { serviceId: number; images: { id: number; url: string }[] }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [add] = useAddShopServicePhotoMutation();
  const [remove] = useDeleteShopServicePhotoMutation();
  const [busy, setBusy] = useState(false);
  const left = MAX_SERVICE_PHOTOS - images.length;

  const upload = async (files: FileList | null) => {
    const chosen = Array.from(files ?? []).slice(0, left);
    if (!chosen.length) return;
    setBusy(true);
    try {
      for (const file of chosen) {
        const { file: small } = await compressImage(file);
        await add({ id: serviceId, file: small, name: file.name }).unwrap();
      }
      toast.success(chosen.length === 1 ? 'Photo added' : `${chosen.length} photos added`);
    } catch (err) {
      toast.error('Could not add the photo', err);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Card>
      <CardHeader title="Photos" description={`Up to ${MAX_SERVICE_PHOTOS} besides the cover. Customers see them on the service.`} />
      <CardBody className="space-y-3">
        {images.length > 0 && (
          <ul className="grid grid-cols-3 gap-2" aria-label="Service photos">
            {images.map((img, i) => (
              <li key={img.id} className="group relative">
                <img src={img.url} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded object-cover" loading="lazy" />
                <button
                  type="button"
                  aria-label={`Remove photo ${i + 1}`}
                  className="absolute right-1 top-1 rounded bg-black/60 p-1 text-white"
                  onClick={async () => {
                    try {
                      await remove({ id: serviceId, imageId: img.id }).unwrap();
                    } catch (err) {
                      toast.error('Could not remove the photo', err);
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Add service photos" onChange={(ev) => void upload(ev.target.files)} />
        <Button type="button" variant="outline" size="sm" leftIcon={<ImagePlus className="h-4 w-4" />} disabled={left <= 0} loading={busy} onClick={() => input.current?.click()}>
          {left <= 0 ? 'Photo limit reached' : 'Add photos'}
        </Button>
      </CardBody>
    </Card>
  );
}
