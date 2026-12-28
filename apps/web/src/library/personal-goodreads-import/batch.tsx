import type { ReactNode } from 'react';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportAction as Button } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import type { Reviewed } from './decisions';
import type { GoodreadsOutcome } from './native';
import { ReviewedEdition, SourceEvidence } from './row';

export function TransferBatch({
  items,
  outcomes,
  busy,
  onLocate,
  onReopen,
  dateReview,
}: {
  items: Reviewed[];
  outcomes?: GoodreadsOutcome[];
  busy: boolean;
  dateReview?: (ordinal: number) => ReactNode;
  onReopen?: (ordinal: number) => void;
  onLocate: ((ordinal: number) => void) | null;
}) {
  return (
    <ImportBatchList>
      {items.map((item) => {
        const outcome = outcomes?.find((row) => row.ordinal === item.ordinal);
        return (
          <ImportBatchItem
            key={item.ordinal}
            title={
              <>
                {m.rwimportjump_position({ position: item.ordinal + 1 })} · <bdi>{item.title}</bdi>
              </>
            }
          >
            <div className="grid min-w-0 items-start gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
              <SourceEvidence item={item} />
              <div className="min-w-0 space-y-2">
                <ReviewedEdition item={item} />
                {onLocate && (
                  <Button type="button" variant="outline" disabled={busy} onClick={() => onLocate(item.ordinal)}>
                    {m.library_goodreads_undo_choice()}
                  </Button>
                )}
                {outcome?.outcome === 'applied' && onReopen && (
                  <Button type="button" variant="outline" disabled={busy} onClick={() => onReopen(item.ordinal)}>
                    {m.library_goodreads_reopen_result()}
                  </Button>
                )}
                {outcome && (
                  <p>{outcome.outcome === 'applied' ? m.library_goodreads_applied() : m.library_goodreads_stale()}</p>
                )}
                {outcome?.outcome === 'applied' && dateReview?.(item.ordinal)}
              </div>
            </div>
          </ImportBatchItem>
        );
      })}
    </ImportBatchList>
  );
}
