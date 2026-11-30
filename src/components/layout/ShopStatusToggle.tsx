import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { useGetShopProfileQuery, useUpdateShopProfileMutation } from '@/features/profile/api';
import { cn } from '@/utils/cn';

const pill = 'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset transition-colors';

/**
 * Always-visible Open / Closed switch for the shop (top bar). Closing asks first; reopening is one tap. A shop that
 * billing paused for overdue dues links to the billing page instead: it reopens once they're paid.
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

  if (shop.paused_for_dues) {
    return (
      <Link to="/billing" className={cn(pill, 'bg-red-50 text-red-700 ring-red-200 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-200')} title="Closed because subscription dues are overdue. Pay them to reopen.">
        <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden />
        Closed<span className="hidden sm:inline">&nbsp;· dues overdue</span>
        <span className="sr-only"> because subscription dues are overdue. Open billing to pay them.</span>
      </Link>
    );
  }

  const open = shop.is_accepting_orders;
  return (
    <>
      <button
        type="button"
        onClick={() => (open ? setConfirmClose(true) : void set(true))}
        disabled={isLoading}
        aria-label={open ? 'Shop is open. Close shop' : 'Shop is closed. Open shop'}
        title={open ? 'Accepting orders — tap to close' : 'Not accepting orders — tap to open'}
        className={cn(
          pill,
          open
            ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-200'
            : 'bg-ink/5 text-ink-muted ring-line hover:bg-ink/10',
          isLoading && 'opacity-60',
        )}
      >
        <span className={cn('h-2 w-2 rounded-full', open ? 'bg-emerald-500' : 'bg-ink-subtle')} aria-hidden />
        {open ? 'Open' : 'Closed'}
      </button>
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
