import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Cover } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useEditionFilters } from '../edition-filters';
import { Fragment, useContext, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { OverviewContext } from '../../pages/overview-context';
import { browserObservation } from '../../../session';
import type { Locale } from '../../../paraglide/runtime.js';
import { LinkedEditionSearch, type EditionListing } from './linked-edition-search';
import { EditionReadingOptions } from './edition-reading';
import { EditionChoice } from './edition-choice';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { comparisonLimit, useEditionFilterVisit } from './edition-filter-visit';
import { Button } from '@rezics/ui/shadcn/button';
import { editionDescriptionLabel } from '../../pages/work-description';
import { workDescription } from '../../pages/work-shelf';
import type { SelectedContext } from '@rezics/composition';
import { qualifiedNotes } from '../../../subject/qualified-relations';
import { defaultReader, type Reader } from '../../../subject/reader';
import { useNativeContents } from '../../../books/reader/native-contents';
import { pageText, PlainLink, type PageLink } from '../../pages/shared';
import { LanguageTag } from '../../pages/values';
import {
  literaryGrain,
  literaryVolumeGaps,
  literaryWindow,
  type LiteraryDefinitions,
  type LiteraryRow,
  type LiteraryWindow,
} from './model';
import { literaryDestination } from './navigation';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { LiteraryAssertionView, LiteraryStatus } from './assertion';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryStyle } from './style';
import { VolumeContents } from '../../../books/reader/volume-contents';

export { LiteraryAssertionView, LiteraryStatus } from './assertion';

const action = literaryStyle.link;

type WindowProps = {
  editionVisit?: { digest: string; viewer: string | null } | undefined;
  searchEditions: boolean;
  window: LiteraryWindow;
  rootId: string;
  reader: Reader;
  currentFocus?: string | undefined;
  definitions: LiteraryDefinitions;
  locale: string;
  returnToFor: (focus: string, cursor?: string) => string;
  realm?: string | undefined;
  context?: SelectedContext | null | undefined;
  rootLabel: string;
  nextHref?: string | undefined;
  retryHref?: string | undefined;
  restartHref?: string | undefined;
  previousHref?: string | undefined;
  continued?: boolean | undefined;
  showVolumeGaps?: boolean;
  compact?: boolean;
};

export function LiteraryNativeWindow(props: WindowProps) {
  const observation = browserObservation(useQueryClient());
  const session = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  const preferencesPending = useContext(OverviewContext)?.readerPreferencesPending;
  const principal =
    session.state === 'signed-in' ? session.observation.subject : session.state === 'signed-out' ? null : undefined;
  const account =
    preferencesPending || (props.editionVisit?.viewer && props.editionVisit.viewer !== principal)
      ? undefined
      : principal;
  // Global Subject reads are anonymous even when the browser belongs to a signed-in reader.
  // Initialize both the finder and the comparison again when the confirmed reader's preferences arrive.
  const owner = props.editionVisit
    ? JSON.stringify([session.state, account, preferencesPending, props.reader.spoilerLevel, props.reader.suitability])
    : undefined;
  return (
    <NativeWindow key={owner} {...props} account={account} current={() => observation.getSnapshot() === session} />
  );
}

function NativeWindow({
  editionVisit,
  searchEditions,
  window,
  rootId,
  reader,
  currentFocus,
  definitions,
  locale,
  returnToFor,
  realm,
  context,
  rootLabel,
  nextHref,
  retryHref,
  restartHref,
  previousHref,
  continued = false,
  showVolumeGaps = false,
  compact = false,
  account,
  current,
}: WindowProps & { account: string | null | undefined; current(): boolean }) {
  const { native, state } = window;
  const property = definitions.properties[native.property];
  const title = pageText(native.direction === 'inverse' ? property?.relation?.inverseLabels : property?.labels, locale);
  const o = { locale: locale as never };
  const volumes = showVolumeGaps && native.property === 'wdt:P179' && native.direction === 'inverse';
  const rowsFor = (page: LiteraryWindow, continuation: boolean) => {
    const gaps = volumes ? literaryVolumeGaps(page, continuation) : undefined;
    return page.rows.map((row) => ({ ...row, gap: gaps?.get(row.key) }));
  };
  const canRead = state === 'ready' || state === 'preparing' || state === 'sparse' || state === 'withheld';
  const { rows, footer, inline, listId } = useNativeContents({
    native: compact && canRead && native.status === 200 ? native : undefined,
    rows: rowsFor(window, continued),
    locale,
    revealIndex: window.rows.findIndex((row) => currentFocus === `${native.node}:${row.statement.id}`),
    project(next) {
      const page = literaryWindow(next, rootId, locale, reader);
      return page.state === 'unavailable' ? undefined : rowsFor(page, true);
    },
  });
  const address = editionVisit ? returnToFor('') : '';
  const visit = useEditionFilterVisit(
    editionVisit && {
      preparingReader: account === undefined || reader === defaultReader,
      account,
      current,
      work: rootId,
      node: native.node,
      facets: definitions.types['bf:Instance']?.facets,
      address,
      scope: JSON.stringify([
        rootId,
        native.node,
        locale,
        realm,
        context?.id,
        context?.population.kind,
        context?.population.kind === 'realm' ? context.population.id : undefined,
        editionVisit.digest,
        editionVisit.viewer,
        reader.spoilerLevel,
        reader.suitability,
      ]),
      cursor: native.cursor,
      focus: currentFocus,
    },
  );
  const printing = (row: LiteraryRow) => ({
    ...row,
    printing: editionDescriptionLabel(row.description, row.label.text),
  });
  const items = editionVisit ? window.rows.map(printing) : [];
  const filter = useEditionFilters(
    editionVisit
      ? {
          work: rootId,
          rows: native.rows,
          cards: native.caughtUp && native.workReleaseCards,
          items,
          book: {
            initial: visit.initial,
            focused: visit.returning
              ? undefined
              : items.find((row) => currentFocus === `${native.node}:${row.statement.id}`),
          },
        }
      : undefined,
    locale,
    reader.spoilerLevel,
  );
  const region = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (editionVisit) visit.restoreRow(region.current);
  });
  const readingOptions = useRef(new Map<string, () => void>());
  const editionList = native.property === 'schema:exampleOfWork' && native.direction === 'inverse';
  const showNextNotice = canRead && native.next && (!rows.length || state !== 'ready');
  const showRestart = restartHref && (continued || state === 'unavailable');
  const visible = editionVisit ? rows.filter(({ row }) => filter.matches(printing(row))) : rows;
  const { selection } = filter;
  const nextCursor = native.next;
  const comparison = (searching: boolean) =>
    editionVisit && (
      <EditionChoice
        searchEditions={searchEditions}
        key={searching ? JSON.stringify(visit.search) : filter.selectionKey}
        work={rootId}
        rows={
          searching
            ? []
            : visible.map(({ row }) => row).filter((row) => literaryGrain(row.type, definitions) === 'edition')
        }
        notes={filter.notes}
        node={native.node}
        locale={locale}
        realm={realm}
        context={context}
        reader={reader}
        {...editionVisit}
        returnToFor={returnToFor}
        picks={visit.picks}
        setPicks={visit.setPicks}
        remember={(event, returnTo) => visit.remember(event, returnTo, selection)}
      />
    );
  function renderEdition({
    row,
    titleId,
    rowReturn,
    description,
    notes,
    nextKey,
    ordinal,
    evidence,
    duplicate,
  }: EditionListing & { evidence?: ReactNode }) {
    const opener = { id: row.id, type: row.type, statement: row.statement?.id ?? null };
    const infoId = titleId + '-edition';
    const href = literaryDestination(row.id, row.label.text, locale, rowReturn, realm, context);
    const label = row.label.text || m.subject_value_unlabelled({}, o);
    const picked = visit.picks.some((pick) => pick.id === row.id);
    return (
      <div
        className="flex min-w-0 items-start gap-4"
        onClickCapture={(event) => visit.remember(event, rowReturn, selection)}
      >
        <Cover
          subject={{ id: row.id, title: label, types: [row.type] }}
          cover={row.cover?.withheld && reader.suitability !== 'show' ? null : (row.cover ?? null)}
          suitability={reader.suitability}
          size={searchEditions ? 'sm' : 'xs'}
          {...(searchEditions && { className: 'max-w-20' })}
          decorative
          src={coverSrc}
        />
        <div className="grid min-w-0 flex-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,25%)]">
          <div className="min-w-0 space-y-1.5">
            <a
              id={titleId}
              href={href}
              data-edition-return={editionVisit ? JSON.stringify(opener) : undefined}
              onClick={(event) => visit.openRow(event, opener, selection)}
              lang={row.label.lang}
              aria-describedby={duplicate ? infoId : undefined}
              className="block rounded-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus:bg-muted focus:outline-2 focus:outline-offset-2 focus:outline-ring"
            >
              {label}
            </a>
            <div id={infoId} className="space-y-1 text-sm text-muted-foreground wrap-anywhere empty:hidden">
              {description}
              {notes.length > 0 && <MetaLine className="block" items={notes} />}
              {ordinal && <span>{m.literary_edition_chapters_entry({ number: ordinal }, o)}</span>}
            </div>
          </div>
          {editionVisit && (
            <EditionReadingOptions
              key={JSON.stringify([row.id, filter.selectionKey])}
              ref={(check) => {
                if (check) readingOptions.current.set(row.key, check);
                else readingOptions.current.delete(row.key);
              }}
              identity={{ ...editionVisit, row, work: rootId, realm, context, reader }}
              choice={(membership) =>
                row.id !== rootId && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm has-disabled:cursor-default has-disabled:text-muted-foreground">
                    <Checkbox
                      checked={picked}
                      aria-describedby={titleId + ' ' + infoId}
                      disabled={!picked && visit.picks.length >= comparisonLimit}
                      onCheckedChange={(include) =>
                        visit.setPicks((current) =>
                          include
                            ? [
                                ...current,
                                {
                                  id: row.id,
                                  type: row.type,
                                  membership,
                                  returnTo: rowReturn,
                                },
                              ]
                            : current.filter((pick) => pick.id !== row.id),
                        )
                      }
                    />
                    {m.literary_edition_keep({}, o)}
                  </label>
                )
              }
              titleId={titleId}
              infoId={infoId}
              locale={locale as Locale}
              returnTo={rowReturn}
              next={nextKey ? () => readingOptions.current.get(nextKey)?.() : undefined}
            />
          )}
          {evidence && <div className="min-w-0 sm:col-span-2">{evidence}</div>}
        </div>
      </div>
    );
  }
  const content = (
    <section
      ref={region}
      tabIndex={editionVisit ? -1 : undefined}
      data-slot="literary-window"
      data-node={native.node}
      data-direction={native.direction}
      className={editionList ? 'min-w-0 space-y-2' : 'min-w-0 space-y-4'}
    >
      {!searchEditions && (!editionList || title.text !== m.subject_editions({}, o)) && (
        <h3 lang={title.lang} className={compact ? 'sr-only' : 'font-medium [overflow-wrap:anywhere]'}>
          {title.text || m.subject_relations({}, o)}
        </h3>
      )}
      {filter.controls && (
        <details open={filter.restored || undefined} className="group/filter min-w-0 open:space-y-2">
          <NativeDisclosureSummary className={literaryStyle.disclosure}>
            {m.favorites_filter_page({}, o)}
            <span className="font-normal text-muted-foreground group-open/filter:hidden">
              {' · '}
              {m.favorites_filter_count({ shown: visible.length, total: rows.length }, o)}
            </span>
          </NativeDisclosureSummary>
          {filter.controls}
          {selection && visit.next && nextHref && nextCursor && (
            <Button
              variant="outline"
              type="button"
              className="ui-control max-w-full whitespace-normal"
              onClick={() => visit.next?.(nextHref, selection)}
            >
              {m.literary_edition_next_page({}, o)}
            </Button>
          )}
        </details>
      )}
      {comparison(false)}
      {((state !== 'ready' && (!rows.length || state === 'preparing')) ||
        (!inline && (continued || showNextNotice))) && (
        <div className="min-w-0 space-y-1 border-l border-border pl-3">
          {state !== 'ready' && <LiteraryStatus state={state} locale={locale} />}
          {!inline && continued && (
            <p role="status" className="text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">
              {m.literary_grain_stream_continued({}, o)}
            </p>
          )}
          {!inline && showNextNotice && (
            <p role="status" className="text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">
              {m.literary_grain_stream_truncated({}, o)}
            </p>
          )}
        </div>
      )}
      {visible.length > 0 && (
        <ul id={listId} className="min-w-0 divide-y divide-border">
          {visible.map(({ row, cursor }, index) => {
            const type = pageText(definitions.types[row.type]?.labels, locale);
            const rowFocus = `${native.node}:${row.statement.id}`;
            const rowReturn = returnToFor(rowFocus, cursor);
            const href = literaryDestination(row.id, row.label.text, locale, rowReturn, realm, context);
            const label = row.label.text || m.subject_value_unlabelled({}, o);
            const RowLink: PageLink = ({ href, ...props }) => (
              <PlainLink href={withSubjectVisitReturn(href, rowReturn, locale)} {...props} />
            );
            const holder = native.direction === 'inverse' ? row.label.text : rootLabel;
            const candidate = native.direction === 'inverse' ? rootLabel : row.label.text;
            const gap = row.gap;
            const volume = compact && volumes && literaryGrain(row.type, definitions) === 'work';
            const positions = volume
              ? qualifiedNotes(row.statement, row.related, locale).filter(
                  ({ property, quantity }) => !quantity && (property === 'schema:position' || property === 'wdt:P1545'),
                )
              : [];
            const edition = editionList && literaryGrain(row.type, definitions) === 'edition';
            const notes = edition ? filter.notes(row) : [];
            const sameTitle = edition ? rows.filter(({ row: other }) => other.label.text === row.label.text) : [];
            const duplicate = sameTitle.length > 1;
            const description = (duplicate || label === rootLabel) && workDescription(row.description, label);
            const repeated =
              duplicate &&
              sameTitle.some(
                ({ row: other }) =>
                  other.key !== row.key &&
                  other.description?.value === row.description?.value &&
                  filter.notes(other).join(' · ') === notes.join(' · '),
              );
            const nextEdition =
              edition &&
              editionVisit &&
              visible.slice(index + 1).find((item) => literaryGrain(item.row.type, definitions) === 'edition')?.row;
            const titleId = literaryFocusId(rowFocus);
            const evidence = !compact && (
              <>
                {!edition && (type.text || row.label.lang) && (
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    {type.text && <span lang={type.lang}>{type.text}</span>}
                    {row.label.lang && <LanguageTag lang={row.label.lang} locale={locale} />}
                  </div>
                )}
                <LiteraryAssertionView
                  assertion={row}
                  showValue={false}
                  definitions={definitions}
                  locale={locale}
                  link={RowLink}
                  membership={property?.relation?.group === 'membership'}
                  inspection={{ holder, candidate }}
                />
              </>
            );
            return (
              <Fragment key={row.key}>
                {gap && (
                  <li
                    data-slot="literary-volume-gap"
                    className="rounded-md bg-muted px-4 py-3 text-sm text-muted-foreground"
                  >
                    {gap.first === gap.last
                      ? m.literary_grain_volume_gap({ position: String(gap.first) }, o)
                      : m.literary_grain_volume_gap_range({ first: String(gap.first), last: String(gap.last) }, o)}
                  </li>
                )}
                <li
                  data-statement-id={row.statement.id}
                  className={compact ? 'min-w-0 space-y-1 py-2' : 'min-w-0 scroll-my-20 space-y-3 py-4 sm:py-5'}
                >
                  {edition ? (
                    renderEdition({
                      row,
                      titleId,
                      notes,
                      nextKey: nextEdition?.key,
                      duplicate,
                      rowReturn,
                      description,
                      evidence,
                      ordinal: repeated ? rows.findIndex((item) => item.row.key === row.key) + 1 : undefined,
                    })
                  ) : volume ? (
                    <VolumeContents
                      context={context?.id}
                      realm={realm}
                      spoiler={reader.spoilerLevel}
                      position={positions.map(({ text }) => text).join(' · ')}
                      subjectId={row.id}
                      type={row.type}
                      title={label}
                      lang={row.label.lang}
                      href={href}
                      cover={row.cover}
                      suitability={reader.suitability}
                      focusId={literaryFocusId(rowFocus)}
                      locale={locale}
                      workReturn={rowReturn}
                    />
                  ) : (
                    <a id={literaryFocusId(rowFocus)} href={href} lang={row.label.lang} className={action}>
                      {label}
                    </a>
                  )}
                  {!edition && evidence}
                </li>
              </Fragment>
            );
          })}
        </ul>
      )}
      {footer}
      {state === 'ready' && window.withheld && (
        <div className="border-l border-border pl-3">
          <LiteraryStatus state="withheld" locale={locale} />
        </div>
      )}
      {!inline &&
        (!compact || state === 'unavailable' || continued || native.next) &&
        (previousHref || retryHref || nextHref || showRestart) && (
          <nav
            aria-label={title.text || m.subject_relations({}, o)}
            className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3"
          >
            {previousHref && (
              <a href={previousHref} onClick={visit.turn} className={action}>
                {m.literary_visit_previous({}, o)}
              </a>
            )}
            {retryHref && state === 'unavailable' && (
              <a href={retryHref} className={action}>
                {m.subject_section_retry({}, o)}
              </a>
            )}
            {nextHref && native.status === 200 && canRead && (
              <a href={nextHref} onClick={visit.turn} className={action}>
                {m.subject_section_more({ label: title.text }, o)}
              </a>
            )}
            {showRestart && (
              <a href={restartHref} onClick={visit.turn} className={action}>
                {m.subject_relation_restart({}, o)}
              </a>
            )}
          </nav>
        )}
    </section>
  );
  if (!searchEditions || !editionVisit) return content;
  return (
    <LinkedEditionSearch
      work={rootId}
      title={rootLabel}
      heading={
        <h3 lang={title.lang} className="font-semibold wrap-anywhere">
          {title.text || m.subject_editions({}, o)}
        </h3>
      }
      locale={locale as Locale}
      returnTo={address}
      visit={visit}
      selection={selection}
      comparison={comparison(true)}
      renderEdition={renderEdition}
      facets={definitions.types['bf:Instance']?.facets}
    >
      {content}
    </LinkedEditionSearch>
  );
}
