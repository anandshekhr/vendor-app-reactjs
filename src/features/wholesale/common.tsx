import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { Badge, Button, Dialog, Field, Textarea } from '@/components/ui';
import { useAppSelector } from '@/hooks/store';
import { clients } from '@/services/api/client';
import { MOCK_RAZORPAY_KEY, payWithRazorpay } from '@/services/payments/razorpay';
import { STATUS_TONE, type Checkout, type OrderStatus } from './tradeApi';

export function OrderStatusBadge({ status, label }: { status: OrderStatus; label: string }) {
  return <Badge tone={STATUS_TONE[status]}>{label}</Badge>;
}

export function Thumb({ src, className = 'h-10 w-10' }: { src: string | null; className?: string }) {
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded object-cover`} />
  ) : (
    <span className={`${className} flex shrink-0 items-center justify-center rounded bg-ink/5 text-ink-subtle`}>
      <Package className="h-5 w-5" />
    </span>
  );
}

export function Problems({ problems }: { problems: Record<string, string> }) {
  const list = Object.values(problems);
  if (!list.length) return null;
  return (
    <ul className="list-disc space-y-0.5 rounded-md bg-amber-50 p-3 pl-7 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
      {list.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );
}

/** A key that stays the same for one attempt (so a retried request never orders twice) until reset(). */
export function useIdempotencyKey(): [string, () => void] {
  const make = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const [key, setKey] = useState(make);
  return [key, () => setKey(make())];
}

/** Opens Razorpay Checkout for a wholesale checkout and returns the proof to verify. The mock API skips Razorpay. */
export function usePayCheckout() {
  const business = useAppSelector((s) => s.auth.business);
  return async (checkout: Checkout, description: string) => {
    const p = checkout.payment;
    if (!p) throw new Error('This checkout is not waiting for payment.');
    if (p.razorpay_key === MOCK_RAZORPAY_KEY) {
      return { razorpay_order_id: p.razorpay_order_id, razorpay_payment_id: `pay_mock_${Date.now()}`, razorpay_signature: 'mock' };
    }
    return payWithRazorpay({
      key: p.razorpay_key,
      order_id: p.razorpay_order_id,
      amount: p.amount,
      currency: p.currency,
      name: 'TheNearByShop Wholesale',
      description,
      prefill: { contact: business?.phone ?? undefined, name: business?.shopName ?? undefined },
      theme: { color: '#C23C3C' },
    });
  };
}

export function ReasonDialog({
  open,
  title,
  description,
  label = 'Reason',
  required = true,
  confirmLabel,
  tone = 'danger',
  loading,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description?: string;
  label?: string;
  required?: boolean;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (open) {
      setReason('');
      setTouched(false);
    }
  }, [open]);
  const missing = required && !reason.trim();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Back
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={loading}
            onClick={() => {
              setTouched(true);
              if (!missing) onConfirm(reason.trim());
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label={label} required={required} error={(touched && missing ? 'Write a few words.' : undefined) ?? error}>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
    </Dialog>
  );
}

/** Saves a file the server sends (a CSV export) with the session's token. */
export async function downloadFile(path: string, filename: string) {
  const res = await clients.main.get<Blob>(path, { responseType: 'blob' });
  const blob = res.data instanceof Blob ? res.data : new Blob([String(res.data)], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** First field error of a 400 as one line (cart / checkout errors are keyed by offer or supplier). */
export function firstFieldError(fields: Record<string, string>): string | null {
  const v = Object.values(fields);
  return v.length ? v.join(' ') : null;
}
