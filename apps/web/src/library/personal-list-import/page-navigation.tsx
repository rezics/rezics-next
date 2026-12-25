import { useEffect, useRef, type Ref } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { m } from '../../paraglide/messages.js';

export type ImportPagePosition = {
  previous: number | null;
  canFirst: boolean;
  atRetainedEdge: boolean;
};

/** Coordinates only. The provider's page owner keeps the current body and review authority. */
export class ImportPageCoordinates {
  private current: number | null = null;
  private predecessors: number[] = [];

  constructor(readonly first: number) {}

  observe(coordinate: number): void {
    if (coordinate === this.current) return;
    const previousIndex = this.predecessors.lastIndexOf(coordinate);
    if (coordinate === this.first) {
      this.predecessors = [];
    } else if (previousIndex >= 0) {
      this.predecessors = this.predecessors.slice(0, previousIndex);
    } else if (this.current !== null) {
      this.predecessors = [...this.predecessors, this.current].slice(-8);
    }
    this.current = coordinate;
  }

  retire(): void {
    this.current = null;
    this.predecessors = [];
  }

  position(): ImportPagePosition {
    const previous = this.predecessors.at(-1) ?? null;
    const canFirst = this.current !== null && this.current !== this.first;
    return { previous, canFirst, atRetainedEdge: canFirst && previous === null };
  }
}

/** Orient the reader after an acknowledged read, including a same-coordinate recovery. */
export function useImportPageFocus(revision: number) {
  const status = useRef<HTMLParagraphElement>(null);
  const previous = useRef(0);
  useEffect(() => {
    if (revision !== 0 && previous.current !== revision) status.current?.focus();
    previous.current = revision;
  }, [revision]);
  return status;
}

export function ImportReviewHeader({
  status,
  statusRef,
  help,
}: {
  status: string;
  statusRef?: Ref<HTMLParagraphElement>;
  help?: string;
}) {
  return (
    <header className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 [overflow-wrap:anywhere]">
      <h2 className="text-xl font-semibold">{m.library_import_review()}</h2>
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className="scroll-mt-24 rounded-sm text-sm font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
        data-import-review-status
      >
        {status}
      </p>
      {help ? <p className="basis-full text-sm text-muted-foreground">{help}</p> : null}
    </header>
  );
}

/** Source rows have dense ordinals. The UI uses zero-based offsets even for exclusive-after readers. */
export function importReviewPages({
  offset,
  size,
  shown,
  total,
  nextOffset,
  busy,
  onOffset,
}: {
  offset: number;
  size: number;
  shown: number;
  total: number;
  nextOffset: number | null;
  busy: boolean;
  onOffset: (offset: number) => void;
}) {
  const end = offset + shown;
  const range = m.library_import_row_range({ first: shown ? offset + 1 : 0, last: shown ? end : 0, total });
  // A partial window or an unaligned direct visit can still use its supplied continuation.
  if (
    shown === 0 ||
    size <= 0 ||
    offset < 0 ||
    offset % size ||
    shown !== Math.min(size, total - offset) ||
    nextOffset !== (end < total ? end : null)
  )
    return { range, numbered: false };

  const page = 1 + offset / size;
  const pages = Math.ceil(total / size);
  const navigation = (label: string) => (
    <CataloguePageNavigation
      page={page}
      pages={pages}
      onPageChange={(number) => {
        if (!busy && Number.isSafeInteger(number) && number >= 1 && number <= pages && number !== page)
          onOffset((number - 1) * size);
      }}
      disabled={busy}
      labels={{
        navigation: label,
        previous: m.library_import_previous_page(),
        next: m.library_next_page(),
        page: (number) => m.library_import_numbered_page({ number }),
      }}
    />
  );
  return {
    range,
    numbered: true,
    top: pages > 1 ? navigation(m.library_import_page_navigation()) : null,
    bottom: pages > 1 && shown > 1 ? navigation(m.library_import_after_rows()) : null,
  };
}

const actionClass = 'ui-control shrink';

export function ImportPageNavigation({
  position,
  hasNext,
  nextLabel,
  help,
  busy,
  onFirst,
  onPrevious,
  onNext,
}: {
  position: ImportPagePosition;
  hasNext: boolean;
  nextLabel: string;
  help?: string;
  busy: boolean;
  onFirst: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <nav
      className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 border-y py-3"
      aria-label={m.library_import_page_navigation()}
    >
      <p className="min-w-0 flex-1 basis-52 text-sm text-muted-foreground">
        {help ?? m.library_import_page_navigation_help()}
      </p>
      {position.atRetainedEdge ? <p role="status">{m.library_import_page_history_edge()}</p> : null}
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={busy || !position.canFirst}
          onClick={onFirst}
        >
          {m.library_import_first_page()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={busy || position.previous === null}
          onClick={onPrevious}
        >
          {m.library_import_previous_page()}
        </Button>
        {hasNext ? (
          <Button type="button" variant="outline" className={actionClass} disabled={busy} onClick={onNext}>
            {nextLabel}
          </Button>
        ) : null}
      </div>
    </nav>
  );
}

export function ImportPageReadRecovery({ busy, onRetry }: { busy: boolean; onRetry: () => void }) {
  return (
    <div
      className="flex flex-wrap items-center gap-3 border-l-2 border-primary pl-4 text-sm"
      role="group"
      aria-label={m.library_import_page_retry()}
    >
      <p role="status">{m.library_import_page_read_failed()}</p>
      <Button type="button" variant="outline" className={actionClass} disabled={busy} onClick={onRetry}>
        {m.library_import_page_retry()}
      </Button>
    </div>
  );
}
