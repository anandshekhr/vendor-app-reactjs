import { useState } from 'react';
import { Bike, Store } from 'lucide-react';
import { Badge, Button, ConfirmDialog } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { formatCurrency } from '@/utils/format';
import type { Decimal, DeliveryBy, DeliveryChoice, DeliveryMode } from '@/types/api';
import { useOrderActionMutation } from './api';

export const DELIVERY_BY_LABEL: Record<DeliveryBy, string> = {
  thenearbyshop: 'TheNearByShop delivery partner',
  shop: 'Your own delivery',
};

export const DELIVERY_MODE_LABEL: Record<DeliveryMode, string> = {
  thenearbyshop: 'TheNearByShop delivery partners',
  self: 'Our own delivery',
  ask: 'Ask me on each order',
};

/** Radio choice of who delivers, used when accepting an order. */
export function DeliveryByPicker({ value, onChange, charge }: { value: DeliveryBy | null; onChange: (v: DeliveryBy) => void; charge?: Decimal }) {
  const options: { value: DeliveryBy; title: string; hint: string }[] = [
    { value: 'thenearbyshop', title: DELIVERY_BY_LABEL.thenearbyshop, hint: 'A rider is requested when the order is ready.' },
    {
      value: 'shop',
      title: DELIVERY_BY_LABEL.shop,
      hint: `You deliver it and mark it delivered.${charge && Number(charge) > 0 ? ` The ${formatCurrency(charge)} delivery charge is yours.` : ''}`,
    },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">Who delivers this order?</legend>
      {options.map((o) => (
        <label key={o.value} className="flex cursor-pointer items-start gap-3 rounded-md border border-line p-3 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50/50">
          <input type="radio" name="delivery_by" value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-1" />
          <span>
            <span className="block text-sm font-medium">{o.title}</span>
            <span className="block text-xs text-ink-muted">{o.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Who delivers an order, the delivery charge's destination, and the switch between TheNearByShop and own delivery. */
export function DeliveryChoicePanel({ orderId, choice }: { orderId: number; choice: DeliveryChoice }) {
  const toast = useToast();
  const [doAction, state] = useOrderActionMutation();
  const [target, setTarget] = useState<DeliveryBy | null>(null);
  const byShop = choice.delivery_by === 'shop';
  const Icon = byShop ? Store : Bike;

  const confirm = async () => {
    if (!target) return;
    try {
      await doAction({ id: orderId, action: 'set_delivery', delivery_by: target }).unwrap();
      toast.success(target === 'shop' ? 'You deliver this order now' : 'TheNearByShop will deliver this order');
      setTarget(null);
    } catch (err) {
      toast.error('Could not change who delivers', err);
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-line p-3" data-testid="delivery-choice">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <Icon className="h-4 w-4 text-ink-subtle" aria-hidden />
          {choice.delivery_by ? (
            <span>
              Delivered by <span className="font-medium">{DELIVERY_BY_LABEL[choice.delivery_by]}</span>
            </span>
          ) : choice.ask_on_accept ? (
            <span>You choose who delivers when you accept this order.</span>
          ) : (
            <span>
              Will be delivered by <span className="font-medium">{DELIVERY_BY_LABEL[choice.default ?? 'thenearbyshop']}</span> (your setting)
            </span>
          )}
        </div>
        {choice.in_building && <Badge tone="info">Same building as your shop</Badge>}
        {byShop && Number(choice.delivery_charge) > 0 && <Badge tone="success">{formatCurrency(choice.delivery_charge)} delivery charge to you</Badge>}
      </div>
      {(choice.can_switch_to_shop || choice.can_switch_to_thenearbyshop) && (
        <div className="flex flex-wrap gap-2">
          {choice.can_switch_to_shop && (
            <Button size="sm" variant="outline" leftIcon={<Store className="h-4 w-4" />} onClick={() => setTarget('shop')}>
              Deliver it myself
            </Button>
          )}
          {choice.can_switch_to_thenearbyshop && (
            <Button size="sm" variant="outline" leftIcon={<Bike className="h-4 w-4" />} onClick={() => setTarget('thenearbyshop')}>
              Hand to TheNearByShop
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        onConfirm={confirm}
        loading={state.isLoading}
        title={target === 'shop' ? 'Deliver this order yourself?' : 'Hand this order to TheNearByShop?'}
        description={
          target === 'shop'
            ? 'Any rider search for this order is stopped. You mark it out for delivery and delivered, and the delivery charge is yours.'
            : 'A TheNearByShop delivery partner is requested once the order is ready for pickup.'
        }
        confirmLabel={target === 'shop' ? 'Deliver it myself' : 'Hand to TheNearByShop'}
      />
    </div>
  );
}
