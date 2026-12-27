import type { ReactNode, RefObject } from 'react';
import { Cover } from '@rezics/ui/cover';
import { shelfCover } from '../shelf-cover';
import { InspectionControls } from '../../workspace/panes';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { ShelfRow } from '../shelf-rows';
import { displayLibraryTitle } from '../../title';
import { ResourceIdentifier } from '../../../resource-identifier';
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
  position,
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
  position: { index: number; count: number; choose: (index: number) => void };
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
      aria-labelledby={titleId}
      aria-describedby={scopeId}
      className="min-w-0 space-y-4"
      data-received-entry-reading=""
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || !isCurrent()) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <InspectionControls label={m.library_workspace_shelf({}, options)} close={close} {...position} />
      <div className="grid min-w-0 grid-cols-[minmax(0,30%)_minmax(0,1fr)] items-start gap-4 sm:grid-cols-[minmax(0,min(30%,13rem))_minmax(0,1fr)] sm:gap-6">
        <div className="sm:row-span-2">
          <Cover {...shelfCover(row.entry.subject)} decorative size="fill" />
        </div>
        <header className="space-y-2 wrap-anywhere">
          <p className="text-xs font-medium text-muted-foreground">{m.library_entry_reading_heading({}, options)}</p>
          <h2
            id={titleId}
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-44 text-xl font-semibold tracking-tight outline-none md:text-3xl"
            lang={title?.lang}
            dir="auto"
          >
            {title?.text ?? m.library_subject_unavailable({}, options)}
          </h2>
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
        </header>
        <div className="min-w-0 border-t pt-3 max-sm:col-span-2">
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
        </div>
      </div>
    </section>
  );
}
