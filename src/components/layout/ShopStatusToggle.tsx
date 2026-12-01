import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { useGetShopProfileQuery, useUpdateShopProfileMutation } from '@/features/profile/api';
import { cn } from '@/utils/cn';

/**
 * Always-visible round Open / Closed toggle for the shop (top bar). Closing asks first; reopening is one tap. While
 * billing has the shop paused for overdue dues the toggle is locked and a link goes to billing: it reopens once paid.
 */
export function ShopStatusToggle() {
  const toast = useToast();
  const { data: shop } = useGetShopProfileQuery();
  const [update, { isLoading }] = useUpdateShopProfileMutation();
  const [confirmClose, setConfirmClose] = useState(false);
  if (!shop) return null;

  const set = async (open: boolean) => {
    try {
      await update({ is_accepting_orders: open }).unwrap();
      toast.success(open ? 'Your shop is open' : 'Your shop is closed', open ? 'Customers can order again.' : 'No new orders until you open it again.');
      setConfirmClose(false);
    } catch (err) {
      toast.error(open ? 'Could not open the shop' : 'Could not close the shop', err);
    }
  };

  const pausedForDues = Boolean(shop.paused_for_dues);
  const open = shop.is_accepting_orders && !pausedForDues;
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
          aria-describedby={pausedForDues ? 'shop-paused-for-dues' : undefined}
          disabled={isLoading || pausedForDues}
          onClick={() => (open ? setConfirmClose(true) : void set(true))}
          title={pausedForDues ? 'Closed: subscription dues are overdue' : open ? 'Open — tap to close the shop' : 'Closed — tap to open the shop'}
          className={cn(
            'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 shadow-inner transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed',
            open ? 'bg-emerald-500' : pausedForDues ? 'bg-red-200 dark:bg-red-900/40' : 'bg-ink/25',
            isLoading && 'opacity-60',
          )}
        >
          <span
            className={cn(
              'inline-block h-6 w-6 rounded-full bg-white shadow-md ring-1 ring-black/5 transition-transform duration-200',
              open ? 'translate-x-5' : 'translate-x-0',
            )}
            aria-hidden
          />
        </button>
        {pausedForDues && (
          <Link id="shop-paused-for-dues" to="/billing" className="text-xs font-semibold text-red-700 underline-offset-2 hover:underline dark:text-red-300">
            <span className="sm:hidden">Pay dues</span>
            <span className="hidden sm:inline">Closed · pay dues to reopen</span>
          </Link>
        )}
      </div>
      <ConfirmDialog
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={() => void set(false)}
        loading={isLoading}
        tone="danger"
        title="Close your shop?"
        description="Customers can't place new orders or bookings until you open it again. Orders you already have aren't affected."
        confirmLabel="Close shop"
      />
    </>
  );
}
