import { SubjectDestination } from '../subject-destination';
import { PreviewScope } from '../../threads/subject-boards/preview-scope';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { ArchiveIntake } from '../private-export/archive-intake';
import { TransferSteps } from '../transfer-steps';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportFileField } from '../../features/import-review/file-field';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useArchiveRouteLifetime } from '../recovery-lifetime';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { ArchiveEntryRecoveryJourney, supportedRecoverySection } from './controller';

import { browserArchiveRecoveryPort } from './port';

import { archiveFileFromCustody, bindArchiveCustodyOwner, completedArchiveFor } from '../private-export/custody';
import { ArchiveRecoveryDestinations } from '../private-export/destinations';
import { PassageNotebookRestore } from '../passage-notebook/controls';

import { EvidenceDetails } from '../archive-progress-recovery/review';
import {
  ArchiveRecordSummary,
  ArchiveFieldComparison,
  ReceiptFields,
  ArchiveChoiceSummary,
  ArchiveNativeReviewSummary,
  ArchiveCurrentFacts,
  sectionLabel,
  statusLabel,
  recordTitle,
} from './presentation';
import { ArchiveEntryRecordLayout, ArchiveEntryWorkspace } from './entry-workspace';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { ArchiveReviewItem, ArchiveRow } from './native';
import { recoverySelectionLimit } from './selection';
import { TransferPreview } from './transfer-preview';
import type { RecoveryBinding } from './visit';

const control = 'ui-control';
const uuidPattern = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const uuid = new RegExp('^' + uuidPattern + '$');
type RecoveryArea = 'records' | 'review' | 'results';
type FocusIntent = {
  token: number;
  area: RecoveryArea;
  trigger: HTMLElement;
  activeBefore: Element | null;
  ready: boolean;
};

/** Every callback consults the current query cache and address, including before React effects run. */
export function ArchiveEntryRecoveryPage() {
  const scope = useArchiveRouteLifetime();
  const notebookVisit = useMemo(() => ({ scope, key: crypto.randomUUID() }), [scope]);
  const [failed, setFailed] = useState<typeof scope | null>(null);
  const [connectionAttempt, retry] = useState(0);
  const [owned, setJourney] = useState<{ scope: typeof scope; journey: ArchiveEntryRecoveryJourney } | null>(null);
  const journey = owned?.scope === scope ? owned.journey : null;
  useEffect(() => {
    if (!scope.subject || !scope.csrfToken || !scope.current()) return;
    let active = true;
    let mounted: ArchiveEntryRecoveryJourney | undefined;
    const binding: RecoveryBinding = {
      viewer: scope.subject,
      credentialEpoch: scope.csrfToken,
      csrfEpoch: scope.csrfToken,
      admission: crypto.randomUUID(),
      source: 'native-archive-upload',
      route: scope.address,
      locale: scope.locale,
      exposure: crypto.randomUUID(),
    };
    const current = () => (active && scope.current() ? binding : null);
    const stop = scope.onRetire(() => mounted?.retire());
    void browserArchiveRecoveryPort({ expectedReader: scope.subject, expectedCredential: scope.csrfToken }).then(
      (port) => {
        if (!current()) return;
        mounted = new ArchiveEntryRecoveryJourney(port, current, Date.now() + 7 * 86_400_000);
        setJourney({ scope, journey: mounted });
      },
      () => {
        if (current()) setFailed(scope);
      },
    );
    return () => {
      active = false;
      stop();
      mounted?.retire();
    };
  }, [scope, connectionAttempt]);
  const current = scope.current();
  const passageNotebook = current ? (
    <PassageNotebookRestore key={notebookVisit.key} scope={notebookVisit.scope} />
  ) : null;
  if (current && failed === scope)
    return (
      <div className="space-y-4 p-6">
        <PageHeading>{m.library_archive_title()}</PageHeading>
        <p role="status">{m.library_archive_unavailable()}</p>
        <Button
          className="ui-control"
          variant="outline"
          onClick={() => {
            setFailed(null);
            retry((attempt) => attempt + 1);
          }}
        >
          {m.library_progress_retry()}
        </Button>
        {passageNotebook}
      </div>
    );
  return <ArchiveEntryRecoveryView journey={current ? journey : null} passageNotebook={passageNotebook} />;
}

export function ArchiveEntryRecoveryView({
  journey,
  passageNotebook,
}: {
  journey: ArchiveEntryRecoveryJourney | null;
  passageNotebook?: ReactNode;
}) {
  const [, render] = useState(0);
  const workspace = useRef<HTMLElement>(null);
  const pruneHelpId = useId();
  const cancelHelpId = useId();
  const focusSequence = useRef(0);
  const [confirmation, setConfirmation] = useState<unknown>(null);
  const [focusIntent, setFocusIntent] = useState<FocusIntent | null>(null);
  const [opened, setOpened] = useState<{
    uploadId: string | undefined;
    reviewStamp: string;
    resultsGeneration: number;
    area: 'records' | 'review' | 'results';
  } | null>(null);
  useEffect(() => journey?.subscribe(() => render((value) => value + 1)), [journey]);
  const snapshot = journey?.snapshot();
  const state = snapshot?.state;
  const review = state?.review;
  useEffect(() => {
    if (state?.upload || state?.results) return;
    setOpened(null);
    setConfirmation(null);
    setFocusIntent(null);
  }, [state?.upload, state?.results]);
  const displayedRows = new Map<number, ArchiveRow>(state?.page?.rows.map((row) => [row.ordinal, row]) ?? []);
  const locatedTitle = (item: ArchiveReviewItem | undefined) =>
    item?.kind === 'annotation' &&
    item.subjectId === snapshot?.located?.subjectId &&
    item.incarnationId === snapshot.located.incarnationId
      ? snapshot.located.title
      : undefined;
  const reviewCurrent = snapshot?.reviewCurrent === true;
  const confirmed = !!review && reviewCurrent && confirmation === review;
  const phase = state?.phase ?? 'idle';
  const locked = ['applying', 'uncertain', 'recoverable', 'cancelling'].includes(phase);
  const terminal = ['cancelled', 'expired'].includes(phase);
  const busy = snapshot?.busy ?? false;
  useLoadingFeedback(busy);
  const previewBusy = busy || phase === 'cancelling';
  const uploadReady = snapshot?.canUpload === true;
  const hasUpload = !!state?.upload;
  const selectedCount = snapshot?.selectedCount ?? 0;
  const inspectionOnly = snapshot?.inspectionOnly ?? [];
  const selectedOrdinals = new Set([
    ...(state?.choices.map(({ ordinal }) => ordinal) ?? []),
    ...inspectionOnly.map(({ ordinal }) => ordinal),
  ]);
  const selectionBlocked = (ordinal: number) =>
    busy || locked || (selectedCount >= recoverySelectionLimit && !selectedOrdinals.has(ordinal));
  // Disclosure follows native evidence; it owns no selection, confirmation or command lifecycle.
  const uploadId = state?.upload?.id;
  const reviewStamp =
    review?.body.items.map(({ ordinal, reviewRevision }) => `${ordinal}:${reviewRevision}`).join(',') ?? '';
  const resultsGeneration = state?.resultsNavigation.generation ?? 0;
  const area = terminal
    ? 'results'
    : opened && opened.uploadId === uploadId
      ? review && phase === 'reviewed' && opened.reviewStamp !== reviewStamp
        ? 'review'
        : state?.results && opened.resultsGeneration !== resultsGeneration
          ? 'results'
          : opened.area
      : phase === 'reviewed'
        ? 'review'
        : state?.results
          ? 'results'
          : locked
            ? 'review'
            : 'records';
  const beginFocusIntent = (targetArea: RecoveryArea, trigger: HTMLElement, ready = true) => {
    const intent: FocusIntent = {
      token: ++focusSequence.current,
      area: targetArea,
      trigger,
      activeBefore: document.activeElement,
      ready,
    };
    setFocusIntent(intent);
    return intent;
  };
  const showArea = (targetArea: RecoveryArea, trigger: HTMLElement) => {
    setOpened({ uploadId, reviewStamp, resultsGeneration, area: targetArea });
    beginFocusIntent(targetArea, trigger);
  };
  useEffect(() => {
    if (!focusIntent?.ready) return;
    const clearIntent = () => setFocusIntent((current) => (current?.token === focusIntent.token ? null : current));
    const retry = focusIntent.trigger.hasAttribute('data-archive-apply')
      ? workspace.current?.querySelector<HTMLElement>('[data-archive-retry]')
      : null;
    if (!retry && area !== focusIntent.area) {
      clearIntent();
      return;
    }
    const active = document.activeElement;
    const focusReturnedToBody = focusIntent.activeBefore === focusIntent.trigger && active === document.body;
    if (active !== focusIntent.trigger && active !== focusIntent.activeBefore && !focusReturnedToBody) {
      clearIntent();
      return;
    }
    const targetId =
      focusIntent.area === 'records'
        ? 'archive-rows-heading'
        : focusIntent.area === 'review'
          ? 'archive-selected-heading'
          : 'archive-results-heading';
    const target = retry ?? workspace.current?.querySelector<HTMLElement>(`#${targetId}`);
    const recover = () => {
      const candidates = [
        focusIntent.trigger,
        ...Array.from(workspace.current?.querySelectorAll<HTMLElement>('[data-archive-focus-trigger]') ?? []),
      ];
      const trigger = candidates.find(
        (candidate) => candidate.isConnected && !candidate.closest('[hidden]') && !candidate.matches(':disabled'),
      );
      if (trigger) trigger.focus();
    };
    if (target?.isConnected && !target.closest('[hidden]')) {
      target.focus();
      if (document.activeElement !== target) recover();
    } else recover();
    clearIntent();
  }, [area, focusIntent]);
  const live = state !== null && journey !== null;
  const owner = journey?.visit.viewer ?? null;
  if (owner) bindArchiveCustodyOwner(owner);
  const completed = owner ? completedArchiveFor(owner) : null;
  const act = (action: Promise<void>, onSettled?: () => void) => {
    void action;
    if (onSettled) void action.then(onSettled, onSettled);
  };
  const actWithFocus = (targetArea: RecoveryArea, trigger: HTMLElement, action: Promise<void>) => {
    const intent = beginFocusIntent(targetArea, trigger, false);
    act(action, () =>
      setFocusIntent((current) => (current?.token === intent.token ? { ...current, ready: true } : current)),
    );
  };

  // Browsing a different area never advances the received checkpoint or resolves a pending command.
  function checkpoint() {
    if (!state?.upload || terminal || locked || busy) return null;
    if (phase === 'complete') return m.rwimportsteps_complete();
    if (reviewCurrent) return m.rwimportsteps_reviewed();
    if (snapshot?.canReview) return m.rwimportsteps_checked();
    if (phase === 'stale' || phase === 'failed') return m.rwimportsteps_recheck();
    return selectedCount && !snapshot?.preflight ? m.rwimportsteps_selected() : m.rwimportsteps_uploaded();
  }
  const operation = (
    <section aria-label={m.library_archive_entry_cancel()} className="space-y-3 border-t border-border pt-4">
      {locked ? (
        <>
          <p role="status" id="archive-attempt-state">
            {snapshot?.retryOriginal ? m.rwimportsteps_apply_unknown() : statusLabel(phase)}
          </p>
          {phase === 'cancelling' && snapshot?.retryOriginal ? <p>{statusLabel(phase)}</p> : null}
          {review ? <EvidenceDetails value={review.body} title={m.library_archive_progress_exact()} /> : null}
          {snapshot?.retryOriginal ? (
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={busy}
              data-archive-focus-trigger="true"
              data-archive-retry=""
              data-archive-apply=""
              aria-describedby="archive-attempt-state"
              onClick={(event) => actWithFocus('results', event.currentTarget, journey!.apply())}
            >
              {m.library_archive_recovery_retry_original()}
            </Button>
          ) : null}
        </>
      ) : null}
      <p id={cancelHelpId}>{m.library_archive_entry_cancel_help()}</p>
      <Button
        type="button"
        variant="outline"
        className={control}
        disabled={phase === 'cancelling' && busy}
        aria-describedby={cancelHelpId}
        onClick={() => act(journey!.cancel())}
      >
        {phase === 'cancelling' && !busy ? m.library_retry_cancellation() : m.library_archive_entry_cancel()}
      </Button>
    </section>
  );

  const header = (
    <>
      <PageHeading>{m.library_archive_title()}</PageHeading>
      {snapshot?.archiveName ? (
        <bdi className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{snapshot.archiveName}</bdi>
      ) : null}
      {!hasUpload && !state?.results && !snapshot?.uploadUncertain ? (
        <div className="max-w-prose space-y-1 text-sm text-muted-foreground">
          <p>{m.library_archive_entry_scope()}</p>
          <p>{m.rwimportsteps_visit()}</p>
        </div>
      ) : null}
    </>
  );
  const areaNavigation =
    !hasUpload && !state?.results ? (
      <TransferSteps
        title={m.library_archive_steps()}
        current={0}
        labels={[
          m.library_archive_upload_step(),
          m.library_archive_entry_map_step(),
          m.library_archive_review_step(),
          m.library_archive_results_step(),
        ]}
      />
    ) : (
      <nav aria-label={m.library_archive_steps()}>
        <ol className="grid grid-cols-2 items-stretch gap-2 text-sm sm:flex sm:flex-wrap">
          <li className="flex min-w-0 items-center px-3 text-muted-foreground">1. {m.library_archive_upload_step()}</li>
          {(
            [
              ['records', m.library_archive_entry_map_step(), 'archive-rows', !hasUpload || terminal],
              ['review', m.library_archive_review_step(), 'archive-selected', !hasUpload || terminal],
              ['results', m.library_archive_results_step(), 'archive-results', !hasUpload && !state?.results],
            ] as const
          ).map(([target, label, id, disabled], index) => (
            <li key={target} className="min-w-0">
              <Button
                type="button"
                variant="outline"
                className={control + ' w-full aria-[current=step]:border-foreground sm:w-auto'}
                data-archive-focus-trigger="true"
                aria-current={(hasUpload || state?.results) && area === target ? 'step' : undefined}
                aria-controls={disabled ? undefined : id}
                disabled={disabled}
                onClick={(event) => showArea(target, event.currentTarget)}
              >
                {index + 2}. {label}
              </Button>
            </li>
          ))}
        </ol>
      </nav>
    );
  const pageFailed = !!state?.pageNavigation.staged?.failed && !terminal && phase !== 'cancelling';
  const resultsFailed = !!state?.resultsNavigation.staged?.failed && phase !== 'expired';
  const progress = checkpoint();
  const statusContent = (
    <>
      <div role="status" aria-live="polite" className="space-y-1 empty:hidden">
        {progress ? <p className="font-medium">{progress}</p> : null}
        {!live ? <p>{m.library_archive_entry_preparing()}</p> : null}
        {busy ? <p>{m.library_archive_entry_working()}</p> : null}
        {!busy && snapshot?.uploadUncertain ? <p>{m.rwimportsteps_upload_unknown()}</p> : null}
        {!busy && pageFailed ? <p>{m.rwimportsteps_read_failed({ step: 2 })}</p> : null}
        {!busy && resultsFailed ? <p>{m.rwimportsteps_read_failed({ step: 4 })}</p> : null}
        {terminal && snapshot?.notice !== phase ? <p>{statusLabel(phase)}</p> : null}
        {snapshot?.notice &&
        !(progress && snapshot.notice === 'ready') &&
        !snapshot.uploadUncertain &&
        !['file_read_failed', 'file_too_large'].includes(snapshot.notice) &&
        !(snapshot.notice === 'uncertain' && (locked || pageFailed || resultsFailed)) ? (
          <p>{notice(snapshot.notice)}</p>
        ) : null}
      </div>
      {journey && snapshot?.uploadUncertain ? (
        <Button
          type="button"
          className={control}
          disabled={busy}
          data-archive-focus-trigger="true"
          onClick={(event) => actWithFocus('records', event.currentTarget, journey.retryUpload())}
        >
          {m.library_archive_recovery_retry_original()}
        </Button>
      ) : null}
      {snapshot?.notice &&
      snapshot.notice !== 'uncertain' &&
      snapshot.notice !== 'file_too_large' &&
      snapshot.notice !== 'file_read_failed' ? (
        <EvidenceDetails value={{ notice: snapshot.notice }} />
      ) : null}
    </>
  );
  const uploadPanel = (
    <details key={state?.upload?.id ?? 'upload'} open={!hasUpload && !state?.results} className="space-y-3">
      <LibraryDisclosureSummary className={control + ' cursor-pointer font-medium'}>
        {hasUpload || state?.results ? m.library_archive_entry_replace() : m.library_archive_upload_step()}
      </LibraryDisclosureSummary>
      <section aria-labelledby="archive-upload" aria-busy={!journey || busy} className="space-y-3 pt-3">
        <h2 id="archive-upload" className="sr-only">
          {m.library_archive_upload_step()}
        </h2>
        {hasUpload || state?.results ? <p>{m.library_archive_entry_replace_help()}</p> : null}
        <ArchiveIntake
          source={
            hasUpload || snapshot?.uploadUncertain
              ? null
              : snapshot?.originalName != null
                ? { originalName: snapshot.originalName }
                : completed
          }
          disabled={!uploadReady}
          onReuse={() => {
            if (!journey || !uploadReady) return;
            if (snapshot?.originalName != null) act(journey.adoptOriginal());
            else if (completed) act(journey.upload(archiveFileFromCustody(completed)));
          }}
        >
          <ImportFileField
            id="archive-file"
            {...(snapshot?.notice === 'file_too_large' || snapshot?.notice === 'file_read_failed'
              ? { error: notice(snapshot.notice) }
              : {})}
            label={m.library_archive_choose_file()}
            guidance={m.library_archive_entry_upload_help()}
            accept="application/json,.json"
            disabled={!uploadReady}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file && journey && uploadReady) act(journey.upload(file));
            }}
          />
        </ArchiveIntake>
      </section>
    </details>
  );
  const scopePanel = (
    <details className="space-y-3 border-t border-border pt-4">
      <LibraryDisclosureSummary id="archive-scope" className={control + ' cursor-pointer font-semibold'}>
        {m.library_archive_scope_title()}
      </LibraryDisclosureSummary>
      {hasUpload || state?.results || snapshot?.uploadUncertain ? <p>{m.library_archive_entry_scope()}</p> : null}
      <p>{m.library_archive_personal_help()}</p>
      <p>{m.library_archive_deliberate()}</p>
      <p>{m.library_archive_history()}</p>
    </details>
  );
  const inventory = hasUpload ? (
    <section aria-labelledby="archive-inventory" className="space-y-3">
      <details className="border-t border-border pt-3">
        <LibraryDisclosureSummary id="archive-inventory" className={control + ' cursor-pointer font-semibold'}>
          {m.library_archive_entry_inventory()}
        </LibraryDisclosureSummary>
        <p>
          {m.library_archive_entry_counts({
            rows: state!.upload!.metadata.rows,
            bytes: state!.upload!.metadata.recordBytes,
          })}
        </p>
        <p>{m.library_archive_entry_count_help()}</p>
        <dl className="grid gap-2 sm:grid-cols-2">
          {state!.upload!.metadata.coverage.map((item) => (
            <div key={item.section} className="min-w-0">
              <dt className="font-semibold">{sectionLabel(item.section)}</dt>
              <dd>
                {item.capture === 'empty'
                  ? m.library_archive_recovery_coverage_empty()
                  : !supportedRecoverySection(item.section) || item.treatment === 'retained-unsupported'
                    ? m.library_archive_recovery_coverage_unsupported({ rows: item.rows })
                    : m.library_archive_recovery_coverage_requires_mapping({ rows: item.rows })}
              </dd>
            </div>
          ))}
        </dl>
        <EvidenceDetails value={state!.upload!.metadata} />
        <Button
          type="button"
          variant="outline"
          className={control}
          disabled={busy}
          onClick={() => act(journey!.status())}
        >
          {m.library_archive_entry_status()}
        </Button>
      </details>
    </section>
  ) : null;
  const windowNavigation =
    area === 'records' && hasUpload ? (
      <div className="flex flex-wrap gap-3">
        {(state!.pageNavigation.previous.length > 0 || state!.page?.context.next != null) && (
          <>
            <Button
              type="button"
              variant="outline"
              className={control}
              data-archive-focus-trigger="true"
              disabled={previewBusy || state!.pageNavigation.previous.length === 0}
              onClick={(event) => actWithFocus('records', event.currentTarget, journey!.page('previous'))}
            >
              {m.library_window_previous()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={control}
              data-archive-focus-trigger="true"
              disabled={previewBusy}
              onClick={(event) => actWithFocus('records', event.currentTarget, journey!.page('first'))}
            >
              {m.library_archive_entry_first()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={control}
              data-archive-focus-trigger="true"
              disabled={previewBusy || state!.page?.context.next == null}
              onClick={(event) => actWithFocus('records', event.currentTarget, journey!.page('next'))}
            >
              {m.library_archive_entry_next()}
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="outline"
          className={control}
          data-archive-focus-trigger="true"
          disabled={previewBusy || state!.pageNavigation.current === null}
          onClick={(event) => actWithFocus('records', event.currentTarget, journey!.page('refresh'))}
        >
          {m.library_archive_entry_results_refresh()}
        </Button>
        {state!.pageNavigation.staged?.failed && (
          <Button
            type="button"
            variant="outline"
            className={control}
            data-archive-focus-trigger="true"
            disabled={previewBusy}
            onClick={(event) => actWithFocus('records', event.currentTarget, journey!.page('retry'))}
          >
            {m.library_window_retry()}
          </Button>
        )}
      </div>
    ) : area === 'results' && (hasUpload || state?.results) && phase !== 'expired' ? (
      <div className="flex flex-wrap gap-3">
        {(state!.resultsNavigation.previous.length > 0 || state!.results?.context.next != null) && (
          <>
            <Button
              type="button"
              variant="outline"
              className={control}
              data-archive-focus-trigger="true"
              disabled={busy || state!.resultsNavigation.previous.length === 0}
              onClick={(event) => actWithFocus('results', event.currentTarget, journey!.results('previous'))}
            >
              {m.library_window_previous()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={control}
              data-archive-focus-trigger="true"
              disabled={busy}
              onClick={(event) => actWithFocus('results', event.currentTarget, journey!.results('first'))}
            >
              {m.library_archive_entry_first()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={control}
              data-archive-focus-trigger="true"
              disabled={busy || state!.results?.context.next == null}
              onClick={(event) => actWithFocus('results', event.currentTarget, journey!.results('next'))}
            >
              {m.library_archive_entry_next()}
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="outline"
          className={control}
          data-archive-focus-trigger="true"
          disabled={busy}
          onClick={(event) => actWithFocus('results', event.currentTarget, journey!.results('refresh'))}
        >
          {m.library_archive_entry_results_refresh()}
        </Button>
        {state!.resultsNavigation.staged?.failed && (
          <Button
            type="button"
            variant="outline"
            className={control}
            data-archive-focus-trigger="true"
            disabled={busy}
            onClick={(event) => actWithFocus('results', event.currentTarget, journey!.results('retry'))}
          >
            {m.library_window_retry()}
          </Button>
        )}
      </div>
    ) : null;
  const accepted = new Set(
    state?.results?.rows
      .filter((row) => row.status === 'acknowledged' || row.status === 'accepted')
      .map((row) => row.ordinal),
  );
  const canMap = (row: ArchiveRow) =>
    supportedRecoverySection(row.section) &&
    !accepted.has(row.ordinal) &&
    !['unsupported', 'applying', 'acknowledged'].includes(row.status);
  const records =
    (hasUpload || state?.results) && !terminal ? (
      <section
        id="archive-rows"
        hidden={area !== 'records'}
        aria-labelledby="archive-rows-heading"
        className="space-y-4"
      >
        <h2
          id="archive-rows-heading"
          tabIndex={-1}
          className="text-xl font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.library_archive_entry_records()}
        </h2>
        {state!.page?.rows.some((row) => canMap(row) && ['entries', 'labels', 'assignments'].includes(row.section)) ? (
          <p>{m.library_archive_entry_mapping_help()}</p>
        ) : null}
        {state!.results ? <p>{m.library_archive_entry_edit_help()}</p> : null}
        {state!.page?.rows.length === 0 && <p>{m.library_archive_entry_empty()}</p>}
        {state!.page?.rows.map((row) => (
          <ArchiveEntryRecordLayout
            key={owner + ':' + state!.upload!.id + ':' + row.ordinal}
            context={
              <>
                <h3 className="font-semibold">{recordTitle(row)}</h3>
                <p className="text-sm">
                  {sectionLabel(row.section)}
                  {row.review ? null : <> · {statusLabel(row.status)}</>}
                </p>
                <ArchiveRecordSummary row={row} />
                {accepted.has(row.ordinal) ? (
                  <p>{m.library_archive_present_acknowledged()}</p>
                ) : (
                  <ArchiveNativeReviewSummary row={row} />
                )}
              </>
            }
            operation={
              <>
                {canMap(row) ? (
                  row.section === 'annotations' ? (
                    <AnnotationMappingForm
                      journey={journey!}
                      key={row.ordinal + ':' + state!.upload!.id}
                      row={row}
                      disabled={selectionBlocked(row.ordinal)}
                      onChoose={(choice) => journey!.choose(choice)}
                    />
                  ) : row.section === 'journals' ? (
                    <JournalMappingForm
                      key={row.ordinal + ':' + state!.upload!.id}
                      row={row}
                      disabled={selectionBlocked(row.ordinal)}
                      onChoose={(choice) => journey!.choose(choice)}
                    />
                  ) : row.section === 'provenance' ? (
                    <ObservationMappingForm
                      key={row.ordinal + ':' + state!.upload!.id}
                      row={row}
                      disabled={selectionBlocked(row.ordinal)}
                      onChoose={(choice) => journey!.choose(choice)}
                    />
                  ) : (
                    <MappingForm
                      onEdit={() => {
                        if (state!.choices.some((choice) => choice.ordinal === row.ordinal))
                          journey!.unselect(row.ordinal);
                      }}
                      key={row.ordinal + ':' + state!.upload!.id}
                      row={row}
                      disabled={selectionBlocked(row.ordinal)}
                      onChoose={(choice) => journey!.choose(choice)}
                    />
                  )
                ) : row.status === 'applying' || row.status === 'acknowledged' || row.review ? null : (
                  <p>
                    {row.section === 'provenance'
                      ? m.library_archive_personal_observation_evidence()
                      : m.library_archive_entry_retained()}
                  </p>
                )}
                {!selectedOrdinals.has(row.ordinal) ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={control}
                    disabled={selectionBlocked(row.ordinal)}
                    onClick={(event) => {
                      if (event.detail === 0) beginFocusIntent('records', event.currentTarget);
                      journey!.inspect(row);
                    }}
                  >
                    {m.library_archive_preflight_inspect({ ordinal: row.ordinal })}
                  </Button>
                ) : null}
              </>
            }
          />
        ))}
        <Button
          type="button"
          variant="outline"
          className={control}
          data-archive-focus-trigger="true"
          onClick={(event) => showArea('review', event.currentTarget)}
        >
          {m.library_archive_entry_selected({ count: selectedCount })}
        </Button>
      </section>
    ) : null;
  const reviewPanel =
    (hasUpload || state?.results) && !terminal ? (
      <section
        id="archive-selected"
        hidden={area !== 'review'}
        aria-labelledby="archive-selected-heading"
        className="space-y-3"
      >
        <h2
          id="archive-selected-heading"
          tabIndex={-1}
          className="text-xl font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.library_archive_entry_selected({ count: selectedCount })}
        </h2>
        {state!.choices.some(({ choice }) => choice.kind === 'assignment') ? (
          <p>{m.library_archive_entry_assignment_help()}</p>
        ) : null}
        {state!.choices.map((choice) => {
          const row = displayedRows.get(choice.ordinal);
          const remove = (
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={busy || locked}
              onClick={() => journey!.unselect(choice.ordinal)}
            >
              {m.library_archive_entry_unselect({ ordinal: choice.ordinal })}
            </Button>
          );
          if ('fields' in choice.choice)
            return (
              <div key={choice.ordinal}>
                <ArchiveFieldComparison
                  choice={choice.choice}
                  row={row}
                  title={locatedTitle(choice.choice)}
                  reviewed={snapshot?.reviewed.find((item) => item.ordinal === choice.ordinal)}
                />
                {remove}
              </div>
            );
          return (
            <ArchiveEntryRecordLayout
              key={choice.ordinal}
              context={row ? <ArchiveNativeReviewSummary row={row} /> : null}
              operation={
                <>
                  <ArchiveChoiceSummary choice={choice.choice} {...(row === undefined ? {} : { row })} />
                  {remove}
                </>
              }
            />
          );
        })}
        {inspectionOnly.length > 0 ? (
          <ImportBatchList>
            {inspectionOnly.map(({ ordinal, section }) => (
              <ImportBatchItem
                key={ordinal}
                title={
                  <>
                    {sectionLabel(section)} · <code>{ordinal}</code>
                  </>
                }
              >
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  disabled={busy || locked}
                  onClick={() => journey!.unselect(ordinal)}
                >
                  {m.library_archive_entry_unselect({ ordinal })}
                </Button>
              </ImportBatchItem>
            ))}
          </ImportBatchList>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className={control}
          disabled={busy || locked || selectedCount === 0}
          onClick={(event) => {
            setConfirmation(null);
            actWithFocus('review', event.currentTarget, journey!.preflight());
          }}
        >
          {m.library_archive_preflight_run()}
        </Button>
        {snapshot?.preflightUnavailable ? <p role="alert">{m.library_archive_preflight_failed()}</p> : null}
        {snapshot?.preflight ? (
          <TransferPreview preview={snapshot.preflight} reviewOrdinals={snapshot.reviewOrdinals} />
        ) : null}
        <Button
          type="button"
          variant="outline"
          className={control}
          disabled={busy || locked || !snapshot?.canReview}
          onClick={(event) => {
            if (journey!.snapshot().canReview) actWithFocus('review', event.currentTarget, journey!.review());
          }}
        >
          {m.library_archive_entry_review()}
        </Button>
        {review && (
          <div className="space-y-3 border-t border-border pt-4">
            {(snapshot!.reviewed.length > 1 || !state!.choices.some(({ choice }) => 'fields' in choice)) && (
              <ImportBatchList>
                {snapshot!.reviewed.map((item) => {
                  const row = displayedRows.get(item.ordinal);
                  return (
                    <ImportBatchItem
                      key={item.ordinal}
                      title={row ? recordTitle(row) : m.library_archive_present_item({ number: item.ordinal })}
                    >
                      <p>{statusLabel(item.status)}</p>
                    </ImportBatchItem>
                  );
                })}
              </ImportBatchList>
            )}
            {reviewCurrent && !locked ? <p>{m.library_archive_entry_confirmation_help()}</p> : null}
            <EvidenceDetails value={review.body} title={m.library_archive_progress_exact()} />
            <label className={locked ? 'hidden' : 'flex min-h-11 items-center gap-3'}>
              <NativeCheckbox
                checked={confirmed}
                disabled={busy || locked || !reviewCurrent}
                onChange={(event) => {
                  const current = journey!.snapshot();
                  setConfirmation(
                    event.currentTarget.checked && current.reviewCurrent && current.state?.review === review
                      ? review
                      : null,
                  );
                }}
              />
              {m.library_archive_entry_confirm()}
            </label>
            <Button
              type="button"
              className={locked ? 'hidden' : control}
              disabled={busy || locked || !confirmed}
              data-archive-apply=""
              onClick={(event) => {
                const current = journey!.snapshot();
                if (!confirmed || !current.reviewCurrent || current.state?.review !== review) return;
                setConfirmation(null);
                actWithFocus('results', event.currentTarget, journey!.apply());
              }}
            >
              {m.library_archive_entry_apply()}
            </Button>
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          className={control}
          disabled={locked}
          onClick={(event) => showArea('records', event.currentTarget)}
        >
          {m.library_archive_entry_edit()}
        </Button>
        <p>{m.library_archive_entry_edit_help()}</p>
      </section>
    ) : null;
  const resultsPanel =
    hasUpload || state?.results ? (
      <section
        id="archive-results"
        hidden={area !== 'results'}
        aria-labelledby="archive-results-heading"
        className="space-y-3"
      >
        <h2
          id="archive-results-heading"
          tabIndex={-1}
          className="text-xl font-semibold focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.library_archive_results_step()}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          {state!.results?.rows.some((row) => row.subjectId)
            ? m.library_archive_compare_result()
            : m.library_archive_entry_result_help()}
        </p>
        {!state!.results ? <p>{m.library_archive_entry_results_unread()}</p> : null}
        {state!.results?.rows.length === 0 && <p>{m.library_archive_entry_results_empty()}</p>}
        {state!.results?.rows.length ? (
          <ImportBatchList>
            {state!.results.rows.map((row) => {
              const original = displayedRows.get(row.ordinal);
              const choice = state!.resultSelection.find((choice) => choice.ordinal === row.ordinal)?.choice;
              const title =
                locatedTitle(choice) ||
                (original ? recordTitle(original) : m.library_archive_present_item({ number: row.ordinal }));
              const current = snapshot?.readback?.row === row ? snapshot.readback : null;
              return (
                <li key={row.ordinal}>
                  <article className="min-w-0 space-y-2 py-4 [overflow-wrap:anywhere]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">
                          {row.section === 'labels' ? title : sectionLabel(row.section) + ' · ' + title}
                        </h3>
                        <p className="text-sm font-medium">
                          {row.status === 'unchanged' &&
                          row.fields &&
                          Object.values(row.fields).every((status) => status === 'preserved')
                            ? m.library_archive_present_preserved()
                            : statusLabel(row.status)}
                        </p>
                      </div>
                      <EvidenceDetails value={row} />
                    </div>
                    <ReceiptFields row={row} />
                    {row.status === 'stale' || row.status === 'current_conflict' ? (
                      <p>{m.library_archive_recovery_conflict_help()}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {(row.subjectId || row.labelId) && (
                        <Button
                          type="button"
                          variant="outline"
                          className={control}
                          disabled={busy || phase === 'expired'}
                          onClick={() => act(journey!.readCurrent(row.ordinal))}
                        >
                          {m.library_archive_entry_read_current()}
                        </Button>
                      )}
                      {row.sessionId ? (
                        <a
                          className={control + ' inline-flex items-center underline'}
                          href={localizeHref('/library/progress/' + row.sessionId)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {m.library_archive_progress_open_session()}
                        </a>
                      ) : null}
                      {row.subjectId && (
                        <a
                          className={control + ' inline-flex items-center underline'}
                          href={localizeHref('/subjects/' + row.subjectId)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {m.library_archive_entry_subject()}
                        </a>
                      )}
                    </div>
                    {current?.failed ? (
                      <p role="alert">{m.library_archive_compare_failed()}</p>
                    ) : current ? (
                      <div role="status">
                        <ArchiveCurrentFacts value={current.value} pending={locked} />
                      </div>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ImportBatchList>
        ) : null}
        {!terminal && (
          <>
            <Button
              type="button"
              variant="outline"
              className={control}
              disabled={locked}
              onClick={(event) => showArea('records', event.currentTarget)}
            >
              {m.library_archive_entry_edit()}
            </Button>
            <p>{m.library_archive_entry_edit_help()}</p>
          </>
        )}
      </section>
    ) : null;
  const afterBodyActions = (
    <>
      {(hasUpload || state?.results) && !terminal && !locked && !(phase === 'complete' && area === 'results')
        ? operation
        : null}
      {phase === 'expired' && (
        <div className="min-w-0 space-y-2">
          <p id={pruneHelpId} className="text-sm">
            {m.library_archive_entry_prune_help()}
          </p>
          <Button
            type="button"
            variant="outline"
            className={control}
            aria-describedby={pruneHelpId}
            disabled={busy}
            onClick={() => act(journey!.prune())}
          >
            {m.library_archive_entry_prune()}
          </Button>
        </div>
      )}
      {(phase === 'complete' || phase === 'cancelled' || phase === 'expired') && live ? (
        <Button
          type="button"
          variant="outline"
          className={control}
          disabled={busy || locked}
          onClick={() => journey!.restart()}
        >
          {m.library_archive_recovery_restart()}
        </Button>
      ) : null}
    </>
  );
  return (
    <PreviewScope identity={state?.upload?.id}>
      <ArchiveEntryWorkspace
        mainRef={workspace}
        header={header}
        areaNavigation={areaNavigation}
        status={statusContent}
        upload={hasUpload ? null : uploadPanel}
        scope={hasUpload ? null : scopePanel}
        inventory={
          state?.upload ? (
            <p className="text-sm text-muted-foreground">
              {m.library_archive_entry_expiry({
                date: new Date(state.upload.metadata.expiresAt).toLocaleString(getLocale(), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}
            </p>
          ) : null
        }
        beforeBodyActions={!terminal && locked ? operation : null}
        windowNavigation={windowNavigation}
        windowNavigationLabel={
          area === 'results' ? m.library_archive_results_step() : m.library_archive_entry_records()
        }
        records={records}
        review={reviewPanel}
        results={resultsPanel}
        afterBodyActions={afterBodyActions}
        footer={
          <div className="min-w-0 space-y-4 border-t pt-4">
            {hasUpload && (
              <>
                {inventory}
                {scopePanel}
                {uploadPanel}
              </>
            )}
            {passageNotebook}
            <ArchiveRecoveryDestinations current="entries" />
            <a href={localizeHref('/library')} className={buttonVariants({ variant: 'link', className: control })}>
              {phase === 'complete' ? m.library_archive_entry_open_library() : m.library_archive_return()}
            </a>
          </div>
        }
      />
    </PreviewScope>
  );
}

function notice(value: string) {
  if (value === 'uncertain') return m.library_archive_recovery_uncertain();
  if (value === 'file_read_failed') return m.library_archive_recovery_upload_read_failed();
  if (value === 'file_too_large') return m.library_archive_recovery_upload_too_large();
  if (value === 'ready') return m.library_archive_present_ready();
  if (value === 'pruned') return m.library_archive_present_pruned();
  if (value === 'prune_more') return m.library_archive_present_prune_more();
  if (value === 'cancelled' || value === 'expired') return statusLabel(value);
  return m.library_archive_present_refused();
}

function MappingForm({
  row,
  disabled,
  onChoose,
  onEdit,
}: {
  row: ArchiveRow;
  disabled: boolean;
  onEdit: () => void;
  onChoose: (choice: ArchiveReviewItem) => void;
}) {
  const [action, setAction] = useState('preserve');
  const [destination, setDestination] = useState('');
  const [mode, setMode] = useState('existing');
  const prefix = `archive-map-${row.ordinal}`;
  const labelModeOptions = [
    { value: 'existing', label: m.library_archive_entry_existing_label() },
    { value: 'create', label: m.library_archive_entry_create_label() },
  ];
  const entryActionOptions = [
    { value: 'preserve', label: m.library_archive_entry_preserve() },
    ...(row.section === 'entries'
      ? [
          { value: 'create', label: m.library_archive_entry_create() },
          { value: 'update', label: m.library_archive_entry_update() },
        ]
      : [{ value: 'assign', label: m.library_archive_entry_assign() }]),
  ];
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const subjectId = String(values.get('subjectId'));
        if (row.section === 'entries')
          onChoose(
            action === 'preserve'
              ? { ordinal: row.ordinal, kind: 'entry', subjectId, action: 'preserve' }
              : {
                  ordinal: row.ordinal,
                  kind: 'entry',
                  subjectId,
                  action: action as 'create' | 'update',
                  stateId: String(values.get('stateId')),
                },
          );
        else if (row.section === 'labels')
          onChoose({
            ordinal: row.ordinal,
            kind: 'label',
            target:
              mode === 'create' ? { mode: 'create' } : { mode: 'existing', labelId: String(values.get('labelId')) },
          });
        else
          onChoose({
            ordinal: row.ordinal,
            kind: 'assignment',
            subjectId,
            action: action === 'assign' ? 'assign' : 'preserve',
          });
      }}
    >
      <fieldset disabled={disabled} className="space-y-3">
        {row.section !== 'labels' && (
          <SubjectDestination
            required
            value={destination}
            disabled={disabled}
            label={m.library_archive_entry_subject_id()}
            onChange={(next) => {
              if (destination !== next) {
                onEdit();
                setAction('preserve');
              }
              setDestination(next);
            }}
          />
        )}
        {row.section === 'labels' ? (
          <>
            <Field>
              <FieldLabel id={`${prefix}-mode-label`} htmlFor={`${prefix}-mode`}>
                {m.library_archive_entry_label_choice()}
              </FieldLabel>
              <Select<string, false>
                items={labelModeOptions}
                value={mode}
                onValueChange={(value) => {
                  if (value !== null && value !== mode) {
                    onEdit();
                    setMode(value);
                  }
                }}
              >
                <SelectTrigger id={`${prefix}-mode`} aria-labelledby={`${prefix}-mode-label`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {labelModeOptions.map(({ value, label, ...itemProps }) => (
                      <SelectItem key={value ?? ''} value={value} {...itemProps}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            {mode === 'existing' && (
              <>
                <label htmlFor={`${prefix}-label`}>{m.library_archive_entry_label_id()}</label>
                <Input
                  id={`${prefix}-label`}
                  className="w-full"
                  name="labelId"
                  onChange={onEdit}
                  pattern={uuidPattern}
                  required
                  autoComplete="off"
                />
              </>
            )}
          </>
        ) : (
          <>
            <Field>
              <FieldLabel id={`${prefix}-action-label`} htmlFor={`${prefix}-action`}>
                {m.library_archive_entry_action()}
              </FieldLabel>
              <Select<string, false>
                items={entryActionOptions}
                value={action}
                onValueChange={(value) => {
                  if (value !== null && value !== action) {
                    onEdit();
                    setAction(value);
                  }
                }}
              >
                <SelectTrigger id={`${prefix}-action`} aria-labelledby={`${prefix}-action-label`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {entryActionOptions.map(({ value, label, ...itemProps }) => (
                      <SelectItem key={value ?? ''} value={value} {...itemProps}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            {row.section === 'entries' && action !== 'preserve' && (
              <>
                <label htmlFor={`${prefix}-state`}>{m.library_archive_entry_state_id()}</label>
                {action === 'update' ? <p>{m.library_archive_present_replacement()}</p> : null}
                <Input
                  id={`${prefix}-state`}
                  className="w-full"
                  name="stateId"
                  onChange={onEdit}
                  required
                  maxLength={64}
                  autoComplete="off"
                />
              </>
            )}
          </>
        )}
        <Button type="submit" variant="outline" className={control}>
          {m.library_archive_entry_select({ ordinal: row.ordinal })}
        </Button>
      </fieldset>
    </form>
  );
}

function FieldChoiceSelect({
  id,
  name,
  label,
  disabled,
}: {
  id: string;
  name: string;
  label: string;
  disabled: boolean;
}) {
  const fieldOperationOptions = [
    { value: 'preserve', label: m.library_archive_entry_preserve() },
    { value: 'set', label: m.library_archive_personal_set() },
    { value: 'clear', label: m.library_archive_personal_clear() },
  ];
  return (
    <Field className="block space-y-1">
      <FieldLabel id={`${id}-label`} htmlFor={id}>
        {label}
      </FieldLabel>
      <Select<string, false> items={fieldOperationOptions} name={name} disabled={disabled} defaultValue="preserve">
        <SelectTrigger id={id} aria-labelledby={`${id}-label`} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {fieldOperationOptions.map(({ value, label, ...itemProps }) => (
              <SelectItem key={value ?? ''} value={value} {...itemProps}>
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function fieldChoice(values: FormData, name: string): 'preserve' | 'set' | 'clear' {
  const value = values.get(name);
  if (value === 'preserve' || value === 'set' || value === 'clear') return value;
  throw new Error('invalid_archive_field_choice');
}

function AnnotationMappingForm({
  row,
  journey,
  disabled,
  onChoose,
}: {
  row: ArchiveRow;
  journey: ArchiveEntryRecoveryJourney;
  disabled: boolean;
  onChoose: (choice: ArchiveReviewItem) => void;
}) {
  const prefix = `archive-annotation-${row.ordinal}`;
  const [target, setTarget] = useState<Awaited<ReturnType<typeof journey.findAnnotationEntry>>>();
  const [checking, setChecking] = useState(false);
  const ids = useRef<HTMLDetailsElement>(null);
  const archivedId =
    typeof row.evidence.subjectId === 'string' && uuid.test(row.evidence.subjectId) ? row.evidence.subjectId : null;
  const [subjectId, setSubjectId] = useState('');
  const [incarnationId, setIncarnationId] = useState('');
  const candidate = subjectId.trim() || archivedId;
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        onChoose({
          ordinal: row.ordinal,
          kind: 'annotation',
          subjectId: String(values.get('subjectId')),
          incarnationId: String(values.get('incarnationId')),
          fields: {
            note: fieldChoice(values, 'note'),
            priority: fieldChoice(values, 'priority'),
          },
        });
      }}
    >
      <fieldset disabled={disabled || checking} className="space-y-3">
        <Button
          type="button"
          className={control}
          variant="outline"
          disabled={!candidate || !uuid.test(candidate)}
          onClick={async () => {
            if (!candidate) return;
            setChecking(true);
            const found = await journey.findAnnotationEntry(row, candidate);
            setTarget(found);
            setChecking(false);
            setIncarnationId(found?.incarnationId ?? '');
            if (found) setSubjectId(found.subjectId);
            if (ids.current) ids.current.open = !found;
          }}
        >
          {m.library_archive_compare_lookup()}
        </Button>
        {checking ? (
          <p role="status">{m.library_archive_entry_working()}</p>
        ) : target === null ? (
          <p role="alert">{m.library_archive_compare_unavailable()}</p>
        ) : target ? (
          <div role="status" className="space-y-1">
            <p className="font-medium">
              {m.library_archive_compare_found()} · {target.title || m.library_archive_present_title_unavailable()}
            </p>
            <a
              className={control + ' inline-flex items-center underline'}
              href={localizeHref('/subjects/' + target.subjectId)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.library_archive_entry_subject()} · {m.books_catalogue_new_tab()}
            </a>
          </div>
        ) : null}
        <details ref={ids} className="space-y-2">
          <LibraryDisclosureSummary>{m.library_archive_compare_ids()}</LibraryDisclosureSummary>
          <label htmlFor={`${prefix}-subject`}>{m.library_archive_entry_subject_id()}</label>
          <Input
            id={`${prefix}-subject`}
            className="block w-full"
            name="subjectId"
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.currentTarget.value);
              if (target) setIncarnationId('');
              setTarget(undefined);
            }}
            required
            pattern={uuidPattern}
            autoComplete="off"
          />
          <label htmlFor={`${prefix}-incarnation`}>{m.library_archive_personal_incarnation()}</label>
          <Input
            id={`${prefix}-incarnation`}
            className="block w-full"
            name="incarnationId"
            value={incarnationId}
            onChange={(event) => {
              setTarget(undefined);
              setIncarnationId(event.currentTarget.value);
            }}
            required
            pattern={uuidPattern}
            autoComplete="off"
          />
        </details>
        <FieldChoiceSelect
          id={`${prefix}-note`}
          name="note"
          label={m.library_archive_personal_note()}
          disabled={disabled}
        />
        <FieldChoiceSelect
          id={`${prefix}-priority`}
          name="priority"
          label={m.library_archive_personal_priority()}
          disabled={disabled}
        />
        <Button
          disabled={!uuid.test(subjectId) || !uuid.test(incarnationId)}
          type="submit"
          variant="outline"
          className={control}
        >
          {m.library_archive_entry_select({ ordinal: row.ordinal })}
        </Button>
      </fieldset>
    </form>
  );
}

function JournalMappingForm({
  row,
  disabled,
  onChoose,
}: {
  row: ArchiveRow;
  disabled: boolean;
  onChoose: (choice: ArchiveReviewItem) => void;
}) {
  const prefix = `archive-journal-${row.ordinal}`;
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        onChoose({
          ordinal: row.ordinal,
          kind: 'journal',
          subjectId: String(values.get('subjectId')),
          sessionId: String(values.get('sessionId')),
          fields: {
            startDate: fieldChoice(values, 'startDate'),
            finishDate: fieldChoice(values, 'finishDate'),
            reflection: fieldChoice(values, 'reflection'),
            ...(Object.hasOwn((row.evidence.journal ?? {}) as object, 'assessment')
              ? { assessment: fieldChoice(values, 'assessment') }
              : {}),
          },
        });
      }}
    >
      <fieldset disabled={disabled} className="space-y-3">
        <label htmlFor={`${prefix}-subject`}>{m.library_archive_entry_subject_id()}</label>
        <Input
          id={`${prefix}-subject`}
          className="block w-full"
          name="subjectId"
          required
          pattern={uuidPattern}
          autoComplete="off"
        />
        <label htmlFor={`${prefix}-session`}>{m.library_archive_personal_session()}</label>
        <Input
          id={`${prefix}-session`}
          className="block w-full"
          name="sessionId"
          required
          pattern={uuidPattern}
          autoComplete="off"
        />
        <FieldChoiceSelect
          id={`${prefix}-start`}
          name="startDate"
          label={m.library_archive_personal_start_date()}
          disabled={disabled}
        />
        <FieldChoiceSelect
          id={`${prefix}-finish`}
          name="finishDate"
          label={m.library_archive_personal_finish_date()}
          disabled={disabled}
        />
        <FieldChoiceSelect
          id={`${prefix}-reflection`}
          name="reflection"
          label={m.library_archive_personal_reflection()}
          disabled={disabled}
        />
        {Object.hasOwn((row.evidence.journal ?? {}) as object, 'assessment') ? (
          <FieldChoiceSelect
            id={`${prefix}-assessment`}
            name="assessment"
            label={m.library_occurrence_assessment()}
            disabled={disabled}
          />
        ) : (
          <p>{m.library_archive_personal_assessment_evidence()}</p>
        )}
        <Button type="submit" variant="outline" className={control}>
          {m.library_archive_entry_select({ ordinal: row.ordinal })}
        </Button>
      </fieldset>
    </form>
  );
}

/** Source identity stays bound to the archived observation; native review supplies current admission and CAS. */
function ObservationMappingForm({
  row,
  disabled,
  onChoose,
}: {
  row: ArchiveRow;
  disabled: boolean;
  onChoose: (choice: ArchiveReviewItem) => void;
}) {
  const prefix = `archive-observation-${row.ordinal}`;
  const [action, setAction] = useState<'admit' | 'correct'>('correct');
  const observation = row.evidence.observation as {
    provider: string;
    recordId: string;
    privacy: { status: string };
    sourceCreated: { status: string };
    sourceUpdated: { status: string };
  };
  const fields = [
    ['privacy', m.library_rich_entry_privacy()],
    ['sourceCreated', m.library_rich_entry_source_created()],
    ['sourceUpdated', m.library_rich_entry_source_updated()],
  ] as const;
  const observationActionOptions = [
    { value: 'correct', label: m.library_archive_observation_correct() },
    { value: 'admit', label: m.library_archive_observation_admit() },
  ];
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const common = {
          ordinal: row.ordinal,
          kind: 'observation' as const,
          subjectId: String(values.get('subjectId')),
          provider: observation.provider,
          recordId: observation.recordId,
        };
        onChoose(
          action === 'admit'
            ? {
                ...common,
                action,
                fields: {
                  privacy: observation.privacy?.status === 'cleared' ? 'clear' : 'set',
                  sourceCreated: observation.sourceCreated?.status === 'cleared' ? 'clear' : 'set',
                  sourceUpdated: observation.sourceUpdated?.status === 'cleared' ? 'clear' : 'set',
                },
              }
            : {
                ...common,
                action,
                revision: Number(values.get('revision')),
                fields: {
                  privacy: fieldChoice(values, 'privacy'),
                  sourceCreated: fieldChoice(values, 'sourceCreated'),
                  sourceUpdated: fieldChoice(values, 'sourceUpdated'),
                },
              },
        );
      }}
    >
      <fieldset disabled={disabled} className="space-y-3">
        <p>{m.library_archive_personal_help()}</p>
        <dl className="h-auto space-y-2 [overflow-wrap:anywhere]">
          <div>
            <dt>{m.source_observation_provider()}</dt>
            <dd>{observation.provider}</dd>
          </div>
          <div>
            <dt>{m.source_observation_record()}</dt>
            <dd>{observation.recordId}</dd>
          </div>
        </dl>
        <label htmlFor={`${prefix}-subject`} className="block space-y-1">
          <span>{m.library_archive_entry_subject_id()}</span>
          <Input
            id={`${prefix}-subject`}
            className="block w-full"
            name="subjectId"
            required
            pattern={uuidPattern}
            autoComplete="off"
          />
        </label>
        <Field className="block space-y-1">
          <FieldLabel id={`${prefix}-action-label`} htmlFor={`${prefix}-action`}>
            {m.library_archive_entry_action()}
          </FieldLabel>
          <Select<string, false>
            items={observationActionOptions}
            name="action"
            value={action}
            onValueChange={(value) => {
              if (value === 'admit' || value === 'correct') setAction(value);
            }}
          >
            <SelectTrigger id={`${prefix}-action`} aria-labelledby={`${prefix}-action-label`} className="block w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {observationActionOptions.map(({ value, label, ...itemProps }) => (
                  <SelectItem key={value ?? ''} value={value} {...itemProps}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {action === 'correct' ? (
          <>
            <label htmlFor={`${prefix}-revision`} className="block space-y-1">
              <span>{m.library_archive_observation_revision()}</span>
              <Input
                id={`${prefix}-revision`}
                className="block w-full"
                name="revision"
                type="number"
                min="1"
                max="2147483647"
                step="1"
                required
                inputMode="numeric"
              />
            </label>
            {fields.map(([name, label]) => (
              <FieldChoiceSelect key={name} id={`${prefix}-${name}`} name={name} label={label} disabled={disabled} />
            ))}
          </>
        ) : (
          <p>{m.library_archive_observation_admit_help()}</p>
        )}
        <Button type="submit" variant="outline" className={control}>
          {m.library_archive_entry_select({ ordinal: row.ordinal })}
        </Button>
      </fieldset>
    </form>
  );
}
