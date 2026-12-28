import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { websiteSignInHref } from '../../session/return-target';
import { focusEvidence, returnToFieldIndex, SourceFieldIndex, useEvidenceFocus } from './source-field-index';
import { ValueExplanationEntry } from './value-explanation-entry';
import { useEvidenceReturn } from './value-evidence';
import {
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from 'react';
import { flushSync } from 'react-dom';
import { ContextNavigation, contextHref, selectionLabel } from '../pages/context-navigation';
import { SUMMARY_PROPERTY } from '../pages/subject-summary-reading/contract';
import { isShelfRow, realmReadingSelection, subjectShelfReturn } from '../../community/realm-reading-return';
import { Button } from '@rezics/ui/shadcn/button';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { CitationPart, FactCitations, SourceFactValue } from './source-value';
import { SourcesSection } from '../pages/sources-section';
import type { OverviewValue } from '../pages/overview-context';
import { isRecord, PlainLink, type PageLink } from '../pages/shared';
import { SubjectFrame, ViewHeading } from '../pages/subject-frame';
import { viewTabLabels } from '../pages/route-support';
import { defaultReader } from '../../subject/reader';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import type { SourceField, SourcesResult } from './subject-sources';
import { SourceObservationReader } from './source-observation/reader';
import {
  sourceObservationHref,
  type SourceObservationInspect,
  type SourceObservationProvider,
} from './source-observation/contract';
import { NamesReturnAnchor } from './work-names/navigation';
import { summaryReadingReturn, withSubjectVisitReturn } from '../pages/subject-visit-navigation';
import { SourceUpdateReports, type SourceUpdateReportsPort } from './source-update-reports';
import { ReferenceFinder } from './reference-finder';
import { bibliographyIndex } from './subject-bibliography';
import { SubjectSourcesCoverage } from './subject-sources-coverage';
import { SubjectNotes } from './subject-notes';
import { SubjectResourceLinks } from './subject-resource-links';

function watchFragment(update: () => void) {
  window.addEventListener('popstate', update);
  window.addEventListener('hashchange', update);
  return () => {
    window.removeEventListener('popstate', update);
    window.removeEventListener('hashchange', update);
  };
}

type SourceOrigin =
  | { mode: 'sources'; number: number; triggerId: string; citationIndex: number | undefined }
  | { mode: 'coverage'; triggerId: string };
type SourceMode = 'facts' | SourceOrigin['mode'];

type SourceObservationMount = {
  source: SourceObservationProvider;
  digest: string;
  visitKey: string;
  inspect: SourceObservationInspect;
};

type Props = {
  result: SourcesResult | { kind: 'loading' };
  locale: string;
  onRetry?: MouseEventHandler<HTMLButtonElement>;
  busy?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  readerHeadingId?: string;
  routeFragment?: string;
  citeFact?: (target: import('@rezics/composition').SelectedFact) => ReactNode;
  observation?: SourceObservationMount;
  reports?: SourceUpdateReportsPort;
  returnTo?: string;
};
const modeItemClass = `${choiceItemClass} @max-sm/reader:px-1.5!`;
const linkClassName =
  'inline-flex ui-touch-target min-h-9 max-w-full items-center underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The detailed public reader shares the subject frame, value renderer and original Sources presentation. */
export function SubjectSourcesPage({
  result,
  locale,
  onRetry,
  busy = false,
  headingRef,
  readerHeadingId = 'subject-sources-heading',
  routeFragment,
  citeFact,
  observation,
  reports,
  returnTo,
}: Props) {
  const headingId = useId();
  const providers = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState<SourceField | 'header' | null>(null);
  const providerLink = useRef<HTMLButtonElement>(null);
  const reading = result.kind === 'ready' ? result.page : undefined;
  const bibliography = useMemo(() => bibliographyIndex(reading?.fields ?? []), [reading?.fields]);
  const indexVisit = useMemo(() => ({}), [reading, locale, returnTo, observation?.visitKey]);
  const [picked, setPicked] = useState<{ visit: object; index: number }>();
  const windowFragment = useSyncExternalStore(
    watchFragment,
    () => window.location.hash,
    () => '',
  );
  const fragment = routeFragment === undefined ? windowFragment : '#' + routeFragment;
  const visit = useMemo(() => ({}), [indexVisit, fragment]);
  const [selection, setSelection] = useState<{
    visit: object;
    mode: SourceMode;
    from?: SourceOrigin & { factId: string };
  }>();
  const o = { locale: isLocale(locale) ? locale : getLocale() };
  const shelf =
    result.kind === 'ready'
      ? subjectShelfReturn(
          returnTo,
          locale,
          result.page.id,
          result.page.realm,
          result.page.context?.population.kind === 'realm' ? result.page.context.population.address : undefined,
        )
      : undefined;
  const evidence = useEvidenceReturn(
    result.kind === 'ready' && (!returnTo || shelf) && !observation && !result.page.selectedSynopsis
      ? result.page
      : undefined,
    locale,
    shelf || (result.kind === 'ready' && result.page.realm) ? fragment : undefined,
  );
  const evidenceId = `${headingId}-value-evidence`;
  const sourceShelf = realmReadingSelection(returnTo);
  // Keep the title and community in view when the whole cited passage already fits.
  useEvidenceFocus(evidence && !busy ? evidenceId : undefined, shelf ? 'nearest' : 'start');
  if (result.kind !== 'ready')
    return (
      <article className="space-y-4" aria-busy={busy || result.kind === 'loading'}>
        <ViewHeading
          label={m.subject_sources({}, o)}
          headingId={readerHeadingId}
          headingClassName="font-sans focus-visible:outline-2 focus-visible:outline-ring"
          headingRef={headingRef}
          headingTabIndex={-1}
        />
        <p role={result.kind === 'loading' ? 'status' : 'alert'}>
          {result.kind === 'loading'
            ? m.sources_loading({}, o)
            : result.kind === 'missing'
              ? m.not_found_message({}, o)
              : result.kind === 'denied'
                ? m.sources_denied({}, o)
                : result.kind === 'invalid'
                  ? m.sources_invalid({}, o)
                  : result.kind === 'unsupported'
                    ? m.subject_synopsis_sources_unsupported({}, o)
                    : result.kind === 'conflict'
                      ? m.sources_conflict({}, o)
                      : m.sources_unavailable({}, o)}
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
          {onRetry && !['loading', 'missing', 'unsupported'].includes(result.kind) && (
            <Button variant="outline" className="ui-control" disabled={busy} onClick={onRetry}>
              {m.sources_retry({}, o)}
            </Button>
          )}
          {returnTo && (
            <NamesReturnAnchor className={linkClassName} href={returnTo} locale={locale}>
              {sourceShelf.node === 'works' ? m.rwreading_works({}, o) : m.subject_synopsis_return({}, o)}
            </NamesReturnAnchor>
          )}
          {sourceShelf.compare && (
            <a className={linkClassName} href={sourceShelf.compare}>
              {m.rwreading_previous({}, o)}
            </a>
          )}
        </div>
      </article>
    );
  const { page } = result;
  const factContext =
    page.realm && page.context?.population.kind === 'realm' && page.context.population.id === page.realm
      ? { realm: page.realm, context: page.context.id }
      : !page.realm &&
          !page.selectedSynopsis &&
          page.context?.population.kind === 'global' &&
          page.context.id === PAGE_GLOBAL_CONTEXT
        ? { context: page.context.id }
        : undefined;
  const sourcesReturnHref = `${contextHref(page.sourcesHref, page.realm)}#subject-sources-heading`;
  const readingReturn =
    returnTo &&
    !isShelfRow(returnTo) &&
    (page.selectedSynopsis || !summaryReadingReturn(new URL(returnTo, 'https://rezics.invalid').hash))
      ? returnTo
      : undefined;
  // Only a matched visit can restore one exact document. Ordinary Sources opens the
  // current reading section in this context, leaving selection and disclosure to the reader.
  const synopsisHref = page.selectedSynopsis
    ? page.selectedSynopsis === 'matched'
      ? readingReturn
      : undefined
    : withSubjectVisitReturn(
        `${contextHref(page.href, page.realm)}#subject-summary-reading`,
        shelf ?? readingReturn ?? '',
        locale,
      );
  const signInReturn = new URL(page.sourcesHref, 'https://rezics.invalid');
  if (returnTo) signInReturn.searchParams.set('via', returnTo);
  const readingHref = signInReturn.pathname + signInReturn.search;
  const signInHref = websiteSignInHref(
    observation
      ? (sourceObservationHref(readingHref, observation.source, observation.digest) ?? readingHref)
      : readingHref,
  );
  const mayProposeCorrection =
    !page.realm &&
    page.viewer?.state === 'signed-in' &&
    page.viewer.actions.state === 'available' &&
    page.viewer.actions.actions.some(
      (entry) => entry.action === 'statement:propose' && entry.operations.includes('subject.propose'),
    );
  const ContextLink: PageLink = ({ href, ...props }) => <PlainLink {...props} href={contextHref(href, page.realm)} />;
  const unlabelled = m.subject_value_unlabelled({}, o);
  const value: OverviewValue = {
    locale,
    subject: page.id,
    subjectLabel: page.title.text,
    link: ContextLink,
    realm: page.realm,
    reader: defaultReader,
    labels: { spoilerShow: '', documentSpoiler: '', cover: { withheld: '', reveal: '', credit: '', via: '' } },
    unlabelled,
    spoilerShow: '',
    details: m.subject_details({}, o),
    cover: m.subject_cover_credit({}, o),
    coverVia: m.subject_cover_via({}, o),
    licence: m.subject_source_licence({}, o),
    source: m.subject_source({}, o),
    sources: m.sources_metadata({}, o),
    sections: new Map(),
    relations: {},
    relationNodes: [],
  };
  const originIndex = origin && origin !== 'header' ? page.fields.indexOf(origin) : -1;
  const indexScope = JSON.stringify([page.id, page.realm, page.sourcesHref, locale, returnTo, observation?.visitKey]);
  const records = page.sources.records;
  const canGroup = bibliography.rows.length > 0;
  const current = selection?.visit === visit ? selection : undefined;
  const canCompare = !page.selectedSynopsis && page.fields.length > 0;
  const mode =
    current?.mode ??
    (canGroup && fragment === '#references'
      ? 'sources'
      : canCompare && fragment === '#coverage'
        ? 'coverage'
        : 'facts');
  const factId = (field: number, fact: number) => `${headingId}-fact-${field}-${fact}`;
  const showFact = (field: number, fact: number, source?: SourceOrigin) => {
    const id = factId(field, fact);
    const target = document.getElementById(id);
    if (!target) return;
    flushSync(() => setSelection({ visit, mode: 'facts', ...(source && { from: { factId: id, ...source } }) }));
    focusEvidence(target);
  };
  return (
    <article
      lang={locale}
      data-source-reader={page.viewer?.state}
      data-slot="subject-sources-detail"
      className="@container/reader mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-4 [overflow-wrap:anywhere]"
    >
      {page.selectedSynopsis && page.selectedSynopsis !== 'matched' && (
        <p role="status">
          {page.selectedSynopsis === 'unsupported'
            ? m.subject_synopsis_sources_unsupported({}, o)
            : page.selectedSynopsis === 'changed'
              ? m.subject_synopsis_visit_changed({}, o)
              : page.selectedSynopsis === 'missing'
                ? m.subject_synopsis_unavailable({}, o)
                : m.sources_unavailable({}, o)}
        </p>
      )}
      <SubjectFrame
        frame={{ id: page.id, type: '', title: page.title, summary: null }}
        returnTo={shelf}
        navigationOwnsReturn={Boolean(shelf)}
        context={page.context?.id}
        locale={locale}
        realm={page.realm}
        unlabelled={unlabelled}
        {...(page.typeLabel.text ? { typeLabel: page.typeLabel.text } : {})}
        tabs={[]}
        tabLabels={viewTabLabels()}
        view="details"
        navigation={
          <nav aria-label={m.subject_sources({}, o)} className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {readingReturn && (
              <NamesReturnAnchor className={linkClassName} href={readingReturn} locale={locale}>
                {m.subject_synopsis_return({}, o)}
              </NamesReturnAnchor>
            )}
            <a
              className={linkClassName}
              href={contextHref(
                withSubjectVisitReturn(`${page.href.split('?', 1)[0]}/details`, shelf ?? '', locale),
                page.realm,
              )}
            >
              {m.subject_details({}, o)}
            </a>
            {!!records.length && (
              <Button
                ref={providerLink}
                type="button"
                variant="link"
                className="ui-control px-0 underline underline-offset-4"
                onClick={() => {
                  setOrigin('header');
                  if (providers.current) focusEvidence(providers.current);
                }}
              >
                {m.wikievidence_providers({}, o)}
              </Button>
            )}
            {page.citedByHref && !page.realm && !page.selectedSynopsis && (
              <a className={linkClassName} href={page.citedByHref}>
                {m.sources_cited_by({}, o)}
              </a>
            )}
          </nav>
        }
      />
      <div className="space-y-2">
        <ViewHeading
          label={m.subject_sources({}, o)}
          headingId={readerHeadingId}
          headingClassName="scroll-mt-24 font-sans focus-visible:outline-2 focus-visible:outline-ring"
          headingRef={headingRef}
          headingTabIndex={-1}
        />
        <p className="text-sm text-muted-foreground">{m.sources_intro({}, o)}</p>
        {evidence && !evidence.match && (
          <p
            id={evidenceId}
            role="status"
            tabIndex={-1}
            className="scroll-mt-32 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.rwfieldwhy_unavailable({}, o)}
          </p>
        )}
      </div>
      <ContextNavigation
        context={page.context}
        realm={page.realm}
        shelf={shelf}
        href={(shelf && page.context?.population.kind === 'realm' ? page.href : page.sourcesHref).split('?', 1)[0]!}
        locale={locale}
      />
      {observation && (
        <SourceObservationReader
          key={observation.visitKey}
          subjectId={page.id}
          source={observation.source}
          digest={observation.digest}
          locale={locale}
          sourcesHref={sourcesReturnHref}
          inspect={observation.inspect}
        />
      )}
      <SubjectNotes
        fields={page.fields}
        locale={locale}
        related={page.related}
        link={ContextLink}
        onChoose={showFact}
      />
      {(canGroup || canCompare) && (
        <ToggleGroup
          id={readerHeadingId === 'subject-sources-heading' ? 'references' : `${headingId}-mode`}
          aria-label={m.subject_sources({}, o)}
          value={[mode]}
          onValueChange={([next]) => {
            if (next === 'sources' || next === 'facts' || next === 'coverage') setSelection({ visit, mode: next });
          }}
          variant="outline"
          spacing={0}
          className={`${choiceGroupClass} scroll-mt-32`}
        >
          <ToggleGroupItem className={modeItemClass} value="facts">
            {m.sources_by_fact({}, o)}
          </ToggleGroupItem>
          {canGroup && (
            <ToggleGroupItem className={modeItemClass} value="sources">
              {m.sources_by_source({}, o)}
            </ToggleGroupItem>
          )}
          {canCompare && (
            <ToggleGroupItem className={modeItemClass} value="coverage">
              {m.sources_coverage_mode({}, o)}
            </ToggleGroupItem>
          )}
        </ToggleGroup>
      )}
      {(mode === 'coverage' || current?.from?.mode === 'coverage') && (
        <section
          id={readerHeadingId === 'subject-sources-heading' ? 'coverage' : `${headingId}-coverage`}
          hidden={mode !== 'coverage'}
          aria-label={m.sources_coverage_mode({}, o)}
          className="min-w-0 scroll-mt-32 space-y-3 text-sm leading-relaxed"
        >
          <SubjectSourcesCoverage
            visible={mode === 'coverage'}
            visit={visit}
            page={page}
            locale={o.locale}
            link={ContextLink}
            index={bibliography}
            onInspect={({ fieldIndex, factIndex }, triggerId) =>
              showFact(fieldIndex, factIndex, { mode: 'coverage', triggerId })
            }
          />
        </section>
      )}
      {(mode === 'sources' || current?.from?.mode === 'sources') && (
        <section hidden={mode !== 'sources'} aria-labelledby={`${headingId}-references`} className="min-w-0 space-y-3">
          <h2 id={`${headingId}-references`} className="text-xl font-semibold">
            {m.sources_references({}, o)}
          </h2>
          <ReferenceFinder
            key={indexScope}
            visit={page.selectedSynopsis ? undefined : visit}
            index={bibliography}
            related={page.related}
            locale={o.locale}
            link={ContextLink}
            onInspect={({ fieldIndex, factIndex, citationIndex }, number, triggerId) =>
              showFact(fieldIndex, factIndex, { mode: 'sources', number, triggerId, citationIndex })
            }
          />
        </section>
      )}
      <section
        hidden={mode !== 'facts'}
        aria-labelledby={`${headingId}-selected-facts-title`}
        className="min-w-0 space-y-3"
      >
        <div className="min-w-0">
          <h2 id={`${headingId}-selected-facts-title`} className="text-xl font-semibold">
            {m.sources_selected({}, o)}
          </h2>
          <SourceFieldIndex
            key={indexScope}
            fields={page.fields}
            prefix={headingId}
            locale={o.locale}
            unlabelled={unlabelled}
            onChoose={(index) => setPicked({ visit: indexVisit, index })}
          />
        </div>
        {!page.fields.length && <p className="text-muted-foreground">{m.sources_empty({}, o)}</p>}
        {page.fields.map((field, index) => (
          <section key={field.property} aria-labelledby={`${headingId}-source-field-${index}`} className="min-w-0">
            <ContentItemFrame
              as="div"
              data-slot="source-property"
              className="grid min-w-0 gap-x-6 gap-y-1 border-t border-border pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
            >
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 md:flex-col md:items-start md:justify-start">
                <ContentItemHeading
                  level={3}
                  id={`${headingId}-source-field-${index}`}
                  lang={field.label.lang}
                  tabIndex={-1}
                  className="min-w-0 max-w-full scroll-mt-32 font-semibold [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {shelf && field.property === SUMMARY_PROPERTY
                    ? m.subject_about({}, o)
                    : field.label.text || unlabelled}
                </ContentItemHeading>
                {!!records.length && picked?.visit === indexVisit && picked.index === index && (
                  <Button
                    type="button"
                    variant="link"
                    className="ui-control px-0 text-start"
                    aria-describedby={`${headingId}-source-field-${index}`}
                    onClick={() => {
                      setOrigin(field);
                      if (providers.current) focusEvidence(providers.current);
                    }}
                  >
                    {m.wikievidence_providers({}, o)}
                  </Button>
                )}
                {field.compareHref && mayProposeCorrection && (
                  <a className={`${linkClassName} text-sm text-primary`} href={field.compareHref}>
                    {m.sources_compare({}, o)}
                  </a>
                )}
                {picked?.visit === indexVisit && picked.index === index && (
                  <Button
                    type="button"
                    variant="link"
                    className="ui-control px-0 text-start"
                    aria-describedby={`${headingId}-source-field-${index}`}
                    onClick={(event) => returnToFieldIndex(event.currentTarget.ownerDocument, headingId, index)}
                  >
                    {m.rwsourcepick_return({}, o)}
                  </Button>
                )}
              </div>
              <ul className="min-w-0 divide-y divide-border">
                {field.facts.map((fact, factIndex) => (
                  <li
                    key={factIndex}
                    {...(shelf && evidence?.match?.fact === fact
                      ? { id: evidenceId, tabIndex: -1, 'aria-labelledby': factId(index, factIndex) }
                      : {})}
                    className="min-w-0 scroll-mt-40 scroll-mb-28 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring first:[&>div]:pt-0"
                  >
                    <ContentItemFrame
                      as="div"
                      data-slot="source-statement"
                      className="min-w-0 py-2 @3xl/reader:grid @3xl/reader:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] @3xl/reader:items-start @3xl/reader:gap-x-6 [overflow-wrap:anywhere] [&>a]:ms-0 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:max-w-full [&_a]:items-center [&_a]:rounded-sm [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring"
                    >
                      <div className="min-w-0">
                        {evidence?.match?.fact === fact && !shelf && (
                          <a
                            id={evidenceId}
                            className={`${linkClassName} scroll-mt-32 flex-wrap gap-x-2 text-sm font-medium text-primary`}
                            href={evidence.match.href}
                          >
                            {m.rwfieldwhy_return({}, o)}
                            <bdi lang={field.label.lang} className="min-w-0">
                              {field.label.text || unlabelled}
                            </bdi>
                          </a>
                        )}
                        {fact.communityChoice && (
                          <p className="mb-1 text-sm font-medium text-muted-foreground">
                            {selectionLabel(fact.communityChoice, locale)}
                          </p>
                        )}
                        <ContentItemHeading
                          level={4}
                          id={factId(index, factIndex)}
                          tabIndex={-1}
                          dir="auto"
                          aria-describedby={`${headingId}-source-field-${index}`}
                          className="min-w-0 scroll-mt-32 text-[17px] font-semibold leading-snug wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring sm:text-lg md:text-xl"
                        >
                          {fact.synopsis ? (
                            <bdi lang={fact.synopsis.language}>{fact.synopsis.text}</bdi>
                          ) : synopsisHref &&
                            field.property === SUMMARY_PROPERTY &&
                            fact.snak.property.id === SUMMARY_PROPERTY &&
                            fact.snak.value.type !== 'novalue' &&
                            fact.display === 'document' ? (
                            <NamesReturnAnchor className={linkClassName} href={synopsisHref} locale={locale}>
                              {m.sources_read_synopsis({}, o)}
                            </NamesReturnAnchor>
                          ) : (
                            <SourceFactValue fact={fact} related={page.related} locale={locale} link={ContextLink} />
                          )}
                        </ContentItemHeading>
                        {current?.from?.factId === factId(index, factIndex) && (
                          <Button
                            type="button"
                            variant="link"
                            className="ui-control px-0"
                            onClick={(event) => {
                              const trigger = event.currentTarget.ownerDocument.getElementById(current.from!.triggerId);
                              if (!trigger) return;
                              flushSync(() => setSelection({ visit, mode: current.from!.mode }));
                              focusEvidence(trigger);
                            }}
                          >
                            {current.from.mode === 'coverage'
                              ? m.sources_coverage_return({}, o)
                              : m.sources_return_reference({ number: String(current.from.number) }, o)}
                          </Button>
                        )}
                        {!!fact.qualifiers.length && (
                          <div data-content-item-slot="metadata" className="min-w-0 space-y-1 text-sm">
                            {fact.qualifiers.map((part, i) => (
                              <CitationPart
                                key={i}
                                part={part}
                                related={page.related}
                                locale={locale}
                                link={ContextLink}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                      <div
                        data-content-item-slot="preview"
                        className="min-w-0 text-sm leading-relaxed @3xl/reader:col-start-2 @3xl/reader:row-start-1 @3xl/reader:row-end-4"
                      >
                        <FactCitations
                          selected={
                            current?.from?.mode === 'sources' && current.from.factId === factId(index, factIndex)
                              ? current.from.citationIndex
                              : undefined
                          }
                          fact={fact}
                          related={page.related}
                          locale={locale}
                          link={ContextLink}
                          numbers={bibliography.numbers}
                        />
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm empty:hidden [&>a]:ms-0 [&>a]:min-h-11">
                        {factContext &&
                          evidence?.match?.fact !== fact &&
                          fact.statement &&
                          fact.snak.property.id === field.property && (
                            <ValueExplanationEntry
                              id={page.id}
                              title={page.title.text}
                              property={field.property}
                              statement={fact.statement}
                              locale={locale}
                              returnTo={sourcesReturnHref}
                              {...factContext}
                            />
                          )}
                        {fact.selection &&
                          factContext?.context === PAGE_GLOBAL_CONTEXT &&
                          !page.realm &&
                          citeFact?.(fact.selection)}
                        {fact.correctionHref && mayProposeCorrection && (
                          <a className={`${linkClassName} text-sm text-primary`} href={fact.correctionHref}>
                            {m.correction_title({}, o)}
                          </a>
                        )}
                      </div>
                    </ContentItemFrame>
                  </li>
                ))}
              </ul>
            </ContentItemFrame>
          </section>
        ))}
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm empty:hidden">
          {((page.realm && !shelf) || page.viewer?.state === 'signed-in') && (
            <p role="status" className="text-sm text-muted-foreground">
              {page.realm
                ? m.sources_scope_unavailable({}, o)
                : page.viewer?.actions.state !== 'available'
                  ? m.sources_actions_unavailable({}, o)
                  : !mayProposeCorrection
                    ? m.sources_correction_denied({}, o)
                    : m.sources_current_reading({}, o)}
            </p>
          )}
          {!page.realm && page.viewer?.state === 'signed-out' && (
            <a className={linkClassName} href={signInHref}>
              {m.account_sign_in({}, o)}
            </a>
          )}
          {reports && (
            <a className={linkClassName} href={`#${headingId}-updates`}>
              {m.sources_updates_title({}, o)}
            </a>
          )}
          {reports && mayProposeCorrection && (
            <a className={linkClassName} href={`${page.href}/edit`}>
              {m.correction_title({}, o)}
            </a>
          )}
        </div>
      </section>
      {!page.selectedSynopsis && (
        <SubjectResourceLinks fields={page.fields} related={page.related} locale={locale} link={ContextLink} />
      )}
      <div
        ref={providers}
        tabIndex={-1}
        role="group"
        aria-label={m.sources_metadata({}, o)}
        aria-describedby={`${headingId}-rights`}
        className="min-w-0 scroll-mt-32 space-y-3 border-t border-border pt-5 focus-visible:outline-2 focus-visible:outline-ring [&_a]:inline-flex [&_a]:min-h-11 [&_a]:max-w-full [&_a]:items-center [&_a]:rounded-sm [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring"
      >
        {origin && records.length > 0 && (origin === 'header' || (originIndex >= 0 && mode === 'facts')) && (
          <Button
            type="button"
            variant="outline"
            className="ui-control flex-wrap justify-start gap-x-2 gap-y-0 text-start"
            onClick={(event) => {
              const id = `${headingId}-source-field-${originIndex}`;
              const target =
                mode === 'facts' && originIndex >= 0
                  ? event.currentTarget.ownerDocument.getElementById(id)
                  : providerLink.current;
              if (target) focusEvidence(target);
              setOrigin(null);
            }}
          >
            {origin !== 'header' ? (
              <>
                {m.wikievidence_return({}, o)}
                <bdi lang={origin.label.lang} className="min-w-0 font-semibold">
                  {origin.label.text || unlabelled}
                </bdi>
              </>
            ) : (
              m.sources_back_to_text({}, o)
            )}
          </Button>
        )}
        <p id={`${headingId}-rights`} className="text-sm text-muted-foreground">
          {m.sources_rights_scope({}, o)}
        </p>
        <SourcesSection
          id={readerHeadingId === 'subject-sources-heading' ? 'subject-sources' : `${headingId}-providers`}
          value={value}
          sources={page.sources}
        />
        {!records.length && <p className="text-sm text-muted-foreground">{m.sources_metadata_unavailable({}, o)}</p>}
        {records.map((record, index) => {
          if (!isRecord(record) || typeof record.name !== 'string') return null;
          const licence = isRecord(record.licence) && typeof record.licence.id === 'string' && record.licence.id.trim();
          const attribution = typeof record.attribution === 'string' && record.attribution.trim();
          if (licence && attribution) return null;
          return (
            <p key={index} className="text-sm text-muted-foreground">
              <bdi>{record.name}</bdi> · {!licence && m.sources_licence_unknown({}, o)}
              {!licence && !attribution ? ' · ' : ''}
              {!attribution && m.sources_attribution_unknown({}, o)}
            </p>
          );
        })}
        {!page.sources.credit?.license && (
          <p className="text-sm text-muted-foreground">{m.sources_cover_unknown({}, o)}</p>
        )}
      </div>
      {reports && (
        <div
          id={`${headingId}-updates`}
          tabIndex={-1}
          className="min-w-0 scroll-mt-24 border-t border-border pt-6 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <SourceUpdateReports key={`${page.id}:${locale}`} locale={locale} {...reports} />
        </div>
      )}
    </article>
  );
}
