import { useId } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { displayLibraryTitle } from '../../title';
import { ShelfWorkContextView } from '../shelf-work-context/view';
import { currentShelfWorkContext } from '../shelf-work-context/context';
import type { ReceivedObservation } from './selection';
import { ReceivedProgress } from './progress';

export function ReceivedAssignmentObservation({
  observation,
  comparison,
  canSwap,
  locale,
  isCurrent,
  remove,
  replace,
  replacing,
}: {
  observation: ReceivedObservation;
  comparison: boolean;
  canSwap: boolean;
  locale: string;
  isCurrent: () => boolean;
  remove: () => void;
  replace: () => void;
  replacing: boolean;
}) {
  const { row, position } = observation;
  const titleId = useId();
  const entryId = useId();
  const progressId = useId();
  const title = row.subject ? displayLibraryTitle(row.subject.label, locale) : null;
  const context = currentShelfWorkContext(row, locale);
  // This is the same canonical destination used by the originating Label shelf row.
  // The FULL row does not supply a Progress destination or the existing bounded return facility.
  const workHref = row.subject && title ? subjectHref({ id: row.subject.id, label: title.text }, locale).href : null;
  if (!isCurrent()) return null;
  const hasStatus = !!row.state || !!row.activeProgressSession;
  return (
    <article
      aria-labelledby={titleId}
      data-received-assignment-observation=""
      className={
        comparison ? 'grid min-w-0 gap-2 pb-2 sm:row-span-3 sm:grid-rows-subgrid sm:pe-3 sm:pb-0' : 'min-w-0 space-y-2'
      }
    >
      <header className="min-w-0 space-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="text-sm text-muted-foreground">{m.library_received_reading_assignment({ position })}</span>
          <h3 id={titleId} lang={title?.lang} dir="auto" className="min-w-0 text-base font-semibold wrap-anywhere">
            {workHref && title ? (
              <a
                href={workHref}
                className="text-destination rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                data-received-work-destination=""
                onClick={(event) => {
                  if (!isCurrent()) event.preventDefault();
                }}
              >
                {title.text}
              </a>
            ) : (
              m.library_subject_unavailable()
            )}
          </h3>
          {row.subject?.typeLabel && <span className="text-sm text-muted-foreground">{row.subject.typeLabel}</span>}
        </div>
        {context?.facts.length ? <ShelfWorkContextView entry={row} locale={locale} isCurrent={isCurrent} /> : null}
      </header>
      {hasStatus || comparison ? (
        <div className="grid grid-cols-2 gap-3">
          <section aria-labelledby={entryId} className="min-w-0 space-y-1">
            <h4 id={entryId} className="text-sm text-muted-foreground">
              {m.library_received_reading_entry_state()}
            </h4>
            {row.state ? (
              <p className="font-medium wrap-anywhere">{row.stateLabel ?? m.library_other()}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{m.library_received_reading_state_unavailable()}</p>
            )}
          </section>
          <section
            aria-labelledby={progressId}
            className="min-w-0 space-y-1 [&_[data-slot=content-action-trigger]]:self-center"
          >
            <h4 id={progressId} className="text-sm text-muted-foreground">
              {m.library_received_reading_progress()}
            </h4>
            <ReceivedProgress progress={row.activeProgressSession ?? null} locale={locale} />
          </section>
        </div>
      ) : !row.subject ? (
        <p className="text-sm text-muted-foreground">{m.library_received_reading_context_unavailable()}</p>
      ) : null}
      {comparison && (
        <div className="flex min-w-0 flex-wrap gap-2 pt-1">
          {canSwap && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm"
              aria-describedby={titleId}
              aria-pressed={replacing}
              onClick={() => {
                if (isCurrent()) replace();
              }}
              data-received-replace=""
            >
              {m.library_received_reading_replace()}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm"
            aria-describedby={titleId}
            onClick={() => {
              if (isCurrent()) remove();
            }}
            data-received-remove=""
          >
            {m.library_received_reading_remove()}
          </Button>
        </div>
      )}
    </article>
  );
}
