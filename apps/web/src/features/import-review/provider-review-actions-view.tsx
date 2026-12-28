import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { StatementReferenceGroups } from '../catalogue/statement-reference-groups';
import { ImportBatchItem, ImportBatchList } from './batch-list';
import { candidateIsPublic, publicSlotStatements } from '../../subject/candidates';
import { ImportComparison } from './comparison';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { SubjectRead } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ContentItem, ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@rezics/ui/shadcn/alert-dialog';
import { ReadingDate } from '../pages/reading-date';
import { CandidateValue } from '../pages/scalar-value';
import { pageText } from '../pages/reading-values';
import { pickText } from '@rezics/composition';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import {
  prepareProviderBatch,
  providerRowKey,
  providerRowIsSelectable,
  providerRowAllows,
  providerRowIsConcealed,
  providerScopeKey,
  providerSelectionInScope,
  providerSelectionLimit,
  runProviderBatch,
  type ProviderAttempt,
  type ProviderBatch,
  type ProviderDecision,
  type ProviderDecisionResult,
  type ProviderFailure,
  type ProviderReading,
  type ProviderDecisionRow,
  type ProviderScope,
} from './provider-review-actions';
import { providerAlwaysCurrent, useProviderVisit, type ProviderVisit } from './provider-visit';
import type { ProviderQueuePage, ProviderQueueRead } from './provider-queue';

export type ProviderReviewTransport = {
  confirm: (command: ProviderDecision) => Promise<ProviderDecisionResult>;
  refresh: (batch: ProviderBatch) => Promise<{ queue: ProviderQueueRead; readings: ProviderReading[] }>;
};

export function providerOutcomeText(result: ProviderDecisionResult, locale: string) {
  const o = { locale: locale as never };
  if (result.ok) return result.kind === 'accepted' ? m.provider_accepted({}, o) : m.provider_rejected({}, o);
  const messages: Record<ProviderFailure['reason'], () => string> = {
    stale: () => m.provider_stale({}, o),
    denied: () => m.provider_denied({}, o),
    missing: () => m.provider_missing({}, o),
    'rate-limited': () => m.provider_rate_limited({}, o),
    unavailable: () => m.provider_unavailable({}, o),
    invalid: () => m.provider_invalid({}, o),
    'key-conflict': () => m.provider_key_conflict({}, o),
  };
  return messages[result.reason]();
}

function retryableDecision({ result }: ProviderAttempt) {
  return result && !result.ok && (result.reason === 'unavailable' || result.reason === 'rate-limited');
}

type Statement = SubjectRead['subject']['statements'][string][number];

function citationHost(statement: Statement) {
  for (const reference of statement.references) {
    for (const part of reference.parts) {
      if (part.property.data_type !== 'url' || part.value.type !== 'value' || typeof part.value.content !== 'string')
        continue;
      const text = part.value.content;
      if (!URL.canParse(text)) continue;
      const url = new URL(text);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password)
        return url.hostname;
    }
  }
}

/** The queue and its sealed confirmation share the exact statement and provenance presentation. */
export function ProviderStatement({
  statement,
  comparison,
  row,
  locale,
}: {
  comparison?: boolean;
  statement: Statement;
  row: Pick<ProviderDecisionRow, 'subject' | 'related'>;
  locale: string;
}) {
  const o = { locale: locale as never };
  const exactValue = (snak: (typeof statement.qualifiers)[number]) => (
    <CandidateValue snak={snak} related={row.related} locale={locale} subject={row.subject} />
  );
  const value = (snak: (typeof statement.qualifiers)[number]) =>
    comparison && snak.property.data_type === 'time' && snak.value.type === 'value' ? (
      <ReadingDate value={snak.value.content} locale={locale} />
    ) : (
      exactValue(snak)
    );
  const rank =
    statement.rank === 'preferred'
      ? m.candidate_rank_preferred({}, o)
      : statement.rank === 'deprecated'
        ? m.changes_rank_deprecated({}, o)
        : m.candidate_rank_normal({}, o);
  const host = comparison ? citationHost(statement) : undefined;
  const references = statement.references.length > 0 && (
    <StatementReferenceGroups
      references={statement.references}
      locale={locale}
      label={(id) => pageText(row.related[id]?.labels, locale)}
      value={exactValue}
      emptyGroup={m.value_reference_unavailable({}, o)}
    />
  );
  return (
    <div className="space-y-2">
      <div className={comparison ? 'text-lg font-semibold text-foreground' : 'text-base font-medium text-foreground'}>
        {value(statement)}
      </div>
      {!!statement.qualifiers.length && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">{m.subject_qualifiers({}, o)}</p>
          {statement.qualifiers.map((snak, index) => (
            <p key={index}>
              {pageText(row.related[snak.property.id]?.labels, locale).text || m.candidate_field({}, o)}: {value(snak)}
            </p>
          ))}
        </div>
      )}
      {comparison ? (
        <>
          {statement.rank !== 'normal' && <p className="text-sm font-medium">{rank}</p>}
          {!references && <p className="text-sm text-muted-foreground">{m.authored_no_citations({}, o)}</p>}
          <details className="text-sm">
            <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center text-primary">
              <span className="min-w-0 text-start">
                {references ? m.subject_sources({}, o) : m.subject_details({}, o)}
                {host && (
                  <bdi dir="ltr" className="block text-xs text-muted-foreground wrap-anywhere">
                    {host}
                  </bdi>
                )}
              </span>
            </NativeDisclosureSummary>
            <div className="space-y-2 pb-2">
              {references}
              {references && <p className="font-medium">{m.subject_details({}, o)}</p>}
              <p>
                {m.candidate_rank({}, o)}: {rank}
              </p>
              <ResourceIdentifier full label={m.catalogue_statement_id({}, o)} value={statement.id} locale={locale} />
              {[statement, ...statement.qualifiers].map((snak, index) =>
                snak.property.data_type === 'time' && snak.value.type === 'value' ? (
                  <div key={index}>
                    <p>{pageText(row.related[snak.property.id]?.labels, locale).text || snak.property.id}</p>
                    <code className="select-all text-xs wrap-anywhere">{JSON.stringify(snak.value.content)}</code>
                  </div>
                ) : null,
              )}
            </div>
          </details>
        </>
      ) : (
        <>
          {!!statement.references.length && (
            <details className="text-sm">
              <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center text-primary">
                {m.subject_sources({}, o)}
              </NativeDisclosureSummary>
              {references}
            </details>
          )}
          <details className="min-w-0 text-xs text-muted-foreground">
            <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center">
              {m.candidate_rank({}, o)}: {rank}
            </NativeDisclosureSummary>
            <ResourceIdentifier full label={m.catalogue_statement_id({}, o)} value={statement.id} locale={locale} />
          </details>
        </>
      )}
    </div>
  );
}

function ProviderProvenance({ row, locale }: { row: ProviderDecisionRow; locale: string }) {
  const o = { locale: locale as never };
  const source = row.candidate.source;
  return (
    <details className="text-sm">
      <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center text-primary">
        {m.candidate_provenance({}, o)}
        {source && 'source' in source && (
          <span className="ms-2 text-xs text-muted-foreground">{shortenIdentifier(source.external_id)}</span>
        )}
      </NativeDisclosureSummary>
      {source && 'source' in source && (
        <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{m.prq_source({}, o)}</dt>
            <dd>{source.source}</dd>
          </div>
          <IdentifierDetail label={m.prq_record({}, o)} value={source.external_id} locale={locale} />
          <IdentifierDetail label={m.prq_revision({}, o)} value={source.record_revision} locale={locale} />
          <IdentifierDetail label={m.prq_converter({}, o)} value={source.converter_revision} locale={locale} />
          <IdentifierDetail label={m.source_observation_digest({}, o)} value={source.digest} locale={locale} />
        </dl>
      )}
      <dl className="mt-2 grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-2">
        <IdentifierDetail label={m.draft_preview_subject_id({}, o)} value={row.subject} locale={locale} />
        <IdentifierDetail label={m.prq_suggestion({}, o)} value={row.candidate.id} locale={locale} />
        <IdentifierDetail
          label={m.ctx_reader_property_key({}, o)}
          value={row.candidate.statement.property.id}
          locale={locale}
        />
      </dl>
    </details>
  );
}

function ComparisonSide({ heading, children }: { heading: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="min-w-0 space-y-1 border-t pt-3 wrap-anywhere">
      <h4 id={id} className="text-sm font-medium text-muted-foreground">
        {heading}
      </h4>
      {children}
    </div>
  );
}

function ProviderComparison({
  row,
  locale,
  provenance = true,
}: {
  row: ProviderDecisionRow;
  locale: string;
  provenance?: boolean;
}) {
  const o = { locale: locale as never };
  const reading = row.reading;
  const selected = reading?.ok ? publicSlotStatements(reading.current, row.candidate.statement.property.id) : [];
  return (
    <div className="space-y-2">
      <ImportComparison compact={selected.length === 1 && row.candidate.statement.property.data_type === 'time'}>
        <ComparisonSide heading={m.context_selected_values({}, o)}>
          {!reading?.ok ? (
            <p role="status">{m.prq_comparison_unavailable({}, o)}</p>
          ) : selected.length ? (
            <ul className="space-y-3">
              {selected.map((statement) => (
                <li key={statement.id}>
                  <ProviderStatement comparison statement={statement} row={row} locale={locale} />
                </li>
              ))}
            </ul>
          ) : (
            <p>{m.context_no_values({}, o)}</p>
          )}
        </ComparisonSide>
        <ComparisonSide heading={m.candidate_proposed({}, o)}>
          <ProviderStatement comparison statement={row.candidate.statement} row={row} locale={locale} />
        </ComparisonSide>
      </ImportComparison>
      {provenance && <ProviderProvenance row={row} locale={locale} />}
    </div>
  );
}

/** Selection and sealed action drafts only; the owning queue retains all query and row authority. */
export function ProviderReviewActions({
  page,
  locale,
  transport,
  onRefresh,
  onFinish,
  concealRows = false,
  disabled = false,
  renderDetails,
  renderAccepted,
  currentScope,
  current = providerAlwaysCurrent,
  onCustodyChange,
}: {
  page?: ProviderQueuePage | undefined;
  locale: string;
  transport: ProviderReviewTransport;
  onFinish?: () => void;
  onRefresh: (read: ProviderQueueRead) => void;
  concealRows?: boolean;
  disabled?: boolean;
  renderDetails?: (row: ProviderDecisionRow, locked: boolean) => ReactNode;
  renderAccepted?: (row: ProviderDecisionRow) => ReactNode;
  currentScope?: ProviderScope;
  current?: () => boolean;
  onCustodyChange?: (held: boolean, phase?: 'confirmation' | 'writing' | 'settled') => void;
}) {
  const o = { locale: locale as never };
  const selectedScope = currentScope ?? page?.scope;
  const scope = selectedScope ? providerScopeKey(selectedScope) : '';
  const visit = useProviderVisit(current, scope);
  const enabled = useRef(!disabled);
  if (enabled.current && disabled) visit.retire();
  enabled.current = !disabled;
  const pageAddress = JSON.stringify([
    page?.pageAddress ?? '',
    page?.rows.map((row) => [providerRowKey(row), row.candidate.head, row.operations]),
  ]);
  const [selection, setSelection] = useState<{ scope: string; page: string; ids: string[] }>({
    scope,
    page: pageAddress,
    ids: [],
  });
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const selectionHeading = useRef<HTMLDivElement>(null);
  const resultsId = useId();
  const results = useRef<HTMLDivElement>(null);
  const focusAfterWrite = useRef<{ batch: ProviderBatch; index?: number } | null>(null);
  const retryable = useRef<ProviderAttempt[]>([]);
  const [batch, setBatch] = useState<ProviderBatch>();
  const [confirmation, setConfirmation] = useState<ProviderBatch>();
  useEffect(() => {
    if (!confirmation && !batch) onCustodyChange?.(false);
  }, [confirmation, batch, onCustodyChange]);
  const confirmationOwner = useRef<ProviderBatch | null>(null);
  const batchOwner = useRef<ProviderBatch | null>(null);
  // Sealed presentation and transport stay with the original confirmation, just like native operands.
  const custody = useRef(
    new WeakMap<
      ProviderBatch,
      { visit: ProviderVisit; transport: ProviderReviewTransport; source: string; context: string; status: string }
    >(),
  );
  const [busy, setBusy] = useState(false);
  const [readings, setReadings] = useState<ProviderReading[]>([]);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const running = useRef(false);
  const lastScope = useRef(scope);
  if (selectedScope) lastScope.current = scope;
  // A changed source, Context or status clears checkboxes before the new scope can be acted on.
  if (selection.scope !== scope || selection.page !== pageAddress) setSelection({ scope, page: pageAddress, ids: [] });
  if (confirmation && providerScopeKey(confirmation.scope) !== scope) {
    confirmationOwner.current = null;
    setConfirmation(undefined);
  }
  const selected =
    selection.scope === scope && selection.page === pageAddress ? providerSelectionInScope(selection, scope) : [];
  const visible = page?.rows ?? [];
  const canSelect = (row: ProviderDecisionRow) =>
    page &&
    providerRowIsSelectable(row, page.scope) &&
    (providerRowAllows(row, 'accept') || providerRowAllows(row, 'reject'));
  function concealed(row: ProviderDecisionRow) {
    return (
      concealRows ||
      providerRowIsConcealed(row) ||
      page?.rows.some((current) => current.subject === row.subject && providerRowIsConcealed(current)) ||
      batch?.attempts.some(
        (attempt) =>
          providerRowKey(attempt.row) === providerRowKey(row) &&
          attempt.result &&
          !attempt.result.ok &&
          (attempt.result.reason === 'denied' || attempt.result.reason === 'missing'),
      ) ||
      readings.some(
        (entry) =>
          entry.subject === row.subject &&
          !entry.result.ok &&
          (entry.result.reason === 'denied' || entry.result.reason === 'missing'),
      )
    );
  }
  const hasChoices = visible.some((row) => !concealed(row) && canSelect(row));
  if (
    confirmation &&
    (!page ||
      concealRows ||
      confirmation.attempts.some(
        ({ row }) =>
          concealed(row) ||
          !visible.some(
            (current) =>
              providerRowKey(current) === providerRowKey(row) &&
              current.candidate.head === row.candidate.head &&
              providerRowAllows(current, confirmation.attempts[0]!.command.operation) &&
              !concealed(current),
          ),
      ))
  ) {
    confirmationOwner.current = null;
    setConfirmation(undefined);
  }
  const sameScope = !batch || providerScopeKey(batch.scope) === lastScope.current;
  const attempted = batch?.attempts.some((attempt) => attempt.result);
  const outcomes =
    batch?.attempts.map((attempt, index) => {
      const reading = readings.find((entry) => entry.subject === attempt.row.subject)?.result;
      const rowConcealed = concealed(attempt.row);
      const unknown = attempt.result && !attempt.result.ok && attempt.result.reason === 'unavailable';
      return { attempt, reading, rowConcealed, index, unknown };
    }) ?? [];
  // A failed read needs attention even when the decision succeeded. It cannot expand the retry set.
  const unresolved = outcomes.filter(({ attempt }) => attempt.result && !attempt.result.ok);
  const uncertain = unresolved.some(({ unknown }) => unknown);
  const resultRows = attentionOnly
    ? outcomes.filter(({ attempt, reading, rowConcealed }) => rowConcealed || !attempt.result?.ok || !reading?.ok)
    : outcomes;
  const ownsBatch = !!batch && sameScope && custody.current.get(batch)?.visit === visit;
  retryable.current =
    ownsBatch && !busy && !disabled
      ? unresolved.flatMap(({ attempt, rowConcealed }) =>
          !rowConcealed && retryableDecision(attempt) ? [attempt] : [],
        )
      : [];

  function focusResult(index?: number) {
    if (!visit.live() || !results.current || !batch || batchOwner.current !== batch) return;
    const row = index === undefined ? null : results.current.querySelector<HTMLElement>(`[data-decision="${index}"]`);
    const target = row ?? results.current.querySelector<HTMLElement>('[data-decision-heading]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
  }
  useEffect(() => {
    const pending = focusAfterWrite.current;
    if (busy || !pending || pending.batch !== batch || !ownsBatch) return;
    focusAfterWrite.current = null;
    focusResult(pending.index);
  }, [batch, busy, ownsBatch]);
  const locked = disabled || busy || !!batch || !!confirmation;

  function destination(row: ProviderDecisionRow) {
    return row.href.startsWith('/') && !row.href.startsWith('//') && !row.href.includes('\\') ? row.href : undefined;
  }

  function review(operation: ProviderDecision['operation']) {
    if (!visit.live() || !enabled.current || !page || locked) return;
    const next = prepareProviderBatch(page.scope, visible, selected, operation, undefined, page.session);
    if (next) {
      custody.current.set(next, {
        visit,
        transport,
        source: page.sourceLabel,
        context: page.contextLabel,
        status: page.statusLabel,
      });
      confirmationOwner.current = next;
      onCustodyChange?.(true, 'confirmation');
      setConfirmation(next);
    }
  }

  async function refresh(current: ProviderBatch, insideExecution = false) {
    if (!visit.live() || !enabled.current || batchOwner.current !== current || (!insideExecution && running.current))
      return;
    if (!insideExecution) {
      focusAfterWrite.current = { batch: current };
      running.current = true;
      setBusy(true);
    }
    setReadings((previous) =>
      previous.map((entry) => (entry.result.ok ? { ...entry, result: { ok: false, reason: 'unavailable' } } : entry)),
    );
    try {
      const original = custody.current.get(current);
      if (!original || original.visit !== visit || !visit.live()) return;
      const next = await original.transport.refresh(current);
      if (!visit.live()) return;
      setReadings(next.readings);
      setRefreshFailed(!next.queue.ok);
      // An older decision must not navigate the owning queue back after a scope change.
      if (providerScopeKey(current.scope) === lastScope.current) onRefresh(next.queue);
    } catch {
      if (!visit.live()) return;
      setRefreshFailed(true);
      if (providerScopeKey(current.scope) === lastScope.current) onRefresh({ ok: false, reason: 'unavailable' });
    } finally {
      if (visit.live() && !insideExecution) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  async function execute(current: ProviderBatch, retry?: ProviderAttempt) {
    if (!visit.live() || !enabled.current || running.current) return;
    if (retry && (!retryable.current.includes(retry) || !current.attempts.includes(retry))) return;
    if (
      current.attempts.some((attempt) => attempt.result)
        ? batchOwner.current !== current
        : confirmationOwner.current !== current
    )
      return;
    const original = custody.current.get(current);
    if (!original || original.visit !== visit) return;
    confirmationOwner.current = null;
    batchOwner.current = current;
    running.current = true;
    onCustodyChange?.(true, 'writing');
    setBusy(true);
    setConfirmation(undefined);
    setSelection({ scope, page: pageAddress, ids: [] });
    setBatch(current);
    try {
      // A single retry runs the original sealed attempt. Read back the entire batch in its original order.
      const outcome = await runProviderBatch(retry ? { ...current, attempts: [retry] } : current, (command) => {
        visit.assert();
        if (!enabled.current) throw new Error('Provider write authority retired');
        return original.transport.confirm(command);
      });
      if (!visit.live()) return;
      const next = retry
        ? {
            ...current,
            attempts: current.attempts.map((attempt) => (attempt === retry ? outcome.attempts[0]! : attempt)),
          }
        : outcome;
      custody.current.set(next, original);
      batchOwner.current = next;
      focusAfterWrite.current = retry ? { batch: next, index: current.attempts.indexOf(retry) } : { batch: next };
      setBatch(next);
      await refresh(next, true);
    } finally {
      if (visit.live()) {
        setBusy(false);
        running.current = false;
        onCustodyChange?.(true, 'settled');
      }
    }
  }

  if (!visit.live()) return null;
  const selectionControls = hasChoices && (visible.length > 1 || selected.length > 0) && (
    <div
      ref={selectionHeading}
      role="group"
      tabIndex={-1}
      className="flex min-w-0 scroll-mt-24 scroll-mb-24 flex-wrap items-center gap-2 border-y py-3 focus-visible:outline-2 focus-visible:outline-ring"
      aria-label={m.provider_selection({}, o)}
    >
      <p role="status" className="me-auto text-sm font-medium">
        {m.provider_selected_count({ count: selected.length }, o)}
      </p>
      {(selected.length > 0 || locked) && (
        <>
          <Button
            className="ui-control"
            variant="outline"
            disabled={
              locked ||
              !selected.length ||
              visible.some((row) => selected.includes(providerRowKey(row)) && !providerRowAllows(row, 'accept'))
            }
            onClick={() => review('accept')}
          >
            {m.candidate_accept({}, o)}
          </Button>
          <Button
            className="ui-control"
            variant="outline"
            disabled={
              locked ||
              !selected.length ||
              visible.some((row) => selected.includes(providerRowKey(row)) && !providerRowAllows(row, 'reject'))
            }
            onClick={() => review('reject')}
          >
            {m.candidate_reject({}, o)}
          </Button>
          <Button
            className="ui-control"
            variant="ghost"
            disabled={locked || !selected.length}
            onClick={() => {
              if (!visit.live()) return;
              (visible.length === 1
                ? results.current?.querySelector<HTMLElement>('[role="checkbox"]')
                : selectionHeading.current
              )?.focus();
              setSelection({ scope, page: pageAddress, ids: [] });
            }}
          >
            {m.provider_clear({}, o)}
          </Button>
        </>
      )}
      {selected.length > 0 && visible.length > 1 && (
        <p className="min-w-0 text-sm text-muted-foreground">
          {m.provider_visible_only({ limit: providerSelectionLimit }, o)}
        </p>
      )}
    </div>
  );
  return (
    <div
      ref={results}
      className="min-w-0 space-y-3 wrap-anywhere"
      onClickCapture={(event) => {
        if (!visit.live()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {page && !batch && visible.length > 0 && !concealRows && (
        <>
          {visible.length > 1 && selectionControls}
          <ul className="min-w-0 divide-y">
            {visible.map((row, index) => {
              const key = providerRowKey(row);
              const checked = selected.includes(key);
              const returned =
                page?.returnCandidate?.subject === row.subject &&
                page.returnCandidate.candidate === row.candidate.id &&
                page.returnCandidate.property === row.candidate.statement.property.id;
              if (concealed(row))
                return (
                  <ContentItem
                    key={key}
                    title={<span role="status">{m.provider_missing({}, o)}</span>}
                    headingLevel={3}
                  />
                );
              const href = destination(row);
              return (
                <ContentItem
                  key={key}
                  className={
                    returned
                      ? 'scroll-mt-24 py-5 ring-2 ring-primary ring-offset-2 ring-offset-background'
                      : checked
                        ? 'bg-muted/50 py-5'
                        : 'py-5'
                  }
                  aria-current={returned ? 'location' : undefined}
                  headingLevel={3}
                  title={row.label}
                  {...(href ? { href } : {})}
                  context={row.propertyLabel}
                  metadata={
                    <div className="w-full min-w-0 text-sm text-foreground">
                      <ProviderComparison row={row} locale={locale} />
                    </div>
                  }
                  railPlacement="below"
                  actions={
                    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-4">
                      <Field className="w-auto min-w-0">
                        <FieldLabel className="min-w-0 cursor-pointer whitespace-normal wrap-anywhere">
                          <span className="flex min-h-11 min-w-0 items-center gap-2">
                            <Checkbox
                              checked={checked}
                              disabled={
                                locked || !canSelect(row) || (!checked && selected.length >= providerSelectionLimit)
                              }
                              onCheckedChange={(value) => {
                                if (!visit.live() || !enabled.current || locked) return;
                                if (value && visible.length === 1)
                                  requestAnimationFrame(() => {
                                    if (visit.live()) selectionHeading.current?.scrollIntoView?.({ block: 'nearest' });
                                  });
                                setSelection((previous) => {
                                  const ids = providerSelectionInScope(previous, scope);
                                  if (value && !ids.includes(key) && ids.length >= providerSelectionLimit)
                                    return previous;
                                  return {
                                    scope,
                                    page: pageAddress,
                                    ids: value ? [...new Set([...ids, key])] : ids.filter((id) => id !== key),
                                  };
                                });
                              }}
                            />
                            <span className="min-w-0">
                              {m.favorites_batch_select({ number: index + 1 }, o)}
                              <span className="sr-only">
                                {' '}
                                · {row.label} · {row.propertyLabel}
                              </span>
                            </span>
                          </span>
                        </FieldLabel>
                      </Field>
                      {checked && !locked && hasChoices && visible.length > 1 && (
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          onClick={() => {
                            if (visit.live()) selectionHeading.current?.focus();
                          }}
                        >
                          {m.rw_editions_review_selection({}, o)}
                        </Button>
                      )}
                      {renderDetails?.(row, locked || selected.length > 0)}
                    </div>
                  }
                />
              );
            })}
          </ul>
          {visible.length === 1 && selectionControls}
        </>
      )}
      <AlertDialog
        open={!!confirmation && providerScopeKey(confirmation.scope) === scope}
        onOpenChange={(open) => {
          if (visit.live() && !open) {
            confirmationOwner.current = null;
            setConfirmation(undefined);
            if (!batch) onCustodyChange?.(false);
          }
        }}
      >
        <AlertDialogContent
          initialFocus={() => (visit.live() ? (confirmationHeading.current ?? true) : false)}
          finalFocus={() => (visit.live() ? true : false)}
          className="max-h-[92dvh] gap-4 overflow-y-auto wrap-anywhere data-[size=default]:max-w-[calc(100%-1.5rem)] data-[size=default]:sm:max-w-2xl"
        >
          <AlertDialogHeader className="justify-items-start text-start">
            <AlertDialogTitle
              render={<h2 ref={confirmationHeading} tabIndex={-1} />}
              className="text-lg font-medium outline-none"
            >
              {confirmation?.attempts[0]?.command.operation === 'reject'
                ? m.provider_confirm_reject({}, o)
                : m.provider_confirm_accept({}, o)}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.provider_confirm_description({ count: confirmation?.attempts.length ?? 0 }, o)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm">
            {confirmation && custody.current.get(confirmation)?.source} ·{' '}
            {confirmation && custody.current.get(confirmation)?.context} ·{' '}
            {confirmation && custody.current.get(confirmation)?.status}
          </p>
          <ImportBatchList>
            {confirmation?.attempts.map(({ row, command }, index) => (
              <ImportBatchItem key={command.key} title={row.label}>
                <p className="text-sm text-muted-foreground">
                  {m.rwdecisionretry_number({ number: index + 1 }, o)} · {row.propertyLabel}
                </p>
                <ProviderComparison row={row} locale={locale} />
              </ImportBatchItem>
            ))}
          </ImportBatchList>
          <AlertDialogFooter>
            <Button
              className="ui-control"
              variant="outline"
              onClick={() => {
                if (visit.live()) {
                  confirmationOwner.current = null;
                  setConfirmation(undefined);
                  if (!batch) onCustodyChange?.(false);
                }
              }}
            >
              {m.provider_cancel({}, o)}
            </Button>
            <Button
              className="ui-control"
              variant={confirmation?.attempts[0]?.command.operation === 'reject' ? 'destructive' : 'default'}
              disabled={disabled || busy || !confirmation || providerScopeKey(confirmation.scope) !== scope}
              onClick={() => {
                if (visit.live() && confirmation) void execute(confirmation);
              }}
            >
              {confirmation?.attempts[0]?.command.operation === 'reject'
                ? m.provider_confirm_reject({}, o)
                : m.provider_confirm_accept({}, o)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {batch && (
        <ContentItemFrame
          as="div"
          role="region"
          className="space-y-3 py-4 sm:px-4 [&_[data-decision]]:scroll-mt-24 [&_[data-decision]]:focus-visible:outline-2 [&_[data-decision]]:focus-visible:outline-ring"
          aria-label={m.provider_results({}, o)}
          aria-busy={busy}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ContentItemHeading
              data-decision-heading=""
              tabIndex={-1}
              level={2}
              className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
            >
              {m.provider_results({}, o)}
            </ContentItemHeading>
            {batch.attempts.length > 1 && (
              <Button
                className="ui-control"
                variant="outline"
                aria-pressed={attentionOnly}
                onClick={() => {
                  if (visit.live()) setAttentionOnly((previous) => !previous);
                }}
              >
                {m.provider_attention_only({}, o)}
              </Button>
            )}
          </div>
          <p className="text-sm">
            {custody.current.get(batch)?.source} · {custody.current.get(batch)?.context}
          </p>
          {!sameScope && <p>{m.provider_scope_changed({}, o)}</p>}
          {busy && <p role="status">{m.provider_working({}, o)}</p>}
          {!busy && batch.attempts.length > 1 && unresolved.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="font-medium">{m.rwdecisionretry_unresolved({}, o)}</span>
              {unresolved.map(({ index, unknown }) => (
                <span key={index} className="inline-flex min-w-0 flex-wrap items-center gap-x-1">
                  <Button
                    type="button"
                    variant="link"
                    className="ui-control px-1"
                    aria-describedby={`${resultsId}-title-${index} ${resultsId}-decision-${index}`}
                    onClick={() => focusResult(index)}
                  >
                    {m.rwdecisionretry_number({ number: index + 1 }, o)}
                  </Button>
                  {unknown && <span className="font-medium">{m.rwdecisionretry_unknown({}, o)}</span>}
                </span>
              ))}
            </div>
          )}
          {!resultRows.length && <p role="status">{m.provider_attention_empty({}, o)}</p>}
          <ImportBatchList aria-live="polite">
            {resultRows.map(({ attempt, reading, rowConcealed, index, unknown }) => {
              const missingOutcome = attempt.result && !attempt.result.ok && attempt.result.reason === 'missing';
              const nowSelected =
                reading?.ok &&
                candidateIsPublic(
                  reading.current,
                  attempt.row.candidate.statement.property.id,
                  attempt.row.candidate.id,
                );
              const title = rowConcealed ? m.provider_missing({}, o) : attempt.row.label;
              const number = m.rwdecisionretry_number({ number: index + 1 }, o);
              const description = `${resultsId}-decision-${index}`;
              return (
                <ImportBatchItem
                  key={attempt.command.key}
                  tabIndex={-1}
                  data-decision={index}
                  aria-label={number}
                  aria-describedby={`${resultsId}-title-${index} ${description}`}
                  title={
                    <span
                      id={`${resultsId}-title-${index}`}
                      role={rowConcealed && missingOutcome ? 'status' : undefined}
                    >
                      {title}
                    </span>
                  }
                >
                  <div id={description} className="space-y-1">
                    <p className="text-sm text-muted-foreground">
                      {number}
                      {!rowConcealed && (
                        <>
                          {' · '}
                          {attempt.row.propertyLabel} ·{' '}
                          {attempt.command.operation === 'reject'
                            ? m.candidate_reject({}, o)
                            : m.candidate_accept({}, o)}
                        </>
                      )}
                    </p>
                    {!(rowConcealed && missingOutcome) && (
                      <p className={attempt.result?.ok ? 'text-sm' : 'font-medium'}>
                        {unknown
                          ? m.prq_uncertain({}, o)
                          : attempt.result
                            ? providerOutcomeText(attempt.result, locale)
                            : m.provider_working({}, o)}
                      </p>
                    )}
                  </div>
                  {!rowConcealed && !busy && (
                    <div className="space-y-3">
                      {reading?.ok ? (
                        <>
                          <p className="text-sm font-medium">
                            {(nowSelected ? m.prq_in_selection : m.prq_outside_selection)(
                              { context: custody.current.get(batch)!.context },
                              o,
                            )}
                          </p>
                          <ProviderComparison
                            provenance={false}
                            row={{
                              ...attempt.row,
                              reading,
                              related: { ...attempt.row.related, ...reading.current.related },
                            }}
                            locale={locale}
                          />
                          <div className="flex flex-wrap gap-x-5">
                            <a
                              className="inline-flex ui-touch-target min-h-9 items-center underline underline-offset-4"
                              href={
                                subjectHref(
                                  {
                                    id: reading.current.subject.id,
                                    label: pickText(reading.current.subject.labels, locale).text,
                                  },
                                  locale,
                                ).href
                              }
                            >
                              {m.prq_subject({}, o)}
                            </a>
                            {ownsBatch &&
                              !unresolved.length &&
                              attempt.result?.ok &&
                              attempt.result.kind === 'accepted' &&
                              !nowSelected &&
                              renderAccepted?.(attempt.row)}
                          </div>
                        </>
                      ) : (
                        <>
                          <p role="status" className="text-sm font-medium">
                            {m.provider_reading_failed({}, o)}
                          </p>
                          <ComparisonSide heading={m.candidate_proposed({}, o)}>
                            <ProviderStatement
                              comparison
                              statement={attempt.row.candidate.statement}
                              row={attempt.row}
                              locale={locale}
                            />
                          </ComparisonSide>
                        </>
                      )}
                    </div>
                  )}
                  {!rowConcealed && <ProviderProvenance row={attempt.row} locale={locale} />}
                  {batch.attempts.length > 1 && !busy && (unresolved.length > 0 || !reading?.ok) && (
                    <div className="flex flex-wrap gap-2">
                      {retryable.current.includes(attempt) && (
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          aria-describedby={description}
                          onClick={() => void execute(batch, attempt)}
                        >
                          {m.rwdecisionretry_retry({ number: index + 1 }, o)}
                        </Button>
                      )}
                      <Button className="ui-control" type="button" variant="ghost" onClick={() => focusResult()}>
                        {m.rwdecisionretry_back({}, o)}
                      </Button>
                    </div>
                  )}
                </ImportBatchItem>
              );
            })}
          </ImportBatchList>
          {refreshFailed && <p role="alert">{m.provider_refresh_failed({}, o)}</p>}
          {unresolved.length > 0 && (
            <p className="text-sm" id={`${resultsId}-retry`}>
              {m.rwdecisionretry_included(
                { numbers: new Intl.ListFormat(locale).format(unresolved.map(({ index }) => String(index + 1))) },
                o,
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {attempted && unresolved.length > 0 && (
              <Button
                className="ui-control"
                variant="outline"
                aria-describedby={`${resultsId}-retry`}
                disabled={disabled || busy || !ownsBatch}
                onClick={() => void execute(batch)}
              >
                {m.provider_retry_failed({}, o)}
              </Button>
            )}
            {attempted && (
              <Button
                className="ui-control"
                variant="outline"
                disabled={disabled || busy || !ownsBatch}
                onClick={() => void refresh(batch)}
              >
                {m.provider_refresh({}, o)}
              </Button>
            )}
            {attempted && !uncertain && (
              <Button
                className="ui-control"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (!visit.live()) return;
                  batchOwner.current = null;
                  onCustodyChange?.(false);
                  setBatch(undefined);
                  setReadings([]);
                  setAttentionOnly(false);
                  requestAnimationFrame(() => {
                    if (!visit.live()) return;
                    if (onFinish) onFinish();
                    else selectionHeading.current?.focus();
                  });
                }}
              >
                {m.provider_finish({}, o)}
              </Button>
            )}
          </div>
        </ContentItemFrame>
      )}
    </div>
  );
}
