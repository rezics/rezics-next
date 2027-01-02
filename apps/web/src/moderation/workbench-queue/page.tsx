import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { QueryClientContext } from '@tanstack/react-query';
import { csrfHeaders } from '../../session/browser-state';
import { readWithin } from '../../kernel/read-deadline';
import { appealTarget, type Appeal } from '../appeals-read';
import type { RejectedResolution } from '../appeal-resolution';
import { actionOnReport } from '../actions';
import { createPrivateReaderLifetime, privateReaderSessionSource } from '../private-reader-lifetime';
import type { ReportQueueAction } from '../reports-view-action';
import { createWorkbenchSelection, WorkbenchSelectionBoundary } from '../workbench-selection';
import { workbenchReadKey, workbenchSearch, workbenchWithoutContinuation, type WorkbenchSearch } from './scope';
import { privateReaderHeaders } from '../private-reader-origin';
import type { BulkOutcome } from '../reports-bulk-action';
import { ReportsBulkReceipt } from '../reports-bulk-controls';
import {
  loadWorkbench,
  prepareWorkbenchRead,
  type WorkbenchCaseReference,
  type WorkbenchRead,
  type WorkbenchReader,
} from './read';
import { WorkbenchView, type WorkbenchCaseActivation } from './view';
import { workbenchHistoryWindows } from '../workbench-history/window-history';
import {
  isWorkbenchHistoryTransition,
  workbenchQueueWindowHistory,
  workbenchReaderFence,
  type WorkbenchWindowMove,
} from './window-history';

const nativeReportAction: ReportQueueAction = (data) => actionOnReport({ data, headers: csrfHeaders() });

const nativeWorkbenchRead: WorkbenchReader = (search, signal, headers) =>
  loadWorkbench({ data: search, ...(signal ? { signal } : {}), ...(headers ? { headers } : {}) });

type AppealConflict = { attempt: RejectedResolution; inspection: string };

function inspectionKey(appeal: Appeal | null | undefined) {
  if (!appeal?.source) return;
  const target = appealTarget(appeal);
  if (!target) return;
  return JSON.stringify([
    appeal.id,
    appeal.decisionId,
    appeal.createdAt,
    appeal.decision.revisionId,
    appeal.decision.postRestriction,
    target.kind,
    target.id,
    appeal.source.partition,
    appeal.source.epoch,
  ]);
}

export function WorkbenchPage({
  page,
  search,
  onSearch,
  onRetry,
  onRefresh,
  onAction,
  onOpenCase,
  navigation,
  read = nativeWorkbenchRead,
}: {
  page: WorkbenchRead;
  search: WorkbenchSearch;
  onSearch: (search: WorkbenchSearch) => void;
  onRetry?: () => void;
  onRefresh?: () => Promise<void>;
  onAction?: ReportQueueAction;
  onOpenCase?: (item: WorkbenchCaseReference, href: string) => void;
  navigation?: {
    isCurrent: () => boolean;
    subscribe: (retire: () => void) => () => void;
    visitId?: string;
    isReloading?: () => boolean;
  };
  read?: WorkbenchReader;
}) {
  const client = useContext(QueryClientContext);
  const windowHistory = useMemo(() => (client ? workbenchQueueWindowHistory(client) : undefined), [client]);
  const historyWindows = useMemo(() => (client ? workbenchHistoryWindows(client) : undefined), [client]);
  const historyRevision = useSyncExternalStore(
    historyWindows?.subscribe ?? (() => () => {}),
    historyWindows?.snapshot ?? (() => 0),
    () => 0,
  );
  const windowRevision = useSyncExternalStore(
    windowHistory?.subscribe ?? (() => () => {}),
    windowHistory?.snapshot ?? (() => 0),
    () => 0,
  );
  const [replacement, setReplacement] = useState<{
    original: WorkbenchRead;
    page: WorkbenchRead;
    conflict?: AppealConflict;
  }>();
  const [lastBatch, setLastBatch] = useState<{ original: WorkbenchRead; items: BulkOutcome[] }>();
  const [reading, setReading] = useState(false);
  const readingRef = useRef(false);
  const request = useRef<AbortController | null>(null);
  const unresolved = useRef(false);
  const [refreshBlocked, setRefreshBlocked] = useState(false);
  const boundary = useRef<HTMLDivElement>(null);
  const recovery = useRef<{ cancel: () => void; focus: boolean } | null>(null);
  const data = replacement?.original === page ? replacement.page : page;
  const previousConflict = replacement?.original === page ? replacement.conflict : undefined;
  const inspection = inspectionKey(data.selectedAppeal);
  const owner = useMemo(() => {
    if (typeof window === 'undefined' || !client) return undefined;
    return createPrivateReaderLifetime(client, page, workbenchReadKey(search), navigation);
  }, [client, page, search, navigation, read]);
  const version = useSyncExternalStore(owner?.subscribe ?? (() => () => {}), owner?.snapshot ?? (() => 0), () => 0);
  useEffect(() => () => owner?.retire(), [owner]);
  const locale = useRef(page.locale ?? getLocale());
  if (getLocale() !== locale.current) owner?.retire();
  const retired = Boolean(owner && (!owner.healthy() || (search.history && !owner.available()))) && version >= 0;
  const admitted = !owner || owner.available();
  const directorySource = useRef(data.directory?.state === 'ready' ? data.directory.source : null);
  const changedSource =
    data.directory?.state === 'ready' &&
    directorySource.current !== null &&
    data.directory.source !== directorySource.current;
  if (data.directory?.state === 'ready' && directorySource.current === null)
    directorySource.current = data.directory.source;
  useLayoutEffect(() => {
    if (retired) request.current?.abort();
    return () => request.current?.abort();
  }, [owner, retired]);
  useEffect(() => () => recovery.current?.cancel(), [owner]);
  const view = retired
    ? {
        ...data,
        search,
        state: 'denied' as const,
        cases: [],
        reports: [],
        appeals: [],
        selectedTarget: null,
        selectedAppeal: null,
        realms: [],
        boards: [],
        next: null,
        realmsNext: null,
        boardsNext: null,
        directory: undefined,
        history: undefined,
      }
    : {
        ...data,
        search,
        ...(data.directory && (!admitted || changedSource)
          ? {
              directory: {
                state: changedSource ? ('stale' as const) : ('preparing' as const),
                items: [] as [],
                next: null,
              },
            }
          : {}),
      };
  const isCurrent = () =>
    !retired && getLocale() === locale.current && (!owner || (owner.available() && owner.isCurrent()));
  const currentRef = useRef(isCurrent);
  currentRef.current = isCurrent;
  const identity = `${view.generation}:${view.readKey}:${search.queue}:${view.state}`;
  const generation = useRef<{ identity: string; controller: ReturnType<typeof createWorkbenchSelection> } | null>(null);
  if (!generation.current || generation.current.identity !== identity) {
    generation.current?.controller.retire();
    generation.current = {
      identity,
      controller: createWorkbenchSelection(view.reports ?? [], search, () => currentRef.current()),
    };
  }
  const controller = generation.current.controller;
  const batchPhase = useSyncExternalStore(
    controller.subscribe,
    () => controller.getSnapshot().phase,
    () => 'selecting' as const,
  );
  const batchResults = batchPhase === 'running' || batchPhase === 'complete';
  const windowVisitId = owner?.available() && isCurrent() ? navigation?.visitId : undefined;
  const windowFence = workbenchReaderFence(page, locale.current);
  const queueWindow = useMemo(
    () => (view.state === 'denied' ? undefined : windowHistory?.view(windowVisitId, search, view.state)),
    [windowHistory, windowRevision, windowVisitId, search, view.state],
  );
  const historyWindow = useMemo(
    () => (search.history ? historyWindows?.view(windowVisitId, search, view) : undefined),
    [historyWindows, historyRevision, windowVisitId, search, view.history, view.state],
  );
  // The child reports pending synchronously, before React renders another refresh control.
  function unresolvedChanged(value: boolean) {
    unresolved.current = value;
    setRefreshBlocked(value);
  }
  async function refresh(keyboard = false) {
    if (
      !isCurrent() ||
      unresolved.current ||
      readingRef.current ||
      controller.unresolved() ||
      controller.needsDecision()
    )
      return;
    const batch = controller.getSnapshot();
    if (batch.refreshing && batch.items.length && owner && client && data.readerOrigin) {
      windowHistory?.beginMove({
        visitId: navigation?.visitId,
        search,
        fence: windowFence,
        move: 'refresh',
        keyboard: false,
      });
      setLastBatch({ original: page, items: batch.items.map(({ position, state }) => ({ position, state })) });
      await retryInspection(undefined, { keyboard, origin: data.readerOrigin });
    } else await onRefresh?.();
  }
  async function readMore(cursor: string | undefined, signal: AbortSignal) {
    if (!isCurrent() || !owner || !data.readerOrigin) return;
    const input = workbenchSearch({ ...search, directoryCursor: cursor });
    const ticket = owner.ticket();
    const headers = await privateReaderHeaders(data.readerOrigin, workbenchReadKey(input));
    signal.throwIfAborted();
    if (!owner.owns(ticket) || !isCurrent()) return;
    const next = await readWithin((deadline) => read(input, deadline, headers), signal, 10_000);
    signal.throwIfAborted();
    if (!owner.owns(ticket) || !isCurrent()) return;
    if (
      next.readKey !== workbenchReadKey(input) ||
      (next.locale !== undefined && next.locale !== locale.current) ||
      !(await owner.accepts(next))
    ) {
      owner.retire();
      return;
    }
    if (!owner.owns(ticket) || !isCurrent()) return;
    if (next.state === 'ready') return next.directory;
    return { state: next.state, items: [] as [], next: null };
  }
  function navigateSearch(next: WorkbenchSearch) {
    if (!isCurrent()) return;
    historyWindows?.prepare(navigation?.visitId, search, next, data, locale.current);
    if (windowHistory) {
      if (isWorkbenchHistoryTransition(search, next)) windowHistory.beginHistory(navigation?.visitId, search, next);
      else windowHistory.clearForVisit(navigation?.visitId);
    }
    onSearch(next);
  }
  function historyMove(
    move: WorkbenchWindowMove | 'retry',
    source?: HTMLButtonElement,
    keyboard = false,
    targetPage?: number,
  ) {
    if (!isCurrent()) return;
    const next = historyWindows?.begin(
      navigation?.visitId,
      search,
      data,
      locale.current,
      move,
      source,
      keyboard,
      targetPage,
    );
    if (!next) return;
    if (move === 'retry') onRetry?.();
    else if (move === 'refresh') void refresh();
    else navigateSearch(next);
  }
  function closeHistory(source: HTMLButtonElement, keyboard: boolean) {
    if (!isCurrent() || !search.historyDecision) return;
    const next = workbenchSearch({ ...search, historyDecision: undefined });
    // A keyboard Close uses the same focus eligibility as a window movement.
    historyWindows?.begin(navigation?.visitId, search, data, locale.current, 'refresh', source, keyboard);
    historyWindows?.closing(search.historyDecision);
    navigateSearch(next);
  }
  function windowMove(move: WorkbenchWindowMove, source?: HTMLButtonElement, keyboard = false, targetPage?: number) {
    if (!isCurrent() || !windowHistory || !navigation?.visitId || !windowFence) return;
    if (move === 'next' && (!data.next || data.next.length > 4096)) return;
    if (move === 'previous' && windowHistory.previousAddress(navigation.visitId, search, targetPage) === undefined)
      return;
    if (
      !windowHistory.beginMove({
        visitId: navigation.visitId,
        search,
        fence: windowFence,
        move,
        targetPage,
        ...(source ? { source } : {}),
        keyboard,
      })
    )
      return;
    if (move === 'refresh') {
      void refresh();
      return;
    }
    if (move === 'first') {
      const first = workbenchWithoutContinuation(search);
      if (search.cursor) onSearch(first);
      else void refresh();
      return;
    }
    if (move === 'next') {
      onSearch(workbenchSearch({ ...search, cursor: data.next }));
      return;
    }
    const cursor = windowHistory.previousAddress(navigation.visitId, search, targetPage);
    onSearch(workbenchSearch({ ...search, cursor: cursor ?? undefined }));
  }
  function retryWindow(source?: HTMLButtonElement, keyboard = false) {
    if (!isCurrent() || !windowHistory || !navigation?.visitId || !windowFence) return;
    const origin = lastBatch?.original === page ? data.readerOrigin : null;
    if (
      !windowHistory.beginRetry({
        visitId: navigation.visitId,
        search,
        fence: windowFence,
        ...(source ? { source } : {}),
        keyboard: origin ? false : keyboard,
      })
    )
      return;
    if (origin) void retryInspection(undefined, { origin, keyboard });
    else onRetry?.();
  }
  function openCase(item: WorkbenchCaseActivation, href: string, source?: HTMLAnchorElement, keyboard = false) {
    if (!isCurrent()) return;
    if (item.kind === 'report' && windowHistory && navigation?.visitId && windowFence)
      windowHistory.beginCaseDeparture({
        visitId: navigation.visitId,
        search,
        fence: windowFence,
        reportId: item.id,
        ...(item.relatedAnchorId ? { relatedAnchorId: item.relatedAnchorId } : {}),
      });
    if (item.kind === 'appeal' && windowHistory && navigation?.visitId)
      windowHistory.beginAppealDeparture({
        visitId: navigation.visitId,
        page: data,
        search,
        appealId: item.id,
        locale: locale.current,
        ...(source ? { source } : {}),
        keyboard,
      });
    onOpenCase?.(item, href);
  }
  function returnAppeal(appealId: string, _source: HTMLAnchorElement, event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!isCurrent() || unresolved.current || readingRef.current) return;
    windowHistory?.beginAppealReturn({
      visitId: navigation?.visitId,
      page: data,
      search,
      appealId,
      locale: locale.current,
    });
    onSearch(workbenchSearch({ ...search, case: '' }));
  }
  async function retryInspection(
    event?: MouseEvent<HTMLButtonElement>,
    followUp?: { keyboard: boolean; origin: NonNullable<WorkbenchRead['readerOrigin']>; conflict?: AppealConflict },
  ) {
    if (!isCurrent() || unresolved.current || readingRef.current) return;
    recovery.current?.cancel();
    const control = event?.currentTarget;
    const handoff = {
      focus: followUp?.keyboard ?? (event?.detail === 0 && document.activeElement === control),
      cancel() {
        handoff.focus = false;
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', keydown, true);
        document.removeEventListener('focusin', focusin, true);
      },
    };
    const cancel = () => handoff.cancel();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') cancel();
    };
    const focusin = (event: FocusEvent) => {
      if (event.target !== control && event.target !== document.body) cancel();
    };
    recovery.current = handoff;
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('focusin', focusin, true);
    const ticket = owner?.ticket();
    const input = Object.freeze({ ...search });
    const controller = new AbortController();
    request.current = controller;
    const stopSession = client
      ? privateReaderSessionSource(client).subscribe(() => {
          if (!isCurrent()) controller.abort();
        })
      : () => {};
    const stopNavigation = navigation?.subscribe(() => controller.abort());
    readingRef.current = true;
    setReading(true);
    try {
      const next =
        followUp && client
          ? await prepareWorkbenchRead(
              client,
              input,
              async (address, signal) => {
                const headers = await privateReaderHeaders(followUp.origin, workbenchReadKey(address));
                signal?.throwIfAborted();
                if (!isCurrent() || !owner?.owns(ticket!)) throw new Error('Retired queue');
                return readWithin((deadline) => read(address, deadline, headers), signal, 10_000);
              },
              controller.signal,
            )
          : await read(input, controller.signal);
      controller.signal.throwIfAborted();
      if (!isCurrent() || (owner && !owner.owns(ticket!))) return;
      if (
        next.readerBinding?.retired ||
        (followUp?.conflict &&
          next.state === 'ready' &&
          (!next.nativeSession || inspectionKey(next.selectedAppeal) !== followUp.conflict.inspection)) ||
        next.readKey !== workbenchReadKey(input) ||
        (next.locale !== undefined && next.locale !== locale.current) ||
        (owner && !(await owner.accepts(next)))
      ) {
        owner?.retire();
        handoff.cancel();
        return;
      }
      controller.signal.throwIfAborted();
      if (followUp && next.generation === data.generation) throw new Error('Reused queue');
      if (isCurrent() && (!owner || owner.owns(ticket!)))
        setReplacement({
          original: page,
          page: next,
          ...(followUp?.conflict && next.state !== 'denied' ? { conflict: followUp.conflict } : {}),
        });
    } catch {
      if (!controller.signal.aborted && isCurrent() && (!owner || owner.owns(ticket!)))
        setReplacement({
          original: page,
          ...(followUp?.conflict ? { conflict: followUp.conflict } : {}),
          page: {
            ...data,
            state: data.directory ? 'ready' : 'unavailable',
            directory: data.directory ? { state: 'unavailable', items: [], next: null } : undefined,
            cases: [],
            reports: [],
            appeals: [],
            selectedAppeal: null,
            selectedTarget: null,
            next: null,
            history: undefined,
          },
        });
    } finally {
      stopSession();
      stopNavigation?.();
      if (request.current === controller) request.current = null;
      readingRef.current = false;
      if (isCurrent()) setReading(false);
      else handoff.cancel();
    }
  }
  useLayoutEffect(() => {
    if (owner && (!owner.available() || getLocale() !== locale.current || navigation?.isCurrent() === false)) {
      // Invalidation retires the reader before the same visit can admit its replacement.
      // Keep coordinates and focus pending until admission checks the new reader fence.
      if (navigation?.isCurrent() !== false && !navigation?.isReloading?.() && !owner.healthy()) {
        historyWindows?.clear();
        windowHistory?.clearForVisit(navigation?.visitId);
        windowHistory?.clearAppealForVisit(navigation?.visitId);
      }
      return;
    }
    // The first render can be verified before subscription mounts the interactive rows.
    if (owner && !owner.isCurrent()) return;
    const historyFocus = historyWindows?.admit(
      navigation?.visitId,
      search,
      data,
      locale.current,
      !owner || owner.available(),
    );
    const appealFocus =
      search.queue === 'appeals'
        ? windowHistory?.admitAppeal({
            visitId: navigation?.visitId,
            page: data,
            search,
            locale: locale.current,
            admitted: !owner || owner.available(),
          })
        : null;
    const focus = windowHistory?.admitQueue({
      visitId: navigation?.visitId,
      page: data,
      search,
      locale: locale.current,
      admitted: !owner || owner.available(),
    });
    const appealTarget =
      appealFocus?.kind === 'appeal-return'
        ? [...(boundary.current?.querySelectorAll<HTMLAnchorElement>('[data-workbench-appeal-activator]') ?? [])].find(
            (link) => link.dataset.workbenchAppealActivator === encodeURIComponent(appealFocus.appealId),
          )
        : null;
    if (focus) {
      const relatedToggle =
        focus.kind === 'case-return' && focus.relatedAnchorId
          ? boundary.current?.querySelector<HTMLButtonElement>(
              `[data-workbench-related-activator="${encodeURIComponent(focus.relatedAnchorId)}"]:enabled`,
            )
          : null;
      const returnTarget =
        focus.kind === 'case-return' && focus.reportId
          ? boundary.current?.querySelector<HTMLAnchorElement>(
              `[data-workbench-report-activator="${encodeURIComponent(focus.reportId)}"]`,
            )
          : null;
      const queueHeading = boundary.current?.querySelector<HTMLElement>('[data-workbench-current-queue]');
      const next =
        focus.kind === 'case-return' && focus.advance
          ? [
              ...(boundary.current?.querySelectorAll<HTMLAnchorElement>('[data-workbench-report-activator]') ?? []),
            ].find((link) => link.dataset.workbenchReportActivator !== encodeURIComponent(focus.reportId))
          : null;
      (
        next ??
        relatedToggle ??
        returnTarget ??
        queueHeading ??
        boundary.current?.querySelector<HTMLElement>('article')
      )?.focus();
    } else if (historyFocus) {
      const row = historyFocus.row
        ? [...(boundary.current?.querySelectorAll<HTMLElement>('[data-history-receipt]') ?? [])].find(
            (element) => element.dataset.historyReceipt === historyFocus.row,
          )
        : null;
      (row ?? boundary.current?.querySelector<HTMLElement>('#workbench-history-heading'))?.focus();
    } else appealTarget?.focus();
    // A direct visit or pointer navigation has no focus ticket to restore.
  }, [owner, data, search, navigation?.visitId, version]);
  useLayoutEffect(() => {
    const handoff = recovery.current;
    if (!handoff || reading || !isCurrent()) return;
    const focus = handoff.focus;
    handoff.cancel();
    recovery.current = null;
    if (focus) {
      const target =
        boundary.current?.querySelector<HTMLElement>('[data-appeal-change]') ??
        boundary.current?.querySelector<HTMLElement>('[data-bulk-receipt]') ??
        boundary.current?.querySelector<HTMLButtonElement>('[data-workbench-retry]') ??
        (view.state === 'ready' ? boundary.current?.querySelector<HTMLElement>('article') : null);
      target?.focus();
    }
  }, [reading, view.generation, view.state]);
  useLayoutEffect(() => {
    controller.attach();
    return () => controller.detach();
  }, [controller]);
  useEffect(
    () => () => {
      controller.retire();
    },
    [controller],
  );
  const submit: ReportQueueAction = async (command) => {
    if (!isCurrent()) return;
    if (owner && !owner.canCommand()) return { ok: false, state: 'forbidden' };
    setLastBatch(undefined);
    return (onAction ?? nativeReportAction)(command);
  };
  const receipt =
    lastBatch?.original === page && admitted && !retired && view.state !== 'denied' ? lastBatch.items : null;
  return (
    <WorkbenchSelectionBoundary>
      <div ref={boundary} aria-busy={!retired && reading}>
        {reading && receipt ? (
          <div className="mx-auto w-full min-w-0 max-w-5xl">
            <ReportsBulkReceipt items={receipt} />
          </div>
        ) : null}
        {reading && !retired ? (
          <p role="status">{receipt ? m.moderation_bulk_refreshing() : m.moderation_workbench_preparing()}</p>
        ) : null}
        {retired && page.directory && onRetry ? (
          <section className="space-y-3">
            <p role="status">{m.moderation_directory_retired()}</p>
            <Button
              className="ui-control"
              onClick={() => {
                if (!navigation || navigation.isCurrent()) onRetry();
              }}
            >
              {m.moderation_directory_restart()}
            </Button>
          </section>
        ) : null}
        {reading && receipt ? null : (
          <WorkbenchView
            key={identity}
            page={view}
            {...(owner && data.directory ? { readMore } : {})}
            onSearch={navigateSearch}
            onOpenCase={openCase}
            onReturnAppeal={returnAppeal}
            selection={controller}
            onAction={submit}
            isCurrent={isCurrent}
            {...(receipt ? { dismissals: receipt } : {})}
            {...(queueWindow ? { queueWindow: batchResults ? { ...queueWindow, refresh: false } : queueWindow } : {})}
            {...(historyWindow ? { historyWindow, onHistoryMove: historyMove, onHistoryClose: closeHistory } : {})}
            {...(windowHistory && windowVisitId ? { onWindowMove: windowMove } : {})}
            {...(queueWindow?.retry ? { retryWindow: queueWindow.retry, onRetryWindow: retryWindow } : {})}
            onUnresolvedAppealChange={unresolvedChanged}
            {...(owner && client && page.readerOrigin && inspection && view.nativeSession && !retired
              ? {
                  appealConflict: {
                    ...(previousConflict ? { previousAttempt: previousConflict.attempt } : {}),
                    onConflict: (attempt: RejectedResolution, keyboard: boolean) =>
                      void retryInspection(undefined, {
                        keyboard,
                        origin: page.readerOrigin!,
                        conflict: { attempt, inspection },
                      }),
                  },
                }
              : {})}
            refreshBlocked={refreshBlocked}
            onRestart={() => onSearch(workbenchWithoutContinuation(search))}
            {...(!reading &&
            ((search.queue === 'appeals' && search.case) ||
              (view.directory && view.directory.state !== 'ready' && view.directory.state !== 'stale'))
              ? {
                  onRetry: (event?: MouseEvent<HTMLButtonElement>) =>
                    void retryInspection(
                      event,
                      previousConflict && page.readerOrigin
                        ? {
                            keyboard: event?.detail === 0 && document.activeElement === event.currentTarget,
                            origin: page.readerOrigin,
                            conflict: previousConflict,
                          }
                        : undefined,
                    ),
                }
              : !reading && onRetry
                ? {
                    onRetry: () => {
                      if (!unresolved.current && isCurrent()) onRetry();
                    },
                  }
                : {})}
            {...(onRefresh && !reading ? { onRefresh: refresh } : {})}
          />
        )}
      </div>
    </WorkbenchSelectionBoundary>
  );
}
