import { Card, CardBody, CardHeader, Switch } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import type { ShopProfile } from '@/types/api';
import { useUpdateShopProfileMutation } from './api';

const TYPES = [
  { key: 'dine_in', field: 'offers_dine_in', label: 'Dine-in', hint: 'Customers eat at your tables. A table QR always allows it.' },
  { key: 'takeaway', field: 'offers_takeaway', label: 'Takeaway', hint: 'You pack the order; the customer takes it away.' },
  { key: 'pickup', field: 'offers_pickup', label: 'Store pickup', hint: 'The customer collects it at the counter.' },
] as const;

/**
 * Ways a customer at the shop (after scanning its QR code, or standing nearby) can order besides home delivery.
 * Each switch follows the shop's category until the vendor changes it; "Use default" goes back to that.
 */
export function OrderTypesCard({ shop, canEdit = true }: { shop: ShopProfile; canEdit?: boolean }) {
  const toast = useToast();
  const [update, { isLoading }] = useUpdateShopProfileMutation();
  if (!shop.fulfilment_defaults) return null; // server without order types

  const set = async (field: (typeof TYPES)[number]['field'], value: boolean | null, label: string) => {
    try {
      await update({ [field]: value }).unwrap();
      toast.success(value === null ? `${label}: back to your category's default` : `${label} ${value ? 'on' : 'off'}`);
    } catch (err) {
      toast.error('Could not save', err);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Orders at your shop"
        description="Offered next to home delivery to customers who scan your shop's QR code or are at the shop. No delivery charge, no rider."
      />
      <CardBody className="divide-y divide-line p-0">
        {TYPES.map((t) => {
          const own = shop[t.field];
          const byDefault = Boolean(shop.fulfilment_defaults?.[t.key]);
          const on = own ?? byDefault;
          return (
            <div key={t.key} className="flex items-start justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t.label}</p>
                <p className="text-xs text-ink-subtle">{t.hint}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  {own === null || own === undefined ? (
                    `Your category's default (${byDefault ? 'on' : 'off'})`
                  ) : (
                    <>
                      You turned it {own ? 'on' : 'off'}.{' '}
                      <button type="button" className="font-medium text-brand-700 underline disabled:opacity-50 dark:text-brand-300"
                        disabled={isLoading || !canEdit} onClick={() => set(t.field, null, t.label)}>
                        Use default ({byDefault ? 'on' : 'off'})
                      </button>
                    </>
                  )}
                </p>
              </div>
              <Switch checked={on} label={t.label} disabled={isLoading || !canEdit} onChange={(v) => set(t.field, v, t.label)} />
            </div>
          );
        })}
      </CardBody>
    </Card>
  );
}
