import { formatCurrency } from '@/utils/format';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { ArrowDownToLine, Clock, Landmark, Plus, Wallet } from 'lucide-react';
import { Button, Card, CardBody, CardHeader } from '@/components/ui';
import type { WalletBalanceBreakdown } from '@/types/api';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatCard } from '@/components/layout/StatCard';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useGetBalanceBreakdownQuery, useGetWalletQuery } from './api';
import { TransactionsTable } from './TransactionsTable';
import { AddMoneyDialog } from './AddMoneyDialog';

export function WalletPage() {
  const navigate = useNavigate();
  const breakdown = useGetBalanceBreakdownQuery();
  const wallet = useGetWalletQuery();
  const b = breakdown.data;
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title="Wallet"
        description="Balances are maintained by TheNearByShop. The portal never changes them directly."
        actions={
          <>
            <Link to="/bank-accounts">
              <Button variant="outline" leftIcon={<Landmark className="h-4 w-4" />}>
                Bank accounts
              </Button>
            </Link>
            <Button variant="outline" leftIcon={<ArrowDownToLine className="h-4 w-4" />} onClick={() => navigate('/wallet/withdrawals?new=1')}>
              Withdraw
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
              Add money
            </Button>
          </>
        }
      />
      <AddMoneyDialog open={adding} onClose={() => setAdding(false)} />
      {breakdown.error ? (
        <ErrorState error={breakdown.error} onRetry={breakdown.refetch} />
      ) : (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Wallet balance" value={b ? `₹${Number(b.balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'} icon={<Wallet className="h-4 w-4" />} loading={breakdown.isLoading} hint="Net amount credited to you" />
          <StatCard
            label="Available to withdraw"
            value={b ? `₹${Number(b.available_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
            icon={<ArrowDownToLine className="h-4 w-4" />}
            loading={breakdown.isLoading}
            tone="success"
            hint={
              b?.minimum_balance && Number(b.minimum_balance) > 0
                ? `Balance minus withdrawals in progress and the ${formatCurrency(b.minimum_balance)} that stays in your wallet`
                : 'Balance minus withdrawals in progress'
            }
          />
          <StatCard
            label="Withdrawals in progress"
            value={b ? `₹${Number(b.pending_withdrawals).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
            icon={<Clock className="h-4 w-4" />}
            loading={breakdown.isLoading}
            to="/wallet/withdrawals"
          />
        </div>
      )}
      {b?.total_added !== undefined && <LifetimeTotals b={b} />}
      <Card>
        <CardHeader
          title="Recent transactions"
          actions={
            <Link to="/wallet/transactions">
              <Button variant="ghost" size="sm">
                Full history
              </Button>
            </Link>
          }
        />
        <TransactionsTable rows={wallet.data?.transactions.slice(0, 10)} loading={wallet.isLoading} error={wallet.error} onRetry={wallet.refetch} />
      </Card>
    </>
  );
}

/** Lifetime totals, worked out by the server from the records that own them (never from a partial list here). */
function LifetimeTotals({ b }: { b: WalletBalanceBreakdown }) {
  const rows: [string, string | undefined, string][] = [
    ['Money added', b.total_added, 'Recharges, without gateway charges'],
    ['Earnings', b.total_earnings, 'Credits such as cashback and rental earnings'],
    ['Withdrawn', b.total_withdrawn, 'Completed withdrawals'],
    ['Subscription charges', b.total_subscription_charges, 'Paid from the wallet'],
    ['Refunds', b.total_refunds, 'Refunded to the wallet'],
    ['Adjustments', b.total_adjustments, 'By TheNearByShop, credits minus debits'],
  ];
  return (
    <Card className="mb-5">
      <CardHeader title="Lifetime totals" />
      <CardBody>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
          {rows.map(([label, value, hint]) => (
            <div key={label}>
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="tabular text-base font-semibold">{formatCurrency(value ?? 0)}</dd>
              <p className="text-[11px] leading-tight text-ink-subtle">{hint}</p>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
