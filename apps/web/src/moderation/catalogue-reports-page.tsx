import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ListToolbar } from '@rezics/ui/toolbar';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { csrfHeaders } from '../session/browser-state';
import { useCaseReturn } from './case-visit';
import { TriagePanel } from './triage-panel';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronDown, RefreshCw } from 'lucide-react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Field, FieldLabel, FieldDescription } from '@rezics/ui/shadcn/field';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { ManuscriptAppeals } from './manuscript-appeals';
import { accountHref, subjectHref } from '../subject/subject-href';
import { useAdmittedPageTrail } from '../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { PageTrail } from '../search/visited-pages';
import { privateReaderSessionSource } from './private-reader-lifetime';
import {
  actOnCatalogueReport,
  type CatalogueReportActionInput,
  type CatalogueReportCommand,
} from './catalogue-reports-actions';
import {
  CATALOGUE_REPORTS_LIMIT,
  loadCatalogueReports,
  loadCatalogueSubject,
  prepareCatalogueReportsRead,
  type CatalogueReport,
  type CatalogueReportInput,
  type CatalogueReportKind,
  catalogueReportsReadKey,
  type CatalogueReportsRead,
  type CatalogueReportsReader,
  type CatalogueSubjectReader,
} from './catalogue-reports-read';
import {
  catalogueActionLocked,
  catalogueOutcomeDelay,
  canRequestRestore,
  createCatalogueReportsJourney,
  type CatalogueReportsPageState,
} from './catalogue-reports-journey';
import { indexCatalogueReports, RelatedCatalogueReports } from './catalogue-related';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { reportReviewDepartureMessages, reportReviewNavigationContext } from './reports-bulk-controls';
import { workbenchQueueHref, workbenchSearch, type WorkbenchSearch } from './workbench-queue/scope';
import { ReportTime, submittedReason, reportTargetKind, ReportMarker } from '../report/submission';
import {
  DismissReport,
  ModerationDisclosure,
  ModerationReference,
  ModerationReadNotice,
  moderationLink,
} from './presentation';

const loading: CatalogueReportsPageState = { state: 'loading', reports: [], next: null };

/** Capture only the previous local catalogue queue. Never forward the browser URL or use it for a read. */
export function catalogueQueueReturn(previous?: string) {
  const path = localizeHref('/moderation/workbench');
  if (!previous?.startsWith(`${path}?`)) return;
  const search = new URLSearchParams(previous.slice(path.length + 1).split('#', 1)[0]);
  const queue = workbenchSearch(Object.fromEntries(search));
  if (queue.scope === 'catalogue' && queue.queue !== 'appeals') return { locale: getLocale(), queue };
}

const control = 'ui-control';

export type CatalogueReportsViewProps = {
  readerOrigin?: CatalogueReportsRead['readerOrigin'];
  isCurrent?: () => boolean;
  queue?: WorkbenchSearch;
  exact?: boolean;
  cursor?: string | undefined;
  trail?: PageTrail;
  page: CatalogueReportsPageState;
  onSelect: (reportId: string) => void;
  onReason: (reason: string) => void;
  onAct: (action: CatalogueReportActionInput['action'], reportId: string) => void;
  onRetryAction: () => void;
  onRetryPage: () => void;
  onRetrySubject: () => void;
  onRefresh: () => void;
  onNext: (cursor: string) => void;
  onRestart: () => void;
  targetKind?: CatalogueReportKind;
  onSelectKind?: (kind: CatalogueReportKind) => void;
};

function outcomeLabel(report: CatalogueReport) {
  if (report.outcome === 'actioned') return m.moderation_actioned();
  if (report.outcome === 'dismissed') return m.moderation_dismissed();
  if (report.outcome === 'withdrawn') return m.reporter_status_withdrawn();
  return m.reporter_status_pending();
}

function actionLabel(action: CatalogueReportActionInput['action']) {
  if (action === 'take-down') return m.catalogue_reports_take_down_manuscript();
  if (action === 'dismiss') return m.staff_audit_dismiss();
  if (action === 'hide') return m.catalogue_reports_hide_subject();
  return m.catalogue_reports_restore_subject();
}

function reportVisibilityLabel(visibility: string): string {
  if (visibility === 'visible') return m.catalogue_reports_visibility_visible();
  if (visibility === 'hidden') return m.catalogue_reports_visibility_hidden();
  if (visibility === 'taken_down') return m.catalogue_reports_visibility_taken_down();
  return visibility;
}

function CatalogueReturn({ queue, onlyOrigin = false }: { queue?: WorkbenchSearch | undefined; onlyOrigin?: boolean }) {
  const router = useRouter({ warn: false });
  const origin = useCaseReturn();
  const href = origin?.href ?? localizeHref(workbenchQueueHref(queue ?? workbenchSearch({ scope: 'catalogue' })));
  if (onlyOrigin && !origin) return null;
  return (
    <a
      href={href}
      className={moderationLink}
      onClick={(event) => {
        if (
          !router ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        if (origin) return origin.back();
        void router.navigate({ href });
      }}
    >
      <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
      {origin?.label ?? (queue ? m.moderation_workbench_history_return() : m.moderation_workbench_catalogue())}
    </a>
  );
}

export function CatalogueReportsView(props: CatalogueReportsViewProps) {
  const { page, onRestart, onRetryPage } = props;
  const refreshButton = useRef<HTMLButtonElement>(null);
  const noticeHeading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (!restoreFocus.current || page.state === 'loading') return;
    restoreFocus.current = false;
    const target = refreshButton.current ?? noticeHeading.current;
    if (target && target.ownerDocument.activeElement === target.ownerDocument.body) target.focus();
  }, [page]);

  if (page.state !== 'loaded') {
    const message =
      page.state === 'loading'
        ? m.moderation_queue_loading()
        : page.state === 'denied'
          ? m.moderation_queue_read_denied()
          : page.state === 'stale'
            ? m.moderation_queue_stale()
            : m.report_unavailable();
    const recovering = page.state !== 'loading' && page.state !== 'denied';
    const restart = page.state === 'stale';
    return (
      <section
        className="mx-auto w-full min-w-0 max-w-6xl space-y-4 py-4 wrap-anywhere sm:py-6"
        aria-labelledby="catalogue-reports-heading"
      >
        <CatalogueReturn onlyOrigin />
        <h1 ref={noticeHeading} tabIndex={-1} id="catalogue-reports-heading" className="text-2xl font-semibold">
          {m.moderation_reports_heading()}
        </h1>
        <ModerationReadNotice message={message} role={recovering ? 'alert' : 'status'} busy={page.state === 'loading'}>
          {recovering ? (
            <Button type="button" className={control} onClick={restart ? onRestart : onRetryPage}>
              {restart ? m.moderation_queue_restart() : m.moderation_queue_retry()}
            </Button>
          ) : null}
        </ModerationReadNotice>
      </section>
    );
  }

  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationContext={reportReviewNavigationContext}>
      <CatalogueReview
        {...props}
        page={page}
        refreshButton={refreshButton}
        onRefresh={() => {
          const button = refreshButton.current;
          restoreFocus.current = !!button && button.ownerDocument.activeElement === button;
          props.onRefresh();
        }}
      />
    </AuthoringDepartureBoundary>
  );
}

type Loaded = Extract<CatalogueReportsPageState, { state: 'loaded' }>;

function CatalogueReview({
  page,
  readerOrigin,
  isCurrent,
  queue,
  exact,
  cursor,
  trail,
  onSelect,
  onReason,
  onAct,
  onRetryAction,
  onRetrySubject,
  onRefresh,
  refreshButton,
  onNext,
  onRestart,
  targetKind = 'subject',
  onSelectKind,
}: CatalogueReportsViewProps & { page: Loaded; refreshButton: RefObject<HTMLButtonElement | null> }) {
  const selected = page.reports.find((report) => report.id === page.selectedId);
  const related = useMemo(
    () => (exact ? undefined : indexCatalogueReports(page.reports, targetKind)),
    [exact, page.reports, targetKind],
  );
  const selectedGroup = selected && related?.get(selected.id);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const [showList, setShowList] = useState(false);
  const returnToList = useRef(false);
  useLayoutEffect(() => {
    if (showList && returnToList.current) {
      returnToList.current = false;
      selectedButton.current?.focus();
    }
  }, [showList]);
  const detail = useRef<HTMLHeadingElement>(null);
  const focusReport = useRef<string | null>(null);
  const commandSource = useRef<HTMLButtonElement | null>(null);
  const receipt = useRef<HTMLDivElement>(null);
  const locked = catalogueActionLocked(page.action, page.command, selected);
  const receiptVisible = ['sending', 'uncertain', 'confirmed', 'failed'].includes(page.action.state);
  const checking = page.action.state === 'confirmed' && page.action.check;
  const observing = checking && (checking.state === 'checking' || catalogueOutcomeDelay(page.action) !== null);
  const [appealDetail, setAppealDetail] = useState(false);
  const [appealUnresolved, setAppealUnresolved] = useState(false);
  const unsettled = page.action.state === 'sending' || page.action.state === 'uncertain';
  const dirty = !locked && page.reason.length > 0;
  const departure = useAuthoringDeparture(
    dirty || unsettled,
    unsettled,
    JSON.stringify([page.selectedId, page.reason, page.action.state]),
    undefined,
    undefined,
    undefined,
    reportReviewDepartureMessages(),
    reportReviewNavigationContext,
  );
  const subjectSelected = selected?.target.kind === 'subject';
  const manuscript =
    selected?.target.kind === 'manuscript' && page.manuscript?.state === 'loaded' ? page.manuscript : undefined;
  const canDismiss =
    selected?.outcome === null &&
    ((subjectSelected && selected.canDismiss !== false) ||
      (selected.target.kind === 'account' && page.account?.state === 'loaded' && page.account.canDismiss) ||
      manuscript?.canDismiss);
  const canTakeDown =
    selected?.outcome === null && !!selected.revisionId && manuscript?.available && manuscript.canTakeDown;
  const canHide = subjectSelected && selected?.outcome === null && page.subject.state === 'loaded';
  const canRestore = selected && canRequestRestore(selected, page.subject);
  const visibilityAction = canTakeDown ? 'take-down' : canHide ? 'hide' : canRestore ? 'restore' : null;

  useLayoutEffect(() => {
    if (focusReport.current === null) return;
    if (focusReport.current === selected?.id) detail.current?.focus();
    focusReport.current = null;
  }, [page, selected]);

  useLayoutEffect(() => {
    const source = commandSource.current;
    commandSource.current = null;
    if (!source || source.isConnected) return;
    const document = source.ownerDocument;
    if (document.activeElement === document.body || document.activeElement === source) {
      receipt.current?.focus({ preventScroll: true });
      receipt.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [page.action]);

  function inspect(reportId: string) {
    if (reportId === selected?.id) {
      setShowList(false);
      detail.current?.focus();
      return;
    }
    const proceed = () => {
      setShowList(false);
      focusReport.current = reportId;
      onSelect(reportId);
    };
    if (dirty) departure.requestNavigation(proceed);
    else proceed();
  }

  // An open appeal detail owns its own draft and receipt until the reviewer returns to the list.
  const refresh = (
    <Button
      ref={refreshButton}
      type="button"
      className={checking || page.action.state === 'failed' ? control : 'ui-control max-sm:size-11 max-sm:p-0'}
      variant="outline"
      disabled={dirty || appealUnresolved || appealDetail}
      onClick={onRefresh}
    >
      <RefreshCw className="size-4" aria-hidden />
      <span className={checking || page.action.state === 'failed' ? undefined : 'max-sm:sr-only'}>
        {checking ? m.reporter_status_refresh() : m.moderation_queue_refresh()}
      </span>
    </Button>
  );
  const continuation = page.next;
  const pagination = !exact ? (
    <VisitedPageNavigation
      current={cursor}
      offered={continuation}
      trail={trail}
      section={m.moderation_reports_heading()}
      busy={unsettled || appealUnresolved}
      onSelect={(target) => {
        if (isCurrent?.() === false) return;
        const move = () => (target === undefined ? onRestart() : onNext(target));
        if (dirty) departure.requestNavigation(move);
        else move();
      }}
    />
  ) : null;

  return (
    <section
      className="mx-auto w-full min-w-0 max-w-6xl space-y-5 py-3 wrap-anywhere sm:py-6"
      aria-labelledby="catalogue-reports-heading"
    >
      <header className="space-y-3 border-b pb-4">
        <CatalogueReturn queue={queue} />
        <ListToolbar
          label={m.moderation_reports_heading()}
          className="gap-3"
          scope={
            <h1 id="catalogue-reports-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {m.moderation_reports_heading()}
            </h1>
          }
          fields={
            onSelectKind && !exact ? (
              <div role="group" aria-label={m.moderation_scope_label()} className="flex min-w-0 flex-wrap gap-2">
                {(['subject', 'account', 'manuscript'] as const).map((kind) => (
                  <Button
                    key={kind}
                    type="button"
                    variant={kind === targetKind ? 'secondary' : 'ghost'}
                    aria-label={{
                      subject: m.catalogue_reports_subject_reports,
                      account: m.catalogue_reports_account_reports,
                      manuscript: m.catalogue_reports_manuscript_reports,
                    }[kind]()}
                    aria-pressed={kind === targetKind}
                    disabled={unsettled || appealUnresolved}
                    className={control}
                    onClick={() => {
                      if (kind !== targetKind) onSelectKind(kind);
                    }}
                  >
                    {{
                      subject: m.moderation_workbench_triage_target_subject,
                      account: m.staff_nav_account,
                      manuscript: m.decision_manuscript,
                    }[kind]()}
                  </Button>
                ))}
              </div>
            ) : null
          }
          actions={!receiptVisible || (page.action.state === 'confirmed' && !checking) ? refresh : null}
        />
      </header>
      {page.reports.length === 0 ? (
        <div className="space-y-4">
          <p role="status" className="text-muted-foreground">
            {continuation ? m.moderation_queue_empty_next() : m.moderation_reports_empty()}
          </p>
          {pagination}
        </div>
      ) : (
        <div
          className={
            exact
              ? 'mx-auto min-w-0 max-w-3xl'
              : 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.65fr)] lg:gap-8'
          }
        >
          {!exact ? (
            <nav aria-label={m.moderation_reports_tab()} className="grid min-w-0 content-start gap-3">
              <Button
                type="button"
                variant="outline"
                className="ui-control w-full justify-between lg:hidden"
                aria-expanded={showList}
                aria-controls="catalogue-report-list"
                onClick={() => setShowList(!showList)}
              >
                {m.moderation_reports_tab()}
                <ChevronDown aria-hidden className={showList ? 'size-4 rotate-180' : 'size-4'} />
              </Button>
              <div
                id="catalogue-report-list"
                className={showList ? 'grid min-w-0 gap-3' : 'hidden min-w-0 gap-3 lg:grid'}
              >
                <ol className="max-h-[min(32dvh,16rem)] min-w-0 divide-y overflow-y-auto overscroll-contain p-1 lg:max-h-[65dvh]">
                  {page.reports.map((report) => {
                    const active = report.id === selected?.id;
                    const group = related?.get(report.id);
                    return (
                      <li key={report.id} className="min-w-0 py-1">
                        <Button
                          ref={active ? selectedButton : undefined}
                          type="button"
                          variant="ghost"
                          disabled={appealUnresolved}
                          aria-pressed={active}
                          aria-controls="catalogue-inspection"
                          onClick={() => inspect(report.id)}
                          className="grid h-auto min-h-11 w-full min-w-0 grid-cols-1 justify-stretch gap-1.5 rounded-none border-s-2 border-transparent px-3 py-3 text-start whitespace-normal wrap-anywhere aria-pressed:border-primary aria-pressed:bg-muted/50"
                        >
                          <span className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                            <span className="min-w-0 font-semibold">{submittedReason(report.reason)}</span>
                            <span className="text-xs font-normal text-muted-foreground">{outcomeLabel(report)}</span>
                          </span>
                          {report.evidence ? (
                            <span className="line-clamp-2 min-w-0 text-sm leading-5 font-normal">
                              {report.evidence}
                            </span>
                          ) : null}
                          <span className="text-xs font-normal text-muted-foreground">
                            <ReportTime instant={report.createdAt} />
                          </span>
                          {group ? (
                            <span className="text-xs font-medium">
                              {m.gapmoddesk_count({ count: String(group.length) })}
                            </span>
                          ) : null}
                          <span className="sr-only">
                            {reportTargetKind(report.target.kind)}{' '}
                            {shortenIdentifier(
                              report.id,
                              page.reports.map((row) => row.id),
                            )}
                          </span>
                        </Button>
                      </li>
                    );
                  })}
                </ol>
                {pagination}
              </div>
            </nav>
          ) : null}
          {selected ? (
            <div
              id="catalogue-inspection"
              className="min-w-0 space-y-6"
              onClickCapture={(event) => {
                const button = (event.target as Element).closest('button');
                commandSource.current = button;
              }}
            >
              {receiptVisible ? (
                <div
                  ref={receipt}
                  tabIndex={-1}
                  className="min-w-0 scroll-mt-24 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <CatalogueReceipt
                    page={page}
                    refresh={!observing && (checking || page.action.state === 'failed') ? refresh : null}
                    onRetryAction={onRetryAction}
                  />
                </div>
              ) : null}
              <article className="min-w-0 space-y-5" aria-label={m.moderation_queue_submission()}>
                <CatalogueTarget heading={detail} page={page} selected={selected} onRetrySubject={onRetrySubject} />
                <header className="min-w-0 space-y-2 border-t pt-4">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base font-semibold">{submittedReason(selected.reason)}</h3>
                    <Badge variant="secondary" className="h-auto max-w-full whitespace-normal wrap-anywhere">
                      {outcomeLabel(selected)}
                    </Badge>
                  </div>
                  <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <p>
                      {m.moderation_queue_submitted()} <ReportTime instant={selected.createdAt} />
                    </p>
                    {selected.resolvedAt ? (
                      <p>
                        {m.moderation_queue_resolved_at()} <ReportTime instant={selected.resolvedAt} />
                      </p>
                    ) : null}
                  </div>
                </header>
                {selected.evidence ? (
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">{m.moderation_submitted_evidence_label()}</h3>
                    <blockquote className="max-w-prose border-s-2 ps-4 leading-7 whitespace-pre-wrap wrap-anywhere">
                      {selected.evidence}
                    </blockquote>
                  </section>
                ) : null}
                {selectedGroup ? (
                  <RelatedCatalogueReports
                    key={selected.id}
                    selected={selected}
                    group={selectedGroup}
                    inspect={inspect}
                    disabled={appealUnresolved || unsettled}
                    outcome={outcomeLabel}
                  />
                ) : null}
                {exact && isCurrent && readerOrigin && selected.canDismiss !== undefined ? (
                  <TriagePanel
                    key={selected.id}
                    report={selected}
                    origin={readerOrigin}
                    canWrite={selected.canDismiss && !locked && !appealUnresolved && selected.outcome === null}
                    isCurrent={isCurrent}
                  />
                ) : null}
                {manuscript && readerOrigin && !locked ? (
                  <ManuscriptAppeals
                    key={selected.id}
                    documentId={selected.target.id}
                    reportId={selected.id}
                    readerOrigin={readerOrigin}
                    onUnresolvedChange={setAppealUnresolved}
                    onDetailChange={setAppealDetail}
                  />
                ) : null}
                <ModerationReference
                  label={m.moderation_workbench_case_reference()}
                  fields={[
                    { label: m.moderation_queue_details_report_id(), value: selected.id },
                    { label: m.moderation_case_details_target_id(), value: selected.target.id },
                    ...(selected.revisionId
                      ? [{ label: m.moderation_reported_revision_label(), value: selected.revisionId }]
                      : []),
                  ]}
                />
                {!locked && (canDismiss || visibilityAction) ? (
                  <div className="space-y-4 border-t pt-5">
                    {canDismiss ? (
                      <DismissReport disabled={appealUnresolved} onClick={() => onAct('dismiss', selected.id)} />
                    ) : null}
                    {visibilityAction ? (
                      <Field className="min-w-0 gap-3">
                        {subjectSelected ? (
                          <div className="space-y-1 text-sm">
                            <p className="font-semibold">
                              {actionLabel(visibilityAction)} ·{' '}
                              <bdi>
                                {page.subject.state === 'loaded' && page.subject.subject.label ? (
                                  page.subject.subject.label
                                ) : (
                                  <ResourceIdentifier
                                    label={m.moderation_case_details_target_id()}
                                    value={selected.target.id}
                                  />
                                )}
                              </bdi>
                            </p>
                            <p id="catalogue-effect">
                              {canHide ? m.catalogue_reports_hide_effect() : m.catalogue_reports_restore_effect()}
                            </p>
                          </div>
                        ) : null}
                        <FieldLabel htmlFor="catalogue-reason">{m.moderation_reason_label()}</FieldLabel>
                        <Textarea
                          id="catalogue-reason"
                          rows={3}
                          required
                          maxLength={1024}
                          disabled={appealUnresolved}
                          value={page.reason}
                          aria-invalid={page.action.state === 'invalid'}
                          aria-describedby={
                            subjectSelected ? 'catalogue-effect catalogue-reason-hint' : 'catalogue-reason-hint'
                          }
                          onChange={(event) => onReason(event.currentTarget.value)}
                        />
                        <FieldDescription id="catalogue-reason-hint">
                          {canTakeDown ? (
                            <>
                              {m.catalogue_reports_manuscript_takedown_hint()} {m.rw_casework_visibility_hint()}
                            </>
                          ) : (
                            m.rw_casework_visibility_hint()
                          )}
                        </FieldDescription>
                        {page.action.state === 'invalid' ? (
                          <p role="alert" className="text-sm text-destructive">
                            {m.moderation_queue_reason_invalid()}
                          </p>
                        ) : null}
                        <Button
                          type="button"
                          disabled={appealUnresolved}
                          aria-describedby={subjectSelected ? 'catalogue-effect' : undefined}
                          variant={canHide || canTakeDown ? 'destructive' : 'outline'}
                          className={`${control} self-start`}
                          onClick={() => onAct(visibilityAction, selected.id)}
                        >
                          {actionLabel(visibilityAction)}
                        </Button>
                      </Field>
                    ) : null}
                  </div>
                ) : null}
              </article>
              {!exact ? (
                <Button
                  type="button"
                  className={control}
                  variant="ghost"
                  onClick={() => {
                    if (selectedButton.current?.getClientRects().length) selectedButton.current.focus();
                    else {
                      returnToList.current = true;
                      setShowList(true);
                    }
                  }}
                >
                  <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
                  {m.rw_casework_back_to_list()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function CatalogueTarget({
  heading,
  page,
  selected,
  onRetrySubject,
}: {
  page: Loaded;
  heading: RefObject<HTMLHeadingElement | null>;
  selected: CatalogueReport;
  onRetrySubject: () => void;
}) {
  const headingProps = {
    ref: heading,
    tabIndex: -1,
    className:
      'min-w-0 scroll-mt-24 space-y-1 rounded-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  };
  if (selected.target.kind === 'manuscript') {
    const takenDown =
      page.action.state === 'confirmed' &&
      page.action.result.kind === 'taken-down' &&
      page.action.result.documentId === selected.target.id;
    return (
      <section className="min-w-0 space-y-2">
        <h2 {...headingProps}>{m.decision_manuscript()}</h2>
        <div className="flex flex-wrap items-center gap-x-2 text-sm">
          <ResourceIdentifier label={m.decision_manuscript()} value={selected.target.id} />
          {selected.revisionId && (
            <>
              {m.moderation_reported_revision_label()}{' '}
              <ResourceIdentifier label={m.moderation_reported_revision_label()} value={selected.revisionId} />
            </>
          )}
        </div>
        {takenDown ? (
          <p className="text-sm text-muted-foreground">{m.moderation_target_taken_down()}</p>
        ) : page.manuscript?.state === 'loaded' ? (
          <p className="text-sm text-muted-foreground">
            {page.manuscript.available ? m.catalogue_reports_manuscript_available() : m.moderation_target_unavailable()}
          </p>
        ) : page.manuscript?.state === 'error' ? (
          <ModerationReadNotice message={m.report_unavailable()} role="alert">
            <Button type="button" variant="outline" className={control} onClick={onRetrySubject}>
              {m.moderation_queue_retry()}
            </Button>
          </ModerationReadNotice>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {m.moderation_queue_loading()}
          </p>
        )}
      </section>
    );
  }
  const profile = page.account?.state === 'loaded' ? page.account.profile : null;
  const subjectSelected = selected.target.kind === 'subject';
  return (
    <>
      {subjectSelected ? (
        <section className="min-w-0 space-y-2" aria-label={m.catalogue_reports_current_subject()}>
          <h2 {...headingProps}>
            <span className="block text-sm font-medium text-muted-foreground">
              {m.catalogue_reports_current_subject()}
            </span>
            {page.subject.state === 'loaded' ? (
              <a
                className="block w-fit text-xl font-semibold underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current"
                href={subjectHref(page.subject.subject, getLocale()).href}
              >
                {page.subject.subject.label || m.subject_value_unlabelled()}
              </a>
            ) : null}
          </h2>
          {page.subject.state === 'loading' || page.subject.state === 'idle' ? (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              {m.moderation_queue_loading()}
            </p>
          ) : page.subject.state === 'loaded' ? (
            page.subject.subject.description ? (
              <p className="text-sm whitespace-pre-wrap wrap-anywhere">{page.subject.subject.description}</p>
            ) : null
          ) : page.subject.state === 'error' ? (
            <div className="mt-2">
              <p role="alert" className="text-sm text-muted-foreground">
                {m.subject_section_failed()}
              </p>
              <Button className="ui-control-sm" size="sm" variant="outline" onClick={onRetrySubject}>
                {m.moderation_queue_retry()}
              </Button>
            </div>
          ) : page.subject.state === 'changed' ? (
            <p className="mt-2 text-sm">{reportVisibilityLabel(page.subject.visibility)}</p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{m.moderation_target_unavailable()}</p>
          )}
        </section>
      ) : (
        <section className="min-w-0 space-y-2">
          <h2 {...headingProps}>
            {profile ? (
              <span className="flex min-w-0 items-center gap-3">
                <AccountAvatar accountId={selected.target.id}>
                  {initials(profile.displayName || profile.handle)}
                </AccountAvatar>
                <span className="min-w-0 wrap-anywhere">
                  <a
                    className="block w-fit underline underline-offset-4"
                    href={accountHref(getLocale(), profile.handle)}
                  >
                    {profile.displayName && <bdi className="block text-xl font-semibold">{profile.displayName}</bdi>}
                    <bdi>@{profile.handle}</bdi>
                  </a>
                </span>
              </span>
            ) : (
              m.moderation_current_target_label()
            )}
          </h2>
          {!profile && <ResourceIdentifier label={m.lifecycle_account_id()} value={selected.target.id} />}
          {page.account?.state === 'loading' ? (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              {m.moderation_queue_loading()}
            </p>
          ) : null}
          {page.account?.state === 'error' ? (
            <ModerationReadNotice message={m.report_unavailable()} role="alert">
              <Button type="button" variant="outline" className={control} onClick={onRetrySubject}>
                {m.moderation_queue_retry()}
              </Button>
            </ModerationReadNotice>
          ) : null}
          {page.account?.state === 'loaded' && !profile ? (
            <p className="mt-2 text-sm text-muted-foreground">{m.moderation_target_unavailable()}</p>
          ) : null}
        </section>
      )}
    </>
  );
}

function CatalogueReceipt({
  page,
  refresh,
  onRetryAction,
}: {
  page: Loaded;
  refresh: ReactNode;
  onRetryAction: () => void;
}) {
  const failedText =
    page.action.state !== 'failed'
      ? null
      : page.action.reason === 'conflict'
        ? m.moderation_queue_conflict()
        : page.action.reason === 'forbidden' || page.action.reason === 'sign-in'
          ? m.moderation_queue_denied()
          : page.action.reason === 'unavailable'
            ? m.moderation_bulk_unavailable()
            : m.report_unavailable();
  return (
    <section
      className="min-w-0 space-y-3 border-s-2 border-foreground ps-4"
      aria-label={page.command ? actionLabel(page.command.input.action) : m.decision_current_outcome()}
    >
      {page.command ? (
        <h2 className="text-lg font-semibold">
          {actionLabel(page.command.input.action)}
          {page.command.targetLabel && (
            <>
              {' '}
              · <bdi>{page.command.targetLabel}</bdi>
            </>
          )}
        </h2>
      ) : null}
      {page.action.state === 'confirmed' ? (
        <p role="status" className="text-sm font-medium">
          {page.action.result.kind === 'dismissed'
            ? m.moderation_dismissed()
            : page.action.result.kind === 'taken-down'
              ? m.moderation_queue_takedown_confirmed()
              : m.catalogue_reports_visibility_confirmed({
                  visibility: reportVisibilityLabel(page.action.result.visibility),
                })}
        </p>
      ) : null}
      {page.action.state === 'confirmed' &&
        page.action.check &&
        (page.action.check.state === 'unavailable' ? (
          <p role="alert">{m.report_unavailable()}</p>
        ) : page.action.check.state === 'checking' ||
          catalogueOutcomeDelay(page.action) !== null ||
          page.command?.report.id !== page.selectedId ? (
          <p className="text-sm" role="status">
            {page.action.check.state === 'checking' || catalogueOutcomeDelay(page.action) !== null
              ? m.decision_refreshing()
              : m.reporter_status_pending()}
          </p>
        ) : null)}
      {page.action.state === 'confirmed' &&
      page.action.result.kind !== 'dismissed' &&
      page.command?.report.outcome &&
      page.command.report.id !== page.selectedId ? (
        <p className="text-sm" role="status">
          {m.moderation_queue_submission()} · {outcomeLabel(page.command.report)}
        </p>
      ) : null}
      {page.action.state === 'uncertain' ? (
        <p role="alert" className="text-sm text-destructive">
          {m.moderation_queue_uncertain()}
        </p>
      ) : null}
      {page.command ? (
        <>
          <div className="flex flex-wrap items-center gap-x-2 text-sm">
            {!page.command.targetLabel && (
              <>
                {reportTargetKind(page.command.report.target.kind)}{' '}
                <ResourceIdentifier
                  label={m.moderation_case_details_target_id()}
                  value={page.command.report.target.id}
                />
              </>
            )}
            {submittedReason(page.command.report.reason)}
            <ReportTime instant={page.command.report.createdAt} />
            <ReportMarker id={page.command.report.id} />
          </div>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            {'reason' in page.command.input ? (
              <div className="sm:col-span-2">
                <dt className="font-medium">{m.moderation_reason_label()}</dt>
                <dd className="mt-1 whitespace-pre-wrap wrap-anywhere">{page.command.input.reason}</dd>
              </div>
            ) : null}
          </dl>
          <ModerationDisclosure label={m.moderation_queue_submission()} className="mt-5">
            <dl className="mt-4 grid gap-3 text-sm">
              <IdentifierDetail label={m.moderation_queue_details_report_id()} value={page.command.report.id} />
              <IdentifierDetail label={m.moderation_case_details_target_id()} value={page.command.report.target.id} />
              {page.command.report.revisionId ? (
                <IdentifierDetail
                  label={m.moderation_reported_revision_label()}
                  value={page.command.report.revisionId}
                />
              ) : null}
              {page.command.report.evidence ? (
                <div>
                  <dt className="font-medium">{m.moderation_submitted_evidence_label()}</dt>
                  <dd className="mt-1 whitespace-pre-wrap wrap-anywhere">{page.command.report.evidence}</dd>
                </div>
              ) : null}
            </dl>
          </ModerationDisclosure>
        </>
      ) : null}
      {page.action.state === 'sending' ? <p role="status">{m.moderation_queue_pending()}</p> : null}
      {page.action.state === 'uncertain' ? (
        <>
          <p className="text-sm text-muted-foreground">{m.moderation_queue_retry_hint()}</p>
          {page.command && page.selectedId !== page.command.report.id ? (
            <p id="catalogue-retry-target" className="text-sm font-semibold">
              {actionLabel(page.command.input.action)} ·{' '}
              {page.command.targetLabel ? (
                <bdi>{page.command.targetLabel}</bdi>
              ) : (
                <ResourceIdentifier
                  label={m.moderation_case_details_target_id()}
                  value={page.command.report.target.id}
                />
              )}
            </p>
          ) : null}
          <Button
            type="button"
            className={control}
            onClick={onRetryAction}
            aria-describedby={
              page.command && page.selectedId !== page.command.report.id ? 'catalogue-retry-target' : undefined
            }
          >
            {m.moderation_queue_retry_action()}
          </Button>
        </>
      ) : null}
      {failedText ? (
        <p role="alert" className="text-sm text-destructive">
          {failedText}
        </p>
      ) : null}
      {page.action.state === 'confirmed' || page.action.state === 'failed' ? refresh : null}
    </section>
  );
}

export function CatalogueReportsCurrent({
  initial,
  queue,
  readPage,
  readSubject,
  action,
  onNext,
  onRestart,
  onSelectKind,
}: {
  initial: CatalogueReportsRead;
  queue?: WorkbenchSearch;
  readPage: CatalogueReportsReader;
  readSubject: CatalogueSubjectReader;
  action: CatalogueReportCommand;
  onNext: (cursor: string) => void;
  onRestart: () => void;
  onSelectKind?: (kind: CatalogueReportKind) => void;
}) {
  const cache = useQueryClient();
  const [original] = useState({ cache, initial, readPage, readSubject, action });
  const journey = useMemo(() => createCatalogueReportsJourney(original), [original]);
  const [page, setPage] = useState(() => journey.snapshot());
  const receipt = page.state === 'loaded' ? page.action : null;
  useVisibleRead(receipt, receipt ? catalogueOutcomeDelay(receipt) : null, () => {
    if (receipt) void journey.checkOutcome(receipt);
  });
  useEffect(() => {
    const unsubscribe = journey.subscribe(() => setPage(journey.snapshot()));
    setPage(journey.snapshot());
    const current = journey.snapshot();
    if (current.state === 'loaded' && current.selectedId) void journey.select(current.selectedId);
    return () => {
      unsubscribe();
      journey.retire();
    };
  }, [journey]);
  if (cache !== original.cache || initial !== original.initial) journey.retire();
  const session = privateReaderSessionSource(cache);
  const trail = useAdmittedPageTrail(
    JSON.stringify([
      session.id,
      session.snapshot(),
      initial.readerOrigin?.subject,
      getLocale(),
      initial.targetKind ?? 'subject',
    ]),
    initial.cursor ?? undefined,
    page.next,
    page.state === 'loading'
      ? 'pending'
      : page.state === 'loaded' && initial.reportId == null && journey.isCurrent()
        ? 'ready'
        : 'reset',
    'catalogue-reports',
  );
  return (
    <CatalogueReportsView
      page={page}
      readerOrigin={initial.readerOrigin}
      isCurrent={journey.isCurrent}
      exact={initial.reportId != null}
      cursor={initial.cursor ?? undefined}
      trail={trail}
      {...(queue ? { queue } : {})}
      onSelect={(id) => void journey.select(id)}
      onReason={journey.changeReason}
      onAct={journey.act}
      onRetryAction={journey.retryAction}
      onRetryPage={journey.retryPage}
      onRetrySubject={journey.retrySubject}
      onRefresh={() => void journey.refresh(page.state === 'loaded' ? page.command : null)}
      onNext={onNext}
      onRestart={onRestart}
      {...(onSelectKind ? { onSelectKind, targetKind: initial.targetKind ?? 'subject' } : {})}
    />
  );
}

const nativeAction: CatalogueReportCommand = async (input) =>
  actOnCatalogueReport({ data: input, headers: csrfHeaders() });

export function CatalogueReportsVisit({
  queue,
  cursor,
  reportId,
  targetKind,
  onNext,
  onRestart,
  onSelectKind,
}: CatalogueReportInput & {
  queue?: WorkbenchSearch;
  onNext: (cursor: string) => void;
  onRestart: () => void;
  onSelectKind: (kind: CatalogueReportKind) => void;
}) {
  const cache = useQueryClient();
  const [visit, setVisit] = useState<{
    initial: CatalogueReportsRead;
    readPage: CatalogueReportsReader;
    signal: AbortSignal;
  } | null>(null);
  const [readError, setReadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setVisit(null);
    setReadError(false);
    const session = privateReaderSessionSource(cache);
    const revision = session.snapshot();
    const stop = session.subscribe(() => {
      if (session.snapshot() !== revision) controller.abort();
    });
    const pageReader: CatalogueReportsReader = (input, check) =>
      prepareCatalogueReportsRead(
        cache,
        input.cursor,
        async (data) =>
          loadCatalogueReports({
            data,
            ...check,
            signal: check ? AbortSignal.any([controller.signal, check.signal]) : controller.signal,
          }),
        controller.signal,
        input.reportId,
        input.targetKind,
      );
    const selection = reportId === undefined ? (cursor ? { cursor } : {}) : { reportId };
    void pageReader(targetKind ? { ...selection, targetKind } : selection)
      .then((initial) => {
        if (current) setVisit({ initial, readPage: pageReader, signal: controller.signal });
      })
      .catch(() => {
        if (current) setReadError(true);
      });
    return () => {
      current = false;
      stop();
      controller.abort();
    };
  }, [cache, cursor, reportId, targetKind, readAttempt]);
  if (readError)
    return (
      <CatalogueReportsView
        page={{ state: 'error', reports: [], next: null }}
        onSelect={() => {}}
        onReason={() => {}}
        onAct={() => {}}
        onRetryAction={() => {}}
        onRetryPage={() => setReadAttempt((attempt) => attempt + 1)}
        onRetrySubject={() => {}}
        onRefresh={() => {}}
        onNext={onNext}
        onRestart={onRestart}
      />
    );
  if (!visit)
    return (
      <CatalogueReportsView
        page={loading}
        onSelect={() => {}}
        onReason={() => {}}
        onAct={() => {}}
        onRetryAction={() => {}}
        onRetryPage={() => {}}
        onRetrySubject={() => {}}
        onRefresh={() => {}}
        onNext={onNext}
        onRestart={onRestart}
      />
    );
  const readSubject: CatalogueSubjectReader = (subjectId, reportId) =>
    loadCatalogueSubject({ data: { subjectId, reportId }, signal: visit.signal });
  return (
    <CatalogueReportsCurrent
      key={visit.initial.readerBinding?.id ?? catalogueReportsReadKey(cursor, reportId, targetKind)}
      initial={visit.initial}
      {...(queue ? { queue } : {})}
      readPage={visit.readPage}
      readSubject={readSubject}
      action={nativeAction}
      onNext={onNext}
      onRestart={onRestart}
      {...(reportId === undefined ? { onSelectKind } : {})}
    />
  );
}

export { CATALOGUE_REPORTS_LIMIT, type CatalogueReportKind, catalogueReportsReadKey };
