import { useState } from 'react';
import { Button, Dialog, Field, Input } from '@/components/ui';
import { useAppSelector } from '@/hooks/store';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/hooks/useToast';
import { MOCK_RAZORPAY_KEY, payWithRazorpay } from '@/services/payments/razorpay';
import { formatCurrency } from '@/utils/format';
import { useGetRechargeQuoteQuery, useInitiateRechargeMutation, useVerifyRechargeMutation, type RechargeQuote } from './api';

const MIN = 10;
const MAX = 100000;
const QUICK = [500, 1000, 2000];

export function validateRechargeAmount(value: string): string | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return 'Enter an amount in rupees, e.g. 500';
  const n = Number(value);
  if (n < MIN || n > MAX) return `Add between ${formatCurrency(MIN)} and ${formatCurrency(MAX)} at a time`;
  return null;
}

/** Add money to the wallet with Razorpay (UPI, card, net banking). The wallet is credited only once Razorpay confirms. */
export function AddMoneyDialog({ open, onClose, suggested }: { open: boolean; onClose: () => void; suggested?: number }) {
  const toast = useToast();
  const business = useAppSelector((s) => s.auth.business);
  const [amount, setAmount] = useState(suggested ? String(Math.ceil(suggested)) : '');
  const [busy, setBusy] = useState(false);
  const [initiate] = useInitiateRechargeMutation();
  const [verify] = useVerifyRechargeMutation();
  const error = amount ? validateRechargeAmount(amount) : null;
  // The charges come from the server (its rates); an older API without the quote just shows the amount.
  const quoted = useDebounce(amount.trim(), 300);
  const quoteReady = Boolean(quoted) && !validateRechargeAmount(quoted) && quoted === amount.trim();
  const { data: quote, isFetching: quoting } = useGetRechargeQuoteQuery(quoted, { skip: !quoted || Boolean(validateRechargeAmount(quoted)) });
  const shown = quoteReady && quote && quote.wallet_amount && Number(quote.wallet_amount) === Number(quoted) ? quote : null;

  const pay = async () => {
    if (validateRechargeAmount(amount)) return;
    setBusy(true);
    try {
      const order = await initiate({ amount }).unwrap();
      // The mock API has no Razorpay: pretend the payment went through.
      const proof = order.razorpay_key === MOCK_RAZORPAY_KEY
        ? { razorpay_order_id: order.order_id, razorpay_payment_id: `pay_mock_${Date.now()}`, razorpay_signature: 'mock' }
        : await payWithRazorpay({
            key: order.razorpay_key,
            order_id: order.order_id,
            amount: order.amount,
            currency: order.currency,
            name: 'TheNearByShop',
            description: 'Add money to your wallet',
            prefill: { contact: business?.phone ?? undefined, name: business?.shopName ?? undefined },
            theme: { color: '#C23C3C' },
          });
      await verify(proof).unwrap();
      toast.success(`${formatCurrency(amount)} added to your wallet`, 'Any unpaid subscription charges are retried now.');
      onClose();
      setAmount('');
    } catch (err) {
      if (err instanceof Error && err.message === 'cancelled') toast.info('Payment cancelled', 'No money was taken.');
      else toast.error('Could not add money', err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="Add money to your wallet"
      description="Pay with UPI, card or net banking. Subscription charges are taken from your wallet."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={pay} loading={busy} disabled={!amount || Boolean(error) || (quoting && !shown)}>
            {amount && !error ? `Pay ${formatCurrency(shown ? shown.total : amount)}` : 'Pay'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Amount (₹)" error={error ?? undefined} hint={`${formatCurrency(MIN)} to ${formatCurrency(MAX)} at a time.`}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <div className="flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <Button key={q} type="button" size="sm" variant="outline" onClick={() => setAmount(String(q))}>
              {formatCurrency(q)}
            </Button>
          ))}
        </div>
        {shown && <ChargesSummary quote={shown} />}
        <p className="text-xs text-ink-muted">₹350 always stays in your wallet for subscription charges; money you add on top can be withdrawn later.</p>
      </div>
    </Dialog>
  );
}

/** What the vendor pays, in rupees only: the wallet amount, gateway charges, GST on them and the total. */
function ChargesSummary({ quote }: { quote: RechargeQuote }) {
  const rows: [string, string][] = [
    ['Added to wallet', quote.wallet_amount],
    ['Payment gateway charges', quote.gateway_charges],
    ['GST on gateway charges', quote.gst_on_gateway_charges],
  ];
  return (
    <dl className="rounded-md border border-line p-3 text-sm" aria-label="Payment summary">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-0.5">
          <dt className="text-ink-muted">{label}</dt>
          <dd className="tabular">{formatCurrency(value)}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-3 border-t border-line pt-1.5 font-medium">
        <dt>You pay</dt>
        <dd className="tabular">{formatCurrency(quote.total)}</dd>
      </div>
    </dl>
  );
}
