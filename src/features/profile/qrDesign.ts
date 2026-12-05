import { useState } from 'react';
import type { QrCardDesign } from './QrCard';

const KEY = 'tnbs.qr.design';
const DESIGNS: QrCardDesign[] = ['classic', 'notice', 'minimal'];

/** The QR card design this device last chose (preview and print use the same one). */
export function useQrDesign(): [QrCardDesign, (d: QrCardDesign) => void] {
  const [design, setDesign] = useState<QrCardDesign>(() => {
    try {
      const saved = localStorage.getItem(KEY) as QrCardDesign | null;
      return saved && DESIGNS.includes(saved) ? saved : 'classic';
    } catch {
      return 'classic';
    }
  });
  const choose = (d: QrCardDesign) => {
    setDesign(d);
    try {
      localStorage.setItem(KEY, d);
    } catch {
      /* private mode: just not remembered */
    }
  };
  return [design, choose];
}

/** Splits `items` into pages of `size`. */
export function pages<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
