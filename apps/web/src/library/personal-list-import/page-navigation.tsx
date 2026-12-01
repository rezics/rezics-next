import { useEffect, useRef, type Ref } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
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
    <header className="min-w-0 space-y-2">
      <h2 className="text-xl font-semibold">{m.library_import_review()}</h2>
      {help ? <p className="text-sm text-muted-foreground">{help}</p> : null}
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className="rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
        data-import-review-status
      >
        {status}
      </p>
    </header>
  );
}

const actionClass = 'h-auto min-h-7 max-w-full shrink whitespace-normal [overflow-wrap:anywhere]';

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
    <nav className="space-y-2" aria-label={m.library_import_page_navigation()}>
      <p className="text-sm text-muted-foreground">{help ?? m.library_import_page_navigation_help()}</p>
      {position.atRetainedEdge ? <p role="status">{m.library_import_page_history_edge()}</p> : null}
      <div className="flex flex-wrap gap-3">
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
    <div className="space-y-2 rounded-md border p-3" role="group" aria-label={m.library_import_page_retry()}>
      <p role="status">{m.library_import_page_read_failed()}</p>
      <Button type="button" variant="outline" className={actionClass} disabled={busy} onClick={onRetry}>
        {m.library_import_page_retry()}
      </Button>
    </div>
  );
}
