export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/** DRF returns either a paginated envelope or a bare list depending on the view. Normalise to the envelope. */
export function normalizePage<T>(data: unknown): Paginated<T> {
  if (Array.isArray(data)) return { count: data.length, next: null, previous: null, results: data as T[] };
  if (data && typeof data === 'object' && Array.isArray((data as Paginated<T>).results)) {
    const page = data as Paginated<T>;
    return { count: page.count ?? page.results.length, next: page.next ?? null, previous: page.previous ?? null, results: page.results };
  }
  return { count: 0, next: null, previous: null, results: [] };
}

export const DRF_PAGE_SIZE = 10;

type PageResult<E> = { data?: unknown; error?: E };
type PageQuery<E> = (req: { url: string; params?: Record<string, unknown> }) => PromiseLike<PageResult<E>> | PageResult<E>;

/**
 * Every page of a DRF list, for small reference lists the UI must show in full (units, categories). Reading only the
 * first page silently drops entries (DRF's default page size is 10). Stops after `maxPages` as a safety net.
 */
export async function fetchEveryPage<T, E>(
  baseQuery: PageQuery<E>,
  url: string,
  params: Record<string, unknown> = {},
  maxPages = 50,
): Promise<{ data: T[]; error?: undefined } | { error: E; data?: undefined }> {
  const all: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const res = await baseQuery({ url, params: { ...params, page } });
    if (res.error !== undefined) return { error: res.error };
    const chunk = normalizePage<T>(res.data);
    all.push(...chunk.results);
    if (!chunk.next || chunk.results.length === 0) break;
  }
  return { data: all };
}
