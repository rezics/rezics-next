import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Cover } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useEditionFilters } from '../edition-filters';
import { Fragment, useState, type ReactNode } from 'react';
import type { Locale } from '../../../paraglide/runtime.js';
import { LinkedEditionSearch } from './linked-edition-search';
import { EditionReadingOptions } from './edition-reading';
import { EditionChoice } from './edition-choice';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { comparisonLimit, useEditionFilterVisit } from './edition-filter-visit';
import { Button } from '@rezics/ui/shadcn/button';
import { editionDescriptionLabel, workDescription } from '../../pages/work-shelf';
import type { SelectedContext } from '@rezics/composition';
import { qualifiedNotes } from '../../../subject/qualified-relations';
import { defaultReader, type Reader } from '../../../subject/reader';
import { useNativeContents } from '../../../books/reader/native-contents';
import type { Related } from '../../../subject/types';
import { CandidateValue } from '../../pages/scalar-value';
import { ExactEditionLink } from '../../pages/cover-list';
import { pageText, type Snak, type PageLink } from '../../pages/shared';
import { LanguageTag } from '../../pages/values';
import {
  literaryGrain,
  literaryVolumeGaps,
  literaryWindow,
  type LiteraryAssertion,
  type LiteraryDefinitions,
  type LiteraryRow,
  type LiteraryState,
  type LiteraryWindow,
} from './model';
import { literaryDestination } from './navigation';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { LiteraryAssertionInspection } from '../literary-visit/inspection';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryStyle } from './style';
import { VolumeContents } from '../../../books/reader/volume-contents';

const action = literaryStyle.link;

export function LiteraryStatus({ state, locale }: { state: LiteraryState; locale: string }) {
  const o = { locale: locale as never };
  const text = {
    loading: () => m.subject_relation_loading({}, o),
    preparing: () => m.literary_grain_preparing({}, o),
    empty: () => m.literary_grain_empty({}, o),
    sparse: () => m.literary_grain_sparse({}, o),
    ready: () => m.literary_grain_window({}, o),
    withheld: () => m.literary_grain_withheld({}, o),
    unavailable: () => m.literary_grain_unavailable({}, o),
    unsupported: () => m.literary_grain_unsupported({}, o),
  }[state]();
  return (
    <p role="status" data-state={state} className="text-sm text-muted-foreground">
      {text}
    </p>
  );
}

function DisclosedValue({
  snak,
  related,
  locale,
  link,
}: {
  snak: Snak;
  related: Related;
  locale: string;
  link: PageLink;
}) {
  const target =
    snak.value.type === 'value' && snak.property.data_type === 'wikibase-item' ? snak.value.content : undefined;
  // A public id without this response's disclosed summary is never a navigation grant.
  if (typeof target === 'string' && !Object.hasOwn(related, target))
    return <span>{m.literary_grain_withheld({}, { locale: locale as never })}</span>;
  return <CandidateValue snak={snak} related={related} locale={locale} link={link} />;
}

/** Shared native value rendering preserves source strings, quantity datatypes and partial date precision. */
export function LiteraryAssertionView({
  assertion,
  definitions,
  locale,
  link,
  membership = false,
  showValue = true,
  inspection,
  focusId,
}: {
  assertion: LiteraryAssertion;
  definitions: LiteraryDefinitions;
  locale: string;
  link: PageLink;
  membership?: boolean;
  showValue?: boolean;
  inspection?: { holder: ReactNode; candidate: ReactNode } | undefined;
  focusId?: string | undefined;
}) {
  const { statement, related } = assertion;
  const groupInspection = statement.property.id === 'schema:exampleOfWork' && statement.references.length > 0;
  const o = { locale: locale as never };
  const propertyLabel = (snak: Snak) => pageText(definitions.properties[snak.property.id]?.labels, locale);
  const part = (snak: Snak, index: number) => {
    const label = propertyLabel(snak);
    return (
      <li key={index} data-property={snak.property.id} className="[overflow-wrap:anywhere]">
        {label.text ? <span lang={label.lang}>{label.text}: </span> : null}
        <DisclosedValue snak={snak} related={related} locale={locale} link={link} />
      </li>
    );
  };
  const inspect = inspection && (
    <LiteraryAssertionInspection
      locale={locale}
      holder={inspection.holder}
      candidate={inspection.candidate}
      property={propertyLabel(statement).text || m.subject_value_unlabelled({}, o)}
      statement={statement.id}
    />
  );
  return (
    <div
      id={focusId ? literaryFocusId(focusId) : undefined}
      tabIndex={focusId ? -1 : undefined}
      data-statement-id={statement.id}
      className="min-w-0 space-y-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      {showValue && <DisclosedValue snak={statement} related={related} locale={locale} link={link} />}
      {statement.qualifiers.length > 0 && (
        <ul className="space-y-1 border-l border-border pl-3 text-sm">{statement.qualifiers.map(part)}</ul>
      )}
      {membership &&
        !statement.qualifiers.some((snak) => ['schema:position', 'wdt:P1545'].includes(snak.property.id)) && (
          <p className="text-sm text-muted-foreground">{m.literary_grain_position_unknown({}, o)}</p>
        )}
      {statement.references.length > 0 && (
        <details className="min-w-0 text-sm">
          <NativeDisclosureSummary className={literaryStyle.disclosure}>
            {m.subject_sources({}, o)}
          </NativeDisclosureSummary>
          <ol className="space-y-3 border-l border-border pl-3">
            {statement.references.map((reference, index) => (
              <li key={index}>
                <ul className="space-y-1">{reference.parts.map(part)}</ul>
              </li>
            ))}
          </ol>
          {groupInspection && inspect}
        </details>
      )}
      {!groupInspection && inspect}
    </div>
  );
}

export function LiteraryNativeWindow({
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
}: {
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
}) {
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
  const visit = useEditionFilterVisit(
    editionVisit && {
      preparingReader: reader === defaultReader,
      scope: JSON.stringify([
        rootId,
        native.node,
        locale,
        realm,
        context,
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
            focused: items.find((row) => currentFocus === `${native.node}:${row.statement.id}`),
          },
        }
      : undefined,
    locale,
    reader.spoilerLevel,
  );
  const [selected, setSelected] = useState<string>();
  const editionList = native.property === 'schema:exampleOfWork' && native.direction === 'inverse';
  const showNextNotice = canRead && native.next && (!rows.length || state !== 'ready');
  const showRestart = restartHref && (continued || state === 'unavailable');
  const visible = editionVisit ? rows.filter(({ row }) => filter.matches(printing(row))) : rows;
  const { selection } = filter;
  const nextCursor = native.next;
  const readingKeyFor = (row: LiteraryRow) => JSON.stringify([row.key, row.id, filter.selectionKey]);
  const Link: PageLink = ({ href, ...props }) => <ExactEditionLink href={href} {...props} />;
  return (
    <section
      data-slot="literary-window"
      data-node={native.node}
      data-direction={native.direction}
      className={editionList ? 'min-w-0 space-y-2' : 'min-w-0 space-y-4'}
    >
      {(!editionList || title.text !== m.subject_editions({}, o)) && (
        <h3 lang={title.lang} className={compact ? 'sr-only' : 'font-medium [overflow-wrap:anywhere]'}>
          {title.text || m.subject_relations({}, o)}
        </h3>
      )}
      {searchEditions && <LinkedEditionSearch work={rootId} title={rootLabel} locale={o.locale} />}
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
      {editionVisit && (
        <EditionChoice
          searchEditions={searchEditions}
          key={filter.selectionKey}
          work={rootId}
          rows={visible.map(({ row }) => row).filter((row) => literaryGrain(row.type, definitions) === 'edition')}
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
      )}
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
              <Link href={withSubjectVisitReturn(href, rowReturn, locale)} {...props} />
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
            const readingKey = edition && editionVisit ? readingKeyFor(row) : undefined;
            const picked = visit.picks.some((pick) => pick.id === row.id);
            const nextEdition =
              readingKey &&
              visible.slice(index + 1).find((item) => literaryGrain(item.row.type, definitions) === 'edition')?.row;
            const titleId = literaryFocusId(rowFocus);
            const infoId = titleId + '-edition';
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
                    <div
                      className="flex min-w-0 items-start gap-4"
                      onClickCapture={(event) => visit.remember(event, rowReturn, selection)}
                    >
                      <Cover
                        subject={{ id: row.id, title: label, types: [row.type] }}
                        cover={row.cover?.withheld && reader.suitability !== 'show' ? null : (row.cover ?? null)}
                        suitability={reader.suitability}
                        size="xs"
                        decorative
                        src={coverSrc}
                      />
                      <div className="grid min-w-0 flex-1 items-start gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <div className="min-w-0 space-y-1.5">
                          <a
                            id={titleId}
                            href={href}
                            lang={row.label.lang}
                            aria-describedby={duplicate ? infoId : undefined}
                            className="block rounded-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus:bg-muted focus:outline-2 focus:outline-offset-2 focus:outline-ring"
                          >
                            {label}
                          </a>
                          <div
                            id={infoId}
                            className="space-y-1 text-sm text-muted-foreground wrap-anywhere empty:hidden"
                          >
                            {description}
                            {notes.length > 0 && <MetaLine className="block" items={notes} />}
                            {repeated && (
                              <span>
                                {m.literary_edition_chapters_entry(
                                  { number: rows.findIndex((item) => item.row.key === row.key) + 1 },
                                  o,
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                        {readingKey && editionVisit && (
                          <EditionReadingOptions
                            identity={{ ...editionVisit, row, work: rootId, realm, context, reader }}
                            choice={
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
                                                membership: row.statement.id,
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
                            open={selected === readingKey}
                            toggle={() => setSelected(selected === readingKey ? undefined : readingKey)}
                            next={nextEdition ? () => setSelected(readingKeyFor(nextEdition)) : undefined}
                          />
                        )}
                        <div className="min-w-0 sm:col-span-2">{evidence}</div>
                      </div>
                    </div>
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
}
