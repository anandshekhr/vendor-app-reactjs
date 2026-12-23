import { useEffect, useState } from 'react';
import { CalendarOff, Mail, MapPin, Pencil, Phone, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Field, Input, Skeleton } from '@/components/ui';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatDate } from '@/utils/format';
import { LocationStep } from '@/features/onboarding/LocationStep';
import type { ShopAddress, ShopProfile } from '@/types/api';
import {
  useAddHolidayMutation,
  useDeleteHolidayMutation,
  useGetHolidaysQuery,
  useGetMyContactQuery,
  useGetShopAddressQuery,
  useSendPhoneCodeMutation,
  useUpdateMyEmailMutation,
  useUpdateShopAddressMutation,
  useUpdateShopProfileMutation,
  useVerifyPhoneCodeMutation,
} from './api';

/** Older servers don't have these endpoints: their cards are left out rather than shown broken. */
const missing = (error: unknown) => isApiError(error) && error.status === 404;

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Days the shop is closed all day, whatever its opening hours say. Customers can't order then. */
export function HolidaysCard({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const { data, error, isLoading, refetch } = useGetHolidaysQuery();
  const [add, { isLoading: adding }] = useAddHolidayMutation();
  const [remove] = useDeleteHolidayMutation();
  const today = localToday();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  if (missing(error)) return null;

  const submit = async () => {
    try {
      await add({ start_date: start, end_date: end || start, note: note.trim() }).unwrap();
      toast.success('Holiday added', 'Customers see your shop as closed on these days.');
      setEnd('');
      setNote('');
    } catch (err) {
      toast.error('Could not add the holiday', err);
    }
  };

  return (
    <Card>
      <CardHeader title="Holidays" description="Closed all day on these dates, whatever your opening hours say. Customers can't order then." />
      <CardBody className="space-y-4">
        {error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : data && data.results.length ? (
          <ul className="divide-y divide-line rounded-md border border-line text-sm" aria-label="Upcoming holidays">
            {data.results.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2">
                  <CalendarOff className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                  <span>
                    {h.start_date === h.end_date ? formatDate(h.start_date) : `${formatDate(h.start_date)} – ${formatDate(h.end_date)}`}
                    {h.note && <span className="text-ink-muted"> · {h.note}</span>}
                  </span>
                  {h.start_date <= today && <Badge tone="warning">Closed today</Badge>}
                </span>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove holiday ${h.start_date}`}
                    onClick={async () => {
                      try {
                        await remove(h.id).unwrap();
                        toast.success('Holiday removed');
                      } catch (err) {
                        toast.error('Could not remove the holiday', err);
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No holidays coming up.</p>
        )}
        {canEdit && (
          <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
            <Field label="From">
              <Input type="date" value={start} min={today} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="To" hint="Leave empty for one day">
              <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            </Field>
            <Field label="Note (optional)">
              <Input value={note} maxLength={120} placeholder="e.g. Diwali" onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button onClick={submit} loading={adding} disabled={!start}>
              Add holiday
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

/** How far the shop delivers from its pin. Shown when the server supports it. */
export function ServiceAreaCard({ shop, canEdit }: { shop: ShopProfile; canEdit: boolean }) {
  const toast = useToast();
  const [update, { isLoading }] = useUpdateShopProfileMutation();
  const [radius, setRadius] = useState('');
  const [err, setErr] = useState<string>();
  useEffect(() => setRadius(shop.delivery_radius_km === null || shop.delivery_radius_km === undefined ? '' : String(Number(shop.delivery_radius_km))), [shop.delivery_radius_km]);
  if (shop.delivery_radius_km === undefined) return null;
  const fallback = shop.default_delivery_radius_km ?? 5;

  const save = async () => {
    const value = radius.trim();
    if (value && !(/^\d+(\.\d{1,2})?$/.test(value) && Number(value) >= 0.5 && Number(value) <= 50)) return setErr('Between 0.5 and 50 km');
    setErr(undefined);
    try {
      await update({ delivery_radius_km: value || null }).unwrap();
      toast.success('Delivery area saved');
    } catch (e) {
      toast.error('Could not save the delivery area', e);
    }
  };

  return (
    <Card>
      <CardHeader title="Delivery area" description="How far from your shop's map pin you deliver. Customers farther away don't see your shop and can't order." />
      <CardBody className="flex flex-wrap items-end gap-3">
        <Field label="Delivery radius (km)" error={err} hint={`Leave empty for TheNearByShop's default (${fallback} km).`}>
          <Input inputMode="decimal" className="w-40" value={radius} disabled={!canEdit} placeholder={`${fallback}`} onChange={(e) => setRadius(e.target.value)} />
        </Field>
        {canEdit && (
          <Button onClick={save} loading={isLoading}>
            Save
          </Button>
        )}
      </CardBody>
    </Card>
  );
}

function AddressDialog({ open, onClose, address }: { open: boolean; onClose: () => void; address: ShopAddress }) {
  const toast = useToast();
  const [save, { isLoading }] = useUpdateShopAddressMutation();
  const initial = () => ({
    address: [address.address_line1, address.address_line2].filter(Boolean).join(', '),
    city: address.city ?? '',
    state: address.state ?? '',
    zipCode: address.pincode ?? '',
    latitude: address.latitude ? String(address.latitude) : '',
    longitude: address.longitude ? String(address.longitude) : '',
  });
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (open) {
      setDraft(initial());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (draft.address.trim().length < 5) e.address = 'Enter the shop address';
    if (!draft.city.trim()) e.city = 'Required';
    if (!draft.state.trim()) e.state = 'Required';
    if (!/^\d{6}$/.test(draft.zipCode)) e.zipCode = '6-digit PIN code';
    if (!draft.latitude || !draft.longitude) e.address = e.address ?? 'Place the pin on your shop';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      await save({
        address_line1: draft.address.trim().slice(0, 255),
        address_line2: '',
        city: draft.city.trim(),
        state: draft.state.trim(),
        pincode: draft.zipCode,
        latitude: Number(draft.latitude).toFixed(6),
        longitude: Number(draft.longitude).toFixed(6),
      }).unwrap();
      toast.success('Shop address saved');
      onClose();
    } catch (err) {
      toast.error('Could not save the address', err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Shop address & map pin"
      description="Customers find you, and riders collect orders, at this pin."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={isLoading}>
            Save address
          </Button>
        </>
      }
    >
      <LocationStep intro={null} draft={draft} errors={errors} update={(p) => setDraft((d) => ({ ...d, ...p }))} />
    </Dialog>
  );
}

function EmailDialog({ open, onClose, current }: { open: boolean; onClose: () => void; current: string }) {
  const toast = useToast();
  const [save, { isLoading }] = useUpdateMyEmailMutation();
  const [email, setEmail] = useState(current);
  const [err, setErr] = useState<string>();
  useEffect(() => {
    if (open) {
      setEmail(current);
      setErr(undefined);
    }
  }, [open, current]);
  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Enter a valid email');
    try {
      await save(email.trim()).unwrap();
      toast.success('Email saved');
      onClose();
    } catch (e) {
      setErr(isApiError(e) ? e.message : 'Could not save the email');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Change email"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={isLoading}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Email" error={err}>
        <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
    </Dialog>
  );
}

function PhoneDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [send, { isLoading: sending }] = useSendPhoneCodeMutation();
  const [verify, { isLoading: verifying }] = useVerifyPhoneCodeMutation();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string>();
  const [err, setErr] = useState<string>();
  useEffect(() => {
    if (open) {
      setPhone('');
      setCode('');
      setSentTo(undefined);
      setErr(undefined);
    }
  }, [open]);
  const sendCode = async () => {
    if (!/^[6-9]\d{9}$/.test(phone)) return setErr('Enter a 10-digit mobile number');
    setErr(undefined);
    try {
      await send(phone).unwrap();
      setSentTo(phone);
    } catch (e) {
      setErr(isApiError(e) ? e.message : 'Could not send the code');
    }
  };
  const confirm = async () => {
    if (!sentTo) return;
    try {
      await verify({ phone_number: sentTo, otp: code.trim() }).unwrap();
      toast.success('Phone number changed', 'Sign in with the new number from now on.');
      onClose();
    } catch (e) {
      setErr(isApiError(e) ? e.message : 'Could not verify the code');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Change phone number"
      description="We send a code to the new number. Once it's confirmed, you sign in with the new number."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {sentTo ? (
            <Button onClick={confirm} loading={verifying} disabled={code.trim().length < 4}>
              Confirm
            </Button>
          ) : (
            <Button onClick={sendCode} loading={sending}>
              Send code
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <Field label="New mobile number" error={sentTo ? undefined : err}>
          <Input inputMode="numeric" maxLength={10} autoComplete="tel-national" value={phone} disabled={Boolean(sentTo)} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
        </Field>
        {sentTo && (
          <>
            <Field label={`Code sent to ${sentTo}`} error={err}>
              <Input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Button variant="ghost" size="sm" onClick={() => setSentTo(undefined)}>
              Use a different number
            </Button>
          </>
        )}
      </div>
    </Dialog>
  );
}

/** The signed-in user's phone and email, and the shop's address and pin (the owner changes those). */
export function ContactLocationCard({ category, fallback }: { category?: string; fallback: { phone?: string; email?: string; address?: string } }) {
  const contact = useGetMyContactQuery();
  const address = useGetShopAddressQuery();
  const [editing, setEditing] = useState<'phone' | 'email' | 'address' | null>(null);
  const a = address.data;
  const c = contact.data;
  const lines = a ? [a.address_line1, a.address_line2, [a.city, a.state].filter(Boolean).join(', '), a.pincode].filter(Boolean).join(', ') : fallback.address;
  const hasPin = a?.latitude && a?.longitude;
  const edit = (what: 'phone' | 'email' | 'address', label: string) => (
    <Button size="sm" variant="ghost" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(what)} aria-label={label}>
      Change
    </Button>
  );
  return (
    <Card>
      <CardHeader title="Contact & location" />
      <CardBody className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5">
            <Phone className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden /> {c?.phone_number || fallback.phone || '—'}
          </p>
          {c && edit('phone', 'Change phone number')}
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 break-all">
            <Mail className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden /> {c?.email || fallback.email || '—'}
          </p>
          {c && edit('email', 'Change email')}
        </div>
        <p>
          <span className="text-ink-subtle">Category:</span> {category || '—'}
        </p>
        <div className="flex items-start justify-between gap-2">
          <p className="flex gap-1.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" aria-hidden /> {lines || 'No address on file'}
          </p>
          {a?.can_edit && edit('address', 'Change shop address')}
        </div>
        {hasPin && (
          <a className="text-brand-700 hover:underline" href={`https://www.google.com/maps?q=${a.latitude},${a.longitude}`} target="_blank" rel="noreferrer">
            View on map
          </a>
        )}
        {a && !a.can_edit && <p className="text-xs text-ink-subtle">Only the shop owner can change the address.</p>}
      </CardBody>
      {c && <PhoneDialog open={editing === 'phone'} onClose={() => setEditing(null)} />}
      {c && <EmailDialog open={editing === 'email'} onClose={() => setEditing(null)} current={c.email} />}
      {a && <AddressDialog open={editing === 'address'} onClose={() => setEditing(null)} address={a} />}
    </Card>
  );
}
