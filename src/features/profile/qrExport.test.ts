import { describe, expect, it } from 'vitest';
import { buildSheetPdf, safeFilename, sheetSpec, svgBlobFromDataUri } from './qrExport';

const readText = (b: Blob) =>
  new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsText(b);
  });

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

describe('QR sheet PDF', () => {
  it('places cards like the print layouts, inside the page', () => {
    for (const layout of ['sheet6', 'sheet10', 'single', 'poster'] as const) {
      const spec = sheetSpec(layout);
      for (const s of spec.slots) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.x + s.w).toBeLessThanOrEqual(spec.w + 0.01);
        expect(s.y + s.h).toBeLessThanOrEqual(spec.h + 0.01);
      }
    }
    expect(sheetSpec('sheet6').slots).toHaveLength(6);
    expect(sheetSpec('sheet10').slots).toHaveLength(10);
    expect(sheetSpec('single')).toMatchObject({ w: 101.6, h: 50.8 });
  });

  it('writes a well-formed PDF with one image per card and the right page count', () => {
    const images = new Map([['A', { jpeg, width: 1200, height: 600 }], ['B', { jpeg, width: 1200, height: 600 }]]);
    const bytes = buildSheetPdf('sheet6', ['A', 'A', 'A', 'B', 'B', 'B', 'B'], images);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(text.match(/ Do Q/g)).toHaveLength(7);
    // xref offsets point at their objects
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    const offsets = text.slice(xref).split('\n').slice(3).filter((l) => l.endsWith(' n ')).map((l) => Number(l.slice(0, 10)));
    offsets.forEach((o, i) => expect(text.slice(o, o + 10)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
});

describe('QR files', () => {
  it('turns the API data URI into an SVG file', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
    expect(await readText(svgBlobFromDataUri(`data:image/svg+xml;base64,${btoa(svg)}`))).toBe(svg);
    expect(await readText(svgBlobFromDataUri(`data:image/svg+xml,${encodeURIComponent(svg)}`))).toBe(svg);
  });
  it('makes safe file names', () => {
    expect(safeFilename('Sharma General Store / Main')).toBe('Sharma-General-Store-Main');
    expect(safeFilename('***')).toBe('shop');
  });
});
