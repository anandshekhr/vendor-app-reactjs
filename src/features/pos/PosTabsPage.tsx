import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Plus, Printer, Receipt as ReceiptIcon } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Checkbox, Dialog, Field, Input, Select, Skeleton, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useAppSelector } from '@/hooks/store';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useToast } from '@/hooks/useToast';
import { runPrintJob } from '@/services/autoprint/printer';
import { receiptDocument } from '@/services/autoprint/document';
import { usePrinterSettings } from '@/services/autoprint/settings';
import { Receipt, printReceipt } from '@/services/printing/Receipt';
import { formatCurrency, formatDateTime, formatRelative, titleCase } from '@/utils/format';
import type { PosPaymentMethod, PosTab } from '@/types/api';
import { usePosCancelTabMutation, usePosSettleTabMutation, usePosTabQuery, usePosTabsQuery } from './api';
import { OpenTabDialog } from './OpenTabDialog';
import { settleAmount, tabKindLabel, tabReceipt } from './tabs';

const PAYMENT_METHODS: { value: PosPaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
];

function OpenTabCard({ tab, onSettle }: { tab: PosTab; onSettle: () => void }) {
  return (
    <li className="flex flex-col rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{tab.display_name}</p>
          <p className="text-xs text-ink-subtle">
            {tabKindLabel(tab)} · opened {formatRelative(tab.created_at)}
            {tab.customer_phone ? ` · ${tab.customer_phone}` : ''}
          </p>
        </div>
        <Badge tone="warning">Open</Badge>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <p className="text-xs text-ink-muted">
          {tab.order_count} round{tab.order_count === 1 ? '' : 's'} · {tab.item_count} item{tab.item_count === 1 ? '' : 's'}
          {tab.last_activity ? <> · last {formatRelative(tab.last_activity)}</> : null}
        </p>
        <p className="text-right">
          <span className="block text-[11px] uppercase tracking-wide text-ink-subtle">Due</span>
          <span className="text-lg font-semibold tabular">{formatCurrency(tab.amount_due)}</span>
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link to={`/pos?tab=${tab.id}`}>
          <Button variant="outline" className="w-full" leftIcon={<Plus className="h-4 w-4" />}>
            Add items
          </Button>
        </Link>
        <Button className="w-full" onClick={onSettle} leftIcon={<ReceiptIcon className="h-4 w-4" />}>
          {tab.order_count ? 'Bill & settle' : 'View'}
        </Button>
      </div>
    </li>
  );
}

/** The combined bill for one tab: settle it (one payment for every round), cancel an empty one, or print a settled one. */
export function TabDialog({ tabId, onClose }: { tabId: number | null; onClose: () => void }) {
  const toast = useToast();
  const online = useOnlineStatus();
  const business = useAppSelector((s) => s.auth.business);
  const printer = usePrinterSettings();
  const { data: tab, isLoading, error, refetch } = usePosTabQuery(tabId ?? 0, { skip: !tabId });
  const [settle, settleState] = usePosSettleTabMutation();
  const [cancel, cancelState] = usePosCancelTabMutation();
  const [method, setMethod] = useState<PosPaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [discount, setDiscount] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    setMethod('cash');
    setReference('');
    setDiscount('');
    setConfirmed(false);
  }, [tabId]);
  useEffect(() => setConfirmed(false), [method, discount]);

  const open = tab?.status === 'open';
  const { payable, discountInvalid } = tab ? settleAmount(tab, discount) : { payable: 0, discountInvalid: false };
  const needsConfirmation = method !== 'cash';
  const canSettle = Boolean(tab && open && tab.order_count > 0 && online && !discountInvalid && (!needsConfirmation || confirmed));
  const receipt = tab && tab.order_count > 0 ? tabReceipt(tab, method) : null;

  const doSettle = async () => {
    if (!tab) return;
    try {
      const done = await settle({
        id: tab.id,
        payment_method: method,
        payment_reference: reference.trim() || undefined,
        discount_amount: Number(discount) > 0 ? Number(discount).toFixed(2) : undefined,
      }).unwrap();
      toast.success(`${done.display_name} settled`, `${formatCurrency(done.total)} received by ${titleCase(method)}.`);
    } catch (err) {
      toast.error('Could not settle the tab', err);
    }
  };

  const doCancel = async () => {
    if (!tab) return;
    try {
      await cancel(tab.id).unwrap();
      toast.info(`${tab.display_name}'s tab cancelled`);
      onClose();
    } catch (err) {
      toast.error('Could not cancel the tab', err);
    }
  };

  const print = async () => {
    if (!receipt || printer.connection === 'browser') return printReceipt();
    const ok = await runPrintJob(`pos:tab:${receipt.orderId}:${Date.now()}`, () => receiptDocument(receipt, business), { auto: false });
    if (!ok) toast.error('Could not reach the printer', 'Check Settings → Printer.');
  };

  return (
    <Dialog
      open={tabId !== null}
      onClose={onClose}
      size="lg"
      title={tab ? `${tab.display_name} · ${open ? 'open tab' : tab.status}` : 'Tab'}
      description={
        tab && open
          ? 'Every round added to this tab, as one bill. Settling records one payment for all of it.'
          : tab?.settled_at
            ? `Settled ${formatDateTime(tab.settled_at)}${tab.payment_method ? ` by ${titleCase(tab.payment_method)}` : ''}${tab.payment_reference ? ` (ref ${tab.payment_reference})` : ''}.`
            : undefined
      }
      footer={
        tab ? (
          <>
            {open && tab.order_count === 0 && (
              <Button variant="danger" onClick={doCancel} loading={cancelState.isLoading} disabled={!online}>
                Cancel tab
              </Button>
            )}
            {open && (
              <Link to={`/pos?tab=${tab.id}`}>
                <Button variant="outline" leftIcon={<Plus className="h-4 w-4" />}>
                  Add items
                </Button>
              </Link>
            )}
            {receipt && (
              <Button variant="outline" onClick={print} leftIcon={<Printer className="h-4 w-4" />}>
                {open ? 'Print bill' : 'Print receipt'}
              </Button>
            )}
            {open && tab.order_count > 0 && (
              <Button onClick={doSettle} disabled={!canSettle} loading={settleState.isLoading} leftIcon={<CheckCircle2 className="h-4 w-4" />}>
                Settle · {formatCurrency(payable)}
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : tab ? (
        <div className="space-y-4">
          {tab.order_count === 0 ? (
            <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="Nothing on this tab yet" description="Add items from the POS, or cancel the tab if it was opened by mistake." />
          ) : (
            <div className="grid gap-4 md:grid-cols-[1fr_minmax(0,300px)]">
              <div className="min-w-0 space-y-3">
                <p className="text-xs text-ink-muted">
                  Rounds:{' '}
                  {tab.orders.map((o, i) => (
                    <span key={o.id}>
                      {i > 0 && ', '}
                      <Link to={`/pos/sales/${o.id}`} className="underline">
                        #{o.id}
                      </Link>{' '}
                      ({formatRelative(o.created_at)})
                    </span>
                  ))}
                </p>
                {/* The printable bill (window.print prints only .print-area). */}
                {receipt && <Receipt business={business} data={receipt} />}
              </div>
              {open && (
                <div className="space-y-3">
                  <dl className="space-y-1 text-sm">
                    <div className="flex justify-between text-ink-muted">
                      <dt>Bill total</dt>
                      <dd className="tabular">{formatCurrency(tab.total)}</dd>
                    </div>
                    {Number(tab.amount_paid) > 0 && (
                      <div className="flex justify-between text-ink-muted">
                        <dt>Already paid</dt>
                        <dd className="tabular">- {formatCurrency(tab.amount_paid)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between font-medium">
                      <dt>Amount due</dt>
                      <dd className="tabular">{formatCurrency(tab.amount_due)}</dd>
                    </div>
                  </dl>
                  <Field label="Discount (₹)" error={discountInvalid ? "The discount can't be more than the amount due." : undefined}>
                    <Input inputMode="decimal" value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ''))} aria-invalid={discountInvalid || undefined} />
                  </Field>
                  <Field label="Payment method">
                    <Select value={method} onChange={(e) => setMethod(e.target.value as PosPaymentMethod)}>
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {needsConfirmation && (
                    <>
                      <Input
                        aria-label="Payment reference"
                        placeholder={method === 'upi' ? 'UPI transaction ID (optional)' : 'Card slip number (optional)'}
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        maxLength={200}
                      />
                      <label className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                        <Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
                        I have seen {formatCurrency(payable)} received on the {method.toUpperCase()} terminal/app.
                      </label>
                    </>
                  )}
                  <p className="flex justify-between text-base font-semibold">
                    <span>To collect</span>
                    <span className="tabular">{formatCurrency(payable)}</span>
                  </p>
                  {!online && <p className="text-xs text-amber-700">You are offline. Tabs can be settled once you are back online.</p>}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}

function SettledTabs({ onOpen }: { onOpen: (id: number) => void }) {
  const { data, isLoading, error, refetch } = usePosTabsQuery('settled');
  if (isLoading) return <Skeleton className="m-4 h-24" />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState title="No settled tabs yet" />;
  return (
    <ul className="divide-y divide-line">
      {data.map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => onOpen(t.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-ink/[0.03]">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{t.display_name}</span>
              <span className="block text-xs text-ink-subtle">
                {formatDateTime(t.settled_at)} · {t.order_count} round{t.order_count === 1 ? '' : 's'}
                {t.payment_method ? ` · ${titleCase(t.payment_method)}` : ''}
              </span>
            </span>
            <span className="text-sm font-semibold tabular">{formatCurrency(t.total)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PosTabsPage() {
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'settled' ? 'settled' : 'open';
  const [selected, setSelected] = useState<number | null>(null);
  const [newTabOpen, setNewTabOpen] = useState(false);
  const { data: tabs, isLoading, error, refetch } = usePosTabsQuery(undefined, { skip: !online });
  const due = (tabs ?? []).reduce((sum, t) => sum + Number(t.amount_due), 0);

  return (
    <>
      <PageHeader
        backTo="/pos"
        title="Open tabs"
        description="Running bills per table or customer. Add rounds from the POS as they are served; take the payment once at the end."
        actions={
          <Button onClick={() => setNewTabOpen(true)} disabled={!online} leftIcon={<Plus className="h-4 w-4" />}>
            New tab
          </Button>
        }
      />
      <Card>
        <CardHeader
          title="Tabs"
          description={view === 'open' && tabs?.length ? `${tabs.length} open · ${formatCurrency(due)} to collect` : undefined}
        />
        <Tabs
          label="Tab status"
          className="px-2"
          value={view}
          onChange={(v) => setParams(v === 'settled' ? { view: 'settled' } : {})}
          items={[
            { value: 'open', label: 'Open' },
            { value: 'settled', label: 'Settled' },
          ]}
        />
        {!online ? (
          <EmptyState title="You are offline" description="Tabs live on the server; connect to see and settle them." />
        ) : view === 'settled' ? (
          <SettledTabs onOpen={setSelected} />
        ) : isLoading ? (
          <Skeleton className="m-4 h-32" />
        ) : error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : !tabs?.length ? (
          <EmptyState
            icon={<ClipboardList className="h-5 w-5" />}
            title="No open tabs"
            description="Open a tab for a table or a customer, then choose it under “Bill to” on the POS."
            action={
              <Button onClick={() => setNewTabOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
                New tab
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {tabs.map((t) => (
              <OpenTabCard key={t.id} tab={t} onSettle={() => setSelected(t.id)} />
            ))}
          </ul>
        )}
      </Card>
      <TabDialog tabId={selected} onClose={() => setSelected(null)} />
      <OpenTabDialog
        open={newTabOpen}
        onClose={() => setNewTabOpen(false)}
        onOpened={(id) => {
          setNewTabOpen(false);
          navigate(`/pos?tab=${id}`);
        }}
      />
    </>
  );
}

