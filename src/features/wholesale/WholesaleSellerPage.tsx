import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, FileText, Trash2, Upload, Warehouse, XCircle } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Field, Input, Select, Skeleton, Textarea, type BadgeTone } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatDate } from '@/utils/format';
import { businessLoaded } from '@/features/auth/authSlice';
import {
  DOCUMENT_LABELS,
  KIND_LABELS,
  useDeleteWholesaleDocumentMutation,
  useGetWholesaleSellerQuery,
  useSubmitWholesaleSellerMutation,
  useUpdateWholesaleSellerMutation,
  useUploadWholesaleDocumentMutation,
  type DocumentKind,
  type SellerKind,
  type SellerStatus,
  type WholesaleSeller,
  type WholesaleSellerInput,
} from './api';

const STATUS_TONE: Record<SellerStatus, BadgeTone> = {
  draft: 'neutral',
  pending: 'info',
  approved: 'success',
  rejected: 'warning',
  suspended: 'danger',
};

interface Form {
  kinds: SellerKind[];
  legal_name: string;
  registration_type: string;
  registration_number: string;
  gstin: string;
  warehouse_address: string;
  warehouse_pincode: string;
  brands: string;
  min_order_value: string;
  pincodes: string;
  service_radius_km: string;
  own_delivery: boolean;
  platform_delivery: boolean;
  delivery_charge: string;
  free_delivery_above: string;
  allows_pickup: boolean;
  dispatch_days: string;
  return_policy: string;
  cancellation_policy: string;
  payment_terms: string;
}

function formFrom(s: WholesaleSeller): Form {
  return {
    kinds: s.kinds,
    legal_name: s.legal_name,
    registration_type: s.registration_type,
    registration_number: s.registration_number,
    gstin: s.gstin,
    warehouse_address: s.warehouse_address,
    warehouse_pincode: s.warehouse_pincode,
    brands: s.brands,
    min_order_value: Number(s.min_order_value) ? String(Number(s.min_order_value)) : '',
    pincodes: s.serviceable_pincodes.join(', '),
    service_radius_km: s.service_radius_km ? String(Number(s.service_radius_km)) : '',
    own_delivery: s.own_delivery,
    platform_delivery: s.platform_delivery,
    delivery_charge: Number(s.delivery_charge ?? 0) ? String(Number(s.delivery_charge)) : '',
    free_delivery_above: s.free_delivery_above ? String(Number(s.free_delivery_above)) : '',
    allows_pickup: s.allows_pickup ?? false,
    dispatch_days: String(s.dispatch_days),
    return_policy: s.return_policy,
    cancellation_policy: s.cancellation_policy,
    payment_terms: s.payment_terms,
  };
}

function inputFrom(f: Form): WholesaleSellerInput {
  return {
    kinds: f.kinds,
    legal_name: f.legal_name.trim(),
    registration_type: f.registration_type.trim(),
    registration_number: f.registration_number.trim(),
    gstin: f.gstin.trim().toUpperCase(),
    warehouse_address: f.warehouse_address.trim(),
    warehouse_pincode: f.warehouse_pincode.trim(),
    brands: f.brands.trim(),
    min_order_value: f.min_order_value.trim() || '0',
    serviceable_pincodes: f.pincodes.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean),
    service_radius_km: f.service_radius_km.trim() || null,
    own_delivery: f.own_delivery,
    platform_delivery: f.platform_delivery,
    delivery_charge: f.delivery_charge.trim() || '0',
    free_delivery_above: f.free_delivery_above.trim() || null,
    allows_pickup: f.allows_pickup,
    dispatch_days: Number(f.dispatch_days) || 0,
    return_policy: f.return_policy.trim(),
    cancellation_policy: f.cancellation_policy.trim(),
    payment_terms: f.payment_terms.trim(),
  };
}

function StatusBanner({ seller }: { seller: WholesaleSeller }) {
  const map: Record<SellerStatus, { icon: JSX.Element; title: string; body: string }> = {
    draft: {
      icon: <Warehouse className="h-5 w-5 text-ink-subtle" />,
      title: 'Sell to other businesses',
      body: 'Fill in your wholesale details and send them for review. Your shop keeps selling to customers as it does now.',
    },
    pending: {
      icon: <Clock className="h-5 w-5 text-sky-600" />,
      title: 'Waiting for review',
      body: 'Our team checks your GSTIN and documents, usually within 2 working days. You can still correct details.',
    },
    approved: {
      icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" />,
      title: 'You can sell wholesale',
      body: 'Add bulk offers from Wholesale catalogue. Changing your business type, GSTIN or legal name sends the application for review again.',
    },
    rejected: {
      icon: <XCircle className="h-5 w-5 text-amber-600" />,
      title: 'Changes needed',
      body: 'Fix what the review asks for below and send it again.',
    },
    suspended: {
      icon: <XCircle className="h-5 w-5 text-red-600" />,
      title: 'Wholesale selling is suspended',
      body: 'Your offers are hidden from buyers. Contact support to sort it out.',
    },
  };
  const m = map[seller.status];
  return (
    <Card className="flex items-start gap-3 p-4">
      {m.icon}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{m.title}</p>
          <Badge tone={STATUS_TONE[seller.status]}>{seller.status_label}</Badge>
        </div>
        <p className="text-sm text-ink-subtle">{m.body}</p>
        {seller.review_note && (seller.status === 'rejected' || seller.status === 'suspended') && (
          <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="note">
            <span className="font-medium">From the review team:</span> {seller.review_note}
          </p>
        )}
        {seller.submitted_at && <p className="text-xs text-ink-subtle">Sent {formatDate(seller.submitted_at)}</p>}
      </div>
    </Card>
  );
}

function Documents({ seller }: { seller: WholesaleSeller }) {
  const toast = useToast();
  const role = useAppSelector((s) => s.auth.business?.role ?? 'owner');
  const [kind, setKind] = useState<DocumentKind>('gst_certificate');
  const [upload, uploadState] = useUploadWholesaleDocumentMutation();
  const [remove] = useDeleteWholesaleDocumentMutation();
  const [fileError, setFileError] = useState<string | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);
  const locked = seller.status === 'pending' || seller.status === 'approved';

  if (role !== 'owner') {
    return <p className="text-sm text-ink-subtle">Only the shop owner can see and upload verification documents.</p>;
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(undefined);
    try {
      await upload({ kind, file }).unwrap();
      toast.success('Document uploaded', file.name);
    } catch (err) {
      const message = isApiError(err) ? err.fieldErrors.file ?? err.fieldErrors.kind : undefined;
      if (message) setFileError(message);
      else toast.error('Could not upload', err);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      {seller.documents.length === 0 ? (
        <EmptyState icon={<FileText className="h-5 w-5" />} title="No documents yet" description="Upload your GST certificate and business registration. PDF, JPG or PNG, up to 10 MB." />
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {seller.documents.map((d) => (
            <li key={d.id} className="flex items-center gap-3 p-3 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-ink-subtle" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{d.kind_label}</p>
                <p className="truncate text-xs text-ink-subtle">
                  {d.original_name} · {formatDate(d.uploaded_at)}
                </p>
              </div>
              {!locked && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${d.kind_label}`}
                  onClick={async () => {
                    try {
                      await remove(d.id).unwrap();
                    } catch (err) {
                      toast.error('Could not remove', err);
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {seller.status !== 'suspended' && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label="Document" className="sm:w-64">
            <Select value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
              {(Object.keys(DOCUMENT_LABELS) as DocumentKind[]).map((k) => (
                <option key={k} value={k}>
                  {DOCUMENT_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" aria-label="Choose document file" onChange={(e) => void onFile(e.target.files?.[0])} />
          <Button variant="outline" leftIcon={<Upload className="h-4 w-4" />} loading={uploadState.isLoading} onClick={() => fileRef.current?.click()}>
            Upload
          </Button>
        </div>
      )}
      {fileError && (
        <p className="text-xs text-red-600" role="alert">
          {fileError}
        </p>
      )}
    </div>
  );
}

export function WholesaleSellerPage() {
  const toast = useToast();
  const dispatch = useAppDispatch();
  const business = useAppSelector((s) => s.auth.business);
  const { data: seller, isLoading, error, refetch } = useGetWholesaleSellerQuery();
  const [save, saveState] = useUpdateWholesaleSellerMutation();
  const [submit, submitState] = useSubmitWholesaleSellerMutation();
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Filled from the server once: a later refetch (after each save) must not wipe what the vendor is typing.
  useEffect(() => {
    if (seller && !form) setForm(formFrom(seller));
  }, [seller, form]);

  // Keep the menu in step (Wholesale catalogue appears once approved) without signing in again.
  useEffect(() => {
    if (!seller || !business) return;
    const next = { canSell: seller.can_sell, canBuy: business.wholesale?.canBuy, status: seller.status };
    if (business.wholesale?.canSell !== next.canSell || business.wholesale?.status !== next.status) {
      dispatch(businessLoaded({ ...business, wholesale: next }));
    }
  }, [seller, business, dispatch]);

  if (isLoading || (!form && !error)) {
    return (
      <>
        <PageHeader title="Wholesale selling" />
        <Skeleton className="h-64 w-full" />
      </>
    );
  }
  if (error || !seller || !form) {
    return (
      <>
        <PageHeader title="Wholesale selling" />
        <EmptyState title="Could not load your wholesale details" description={isApiError(error) ? error.message : undefined} action={<Button onClick={refetch}>Try again</Button>} />
      </>
    );
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setErrors((e) => {
      const apiKey = key === 'pincodes' ? 'serviceable_pincodes' : key;
      const { [apiKey]: _gone, ...rest } = e;
      return rest;
    });
  };
  const toggleKind = (k: SellerKind) => set('kinds', form.kinds.includes(k) ? form.kinds.filter((x) => x !== k) : [...form.kinds, k]);
  const err = (key: string): string | undefined => errors[key];
  const editable = seller.status !== 'suspended';
  const canSubmit = seller.status === 'draft' || seller.status === 'rejected';

  const persist = async (): Promise<boolean> => {
    try {
      await save(inputFrom(form)).unwrap();
      setErrors({});
      return true;
    } catch (e) {
      if (isApiError(e) && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      else toast.error('Could not save', e);
      return false;
    }
  };

  const onSave = async () => {
    if (await persist()) toast.success('Saved', canSubmit ? 'Send it for review when it is complete.' : undefined);
  };

  const onSubmit = async () => {
    if (!(await persist())) return;
    try {
      const s = await submit().unwrap();
      toast.success(s.status === 'approved' ? 'Approved' : 'Sent for review', s.status === 'approved' ? 'You can add wholesale offers now.' : 'We will let you know when it is checked.');
    } catch (e) {
      if (isApiError(e) && Object.keys(e.fieldErrors).length) {
        setErrors(e.fieldErrors);
        toast.warning('A few things are missing', 'See the highlighted fields.');
      } else toast.error('Could not send', e);
    }
  };

  const missing = seller.missing ?? {};

  return (
    <>
      <PageHeader
        title="Wholesale selling"
        description="Sell in bulk to other shops on TheNearByShop, alongside your retail sales."
        actions={
          editable ? (
            <div className="flex gap-2">
              <Button variant="outline" loading={saveState.isLoading && !submitState.isLoading} onClick={onSave}>
                Save
              </Button>
              {canSubmit && (
                <Button loading={submitState.isLoading} onClick={onSubmit}>
                  Send for review
                </Button>
              )}
            </div>
          ) : undefined
        }
      />
      <div className="space-y-4">
        <StatusBanner seller={seller} />
        {canSubmit && Object.keys(missing).length > 0 && (
          <Card className="p-4">
            <p className="text-sm font-medium">Still needed before you can send it</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-subtle">
              {Object.entries(missing).map(([k, v]) => (
                <li key={k}>{v}</li>
              ))}
            </ul>
          </Card>
        )}
        <fieldset disabled={!editable} className="space-y-4">
          <Card className="space-y-4 p-4">
            <h2 className="font-semibold">Business</h2>
            <div>
              <p className="mb-1.5 text-sm font-medium">
                What you do <span className="text-red-600">*</span>
              </p>
              <div className="flex flex-wrap gap-4">
                {(Object.keys(KIND_LABELS) as SellerKind[]).map((k) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={form.kinds.includes(k)} onChange={() => toggleKind(k)} />
                    {KIND_LABELS[k]}
                  </label>
                ))}
              </div>
              {err('kinds') && <p className="mt-1 text-xs text-red-600">{err('kinds')}</p>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Registered business name" required error={err('legal_name')}>
                <Input value={form.legal_name} onChange={(e) => set('legal_name', e.target.value)} maxLength={255} />
              </Field>
              <Field label="GSTIN" required error={err('gstin')} hint="15 characters, e.g. 07ABCDE1234F1Z5.">
                <Input value={form.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} autoCapitalize="characters" spellCheck={false} />
              </Field>
              <Field label="Business type" hint="Proprietorship, partnership, LLP, private limited…" error={err('registration_type')}>
                <Input value={form.registration_type} onChange={(e) => set('registration_type', e.target.value)} maxLength={40} />
              </Field>
              <Field label="Registration number" error={err('registration_number')}>
                <Input value={form.registration_number} onChange={(e) => set('registration_number', e.target.value)} maxLength={60} />
              </Field>
              <Field label="Brands you carry" hint="Comma separated." className="sm:col-span-2" error={err('brands')}>
                <Input value={form.brands} onChange={(e) => set('brands', e.target.value)} maxLength={500} placeholder="Parle, Britannia, Tata" />
              </Field>
            </div>
          </Card>

          <Card className="space-y-4 p-4">
            <h2 className="font-semibold">Warehouse and delivery</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Dispatch address" required className="sm:col-span-2" error={err('warehouse_address')}>
                <Textarea value={form.warehouse_address} onChange={(e) => set('warehouse_address', e.target.value)} rows={2} />
              </Field>
              <Field label="Dispatch PIN code" required error={err('warehouse_pincode')}>
                <Input inputMode="numeric" value={form.warehouse_pincode} onChange={(e) => set('warehouse_pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} />
              </Field>
              <Field label="Days to dispatch" hint="Working days from order to dispatch." error={err('dispatch_days')}>
                <Input inputMode="numeric" value={form.dispatch_days} onChange={(e) => set('dispatch_days', e.target.value.replace(/\D/g, ''))} />
              </Field>
              <Field label="PIN codes you deliver to" className="sm:col-span-2" hint="Separate with commas or spaces." error={err('serviceable_pincodes')}>
                <Textarea value={form.pincodes} onChange={(e) => set('pincodes', e.target.value)} rows={2} placeholder="110020, 110019" />
              </Field>
              <Field label="Or deliver within (km)" hint="Leave empty to use only the PIN codes." error={err('service_radius_km')}>
                <Input inputMode="decimal" value={form.service_radius_km} onChange={(e) => set('service_radius_km', e.target.value)} />
              </Field>
              <Field label="Minimum order (₹)" hint="Per order from your shop. Leave empty for none." error={err('min_order_value')}>
                <Input inputMode="decimal" value={form.min_order_value} onChange={(e) => set('min_order_value', e.target.value)} />
              </Field>
              <div className="space-y-2 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={form.own_delivery} onChange={(e) => set('own_delivery', e.target.checked)} />I deliver with my own vehicles
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={form.platform_delivery} onChange={(e) => set('platform_delivery', e.target.checked)} />I want TheNearByShop to arrange bulk delivery
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={form.allows_pickup} onChange={(e) => set('allows_pickup', e.target.checked)} />Buyers may collect orders from me
                </label>
                {err('own_delivery') && <p className="text-xs text-red-600">{err('own_delivery')}</p>}
              </div>
              {form.own_delivery && (
                <>
                  <Field label="My delivery charge per order (₹)" hint="Leave empty for free delivery." error={err('delivery_charge')}>
                    <Input inputMode="decimal" value={form.delivery_charge} onChange={(e) => set('delivery_charge', e.target.value)} />
                  </Field>
                  <Field label="Free delivery above (₹)" hint="Order value before GST. Leave empty to always charge." error={err('free_delivery_above')}>
                    <Input inputMode="decimal" value={form.free_delivery_above} onChange={(e) => set('free_delivery_above', e.target.value)} />
                  </Field>
                </>
              )}
            </div>
          </Card>

          <Card className="space-y-4 p-4">
            <h2 className="font-semibold">Policies</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Returns" error={err('return_policy')}>
                <Textarea value={form.return_policy} onChange={(e) => set('return_policy', e.target.value)} placeholder="Damaged goods replaced if reported on delivery." />
              </Field>
              <Field label="Cancellations" error={err('cancellation_policy')}>
                <Textarea value={form.cancellation_policy} onChange={(e) => set('cancellation_policy', e.target.value)} placeholder="Free before dispatch." />
              </Field>
              <Field label="Payment terms" className="sm:col-span-2" hint="For now every order is paid in advance online; this is shown to buyers for later." error={err('payment_terms')}>
                <Input value={form.payment_terms} onChange={(e) => set('payment_terms', e.target.value)} maxLength={255} />
              </Field>
            </div>
          </Card>
        </fieldset>

        <Card className="space-y-3 p-4">
          <h2 className="font-semibold">Verification documents</h2>
          <Documents seller={seller} />
        </Card>
      </div>
    </>
  );
}
