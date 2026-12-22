import { useEffect, useMemo, useState } from 'react';
import { Clock, ImagePlus, Store, Trash2 } from 'lucide-react';
import { Button, Checkbox, Input } from '@/components/ui';
import { DAYS } from '@/features/employees/AvailabilityPage';
import { compressImage, formatBytes } from '@/utils/imageCompress';
import { cn } from '@/utils/cn';
import type { OnboardingDraft, ShopHour } from './draft';

type Patch = Partial<Pick<OnboardingDraft, 'shopHours' | 'logo' | 'coverImage'>>;

interface Props {
  draft: OnboardingDraft;
  errors: Record<string, string>;
  update: (patch: Patch) => void;
}

/** Same budgets as the server's storefront images (api-services vendor_onboarding storefront_images). */
const LOGO = { maxSide: 512, maxBytes: 80 * 1024 };
const COVER = { maxSide: 1600, maxBytes: 220 * 1024 };
const MAX_PICK_BYTES = 15 * 1024 * 1024;

const PRESETS: { label: string; apply: (h: ShopHour[]) => ShopHour[] }[] = [
  { label: 'Mon–Sat 9–9', apply: (h) => h.map((x) => ({ ...x, open: x.day_of_week < 6, start_time: '09:00', end_time: '21:00' })) },
  { label: 'All days 9–9', apply: (h) => h.map((x) => ({ ...x, open: true, start_time: '09:00', end_time: '21:00' })) },
  {
    label: 'Copy Monday to all',
    apply: (h) => h.map((x) => ({ ...x, open: h[0].open, start_time: h[0].start_time, end_time: h[0].end_time })),
  },
];

function to12h(t: string) {
  const [h, m] = t.split(':').map(Number);
  if (!Number.isFinite(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function useObjectUrl(file: File | null) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

/** Opening hours (every vendor) and the storefront's logo and cover photo, with a preview of how customers see it. */
export function StorefrontStep({ draft, errors, update }: Props) {
  const [busy, setBusy] = useState<'logo' | 'cover' | null>(null);
  const [photoError, setPhotoError] = useState<string>();
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const logoUrl = useObjectUrl(draft.logo);
  const coverUrl = useObjectUrl(draft.coverImage);
  const setHour = (i: number, patch: Partial<ShopHour>) => update({ shopHours: draft.shopHours.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  const pick = async (kind: 'logo' | 'cover', file: File | undefined) => {
    if (!file) return;
    setPhotoError(undefined);
    if (!file.type.startsWith('image/')) return setPhotoError('Choose a photo (JPG, PNG or WebP).');
    if (file.size > MAX_PICK_BYTES) return setPhotoError('That photo is too large. Choose one under 15 MB.');
    setBusy(kind);
    try {
      const out = await compressImage(file, kind === 'logo' ? LOGO : COVER);
      update(kind === 'logo' ? { logo: out.file } : { coverImage: out.file });
      setSizes((s) => ({ ...s, [kind]: out.compressed ? `${formatBytes(out.originalBytes)} → ${formatBytes(out.bytes)}` : formatBytes(out.bytes) }));
    } finally {
      setBusy(null);
    }
  };

  const today = (new Date().getDay() + 6) % 7; // 0 = Monday, as DAYS
  const todayHours = draft.shopHours[today];

  return (
    <div className="space-y-6">
      <section aria-labelledby="hours-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="hours-heading" className="flex items-center gap-1.5 text-sm font-semibold">
            <Clock className="h-4 w-4 text-brand-700" aria-hidden /> Opening hours <span className="text-brand-600" aria-hidden>*</span>
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <Button key={p.label} size="sm" variant="outline" onClick={() => update({ shopHours: p.apply(draft.shopHours) })}>
                {p.label}
              </Button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-ink-muted">Customers see when you're open. You can change these any time from the portal.</p>
        {errors.shopHours && <p className="mt-1 text-sm text-red-600" role="alert">{errors.shopHours}</p>}
        <div className="mt-3 space-y-2">
          {draft.shopHours.map((h, i) => (
            <div key={h.day_of_week} className="grid grid-cols-[4.25rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[8rem_9rem_auto_9rem]">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox aria-label={DAYS[h.day_of_week]} checked={h.open} onChange={(e) => setHour(i, { open: e.target.checked })} />
                <span aria-hidden className="sm:hidden">{DAYS[h.day_of_week].slice(0, 3)}</span>
                <span aria-hidden className="hidden sm:inline">{DAYS[h.day_of_week]}</span>
              </label>
              {h.open ? (
                <>
                  <Input type="time" aria-label={`${DAYS[h.day_of_week]} opens`} className="min-w-0 px-2" value={h.start_time} onChange={(e) => setHour(i, { start_time: e.target.value })} />
                  <span className="text-xs text-ink-subtle">to</span>
                  <Input type="time" aria-label={`${DAYS[h.day_of_week]} closes`} className="min-w-0 px-2" value={h.end_time} onChange={(e) => setHour(i, { end_time: e.target.value })} />
                </>
              ) : (
                <span className="col-span-3 text-sm text-ink-subtle">Closed</span>
              )}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="photos-heading" className="border-t border-line pt-5">
        <h2 id="photos-heading" className="flex items-center gap-1.5 text-sm font-semibold">
          <ImagePlus className="h-4 w-4 text-brand-700" aria-hidden /> Shop photos <span className="font-normal text-ink-subtle">(optional)</span>
        </h2>
        <p className="mt-1 text-xs text-ink-muted">A logo and a photo of your shop front help customers recognise you. Photos are made smaller on your phone before upload.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-[auto_1fr]">
          {(
            [
              ['logo', 'Logo', 'Square works best', draft.logo, logoUrl],
              ['cover', 'Cover photo', 'Wide photo of your shop front', draft.coverImage, coverUrl],
            ] as const
          ).map(([kind, label, hint, file, url]) => (
            <div key={kind} className="space-y-1.5">
              <span className="block text-sm font-medium">{label}</span>
              <div className="flex items-center gap-3">
                <div className={cn('flex shrink-0 items-center justify-center overflow-hidden border border-dashed border-line bg-ink/5', kind === 'logo' ? 'h-20 w-20 rounded-full' : 'h-20 w-36 rounded-md')}>
                  {url ? <img src={url} alt={`${label} preview`} className="h-full w-full object-cover" /> : <Store className="h-6 w-6 text-ink-subtle" aria-hidden />}
                </div>
                <div className="space-y-1">
                  <label className="inline-flex cursor-pointer items-center rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-ink/[0.04] focus-within:ring-2 focus-within:ring-brand-500/30">
                    {busy === kind ? 'Preparing…' : file ? 'Change' : 'Choose photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label={`${label} photo`}
                      disabled={busy !== null}
                      onChange={(e) => {
                        void pick(kind, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {file && (
                    <Button size="sm" variant="ghost" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => update(kind === 'logo' ? { logo: null } : { coverImage: null })}>
                      Remove
                    </Button>
                  )}
                  <p className="text-xs text-ink-subtle">{file && sizes[kind] ? sizes[kind] : hint}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        {photoError && <p className="mt-2 text-sm text-red-600" role="alert">{photoError}</p>}
      </section>

      <section aria-label="Storefront preview" className="border-t border-line pt-5">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-subtle">How customers will see you</p>
        <div className="max-w-sm overflow-hidden rounded-xl border border-line bg-surface shadow-sm" data-testid="store-preview">
          <div className="h-28 bg-gradient-to-br from-brand-500/30 to-brand-700/40 bg-cover bg-center" style={coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined} />
          <div className="relative px-4 pb-4 pt-9">
            <div className="absolute -top-8 left-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-4 border-surface bg-ink/5">
              {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-cover" /> : <Store className="h-6 w-6 text-ink-subtle" aria-hidden />}
            </div>
            <p className="font-semibold">{draft.businessName.trim() || 'Your shop name'}</p>
            <p className="text-xs text-ink-muted">{[draft.city, draft.state].filter(Boolean).join(', ') || 'Your area'}</p>
            <p className="mt-1 text-xs">
              {todayHours?.open ? (
                <span className="text-emerald-700">Open today · {to12h(todayHours.start_time)} – {to12h(todayHours.end_time)}</span>
              ) : (
                <span className="text-ink-subtle">Closed today</span>
              )}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
