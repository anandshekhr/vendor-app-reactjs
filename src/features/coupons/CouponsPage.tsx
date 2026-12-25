import { useEffect, useState } from 'react';
import { BadgePercent, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Checkbox, ConfirmDialog, Dialog, Field, Input, Select, Switch, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/tables/Pagination';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import type { ShopCoupon, ShopCouponStatus } from '@/types/api';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import { useCreateCouponMutation, useDeleteCouponMutation, useListCouponsQuery, useUpdateCouponMutation } from './api';
import { discountLabel, formErrors, formFrom, inputFrom, rulesLabel, STATUS_LABEL, STATUS_TONE, type CouponForm } from './coupons';

type Filter = 'all' | ShopCouponStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Live' },
  { value: 'scheduled', label: 'Starts later' },
  { value: 'expired', label: 'Ended' },
  { value: 'off', label: 'Switched off' },
];

function CouponDialog({ open, coupon, onClose }: { open: boolean; coupon: ShopCoupon | null; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<CouponForm>(() => formFrom(null));
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [create, createState] = useCreateCouponMutation();
  const [update, updateState] = useUpdateCouponMutation();

  useEffect(() => {
    if (!open) return;
    setForm(formFrom(coupon));
    setTouched(false);
    setServerErrors({});
  }, [open, coupon]);

  const set = <K extends keyof CouponForm>(key: K, value: CouponForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerErrors((e) => {
      const { [key]: _gone, ...rest } = e;
      return rest;
    });
  };

  const local = formErrors(form);
  const error = (key: keyof CouponForm, apiKey: string = key) => (touched ? local[key] : undefined) ?? serverErrors[apiKey];

  const save = async () => {
    setTouched(true);
    if (Object.keys(local).length) return;
    const body = inputFrom(form);
    try {
      if (coupon) {
        await update({ id: coupon.id, ...body }).unwrap();
        toast.success('Coupon saved', body.code);
      } else {
        await create(body).unwrap();
        toast.success(`${body.code} created`, form.active ? 'Customers can use it at checkout from the first day.' : 'It stays switched off until you turn it on.');
      }
      onClose();
    } catch (err) {
      const fields = isApiError(err) ? err.fieldErrors : {};
      // The API names the dates valid_from / valid_to; the form shows them as starts / ends.
      const mapped: Record<string, string> = { ...fields };
      // The error parser keeps a top-level "code" for the API's error code, so the coupon-code field's
      // messages (a list) are read from the raw response.
      const rawCode = isApiError(err) ? (err.raw as Record<string, unknown> | undefined)?.code : undefined;
      if (Array.isArray(rawCode) && rawCode.length) mapped.code = rawCode.join(' ');
      if (fields.valid_from) mapped.starts = fields.valid_from;
      if (fields.valid_to) mapped.ends = fields.valid_to;
      if (Object.keys(mapped).length) setServerErrors(mapped);
      else toast.error(coupon ? 'Could not save' : 'Could not create the coupon', err);
    }
  };

  const percent = form.discount_type === 'percentage';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={coupon ? `Edit ${coupon.code}` : 'New coupon'}
      description="Works only on your shop's items, and only your shop gives the discount."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={createState.isLoading || updateState.isLoading} onClick={save}>
            {coupon ? 'Save' : 'Create coupon'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" required hint="What customers type at checkout, e.g. DIWALI20." error={error('code')}>
          <Input value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} maxLength={20} autoFocus autoCapitalize="characters" spellCheck={false} />
        </Field>
        <Field label="Note for you" hint="Not shown to customers." error={error('description')}>
          <Input value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={255} placeholder="Festive offer" />
        </Field>
        <Field label="Discount type" required>
          <Select value={form.discount_type} onChange={(e) => set('discount_type', e.target.value as CouponForm['discount_type'])}>
            <option value="percentage">Percentage off</option>
            <option value="fixed">Amount off (₹)</option>
          </Select>
        </Field>
        <Field label={percent ? 'Discount (%)' : 'Discount (₹)'} required error={error('discount_value')}>
          <Input inputMode="decimal" value={form.discount_value} onChange={(e) => set('discount_value', e.target.value)} placeholder={percent ? '10' : '50'} />
        </Field>
        {percent && (
          <Field label="Most it can take off (₹)" hint="Leave empty for no cap." error={error('max_discount')}>
            <Input inputMode="decimal" value={form.max_discount} onChange={(e) => set('max_discount', e.target.value)} placeholder="150" />
          </Field>
        )}
        <Field label="Minimum order (₹)" hint="Counts only your shop's items in the cart." error={error('min_order_amount')}>
          <Input inputMode="decimal" value={form.min_order_amount} onChange={(e) => set('min_order_amount', e.target.value)} placeholder="0" />
        </Field>
        <Field label="First day" required error={error('starts', 'starts')}>
          <Input type="date" value={form.starts} onChange={(e) => set('starts', e.target.value)} />
        </Field>
        <Field label="Last day" required hint="It works until the end of this day." error={error('ends', 'ends')}>
          <Input type="date" value={form.ends} min={form.starts || undefined} onChange={(e) => set('ends', e.target.value)} />
        </Field>
        <Field label="Uses per customer" hint="Leave empty for no limit." error={error('per_customer_limit')}>
          <Input inputMode="numeric" value={form.per_customer_limit} onChange={(e) => set('per_customer_limit', e.target.value)} placeholder="1" />
        </Field>
        <Field label="Uses in all" hint="Leave empty for no limit." error={error('usage_limit')}>
          <Input inputMode="numeric" value={form.usage_limit} onChange={(e) => set('usage_limit', e.target.value)} placeholder="100" />
        </Field>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <Checkbox checked={form.new_customers_only} onChange={(e) => set('new_customers_only', e.target.checked)} />
          <span>
            First order only
            <span className="block text-xs text-ink-subtle">Only for customers who haven't ordered on TheNearByShop before.</span>
          </span>
        </label>
        <div className="flex items-center justify-between gap-3 rounded-md border border-line p-3 sm:col-span-2">
          <div className="text-sm">
            <p className="font-medium">Switched on</p>
            <p className="text-xs text-ink-subtle">Turn it off any time to stop new orders using it.</p>
          </div>
          <Switch checked={form.active} onChange={(v) => set('active', v)} label="Coupon switched on" />
        </div>
      </div>
    </Dialog>
  );
}

export function CouponsPage() {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, error, refetch } = useListCouponsQuery({ status: filter === 'all' ? undefined : filter, search: q, page });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ShopCoupon | null>(null);
  const [removing, setRemoving] = useState<ShopCoupon | null>(null);
  const [update] = useUpdateCouponMutation();
  const [remove, removeState] = useDeleteCouponMutation();

  useEffect(() => setPage(1), [filter, q]);

  const openDialog = (c: ShopCoupon | null) => {
    setEditing(c);
    setDialogOpen(true);
  };

  const toggle = async (c: ShopCoupon) => {
    try {
      await update({ id: c.id, active: !c.active }).unwrap();
      toast.success(c.active ? `${c.code} switched off` : `${c.code} switched on`, c.active ? 'New orders can no longer use it.' : undefined);
    } catch (err) {
      toast.error('Could not change the coupon', err);
    }
  };

  const filtered = filter !== 'all' || Boolean(q);

  return (
    <>
      <PageHeader
        title="Coupons"
        description="Discount codes for your shop. Customers enter them at checkout; they work only on your items, and only your shop gives the discount."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => openDialog(null)}>
            New coupon
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Tabs label="Coupon status" items={FILTERS} value={filter} onChange={setFilter} className="border-b-0" />
          <SearchInput value={search} onChange={setSearch} placeholder="Search codes" label="Search coupons" />
        </div>
        <DataTable
          rows={data?.results}
          loading={isLoading || isFetching}
          error={error}
          onRetry={refetch}
          rowKey={(c) => c.id}
          caption="Your coupons"
          empty={
            <EmptyState
              icon={<BadgePercent className="h-5 w-5" />}
              title={filtered ? 'No coupons here' : 'No coupons yet'}
              description={filtered ? 'Try another tab or search.' : 'Create a code like WELCOME10 to bring customers back or reward first orders.'}
            />
          }
          columns={[
            {
              key: 'code',
              header: 'Coupon',
              cell: (c) => (
                <div>
                  <p className="font-mono font-semibold tracking-wide">{c.code}</p>
                  <p className="text-xs text-ink-subtle">{c.description || discountLabel(c)}</p>
                  {/* Phones: status and usage here, their columns are hidden. */}
                  <div className="mt-1 flex flex-wrap items-center gap-2 md:hidden">
                    <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                    <span className="text-xs text-ink-subtle tabular">Used {formatNumber(c.used_count)}</span>
                  </div>
                </div>
              ),
            },
            {
              key: 'discount',
              header: 'Discount',
              cell: (c) => (
                <div>
                  <p className="font-medium">{discountLabel(c)}</p>
                  <p className="text-xs text-ink-subtle">{rulesLabel(c)}</p>
                </div>
              ),
            },
            {
              key: 'dates',
              header: 'Dates',
              hideOnMobile: true,
              cell: (c) => (
                <span className="tabular text-sm">
                  {formatDate(c.valid_from)} – {formatDate(c.valid_to)}
                </span>
              ),
            },
            {
              key: 'used',
              header: 'Used',
              align: 'right',
              hideOnMobile: true,
              cell: (c) => (
                <div className="tabular">
                  <p className="font-medium">
                    {formatNumber(c.used_count)}
                    {c.usage_limit > 0 && <span className="text-ink-subtle"> / {formatNumber(c.usage_limit)}</span>}
                  </p>
                  <p className="text-xs text-ink-subtle">{formatCurrency(c.discount_given)} given</p>
                </div>
              ),
            },
            { key: 'status', header: 'Status', hideOnMobile: true, cell: (c) => <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              cell: (c) => (
                <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
                  <Switch checked={c.active} onChange={() => void toggle(c)} label={c.active ? `Switch off ${c.code}` : `Switch on ${c.code}`} />
                  <Button size="sm" variant="ghost" aria-label={`Edit ${c.code}`} onClick={() => openDialog(c)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${c.code}`} onClick={() => setRemoving(c)}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
        {data && <Pagination page={page} count={data.count} pageSize={20} hasNext={Boolean(data.next)} onPageChange={setPage} />}
      </Card>
      <CouponDialog open={dialogOpen} coupon={editing} onClose={() => setDialogOpen(false)} />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        tone="danger"
        loading={removeState.isLoading}
        title={removing ? `Delete ${removing.code}?` : ''}
        description={
          removing && removing.used_count > 0
            ? 'Customers can no longer use it. Past orders keep showing the code and the discount they got.'
            : 'Customers can no longer use it.'
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove(removing.id).unwrap();
            toast.success('Coupon deleted', removing.code);
            setRemoving(null);
          } catch (err) {
            toast.error('Could not delete', err);
          }
        }}
      />
    </>
  );
}
