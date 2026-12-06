import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui';
import { CameraScanButton } from '@/features/scanner/CameraScanButton';
import { cn } from '@/utils/cn';

interface SearchInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  /** Adds a camera button that scans a barcode into the search. */
  scan?: boolean;
}

export function SearchInput({ value, onChange, placeholder = 'Search…', label = 'Search', className, scan }: SearchInputProps) {
  return (
    <div className={`relative ${className ?? 'w-full sm:w-72'}`}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
      <Input type="search" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cn('pl-8', scan ? 'pr-14' : 'pr-8')} />
      <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
        {value && (
          <button type="button" onClick={() => onChange('')} className="p-1 text-ink-subtle hover:text-ink" aria-label="Clear search">
            <X className="h-4 w-4" />
          </button>
        )}
        {scan && <CameraScanButton iconOnly onScan={(code) => onChange(code)} label="Scan a barcode to search" />}
      </span>
    </div>
  );
}
