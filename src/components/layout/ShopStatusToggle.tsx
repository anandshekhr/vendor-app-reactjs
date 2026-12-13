import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { useGetOpenStatusQuery, useSetOpenStatusMutation } from '@/features/profile/api';
import type { ShopOpenAction, ShopOpenStatus } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatWhen } from '@/utils/format';
import { useCapabilities } from '@/hooks/useCapabilities';

/** One line saying why the shop is open or closed right now (the switch's tooltip and screen-reader text). */
export function openStatusLine(s: ShopOpenStatus): string {
  if (s.paused_for_dues) return 'Closed: subscription dues are overdue';
  if (!s.is_accepting_orders) return 'Closed until you open it again';
  if (s.override === 'open') return s.override_until && s.has_hours ? `Opened by you · store hours apply again ${formatWhen(s.override_until)}` : 'Open until you close it';
  if (s.override === 'closed') return `Closed by you until ${formatWhen(s.override_until)}`;
  if (!s.has_hours) return s.is_open_now ? 'Open' : 'Closed';
  if (s.is_open_now) return 'Open · store hours';
  return s.next_opening ? `Closed · store hours, opens ${formatWhen(s.next_opening)}` : 'Closed · store hours';
}

/**
 * Always-visible round Open / Closed toggle for the shop (top bar). It overrides the store hours: opening outside
 * them keeps the shop open until the next scheduled opening; closing asks whether to stay closed until the next
 * opening or until the vendor opens it again. While billing has the shop paused for overdue dues it is locked and a
 * link goes to billing: it reopens once paid.
 */
export function ShopStatusToggle() {
  const toast = useToast();
  // Store hours start and end on their own, so look again every minute.
  const { data: s } = useGetOpenStatusQuery(undefined, { pollingInterval: 60_000 });
  const [setStatus, { isLoading }] = useSetOpenStatusMutation();
  const [closing, setClosing] = useState(false);
  const [closeAction, setCloseAction] = useState<ShopOpenAction>('close');
  // Staff see whether the shop is open; opening and closing it is for the owner and managers.
  const canChange = useCapabilities().can('profile');
  if (!s) return null;

  const pausedForDues = s.paused_for_dues;
  const open = s.is_open_now && !pausedForDues;
  // Closing during store hours can last until they next open; without hours it's simply closed until reopened.
  const canCloseUntilNext = s.has_hours && Boolean(s.next_opening);

  const run = async (action: ShopOpenAction) => {
    try {
      const next = await setStatus(action).unwrap();
      if (action === 'open') {
        toast.success(
          'Your shop is open',
          next.override === 'open' && next.has_hours && next.override_until
            ? `Customers can order now, outside your store hours. Your hours apply again from ${formatWhen(next.override_until)}.`
            : 'Customers can order again.',
        );
      } else {
        toast.success('Your shop is closed', next.override === 'closed' && next.override_until ? `It opens again by itself ${formatWhen(next.override_until)}.` : 'No new orders until you open it again.');
      }
      setClosing(false);
    } catch (err) {
      toast.error(action === 'open' ? 'Could not open the shop' : 'Could not close the shop', err);
    }
  };

  const line = openStatusLine(s);
  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <span className={cn('text-xs font-semibold', open ? 'text-emerald-700 dark:text-emerald-300' : 'text-ink-muted')} aria-hidden>
          {open ? 'Open' : 'Closed'}
        </span>
        {/* Round toggle: green and to the right when the shop is open. */}
        <button
          type="button"
          role="switch"
          aria-checked={open}
          aria-label="Shop open"
          aria-describedby="shop-open-status"
          disabled={isLoading || pausedForDues || !canChange}
          onClick={() => {
            if (!open) return void run('open');
            setCloseAction(canCloseUntilNext ? 'close' : 'close_until_reopened');
            setClosing(true);
          }}
          title={`${line}${pausedForDues || !canChange ? '' : open ? ' — tap to close' : ' — tap to open'}`}
          className={cn(
            'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 shadow-inner transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed',
            open ? 'bg-emerald-500' : pausedForDues ? 'bg-red-200 dark:bg-red-900/40' : 'bg-ink/25',
            isLoading && 'opacity-60',
          )}
        >
          <span
            className={cn('inline-block h-6 w-6 rounded-full bg-white shadow-md ring-1 ring-black/5 transition-transform duration-200', open ? 'translate-x-5' : 'translate-x-0')}
            aria-hidden
          />
        </button>
        {pausedForDues ? (
          <Link id="shop-open-status" to="/billing" className="text-xs font-semibold text-red-700 underline-offset-2 hover:underline dark:text-red-300">
            <span className="sm:hidden">Pay dues</span>
            <span className="hidden sm:inline">Closed · pay dues to reopen</span>
          </Link>
        ) : (
          <span id="shop-open-status" className="sr-only">
            {line}
          </span>
        )}
      </div>
      <ConfirmDialog
        open={closing}
        onClose={() => setClosing(false)}
        onConfirm={() => void run(closeAction)}
        loading={isLoading}
        tone="danger"
        title="Close your shop?"
        description="Customers can't place new orders or bookings while it's closed. Orders you already have aren't affected."
        confirmLabel="Close shop"
      >
        {canCloseUntilNext && (
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 font-medium">How long?</legend>
            {(
              [
                ['close', `Until it opens ${formatWhen(s.next_opening)}`, 'Your store hours open it again by themselves.'],
                ['close_until_reopened', 'Until I open it again', 'It stays closed, whatever your store hours say.'],
              ] as const
            ).map(([value, label, hint]) => (
              <label key={value} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3', closeAction === value ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-line')}>
                <input type="radio" name="close-for" value={value} checked={closeAction === value} onChange={() => setCloseAction(value)} className="mt-0.5" />
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-ink-muted">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </ConfirmDialog>
    </>
  );
}
