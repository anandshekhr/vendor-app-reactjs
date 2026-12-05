import type { CSSProperties } from 'react';
import { Camera, IndianRupee, ShoppingBag } from 'lucide-react';
import { cn } from '@/utils/cn';

export type QrCardDesign = 'classic' | 'notice' | 'minimal';

export const QR_CARD_DESIGNS: { value: QrCardDesign; label: string; hint: string }[] = [
  { value: 'classic', label: 'Classic', hint: 'Brand red, with a "Not for payment" strip' },
  { value: 'notice', label: 'Notice', hint: 'Yellow and black, 3 easy steps — hardest to mistake for a payment QR' },
  { value: 'minimal', label: 'Minimal', hint: 'White with a red border and a crossed-out ₹' },
];

interface QrCardProps {
  shopName: string;
  qrSvg: string;
  code: string;
  tableNumber?: string | null;
  design?: QrCardDesign;
  className?: string;
  style?: CSSProperties;
}

const BRAND = '#C23C3C';

/** A ₹ sign struck through: "don't pay with this code". */
function NoPayIcon({ className }: { className?: string }) {
  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-current', className)} aria-hidden>
      <IndianRupee className="h-[60%] w-[60%]" />
      <span className="absolute h-[2px] w-[120%] rotate-[-45deg] bg-current" />
    </span>
  );
}

/**
 * The shop's printable QR card: a 4 in × 2 in landscape card (101.6 × 50.8 mm), sized in real inches so it prints
 * at exactly that size. Every design says it opens the shop's menu and is NOT a payment QR, because a portrait card
 * with a big QR looked like a UPI standee and customers tried to pay with it.
 */
export function QrCard({ shopName, qrSvg, code, tableNumber, design = 'classic', className, style }: QrCardProps) {
  const qr = <img src={qrSvg} alt={`QR code ${code} for ${shopName}`} className="h-full w-full" />;
  const scanLine = tableNumber ? `Table ${tableNumber} · scan to order` : 'Scan with your phone camera to order';
  const box = 'relative flex h-[2in] w-[4in] shrink-0 overflow-hidden bg-white text-black break-inside-avoid';

  if (design === 'notice') {
    return (
      <div className={cn(box, 'flex-col bg-[#FFD400]', className)} style={style} data-design="notice">
        <div className="flex items-center justify-center gap-[0.06in] bg-black px-[0.1in] py-[0.045in] text-[8.5pt] font-extrabold uppercase tracking-wide text-[#FFD400]">
          <ShoppingBag className="h-[0.13in] w-[0.13in]" aria-hidden /> Scan to order · Not a payment QR
        </div>
        <div className="flex min-h-0 flex-1 items-center gap-[0.1in] px-[0.1in] py-[0.06in]">
          <div className="h-[1.45in] w-[1.45in] shrink-0 rounded-[0.06in] bg-white p-[0.04in]">{qr}</div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[11.5pt] font-extrabold leading-tight">{shopName}</p>
            {tableNumber && <p className="text-[8pt] font-bold">Table {tableNumber}</p>}
            <ol className="mt-[0.05in] space-y-[0.02in] text-[7.5pt] font-semibold leading-snug">
              <li>
                <span className="mr-[0.04in] inline-flex h-[0.14in] w-[0.14in] items-center justify-center rounded-full bg-black text-[6.5pt] text-[#FFD400]">1</span>
                Open phone camera / Google Lens
              </li>
              <li>
                <span className="mr-[0.04in] inline-flex h-[0.14in] w-[0.14in] items-center justify-center rounded-full bg-black text-[6.5pt] text-[#FFD400]">2</span>
                Scan this code
              </li>
              <li>
                <span className="mr-[0.04in] inline-flex h-[0.14in] w-[0.14in] items-center justify-center rounded-full bg-black text-[6.5pt] text-[#FFD400]">3</span>
                Order — get it delivered
              </li>
            </ol>
            <p className="mt-[0.04in] text-[6.5pt] font-bold">Don't scan with UPI / payment apps · {code}</p>
          </div>
        </div>
      </div>
    );
  }

  if (design === 'minimal') {
    return (
      <div className={cn(box, 'items-center gap-[0.12in] rounded-[0.12in] border-[3px] px-[0.12in]', className)} style={{ borderColor: BRAND, ...style }} data-design="minimal">
        <div className="h-[1.6in] w-[1.6in] shrink-0">{qr}</div>
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <p className="text-[7pt] font-semibold uppercase tracking-[0.12em]" style={{ color: BRAND }}>
            Order online
          </p>
          <p className="line-clamp-2 text-[13pt] font-bold leading-tight">{shopName}</p>
          <p className="mt-[0.04in] flex items-center gap-[0.05in] text-[7.5pt] text-black/75">
            <Camera className="h-[0.14in] w-[0.14in] shrink-0" aria-hidden /> {scanLine}
          </p>
          <p className="mt-[0.06in] flex items-center gap-[0.06in] text-[7.5pt] font-semibold" style={{ color: BRAND }}>
            <NoPayIcon className="h-[0.2in] w-[0.2in]" /> Not for payment
          </p>
          <p className="mt-[0.06in] text-[6.5pt] text-black/50">TheNearByShop · {code}</p>
        </div>
      </div>
    );
  }

  // classic
  return (
    <div className={cn(box, 'rounded-[0.1in] border-2', className)} style={{ borderColor: BRAND, ...style }} data-design="classic">
      <div className="flex w-[0.42in] shrink-0 items-center justify-center" style={{ background: BRAND }}>
        <span className="-rotate-90 whitespace-nowrap text-[7.5pt] font-bold tracking-[0.12em] text-white">TheNearByShop</span>
      </div>
      <div className="flex items-center px-[0.08in]">
        <div className="h-[1.55in] w-[1.55in]">{qr}</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center py-[0.08in] pr-[0.1in]">
        <p className="line-clamp-2 text-[12pt] font-bold leading-tight">{shopName}</p>
        <p className="mt-[0.05in] flex items-start gap-[0.05in] text-[7.5pt] leading-snug text-black/80">
          <Camera className="mt-[0.01in] h-[0.14in] w-[0.14in] shrink-0" aria-hidden /> {scanLine}
        </p>
        <p className="mt-[0.03in] text-[6.5pt] text-black/50">Opens the shop's menu · {code}</p>
        <p className="mt-[0.07in] flex items-center gap-[0.05in] rounded-[0.05in] px-[0.06in] py-[0.03in] text-[7pt] font-bold uppercase text-white" style={{ background: BRAND }}>
          <NoPayIcon className="h-[0.16in] w-[0.16in] border-white text-white" /> Not for payment
        </p>
      </div>
    </div>
  );
}
