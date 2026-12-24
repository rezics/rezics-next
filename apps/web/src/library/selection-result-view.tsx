import { m } from '../paraglide/messages.js';
import { SelectionIdentityFacts, useSelectionIdentity } from './selection-identity';
import type { ShelfWorkContext } from './shelf-work-context/context';
import {
  groupSelectionResults,
  selectionResultStates,
  type SelectionResultItem,
  type SelectionResultState,
} from './selection-review';

const resultLabel: Record<SelectionResultState, () => string> = {
  applied: m.library_bulk_status_applied,
  no_effect: m.library_bulk_status_no_change,
  conflict: m.library_bulk_status_conflict,
  denied: m.library_bulk_status_denied,
  cancelled: m.library_bulk_status_cancelled,
  failed: m.library_bulk_status_failed,
  pending: m.library_bulk_status_pending,
  uncertain: m.library_bulk_status_reconciling,
};

export function SelectionResultView({
  results,
  requestedStatus,
  contexts,
}: {
  results: readonly SelectionResultItem[];
  requestedStatus?: string;
  contexts?: ReadonlyMap<string, ShelfWorkContext | null>;
}) {
  const { id, toggle, titleFor, showId } = useSelectionIdentity(results);
  if (!results.length) return null;
  const groups = groupSelectionResults(results);
  return (
    <section className="min-w-0 max-w-2xl" aria-label={m.library_selection_results()}>
      <div className="flex flex-wrap items-center gap-x-3">
        <h3 className="text-base font-semibold">{m.library_selection_results()}</h3>
        {toggle}
      </div>
      {requestedStatus ? (
        <p className="mb-2 font-medium wrap-anywhere">{m.library_bulk_status_requested({ status: requestedStatus })}</p>
      ) : null}
      <div id={id} className="divide-y border-y">
        {selectionResultStates.map((state) => {
          const items = groups[state];
          if (!items.length) return null;
          const label = resultLabel[state]();
          return (
            <section
              key={state}
              data-selection-result-group={state}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-baseline gap-3 py-2 sm:grid-cols-[10rem_minmax(0,1fr)]"
            >
              <h4 className="font-medium wrap-anywhere text-muted-foreground">
                {m.library_bulk_status_result_count({ status: label, count: items.length })}
              </h4>
              <ul className="space-y-2">
                {items.map((item) => (
                  <li
                    key={item.key}
                    data-selection-result-state={state}
                    {...(item.source === 'bulk-status' ? { 'data-bulk-status-outcome': item.sourceState } : {})}
                    {...(item.source === 'bulk-removal'
                      ? { 'data-bulk-library-removal-outcome': item.sourceState }
                      : {})}
                  >
                    <bdi className="font-semibold wrap-anywhere">{titleFor(item)}</bdi>
                    {showId(item) ? (
                      <>
                        <SelectionIdentityFacts context={contexts?.get(item.subjectId)} />
                        <code dir="ltr" className="mt-1 block text-xs wrap-anywhere text-muted-foreground select-all">
                          {item.subjectId}
                        </code>
                      </>
                    ) : null}
                    {item.detail ? <p className="wrap-anywhere">{item.detail}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {requestedStatus && groups.applied.length ? (
        <p className="mt-2 text-sm text-muted-foreground">{m.library_bulk_status_result_shelf()}</p>
      ) : null}
    </section>
  );
}
