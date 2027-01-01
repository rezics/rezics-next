import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { revealFocusedResult } from './search-window/result-return';
import { EmptyState } from '@rezics/ui/empty-state';
import { ResultEmptyState } from './result-empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { displayRating } from '../ratings/question-contract';
import { PersonalRating, readerStateText } from '../shell/reader-facts';
import { ResultAnalysis } from './result-analysis';
import { MatchEvidenceView, ResultRow, localizedLabel, type ResultHit } from './results';
import { resultTitles } from './result-titles';
import {
  discoveryKey,
  isAccountHit,
  isCatalogueHit,
  isPublicDiscoveryHit,
  type DiscoveryCreditMatch,
  type DiscoveryPage,
  type DiscoveryViewerFact,
  type DiscoveryViewerQuestion,
  type DiscoveryState,
  type DiscoveryHit,
} from './discovery';
import type { useAssetInspection } from './asset-result';
import { FeedRows } from '../features/feed/feed-results';
import { isBookShelf } from '../features/feed/home-work-library/action';
import { AccountResultRow } from './discovery-account-row';
import { DiscoveryPublicRow } from './discovery-public-rows';
import { RealmEntryControls } from './realm-entry/controls';
import { creditRoles } from './character-person';
import { WorkContextView } from './work-context/view';

function messageOptions(locale?: string) {
  return locale === undefined ? {} : { locale: locales.find((value) => value === locale) ?? 'en' };
}

function viewerFactsUnavailable(page: Extract<DiscoveryState, { status: 'ready' }>['page']): boolean {
  return page.viewerFacts !== undefined && page.viewerFacts !== null && page.viewerFacts.state === 'unavailable';
}

function OmittedKindsNotice({
  omitted,
  locale,
}: {
  omitted: Extract<DiscoveryState, { status: 'ready' }>['page']['kinds']['omitted'];
  locale: string;
}) {
  if (!omitted?.length) return null;
  const options = messageOptions(locale);
  return (
    <ul role="status" className="mb-2 space-y-1 text-sm text-muted-foreground">
      {omitted.map(({ id, labels, state }) => {
        const kind = localizedLabel(labels, locale).text || id;
        return (
          <li key={id}>
            {state === 'preparing'
              ? m.discovery_kind_preparing({ kind }, options)
              : m.discovery_kind_unavailable({ kind }, options)}
          </li>
        );
      })}
    </ul>
  );
}

function ViewerFactsRow({
  showEntry,
  type,
  row,
  question,
  locale,
}: {
  type: string;
  showEntry: boolean;
  row: DiscoveryViewerFact;
  question: DiscoveryViewerQuestion | null;
  locale: string;
}) {
  const state =
    showEntry && !isBookShelf(type) && row.entry.state === 'present'
      ? readerStateText(type, row.entry.entryState ?? '', locale)
      : null;
  const score = row.vote.state === 'present' && question ? displayRating(row.vote.units, question.scale) : null;
  if (!state && score === null) return null;
  return (
    <div
      data-slot="discovery-viewer-facts"
      className="ms-4 min-w-0 pb-2 text-sm wrap-anywhere text-muted-foreground sm:ms-6"
    >
      {state}
      {state && score !== null ? ' · ' : null}
      {score !== null ? <PersonalRating score={score} locale={locale} /> : null}
    </div>
  );
}

/** The same region is used by the live page and every mixed-card story. No row performs a read. Locale is optional for DiscoveryKinds. */
export function discoveryMessage(status: DiscoveryState['status'], locale?: string): string {
  const options = messageOptions(locale);
  switch (status) {
    case 'loading':
      return m.discovery_loading({}, options);
    case 'not-ready':
      return m.discovery_not_ready({}, options);
    case 'preparing':
      return m.discovery_preparing({}, options);
    case 'closed':
      return m.discovery_closed({}, options);
    case 'restart':
      return m.discovery_restart({}, options);
    case 'invalid':
      return m.discovery_invalid({}, options);
    case 'unsupported':
      return m.discovery_unsupported({}, options);
    case 'denied':
      return m.discovery_denied({}, options);
    case 'ready':
      return m.search_no_results({}, options);
    default:
      return m.search_failed({}, options);
  }
}

/** Factual credit context for a credited-name hit; the work row keeps its own destination. */
function CreditMatchRow({
  match,
  roleLabels,
  locale,
  subjectHrefFor,
}: {
  match: DiscoveryCreditMatch;
  roleLabels: Readonly<Record<string, { label: string }>> | undefined;
  locale: string;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
}) {
  const options = messageOptions(locale);
  const person = { id: match.targetId, label: match.name.value };
  const roles = creditRoles(match).flatMap((id) => roleLabels?.[id]?.label || []);
  return (
    <div
      data-slot="discovery-credit-match"
      className="ms-4 min-w-0 pb-2 text-sm wrap-anywhere text-muted-foreground sm:ms-6"
    >
      {m.subject_credit_named({}, options)}{' '}
      <a
        className="text-primary underline underline-offset-4"
        lang={match.name.language ?? undefined}
        href={subjectHrefFor?.(person) ?? subjectHref(person, locale).href}
      >
        {match.name.value}
      </a>
      {roles.length > 0 ? (
        <>
          {' · '}
          {roles.join(', ')}
        </>
      ) : null}
    </div>
  );
}

function subjectRow(hit: Extract<DiscoveryHit, { summary: { kind: 'subject' } }>): ResultHit {
  const summary = hit.summary.value;
  const label = summary.label;
  return {
    id: hit.key.id,
    type: hit.key.kind,
    ...hit,
    labels: hit.labels ?? (label ? { [label.language]: label.value } : {}),
    summary,
  };
}

export function discoverySubjects(page: DiscoveryPage) {
  return {
    hits: page.hits.filter(isCatalogueHit).map(subjectRow),
    hitTypes: Object.fromEntries(page.kinds.values.map((kind) => [kind.id, kind.labels])),
  };
}

export function DiscoveryResults({
  analysis,
  inspect,
  playCheck,
  hidePlayed,
  headingLevel = 3,
  state,
  locale,
  yearProperties = [],
  factDefinitions,
  restartHref,
  subjectHrefFor,
  renderPersonal,
  librarySignedIn,
  publicationRange,
  ratingOrder,
  matchedBookTagIds,
  peerHits,
  scopeType,
  creditRoleLabels,
  emptyAction,
}: {
  analysis?: boolean;
  hidePlayed?: boolean | undefined;
  playCheck?: ((id: string) => ReactNode) | undefined;
  inspect?: NonNullable<ReturnType<typeof useAssetInspection>>['inspect'] | undefined;
  headingLevel?: 2 | 3;
  librarySignedIn?: boolean | undefined;
  publicationRange?: boolean | undefined;
  ratingOrder?: boolean | undefined;
  matchedBookTagIds?: readonly string[] | undefined;
  peerHits?: readonly ResultHit[] | undefined;
  scopeType?: string | undefined;
  renderPersonal?: ((hit: DiscoveryHit, title: string) => ReactNode) | undefined;
  state: DiscoveryState;
  locale: string;
  yearProperties?: string[];
  factDefinitions?: import('./work-context/facts').ResultFactDefinitions | undefined;
  restartHref?: string | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  emptyAction?: ReactNode;
  /** Localized role labels keyed by lowercase id. */
  creditRoleLabels?: Readonly<Record<string, { label: string }>> | undefined;
}) {
  const list = useRef<HTMLUListElement>(null);
  const viewer = state.status === 'ready' ? state.page.viewerFacts : undefined;
  useLayoutEffect(() => {
    if (viewer && list.current) revealFocusedResult(list.current);
  }, [viewer]);
  if (state.status !== 'ready' || state.page.hits.length === 0) {
    const options = messageOptions(locale);
    return (
      <div className="space-y-2">
        {state.status === 'ready' ? (
          <ResultEmptyState headingLevel={headingLevel} locale={locale} actions={emptyAction} />
        ) : (
          <EmptyState
            title={discoveryMessage(state.status, locale)}
            headingLevel={headingLevel}
            density="compact"
            role={
              ['unavailable', 'restart', 'closed', 'invalid', 'unsupported', 'denied'].includes(state.status)
                ? 'alert'
                : 'status'
            }
            busy={state.status === 'loading'}
            actions={
              restartHref && state.status !== 'loading' ? (
                <a data-discovery-restart href={restartHref} className={buttonVariants({ variant: 'outline' })}>
                  {state.status === 'restart'
                    ? m.discovery_restart_action({}, options)
                    : m.search_facet_retry({}, options)}
                </a>
              ) : undefined
            }
          />
        )}
        {state.status === 'ready' && viewerFactsUnavailable(state.page) ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.discovery_viewer_unavailable({}, options)}
          </p>
        ) : null}
        {state.status === 'ready' ? <OmittedKindsNotice omitted={state.page.kinds.omitted} locale={locale} /> : null}
      </div>
    );
  }
  const { hits: subjects, hitTypes: kinds } = discoverySubjects(state.page);
  const titles = resultTitles(peerHits ?? subjects, { locale, yearProperties, factDefinitions });
  const viewerRows = new Map(viewer?.state === 'current' ? viewer.rows.map((row) => [row.rowKey, row]) : []);
  const viewerQuestion = viewer?.state === 'current' ? viewer.question : null;
  return (
    <>
      <OmittedKindsNotice omitted={state.page.kinds.omitted} locale={locale} />
      {viewerFactsUnavailable(state.page) ? (
        <p role="status" className="mb-2 text-sm text-muted-foreground">
          {m.discovery_viewer_unavailable({}, messageOptions(locale))}
        </p>
      ) : null}
      {analysis && (
        <ResultAnalysis
          hits={subjects}
          hitTypes={kinds}
          locale={locale}
          yearProperties={yearProperties}
          factDefinitions={factDefinitions}
          subjectHrefFor={subjectHrefFor}
        />
      )}
      <FeedRows ref={list} data-slot="discovery-results">
        {state.page.hits.map((hit) => {
          const kind = localizedLabel(kinds[hit.key.kind] ?? {}, locale).text || hit.key.kind;
          if (isAccountHit(hit))
            return (
              <li key={discoveryKey(hit)} tabIndex={-1} data-search-hit={discoveryKey(hit)} className="min-w-0">
                <AccountResultRow
                  account={hit.summary.value}
                  kind={kind}
                  locale={locale}
                  subjectHrefFor={subjectHrefFor}
                />
                <div className="ms-6 pb-2 empty:hidden">
                  <MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />
                  {renderPersonal?.(hit, hit.summary.value.displayName ?? hit.summary.value.handle ?? kind)}
                </div>
              </li>
            );
          if (isPublicDiscoveryHit(hit)) {
            const summary = hit.summary;
            const actions =
              summary.kind === 'realm' || summary.kind === 'collection'
                ? renderPersonal?.(hit, summary.value.title)
                : undefined;
            const entry =
              summary.kind === 'realm' && state.page.realmEntries?.reader === null
                ? state.page.realmEntries.rows.find((row) => row.id === hit.key.id)
                : undefined;
            return (
              <li key={discoveryKey(hit)} tabIndex={-1} data-search-hit={discoveryKey(hit)} className="min-w-0">
                <DiscoveryPublicRow
                  hit={hit}
                  actions={
                    actions ??
                    (entry && !renderPersonal ? (
                      <RealmEntryControls
                        id={hit.key.id}
                        row={entry}
                        locale={locale}
                        returnTo={
                          typeof window === 'undefined'
                            ? `/${locale}/search`
                            : window.location.pathname + window.location.search + window.location.hash
                        }
                      />
                    ) : undefined)
                  }
                  targetTypes={kinds}
                  kind={kind}
                  locale={locale}
                  subjectHrefFor={subjectHrefFor}
                  memberKindLabel={(type) => localizedLabel(kinds[type] ?? {}, locale).text}
                />
                <div className="ms-6 pb-2 empty:hidden">
                  <MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />
                </div>
              </li>
            );
          }
          const summary = hit.summary.value;
          const facts = viewerRows.get(discoveryKey(hit));
          const release = hit.key.kind === 'wd:Q20631656';
          if (
            hidePlayed &&
            release &&
            facts?.subjectId === hit.key.id &&
            facts.entry.state === 'present' &&
            ['in_progress', 'completed', 'paused'].includes(facts.entry.entryState ?? '')
          )
            return null;
          const contextLists = hit.contexts
            ? [
                { key: 'credits', label: m.subject_credits({}, messageOptions(locale)), value: hit.contexts.credits },
                {
                  key: 'appearances',
                  label: m.subject_appearances({}, messageOptions(locale)),
                  value: hit.contexts.appearances,
                },
              ].filter(({ value }) => value.items.length > 0)
            : [];
          return (
            <li key={discoveryKey(hit)} tabIndex={-1} data-search-hit={discoveryKey(hit)} className="min-w-0">
              <ResultRow
                as="div"
                titles={titles}
                librarySignedIn={librarySignedIn}
                publicationRange={publicationRange}
                ratingOrder={ratingOrder}
                matchedBookTagIds={matchedBookTagIds}
                scopeType={scopeType}
                entry={facts?.subjectId === hit.key.id ? facts.entry : undefined}
                hit={subjectRow(hit)}
                inspectAsset={
                  inspect && ((asset, title, href) => inspect(discoveryKey(hit), asset, title, href))
                }
                locale={locale}
                hitTypes={kinds}
                yearProperties={yearProperties}
                factDefinitions={factDefinitions}
                subjectHrefFor={subjectHrefFor}
                details={
                  summary.creativeWork && hit.workContext?.state === 'current'
                    ? (identity) => (
                        <WorkContextView
                          context={hit.workContext}
                          identity={identity}
                          locale={locale}
                          subjectHrefFor={subjectHrefFor}
                        />
                      )
                    : undefined
                }
              />
              {release && playCheck?.(hit.key.id)}
              {hit.creditMatch ? (
                <CreditMatchRow
                  match={hit.creditMatch}
                  roleLabels={creditRoleLabels}
                  locale={locale}
                  subjectHrefFor={subjectHrefFor}
                />
              ) : null}
              {facts ? (
                <ViewerFactsRow
                  showEntry={!librarySignedIn || hit.key.kind !== 'schema:VideoGame'}
                  type={hit.key.kind}
                  row={facts}
                  question={viewerQuestion}
                  locale={locale}
                />
              ) : null}
              {renderPersonal ? (
                <div data-discovery-personal-row={discoveryKey(hit)} className="ms-4 min-w-0 pb-2 empty:hidden sm:ms-6">
                  {renderPersonal(hit, summary.label?.value ?? m.subject_value_unlabelled({}, messageOptions(locale)))}
                </div>
              ) : null}
              {contextLists.map(({ key, label: heading, value }) => (
                <div key={key} className="ms-4 min-w-0 pb-2 text-sm wrap-anywhere sm:ms-6">
                  <p className="font-medium">{heading}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {value.items.map((context) => {
                      const contextLabel =
                        localizedLabel(context.labels, locale).text ||
                        m.subject_value_unlabelled({}, messageOptions(locale));
                      return (
                        <li key={context.id}>
                          <a
                            className="text-primary underline underline-offset-4"
                            href={
                              subjectHrefFor?.({ id: context.id, label: contextLabel }) ??
                              subjectHref({ id: context.id, label: contextLabel }, locale).href
                            }
                          >
                            {contextLabel}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </li>
          );
        })}
      </FeedRows>
    </>
  );
}
