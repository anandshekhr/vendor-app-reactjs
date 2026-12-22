/**
 * Mock of /vendor/dashboard/api/digital-products/* (api-services apps.digital) for development and e2e tests.
 * An uploaded PDF "processes" on the next status poll; its page count comes from the file size so tests can vary it.
 * Switch the feature off with localStorage.setItem('tnbs.mock.digital', 'off'); then reload.
 */
import type { AccessMode, DigitalProduct, DigitalVersion, ListingStatus } from '@/features/digital/api';

type Result = [number, unknown];

const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const CATEGORIES = [
  { id: 901, name: 'eBooks', slug: 'digital-ebooks' },
  { id: 902, name: 'Study Notes', slug: 'digital-study-notes' },
  { id: 903, name: 'Question Papers', slug: 'digital-question-papers' },
];

function enabled(): boolean {
  try {
    return localStorage.getItem('tnbs.mock.digital') !== 'off';
  } catch {
    return true;
  }
}

function parseSpec(spec: string, count: number): number[] {
  const pages = new Set<number>();
  for (const part of spec.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    for (let p = Number(m[1]); p <= Math.min(Number(m[2] ?? m[1]), count); p++) pages.add(p);
  }
  return [...pages];
}

export function createDigitalMock() {
  let nextId = 1;
  let nextVersion = 1;
  const products: DigitalProduct[] = [];
  const versions = new Map<number, DigitalVersion[]>();

  const previewPages = (p: DigitalProduct) => {
    const count = p.current_version?.page_count ?? 0;
    if (!p.preview_enabled || !count) return [];
    const first = Array.from({ length: Math.min(p.preview_first_pages, count) }, (_, i) => i + 1);
    return [...new Set([...first, ...parseSpec(p.preview_pages, count)])].sort((a, b) => a - b);
  };
  const view = (p: DigitalProduct): DigitalProduct => ({
    ...p,
    page_count: p.current_version?.page_count ?? null,
    is_ready: p.current_version?.processing_status === 'completed',
    preview_page_numbers: previewPages(p),
  });
  const find = (id: number) => products.find((p) => p.id === id);
  const NUMBER_FIELDS = ['category', 'download_limit', 'access_days', 'preview_first_pages'];
  const NULLABLE = ['download_limit', 'access_days', 'tax_percentage'];
  const field = (body: any, key: string) => (body instanceof FormData ? body.get(key) : body?.[key]);
  const fields = (body: any): Record<string, unknown> => {
    if (!(body instanceof FormData)) return { ...(body ?? {}) };
    const out: Record<string, unknown> = {};
    body.forEach((v, k) => {
      if (k === 'cover_image') return;
      // Like DRF: a blank number is null; a blank text field stays ''.
      out[k] = v === '' ? (NULLABLE.includes(k) ? null : '') : v === 'true' ? true : v === 'false' ? false : v;
    });
    return out;
  };
  const apply = (p: DigitalProduct, body: any) => {
    const data = fields(body);
    for (const [k, v] of Object.entries(data)) {
      if (k === 'rights_confirmed') continue;
      (p as any)[k] = NUMBER_FIELDS.includes(k) && v !== null ? Number(v) : v;
    }
    if (body instanceof FormData && body.get('cover_image')) p.cover_image_url = `data:image/png;base64,${PNG_1PX}`;
    p.final_price = String(p.price);
    p.updated_at = new Date().toISOString();
  };
  const notFound: Result = [404, { detail: 'Not found.' }];
  const off: Result = [404, { detail: 'Digital products are not available.' }];

  return {
    enabled,
    limits: (): Result =>
      enabled()
        ? [200, { can_sell: true, reason: null, max_upload_mb: 100, max_pages: 2000, storage_used_bytes: versions.size * 2_400_000, storage_quota_bytes: 2048 * 1024 * 1024, review_before_publishing: false }]
        : off,
    categories: (): Result => (enabled() ? [200, CATEGORIES] : off),
    list: (query: URLSearchParams): DigitalProduct[] | null => {
      if (!enabled()) return null;
      const q = (query.get('q') ?? '').toLowerCase();
      const status = query.get('status');
      return products
        .filter((p) => (!q || p.name.toLowerCase().includes(q) || p.author.toLowerCase().includes(q)) && (!status || p.status === status))
        .map(view)
        .reverse();
    },
    create: (body: any): Result => {
      if (!enabled()) return off;
      if (!field(body, 'rights_confirmed') || String(field(body, 'rights_confirmed')) === 'false')
        return [400, { rights_confirmed: ['Confirm that you own this content or have permission to sell it.'] }];
      if (!CATEGORIES.some((c) => c.id === Number(field(body, 'category')))) return [400, { category: ['Choose one of the Digital Products categories.'] }];
      const now = new Date().toISOString();
      const p: DigitalProduct = {
        id: nextId++, product_id: 5000 + nextId, name: '', description: '', short_description: '', category: 0, price: '0', mrp: '0', tax_percentage: null,
        price_includes_gst: true, final_price: '0', cover_image_url: null, author: '', publisher: '', language: '', edition: '', tags: '',
        access_mode: 'read' as AccessMode, download_limit: null, access_days: null, preview_enabled: true, preview_first_pages: 5, preview_pages: '',
        preview_watermark: true, watermark_online: true, watermark_downloads: false, status: 'draft' as ListingStatus, review_note: '',
        rights_confirmed_at: now, published_at: null, current_version: null, page_count: null, is_ready: false, preview_page_numbers: [], sales_count: 0,
        created_at: now, updated_at: now,
      };
      apply(p, body);
      products.push(p);
      return [201, view(p)];
    },
    detail: (id: number): Result => {
      const p = find(id);
      return !enabled() ? off : p ? [200, view(p)] : notFound;
    },
    update: (id: number, body: any): Result => {
      const p = find(id);
      if (!p) return notFound;
      if (field(body, 'access_mode') && field(body, 'access_mode') !== p.access_mode && p.sales_count > 0)
        return [400, { access_mode: ['Customers have bought this product: its access type cannot change.'] }];
      apply(p, body);
      return [200, view(p)];
    },
    remove: (id: number): Result => {
      const i = products.findIndex((p) => p.id === id);
      if (i < 0) return notFound;
      products.splice(i, 1);
      return [204, null];
    },
    upload: (id: number, body: any): Result => {
      const p = find(id);
      if (!p) return notFound;
      const file = body instanceof FormData ? (body.get('file') as File | null) : null;
      if (!file) return [400, { detail: 'Choose a PDF file to upload.' }];
      if (!/\.pdf$/i.test(file.name)) return [400, { detail: 'Upload a PDF file (.pdf).' }];
      const list = versions.get(id) ?? [];
      const version: DigitalVersion = {
        id: nextVersion++, number: list.length + 1, original_filename: file.name, size_bytes: file.size || 1024, size_mb: null,
        page_count: Math.max(1, Math.min(40, Math.round((file.size || 1024) / 1024))), processing_status: 'pending', processing_error: '',
        processing_attempts: 0, processed_at: null, created_at: new Date().toISOString(),
      };
      versions.set(id, [version, ...list]);
      return [201, version];
    },
    status: (id: number): Result => {
      const p = find(id);
      if (!p) return notFound;
      const list = versions.get(id) ?? [];
      // Each poll moves the newest version along: pending → processing → completed.
      const latest = list[0];
      if (latest && latest.processing_status === 'pending') latest.processing_status = 'processing';
      else if (latest && latest.processing_status === 'processing') {
        latest.processing_status = /broken/i.test(latest.original_filename) ? 'failed' : 'completed';
        latest.processing_attempts += 1;
        if (latest.processing_status === 'completed') {
          latest.processed_at = new Date().toISOString();
          p.current_version = { ...latest };
        } else latest.processing_error = 'The PDF could not be opened.';
      }
      return [200, { status: p.status, is_ready: p.current_version?.processing_status === 'completed', current_version: p.current_version?.id ?? null, versions: list }];
    },
    retry: (id: number): Result => {
      const latest = (versions.get(id) ?? [])[0];
      if (!latest || latest.processing_status !== 'failed') return [400, { detail: 'Nothing to retry.' }];
      latest.processing_status = 'pending';
      latest.processing_error = '';
      return [202, latest];
    },
    publish: (id: number): Result => {
      const p = find(id);
      if (!p) return notFound;
      if (p.current_version?.processing_status !== 'completed') return [400, { detail: 'Upload the PDF first.' }];
      if (!p.cover_image_url) return [400, { detail: 'Add a cover image.' }];
      p.status = 'published';
      p.published_at = p.published_at ?? new Date().toISOString();
      return [200, view(p)];
    },
    unpublish: (id: number): Result => {
      const p = find(id);
      if (!p) return notFound;
      p.status = 'unpublished';
      return [200, view(p)];
    },
    page: (id: number): Result => {
      const p = find(id);
      if (!p?.current_version) return [409, { detail: 'This product is still being prepared.' }];
      const bytes = Uint8Array.from(atob(PNG_1PX), (c) => c.charCodeAt(0));
      return [200, new Blob([bytes], { type: 'image/webp' })];
    },
    analytics: (): Result =>
      enabled()
        ? [200, {
            products: products.map((p) => ({ id: p.id, name: p.name, status: p.status, sales: p.sales_count, revenue: '0', preview_views: 0, readers: 0, downloads: 0, refunds: 0, conversion_percent: null })),
            totals: { sales: 0, revenue: '0', downloads: 0, refunds: 0 },
          }]
        : off,
  };
}
