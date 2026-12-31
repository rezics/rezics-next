import { SubjectListSlot } from '../../pages/subject-list-heading';
import { Cover } from '@rezics/ui/cover';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { PageButton, PageLink as PageAddress, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { MetaLine } from '@rezics/ui/meta-line';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useEditionFilters } from '../edition-filters';
import { Fragment, useContext, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { OverviewContext } from '../../pages/overview-context';
import { browserObservation } from '../../../session';
import type { Locale } from '../../../paraglide/runtime.js';
import {
  LinkedEditionSearch,
  EditionSearchAdmission,
  type EditionAdmission,
  type EditionListing,
} from './linked-edition-search';
import { EditionRow } from './edition-row';
import { EditionChoice } from './edition-choice';
import { useEditionFilterVisit } from './edition-filter-visit';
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
  rootTitles?: readonly string[];
  nextHref?: string | undefined;
  pageNumber?: number | undefined;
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
  // Do not offer a comparison or filters on a transient preference projection. Its commands would
  // disappear as soon as the reader's first settled window takes over.
  const render = (access?: EditionAdmission) => (
    <NativeWindow
      {...props}
      editionVisit={preferencesPending ? undefined : props.editionVisit}
      account={account}
      current={() => observation.getSnapshot() === session}
      access={access}
    />
  );
  return props.searchEditions ? (
    <EditionSearchAdmission key={owner}>{render}</EditionSearchAdmission>
  ) : (
    <Fragment key={owner}>{render()}</Fragment>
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
  rootTitles = [rootLabel],
  access,
  nextHref,
  pageNumber,
  retryHref,
  restartHref,
  previousHref,
  continued = false,
  showVolumeGaps = false,
  compact = false,
  account,
  current,
}: WindowProps & { account: string | null | undefined; current(): boolean; access: EditionAdmission | undefined }) {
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
  const local = !access || (access.reader === null && !access.pending);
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
          paginated: !!(native.cursor || native.next),
          items,
          book: {
            // A native handoff can arrive before Search admission has settled.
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
    if (!editionVisit) return;
    if (local) {
      visit.restoreFallback(region.current);
      if (access?.reader === null && access.focus && document.activeElement === document.body)
        region.current?.focus({ preventScroll: true });
      if (Object.keys(visit.search).length) visit.setSearch({});
    }
    visit.restoreRow(region.current);
  });
  const readingOptions = useRef(new Map<string, () => void>());
  const editionList = native.property === 'schema:exampleOfWork' && native.direction === 'inverse';
  const showNextNotice = canRead && native.next && (!rows.length || state !== 'ready');
  const showContinuation = continued && !(editionVisit && pageNumber && state === 'ready');
  const showRestart = restartHref && (continued || state === 'unavailable');
  const visible = editionVisit && local ? rows.filter(({ row }) => filter.matches(printing(row))) : rows;
  const selection = local ? filter.selection : undefined;
  const revision = local ? filter.selectionKey : JSON.stringify(visit.search);
  function renderEdition(item: EditionListing, evidence?: ReactNode) {
    const { row, rowReturn, titleId, nextKey, byline, publishers } = item;
    if (!editionVisit) {
      const label = row.label.text || m.subject_value_unlabelled({}, o);
      return (
        <FeedCard
          as="div"
          headingLevel={3}
          title={label}
          {...(row.label.lang && { titleLang: row.label.lang })}
          primaryLinkProps={{ id: titleId }}
          href={literaryDestination(row.id, label, locale, rowReturn, realm, context)}
          visual={
            <FeedCardVisual>
              <Cover
                subject={{ id: row.id, title: label, types: [row.type] }}
                size="fill"
                frameClassName="rounded-sm"
                decorative
                src={coverSrc}
                cover={row.cover?.withheld && reader.suitability !== 'show' ? null : (row.cover ?? null)}
                suitability={reader.suitability}
              />
            </FeedCardVisual>
          }
          byline={byline.length ? <MetaLine items={byline} /> : null}
          metadata={publishers.length ? <MetaLine items={publishers} /> : null}
          preview={
            <>
              {workDescription(row.description, label)}
              {evidence}
            </>
          }
        />
      );
    }
    return (
      <EditionRow
        key={JSON.stringify([row.key, revision])}
        item={item}
        rootLabel={rootLabel}
        rootTitles={rootTitles}
        locale={locale as Locale}
        selection={selection}
        visit={visit}
        current={current}
        evidence={evidence}
        identity={{ ...editionVisit, row, work: rootId, realm, context, reader }}
        register={(check) => {
          if (check) readingOptions.current.set(row.key, check);
          else readingOptions.current.delete(row.key);
        }}
        next={nextKey ? () => readingOptions.current.get(nextKey)?.() : undefined}
      />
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
      {editionVisit && !(local && filter.controls) && (
        <SubjectListSlot at="count">{m.library_subject_page_rows({ count: visible.length }, o)}</SubjectListSlot>
      )}
      {local && filter.controls}
      {((state !== 'ready' && (!rows.length || state === 'preparing')) ||
        (!inline && (showContinuation || showNextNotice))) && (
        <div className="min-w-0 space-y-1 border-l border-border pl-3">
          {state !== 'ready' && <LiteraryStatus state={state} locale={locale} />}
          {!inline && showContinuation && (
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
                  showReferences={!!editionVisit && edition}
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
                  className={
                    edition
                      ? 'min-w-0 scroll-my-20'
                      : compact
                        ? 'min-w-0 space-y-1 py-2'
                        : 'min-w-0 scroll-my-20 space-y-3 py-4'
                  }
                >
                  {edition ? (
                    renderEdition(
                      {
                        row,
                        titleId,
                        ...filter.printing(row),
                        nextKey: nextEdition?.key,
                        duplicate,
                        rowReturn,
                        ordinal: repeated ? rows.findIndex((item) => item.row.key === row.key) + 1 : undefined,
                      },
                      evidence,
                    )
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
          <PageNavigation aria-label={title.text || m.subject_relations({}, o)} className="border-t">
            {showRestart && restartHref && pageNumber !== 2 && (
              <PageAddress href={restartHref} onClick={(event) => visit.turn(event, selection)}>
                {m.subject_relation_restart({}, o)}
              </PageAddress>
            )}
            {previousHref ? (
              <PageAddress direction="previous" href={previousHref} onClick={(event) => visit.turn(event, selection)}>
                {m.search_window_previous({}, o)}
              </PageAddress>
            ) : (
              pageNumber === 1 && (
                <PageButton direction="previous" disabled>
                  {m.search_window_previous({}, o)}
                </PageButton>
              )
            )}
            <PagePosition aria-current={pageNumber ? 'page' : undefined}>
              {pageNumber
                ? m.library_window_number({ page: pageNumber }, o)
                : m.subject_connections_current_page({}, o)}
            </PagePosition>
            {retryHref && state === 'unavailable' ? (
              <PageAddress href={retryHref}>{m.subject_section_retry({}, o)}</PageAddress>
            ) : nextHref && native.status === 200 && canRead ? (
              <PageAddress direction="next" href={nextHref} onClick={(event) => visit.turn(event, selection)}>
                {m.search_window_next({}, o)}
              </PageAddress>
            ) : (
              <PageButton direction="next" disabled>
                {m.search_window_next({}, o)}
              </PageButton>
            )}
          </PageNavigation>
        )}
    </section>
  );
  if (!editionVisit) return content;
  return (
    <EditionChoice
      searchEditions={searchEditions}
      work={rootId}
      title={rootLabel}
      rootTitles={rootTitles}
      rows={rows.map(({ row }) => row).filter((row) => literaryGrain(row.type, definitions) === 'edition')}
      notes={filter.notes}
      node={native.node}
      locale={locale}
      realm={realm}
      context={context}
      reader={reader}
      {...editionVisit}
      returnToFor={returnToFor}
      previews={visit.previews}
      picks={visit.picks}
      setPicks={visit.setPicks}
      remember={(event, returnTo) => visit.remember(event, returnTo, selection)}
    >
      {access?.reader ? (
        <LinkedEditionSearch
          work={rootId}
          title={rootLabel}
          locale={locale as Locale}
          returnTo={address}
          visit={visit}
          renderEdition={renderEdition}
          reader={access.reader}
          revoke={access.revoke}
          facets={definitions.types['bf:Instance']?.facets ?? []}
        >
          {content}
        </LinkedEditionSearch>
      ) : (
        content
      )}
    </EditionChoice>
  );
}
