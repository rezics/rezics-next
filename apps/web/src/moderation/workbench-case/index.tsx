import { useDirectoryTitle } from '../workbench-queue/directory-visit';
import { workbenchSearch } from '../workbench-queue/scope';
import { useCaseReturn } from '../case-visit';
import { ArrowLeft } from 'lucide-react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { privateReaderHeaders, type PrivateReaderOrigin } from '../private-reader-origin';
import { readWithin } from '../../kernel/read-deadline';
import { RestrictedOriginal } from '../restricted-original';
import { TriagePanel } from '../triage-panel';
import { QueryClientContext } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { csrfHeaders } from '../../session/browser-state';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { threadLocation } from '../../threads/thread-href';
import { actionOnReport } from '../actions';
import { boardLabel } from '../board-moderation-header';
import { createReportsBulkAction, type ReportsBulkAction } from '../reports-bulk-action';
import type { PrivateReportPage, Report, ReportReadInput, ReportTargetValue } from '../reports-read';
import { reportPageIsCurrent, reportReadKey } from '../reports-read';
import type { ReportQueueAction } from '../reports-view-action';
import { ReportReviewCard } from '../reports-view-card';
import { ModerationReadNotice, ModerationScope, moderationControl, moderationLink } from '../presentation';
import { createPrivateReaderLifetime, type PrivateReaderNavigation } from '../private-reader-lifetime';
import { reportReviewDepartureMessages, reportReviewNavigationContext } from '../reports-bulk-controls';
import { workbenchCaseFromPage, workbenchCaseQueueHref, type WorkbenchCaseSearch } from './read-model';
import { workbenchQueueWindowHistory } from '../workbench-queue/window-history';

const nativeReportAction: ReportQueueAction = (data) => actionOnReport({ data, headers: csrfHeaders() });

export type WorkbenchCasePageProps = {
  page: PrivateReportPage;
  reportId: string;
  input: ReportReadInput;
  search?: WorkbenchCaseSearch;
  navigation?: PrivateReaderNavigation & { visitId?: string };
  active?: boolean;
  onAction?: ReportQueueAction;
  read?: (input: ReportReadInput, options: { headers: HeadersInit; signal: AbortSignal }) => Promise<PrivateReportPage>;
  onRetry?: () => void;
  onRestart?: () => void;
  onReturnQueue?: (href: string) => void;
};

type WorkbenchVisit = ReturnType<typeof createVisit>;

function createVisit(original: WorkbenchCasePageProps, client: QueryClient | undefined) {
  const owner =
    typeof window === 'undefined' || !client
      ? undefined
      : createPrivateReaderLifetime(client, original.page, reportReadKey(original.input), original.navigation);
  let retired = false;
  let connected = true;
  const listeners = new Set<() => void>();
  const controllers = new Set<ReportsBulkAction>();
  const retire = () => {
    if (retired) return;
    retired = true;
    owner?.retire();
    for (const controller of controllers) controller.retire();
    controllers.clear();
    for (const listener of listeners) listener();
  };
  const observe = () => {
    if (owner && !owner.healthy()) retire();
    if (original.navigation?.isCurrent() === false) retire();
    return retired;
  };
  const isCurrent = () => connected && !observe() && (!owner || owner.isCurrent());
  return {
    page: original.page,
    input: original.input,
    reportId: original.reportId,
    client,
    navigation: original.navigation,
    owner,
    retire,
    observe,
    isCurrent,
    register(controller: ReportsBulkAction) {
      if (retired) controller.retire();
      else controllers.add(controller);
      return () => {
        controllers.delete(controller);
      };
    },
    subscribe(listener: () => void) {
      connected = true;
      listeners.add(listener);
      const disconnectOwner = owner?.subscribe(() => {
        observe();
        for (const current of listeners) current();
      });
      const disconnectNavigation = !owner ? original.navigation?.subscribe(retire) : undefined;
      observe();
      return () => {
        connected = false;
        listeners.delete(listener);
        disconnectOwner?.();
        disconnectNavigation?.();
        queueMicrotask(() => {
          if (!connected) retire();
        });
      };
    },
  };
}

export function WorkbenchCasePage(props: WorkbenchCasePageProps) {
  const client = useContext(QueryClientContext);
  const browserClient = typeof window !== 'undefined' ? client : undefined;
  const windowHistory = useMemo(
    () => (browserClient ? workbenchQueueWindowHistory(browserClient) : undefined),
    [browserClient],
  );
  const visit = useRef<WorkbenchVisit | null>(null);
  const [fresh, setFresh] = useState<{ visit: WorkbenchVisit; page: PrivateReportPage }>();
  const previous = visit.current;
  if (!previous || previous.page.generation !== props.page.generation) {
    previous?.retire();
    visit.current = createVisit(props, client);
  }
  const current = visit.current!;
  if (
    current.reportId !== props.reportId ||
    props.input.reportId !== props.reportId ||
    current.page.state !== props.page.state ||
    current.page.readKey !== props.page.readKey ||
    current.client !== client ||
    current.navigation !== props.navigation ||
    props.active === false ||
    !reportPageIsCurrent(props.page, props.input)
  )
    current.retire();
  const readerVersion = useSyncExternalStore(
    current.subscribe,
    () => current.owner?.snapshot() ?? Number(current.observe()),
    () => 0,
  );

  useLayoutEffect(() => {
    if (
      current.isCurrent() &&
      props.active !== false &&
      props.search &&
      current.owner?.available() !== false &&
      reportPageIsCurrent(props.page, props.input)
    ) {
      windowHistory?.admitCase({
        visitId: props.navigation?.visitId,
        page: props.page,
        search: props.search,
        reportId: props.reportId,
        locale: getLocale(),
      });
    }
  }, [
    current,
    props.active,
    props.input,
    props.navigation?.visitId,
    props.page,
    props.reportId,
    props.search,
    readerVersion,
    windowHistory,
  ]);

  const tasks = useCaseReturn();
  function returnToQueue(source?: HTMLElement, advance = false) {
    if (tasks) return tasks.back();
    if (!props.onReturnQueue) return;
    if (props.search && current.isCurrent())
      windowHistory?.beginCaseReturn({
        advance,
        visitId: props.navigation?.visitId,
        page: props.page,
        search: props.search,
        reportId: props.reportId,
        locale: getLocale(),
        ...(source ? { source } : {}),
      });
    props.onReturnQueue(queueHref);
  }

  const retired = current.observe();
  const queueHref = localizeHref(workbenchCaseQueueHref(props.search ?? props.input));
  if (retired || (typeof window !== 'undefined' && !browserClient) || (current.owner && !current.owner.available()))
    return (
      <WorkbenchCaseStatus
        state="unavailable"
        queueHref={queueHref}
        {...(props.onReturnQueue ? { onReturnQueue: returnToQueue } : {})}
      />
    );

  const page = fresh?.visit === current ? fresh.page : props.page;
  const result = workbenchCaseFromPage(page, props.reportId, props.input.container);
  if (result.state !== 'ready')
    return (
      <WorkbenchCaseStatus
        state={result.state}
        queueHref={queueHref}
        {...(props.onRetry ? { onRetry: props.onRetry } : {})}
        {...(props.onRestart ? { onRestart: props.onRestart } : {})}
        {...(props.onReturnQueue ? { onReturnQueue: returnToQueue } : {})}
      />
    );

  const currentPage = current;
  const { read } = props;
  const { owner } = currentPage;
  const origin = page.readerOrigin;
  const original = result.report;
  const observe =
    read && owner && origin
      ? async () => {
          if (!currentPage.isCurrent()) throw new Error('Retired case');
          const ticket = owner.ticket();
          const active = () => currentPage.isCurrent() && owner.owns(ticket);
          const refused = () => {
            currentPage.retire();
            throw new Error('Case unavailable');
          };
          const input = currentPage.input;
          const headers = await privateReaderHeaders(origin, reportReadKey(input));
          if (!active()) throw new Error('Retired case');
          const next = await readWithin((signal) => read(input, { headers, signal }), undefined, 10_000);
          if (!active()) throw new Error('Retired case');
          if (
            next.readerBinding?.retired ||
            !reportPageIsCurrent(next, input) ||
            next.viewerId !== origin.subject ||
            !(await owner.accepts(next))
          )
            return refused();
          if (!active()) throw new Error('Retired case');
          if (next.state === 'error') throw new Error('Case read failed');
          const report = next.reports[0];
          if (
            next.state !== 'ready' ||
            !next.inspection ||
            next.reports.length !== 1 ||
            !report ||
            report.id !== original.id ||
            report.target.kind !== original.target.kind ||
            report.target.id !== original.target.id ||
            report.revisionId !== original.revisionId ||
            report.createdAt !== original.createdAt ||
            (original.outcome !== null && report.outcome !== original.outcome)
          )
            return refused();
          // Replace the admitted observations in place, retaining the decision receipt and independent note draft.
          setFresh({ visit: currentPage, page: next });
          return report.outcome;
        }
      : undefined;
  return (
    <WorkbenchCaseDetail
      key={current.page.generation}
      {...(props.search ? { search: props.search } : {})}
      report={result.report}
      {...(origin && page.inspection
        ? {
            origin,
            canTriage: () => currentPage.isCurrent() && currentPage.owner?.canCommand() === true,
          }
        : {})}
      {...(props.search?.queue === 'reports' && props.onReturnQueue
        ? {
            onContinue: (source: HTMLElement) => returnToQueue(source, true),
          }
        : {})}
      {...(currentPage.input.boardId ? { boardId: currentPage.input.boardId } : {})}
      target={result.target}
      revision={result.revision}
      {...(page.inspection
        ? {
            reportedRevisionState: page.inspection.reportedRevisionState,
            canInspectRestricted: page.inspection.canInspectRestricted === true,
            actionAdvice: {
              dismiss: page.inspection.canDismiss,
              takeDown: page.inspection.canTakeDown,
              restrictRevision: page.inspection.canRestrictRevision === true,
            },
            currentState: page.inspection.currentState,
            destination: page.inspection.destination,
          }
        : {})}
      queueHref={queueHref}
      {...(props.onReturnQueue ? { onReturnQueue: returnToQueue } : {})}
      isCurrent={currentPage.isCurrent}
      register={currentPage.register}
      onAction={async (command) => {
        if (!currentPage.isCurrent()) return;
        if (currentPage.owner && !currentPage.owner.canCommand()) return { ok: false, state: 'forbidden' };
        return (props.onAction ?? nativeReportAction)(command);
      }}
      {...(observe ? { observe } : {})}
    />
  );
}

export function WorkbenchCaseDetail({
  search,
  origin,
  canTriage,
  canInspectRestricted,
  onContinue,
  report,
  boardId,
  target,
  revision,
  reportedRevisionState,
  actionAdvice,
  currentState,
  destination = null,
  queueHref,
  onReturnQueue,
  isCurrent,
  register,
  onAction,
  observe,
}: {
  search?: WorkbenchCaseSearch;
  origin?: PrivateReaderOrigin;
  canTriage?: () => boolean;
  canInspectRestricted?: boolean;
  onContinue?: (source: HTMLElement) => void;
  report: Report;
  boardId?: string;
  target: Parameters<typeof ReportReviewCard>[0]['target'];
  revision: ReportTargetValue | null;
  reportedRevisionState?: Parameters<typeof ReportReviewCard>[0]['reportedRevisionState'];
  actionAdvice?: Parameters<typeof ReportReviewCard>[0]['actionAdvice'];
  currentState?: 'available' | 'taken-down' | 'erased' | 'withheld' | 'unavailable';
  destination?: Readonly<{ placeId: string; threadId: string }> | null;
  queueHref: string;
  onReturnQueue?: (source?: HTMLElement) => void;
  isCurrent: () => boolean;
  register: (controller: ReportsBulkAction) => () => void;
  onAction: ReportQueueAction;
  observe?: () => Promise<Report['outcome']>;
}) {
  const title = useDirectoryTitle(
    boardId && search?.directory ? workbenchSearch({ ...search, place: boardId }) : undefined,
  );
  const [controller] = useState(() => createReportsBulkAction([report], isCurrent));
  const [settled, setSettled] = useState(false);
  const [advance, setAdvance] = useState(false);
  const continuation = useRef<HTMLDivElement>(null);
  const [takenDown, setTakenDown] = useState(false);
  const currentAvailable = !currentState || currentState === 'available';
  const postId = report.target.kind === 'post' ? report.target.id : undefined;
  const threadId = currentAvailable ? destination?.threadId : undefined;
  useLayoutEffect(() => {
    controller.attach();
    const release = register(controller);
    return () => {
      controller.detach();
      release();
    };
  }, [controller, register]);
  useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationContext={reportReviewNavigationContext}>
      <div
        className="mx-auto w-full min-w-0 max-w-6xl space-y-3 sm:space-y-5 sm:py-6"
        onClickCapture={(event) => {
          if ((event.target as Element).closest('a') && !isCurrent()) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <WorkbenchCaseReturnLink href={queueHref} {...(onReturnQueue ? { onReturnQueue } : {})}>
          {m.moderation_workbench_history_return()}
        </WorkbenchCaseReturnLink>
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere">{m.moderation_queue_submission()}</h1>
          {boardId ? <ModerationScope kind="board" id={boardId} label={boardLabel(boardId, title)} /> : null}
          {report.target.kind === 'realm' ? <ModerationScope kind="realm" id={report.target.id} /> : null}
        </header>
        <ReportReviewCard
          coordination={
            origin && canTriage ? (
              <>
                {canInspectRestricted && report.revisionId && (
                  <RestrictedOriginal
                    key={report.id}
                    origin={origin}
                    reportId={report.id}
                    revisionId={report.revisionId}
                    isCurrent={canTriage}
                  />
                )}
                <TriagePanel
                  report={report}
                  origin={origin}
                  canWrite={!!actionAdvice?.dismiss && !settled && report.outcome === null}
                  isCurrent={canTriage}
                />
              </>
            ) : null
          }
          continuation={
            onContinue ? (
              <div ref={continuation}>
                <Field orientation="horizontal">
                  <Checkbox
                    id="return-after-resolution"
                    checked={advance}
                    onCheckedChange={(value) => setAdvance(value === true)}
                  />
                  <FieldLabel htmlFor="return-after-resolution">{m.staff_triage_continue()}</FieldLabel>
                </Field>
              </div>
            ) : null
          }
          onConfirmed={() => {
            setSettled(true);
            if (!onContinue || !advance || !isCurrent() || !continuation.current) return false;
            onContinue(continuation.current);
            return true;
          }}
          report={report}
          currentContext={
            !currentAvailable ? (
              <p role="status" className="text-sm text-muted-foreground">
                {currentState === 'taken-down'
                  ? m.moderation_target_taken_down()
                  : currentState === 'erased'
                    ? m.moderation_target_deleted()
                    : currentState === 'withheld'
                      ? m.moderation_target_withheld()
                      : m.moderation_target_unavailable()}
              </p>
            ) : threadId ? (
              <nav aria-label={m.moderation_current_destination()}>
                <a className={moderationLink} href={threadLocation(getLocale(), { id: threadId }, undefined, postId)}>
                  {postId ? m.moderation_signals_open() : m.board_feed_open_thread()}
                </a>
              </nav>
            ) : null
          }
          target={currentAvailable ? target : undefined}
          revision={revision}
          takenDown={takenDown}
          onTakenDown={() => setTakenDown(true)}
          onAction={onAction}
          intentOwner={controller}
          bulkBlocked={controller.individualBlocked(report.id)}
          {...(reportedRevisionState !== undefined ? { reportedRevisionState } : {})}
          {...(actionAdvice ? { actionAdvice } : {})}
          {...(observe ? { observe } : {})}
        />
      </div>
    </AuthoringDepartureBoundary>
  );
}

export function WorkbenchCaseStatus({
  state,
  queueHref,
  onRetry,
  onRestart,
  onReturnQueue,
}: {
  state: 'loading' | 'denied' | 'stale' | 'error' | 'unavailable' | 'empty';
  queueHref: string;
  onRetry?: () => void;
  onRestart?: () => void;
  onReturnQueue?: (source?: HTMLElement) => void;
}) {
  const message =
    state === 'loading'
      ? m.moderation_queue_loading()
      : state === 'denied'
        ? m.moderation_queue_read_denied()
        : state === 'stale'
          ? m.moderation_queue_stale()
          : state === 'empty'
            ? m.moderation_reports_empty()
            : state === 'error'
              ? m.moderation_queue_error()
              : m.moderation_target_unavailable();
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5 py-3 sm:py-6">
      <WorkbenchCaseReturnLink href={queueHref} {...(onReturnQueue ? { onReturnQueue } : {})}>
        {m.moderation_workbench_history_return()}
      </WorkbenchCaseReturnLink>
      <h1 className="text-2xl font-semibold">{m.moderation_queue_submission()}</h1>
      <ModerationReadNotice message={message} role={state === 'loading' || state === 'empty' ? 'status' : 'alert'}>
        {state === 'stale' && onRestart ? (
          <Button className={moderationControl} variant="outline" onClick={onRestart}>
            {m.moderation_queue_restart()}
          </Button>
        ) : state === 'error' && onRetry ? (
          <Button className={moderationControl} variant="outline" onClick={onRetry}>
            {m.moderation_queue_retry()}
          </Button>
        ) : null}
      </ModerationReadNotice>
    </div>
  );
}

function WorkbenchCaseReturnLink({
  href,
  onReturnQueue,
  children,
}: {
  href: string;
  onReturnQueue?: (source?: HTMLElement) => void;
  children: ReactNode;
}) {
  const tasks = useCaseReturn();
  const departure = useAuthoringDeparture(
    false,
    false,
    `workbench-case-return:${href}`,
    undefined,
    undefined,
    undefined,
    reportReviewDepartureMessages(),
    reportReviewNavigationContext,
  );
  return (
    <a
      className={moderationLink}
      href={tasks?.href ?? href}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          (!tasks && !onReturnQueue) ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        const source = event.currentTarget;
        departure.requestNavigation(tasks?.back ?? (() => onReturnQueue?.(source)));
      }}
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      {tasks?.label ?? children}
    </a>
  );
}
