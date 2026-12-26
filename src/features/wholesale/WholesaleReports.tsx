import { EmptyState } from '@/components/feedback/EmptyState';
import { Card } from '@/components/ui';
import { useCapabilities } from '@/hooks/useCapabilities';
import { TradeReportsPage } from './NetworkPages';

/** Purchases for buyers, sales for approved sellers, a switch for shops that do both. */
export function WholesaleReportsPage() {
  const { can } = useCapabilities();
  const canBuy = can('wholesaleBuy');
  const canSell = can('wholesaleSell');
  if (!canBuy && !canSell)
    return (
      <Card>
        <EmptyState title="No wholesale reports yet" description="Reports appear once you buy or sell wholesale." />
      </Card>
    );
  return <TradeReportsPage canBuy={canBuy} canSell={canSell} />;
}
