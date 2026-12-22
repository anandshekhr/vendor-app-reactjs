import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FileUp, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Field, Input, Select, Spinner, Switch, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { compressImage } from '@/utils/imageCompress';
import { formatDateTime } from '@/utils/format';
import {
  fetchDigitalPageUrl,
  formatBytes,
  pageSpecError,
  uploadDigitalPdf,
  useCreateDigitalProductMutation,
  useDeleteDigitalProductMutation,
  useGetDigitalCategoriesQuery,
  useGetDigitalLimitsQuery,
  useGetDigitalProductQuery,
  useGetDigitalStatusQuery,
  usePublishDigitalProductMutation,
  useRetryDigitalProcessingMutation,
  useUnpublishDigitalProductMutation,
  useUpdateDigitalProductMutation,
  type AccessMode,
  type DigitalProduct,
  type DigitalProductWrite,
} from './api';
import { ACCESS_LABEL, LISTING_LABEL, PROCESSING_LABEL } from './DigitalProductsPage';

interface FormState {
  name: string;
  short_description: string;
  description: string;
  category: string;
  author: string;
  publisher: string;
  language: string;
  edition: string;
  tags: string;
  price: string;
  mrp: string;
  tax_percentage: string;
  price_includes_gst: boolean;
  access_mode: AccessMode;
  download_limit: string;
  access_days: string;
  preview_enabled: boolean;
  preview_first_pages: string;
  preview_pages: string;
  preview_watermark: boolean;
  watermark_online: boolean;
  watermark_downloads: boolean;
}

const EMPTY: FormState = {
  name: '',
  short_description: '',
  description: '',
  category: '',
  author: '',
  publisher: '',
  language: '',
  edition: '',
  tags: '',
  price: '',
  mrp: '',
  tax_percentage: '',
  price_includes_gst: true,
  access_mode: 'read',
  download_limit: '',
  access_days: '',
  preview_enabled: true,
  preview_first_pages: '5',
  preview_pages: '',
  preview_watermark: true,
  watermark_online: true,
  watermark_downloads: false,
};

function fromProduct(p: DigitalProduct): FormState {
  return {
    name: p.name,
    short_description: p.short_description ?? '',
    description: p.description ?? '',
    category: String(p.category ?? ''),
    author: p.author,
    publisher: p.publisher,
    language: p.language,
    edition: p.edition,
    tags: p.tags,
    price: p.price,
    mrp: p.mrp,
    tax_percentage: p.tax_percentage ?? '',
    price_includes_gst: p.price_includes_gst,
    access_mode: p.access_mode,
    download_limit: p.download_limit == null ? '' : String(p.download_limit),
    access_days: p.access_days == null ? '' : String(p.access_days),
    preview_enabled: p.preview_enabled,
    preview_first_pages: String(p.preview_first_pages),
    preview_pages: p.preview_pages,
    preview_watermark: p.preview_watermark,
    watermark_online: p.watermark_online,
    watermark_downloads: p.watermark_downloads,
  };
}

/** What the API takes. Blank numbers are "no limit" (null). */
export function toWrite(f: FormState): DigitalProductWrite {
  const downloadable = f.access_mode !== 'read';
  return {
    name: f.name.trim(),
    short_description: f.short_description.trim(),
    description: f.description.trim(),
    category: Number(f.category),
    author: f.author.trim(),
    publisher: f.publisher.trim(),
    language: f.language.trim(),
    edition: f.edition.trim(),
    tags: f.tags.trim(),
    price: f.price.trim() || '0',
    mrp: f.mrp.trim() || f.price.trim() || '0',
    tax_percentage: f.tax_percentage.trim() || null,
    price_includes_gst: f.price_includes_gst,
    access_mode: f.access_mode,
    download_limit: downloadable && f.download_limit.trim() ? Number(f.download_limit) : null,
    access_days: f.access_days.trim() ? Number(f.access_days) : null,
    preview_enabled: f.preview_enabled,
    preview_first_pages: Number(f.preview_first_pages || 0),
    preview_pages: f.preview_pages.trim(),
    preview_watermark: f.preview_watermark,
    watermark_online: f.watermark_online,
    watermark_downloads: downloadable && f.watermark_downloads,
  };
}

/** Multipart body (when a cover image is attached): null → '' (the API reads it as "no limit"). */
function toFormData(data: DigitalProductWrite, cover: File | null): FormData {
  const form = new FormData();
  Object.entries(data).forEach(([k, v]) => {
    if (v === undefined) return;
    form.append(k, v === null ? '' : String(v));
  });
  if (cover) form.append('cover_image', cover);
  return form;
}

export function validate(f: FormState): Partial<Record<keyof FormState, string>> {
  const e: Partial<Record<keyof FormState, string>> = {};
  if (f.name.trim().length < 2) e.name = 'Enter a title.';
  if (!f.category) e.category = 'Choose a category.';
  const price = Number(f.price);
  if (f.price.trim() === '' || !Number.isFinite(price) || price < 0) e.price = 'Enter a price (0 for free).';
  if (f.mrp.trim() && Number(f.mrp) < price) e.mrp = 'MRP cannot be less than the selling price.';
  if (f.download_limit.trim() && !(Number(f.download_limit) >= 1)) e.download_limit = 'At least 1, or leave blank for unlimited.';
  if (f.access_days.trim() && !(Number(f.access_days) >= 1)) e.access_days = 'At least 1 day, or leave blank for lifetime access.';
  const first = Number(f.preview_first_pages || 0);
  if (!Number.isInteger(first) || first < 0 || first > 200) e.preview_first_pages = '0 to 200 pages.';
  const spec = pageSpecError(f.preview_pages);
  if (spec) e.preview_pages = spec;
  return e;
}

/** Server field errors (DRF) to a message per form field, plus anything else. */
function fieldErrors(err: unknown): { fields: Partial<Record<keyof FormState, string>>; other?: string } {
  if (!isApiError(err) || !err.fieldErrors) return { fields: {} };
  const fields: Partial<Record<keyof FormState, string>> = {};
  let other: string | undefined;
  Object.entries(err.fieldErrors).forEach(([k, v]) => {
    if (k in EMPTY) fields[k as keyof FormState] = String(v);
    else other = String(v);
  });
  return { fields, other };
}

function PageThumb({ productId, page }: { productId: number; page: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    fetchDigitalPageUrl(productId, page, 'thumb').then(
      (u) => {
        made = u;
        if (alive) setUrl(u);
        else URL.revokeObjectURL(u);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [productId, page]);
  return (
    <figure className="overflow-hidden rounded border border-line bg-white">
      {url ? (
        <img src={url} alt={`Page ${page}`} className="aspect-[3/4] w-full object-contain" />
      ) : (
        <div className="flex aspect-[3/4] items-center justify-center text-ink-subtle">{failed ? '—' : <Spinner className="h-4 w-4" />}</div>
      )}
      <figcaption className="border-t border-line px-1 py-0.5 text-center text-xs text-ink-muted">{page}</figcaption>
    </figure>
  );
}

function PdfCard({ product, maxUploadMb }: { product: DigitalProduct; maxUploadMb?: number }) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [shown, setShown] = useState(12);
  const busy = product.current_version
    ? ['pending', 'processing'].includes(product.current_version.processing_status)
    : false;
  const status = useGetDigitalStatusQuery(product.id, { pollingInterval: progress === null ? 4000 : 0 });
  const latest = status.data?.versions[0];
  const working = latest ? ['pending', 'processing'].includes(latest.processing_status) : busy;
  const refreshProduct = useGetDigitalProductQuery(product.id);
  const [retry, retryState] = useRetryDigitalProcessingMutation();

  // Stop polling once nothing is processing; pick up the finished version in the product.
  const lastWorking = useRef(working);
  useEffect(() => {
    if (lastWorking.current && !working) {
      refreshProduct.refetch();
      if (latest?.processing_status === 'completed') toast.success('PDF ready', `${latest.page_count} pages converted.`);
      if (latest?.processing_status === 'failed') toast.error('PDF could not be processed', latest.processing_error || undefined);
    }
    lastWorking.current = working;
  }, [working]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) {
      toast.error('Choose a PDF file', 'Only .pdf files can be sold.');
      return;
    }
    if (maxUploadMb && file.size > maxUploadMb * 1024 * 1024) {
      toast.error('File too large', `The limit is ${maxUploadMb} MB.`);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    try {
      await uploadDigitalPdf(product.id, file, { onProgress: setProgress, signal: controller.signal });
      toast.success('Uploaded', 'Converting pages. You can leave this page; we will notify you when it is ready.');
      status.refetch();
      refreshProduct.refetch();
    } catch (err) {
      if (controller.signal.aborted) toast.info('Upload cancelled');
      else toast.error('Upload failed', err);
    } finally {
      setProgress(null);
      abortRef.current = null;
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const v = product.current_version;
  const pages = v?.processing_status === 'completed' ? v.page_count ?? 0 : 0;

  return (
    <Card>
      <CardHeader
        title="PDF"
        description="Pages are converted to images on our servers. Customers never get the original file unless the product is sold for download."
        actions={
          progress === null && (
            <Button size="sm" variant={v ? 'outline' : 'primary'} leftIcon={<Upload className="h-4 w-4" />} onClick={() => inputRef.current?.click()} disabled={working}>
              {v ? 'Upload new version' : 'Upload PDF'}
            </Button>
          )
        }
      />
      <CardBody className="space-y-4">
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="PDF file" onChange={(e) => pick(e.target.files?.[0])} />
        {progress !== null && (
          <div className="rounded-md border border-line p-3">
            <div className="flex items-center justify-between text-sm">
              <span>Uploading… {Math.round(progress * 100)}%</span>
              <Button size="sm" variant="ghost" leftIcon={<X className="h-4 w-4" />} onClick={() => abortRef.current?.abort()}>
                Cancel
              </Button>
            </div>
            <div className="mt-2 h-2 rounded bg-ink/10" role="progressbar" aria-label="Upload progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-2 rounded bg-brand-500 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-ink-subtle">Keep this page open until the upload finishes.</p>
          </div>
        )}
        {latest && latest.id !== v?.id && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Version {latest.number}:</span>
            <Badge tone={PROCESSING_LABEL[latest.processing_status].tone}>{PROCESSING_LABEL[latest.processing_status].label}</Badge>
            {working && <Spinner className="h-4 w-4" />}
            {latest.processing_status === 'failed' && (
              <>
                <span className="text-red-600">{latest.processing_error}</span>
                <Button size="sm" variant="outline" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} loading={retryState.isLoading} onClick={() => retry(product.id).unwrap().then(() => status.refetch(), (e) => toast.error('Could not retry', e))}>
                  Retry
                </Button>
              </>
            )}
            {v && <span className="text-ink-subtle">Customers keep seeing version {v.number} until the new one is ready.</span>}
          </div>
        )}
        {v ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-medium">{v.original_filename}</span>
            <span className="text-ink-muted">Version {v.number}</span>
            <span className="text-ink-muted">{formatBytes(v.size_bytes)}</span>
            {v.page_count ? <span className="text-ink-muted">{v.page_count} pages</span> : null}
            <Badge tone={PROCESSING_LABEL[v.processing_status].tone}>{PROCESSING_LABEL[v.processing_status].label}</Badge>
            {v.processed_at && <span className="text-xs text-ink-subtle">Converted {formatDateTime(v.processed_at)}</span>}
          </div>
        ) : (
          progress === null &&
          !latest && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-line p-6 text-sm text-ink-muted hover:border-brand-500"
            >
              <FileUp className="h-6 w-6" />
              <span>Upload the PDF{maxUploadMb ? ` (up to ${maxUploadMb} MB)` : ''}</span>
              <span className="text-xs text-ink-subtle">Plain PDFs only: no passwords, scripts or attached files.</span>
            </button>
          )
        )}
        {pages > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">Pages{product.preview_page_numbers.length ? ` (preview: ${product.preview_page_numbers.join(', ')})` : ''}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {Array.from({ length: Math.min(pages, shown) }, (_, i) => (
                <PageThumb key={`${v!.id}-${i + 1}`} productId={product.id} page={i + 1} />
              ))}
            </div>
            {pages > shown && (
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => setShown((n) => n + 12)}>
                Show more pages ({pages - shown} more)
              </Button>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function DigitalProductFormPage() {
  const { id: idParam } = useParams();
  const id = idParam && idParam !== 'new' ? Number(idParam) : null;
  const navigate = useNavigate();
  const toast = useToast();
  const { data: product, error: loadError, refetch } = useGetDigitalProductQuery(id ?? 0, { skip: id === null });
  const { data: categories } = useGetDigitalCategoriesQuery();
  const { data: limits } = useGetDigitalLimitsQuery();
  const [create, createState] = useCreateDigitalProductMutation();
  const [update, updateState] = useUpdateDigitalProductMutation();
  const [publish, publishState] = usePublishDigitalProductMutation();
  const [unpublish, unpublishState] = useUnpublishDigitalProductMutation();
  const [remove, removeState] = useDeleteDigitalProductMutation();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [rights, setRights] = useState(false);
  const [cover, setCover] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (product) setForm(fromProduct(product));
  }, [product]);
  useEffect(() => () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const downloadable = form.access_mode !== 'read';
  const dirty = useMemo(() => !product || JSON.stringify(fromProduct(product)) !== JSON.stringify(form) || Boolean(cover), [product, form, cover]);

  if (id !== null && loadError) return <ErrorState error={loadError} onRetry={refetch} />;
  if (id !== null && !product) return <Spinner className="mx-auto mt-12 h-6 w-6" />;

  const pickCover = async (file: File | undefined) => {
    if (!file) return;
    const { file: small } = await compressImage(file);
    setCover(small);
    setCoverPreview(URL.createObjectURL(small));
  };

  const save = async (): Promise<DigitalProduct | null> => {
    const e = validate(form);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error('Check the form', Object.values(e)[0]);
      return null;
    }
    if (!product && !rights) {
      toast.error('Confirm your rights', 'Tick the box to confirm you own this content or have permission to sell it.');
      return null;
    }
    const data = toWrite(form);
    if (!product) data.rights_confirmed = true;
    const body = cover ? toFormData(data, cover) : data;
    try {
      const saved = product ? await update({ id: product.id, data: body }).unwrap() : await create(body).unwrap();
      setCover(null);
      setCoverPreview(null);
      if (!product) {
        toast.success('Saved as draft', 'Now upload the PDF.');
        navigate(`/digital-products/${saved.id}`, { replace: true });
      } else toast.success('Saved');
      return saved;
    } catch (err) {
      const { fields, other } = fieldErrors(err);
      setErrors(fields);
      toast.error('Could not save', other ?? err);
      return null;
    }
  };

  const doPublish = async () => {
    if (!product) return;
    if (dirty && !(await save())) return;
    try {
      const res = await publish({ id: product.id, resubmit: product.status === 'rejected' }).unwrap();
      toast.success(res.status === 'pending_review' ? 'Sent for review' : 'Published', res.status === 'pending_review' ? 'TheNearByShop will review it before it goes live.' : 'Customers can find and buy it now.');
    } catch (err) {
      toast.error('Could not publish', err);
    }
  };

  const status = product ? LISTING_LABEL[product.status] : null;
  const live = product?.status === 'published' || product?.status === 'pending_review';
  const sold = (product?.sales_count ?? 0) > 0;

  return (
    <>
      <PageHeader
        backTo="/digital-products"
        title={product ? product.name : 'New digital product'}
        description={
          product ? (
            <span className="flex flex-wrap items-center gap-2">
              {status && <Badge tone={status.tone}>{status.label}</Badge>}
              <span>{ACCESS_LABEL[product.access_mode]}</span>
              {sold && <span>· {product.sales_count} sold</span>}
            </span>
          ) : (
            'Save the details first, then upload the PDF.'
          )
        }
        actions={
          product && (
            <>
              {live ? (
                <Button variant="outline" loading={unpublishState.isLoading} onClick={() => unpublish(product.id).unwrap().then(() => toast.success('Unpublished', 'Buyers keep access in their library.'), (e) => toast.error('Could not unpublish', e))}>
                  Unpublish
                </Button>
              ) : (
                <Button loading={publishState.isLoading || updateState.isLoading} disabled={!product.is_ready} onClick={doPublish} title={product.is_ready ? undefined : 'Upload the PDF and wait until it is ready'}>
                  {product.status === 'rejected' ? 'Send again' : 'Publish'}
                </Button>
              )}
              <Button variant="ghost" aria-label="Delete" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </>
          )
        }
      />

      {product?.review_note && (product.status === 'rejected' || product.status === 'unpublished') && (
        <Card className="mb-4 border-amber-400/60 bg-amber-50/60 dark:bg-amber-900/10">
          <CardBody className="flex gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{product.review_note}</span>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {product && <PdfCard product={product} maxUploadMb={limits?.max_upload_mb} />}

          <Card>
            <CardHeader title="Details" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" required error={errors.name} className="sm:col-span-2">
                <Input value={form.name} maxLength={255} onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field label="Category" required error={errors.category}>
                <Select value={form.category} onChange={(e) => set('category', e.target.value)}>
                  <option value="">Choose…</option>
                  {(categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Language">
                <Input value={form.language} maxLength={60} placeholder="English, Hindi…" onChange={(e) => set('language', e.target.value)} />
              </Field>
              <Field label="Author">
                <Input value={form.author} maxLength={255} onChange={(e) => set('author', e.target.value)} />
              </Field>
              <Field label="Publisher">
                <Input value={form.publisher} maxLength={255} onChange={(e) => set('publisher', e.target.value)} />
              </Field>
              <Field label="Edition">
                <Input value={form.edition} maxLength={60} placeholder="2nd edition, 2026" onChange={(e) => set('edition', e.target.value)} />
              </Field>
              <Field label="Tags" hint="Comma separated, helps customers find it.">
                <Input value={form.tags} maxLength={500} placeholder="ssc, maths, notes" onChange={(e) => set('tags', e.target.value)} />
              </Field>
              <Field label="Short description" className="sm:col-span-2">
                <Input value={form.short_description} maxLength={500} onChange={(e) => set('short_description', e.target.value)} />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="How customers get it" />
            <CardBody className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Access type">
                {(Object.keys(ACCESS_LABEL) as AccessMode[]).map((mode) => (
                  <label key={mode} className={`flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm ${form.access_mode === mode ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-900/10' : 'border-line'} ${product && sold ? 'cursor-not-allowed opacity-70' : ''}`}>
                    <input type="radio" name="access_mode" className="mt-0.5" checked={form.access_mode === mode} disabled={Boolean(product && sold)} onChange={() => set('access_mode', mode)} />
                    <span>
                      <span className="font-medium">{ACCESS_LABEL[mode]}</span>
                      <span className="block text-xs text-ink-subtle">
                        {mode === 'read' ? 'Page by page in the app. The PDF file is never sent.' : mode === 'download' ? 'Customers download the PDF.' : 'Both, as the customer prefers.'}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {product && sold && <p className="text-xs text-ink-subtle">Customers have bought this, so how they get it can't change.</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                {downloadable && (
                  <Field label="Downloads per purchase" hint="Blank = unlimited" error={errors.download_limit}>
                    <Input type="number" min={1} inputMode="numeric" value={form.download_limit} onChange={(e) => set('download_limit', e.target.value)} />
                  </Field>
                )}
                <Field label="Access for (days)" hint="Blank = lifetime access" error={errors.access_days}>
                  <Input type="number" min={1} inputMode="numeric" value={form.access_days} onChange={(e) => set('access_days', e.target.value)} />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Preview" description="Pages anyone can see before buying." />
            <CardBody className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">Show a preview</span>
                <Switch label="Show a preview" checked={form.preview_enabled} onChange={(v) => set('preview_enabled', v)} />
              </div>
              {form.preview_enabled && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="First pages" error={errors.preview_first_pages}>
                    <Input type="number" min={0} max={200} inputMode="numeric" value={form.preview_first_pages} onChange={(e) => set('preview_first_pages', e.target.value)} />
                  </Field>
                  <Field label="More pages" hint='e.g. "12, 40-42"' error={errors.preview_pages}>
                    <Input value={form.preview_pages} maxLength={255} onChange={(e) => set('preview_pages', e.target.value)} />
                  </Field>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <Checkbox checked={form.preview_watermark} onChange={(e) => set('preview_watermark', e.target.checked)} />
                    Stamp “PREVIEW” on preview pages
                  </label>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Protection" description="Watermarks carry the buyer's masked name and phone, the purchase number and date, so a leaked copy can be traced. No system can fully stop screenshots or photos." />
            <CardBody className="space-y-3 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox checked={form.watermark_online} onChange={(e) => set('watermark_online', e.target.checked)} />
                Watermark pages read online
              </label>
              {downloadable && (
                <label className="flex items-center gap-2">
                  <Checkbox checked={form.watermark_downloads} onChange={(e) => set('watermark_downloads', e.target.checked)} />
                  Watermark downloaded PDFs (each buyer gets their own stamped copy)
                </label>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Cover" />
            <CardBody className="space-y-3">
              {coverPreview || product?.cover_image_url ? (
                <img src={coverPreview ?? product!.cover_image_url!} alt="Cover" className="mx-auto aspect-[3/4] w-40 rounded border border-line object-cover" />
              ) : (
                <div className="mx-auto flex aspect-[3/4] w-40 items-center justify-center rounded border border-dashed border-line text-xs text-ink-subtle">No cover yet</div>
              )}
              <label className="block">
                <span className="sr-only">Cover image</span>
                <input type="file" accept="image/*" className="block w-full text-sm" onChange={(e) => pickCover(e.target.files?.[0])} />
              </label>
              <p className="text-xs text-ink-subtle">Required to publish. Shrunk on your device before upload.</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Price" />
            <CardBody className="grid gap-4">
              <Field label="Selling price (₹)" required hint="0 makes it free: customers add it to their library." error={errors.price}>
                <Input type="number" min={0} step="0.01" inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} />
              </Field>
              <Field label="MRP (₹)" hint="Optional. Shown struck through when higher." error={errors.mrp}>
                <Input type="number" min={0} step="0.01" inputMode="decimal" value={form.mrp} onChange={(e) => set('mrp', e.target.value)} />
              </Field>
              <Field label="GST %">
                <Input type="number" min={0} max={28} step="0.01" inputMode="decimal" value={form.tax_percentage} onChange={(e) => set('tax_percentage', e.target.value)} />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={form.price_includes_gst} onChange={(e) => set('price_includes_gst', e.target.checked)} />
                Price includes GST
              </label>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-3">
              {!product && (
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5" />
                  <span>I own this content or have permission to sell it. Selling copyrighted material without permission is not allowed.</span>
                </label>
              )}
              {product?.rights_confirmed_at && (
                <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Rights confirmed {formatDateTime(product.rights_confirmed_at)}
                </p>
              )}
              <Button className="w-full" loading={createState.isLoading || updateState.isLoading} disabled={Boolean(product) && !dirty} onClick={save}>
                {product ? 'Save changes' : 'Save draft'}
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this digital product?"
        description={sold ? 'It comes off the catalogue. Customers who bought it keep it in their library.' : 'It comes off your list and the catalogue.'}
        confirmLabel="Delete"
        tone="danger"
        loading={removeState.isLoading}
        onConfirm={async () => {
          if (!product) return;
          try {
            await remove(product.id).unwrap();
            toast.success('Deleted');
            navigate('/digital-products', { replace: true });
          } catch (err) {
            toast.error('Could not delete', err);
          }
        }}
      />
    </>
  );
}
