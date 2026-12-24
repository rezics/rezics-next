import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { displayLibraryTitle } from '../title';
import { ShelfWorkContextView } from '../shelf-work-context/view';
import { currentShelfWorkContext } from '../shelf-work-context/context';
import type { ReceivedObservation } from './selection';
import { ReceivedProgress } from './progress';

export function ReceivedAssignmentObservation({
  observation,
  label,
  locale,
  isCurrent,
  remove,
  replace,
  replacing,
}: {
  observation: ReceivedObservation;
  label: { id: string; name: string };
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
  const contextId = useId();
  const title = row.subject ? displayLibraryTitle(row.subject.label, locale) : null;
  const context = currentShelfWorkContext(row, locale);
  // This is the same canonical destination used by the originating Label shelf row.
  // The FULL row does not supply a Progress destination or the existing bounded return facility.
  const workHref = row.subject && title ? subjectHref({ id: row.subject.id, label: title.text }, locale).href : null;
  if (!isCurrent()) return null;
  return (
    <article aria-labelledby={titleId} data-received-assignment-observation="" className="min-w-0 text-foreground">
      <header className="min-w-0 space-y-2 border-b pb-4">
        <p className="text-sm text-muted-foreground">{m.library_received_reading_assignment({ position })}</p>
        <h3
          id={titleId}
          lang={title?.lang}
          dir="auto"
          className="h-auto text-lg font-semibold [overflow-wrap:anywhere]"
        >
          {title?.text ?? m.library_subject_unavailable()}
        </h3>
        {row.subject?.typeLabel ? <p className="text-sm text-muted-foreground">{row.subject.typeLabel}</p> : null}
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {m.library_received_reading_membership()} · <bdi>{label.name}</bdi>
        </p>
      </header>
      <div className="min-w-0 space-y-3 py-3">
        <div className="grid grid-cols-2 gap-3">
          <section aria-labelledby={entryId} className="min-w-0 space-y-1">
            <h4 id={entryId} className="text-sm text-muted-foreground">
              {m.library_received_reading_entry_state()}
            </h4>
            <p className="font-medium wrap-anywhere">
              {row.state ? (row.stateLabel ?? m.library_other()) : m.library_received_reading_state_unavailable()}
            </p>
            {!row.entryIdentity && (
              <p className="text-sm text-muted-foreground">{m.library_received_reading_entry_unavailable()}</p>
            )}
          </section>
          <section aria-labelledby={progressId} className="min-w-0 space-y-1">
            <h4 id={progressId} className="text-sm text-muted-foreground">
              {m.library_received_reading_progress()}
            </h4>
            <ReceivedProgress progress={row.activeProgressSession ?? null} locale={locale} />
          </section>
        </div>
        {workHref ? (
          <a
            href={workHref}
            className={buttonVariants({
              variant: 'outline',
              className: 'ui-control',
            })}
            aria-describedby={titleId}
            data-received-work-destination=""
            onClick={(event) => {
              if (!isCurrent()) event.preventDefault();
            }}
          >
            {m.library_received_reading_open_work()}
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">{m.library_received_reading_work_unavailable()}</p>
        )}
        <details className="min-w-0 space-y-2 border-b pb-3" data-received-work-context>
          <LibraryDisclosureSummary id={contextId}>
            {m.library_received_reading_work_context()}
          </LibraryDisclosureSummary>
          {context?.facts.length ? (
            <ShelfWorkContextView entry={row} locale={locale} isCurrent={isCurrent} />
          ) : (
            <p className="text-sm text-muted-foreground">{m.library_received_reading_context_unavailable()}</p>
          )}
        </details>
        <div className="flex min-w-0 flex-wrap gap-2 pt-1">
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
      </div>
    </article>
  );
}
