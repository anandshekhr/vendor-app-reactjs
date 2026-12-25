import { useState } from 'react';
import { Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { isValidIndianMobile, normalizeIndianMobile } from '@/utils/phone';
import type { OrderDetail } from '@/types/api';
import { usePosSendReceiptMutation } from './api';

/**
 * A POS sale's receipt for the customer: the link to view it online (the public receipt page, no login), and
 * sending that link on WhatsApp, now or again. A name or number typed here is saved on the sale.
 */
export function PosReceiptWhatsAppCard({ order }: { order: OrderDetail }) {
  const toast = useToast();
  const [send, state] = usePosSendReceiptMutation();
  const [name, setName] = useState(order.customer_name ?? '');
  const [phone, setPhone] = useState(order.customer_phone ?? '');
  const available = order.receipt_whatsapp_available;
  const link = order.invoice_url ?? null;
  const phoneInvalid = phone.trim() !== '' && !isValidIndianMobile(phone);
  // A number masked by the contact-privacy window ("98XXXXXX10") can't be sent to; the cashier has to type it again.
  const masked = /x/i.test(phone);

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Receipt link copied');
    } catch {
      toast.info('Receipt link', link);
    }
  };

  const submit = async () => {
    try {
      const res = await send({
        orderId: order.id,
        customer_name: name.trim(),
        customer_phone: masked ? '' : normalizeIndianMobile(phone),
      }).unwrap();
      toast.success('Receipt sent on WhatsApp', res.customer_phone);
    } catch (err) {
      const e = isApiError(err) ? err : null;
      if (e?.status === 429) toast.info('Already sent', 'The receipt was just sent. Try again in a minute.');
      else toast.error('Receipt not sent', err);
    }
  };

  return (
    <Card>
      <CardHeader title="Customer receipt" description="Share the receipt link, or send it on WhatsApp." />
      <CardBody className="space-y-3">
        {link && (
          <div className="flex flex-wrap gap-2">
            <a href={link} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" leftIcon={<ExternalLink className="h-4 w-4" />}>
                View receipt online
              </Button>
            </a>
            <Button variant="outline" size="sm" leftIcon={<Copy className="h-4 w-4" />} onClick={copyLink}>
              Copy link
            </Button>
          </div>
        )}
        {available === false ? (
          <p className="text-sm text-ink-subtle">WhatsApp receipts are not set up yet. You can still copy the link and share it.</p>
        ) : available === undefined ? null : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Customer name">
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </Field>
              <Field label="WhatsApp number" error={phoneInvalid && !masked ? 'Enter a valid 10-digit mobile number.' : undefined}>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
              </Field>
            </div>
            <Button
              leftIcon={<MessageCircle className="h-4 w-4" />}
              loading={state.isLoading}
              disabled={!phone.trim() || (phoneInvalid && !masked)}
              onClick={submit}
            >
              {order.history?.some((h) => h.note === 'Receipt sent on WhatsApp.') ? 'Send receipt again' : 'Send receipt on WhatsApp'}
            </Button>
          </>
        )}
      </CardBody>
    </Card>
  );
}
