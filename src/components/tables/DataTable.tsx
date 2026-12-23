import { Fragment, useCallback, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown } from 'lucide-react';
import { Checkbox, SkeletonRows } from '@/components/ui';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { cn } from '@/utils/cn';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  className?: string;
  headerClassName?: string;
  sortable?: boolean;
  /** Hide below the `md` breakpoint to keep tables readable on phones. */
  hideOnMobile?: boolean;
  align?: 'left' | 'right' | 'center';
}

export type SortState = { key: string; direction: 'asc' | 'desc' } | null;

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string | number;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  selectable?: boolean;
  selected?: Set<string | number>;
  onSelectedChange?: (next: Set<string | number>) => void;
  caption?: string;
  /** Rows get a toggle that opens this panel under them (e.g. the items of a sale). Rendered only while open. */
  renderExpanded?: (row: T) => ReactNode;
  /** Accessible name of a row's toggle, e.g. "items of sale #12". */
  expandLabel?: (row: T) => string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  onRowClick,
  sort,
  onSortChange,
  selectable,
  selected,
  onSelectedChange,
  caption,
  renderExpanded,
  expandLabel,
}: DataTableProps<T>) {
  const [expanded, setExpanded] = useState<Set<string | number>>(() => new Set());
  // The visible width of the scroll box: an opened row's panel is held to it (and pinned left), so on a phone a table
  // wider than the screen doesn't push the panel's own columns out of view.
  const [boxWidth, setBoxWidth] = useState<number | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const scrollBox = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    observer.current.observe(el);
  }, []);
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading && !rows) return <SkeletonRows cols={Math.min(columns.length, 5)} />;
  if (!rows || rows.length === 0) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;

  const allKeys = rows.map(rowKey);
  const allSelected = selectable && selected && allKeys.length > 0 && allKeys.every((k) => selected.has(k));

  const toggleSort = (key: string) => {
    if (!onSortChange) return;
    if (!sort || sort.key !== key) onSortChange({ key, direction: 'asc' });
    else if (sort.direction === 'asc') onSortChange({ key, direction: 'desc' });
    else onSortChange(null);
  };

  const toggleExpanded = (key: string | number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const colCount = columns.length + (selectable ? 1 : 0) + (renderExpanded ? 1 : 0);

  const alignClass = (a?: Column<T>['align']) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

  return (
    // relative: absolutely positioned bits inside (e.g. sr-only labels) stay in this scroll box instead of widening the page
    // on phones -- which pushed bottom-sheet dialogs partly off screen.
    <div ref={renderExpanded ? scrollBox : undefined} className={cn('relative overflow-x-auto', loading && 'opacity-60')}>
      <table className="min-w-full text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line bg-ink/[0.02] text-xs uppercase tracking-wide text-ink-subtle">
            {renderExpanded && (
              <th scope="col" className="w-10 px-2 py-2.5">
                <span className="sr-only">Details</span>
              </th>
            )}
            {selectable && (
              <th scope="col" className="w-10 px-3 py-2.5">
                <Checkbox
                  aria-label="Select all rows"
                  checked={Boolean(allSelected)}
                  onChange={(e) => onSelectedChange?.(e.target.checked ? new Set(allKeys) : new Set())}
                />
              </th>
            )}
            {columns.map((col) => {
              const sorted = sort?.key === col.key ? sort.direction : null;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn('whitespace-nowrap px-3 py-2.5 font-medium', alignClass(col.align), col.hideOnMobile && 'hidden md:table-cell', col.headerClassName)}
                >
                  {col.sortable && onSortChange ? (
                    <button type="button" onClick={() => toggleSort(col.key)} className="inline-flex items-center gap-1 uppercase hover:text-ink">
                      {col.header}
                      {sorted === 'asc' ? <ArrowUp className="h-3 w-3" /> : sorted === 'desc' ? <ArrowDown className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-50" />}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => {
            const key = rowKey(row);
            const open = Boolean(renderExpanded) && expanded.has(key);
            const panelId = `row-panel-${String(key).replace(/[^\w-]/g, '_')}`;
            return (
              <Fragment key={key}>
                <tr
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn('transition-colors', onRowClick && 'cursor-pointer hover:bg-ink/[0.03]', selected?.has(key) && 'bg-brand-50/50 dark:bg-brand-900/10')}
                >
                  {renderExpanded && (
                    <td className="w-10 px-2 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => toggleExpanded(key)}
                        aria-expanded={open}
                        aria-controls={open ? panelId : undefined}
                        aria-label={`${open ? 'Hide' : 'Show'} ${expandLabel ? expandLabel(row) : 'details'}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-ink/[0.06] hover:text-ink"
                      >
                        <ChevronRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} aria-hidden />
                      </button>
                    </td>
                  )}
                  {selectable && (
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        aria-label={`Select row ${key}`}
                        checked={selected?.has(key) ?? false}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(key);
                          else next.delete(key);
                          onSelectedChange?.(next);
                        }}
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td key={col.key} className={cn('px-3 py-2.5 align-middle', alignClass(col.align), col.hideOnMobile && 'hidden md:table-cell', col.className)}>
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
                {open && renderExpanded && (
                  <tr id={panelId} className="bg-ink/[0.02]">
                    <td colSpan={colCount} className="pb-3 pt-1">
                      <div className="sticky left-0 px-3" style={boxWidth ? { width: boxWidth } : undefined}>
                        {renderExpanded(row)}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
