/**
 * Saving the shop's QR card from a phone. Phones handle `window.print()` and `<a download href="data:...">` badly
 * (in-app browsers and home-screen apps often ignore both, and an SVG file can't be opened from the gallery), so
 * the card is rendered to a 300 dpi PNG, and the print sheet to a PDF, and handed to the phone's share sheet, from
 * where it can be saved, printed or sent to a print shop. Desktops download the file as before.
 */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { QrCard, type QrCardDesign } from './QrCard';

export interface CardInput {
  shopName: string;
  qrSvg: string;
  code: string;
  tableNumber?: string | null;
  design: QrCardDesign;
}

/** The card is 4 × 2 in; at 300 dpi that is 1200 × 600 px. CSS lays it out at 96 px per inch. */
const DPI = 300;
const CSS_DPI = 96;

/** Touch-first device (phone / tablet): prefer the share sheet over a download. */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

async function imagesLoaded(root: HTMLElement): Promise<void> {
  await Promise.all(
    Array.from(root.querySelectorAll('img')).map((img) =>
      img.complete ? Promise.resolve() : img.decode?.().catch(() => undefined) ?? Promise.resolve(),
    ),
  );
}

/** Renders one card off-screen at print resolution. */
export async function renderCardCanvas(card: CardInput, dpi = DPI): Promise<HTMLCanvasElement> {
  const { toCanvas } = await import('html-to-image');
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<QrCard shopName={card.shopName} qrSvg={card.qrSvg} code={card.code} tableNumber={card.tableNumber} design={card.design} />));
    const el = host.firstElementChild as HTMLElement;
    await imagesLoaded(el);
    return await toCanvas(el, { pixelRatio: dpi / CSS_DPI, backgroundColor: '#ffffff', skipFonts: true, cacheBust: false });
  } finally {
    root.unmount();
    host.remove();
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), type, quality));
}

export type SaveResult = 'shared' | 'downloaded' | 'cancelled';

/**
 * Phones: the share sheet (Save to Files / Photos, Print, WhatsApp…). Elsewhere, or where sharing files isn't
 * supported: a download from a blob URL (data: URLs are refused by several mobile browsers).
 */
export async function saveFile(blob: Blob, filename: string): Promise<SaveResult> {
  const file = new File([blob], filename, { type: blob.type });
  if (isTouchDevice() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      // Share refused (e.g. not allowed in this context): fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

/** The QR code itself as an SVG file, from the API's data URI. */
export function svgBlobFromDataUri(uri: string): Blob {
  const comma = uri.indexOf(',');
  const meta = uri.slice(0, comma);
  const body = uri.slice(comma + 1);
  const text = meta.includes(';base64') ? atob(body) : decodeURIComponent(body);
  return new Blob([text], { type: 'image/svg+xml' });
}

export function safeFilename(name: string): string {
  return name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'shop';
}

// ─── PDF of the print sheet ──────────────────────────────────────────────────

export type SheetLayout = 'sheet6' | 'sheet10' | 'single' | 'poster';

interface PageSpec {
  /** Page size in mm. */
  w: number;
  h: number;
  /** Where each card goes on the page, in mm from the top-left, and its size. */
  slots: { x: number; y: number; w: number; h: number }[];
}

const CARD_W = 101.6;
const CARD_H = 50.8;

/** The same placement as the print stylesheet (QrPrintPage LAYOUTS), in mm. */
export function sheetSpec(layout: SheetLayout): PageSpec {
  if (layout === 'single') return { w: CARD_W, h: CARD_H, slots: [{ x: 0, y: 0, w: CARD_W, h: CARD_H }] };
  if (layout === 'poster') {
    const w = CARD_W * 2.5;
    const h = CARD_H * 2.5;
    return { w: 297, h: 210, slots: [{ x: (297 - w) / 2, y: (210 - h) / 2, w, h }] };
  }
  if (layout === 'sheet10') {
    const slots = Array.from({ length: 10 }, (_, i) => ({ x: 3 + (i % 2) * CARD_W, y: 3 + Math.floor(i / 2) * CARD_H, w: CARD_W, h: CARD_H }));
    return { w: 210, h: 297, slots };
  }
  // sheet6: A4 landscape, 10 mm margins, two columns centred with a 6 mm gap.
  const gap = 6;
  const left = (297 - (2 * CARD_W + gap)) / 2;
  const slots = Array.from({ length: 6 }, (_, i) => ({ x: left + (i % 2) * (CARD_W + gap), y: 10 + Math.floor(i / 2) * (CARD_H + gap), w: CARD_W, h: CARD_H }));
  return { w: 297, h: 210, slots };
}

const PT_PER_MM = 72 / 25.4;
const enc = new TextEncoder();

/**
 * A minimal PDF: one JPEG image per distinct card, placed into the layout's slots. `cards` is the full print list
 * (copies included); `images` maps each card's key to its JPEG bytes and pixel size.
 */
export function buildSheetPdf(
  layout: SheetLayout,
  cards: string[],
  images: Map<string, { jpeg: Uint8Array; width: number; height: number }>,
): Uint8Array {
  const spec = sheetSpec(layout);
  const perPage = spec.slots.length;
  const pageCount = Math.max(1, Math.ceil(cards.length / perPage));
  const keys = [...images.keys()];

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  // Object numbers: 1 catalog, 2 pages, then images, then (page, content) pairs.
  const imageObj = (i: number) => 3 + i;
  const pageObj = (p: number) => 3 + keys.length + p * 2;
  const totalObjects = 2 + keys.length + pageCount * 2;
  const startObj = (n: number) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  startObj(2);
  push(`<< /Type /Pages /Kids [${Array.from({ length: pageCount }, (_, p) => `${pageObj(p)} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`);

  keys.forEach((key, i) => {
    const img = images.get(key)!;
    startObj(imageObj(i));
    push(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`);
    push(img.jpeg);
    push('\nendstream\nendobj\n');
  });

  const pw = spec.w * PT_PER_MM;
  const ph = spec.h * PT_PER_MM;
  const resources = `<< /XObject << ${keys.map((_, i) => `/Im${i} ${imageObj(i)} 0 R`).join(' ')} >> >>`;
  for (let p = 0; p < pageCount; p++) {
    const ops = cards
      .slice(p * perPage, (p + 1) * perPage)
      .map((key, i) => {
        const s = spec.slots[i];
        const w = s.w * PT_PER_MM;
        const h = s.h * PT_PER_MM;
        const x = s.x * PT_PER_MM;
        const y = ph - s.y * PT_PER_MM - h; // PDF origin is bottom-left
        return `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${keys.indexOf(key)} Do Q`;
      })
      .join('\n');
    const content = enc.encode(ops);
    startObj(pageObj(p));
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources ${resources} /Contents ${pageObj(p) + 1} 0 R >>\nendobj\n`);
    startObj(pageObj(p) + 1);
    push(`<< /Length ${content.length} >>\nstream\n`);
    push(content);
    push('\nendstream\nendobj\n');
  }

  const xref = length;
  push(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let n = 1; n <= totalObjects; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Renders each distinct card once and builds the print sheet as a PDF. */
export async function sheetPdfBlob(layout: SheetLayout, cards: { key: string; card: CardInput }[]): Promise<Blob> {
  const images = new Map<string, { jpeg: Uint8Array; width: number; height: number }>();
  for (const { key, card } of cards) {
    if (images.has(key)) continue;
    const canvas = await renderCardCanvas(card);
    const jpeg = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.95)).arrayBuffer());
    images.set(key, { jpeg, width: canvas.width, height: canvas.height });
  }
  const pdf = buildSheetPdf(layout, cards.map((c) => c.key), images);
  return new Blob([pdf], { type: 'application/pdf' });
}
