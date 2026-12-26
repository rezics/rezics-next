import type { ReactNode, RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ShelfRow } from '../shelf-rows';
import { displayLibraryTitle } from '../title';
import { ResourceIdentifier } from '../../resource-identifier';
import { ShelfWorkContextView } from '../shelf-work-context/view';
import { recordEdition } from './edition';
import { ReceivedEntryRecord } from './entry';

export function ReceivedEntryReader({
  id,
  headingRef,
  row,
  locale,
  isCurrent,
  progressAdmitted,
  close,
  openProgress,
  chapters,
  peers,
}: {
  id: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  row: ShelfRow;
  locale: string;
  isCurrent: () => boolean;
  progressAdmitted: boolean;
  close: () => void;
  openProgress: () => void;
  chapters?: ReactNode;
  peers?: readonly string[] | undefined;
}) {
  const titleId = `${id}-title`;
  const scopeId = `${id}-scope`;
  const options = { locale: locale as Locale };
  const title = row.entry.subject ? displayLibraryTitle(row.entry.subject.label, locale) : null;
  if (!isCurrent()) return null;
  const edition = recordEdition(row.entry, locale, peers);
  return (
    <section
      id={id}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={scopeId}
      className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] min-w-0 overflow-y-auto rounded-t-2xl border bg-background p-4 text-foreground shadow-2xl sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:max-h-none sm:w-[min(38rem,calc(100vw-1rem))] sm:rounded-none sm:border-t-0 sm:border-r-0 sm:border-b-0 sm:border-l sm:p-6"
      data-received-entry-reading=""
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || !isCurrent()) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <header className="sticky -top-4 z-10 flex min-w-0 flex-wrap items-center justify-between gap-3 bg-background py-1 sm:-top-6">
        <h2
          id={titleId}
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.library_entry_reading_heading({}, options)}
          {edition && <span className="sr-only"> · {edition.name}</span>}
        </h2>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          data-received-entry-reading-close=""
          onClick={() => {
            if (isCurrent()) close();
          }}
        >
          {m.library_entry_reading_close({}, options)}
        </Button>
      </header>
      <div className="mb-3 space-y-1 border-b pb-3 wrap-anywhere">
        <p className="text-xl font-semibold" lang={title?.lang} dir="auto">
          {title?.text ?? m.library_subject_unavailable({}, options)}
        </p>
        {edition && (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            {row.entry.subject?.typeLabel && (
              <span className="text-muted-foreground">{row.entry.subject.typeLabel}</span>
            )}
            {edition.peers && (
              <ResourceIdentifier value={edition.id} label={edition.title} peers={edition.peers} locale={locale} />
            )}
            {edition.description && <bdi lang={edition.description.language}>{edition.description.value}</bdi>}
          </div>
        )}
        {edition?.context?.facts.length ? (
          <ShelfWorkContextView entry={row.entry} locale={locale} isCurrent={isCurrent} />
        ) : null}
      </div>
      <p id={scopeId} className="sr-only">
        {m.library_entry_reading_scope({}, options)}
      </p>
      <ReceivedEntryRecord
        row={row}
        edition={edition}
        locale={locale}
        isCurrent={isCurrent}
        progressAdmitted={progressAdmitted}
        openProgress={openProgress}
        chapters={chapters}
      />
    </section>
  );
}
