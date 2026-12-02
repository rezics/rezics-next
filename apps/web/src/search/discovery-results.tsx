import type { ReactNode } from 'react';
import { EmptyState } from '@rezics/ui/empty-state';
import { ResultEmptyState } from './result-empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { displayRating } from '../features/pages/subject-ratings';
import { MatchEvidenceView, ResultRow, localizedLabel } from './results';
import {
  discoveryKey,
  isAccountHit,
  isPublicDiscoveryHit,
  type DiscoveryCreditMatch,
  type DiscoveryViewerFact,
  type DiscoveryViewerQuestion,
  type DiscoveryState,
  type DiscoveryHit,
} from './discovery';
import { AccountResultRow } from './discovery-account-row';
import { DiscoveryPublicRow } from './discovery-public-rows';
import { SpaceEntryControls } from './space-entry/controls';
import { creditRoles } from './character-person';
import { WorkContextView } from './work-context/view';

export { discoveryAccountHref } from './discovery-account-row';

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

function stateText(state: string, locale: string): string {
  const options = messageOptions(locale);
  switch (state) {
    case 'planned':
      return m.library_state_planned({}, options);
    case 'in_progress':
      return m.library_state_in_progress({}, options);
    case 'completed':
      return m.library_state_completed({}, options);
    case 'paused':
      return m.library_state_paused({}, options);
    case 'dropped':
      return m.library_state_dropped({}, options);
    default:
      return m.library_other({}, options);
  }
}

function ViewerFactsRow({
  title,
  row,
  question,
  locale,
}: {
  title: string;
  row: DiscoveryViewerFact;
  question: DiscoveryViewerQuestion | null;
  locale: string;
}) {
  const options = messageOptions(locale);
  const labels: string[] = [];
  if (row.entry.state === 'absent') labels.push(m.discovery_not_in_library({}, options));
  if (row.entry.state === 'present')
    labels.push(m.library_entry_state_label({ title, state: stateText(row.entry.entryState ?? '', locale) }, options));
  if (row.vote.state === 'present' && question)
    labels.push(
      m.subject_ratings_yours(
        {
          score: new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
            displayRating(row.vote.units, question.scale),
          ),
        },
        options,
      ),
    );
  if (row.vote.state === 'absent') labels.push(m.subject_rating_control_unrated({}, options));
  if (labels.length === 0) return null;
  return (
    <div
      data-slot="discovery-viewer-facts"
      className="ms-4 min-w-0 text-sm wrap-anywhere text-muted-foreground sm:ms-6"
    >
      {labels.join(' · ')}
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
  const roles = creditRoles(match);
  return (
    <div
      data-slot="discovery-credit-match"
      className="ms-4 min-w-0 text-sm wrap-anywhere text-muted-foreground sm:ms-6"
    >
      {m.subject_credit_named({}, options)}{' '}
      <a
        className="text-primary underline underline-offset-4"
        href={subjectHrefFor?.(person) ?? subjectHref(person, locale).href}
      >
        {match.name.value}
      </a>
      {match.name.language ? <span lang={match.name.language}> ({match.name.language})</span> : null}
      {roles.length > 0 ? (
        <>
          {' · '}
          {m.subject_credit_role({}, options)}: {roles.map((id) => roleLabels?.[id]?.label ?? id).join(', ')}
        </>
      ) : null}
    </div>
  );
}

export function DiscoveryResults({
  state,
  locale,
  yearProperties = [],
  factDefinitions,
  restartHref,
  subjectHrefFor,
  renderPersonal,
  creditRoleLabels,
  emptyAction,
}: {
  renderPersonal?: ((hit: DiscoveryHit, title: string) => ReactNode) | undefined;
  state: DiscoveryState;
  locale: string;
  yearProperties?: string[];
  factDefinitions?: import('./work-context/facts').ResultFactDefinitions | undefined;
  restartHref?: string | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  emptyAction?: ReactNode;
  /** Role labels keyed by lowercase id; an unlabelled role shows its id. */
  creditRoleLabels?: Readonly<Record<string, { label: string }>> | undefined;
}) {
  if (state.status !== 'ready' || state.page.hits.length === 0) {
    const options = messageOptions(locale);
    return (
      <div className="space-y-2">
        {state.status === 'ready' ? (
          <ResultEmptyState locale={locale} actions={emptyAction} />
        ) : (
          <EmptyState
            title={discoveryMessage(state.status, locale)}
            headingLevel={3}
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
  const kinds = Object.fromEntries(state.page.kinds.values.map((kind) => [kind.id, kind.labels]));
  const viewer = state.page.viewerFacts;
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
      <ul role="list" className="divide-y divide-border" data-slot="discovery-results">
        {state.page.hits.map((hit) => {
          const kind = localizedLabel(kinds[hit.key.kind] ?? {}, locale).text || hit.key.kind;
          if (isAccountHit(hit))
            return (
              <li key={discoveryKey(hit)} className="min-w-0 space-y-2 py-3 first:pt-0">
                <AccountResultRow
                  account={hit.summary.value}
                  kind={kind}
                  locale={locale}
                  subjectHrefFor={subjectHrefFor}
                />
                <div className="ml-6 empty:hidden">
                  <MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />
                  {renderPersonal?.(hit, hit.summary.value.displayName ?? hit.summary.value.handle ?? kind)}
                </div>
              </li>
            );
          if (isPublicDiscoveryHit(hit)) {
            const summary = hit.summary;
            const actions =
              summary.kind === 'space' || summary.kind === 'collection'
                ? renderPersonal?.(hit, summary.value.title)
                : undefined;
            const entry =
              summary.kind === 'space' && state.page.spaceEntries?.reader === null
                ? state.page.spaceEntries.rows.find((row) => row.id === hit.key.id)
                : undefined;
            return (
              <li key={discoveryKey(hit)} className="min-w-0 space-y-2 py-3 first:pt-0">
                <DiscoveryPublicRow
                  hit={hit}
                  actions={
                    actions ??
                    (summary.kind === 'space' ? (
                      <SpaceEntryControls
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
                  memberKindLabel={(type) => localizedLabel(kinds[type] ?? {}, locale).text || type}
                />
                <div className="ml-6 empty:hidden">
                  <MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />
                </div>
              </li>
            );
          }
          const summary = hit.summary.value;
          const label = summary.label;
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
            <li key={discoveryKey(hit)} className="min-w-0 space-y-2 py-3 first:pt-0">
              <ResultRow
                as="div"
                hit={{
                  id: hit.key.id,
                  type: hit.key.kind,
                  ...hit,
                  labels: hit.labels ?? (label ? { [label.language]: label.value } : {}),
                  summary,
                }}
                locale={locale}
                hitTypes={kinds}
                yearProperties={yearProperties}
                factDefinitions={factDefinitions}
                subjectHrefFor={subjectHrefFor}
              />
              {summary.creativeWork ? (
                <WorkContextView context={hit.workContext} locale={locale} subjectHrefFor={subjectHrefFor} />
              ) : null}
              {hit.creditMatch ? (
                <CreditMatchRow
                  match={hit.creditMatch}
                  roleLabels={creditRoleLabels}
                  locale={locale}
                  subjectHrefFor={subjectHrefFor}
                />
              ) : null}
              {viewerRows.get(discoveryKey(hit)) ? (
                <ViewerFactsRow
                  title={label?.value ?? summary.label?.value ?? hit.key.id}
                  row={viewerRows.get(discoveryKey(hit))!}
                  question={viewerQuestion}
                  locale={locale}
                />
              ) : null}
              {renderPersonal ? (
                <div data-discovery-personal-row={discoveryKey(hit)} className="ms-4 min-w-0 sm:ms-6">
                  {renderPersonal(hit, label?.value ?? hit.key.id)}
                </div>
              ) : null}
              {contextLists.map(({ key, label: heading, value }) => (
                <div key={key} className="ms-4 min-w-0 text-sm wrap-anywhere sm:ms-6">
                  <p className="font-medium">{heading}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {value.items.map((context) => {
                      const contextLabel = localizedLabel(context.labels, locale).text || context.id;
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
      </ul>
    </>
  );
}
