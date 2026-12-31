import { useId, type ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { displayLibraryTitle } from '../../title';
import { currentShelfWorkContext } from '../shelf-work-context/context';
import { ShelfWorkContextView } from '../shelf-work-context/view';
import type { PersonalLibraryEntry } from '../entries-read';
import type { ShelfRow } from '../shelf-rows';
import type { RecordEdition } from './edition';
import { EntryCatalogueChanges } from './catalogue-changes';
import { ReceivedEntryDates } from './dates';
import { ReceivedEntryProgress } from './progress';

function statePresentation(entry: PersonalLibraryEntry, locale: string) {
  const options = { locale: locale as Locale };
  const released = entry.stateOptions?.find((option) => option.id === entry.state);
  if (released) return { label: released.label.text, lang: released.label.lang, known: true };
  if (entry.stateLabel && entry.stateLabel !== m.library_other({}, options))
    return { label: entry.stateLabel, lang: undefined, known: true };
  return { label: entry.state, lang: undefined, known: false };
}

function RowOutcome({ row, locale }: { row: ShelfRow; locale: string }) {
  const options = { locale: locale as Locale };
  const messages = [
    row.unknownIntent ? m.library_entry_reading_state_unknown({}, options) : null,
    row.unknownLabelIntent ? m.library_entry_reading_label_unknown({}, options) : null,
    row.unknownRemove ? m.library_entry_reading_removal_unknown({}, options) : null,
    row.conflict ? m.library_entry_reading_conflict({}, options) : null,
    row.failure ? m.library_entry_reading_failure({}, options) : null,
  ].filter((message) => message !== null);
  if (!messages.length) return null;
  return (
    <div className="space-y-1 rounded-md border border-amber-500/40 bg-amber-50/60 p-3 text-sm dark:bg-amber-950/20">
      {messages.map((message, index) => (
        <p key={`${index}:${message}`}>{message}</p>
      ))}
      <p className="text-muted-foreground">{m.library_entry_reading_last_received({}, options)}</p>
    </div>
  );
}

export function ReceivedEntryRecord({
  row,
  edition,
  locale,
  isCurrent,
  progressAdmitted,
  openProgress,
  chapters,
}: {
  row: ShelfRow;
  edition: RecordEdition;
  locale: string;
  isCurrent: () => boolean;
  progressAdmitted: boolean;
  openProgress: () => void;
  chapters?: ReactNode;
}) {
  const stateId = useId();
  const contextId = useId();
  const destinationsId = useId();
  const { entry } = row;
  const options = { locale: locale as Locale };
  const title = entry.subject ? displayLibraryTitle(entry.subject.label, locale) : null;
  const state = statePresentation(entry, locale);
  const context = edition ? null : currentShelfWorkContext(entry, locale);
  const editionLink = m.library_entry_reading_open_edition({}, options);
  const editionProgress = m.library_entry_reading_edition_progress({}, options);
  const workHref =
    entry.subject && title ? subjectHref({ id: entry.subject.id, label: title.text }, locale).href : null;
  if (!isCurrent()) return null;

  return (
    <article className="min-w-0 space-y-3" data-received-entry-record="">
      <RowOutcome row={row} locale={locale} />
      <section aria-labelledby={stateId} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
        <h3 id={stateId} className="text-muted-foreground">
          {m.library_entry_reading_state_heading({}, options)}
        </h3>
        <p className="font-semibold wrap-anywhere" lang={state.lang} dir="auto">
          {state.known ? state.label : <code dir="ltr">{state.label}</code>}
        </p>
        {!state.known ? (
          <p className="text-sm text-muted-foreground">{m.library_entry_reading_state_unreleased({}, options)}</p>
        ) : null}
      </section>
      <ReceivedEntryProgress progress={entry.activeProgressSession ?? null} locale={locale} />
      <section aria-labelledby={destinationsId} className="min-w-0 space-y-3 border-t pt-4">
        <h3 id={destinationsId} className="sr-only">
          {m.library_entry_reading_destinations_heading({}, options)}
        </h3>
        <div className="flex min-w-0 flex-wrap gap-2">
          {workHref ? (
            <a
              href={workHref}
              className={buttonVariants({
                variant: 'outline',
                className: 'ui-control',
              })}
              aria-label={
                edition
                  ? editionLink + ' · ' + edition.name
                  : m.library_entry_reading_open_work_named({ title: title!.text }, options)
              }
              data-received-entry-work-destination=""
              onClick={(event) => {
                if (!isCurrent()) event.preventDefault();
              }}
            >
              {edition ? editionLink : m.library_entry_reading_open_work({}, options)}
            </a>
          ) : (
            <p className="self-center text-sm text-muted-foreground">
              {m.library_entry_reading_work_unavailable({}, options)}
            </p>
          )}
          {entry.subject && progressAdmitted ? (
            <Button
              type="button"
              className="ui-control h-auto max-w-full flex-wrap whitespace-normal wrap-anywhere"
              aria-label={
                edition
                  ? [editionProgress, edition.actionClue, edition.actionClue ? edition.title : edition.name]
                      .filter(Boolean)
                      .join(' · ')
                  : m.library_entry_reading_open_progress_named({ title: title!.text }, options)
              }
              data-received-entry-progress-destination=""
              onClick={() => {
                if (isCurrent()) openProgress();
              }}
            >
              {edition ? editionProgress : m.library_entry_reading_open_progress({}, options)}
              {edition?.actionClue && (
                <bdi className={edition.reference ? 'font-mono text-xs' : 'font-normal'}>{edition.actionClue}</bdi>
              )}
            </Button>
          ) : (
            <p className="self-center text-sm text-muted-foreground">
              {m.library_entry_reading_progress_destination_unavailable({}, options)}
            </p>
          )}
        </div>
      </section>
      {chapters}
      <EntryCatalogueChanges row={row} locale={options.locale} isCurrent={isCurrent} />
      {context?.facts.length ? (
        <section aria-labelledby={contextId} className="min-w-0 space-y-2 border-t pt-4">
          <h3 id={contextId} className="font-medium">
            {m.library_entry_reading_context_heading({}, options)}
          </h3>
          <ShelfWorkContextView entry={entry} locale={locale} isCurrent={isCurrent} />
        </section>
      ) : null}
      <ReceivedEntryDates entry={entry} locale={locale} isCurrent={isCurrent} />
    </article>
  );
}
