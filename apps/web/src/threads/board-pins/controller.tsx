import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Menu } from '@rezics/ui/menu';
import { ShieldIcon } from 'lucide-react';
import {
  createElement,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { browserObservation, readerSessionSource, type BrowserSession } from '../../reader/lifetime/index';
import type { BoardPinAdviceSelection } from './advice';
import {
  BoardPinCommandCaller,
  unavailableBoardPinProducer,
  joinBoardPinPage,
  type BoardPinAction,
  type BoardPinBoardRead,
  type BoardPinFeedState,
  type BoardPinProducer,
  type BoardPinRowStatus,
  type BoardPinSender,
  type BoardPinThread,
} from './contract';
import type { BoardQuestionStatus } from '../board-question-status';

type SessionValue = BrowserSession;

type SessionObservation = {
  id: number;
  read(): SessionValue | undefined;
  healthy(): boolean;
  snapshot(): number;
  serverSnapshot(): number;
  subscribe(listener: () => void): () => void;
};

let nextSessionObservationId = 0;
let nextProducerId = 0;
const producerIds = new WeakMap<object, number>();

function producerId(producer: BoardPinProducer): number {
  const existing = producerIds.get(producer);
  if (existing !== undefined) return existing;
  const id = ++nextProducerId;
  producerIds.set(producer, id);
  return id;
}

function observeSession(client: QueryClient | undefined): SessionObservation {
  const id = ++nextSessionObservationId;
  if (!client) {
    return {
      id,
      read: () => undefined,
      healthy: () => false,
      snapshot: () => 0,
      serverSnapshot: () => 0,
      subscribe: () => () => {},
    };
  }

  const shared = browserObservation(client);
  const session = readerSessionSource(client);
  const state = () => shared.getSnapshot();
  const snapshot = () => {
    const current = state();
    return current.state === 'signed-in' ? current.observation.id : 0;
  };
  return {
    id,
    read() {
      const current = state();
      const value = session.read();
      return current.state === 'signed-in' &&
        value?.state === 'signed-in' &&
        value.subject === current.observation.subject
        ? value
        : undefined;
    },
    healthy: () => state().state === 'signed-in',
    snapshot,
    serverSnapshot: () => 0,
    subscribe: (listener) => shared.subscribe(listener),
  };
}

function currentSender(observation: SessionObservation): BoardPinSender | null {
  const value = observation.read();
  if (
    !observation.healthy() ||
    value?.state !== 'signed-in' ||
    typeof value.subject !== 'string' ||
    value.subject.length === 0 ||
    typeof value.csrfToken !== 'string' ||
    value.csrfToken.length === 0
  )
    return null;
  return Object.freeze({ subject: value.subject, csrfToken: value.csrfToken });
}

export type BoardPinVisit = {
  key: string;
  observation: SessionObservation;
  revision: number;
  sender: BoardPinSender | null;
};

/** A cache replacement retires the page's private command recovery, including away/back transitions. */
export function useBoardPinVisit(senderOverride?: BoardPinSender): BoardPinVisit {
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => observeSession(client), [client]);
  const revision = useSyncExternalStore(observation.subscribe, observation.snapshot, observation.serverSnapshot);
  const sender = senderOverride ?? currentSender(observation);
  return {
    observation,
    revision,
    sender,
    key: JSON.stringify([observation.id, revision, sender?.subject ?? null, sender?.csrfToken ?? null]),
  };
}

export function boardPinVisitKey(input: {
  boardId: string;
  sort?: 'active' | 'hot' | 'new';
  cursor?: string;
  questionStatus?: BoardQuestionStatus;
  producer: BoardPinProducer;
  visit: BoardPinVisit;
}): string {
  return JSON.stringify([
    input.visit.key,
    input.boardId,
    input.sort ?? null,
    input.cursor ?? null,
    input.questionStatus ?? null,
    producerId(input.producer),
  ]);
}

export type BoardPinPageController = {
  state: BoardPinFeedState;
  rowStatuses: Readonly<Record<string, BoardPinRowStatus | undefined>>;
  sender: BoardPinSender | null;
  needsRestart: boolean;
  malformed: boolean;
  refresh(): void;
  start(threadId: string, action: BoardPinAction): boolean;
  retry(threadId: string): boolean;
};

function unresolvedCommand(status: BoardPinRowStatus | undefined) {
  return status?.state === 'submitting' || status?.state === 'unknown' || status?.state === 'unavailable';
}

export function useBoardPinPage(input: {
  boardId: string;
  threadIds: readonly string[];
  sort?: 'active' | 'hot' | 'new';
  cursor?: string;
  questionStatus?: BoardQuestionStatus;
  adviceSelection?: BoardPinAdviceSelection;
  adviceGeneration?: number;
  producer?: BoardPinProducer;
  visit: BoardPinVisit;
  sourceCurrent?: () => boolean;
  onApplied?: () => void;
  onBoardRead?: (result: Extract<BoardPinBoardRead, { state: 'ready' }>) => BoardPinAdviceSelection | undefined;
}): BoardPinPageController {
  const producer = input.producer ?? unavailableBoardPinProducer;
  const threadKey = JSON.stringify(input.threadIds);
  const threadIds = useMemo(() => [...input.threadIds], [threadKey]);
  const snapshot = (): BoardPinFeedState => {
    if (threadIds.length === 0) return { state: 'empty' };
    return input.adviceSelection && producer.inspectSelected ? { state: 'preparing' } : { state: 'unavailable' };
  };
  const [state, setState] = useState<BoardPinFeedState>(snapshot);
  const [rowStatuses, setRowStatuses] = useState<Record<string, BoardPinRowStatus | undefined>>({});
  const [needsRestart, setNeedsRestart] = useState(false);
  const [malformed, setMalformed] = useState(false);
  const [adviceRefreshNonce, setAdviceRefreshNonce] = useState(0);
  const [freshSelection, setFreshSelection] = useState<{
    serial: number;
    selection?: BoardPinAdviceSelection;
  } | null>(null);
  const live = useRef(false);
  const readController = useRef<AbortController | null>(null);
  const adviceController = useRef<AbortController | null>(null);
  const adviceGeneration = useRef(0);
  // Every displayed row shares one pin generation and one capacity decision.
  const actionablePage = useRef<BoardPinFeedState | null>(null);
  const caller = useRef<BoardPinCommandCaller | null>(null);
  const desiredCommandScope = useRef('');
  const callerCommandScope = useRef('');
  const desiredAdviceKey = useRef('');
  const activeAdviceKey = useRef('');
  const restartAfterCommand = useRef(false);
  const refreshRef = useRef(async () => {});
  const sourceCurrent = useRef(input.sourceCurrent);
  sourceCurrent.current = input.sourceCurrent;

  const keepRetry = (current: Record<string, BoardPinRowStatus | undefined>) =>
    Object.fromEntries(Object.entries(current).filter(([, status]) => unresolvedCommand(status)));

  const refresh = async () => {
    if (!isAdviceCurrent()) return;
    actionablePage.current = null;
    adviceController.current?.abort();
    adviceGeneration.current += 1;
    if (!producer.readBoard) {
      setState({ state: 'preparing' });
      setAdviceRefreshNonce((current) => current + 1);
      return;
    }
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    setState({ state: 'preparing' });
    try {
      const omitCursor = restartAfterCommand.current || !input.cursor;
      const result = await producer.readBoard({
        boardId: input.boardId,
        ...(input.sort ? { sort: input.sort } : {}),
        ...(!omitCursor && input.cursor ? { cursor: input.cursor } : {}),
        ...(input.questionStatus === undefined ? {} : { questionStatus: input.questionStatus }),
        signal: controller.signal,
      });
      if (controller.signal.aborted || !isAdviceCurrent()) return;
      if (result.state === 'restart') {
        setNeedsRestart(true);
        setMalformed(false);
        setState({ state: 'stale' });
        return;
      }
      if (result.state === 'malformed') {
        setMalformed(true);
        setState({ state: 'unavailable' });
        return;
      }
      if (result.state !== 'ready' || result.boardId !== input.boardId) {
        setState(result.state === 'denied' ? result : { state: 'unavailable' });
        return;
      }
      restartAfterCommand.current = false;
      setNeedsRestart(false);
      setMalformed(false);
      const selection = input.onBoardRead?.(result);
      const serial = adviceRefreshNonce + 1;
      setFreshSelection({ serial, ...(selection ? { selection } : {}) });
      setAdviceRefreshNonce(serial);
    } catch {
      if (!controller.signal.aborted && isAdviceCurrent()) setState({ state: 'unavailable' });
    }
  };
  refreshRef.current = refresh;

  const selectedForInspection =
    freshSelection?.serial === adviceRefreshNonce ? freshSelection.selection : input.adviceSelection;
  const adviceKey = JSON.stringify([
    input.boardId,
    input.visit.key,
    producerId(producer),
    // An identical Home selection can have new permissions. Keep uncertain commands on their original key.
    input.adviceGeneration,
    selectedForInspection ?? null,
  ]);
  const commandScopeKey = JSON.stringify([
    input.boardId,
    input.visit.key,
    producerId(producer),
    selectedForInspection?.selected ?? null,
  ]);
  desiredAdviceKey.current = adviceKey;
  desiredCommandScope.current = commandScopeKey;
  if (!activeAdviceKey.current) activeAdviceKey.current = adviceKey;
  if (!callerCommandScope.current) callerCommandScope.current = commandScopeKey;
  const isCommandCurrent = () =>
    live.current &&
    sourceCurrent.current?.() !== false &&
    input.visit.observation.snapshot() === input.visit.revision &&
    commandScopeKey === desiredCommandScope.current &&
    callerCommandScope.current === commandScopeKey;
  const isAdviceCurrent = () => isCommandCurrent() && activeAdviceKey.current === desiredAdviceKey.current;
  const makeCaller = () =>
    new BoardPinCommandCaller(producer, isCommandCurrent, (threadId, status, result) => {
      if (!isCommandCurrent()) return;
      setRowStatuses((current) => ({ ...current, [threadId]: status }));
      if (status.state === 'submitting' || status.state === 'conflict' || status.state === 'denied') {
        // Consume this page before a second confirmation can run, even before the next render.
        actionablePage.current = null;
        setState({ state: 'stale' });
        return;
      }
      if (result?.state !== 'applied' || result.boardId !== input.boardId) return;
      if (!producer.readBoard) {
        input.onApplied?.();
        if (selectedForInspection?.pinRevision === undefined) {
          if (isAdviceCurrent()) queueMicrotask(() => void refreshRef.current());
        } else if (isAdviceCurrent()) setState({ state: 'unavailable' });
        return;
      }
      if (input.cursor) {
        restartAfterCommand.current = true;
        setNeedsRestart(true);
        if (isAdviceCurrent()) setState({ state: 'stale' });
        return;
      }
      if (isAdviceCurrent()) setState({ state: 'preparing' });
      queueMicrotask(() => void refreshRef.current());
    });

  useEffect(() => {
    live.current = true;
    caller.current = makeCaller();
    return () => {
      live.current = false;
      readController.current?.abort();
      readController.current = null;
      adviceController.current?.abort();
      adviceController.current = null;
      adviceGeneration.current += 1;
      caller.current?.retire();
      caller.current = null;
    };
    // Later changes to the selected sources or session replace the caller in the scope effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeAdviceKey.current === adviceKey && callerCommandScope.current === commandScopeKey) return;
    adviceController.current?.abort();
    readController.current?.abort();
    adviceGeneration.current += 1;
    if (callerCommandScope.current !== commandScopeKey) {
      caller.current?.retire();
      caller.current = makeCaller();
      callerCommandScope.current = commandScopeKey;
      setRowStatuses({});
    } else setRowStatuses(keepRetry);
    activeAdviceKey.current = adviceKey;
    setNeedsRestart(false);
    setMalformed(false);
    setState(snapshot());
    // Cohort identity owns command recovery; pin generation also invalidates advice and refresh work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adviceKey, commandScopeKey]);
  useEffect(() => {
    if (!live.current) return;
    adviceController.current?.abort();
    actionablePage.current = null;
    const controller = new AbortController();
    adviceController.current = controller;
    const generation = ++adviceGeneration.current;
    const selection = selectedForInspection;
    const sender = input.visit.sender;
    const inspectSelected = producer.inspectSelected;
    if (!selection || !sender || !inspectSelected) {
      if (isAdviceCurrent()) setState(threadIds.length === 0 ? { state: 'empty' } : { state: 'unavailable' });
      return () => controller.abort();
    }
    setState({ state: 'preparing' });
    void (async () => {
      try {
        const result = await inspectSelected(
          {
            boardId: input.boardId,
            viewerId: sender.subject,
            selected: selection.selected,
            ...(selection.pinRevision === undefined ? {} : { pinRevision: selection.pinRevision }),
            signal: controller.signal,
          },
          sender,
        );
        if (controller.signal.aborted || generation !== adviceGeneration.current || !isAdviceCurrent()) return;
        if (result.state === 'stale') {
          restartAfterCommand.current = true;
          setNeedsRestart(true);
          setState({ state: 'stale' });
          return;
        }
        if (result.state !== 'ready') {
          setState(result);
          return;
        }
        if (
          result.boardId !== input.boardId ||
          result.viewer.id !== sender.subject ||
          (selection.pinRevision !== undefined && result.pinRevision !== selection.pinRevision)
        ) {
          setState({ state: 'unavailable' });
          return;
        }
        const selectedIds = selection.selected.map((reference) => reference.threadId);
        const next = joinBoardPinPage(input.boardId, selectedIds, result);
        actionablePage.current = next;
        setState(next);
        if (next.state === 'ready') setRowStatuses(keepRetry);
      } catch {
        if (!controller.signal.aborted && generation === adviceGeneration.current && isAdviceCurrent())
          setState({ state: 'unavailable' });
      }
    })();
    return () => {
      controller.abort();
      if (adviceController.current === controller) adviceController.current = null;
    };
    // Selection values are represented by adviceKey; the visit key binds the observed credentials.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adviceKey, adviceRefreshNonce]);

  const unresolved = Object.values(rowStatuses).some(unresolvedCommand);
  const start = (threadId: string, action: BoardPinAction) => {
    const sender = input.visit.sender;
    const row = state.state === 'ready' ? state.byThreadId.get(threadId) : undefined;
    if (
      !isAdviceCurrent() ||
      !sender ||
      state.state !== 'ready' ||
      state.management !== 'allowed' ||
      !row?.actions.includes(action) ||
      unresolved ||
      actionablePage.current !== state ||
      !caller.current
    )
      return false;
    void caller.current.start({ boardId: input.boardId, threadId, action, sender });
    return true;
  };

  const retry = (threadId: string) => {
    const status = rowStatuses[threadId];
    if (!isCommandCurrent() || (status?.state !== 'unknown' && status?.state !== 'unavailable')) return false;
    caller.current?.retry(threadId);
    return true;
  };

  const matchesCurrentAdvice = activeAdviceKey.current === adviceKey && callerCommandScope.current === commandScopeKey;
  return {
    state: !matchesCurrentAdvice ? { state: 'preparing' } : unresolved ? { state: 'stale' } : state,
    rowStatuses: matchesCurrentAdvice ? rowStatuses : {},
    sender: input.visit.sender,
    needsRestart: matchesCurrentAdvice && needsRestart,
    malformed: matchesCurrentAdvice && malformed,
    refresh: () => void refresh(),
    start,
    retry,
  };
}

export function BoardPinPageStatus({ state, onRetry }: { state: BoardPinFeedState; onRetry(): void }): ReactNode {
  let message: string | null = null;
  if (state.state === 'preparing') message = m.board_pin_preparing();
  else if (state.state === 'denied') message = m.board_pin_read_denied();
  else if (state.state === 'unavailable') message = m.board_pin_unavailable();
  else if (state.state === 'ready' && state.management === 'denied') message = m.board_pin_read_only();
  else if (state.state === 'ready' && state.capacityFull) message = m.board_pin_full();
  if (!message) return null;
  return createElement(
    'div',
    { className: 'flex min-w-0 flex-wrap items-center gap-2', 'data-slot': 'board-pin-status' },
    createElement('p', { role: 'status', className: 'min-w-0 text-sm text-muted-foreground' }, message),
    state.state === 'preparing' || state.state === 'empty'
      ? null
      : createElement(
          Button,
          {
            type: 'button',
            variant: 'outline',
            onClick: onRetry,
          },
          m.board_community_retry(),
        ),
  );
}

export function BoardPinBadge({ pinned }: { pinned: boolean }): ReactNode {
  return pinned ? createElement(Badge, { variant: 'secondary' }, m.board_pin_badge()) : null;
}

export function BoardPinThreadControls({
  discussionTitle,
  menu = false,
  row,
  management,
  sender,
  status,
  onChange,
  onRetry,
  onRefresh,
}: {
  discussionTitle: string;
  menu?: boolean;
  row?: BoardPinThread;
  management: 'allowed' | 'denied' | null;
  sender: BoardPinSender | null;
  status?: BoardPinRowStatus;
  onChange(action: BoardPinAction): void;
  onRetry(): void;
  onRefresh(): void;
}): ReactNode {
  const confirmationId = useId();
  const [proposal, setProposal] = useState<{
    row: BoardPinThread;
    action: BoardPinAction;
    title: string;
  } | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const previousPending = useRef<BoardPinAction | null>(null);
  const action: BoardPinAction | null = row ? (row.pinned ? 'unpin' : 'pin') : null;
  const actionable = Boolean(row && action && management === 'allowed' && sender && row.actions.includes(action));
  const blocked = status !== undefined && status.state !== 'applied';
  const pending =
    actionable &&
    !blocked &&
    proposal &&
    proposal.row === row &&
    proposal.title === discussionTitle &&
    proposal.action === action
      ? proposal.action
      : null;
  const propose = () => {
    if (row && action) setProposal({ row, action, title: discussionTitle });
  };
  useEffect(() => {
    if (proposal && !pending) setProposal(null);
  }, [proposal, pending]);
  useEffect(() => {
    if (previousPending.current && !pending) {
      (statusRef.current ?? toggleRef.current)?.focus();
    }
    previousPending.current = pending;
  }, [pending]);
  const confirmTitle = pending === 'unpin' ? m.board_pin_confirm_title_unpin() : m.board_pin_confirm_title_pin();
  const describe = (change: BoardPinAction) =>
    change === 'unpin'
      ? m.board_pin_confirm_unpin({ title: discussionTitle })
      : m.board_pin_confirm_pin({ title: discussionTitle });
  const statusText = status
    ? status.state === 'submitting'
      ? m.board_pin_saving()
      : status.state === 'applied'
        ? status.action === 'pin'
          ? m.board_pin_pinned()
          : m.board_pin_unpinned()
        : status.state === 'denied'
          ? m.board_pin_action_denied()
          : status.state === 'conflict'
            ? m.board_pin_conflict()
            : status.state === 'unknown'
              ? m.board_pin_unknown()
              : m.board_pin_action_unavailable()
    : null;
  const label = m.board_pin_controls({ title: discussionTitle });
  const actionLabel = action === 'pin' ? m.board_pin_pin() : m.board_pin_unpin();
  return createElement(
    'div',
    {
      className: 'flex min-w-0 max-w-full flex-wrap items-center gap-2',
      role: 'group',
      'aria-label': label,
      'aria-busy': status?.state === 'submitting',
    },
    actionable && !blocked && action && menu
      ? createElement(Menu, {
          title: label,
          entries: [{ type: 'item', label: actionLabel, onSelect: propose }],
          trigger: createElement(
            Button,
            {
              ref: toggleRef,
              type: 'button',
              variant: 'ghost',
              size: 'icon-sm',
              'aria-label': label,
              ...{ 'data-board-pin-focus': 'toggle' },
            },
            createElement(ShieldIcon, { 'aria-hidden': true }),
          ),
        })
      : actionable && !blocked && action
        ? createElement(
            Button,
            {
              ref: toggleRef,
              type: 'button',
              variant: 'outline',
              className: 'h-auto min-h-7 max-w-full whitespace-normal',
              ...{ 'data-board-pin-focus': 'toggle' },
              'aria-expanded': pending === action,
              'aria-controls': confirmationId,
              onClick: pending ? () => setProposal(null) : propose,
            },
            actionLabel,
          )
        : null,
    pending && actionable && !blocked && row
      ? createElement(
          'div',
          {
            id: confirmationId,
            'data-slot': 'board-pin-confirmation',
            role: 'group',
            'aria-labelledby': `${confirmationId}-title`,
            'aria-describedby': `${confirmationId}-description`,
            className: 'min-w-0 max-w-full basis-full space-y-2 rounded-md bg-muted/40 p-3 [overflow-wrap:anywhere]',
          },
          createElement('h4', { id: `${confirmationId}-title`, className: 'font-medium' }, confirmTitle),
          createElement(
            'p',
            { id: `${confirmationId}-description`, className: 'text-sm text-muted-foreground' },
            describe(pending),
          ),
          createElement(
            'div',
            { className: 'flex min-w-0 flex-wrap gap-2' },
            createElement(
              Button,
              {
                type: 'button',
                variant: 'outline',
                className: 'h-auto min-h-7 max-w-full whitespace-normal',
                onClick: () => setProposal(null),
              },
              m.board_pin_cancel(),
            ),
            createElement(
              Button,
              {
                type: 'button',
                className: 'h-auto min-h-7 max-w-full whitespace-normal',
                onClick: () => {
                  const confirmed = pending;
                  if (!confirmed) return;
                  onChange(confirmed);
                  setProposal(null);
                },
              },
              m.board_pin_confirm(),
            ),
          ),
        )
      : null,
    statusText
      ? createElement(
          'span',
          {
            ref: statusRef,
            id: `${confirmationId}-status`,
            role: 'status',
            tabIndex: -1,
            className: 'min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]',
          },
          status?.state === 'unknown' || status?.state === 'unavailable'
            ? `${describe(status.action)} ${statusText}`
            : statusText,
        )
      : null,
    status?.state === 'unknown' || status?.state === 'unavailable'
      ? createElement(
          Button,
          {
            type: 'button',
            variant: 'outline',
            ...{ 'data-board-pin-focus': 'retry' },
            'aria-describedby': `${confirmationId}-status`,
            onClick: onRetry,
          },
          m.editorial_retry(),
        )
      : status?.state === 'conflict' || status?.state === 'denied'
        ? createElement(
            Button,
            {
              type: 'button',
              variant: 'outline',
              ...{ 'data-board-pin-focus': 'refresh' },
              onClick: onRefresh,
            },
            m.board_pin_refresh(),
          )
        : null,
  );
}
