import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { FilterOption, FilterPanel } from '@rezics/ui/filter-panel';
import { ListToolbar } from '@rezics/ui/toolbar';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { RetainedPageNumbers } from '../search/visited-page-navigation';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { numberedPageClass, PageButton, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { getLocale } from '../paraglide/runtime.js';
import { DiscussionViews } from '../community';
import { AccountConfirmationDialog } from '../accounts/confirmation-dialog';
import { useWatchSelection } from './watch-selection';
import { useClassificationRefresh } from '../community/realm-community/classification-refresh';
import { useWatchChoiceAdmission } from '../threads/board-watch/choice-admission';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { m } from '../paraglide/messages.js';
import { useSettingsDisposal, useSettingsSessionOwner } from './settings-session-owner';
import { useSettingsNavigationDraft } from './ports/navigation-draft';
import { usePreferenceRetry } from './preferences';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { WatchController, type WatchReturnReceipt } from './watch-controller';
import { readWatchInventory, removeWatchSubscription } from './actions';
import type { WatchManagementIO } from './watch-native';

const controlClass = 'ui-control text-start';

type BoardPlace = Readonly<{ placeId: string; title: string | null }>;

function admittedBoardPlace(target: { title: string; href: string } | null): BoardPlace | undefined {
  if (!target || !('place' in target)) return;
  const { place } = target;
  if (
    !place ||
    typeof place !== 'object' ||
    !('placeId' in place) ||
    typeof place.placeId !== 'string' ||
    !('title' in place) ||
    (typeof place.title !== 'string' && place.title !== null)
  )
    return;
  return { placeId: place.placeId, title: place.title };
}

function boardPlaceLabel(place: BoardPlace) {
  return place.placeId === PAGE_GLOBAL_CONTEXT
    ? m.board_directory_global()
    : m.game_visit_realm({ realm: place.title ?? m.threads_untitled() });
}

const nativeWatchManagement: WatchManagementIO = {
  read: ({ accountId, kind, limit, cursor, signal }) =>
    readWatchInventory({ data: { accountId, kind, limit, cursor }, signal }),
  stop: ({ accountId, watchId, kind, expectedRevision, idempotencyKey }, csrfToken) =>
    removeWatchSubscription({
      data: { accountId, watchId, kind, expectedRevision, idempotencyKey, csrfToken },
      headers: { 'X-CSRF-Token': csrfToken },
    }),
};

type WatchesSectionProps = {
  active?: boolean;
  io?: WatchManagementIO | undefined;
  initialReturn?: WatchReturnReceipt | null;
  onVisitTarget?: (receipt: WatchReturnReceipt, href: string) => boolean;
};

function createController(
  io: WatchManagementIO,
  owner: NonNullable<ReturnType<typeof useSettingsSessionOwner>>,
  ambient: ReturnType<typeof useSettingsAmbient>,
) {
  return new WatchController(
    io,
    {
      subject: owner.subject ?? '',
      readCurrent: owner.readCurrent,
      credential: owner.credential,
      subscribe: owner.subscribe,
    },
    ambient,
    owner,
  );
}

/** Visited Settings panels keep this controller and its unresolved command alive across category changes. */
export function WatchesSection({
  active = true,
  io = nativeWatchManagement,
  initialReturn = null,
  onVisitTarget,
}: WatchesSectionProps) {
  const ambient = useSettingsAmbient();
  const owner = useSettingsSessionOwner(undefined);
  const [entry, setEntry] = useState(() => ({
    io,
    owner,
    controller: owner ? createController(io, owner, ambient) : null,
  }));
  if (!owner) return null;
  if (entry.io !== io || entry.owner !== owner) {
    setEntry({ io, owner, controller: createController(io, owner, ambient) });
    return null;
  }
  if (!entry.controller) return null;
  return (
    <OwnedWatches
      active={active}
      accountId={owner.subject ?? ''}
      current={owner.readCurrent}
      controller={entry.controller}
      initialReturn={initialReturn}
      onVisitTarget={onVisitTarget}
    />
  );
}

function OwnedWatches({
  active,
  accountId,
  current,
  controller,
  initialReturn,
  onVisitTarget,
}: {
  active: boolean;
  accountId: string;
  current: () => boolean;
  controller: WatchController;
  initialReturn: WatchReturnReceipt | null;
  onVisitTarget?: WatchesSectionProps['onVisitTarget'];
}) {
  useWatchChoiceAdmission(accountId, controller.observeChoices);
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  useVisibleRead(controller, active && state.checkCurrent ? 0 : null, () => void controller.refresh());

  useClassificationRefresh(
    state.rows.some((row) => !!row.target?.scope),
    controller.refresh,
  );
  const rows = useRef<HTMLUListElement>(null);
  const selectPage = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const progress = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState({ kind: state.kind, title: '', unavailable: false });
  if (filter.kind !== state.kind) setFilter({ kind: state.kind, title: '', unavailable: false });
  const fold = (value: string) => value.normalize().toLocaleLowerCase(getLocale());
  const title = fold(filter.title.trim());
  const filtered = filter.unavailable || !!title;
  const visible = state.rows.filter((row) => {
    if (filter.unavailable) return row.target === null || !!row.target.scope?.incomplete;
    if (!title) return true;
    if (!row.target) return false;
    const place = row.kind === 'publication' ? admittedBoardPlace(row.target) : undefined;
    return (
      fold(row.target.title).includes(title) ||
      row.target.scope?.names.some((name) => fold(name).includes(title)) ||
      (!!place && fold(boardPlaceLabel(place)).includes(title))
    );
  });
  const selection = useWatchSelection(controller, state, heading, visible);
  const changeFilter = (title: string, unavailable: boolean) => {
    if (controller.snapshot() !== state || state.write === 'sending' || selection.reviewing) return;
    selection.reset();
    setFilter({ kind: state.kind, title, unavailable });
  };
  const pendingStatus = useRef<HTMLParagraphElement>(null);
  const returnStop = useRef<HTMLButtonElement>(null);
  const retryOriginal = useRef<HTMLButtonElement>(null);
  const stopButtons = useRef(new Map<string, HTMLButtonElement>());
  const boardConfirmation = useRef<{ title: string; place: BoardPlace } | null>(null);
  const focusMovement = useRef(0);
  const returnMovement = useRef(0);
  const ignoredFocus = useRef<EventTarget | null>(null);
  const continuation = useRef<
    | { kind: 'window'; movement: number }
    | { kind: 'stop'; movement: number; subscriptionId: string; index: number }
    | null
  >(null);
  useLayoutEffect(controller.mount, [controller]);
  useSettingsDisposal(controller.retire);
  useSettingsNavigationDraft('watches', state.command !== null, controller.needsDecision, controller);
  useEffect(() => {
    const moved = (event: FocusEvent) => {
      if (event.target === ignoredFocus.current) {
        ignoredFocus.current = null;
        return;
      }
      focusMovement.current++;
    };
    document.addEventListener('focusin', moved, true);
    return () => document.removeEventListener('focusin', moved, true);
  }, []);
  useEffect(() => {
    if (controller.snapshot().read !== 'idle') return;
    if (initialReturn) {
      returnMovement.current = focusMovement.current;
      void controller.returnTo(initialReturn);
    } else void controller.first();
  }, [controller, initialReturn]);
  useEffect(() => {
    if (state.read !== 'ready') boardConfirmation.current = null;
  }, [state.read]);
  useLayoutEffect(() => {
    const receipt = state.returnFocus;
    if (!receipt) return;
    if (receipt.focusRequested && focusMovement.current === returnMovement.current && !controller.snapshot().retired) {
      if (receipt.outcome === 'restored' && returnStop.current && !returnStop.current.disabled)
        returnStop.current.focus();
      else heading.current?.focus();
    }
    controller.finishReturnFocus();
  }, [controller, state.returnFocus]);
  const focusRow = (index: number, preferredId?: string) => {
    const current = controller.snapshot();
    if (current.retired) return;
    const rows = visible;
    const preferred = preferredId ? rows.find((row) => row.subscriptionId === preferredId) : undefined;
    const row = preferred ?? rows[Math.min(index, rows.length - 1)];
    const button = row ? stopButtons.current.get(row.subscriptionId) : undefined;
    if (button && !button.disabled) button.focus();
    else heading.current?.focus();
  };
  const focusHeading = () => {
    if (!controller.snapshot().retired) heading.current?.focus();
  };
  const focusPendingStatus = () => {
    const target = pendingStatus.current;
    if (!target) return;
    ignoredFocus.current = target;
    target.focus();
    if (ignoredFocus.current === target) ignoredFocus.current = null;
  };
  const rememberWindowFocus = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 && document.activeElement === event.currentTarget)
      continuation.current = { kind: 'window', movement: focusMovement.current };
  };
  const rememberStopFocus = (event: MouseEvent<HTMLButtonElement>, subscriptionId: string) => {
    if (event.detail !== 0 || document.activeElement !== event.currentTarget) return;
    const rows = visible;
    continuation.current = {
      kind: 'stop',
      movement: focusMovement.current,
      subscriptionId,
      index: Math.max(
        0,
        rows.findIndex((row) => row.subscriptionId === subscriptionId),
      ),
    };
  };
  useLayoutEffect(() => {
    const pending = continuation.current;
    if (!pending) return;
    if (!active || state.retired || pending.movement !== focusMovement.current) {
      continuation.current = null;
      return;
    }
    if (pending.kind === 'window') {
      if (state.read === 'loading') {
        focusPendingStatus();
        return;
      }
      if (state.read === 'idle') return;
      continuation.current = null;
      if (state.read === 'ready' && state.returnFocus) {
        // Retrying a failed return must not hand focus to an unrelated subscription.
        if (state.returnFocus.outcome === 'restored' && returnStop.current && !returnStop.current.disabled)
          returnStop.current.focus();
        else focusHeading();
      } else if (state.read === 'ready') focusRow(0);
      else focusHeading();
      return;
    }
    if (state.write === 'sending' || state.checkCurrent || state.read === 'loading') {
      focusPendingStatus();
      return;
    }
    continuation.current = null;
    if (state.write === 'uncertain') {
      if (controller.canRetryOriginal()) retryOriginal.current?.focus();
      else focusHeading();
    } else if (state.write === 'removed_current') {
      focusRow(pending.index, pending.subscriptionId);
    } else if (state.write === 'removed_original' || state.write === 'conflict') {
      focusHeading();
    } else if (state.write === 'removed') {
      focusRow(pending.index);
    } else if (state.rows.some((row) => row.subscriptionId === pending.subscriptionId)) {
      focusRow(pending.index, pending.subscriptionId);
    } else focusHeading();
  }, [active, controller, focusHeading, focusPendingStatus, focusRow, state]);
  const readWaiting = usePreferenceRetry(undefined, state.readRetryAt);
  const writeWaiting = usePreferenceRetry(undefined, state.writeRetryAt);
  if (state.retired) return null;
  const reading = state.checkCurrent || state.read === 'idle' || state.read === 'loading';
  const failed =
    (state.read === 'failed' && !state.checkCurrent) ||
    state.read === 'unavailable' ||
    state.read === 'denied' ||
    state.read === 'invalid_cursor';
  const disabled = !!state.command || !controller.canRemove();
  const readText =
    state.read === 'denied'
      ? m.settings_watches_denied()
      : state.read === 'invalid_cursor'
        ? m.settings_watches_invalid_cursor()
        : state.read === 'unavailable'
          ? m.settings_watches_unavailable()
          : m.settings_watches_failed_text();
  const writeText =
    state.write === 'denied'
      ? m.settings_watches_remove_denied()
      : state.write === 'conflict'
        ? m.settings_watches_conflict()
        : m.settings_watches_rejected();
  const pending = state.command;
  const pendingRow =
    pending && !reading
      ? state.rows.find(
          (row) =>
            row.subscriptionId === pending.watchId &&
            row.kind === pending.kind &&
            row.revision === pending.expectedRevision,
        )
      : undefined;
  const confirmedBoard =
    state.read === 'ready' &&
    state.kind === 'publication' &&
    (state.write === 'removed' || state.write === 'removed_current')
      ? boardConfirmation.current
      : null;
  const movePage = (event: MouseEvent<HTMLButtonElement>, move: () => Promise<void>) => {
    if (!controller.ownsPage(state)) return;
    rememberWindowFocus(event);
    // A sticky control can be used halfway through a long list. Start the new page at its first row.
    if (event.detail !== 0) rows.current?.scrollIntoView?.({ block: 'start' });
    void move();
  };
  const pagingDisabled = readWaiting || state.write === 'sending';
  const pageLabel = (page: number) => m.subject_connections_page_status({ page });
  const position = state.position;
  const earliest = position === null ? null : position - state.previous.length;
  const firstRetained = earliest !== null && earliest <= 2 ? 1 : earliest;
  const turn = (target: number) => {
    if (target === 1) return controller.first();
    if (position !== null && target < position) return controller.previous(position - target);
    return controller.next();
  };
  const guardPage = (event: SyntheticEvent) => {
    if (controller.ownsPage(state)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <section id="watches" aria-labelledby="settings-watches-heading" className="scroll-mt-6">
      <ContentSection>
        <ContentSectionHeader>
          <ContentSectionTitle>
            <h2
              ref={heading}
              id="settings-watches-heading"
              tabIndex={-1}
              className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {m.settings_watches_heading()}
            </h2>
          </ContentSectionTitle>
          <ContentSectionDescription>{m.settings_watches_text()}</ContentSectionDescription>
        </ContentSectionHeader>
        <ContentSectionBody className="min-w-0 space-y-5">
          <FilterPanel
            placement="top"
            role="group"
            aria-label={m.settings_watches_heading()}
            className="flex flex-wrap items-center gap-2 space-y-0"
          >
            {(['thread', 'publication'] as const).map((kind) => (
              <FilterOption
                key={kind}
                selected={state.kind === kind}
                disabled={
                  readWaiting || state.read === 'loading' || state.command !== null || state.write === 'sending'
                }
                onClick={(event) => {
                  if (state.kind !== kind) rememberWindowFocus(event);
                  void controller.selectKind(kind);
                }}
              >
                {kind === 'thread' ? m.settings_watches_thread() : m.settings_watches_board()}
              </FilterOption>
            ))}
            <DiscussionViews accountId={accountId} current={current} />
          </FilterPanel>
          {state.returnOutcome === 'restored' ? (
            <p role="status">{m.settings_watches_returned()}</p>
          ) : state.returnOutcome === 'changed' ? (
            <p role="status">{m.settings_watches_changed()}</p>
          ) : state.returnOutcome === 'withheld' ? (
            <p role="status">{m.settings_watches_withheld()}</p>
          ) : state.returnOutcome ? (
            <p role="status">{m.settings_watches_return_missing()}</p>
          ) : null}
          {state.batch ? (
            <p ref={progress} role="status" tabIndex={-1} className="text-sm font-medium">
              {m.settings_watches_batch_progress({
                confirmed: state.batch.confirmed,
                total: state.batch.total,
                unsent: state.batch.total - state.batch.attempted,
              })}
              {pendingRow ? (
                <bdi className="block wrap-anywhere">
                  {pendingRow.target?.title || m.settings_watches_target_unavailable()}
                </bdi>
              ) : null}
            </p>
          ) : null}
          {state.write === 'sending' ? (
            <p
              ref={pendingStatus}
              role="status"
              tabIndex={-1}
              className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {m.settings_watches_stopping()}
            </p>
          ) : null}
          {state.write === 'removed_original' ? <p role="status">{m.settings_watches_original_stopped()}</p> : null}
          {(!state.batch && state.write === 'removed') || state.write === 'removed_current' ? (
            <p role="status">
              {state.write === 'removed' ? m.settings_watches_removed() : m.settings_watches_removed_current()}
              {confirmedBoard ? (
                <span className="block font-medium">
                  {confirmedBoard.title}
                  <span className="block text-sm text-muted-foreground">{boardPlaceLabel(confirmedBoard.place)}</span>
                </span>
              ) : null}
            </p>
          ) : null}
          {state.write === 'rejected' || state.write === 'conflict' || state.write === 'denied' ? (
            <Alert variant="destructive">
              <AlertDescription className="space-y-3">
                <p
                  data-response-status={state.writeProblem?.status ?? ''}
                  data-response-code={state.writeProblem?.code ?? ''}
                  data-retry-after={state.writeProblem?.retryAfter}
                >
                  {writeText}
                </p>
                {writeWaiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
              </AlertDescription>
            </Alert>
          ) : null}
          {state.write === 'uncertain' ? (
            <Alert variant="destructive">
              <AlertTitle>{m.settings_watches_uncertain_title()}</AlertTitle>
              <AlertDescription className="space-y-3">
                <p
                  data-response-status={state.writeProblem?.status ?? ''}
                  data-response-code={state.writeProblem?.code ?? ''}
                  data-retry-after={state.writeProblem?.retryAfter}
                >
                  {m.settings_watches_uncertain_text()}
                </p>
                {!state.batch && pendingRow?.target ? (
                  <bdi className="block wrap-anywhere">{pendingRow.target.title}</bdi>
                ) : null}
                {!pendingRow && !reading && state.read === 'ready' ? <p>{m.settings_watches_retry_scope()}</p> : null}
                {writeWaiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
                <Button
                  ref={retryOriginal}
                  className={controlClass}
                  variant="outline"
                  disabled={state.checkCurrent || !controller.canRetryOriginal()}
                  onClick={(event) => {
                    if (!controller.ownsPage(state) || !controller.canRetryOriginal()) return;
                    const command = state.command;
                    if (command) {
                      rememberStopFocus(event, command.watchId);
                      const row = state.rows.find(
                        (candidate) =>
                          candidate.subscriptionId === command.watchId &&
                          candidate.kind === command.kind &&
                          candidate.revision === command.expectedRevision,
                      );
                      const place = row?.kind === 'publication' ? admittedBoardPlace(row.target) : undefined;
                      boardConfirmation.current =
                        row?.target && !row.target.scope && place !== undefined
                          ? { title: row.target.title, place }
                          : null;
                    }
                    void controller.retryOriginal();
                  }}
                >
                  {m.settings_watches_retry_original()}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {writeWaiting && !['uncertain', 'rejected', 'conflict', 'denied'].includes(state.write) ? (
            <p role="status">{m.settings_retry_wait()}</p>
          ) : null}
          {reading ? (
            <p
              ref={pendingStatus}
              role="status"
              aria-busy="true"
              tabIndex={-1}
              className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {m.settings_watches_loading()}
            </p>
          ) : null}
          {failed ? (
            <Alert variant="destructive">
              <AlertTitle>{m.settings_watches_failed_title()}</AlertTitle>
              <AlertDescription className="space-y-3">
                <p
                  data-response-status={state.readProblem?.status ?? ''}
                  data-response-code={state.readProblem?.code ?? ''}
                  data-retry-after={state.readProblem?.retryAfter}
                >
                  {readText}
                </p>
                {readWaiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
                {state.read === 'invalid_cursor' ? (
                  <Button
                    className={controlClass}
                    variant="outline"
                    disabled={readWaiting || state.write === 'sending'}
                    onClick={(event) => {
                      rememberWindowFocus(event);
                      void controller.first();
                    }}
                  >
                    {m.settings_watches_restart()}
                  </Button>
                ) : (
                  <Button
                    className={controlClass}
                    variant="outline"
                    disabled={readWaiting || state.write === 'sending'}
                    onClick={(event) => {
                      rememberWindowFocus(event);
                      void controller.refresh();
                    }}
                  >
                    {m.settings_retry()}
                  </Button>
                )}
                {state.cursor !== null && (state.read === 'failed' || state.read === 'unavailable') ? (
                  <Button
                    className={controlClass}
                    variant="outline"
                    disabled={readWaiting || state.write === 'sending'}
                    onClick={(event) => {
                      rememberWindowFocus(event);
                      void controller.first();
                    }}
                  >
                    {m.settings_watches_first()}
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
          {state.read === 'ready' && (state.actions?.remove === 'denied' || !controller.canWrite()) ? (
            <Alert>
              <AlertDescription>{m.settings_watches_remove_denied()}</AlertDescription>
            </Alert>
          ) : null}
          {!reading && state.read === 'ready' ? (
            <>
              {state.rows.length > 0 || filtered ? (
                <ListToolbar
                  label={m.settings_watches_filter_title()}
                  className="gap-x-4 gap-y-2 text-sm"
                  fields={
                    <>
                      <Input
                        type="search"
                        className="min-w-0 flex-1 basis-56"
                        aria-label={m.settings_watches_filter_title()}
                        placeholder={m.settings_watches_filter_title()}
                        value={filter.title}
                        disabled={filter.unavailable || state.write === 'sending'}
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={1024}
                        onChange={(event) => changeFilter(event.currentTarget.value, false)}
                      />
                      <label className="flex min-h-10 items-center gap-2">
                        <Checkbox
                          checked={filter.unavailable}
                          disabled={state.write === 'sending'}
                          onCheckedChange={(checked) => changeFilter('', checked)}
                        />
                        {m.settings_watches_filter_unavailable()}
                      </label>
                      {filtered ? (
                        <p role="status" className="text-muted-foreground">
                          {m.settings_watches_filter_count({ shown: visible.length, total: state.rows.length })}
                        </p>
                      ) : null}
                    </>
                  }
                  actions={
                    selection.available &&
                    visible.length > 0 && (
                      <Button
                        type="button"
                        ref={selectPage}
                        variant="outline"
                        aria-pressed={selection.selected.length === visible.length}
                        className={controlClass}
                        onClick={selection.toggleAll}
                      >
                        {filtered
                          ? m.settings_watches_filter_select({ count: visible.length })
                          : m.settings_watches_batch_all()}
                      </Button>
                    )
                  }
                />
              ) : null}
              {(state.cursor !== null || state.next !== null) && (
                <PageNavigation
                  aria-label={m.settings_watches_heading()}
                  className="sticky top-[var(--shell-header-height,4rem)] z-10 items-center gap-0 border-y bg-background py-1"
                >
                  {state.cursor !== null && firstRetained !== 1 && (
                    <PageButton disabled={pagingDisabled} onClick={(event) => movePage(event, controller.first)}>
                      {m.settings_watches_first()}
                    </PageButton>
                  )}
                  {position !== null && firstRetained !== null ? (
                    <RetainedPageNumbers
                      page={position}
                      from={firstRetained}
                      to={position + (state.next !== null ? 1 : 0)}
                      position={pageLabel(position)}
                      busy={pagingDisabled}
                      onJump={(target) => {
                        if (!controller.ownsPage(state)) return;
                        continuation.current = { kind: 'window', movement: focusMovement.current };
                        void turn(target);
                      }}
                    >
                      {(target) => (
                        <PageButton
                          className={numberedPageClass}
                          aria-label={pageLabel(target)}
                          title={
                            target === position - 1
                              ? m.settings_watches_previous()
                              : target === position + 1
                                ? m.settings_watches_next()
                                : pageLabel(target)
                          }
                          disabled={pagingDisabled}
                          onClick={(event) => movePage(event, () => turn(target))}
                        >
                          {target}
                        </PageButton>
                      )}
                    </RetainedPageNumbers>
                  ) : (
                    <>
                      {!!state.previous.length && (
                        <PageButton
                          direction="previous"
                          compact
                          title={m.settings_watches_previous()}
                          disabled={pagingDisabled}
                          onClick={(event) => movePage(event, controller.previous)}
                        >
                          {m.settings_watches_previous()}
                        </PageButton>
                      )}
                      <PagePosition>{m.subject_connections_current_page()}</PagePosition>
                      {state.next !== null && (
                        <PageButton
                          direction="next"
                          compact
                          title={m.settings_watches_next()}
                          disabled={pagingDisabled}
                          onClick={(event) => movePage(event, controller.next)}
                        >
                          {m.settings_watches_next()}
                        </PageButton>
                      )}
                    </>
                  )}
                </PageNavigation>
              )}
              {state.rows.length === 0 ? (
                <p role="status">
                  {state.next !== null
                    ? m.settings_watches_sparse()
                    : state.cursor === null
                      ? m.settings_watches_empty()
                      : m.settings_watches_end()}
                </p>
              ) : visible.length === 0 ? (
                <p role="status">{m.settings_watches_filter_empty()}</p>
              ) : (
                <ul
                  ref={rows}
                  className="scroll-mt-32 divide-y divide-border [&_a]:scroll-mt-32 [&_button]:scroll-mt-32 [&_button]:scroll-mb-36 [&_a]:scroll-mb-36"
                  onClickCapture={guardPage}
                  onAuxClickCapture={guardPage}
                  onContextMenuCapture={guardPage}
                  onDragStartCapture={guardPage}
                >
                  {visible.map((row, index) => {
                    const target = row.target;
                    const place = row.kind === 'publication' ? admittedBoardPlace(target) : undefined;
                    const placeLabel = place === undefined ? null : boardPlaceLabel(place);
                    const titleId = `watch-title-${row.subscriptionId}`;
                    const placeId = `watch-place-${row.subscriptionId}`;
                    const stopLabelId = `watch-stop-${row.subscriptionId}`;
                    return (
                      <li
                        key={row.subscriptionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4"
                      >
                        {selection.available && row.remove === 'available' ? (
                          <Checkbox
                            checked={selection.selected.includes(row)}
                            onCheckedChange={(checked) => selection.toggle(row, checked)}
                            aria-label={m.settings_watches_batch_select({
                              number: index + 1,
                              title: target?.title || m.settings_watches_target_unavailable(),
                            })}
                            aria-describedby={placeLabel === null ? undefined : placeId}
                          />
                        ) : null}
                        <div className="min-w-0 flex-1 basis-48 space-y-1 break-words">
                          <p className="text-xs text-muted-foreground">
                            {row.kind === 'thread' ? m.settings_watches_thread() : m.settings_watches_board()}
                          </p>
                          {target ? (
                            <div className="space-y-1">
                              {onVisitTarget ? (
                                <Link
                                  to={target.href.split('?', 1)[0] as never}
                                  {...(target.href.includes('?')
                                    ? {
                                        search: Object.fromEntries(
                                          new URLSearchParams(target.href.split('?')[1]),
                                        ) as never,
                                      }
                                    : {})}
                                  aria-labelledby={placeLabel === null ? undefined : `${titleId} ${placeId}`}
                                  onClick={(event) => {
                                    if (
                                      event.defaultPrevented ||
                                      event.button !== 0 ||
                                      event.metaKey ||
                                      event.ctrlKey ||
                                      event.altKey ||
                                      event.shiftKey ||
                                      (event.currentTarget.target && event.currentTarget.target !== '_self')
                                    )
                                      return;
                                    const receipt = controller.captureReturn(
                                      row.subscriptionId,
                                      event.detail === 0 && document.activeElement === event.currentTarget,
                                    );
                                    if (!receipt || !onVisitTarget(receipt, target.href)) event.preventDefault();
                                  }}
                                  className="inline-flex max-w-full items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                                >
                                  <span id={titleId}>{target.title}</span>
                                </Link>
                              ) : (
                                <a
                                  href={target.href}
                                  aria-labelledby={placeLabel === null ? undefined : `${titleId} ${placeId}`}
                                  className="inline-flex max-w-full items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                                >
                                  <span id={titleId}>{target.title}</span>
                                </a>
                              )}
                              {placeLabel !== null ? (
                                <p id={placeId} className="text-sm text-muted-foreground">
                                  {placeLabel}
                                </p>
                              ) : null}
                              {target.scope && target.scope.names.length > 1 ? (
                                <ul className="space-y-0.5 text-sm wrap-anywhere">
                                  {target.scope.names.slice(0, 2).map((name) => (
                                    <li key={name}>
                                      <bdi>{name}</bdi>
                                    </li>
                                  ))}
                                  {target.scope.names.length > 2 ? (
                                    <li>
                                      <details>
                                        <NativeDisclosureSummary
                                          className="py-2 text-muted-foreground"
                                          moreLabel={m.disclosure_show_more()}
                                          lessLabel={m.disclosure_show_less()}
                                        />
                                        {target.scope.names.slice(2).map((name) => (
                                          <bdi className="block" key={name}>
                                            {name}
                                          </bdi>
                                        ))}
                                      </details>
                                    </li>
                                  ) : null}
                                </ul>
                              ) : null}
                              {target.scope?.incomplete ? (
                                <p className="text-sm text-muted-foreground">{m.board_watch_scope_partial()}</p>
                              ) : null}
                            </div>
                          ) : (
                            <>
                              <p className="font-medium">{m.settings_watches_target_unavailable()}</p>
                              <p className="text-sm text-muted-foreground">{m.settings_watches_access_lost()}</p>
                            </>
                          )}
                        </div>
                        <Button
                          ref={(button) => {
                            if (button) stopButtons.current.set(row.subscriptionId, button);
                            else stopButtons.current.delete(row.subscriptionId);
                            if (
                              state.returnFocus?.outcome === 'restored' &&
                              state.returnFocus.identity.subscriptionId === row.subscriptionId &&
                              state.returnFocus.identity.kind === row.kind &&
                              state.returnFocus.identity.revision === row.revision
                            )
                              returnStop.current = button;
                          }}
                          className={controlClass}
                          variant="outline"
                          aria-labelledby={
                            target && placeLabel !== null ? `${stopLabelId} ${titleId} ${placeId}` : undefined
                          }
                          disabled={disabled}
                          onClick={(event) => {
                            rememberStopFocus(event, row.subscriptionId);
                            const stopping = controller.stop(row.subscriptionId);
                            const command = controller.snapshot().command;
                            boardConfirmation.current =
                              command?.watchId === row.subscriptionId &&
                              command.kind === 'publication' &&
                              command.expectedRevision === row.revision &&
                              target &&
                              !target.scope &&
                              place !== undefined
                                ? { title: target.title, place }
                                : null;
                            void stopping;
                          }}
                        >
                          <span id={stopLabelId}>{m.settings_watches_stop()}</span>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap gap-3">
                <Button
                  className={`${controlClass} scroll-mb-36`}
                  variant="outline"
                  disabled={readWaiting || state.write === 'sending'}
                  onClick={(event) => {
                    rememberWindowFocus(event);
                    void controller.refresh();
                  }}
                >
                  {m.settings_watches_refresh()}
                </Button>
              </div>
              {selection.available && selection.selected.length > 0 && (
                <SelectionBar
                  floating
                  ariaLabel={m.settings_watches_heading()}
                  count={selection.selected.length}
                  label={(count) => (
                    <>
                      {state.kind === 'thread' ? m.settings_watches_thread() : m.settings_watches_board()}
                      <span className="sr-only"> {m.library_collection_selection_count({ count })}</span>
                    </>
                  )}
                  actions={null}
                  primaryAction={
                    <Button
                      type="button"
                      ref={reviewButton}
                      className="ui-control max-w-full text-start whitespace-normal"
                      onClick={() => selection.review(true)}
                    >
                      {m.settings_watches_batch_review({ count: selection.selected.length })}
                    </Button>
                  }
                  cancelLabel={m.settings_watches_batch_clear()}
                  onCancel={() => {
                    selection.clear();
                    selectPage.current?.focus();
                  }}
                  moreLabel={m.library_selection_more()}
                />
              )}
            </>
          ) : null}
          <AccountConfirmationDialog
            open={selection.reviewing}
            title={m.settings_watches_batch_title({ count: selection.selected.length })}
            description={m.settings_watches_batch_scope()}
            cancelLabel={m.action_cancel()}
            confirmLabel={m.settings_watches_stop()}
            onCancel={() => selection.review(false)}
            finalFocus={() => (selection.selected.length ? reviewButton.current : progress.current) ?? false}
            onConfirm={() => {
              boardConfirmation.current = null;
              selection.confirm();
            }}
          >
            <ol className="list-decimal space-y-2 ps-6 text-sm">
              {selection.selected.map((row) => {
                const place = row.kind === 'publication' ? admittedBoardPlace(row.target) : undefined;
                return (
                  <li key={row.subscriptionId} value={visible.indexOf(row) + 1}>
                    <bdi>{row.target?.title || m.settings_watches_target_unavailable()}</bdi>
                    <span className="block text-muted-foreground">
                      {place
                        ? boardPlaceLabel(place)
                        : row.kind === 'thread'
                          ? m.settings_watches_thread()
                          : m.settings_watches_board()}
                    </span>
                  </li>
                );
              })}
            </ol>
          </AccountConfirmationDialog>
        </ContentSectionBody>
      </ContentSection>
    </section>
  );
}
