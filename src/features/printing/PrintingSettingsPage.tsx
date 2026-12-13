import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Dialog, Field, Input, Select, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { ErrorState } from '@/components/feedback/ErrorState';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useToast } from '@/hooks/useToast';
import { formatCurrency } from '@/utils/format';
import type { PrintRateCard, PrintShopSettings, PrintVolumeTier } from '@/types/api';
import { PrintersCard } from './PrintersCard';
import { CounterQrCard } from './CounterQrCard';
import { useDeleteRateCardMutation, useGetPrintSettingsQuery, useListRateCardsQuery, useSaveRateCardMutation, useUpdatePrintSettingsMutation } from './api';

const COLOR = { BW: 'Black & white', COLOR: 'Colour' } as const;
const SIDED = { SINGLE: 'Single-sided', DOUBLE: 'Double-sided' } as const;
const BINDING = { NONE: 'No binding', STAPLED: 'Stapled', SPIRAL: 'Spiral binding', HARDBOUND: 'Hard binding' } as const;
const SIZES = ['A4', 'A3', 'A5', 'LEGAL', 'LETTER'] as const;

export function PrintingSettingsPage() {
  return (
    <>
      <PageHeader backTo="/printing" title="Printing prices & settings" description="What customers can order from you, and how it's priced." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <SettingsCard />
        <RateCardsCard />
      </div>
      <div className="mt-5">
        <CounterQrCard />
      </div>
      <div className="mt-5">
        <PrintersCard />
      </div>
    </>
  );
}

function SettingsCard() {
  const toast = useToast();
  const { data, isLoading, error, refetch } = useGetPrintSettingsQuery();
  const [save, state] = useUpdatePrintSettingsMutation();
  const [form, setForm] = useState<PrintShopSettings | null>(null);
  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !form) return <Skeleton className="h-96 w-full" />;
  const set = <K extends keyof PrintShopSettings>(key: K, value: PrintShopSettings[K]) => setForm({ ...form, [key]: value });
  const invalid = !form.supports_pickup && !form.supports_delivery;
  const threshold = Number(form.heavy_ink_threshold ?? 30);
  const inkOn = form.check_ink_coverage ?? false;
  const badThreshold = inkOn && !Number.isInteger(threshold) || threshold < 5 || threshold > 95;
  const badMoney = [form.minimum_order_amount, form.sensitive_fee_per_file, form.sensitive_fee_per_page].some((v) => !moneyValid(v));

  const submit = async () => {
    try {
      await save({
        is_accepting_orders: form.is_accepting_orders,
        auto_accept_orders: form.auto_accept_orders,
        supports_pickup: form.supports_pickup,
        supports_delivery: form.supports_delivery,
        accepts_cash: form.accepts_cash,
        pickup_instructions: form.pickup_instructions,
        service_radius_km: Number(form.service_radius_km),
        turnaround_minutes_min: Number(form.turnaround_minutes_min),
        turnaround_minutes_max: Number(form.turnaround_minutes_max),
        minimum_order_amount: money(form.minimum_order_amount),
        sensitive_fee_per_file: money(form.sensitive_fee_per_file),
        sensitive_fee_per_page: money(form.sensitive_fee_per_page),
        print_order_sheets: form.print_order_sheets ?? true,
        check_ink_coverage: inkOn,
        heavy_ink_threshold: Number(form.heavy_ink_threshold ?? 30),
      }).unwrap();
      toast.success('Printing settings saved');
    } catch (err) {
      toast.error('Could not save settings', err);
    }
  };

  const toggle = (key: 'is_accepting_orders' | 'auto_accept_orders' | 'supports_pickup' | 'supports_delivery' | 'accepts_cash' | 'print_order_sheets' | 'check_ink_coverage', label: string, hint: string) => (
    <label className="flex items-start gap-3 py-2">
      <Checkbox checked={form[key] ?? key !== 'check_ink_coverage'} onChange={(e) => set(key, e.target.checked)} className="mt-0.5" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
    </label>
  );

  return (
    <Card>
      <CardHeader title="Order options" />
      <CardBody className="space-y-2">
        {toggle('is_accepting_orders', 'Accepting printing orders', 'Turn off to stop new orders, e.g. when the printer is down.')}
        {toggle('supports_pickup', 'Self pickup', 'Customers collect from your shop with a pickup code. No delivery charge.')}
        {toggle('supports_delivery', 'Home delivery', 'A TheNearByShop delivery partner collects and delivers. The customer pays the delivery charge.')}
        {toggle('accepts_cash', 'Accept cash', 'Customers who order by scanning your counter QR code may pay in cash. All other orders are paid online.')}
        {toggle('auto_accept_orders', 'Accept fully priced orders automatically', 'Quoted orders always wait for your price.')}
        {toggle('print_order_sheets', 'Print TheNearByShop order sheets', 'A cover sheet with the order details goes on top of every delivery and pickup bundle, and a back sheet at the bottom. With automatic printing they print by themselves.')}
        {toggle('check_ink_coverage', 'Check ink on uploaded pages', 'Each page of an uploaded PDF or photo is measured, so pages full of pictures or dark backgrounds can cost the extra you set on each price. Word, PowerPoint and Excel files are not checked.')}
        {invalid && <p className="text-sm text-red-600">Offer at least one of self pickup or home delivery.</p>}
        <div className="grid gap-3 pt-2 sm:grid-cols-3">
          <Field label="Delivery radius (km)">
            <Input inputMode="numeric" value={String(form.service_radius_km)} onChange={(e) => set('service_radius_km', Number(e.target.value.replace(/\D/g, '')) || 0)} />
          </Field>
          <Field label="Ready in, from (min)">
            <Input inputMode="numeric" value={String(form.turnaround_minutes_min)} onChange={(e) => set('turnaround_minutes_min', Number(e.target.value.replace(/\D/g, '')) || 0)} />
          </Field>
          <Field label="to (min)">
            <Input inputMode="numeric" value={String(form.turnaround_minutes_max)} onChange={(e) => set('turnaround_minutes_max', Number(e.target.value.replace(/\D/g, '')) || 0)} />
          </Field>
          <Field label="Minimum order (₹)" hint="Smaller orders are charged this much. 0 for none.">
            <Input inputMode="decimal" aria-label="Minimum order amount" value={String(form.minimum_order_amount ?? '0')} onChange={(e) => set('minimum_order_amount', e.target.value)} />
          </Field>
          <Field label="Sensitive file fee (₹)" hint="Per file the customer marks sensitive.">
            <Input inputMode="decimal" aria-label="Sensitive fee per file" value={String(form.sensitive_fee_per_file ?? '0')} onChange={(e) => set('sensitive_fee_per_file', e.target.value)} />
          </Field>
          <Field label="Sensitive page fee (₹)" hint="Per printed page of a sensitive file.">
            <Input inputMode="decimal" aria-label="Sensitive fee per page" value={String(form.sensitive_fee_per_page ?? '0')} onChange={(e) => set('sensitive_fee_per_page', e.target.value)} />
          </Field>
          {inkOn && <Field label="Ink-heavy from (%)" hint="Pages with at least this much ink cost each price's ink-heavy extra. Text is about 5-10%, a big picture 30-45%.">
            <Input inputMode="numeric" aria-label="Ink-heavy threshold" value={String(form.heavy_ink_threshold ?? 30)} onChange={(e) => set('heavy_ink_threshold', Number(e.target.value.replace(/\D/g, '')) || 0)} />
          </Field>}
          {badMoney && <p className="text-sm text-red-600 sm:col-span-3">Enter amounts like 20 or 2.50.</p>}
          {badThreshold && <p className="text-sm text-red-600 sm:col-span-3">Ink-heavy needs a value from 5 to 95%.</p>}
          <Field label="Pickup instructions" className="sm:col-span-3" hint="Shown to customers collecting from your shop.">
            <Input value={form.pickup_instructions} maxLength={255} onChange={(e) => set('pickup_instructions', e.target.value)} placeholder="e.g. Counter 2, next to the stationery shelf" />
          </Field>
        </div>
        <p className="text-xs text-ink-subtle">
          Customers can upload up to {form.max_files_per_order} files of {form.max_file_size_mb} MB each.
        </p>
        <p className="text-xs text-ink-subtle">
          Sensitive files are deleted as soon as the order closes. Once one is sent to your print station, only the printer gets it: staff can’t open it on screen.
        </p>
        <Button onClick={submit} loading={state.isLoading} disabled={invalid || badMoney || badThreshold || form.turnaround_minutes_min > form.turnaround_minutes_max}>
          Save settings
        </Button>
      </CardBody>
    </Card>
  );
}

const moneyValid = (v: unknown) => /^\d+(\.\d{1,2})?$/.test(String(v ?? '0').trim() || '0');
const money = (v: unknown) => String(v ?? '0').trim() || '0';
const MAX_TIERS = 6;

/** Problems with a rate card's volume tiers, or '' when they're fine. Mirrors the API's checks. */
export function tierProblem(tiers: PrintVolumeTier[], basePrice: unknown): string {
  if (tiers.length > MAX_TIERS) return `Up to ${MAX_TIERS} volume prices.`;
  const seen = new Set<number>();
  for (const t of tiers) {
    if (!Number.isInteger(Number(t.min_pages)) || Number(t.min_pages) < 2) return 'Volume prices start from 2 pages or more.';
    if (seen.has(Number(t.min_pages))) return 'Each volume price needs a different page count.';
    seen.add(Number(t.min_pages));
    if (!moneyValid(t.price_per_page) || String(t.price_per_page).trim() === '') return 'Enter volume prices like 1.50.';
    if (Number(basePrice) > 0 && Number(t.price_per_page) > Number(basePrice)) return 'A volume price should not be more than the normal price.';
  }
  return '';
}

/** Tiers sorted by page count, with numbers as the API expects. */
export function cleanTiers(tiers: PrintVolumeTier[]): PrintVolumeTier[] {
  return [...tiers]
    .map((t) => ({ min_pages: Number(t.min_pages), price_per_page: String(t.price_per_page).trim() }))
    .sort((a, b) => a.min_pages - b.min_pages);
}

const emptyCard: Partial<PrintRateCard> = { color_mode: 'BW', paper_size: 'A4', sided: 'SINGLE', binding: 'NONE', price_per_page: '', binding_fee: '0', volume_tiers: [], heavy_page_fee: '0', is_active: true };

function RateCardsCard() {
  const toast = useToast();
  const inkOn = useGetPrintSettingsQuery().data?.check_ink_coverage ?? false;
  const { data, isLoading, error, refetch } = useListRateCardsQuery();
  const [saveCard, saveState] = useSaveRateCardMutation();
  const [deleteCard, deleteState] = useDeleteRateCardMutation();
  const [editing, setEditing] = useState<Partial<PrintRateCard> | null>(null);
  const [removing, setRemoving] = useState<PrintRateCard | null>(null);

  const priceValid = (v: unknown) => /^\d+(\.\d{1,2})?$/.test(String(v ?? '').trim());
  const tiers = editing?.volume_tiers ?? [];
  const tiersError = editing ? tierProblem(tiers, editing.price_per_page) : '';
  const canSave = editing && priceValid(editing.price_per_page) && Number(editing.price_per_page) > 0 && (editing.binding === 'NONE' || priceValid(editing.binding_fee)) && moneyValid(editing.heavy_page_fee) && !tiersError;
  const setTier = (i: number, patch: Partial<PrintVolumeTier>) =>
    editing && setEditing({ ...editing, volume_tiers: tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)) });

  const submit = async () => {
    if (!editing) return;
    try {
      await saveCard({ ...editing, binding_fee: editing.binding === 'NONE' ? '0' : editing.binding_fee, volume_tiers: cleanTiers(tiers), heavy_page_fee: money(editing.heavy_page_fee) }).unwrap();
      toast.success('Price saved');
      setEditing(null);
    } catch (err) {
      toast.error('Could not save the price', err);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Per-page prices"
        description="Orders whose options all have a price here are priced instantly. Anything else comes to you for a quotation."
        actions={
          <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ ...emptyCard })}>
            Add price
          </Button>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <CardBody>
          <Skeleton className="h-40 w-full" />
        </CardBody>
      ) : !data?.length ? (
        <EmptyState title="No prices yet" description="Add at least black & white A4 so simple orders can be priced automatically." />
      ) : (
        <ul className="divide-y divide-line" aria-label="Per-page prices">
          {data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {COLOR[c.color_mode]} · {c.paper_size} · {SIDED[c.sided]}
                </p>
                <p className="text-xs text-ink-subtle">
                  {BINDING[c.binding]}
                  {c.binding !== 'NONE' && ` (+${formatCurrency(c.binding_fee)} per copy)`}
                  {Number(c.heavy_page_fee ?? 0) > 0 && ` · +${formatCurrency(c.heavy_page_fee ?? 0)} per ink-heavy page`}
                </p>
                {!!c.volume_tiers?.length && (
                  <p className="text-xs text-ink-muted">
                    {c.volume_tiers.map((t) => `${t.min_pages}+ pages: ${formatCurrency(t.price_per_page)}`).join(' · ')}
                  </p>
                )}
              </div>
              <span className="font-semibold tabular">{formatCurrency(c.price_per_page)}/page</span>
              {!c.is_active && <Badge tone="neutral">Off</Badge>}
              <Button size="icon" variant="ghost" aria-label={`Edit ${COLOR[c.color_mode]} ${c.paper_size} ${SIDED[c.sided]}`} onClick={() => setEditing({ ...c })}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" aria-label={`Delete ${COLOR[c.color_mode]} ${c.paper_size} ${SIDED[c.sided]}`} onClick={() => setRemoving(c)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit price' : 'Add price'}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={submit} loading={saveState.isLoading} disabled={!canSave}>
              Save
            </Button>
          </>
        }
      >
        {editing && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Print">
              <Select value={editing.color_mode} onChange={(e) => setEditing({ ...editing, color_mode: e.target.value as PrintRateCard['color_mode'] })}>
                {Object.entries(COLOR).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
            <Field label="Paper size">
              <Select value={editing.paper_size} onChange={(e) => setEditing({ ...editing, paper_size: e.target.value as PrintRateCard['paper_size'] })}>
                {SIZES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Sides">
              <Select value={editing.sided} onChange={(e) => setEditing({ ...editing, sided: e.target.value as PrintRateCard['sided'] })}>
                {Object.entries(SIDED).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
            <Field label="Binding">
              <Select value={editing.binding} onChange={(e) => setEditing({ ...editing, binding: e.target.value as PrintRateCard['binding'] })}>
                {Object.entries(BINDING).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
            <Field label="Price per page (₹)" required>
              <Input inputMode="decimal" value={String(editing.price_per_page ?? '')} onChange={(e) => setEditing({ ...editing, price_per_page: e.target.value })} data-autofocus />
            </Field>
            {editing.binding !== 'NONE' && (
              <Field label="Binding charge per copy (₹)">
                <Input inputMode="decimal" value={String(editing.binding_fee ?? '')} onChange={(e) => setEditing({ ...editing, binding_fee: e.target.value })} />
              </Field>
            )}
            <Field label="Extra per ink-heavy page (₹)" hint="Pages full of pictures, figures or dark backgrounds, checked automatically when the customer uploads. 0 for no extra.">
              <Input inputMode="decimal" aria-label="Extra per ink-heavy page" value={String(editing.heavy_page_fee ?? '0')} onChange={(e) => setEditing({ ...editing, heavy_page_fee: e.target.value })} />
            </Field>
            {!inkOn && (
              <p className="text-xs text-amber-700 sm:col-span-2 dark:text-amber-300">Turn on “Check ink on uploaded pages” in Order options for the ink-heavy extra to apply.</p>
            )}
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium">Volume prices</legend>
              <p className="text-xs text-ink-muted">
                Cheaper per page for bigger orders. Once an order prints this many pages with these options (copies count), every page costs the lower price.
              </p>
              {tiers.map((t, i) => (
                <div key={i} className="flex items-end gap-2">
                  <Field label="From pages" className="flex-1">
                    <Input inputMode="numeric" aria-label={`Volume price ${i + 1} from pages`} value={String(t.min_pages ?? '')} onChange={(e) => setTier(i, { min_pages: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                  </Field>
                  <Field label="Volume price (₹)" className="flex-1">
                    <Input inputMode="decimal" aria-label={`Volume price ${i + 1} per page`} value={String(t.price_per_page ?? '')} onChange={(e) => setTier(i, { price_per_page: e.target.value })} />
                  </Field>
                  <Button size="icon" variant="ghost" aria-label={`Remove volume price ${i + 1}`} onClick={() => setEditing({ ...editing, volume_tiers: tiers.filter((_, k) => k !== i) })}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {tiersError && <p className="text-sm text-red-600">{tiersError}</p>}
              {tiers.length < MAX_TIERS && (
                <Button size="sm" variant="outline" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing({ ...editing, volume_tiers: [...tiers, { min_pages: tiers.length ? Number(tiers[tiers.length - 1].min_pages) * 2 || 100 : 50, price_per_page: '' }] })}>
                  Add volume price
                </Button>
              )}
            </fieldset>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={editing.is_active ?? true} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })} /> Available to customers
            </label>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await deleteCard(removing.id).unwrap();
            setRemoving(null);
          } catch (err) {
            toast.error('Could not delete the price', err);
          }
        }}
        loading={deleteState.isLoading}
        tone="danger"
        title="Delete this price?"
        description="Orders needing these options will come to you for a quotation instead."
        confirmLabel="Delete"
      />
    </Card>
  );
}
