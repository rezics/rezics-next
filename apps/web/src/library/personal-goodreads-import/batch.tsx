import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { VndbVisit } from '../personal-list-import/visit';
import { useGoodreadsPort } from './port';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportAction as Button } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import type { Reviewed } from './decisions';
import type { GoodreadsOutcome } from './native';
import { ReviewedEdition, SourceEvidence } from './row';

// A results batch only mounts after an exact confirmation receipt. Each distinct
// applied edition gets one current Entry read, irrespective of its source page.
function useAppliedStatuses(rows: GoodreadsOutcome[] | undefined, visit: VndbVisit | undefined) {
  const port = useGoodreadsPort();
  const [states, setStates] = useState(() => new Map<string, string | null>());
  const [stop, setStop] = useState<'unavailable' | 'retry' | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const targetId = rows?.find((row) => row.outcome === 'applied' && !states.has(row.targetId))?.targetId;
  useVisibleRead(targetId, visit && targetId && !stop ? 0 : null, () => {
    if (!visit?.current() || !targetId) return;
    const controller = new AbortController();
    active.current = controller;
    void port
      .status({ targetId }, visit, controller.signal)
      .catch(() => ({ kind: 'uncertain' as const }))
      .then((result) => {
        if (controller.signal.aborted || !visit.current()) return;
        if (
          result.kind === 'ok' &&
          result.value?.targetId === targetId &&
          (result.value.state === null || (typeof result.value.state === 'string' && result.value.state.trim()))
        ) {
          setStates((current) => new Map(current).set(targetId, result.value.state));
        } else {
          setStop(result.kind === 'refused' ? 'unavailable' : 'retry');
        }
      });
  });

  return (item: Reviewed) => {
    const state = states.get(item.targetId);
    const label =
      state === undefined
        ? stop
          ? m.library_subject_unavailable()
          : m.library_goodreads_checking()
        : state === null
          ? m.library_goodreads_no_entry()
          : state === item.stateId
            ? item.state
            : state;
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p>
          {m.library_entry_management_current()} · <bdi>{label}</bdi>
        </p>
        {stop === 'retry' && targetId === item.targetId && (
          <Button type="button" variant="outline" onClick={() => setStop(null)}>
            {m.library_entry_catalogue_recheck()}
          </Button>
        )}
      </div>
    );
  };
}

export function TransferBatch({
  items,
  outcomes,
  visit,
  busy,
  onLocate,
  onReopen,
  dateReview,
}: {
  items: Reviewed[];
  outcomes?: GoodreadsOutcome[];
  visit?: VndbVisit;
  busy: boolean;
  dateReview?: (ordinal: number) => ReactNode;
  onReopen?: (ordinal: number) => void;
  onLocate: ((ordinal: number) => void) | null;
}) {
  const currentStatus = useAppliedStatuses(outcomes, visit);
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
                {outcome && (
                  <p>{outcome.outcome === 'applied' ? m.library_goodreads_applied() : m.library_goodreads_stale()}</p>
                )}
                {outcome?.outcome === 'applied' && (
                  <>
                    {currentStatus(item)}
                    {onReopen && (
                      <Button type="button" variant="outline" disabled={busy} onClick={() => onReopen(item.ordinal)}>
                        {m.library_goodreads_reopen_result()}
                      </Button>
                    )}
                    {dateReview?.(item.ordinal)}
                  </>
                )}
              </div>
            </div>
          </ImportBatchItem>
        );
      })}
    </ImportBatchList>
  );
}
