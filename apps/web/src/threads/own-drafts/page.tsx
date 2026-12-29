import { datedChoices } from '../../dated-choices';
import { useRouter } from '@tanstack/react-router';
import { browserSessionOwner } from '../../session/browser-state';
import { restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { openDraftStudio, takeStudioReturn } from './studio-return';
import { ChevronRightIcon, RefreshCwIcon } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { fullDateTime } from '@rezics/ui/relative-time';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent as ReactFocusEvent, KeyboardEvent, MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { ShellPathLink } from '../../shell/path-link';
import { DraftDetails } from './details';
import { ResourceIdentifier } from '../../resource-identifier';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../authoring-departure';
import type { SavedWriting } from '../local-writing-draft';
import { threadLocation } from '../thread-href';
import { OwnDraftEditor } from './editor';
import { OwnDraftBodyPreview, OwnDraftCurrentPost } from './body-preview';
import { DraftFinder, matchingDrafts } from './finder';
import { draftDestination, DraftSaveTime, draftTitle } from './choices';
import {
  admittedOwnDraftAction,
  documentForInspection,
  indexOwnDraftPage,
  isOwnDraftCursor,
  isStudioDraft,
  moveOwnDraftCoordinates,
  ownDraftIdentityKey,
  readSelectedOwnDraft,
  type OwnDraftCoordinate,
  type OwnDraftEntry,
  type OwnDraftCommands,
  type OwnDraftIdentity,
  type OwnDraftIndex,
  type OwnDraftLocalWritingReader,
  type OwnDraftLocale,
  type OwnDraftMovement,
  type OwnDraftPageData,
  type OwnDraftReadback,
  type OwnDraftReader,
  type OwnDraftSelection,
} from './model';

type PageOperation = Readonly<{ id: number; target: OwnDraftCoordinate; movement: OwnDraftMovement }>;
type PageState =
  | null
  | { state: 'loading' | 'changed'; query: string }
  | {
      state: 'unavailable' | 'denied' | 'concealed' | 'stale';
      target: OwnDraftCoordinate;
      movement: OwnDraftMovement;
      query: string;
    }
  | {
      state: 'ready' | 'preparing';
      coordinate: OwnDraftCoordinate;
      page: OwnDraftPageData;
      index: OwnDraftIndex;
      query: string;
    };

function retainedQuery(page: PageState, movement: OwnDraftMovement) {
  return movement === 'refresh' ? (page?.query ?? '') : '';
}

type SelectionState =
  | { identityKey: string; entry: OwnDraftEntry; state: 'loading' }
  | { identityKey: string; entry: OwnDraftEntry; state: 'unavailable' }
  | { identityKey: string; state: 'concealed' | 'stale' }
  | { identityKey: string; entry: OwnDraftEntry; state: 'ready'; selection: OwnDraftSelection };

type LocalWritingState =
  | null
  | { key: string; state: 'loading' | 'none' | 'unavailable' }
  | { key: string; state: 'ready'; writing: SavedWriting };
type EraseIntent = Readonly<{
  postId: string;
  threadId: string;
  opening: boolean;
  revisionId: string;
  idempotencyKey: string;
  title: string;
  savedAt: string;
}>;
type EraseState =
  | { state: 'review' | 'sending' | 'uncertain'; intent: EraseIntent }
  | { state: 'refused'; reason: string };
type CommandFeedback = {
  intentId: number;
  action: 'save' | 'publish' | 'erase';
  postId: string;
  threadId: string;
  submitted: Pick<OwnDraftEntry, 'title' | 'revisionId' | 'savedAt'> & {
    source: 'server' | 'browser';
    sourceRevision: string;
  };
  state: 'acknowledged' | 'reading' | 'readback';
  readback?: OwnDraftReadback;
};
type FocusHandoff = {
  operationId: number;
  origin: Element | null;
  cancelled: boolean;
  listener: (event: FocusEvent) => void;
};

const control = 'ui-control shrink text-start leading-snug';
const restartControl = `${control} h-auto whitespace-normal`;
const frame = 'mx-auto w-full min-w-0 max-w-4xl space-y-5 wrap-anywhere';
const heading = 'scroll-mt-24 text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl';

function timestamp(value: string, locale: OwnDraftLocale): string {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return value;
  try {
    return fullDateTime(value, locale);
  } catch {
    return value;
  }
}

function kindLabel(entry: OwnDraftEntry, locale: OwnDraftLocale): string {
  return entry.kind === 'review' ? m.own_drafts_review({}, { locale }) : m.own_drafts_discussion({}, { locale });
}

function documentKindLabel(entry: OwnDraftEntry, locale: OwnDraftLocale): string {
  return entry.documentKind === 'reply' ? m.own_drafts_reply({}, { locale }) : m.own_drafts_opening({}, { locale });
}

function DraftDestination({ entry, locale }: { entry: OwnDraftEntry; locale: OwnDraftLocale }) {
  const path: `/${string}` = entry.board.realmId
    ? `/realms/${encodeURIComponent(entry.board.realmId)}`
    : '/discussions';
  return (
    <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
      {kindLabel(entry, locale)} · {documentKindLabel(entry, locale)} ·{' '}
      <ShellPathLink
        path={path}
        className="font-medium underline-offset-4 hover:underline focus-visible:underline"
        href={localizeHref(path, { locale })}
      >
        {draftDestination(entry, locale)}
      </ShellPathLink>
    </p>
  );
}

function DraftQueueRow({
  choice,
  locale,
  coordinate,
  openerId,
  canInspect,
  pending,
  onInspect,
  onStudio,
  accountId,
}: {
  choice: ReturnType<typeof datedChoices<OwnDraftEntry>>[number];
  locale: OwnDraftLocale;
  coordinate: OwnDraftCoordinate;
  openerId: string;
  canInspect: boolean;
  pending: boolean;
  onInspect: () => void;
  onStudio: (event: MouseEvent<HTMLAnchorElement>) => void;
  accountId: string;
}) {
  const { row: entry, title, repeated, detail } = choice;
  const studio = isStudioDraft(entry, accountId);
  const name = (action: string) => (repeated ? [action, title, detail].join(' · ') : undefined);
  return (
    <li className="min-w-0 space-y-1 py-3 wrap-anywhere">
      <div className="group relative flex min-h-11 min-w-0 items-center pe-11">
        <h2
          id={`${openerId}-title`}
          className="min-w-0 text-lg leading-snug font-semibold tracking-tight underline-offset-4 group-hover:underline group-focus-within:underline"
          dir="auto"
        >
          {title}
        </h2>
        <Button
          type="button"
          variant="link"
          className="absolute inset-0 h-full w-full justify-end rounded-md px-2 text-muted-foreground"
          title={m.own_drafts_inspect({}, { locale })}
          id={openerId}
          aria-label={name(m.own_drafts_inspect({}, { locale }))}
          aria-describedby={repeated ? undefined : `${openerId}-title`}
          disabled={!canInspect || pending}
          onClick={onInspect}
        >
          <span className="sr-only">{m.own_drafts_inspect({}, { locale })}</span>
          <ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" />
        </Button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <DraftDestination entry={entry} locale={locale} />
        <DraftSaveTime choice={choice} locale={locale} />
        {studio && !pending ? (
          <a
            className={cn(buttonVariants({ variant: 'link' }), control, 'px-0 underline underline-offset-4 sm:ms-auto')}
            aria-label={name(m.own_drafts_open_studio({}, { locale }))}
            aria-describedby={repeated ? undefined : `${openerId}-title`}
            id={`${openerId}-studio`}
            onClick={onStudio}
            href={localizeHref(
              `/studio?postId=${encodeURIComponent(entry.id)}${coordinate === null ? '' : `&draftCursor=${encodeURIComponent(coordinate)}`}`,
              { locale },
            )}
          >
            {m.own_drafts_open_studio({}, { locale })}
          </a>
        ) : null}
      </div>
    </li>
  );
}

function OwnDraftCommandFeedback({
  feedback,
  id,
  locale,
  onReadback,
  current,
}: {
  feedback: CommandFeedback;
  id: string;
  locale: OwnDraftLocale;
  onReadback: () => void;
  current: () => boolean;
}) {
  const acknowledgement =
    feedback.action === 'save'
      ? m.own_drafts_ack_save({}, { locale })
      : feedback.action === 'publish'
        ? m.own_drafts_ack_publish({}, { locale })
        : m.own_drafts_ack_erase({}, { locale });
  const readback = feedback.state === 'readback' && typeof feedback.readback === 'object' ? feedback.readback : null;
  return (
    <section id={id} tabIndex={-1} className="min-w-0 space-y-4 border-t border-border pt-4 [overflow-wrap:anywhere]">
      <header className="space-y-2">
        <h2 className="text-lg font-semibold">{feedback.submitted.title ?? m.own_drafts_no_title({}, { locale })}</h2>
        <p role="status">{acknowledgement}</p>
        {feedback.action === 'publish' && readback?.visibility === 'published' ? (
          <a
            className={cn(buttonVariants({ variant: 'outline' }), control)}
            href={threadLocation(locale, { id: feedback.threadId }, undefined, feedback.postId)}
          >
            {m.board_feed_open_thread({}, { locale })}
          </a>
        ) : null}
      </header>
      <details className="min-w-0 text-sm">
        <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center font-medium">
          {m.own_drafts_submitted_context({}, { locale })}
        </NativeDisclosureSummary>
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted-foreground">{m.own_drafts_source({}, { locale })}</dt>
          <dd>
            {feedback.submitted.source === 'server'
              ? m.own_drafts_server_source({}, { locale })
              : m.own_drafts_browser_source({}, { locale })}
          </dd>
          <dt className="text-muted-foreground">{m.own_drafts_revision({}, { locale })}</dt>
          <dd>
            <ResourceIdentifier
              locale={locale}
              label={m.own_drafts_revision({}, { locale })}
              value={feedback.submitted.sourceRevision}
              peers={[feedback.submitted.sourceRevision, feedback.submitted.revisionId]}
            />
          </dd>
          {feedback.submitted.source === 'browser' ? (
            <>
              <dt className="text-muted-foreground">
                {m.own_drafts_server_source({}, { locale })} · {m.own_drafts_revision({}, { locale })}
              </dt>
              <dd>
                <ResourceIdentifier
                  locale={locale}
                  label={m.own_drafts_revision({}, { locale })}
                  value={feedback.submitted.revisionId}
                  peers={[feedback.submitted.sourceRevision, feedback.submitted.revisionId]}
                />
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">{m.own_drafts_saved_at({}, { locale })}</dt>
          <dd>
            <time dateTime={feedback.submitted.savedAt}>{timestamp(feedback.submitted.savedAt, locale)}</time>
          </dd>
        </dl>
      </details>
      {feedback.state === 'reading' ? <p role="status">{m.own_drafts_readback_reading({}, { locale })}</p> : null}
      {feedback.state === 'acknowledged' ? (
        <Button type="button" className={control} onClick={onReadback}>
          {m.own_drafts_readback({}, { locale })}
        </Button>
      ) : null}
      {readback ? (
        <OwnDraftCurrentPost
          readback={readback}
          visitKey={JSON.stringify([id, feedback.intentId, feedback.postId, readback.revision])}
          locale={locale}
          current={current}
        />
      ) : null}
      {feedback.state === 'readback' && !readback ? (
        <p role="status">{m.own_drafts_readback_no_proof({}, { locale })}</p>
      ) : null}
    </section>
  );
}

export function OwnDraftsPage({
  identity,
  active,
  visitCurrent,
  reader,
  localWritingReader,
  commands,
}: {
  identity: OwnDraftIdentity;
  active: boolean;
  visitCurrent?: () => boolean;
  reader: OwnDraftReader;
  localWritingReader?: OwnDraftLocalWritingReader;
  commands?: OwnDraftCommands;
}) {
  const binding = useRef({ reader, localWritingReader, commands, active, visitCurrent, generation: 0 });
  if (
    binding.current.reader !== reader ||
    binding.current.localWritingReader !== localWritingReader ||
    binding.current.commands !== commands ||
    binding.current.active !== active ||
    binding.current.visitCurrent !== visitCurrent
  )
    binding.current = {
      reader,
      localWritingReader,
      commands,
      active,
      visitCurrent,
      generation: binding.current.generation + 1,
    };
  const boundaryKey = JSON.stringify([ownDraftIdentityKey(identity), binding.current.generation]);
  // Only focus ownership can cross a private visit boundary, never a row or its identifier.
  const restoreHeading = useRef(false);
  return (
    <AuthoringDepartureBoundary key={boundaryKey}>
      <BoundOwnDraftsPage
        restoreHeading={restoreHeading}
        identity={identity}
        active={active}
        {...(visitCurrent ? { visitCurrent } : {})}
        reader={reader}
        {...(localWritingReader ? { localWritingReader } : {})}
        {...(commands ? { commands } : {})}
      />
    </AuthoringDepartureBoundary>
  );
}

function BoundOwnDraftsPage({
  restoreHeading,
  identity,
  active,
  visitCurrent,
  reader,
  localWritingReader,
  commands,
}: {
  restoreHeading: { current: boolean };
  identity: OwnDraftIdentity;
  active: boolean;
  visitCurrent?: () => boolean;
  reader: OwnDraftReader;
  localWritingReader?: OwnDraftLocalWritingReader;
  commands?: OwnDraftCommands;
}) {
  const locale = identity.locale;
  const identityKey = ownDraftIdentityKey(identity);
  const identityRef = useRef(identityKey);
  identityRef.current = identityKey;
  const listController = useRef<AbortController | null>(null);
  const selectionController = useRef<AbortController | null>(null);
  const localWritingController = useRef<AbortController | null>(null);
  const commandController = useRef<AbortController | null>(null);
  const eraseController = useRef<AbortController | null>(null);
  const selectionGeneration = useRef(0);
  const controlId = useId();
  const departure = useAuthoringDeparture(false, false, JSON.stringify(['own-drafts-return', identityKey]));
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  const inspection = useRef<HTMLDivElement>(null);
  const selectionRecovery = useRef<HTMLButtonElement>(null);
  const inventoryHeading = useRef<HTMLHeadingElement>(null);
  const recoveryFocus = useRef<string | null>(null);
  const returnFocus = useRef<{ key: string; id: string } | null>(null);
  const [coordinates, setCoordinates] = useState<readonly OwnDraftCoordinate[]>([null]);
  const coordinatesRef = useRef<readonly OwnDraftCoordinate[]>([null]);
  const [pageState, setPageState] = useState<PageState | null>(null);
  const [operation, setOperation] = useState<PageOperation | null>(null);
  const operationRef = useRef<PageOperation | null>(null);
  const operationSequence = useRef(0);
  const router = useRouter({ warn: false });
  const studioReturn = useRef<ReturnType<typeof takeStudioReturn>>(undefined);
  const initialReadStarted = useRef(false);
  const focusHandoff = useRef<FocusHandoff | null>(null);
  const keyboardActivation = useRef<Element | null>(null);
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);
  const [localWritingState, setLocalWritingState] = useState<LocalWritingState>(null);
  const [editingSource, setEditingSource] = useState<'server' | 'browser' | null>(null);
  const [eraseState, setEraseState] = useState<EraseState | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<CommandFeedback | null>(null);
  const erasePending = useRef(false);
  const page = active && (visitCurrent?.() ?? true) ? pageState : null;
  const selection =
    active && (visitCurrent?.() ?? true) && page && selectionState?.identityKey === identityKey ? selectionState : null;
  useLoadingFeedback(
    active && (Boolean(operation && operation.movement !== 'initial') || selection?.state === 'loading'),
  );
  const admission = useRef({ active, reader, localWritingReader, commands, visitCurrent });
  admission.current = { active, reader, localWritingReader, commands, visitCurrent };
  const retired = useRef(false);
  const commandFeedbackSequence = useRef(0);
  const readbackSequence = useRef(0);
  // Command authority follows the private reader boundary, never its inventory cursor.
  const commandCurrent = () =>
    !retired.current &&
    identityRef.current === identityKey &&
    admission.current.active &&
    (admission.current.visitCurrent?.() ?? true) &&
    admission.current.reader === reader &&
    admission.current.localWritingReader === localWritingReader &&
    admission.current.commands === commands;
  const current = () => commandCurrent();
  const nativeEpoch = useRef<{ identityKey: string; value: number | null }>({ identityKey, value: null });
  if (nativeEpoch.current.identityKey !== identityKey) nativeEpoch.current = { identityKey, value: null };

  const clearFocusHandoff = (operationId: number, focus = false) => {
    const handoff = focusHandoff.current;
    if (!handoff || handoff.operationId !== operationId) return;
    document.removeEventListener('focusin', handoff.listener, true);
    focusHandoff.current = null;
    if (focus && !handoff.cancelled && operationRef.current?.id === operationId && commandCurrent())
      inventoryHeading.current?.focus();
  };

  const beginPageRead = (target: OwnDraftCoordinate, movement: OwnDraftMovement, keyboard = false) => {
    if (operationRef.current || !commandCurrent()) return false;
    if (target !== null && !isOwnDraftCursor(target)) return false;
    const nextOperation: PageOperation = { id: ++operationSequence.current, target, movement };
    operationRef.current = nextOperation;
    if (keyboard && selection) {
      // Leaving inspection removes the button immediately. The heading survives a failed page read.
      restoreHeading.current = true;
    } else if (keyboard) {
      const handoff: FocusHandoff = {
        operationId: nextOperation.id,
        origin: document.activeElement,
        cancelled: false,
        listener: () => undefined,
      };
      handoff.listener = (event) => {
        if (focusHandoff.current === handoff && event.target !== handoff.origin && event.target !== document.body)
          handoff.cancelled = true;
      };
      focusHandoff.current = handoff;
      document.addEventListener('focusin', handoff.listener, true);
    }
    selectionController.current?.abort();
    localWritingController.current?.abort();
    selectionGeneration.current++;
    returnFocus.current = null;
    setSelectionState(null);
    setLocalWritingState(null);
    setEditingSource(null);
    setPageState((previous) =>
      previous?.state === 'ready' || previous?.state === 'preparing'
        ? previous
        : { state: 'loading', query: retainedQuery(previous, movement) },
    );
    setOperation(nextOperation);
    return true;
  };

  const movementKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') keyboardActivation.current = event.currentTarget;
  };
  const movementBlur = (event: ReactFocusEvent<HTMLButtonElement>) => {
    if (keyboardActivation.current === event.currentTarget) keyboardActivation.current = null;
  };
  const keyboardClick = (event: MouseEvent<HTMLButtonElement>) => {
    const keyboard = keyboardActivation.current === event.currentTarget;
    keyboardActivation.current = null;
    return keyboard;
  };
  const movementHandlers = (move: (keyboard: boolean) => void) => ({
    'aria-disabled': Boolean(operation),
    onKeyDown: movementKeyDown,
    onBlur: movementBlur,
    onClick: (event: MouseEvent<HTMLButtonElement>) => move(keyboardClick(event)),
  });
  const retainedCoordinate = () => coordinatesRef.current[coordinatesRef.current.length - 1] ?? null;
  const unavailableCurrentPage = () =>
    setPageState({ state: 'unavailable', target: retainedCoordinate(), movement: 'refresh', query: page?.query ?? '' });

  useEffect(() => {
    if (!active || initialReadStarted.current) return;
    initialReadStarted.current = true;
    const origin = router && takeStudioReturn(router, identity);
    if (origin) {
      studioReturn.current = origin;
      coordinatesRef.current = origin.coordinates;
      nativeEpoch.current.value = origin.authnEpoch;
      beginPageRead(retainedCoordinate(), 'refresh');
    } else beginPageRead(null, 'initial');
  }, [active]);

  useEffect(() => {
    if (!active || !operation) return;
    const controller = new AbortController();
    listController.current?.abort();
    listController.current = controller;
    const ownsRequest = () => operationRef.current === operation && !controller.signal.aborted;
    const admitsReader = () => ownsRequest() && commandCurrent();
    const finish = () => {
      if (ownsRequest()) setOperation((previous) => (previous?.id === operation.id ? null : previous));
    };
    const fail = (state: 'unavailable' | 'denied' | 'concealed' | 'stale') => {
      setPageState((previous) => ({
        state,
        target: operation.target,
        movement: operation.movement,
        query: state === 'unavailable' ? retainedQuery(previous, operation.movement) : '',
      }));
      clearFocusHandoff(operation.id);
    };
    const read = async () => {
      if (!admitsReader()) return;
      let result: Awaited<ReturnType<OwnDraftReader['list']>>;
      try {
        const authnEpoch = nativeEpoch.current.value ?? identity.authnEpoch;
        result = await reader.list(
          {
            accountId: identity.accountId,
            ...(authnEpoch === null ? {} : { authnEpoch }),
            ...(operation.target === null ? {} : { cursor: operation.target }),
          },
          controller.signal,
        );
      } catch {
        if (admitsReader()) fail('unavailable');
        return;
      }
      if (!admitsReader()) return;
      if (typeof result === 'string') {
        if (result === 'denied') retireCommands();
        fail(result);
        return;
      }
      const expectedEpoch = nativeEpoch.current.value ?? identity.authnEpoch;
      if (
        result.viewer.accountId !== identity.accountId ||
        !Number.isSafeInteger(result.viewer.authnEpoch) ||
        result.viewer.authnEpoch <= 0 ||
        (expectedEpoch !== null && result.viewer.authnEpoch !== expectedEpoch) ||
        (nativeEpoch.current.value !== null && result.viewer.authnEpoch !== nativeEpoch.current.value)
      ) {
        retireCommands();
        selectionGeneration.current++;
        returnFocus.current = null;
        setSelectionState(null);
        setLocalWritingState(null);
        setEditingSource(null);
        fail('denied');
        return;
      }
      let index: OwnDraftIndex;
      try {
        index = indexOwnDraftPage(result);
      } catch (error) {
        if (
          !(error instanceof Error) ||
          ![
            'Native own-draft page exceeded its 20-row bound',
            'Native own-draft page repeated a post identity',
          ].includes(error.message)
        )
          throw error;
        fail('unavailable');
        return;
      }
      if (result.next !== null && !isOwnDraftCursor(result.next)) {
        fail('stale');
        return;
      }
      if (!admitsReader()) return;
      nativeEpoch.current = { identityKey, value: result.viewer.authnEpoch };
      const admittedCoordinates = moveOwnDraftCoordinates(coordinatesRef.current, operation.movement, operation.target);
      coordinatesRef.current = admittedCoordinates;
      setCoordinates(admittedCoordinates);
      const origin = studioReturn.current;
      const matches =
        origin &&
        matchingDrafts(index.rows, origin.query, locale).some(
          (entry) => entry.id === origin.postId && isStudioDraft(entry, identity.accountId),
        );
      // Studio return needs its exact opener. A local refresh only re-filters the newly admitted page.
      setPageState((previous) => ({
        state: result.state,
        coordinate: operation.target,
        page: result,
        index,
        query: origin ? (matches ? origin.query : '') : retainedQuery(previous, operation.movement),
      }));
      clearFocusHandoff(operation.id, true);
    };
    void read().finally(finish);
    return () => {
      controller.abort();
      if (listController.current === controller) listController.current = null;
      clearFocusHandoff(operation.id);
      if (operationRef.current === operation) operationRef.current = null;
    };
  }, [active, identity.accountId, identity.authnEpoch, identityKey, operation, reader]);

  useLayoutEffect(() => {
    const origin = studioReturn.current;
    if (!origin || !router || !page || page.state === 'loading' || operation || !commandCurrent()) return;
    studioReturn.current = undefined;
    const heading = inventoryHeading.current;
    if (heading)
      restoreHistoryReturnFocus(
        router,
        'own-drafts',
        heading,
        String(browserSessionOwner.getSnapshot().revision),
        () => document.getElementById(`${controlId}-${origin.postId}-studio`) ?? heading,
      );
  }, [router, page, operation, controlId]);

  useLayoutEffect(() => {
    admission.current.active = active;
    return () => {
      restoreHeading.current = inspection.current?.contains(document.activeElement) ?? false;
      // Retirement must abort a selected read even when only its promise remains mounted.
      admission.current.active = false;
      listController.current?.abort();
      selectionController.current?.abort();
      localWritingController.current?.abort();
      commandController.current?.abort();
      readbackSequence.current++;
      eraseController.current?.abort();
      erasePending.current = false;
      selectionGeneration.current++;
      returnFocus.current = null;
    };
  }, [active, restoreHeading]);

  useEffect(() => {
    if (active) return;
    listController.current?.abort();
    selectionController.current?.abort();
    localWritingController.current?.abort();
    commandController.current?.abort();
    readbackSequence.current++;
    eraseController.current?.abort();
    erasePending.current = false;
    selectionGeneration.current++;
    returnFocus.current = null;
    setPageState(null);
    setSelectionState(null);
    setLocalWritingState(null);
    setEditingSource(null);
    setEraseState(null);
    setCommandFeedback(null);
  }, [active]);

  const readySelection = selection?.state === 'ready' ? selection : null;
  const editorAdmission = useRef({ selection: readySelection?.selection, source: editingSource });
  editorAdmission.current = { selection: readySelection?.selection, source: editingSource };
  const localWritingKey = readySelection
    ? JSON.stringify([identityKey, readySelection.entry.id, readySelection.selection.revision])
    : null;
  const localWriting = localWritingState?.key === localWritingKey ? localWritingState : null;
  useEffect(() => {
    if (!readySelection || !localWritingReader || !active) {
      localWritingController.current?.abort();
      setLocalWritingState(null);
      return;
    }
    const controller = new AbortController();
    localWritingController.current?.abort();
    localWritingController.current = controller;
    const key = localWritingKey!;
    setLocalWritingState({ key, state: 'loading' });
    void localWritingReader
      .load({ identity, entry: readySelection.entry, selection: readySelection.selection }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || !current() || identityRef.current !== identityKey) return;
        setLocalWritingState(
          result === 'unavailable'
            ? { key, state: 'unavailable' }
            : result
              ? { key, state: 'ready', writing: result }
              : { key, state: 'none' },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted && current() && identityRef.current === identityKey)
          setLocalWritingState({ key, state: 'unavailable' });
      });
    return () => controller.abort();
  }, [active, identity, identityKey, localWritingKey, localWritingReader, readySelection]);

  useLayoutEffect(() => {
    if (restoreHeading.current) {
      restoreHeading.current = false;
      if (document.activeElement === document.body || !document.activeElement?.isConnected)
        inventoryHeading.current?.focus();
    }
    const pending = returnFocus.current;
    if (!selection && pending?.key === identityKey) {
      returnFocus.current = null;
      if (!current() && document.activeElement !== document.body) return;
      const opener = document.getElementById(pending.id);
      (opener ?? inventoryHeading.current)?.focus();
    }
  }, [identityKey, selection, restoreHeading, page?.state]);

  useLayoutEffect(() => {
    if (eraseState?.state === 'review') document.getElementById(`${controlId}-erase-cancel`)?.focus();
    else if (recoveryFocus.current) {
      document.getElementById(recoveryFocus.current)?.focus();
      recoveryFocus.current = null;
    }
  }, [editingSource, eraseState, commandFeedback, controlId]);

  const clearResolvedErase = () => {
    setEraseState((previous) => (previous?.state === 'sending' || previous?.state === 'uncertain' ? previous : null));
  };

  const retireCommands = () => {
    retired.current = true;
    restoreHeading.current = Boolean(
      inspection.current?.contains(document.activeElement) || inventoryHeading.current === document.activeElement,
    );
    returnFocus.current = null;
    selectionController.current?.abort();
    localWritingController.current?.abort();
    commandController.current?.abort();
    readbackSequence.current++;
    eraseController.current?.abort();
    erasePending.current = false;
    setEraseState(null);
    setCommandFeedback(null);
  };

  const leaveCommandPresentation = () => {
    clearResolvedErase();
    if (commandFeedback?.action !== 'erase') {
      commandController.current?.abort();
      readbackSequence.current++;
      setCommandFeedback(null);
    }
  };

  const cancelErase = () => {
    if (eraseState?.state !== 'review') return;
    recoveryFocus.current = `${controlId}-erase`;
    setEraseState(null);
  };

  useLayoutEffect(() => {
    if (!selection) return;
    // A retry can replace the focused button without changing the draft ID.
    const focused = document.activeElement;
    if (focused !== document.body && focused !== selectionHeading.current && focused?.isConnected) return;
    (selectionRecovery.current ?? selectionHeading.current)?.focus();
  }, [selection]);

  const open = (entry: OwnDraftEntry) => {
    if (operationRef.current || !commandCurrent() || !admittedOwnDraftAction(entry, identity.accountId, 'resume'))
      return;
    listController.current?.abort();
    selectionController.current?.abort();
    localWritingController.current?.abort();
    const controller = new AbortController();
    selectionController.current = controller;
    const generation = ++selectionGeneration.current;
    returnFocus.current = { key: identityKey, id: `${controlId}-${entry.id}` };
    setSelectionState({ identityKey, entry, state: 'loading' });
    setLocalWritingState(null);
    setEditingSource(null);
    leaveCommandPresentation();
    const authnEpoch = nativeEpoch.current.value ?? identity.authnEpoch;
    void readSelectedOwnDraft(reader, { ...identity, authnEpoch }, entry, controller.signal, current, !!commands)
      .then((result) => {
        if (
          controller.signal.aborted ||
          identityRef.current !== identityKey ||
          selectionGeneration.current !== generation
        )
          return;
        if (typeof result === 'string') {
          if (result === 'denied') {
            retireCommands();
            setSelectionState(null);
            setPageState({ state: 'denied', target: retainedCoordinate(), movement: 'refresh', query: '' });
            return;
          }
          if (result === 'unavailable') {
            setSelectionState({ identityKey, entry, state: 'unavailable' });
          } else {
            // A changed or concealed head retires its metadata and action advice as well as its bytes.
            returnFocus.current = null;
            unavailableCurrentPage();
            setSelectionState({ identityKey, state: result === 'stale' ? 'stale' : 'concealed' });
          }
          return;
        }
        setSelectionState({ identityKey, entry, state: 'ready', selection: result });
      })
      .catch(() => {
        if (
          !controller.signal.aborted &&
          current() &&
          identityRef.current === identityKey &&
          selectionGeneration.current === generation
        )
          setSelectionState({ identityKey, entry, state: 'unavailable' });
      });
  };

  const closeSelection = () => {
    selectionController.current?.abort();
    localWritingController.current?.abort();
    selectionGeneration.current++;
    setSelectionState(null);
    setLocalWritingState(null);
    setEditingSource(null);
    leaveCommandPresentation();
  };

  const retrySelection = () => {
    if (selection?.state === 'unavailable') open(selection.entry);
  };

  const continuePage = (keyboard = false) => {
    if (!page || (page.state !== 'ready' && page.state !== 'preparing') || !isOwnDraftCursor(page.page.next)) return;
    beginPageRead(page.page.next, 'next', keyboard);
  };

  const previousPage = (keyboard = false) => {
    if (!page || (page.state !== 'ready' && page.state !== 'preparing') || coordinates.length < 2) return;
    beginPageRead(coordinates[coordinates.length - 2]!, 'previous', keyboard);
  };

  const restart = (keyboard = false) => beginPageRead(null, 'first', keyboard);
  const restartLabel = page?.query
    ? m.own_drafts_restart_clear({}, { locale })
    : m.own_drafts_first_page({}, { locale });
  const refresh = (keyboard = false) => beginPageRead(retainedCoordinate(), 'refresh', keyboard);

  const retryPage = (keyboard = false) => {
    if (page?.state === 'changed') refresh(keyboard);
    if (page?.state === 'unavailable') beginPageRead(page.target, page.movement, keyboard);
  };

  const retireRevision = () => {
    closeSelection();
    returnFocus.current = null;
    unavailableCurrentPage();
    setSelectionState({ identityKey, state: 'stale' });
    setCommandFeedback(null);
  };

  const startEditor = (source: 'server' | 'browser') => {
    if (
      !readySelection ||
      !commands ||
      !commandCurrent() ||
      eraseState?.state === 'uncertain' ||
      eraseState?.state === 'sending'
    )
      return;
    if (!admittedOwnDraftAction(readySelection.entry, identity.accountId, 'edit')) return;
    if (
      source === 'browser' &&
      (localWritingState?.state !== 'ready' ||
        localWritingState.writing.state !== 'unsent' ||
        !localWritingState.writing.payload.body)
    )
      return;
    commandController.current?.abort();
    readbackSequence.current++;
    setCommandFeedback(null);
    setEditingSource(source);
  };

  const markPageChanged = () => {
    if (!operationRef.current) setPageState((previous) => ({ state: 'changed', query: previous?.query ?? '' }));
  };

  const acknowledged = (action: 'save' | 'publish', submittedTitle?: string) => {
    const entry = readySelection?.entry;
    if (!entry || !current()) return;
    commandController.current?.abort();
    readbackSequence.current++;
    selectionController.current?.abort();
    localWritingController.current?.abort();
    selectionGeneration.current++;
    setEditingSource(null);
    setSelectionState(null);
    setLocalWritingState(null);
    setEraseState(null);
    markPageChanged();
    recoveryFocus.current = `${controlId}-command-result`;
    setCommandFeedback({
      intentId: ++commandFeedbackSequence.current,
      action,
      postId: entry.id,
      threadId: entry.threadId,
      submitted: {
        title: submittedTitle ?? entry.title,
        revisionId: entry.revisionId,
        source: editingSource ?? 'server',
        sourceRevision:
          editingSource === 'browser' && localWriting?.state === 'ready'
            ? localWriting.writing.revision
            : entry.revisionId,
        savedAt:
          editingSource === 'browser' && localWriting?.state === 'ready'
            ? new Date(localWriting.writing.updated).toISOString()
            : entry.savedAt,
      },
      state: 'acknowledged',
    });
  };

  const checkCurrent = () => {
    if (!commands || !commandFeedback || !commandCurrent()) return;
    commandController.current?.abort();
    const controller = new AbortController();
    commandController.current = controller;
    const { postId, intentId } = commandFeedback;
    const readbackId = ++readbackSequence.current;
    setCommandFeedback({ ...commandFeedback, state: 'reading' });
    void commands
      .readback(postId, controller.signal)
      .then((readback) => {
        if (
          controller.signal.aborted ||
          !commandCurrent() ||
          identityRef.current !== identityKey ||
          readbackSequence.current !== readbackId
        )
          return;
        setCommandFeedback((previous) =>
          previous?.intentId === intentId ? { ...previous, state: 'readback', readback } : previous,
        );
      })
      .catch(() => {
        if (
          !controller.signal.aborted &&
          commandCurrent() &&
          identityRef.current === identityKey &&
          readbackSequence.current === readbackId
        )
          setCommandFeedback((previous) =>
            previous?.intentId === intentId ? { ...previous, state: 'readback', readback: 'unavailable' } : previous,
          );
      });
  };

  const beginEraseReview = () => {
    if (
      !readySelection ||
      !commands ||
      !commandCurrent() ||
      !admittedOwnDraftAction(readySelection.entry, identity.accountId, 'erase') ||
      eraseState?.state === 'uncertain' ||
      eraseState?.state === 'sending'
    )
      return;
    commandController.current?.abort();
    readbackSequence.current++;
    setCommandFeedback(null);
    setEraseState({
      state: 'review',
      intent: {
        postId: readySelection.entry.id,
        threadId: readySelection.entry.threadId,
        opening: readySelection.entry.documentKind === 'opening',
        revisionId: readySelection.selection.revision,
        idempotencyKey: crypto.randomUUID(),
        title: readySelection.entry.title ?? m.own_drafts_no_title({}, { locale }),
        savedAt: readySelection.entry.savedAt,
      },
    });
  };

  const submitErase = () => {
    if (
      !commands ||
      !eraseState ||
      (eraseState.state !== 'review' && eraseState.state !== 'uncertain') ||
      erasePending.current ||
      !commandCurrent()
    )
      return;
    const intent = eraseState.intent;
    erasePending.current = true;
    eraseController.current?.abort();
    const controller = new AbortController();
    eraseController.current = controller;
    recoveryFocus.current = `${controlId}-command-result`;
    setEraseState({ state: 'sending', intent });
    void commands
      .erase(
        {
          postId: intent.postId,
          threadId: intent.threadId,
          opening: intent.opening,
          revisionId: intent.revisionId,
          idempotencyKey: intent.idempotencyKey,
        },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted || !commandCurrent() || identityRef.current !== identityKey) return;
        if ([`${controlId}-erase-confirm`, `${controlId}-erase-retry`].includes(document.activeElement?.id ?? ''))
          recoveryFocus.current = `${controlId}-command-result`;
        if (result.ok) {
          recoveryFocus.current = `${controlId}-command-result`;
          selectionController.current?.abort();
          localWritingController.current?.abort();
          selectionGeneration.current++;
          setSelectionState(null);
          setLocalWritingState(null);
          setEditingSource(null);
          setEraseState(null);
          markPageChanged();
          commandController.current?.abort();
          readbackSequence.current++;
          setCommandFeedback({
            intentId: ++commandFeedbackSequence.current,
            action: 'erase',
            postId: intent.postId,
            threadId: intent.threadId,
            submitted: {
              title: intent.title,
              revisionId: intent.revisionId,
              sourceRevision: intent.revisionId,
              savedAt: intent.savedAt,
              source: 'server',
            },
            state: 'acknowledged',
          });
        } else if (result.reason === 'unavailable') {
          setEraseState({ state: 'uncertain', intent });
        } else {
          setEraseState({ state: 'refused', reason: result.reason });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && commandCurrent() && identityRef.current === identityKey)
          setEraseState({ state: 'uncertain', intent });
      })
      .finally(() => {
        if (!controller.signal.aborted && commandCurrent() && identityRef.current === identityKey)
          erasePending.current = false;
      });
  };

  const eraseRecovery =
    eraseState && eraseState.state !== 'review' ? (
      <section
        id={`${controlId}-command-result`}
        tabIndex={-1}
        aria-labelledby={`${controlId}-erase-recovery`}
        className="space-y-2 rounded-lg bg-muted/40 p-4"
      >
        <h2 id={`${controlId}-erase-recovery`} className="font-semibold [overflow-wrap:anywhere]">
          {m.own_drafts_erase({}, { locale })}
          {'intent' in eraseState ? `: ${eraseState.intent.title}` : null}
        </h2>
        {'intent' in eraseState ? (
          <p className="text-sm [overflow-wrap:anywhere]">
            {m.own_drafts_saved_at({}, { locale })}{' '}
            <time dateTime={eraseState.intent.savedAt}>{timestamp(eraseState.intent.savedAt, locale)}</time> ·{' '}
            <ResourceIdentifier
              locale={locale}
              label={m.own_drafts_revision({}, { locale })}
              value={eraseState.intent.revisionId}
            />
          </p>
        ) : null}
        {eraseState.state === 'sending' ? (
          <p role="status">{m.own_drafts_erase_sending({}, { locale })}</p>
        ) : eraseState.state === 'uncertain' ? (
          <div role="alert" className="space-y-2">
            <p>{m.own_drafts_command_unknown({}, { locale })}</p>
            <Button id={`${controlId}-erase-retry`} type="button" className={control} onClick={submitErase}>
              {m.own_drafts_retry_erase({}, { locale })}
            </Button>
          </div>
        ) : eraseState.state === 'refused' ? (
          <div role="alert" className="space-y-2">
            <p>
              {eraseState.reason === 'conflict'
                ? m.own_drafts_command_conflict({}, { locale })
                : m.thread_delete_failure({}, { locale })}
            </p>
            {eraseState.reason === 'conflict' && editingSource === null ? (
              <Button type="button" variant="outline" className={restartControl} {...movementHandlers(restart)}>
                {restartLabel}
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>
    ) : null;
  const feedback =
    commandFeedback && commands ? (
      <OwnDraftCommandFeedback
        id={`${controlId}-command-result`}
        feedback={commandFeedback}
        locale={locale}
        onReadback={checkCurrent}
        current={() => commandCurrent() && commandFeedbackSequence.current === commandFeedback.intentId}
      />
    ) : null;

  if (!active || !current()) {
    return (
      <div className={frame}>
        <h1 ref={inventoryHeading} tabIndex={-1} className={heading}>
          {m.own_drafts_title({}, { locale })}
        </h1>
        <p role="status">{(page?.state === 'denied' ? m.own_drafts_denied : m.own_drafts_sign_in)({}, { locale })}</p>
      </div>
    );
  }

  const inventory = page?.state === 'ready' || page?.state === 'preparing' ? page : null;
  const rows = inventory ? matchingDrafts(inventory.index.rows, inventory.query, locale) : [];
  const choices = datedChoices(rows, locale, (entry) => ({
    id: entry.id,
    title: draftTitle(entry, locale),
    context: [kindLabel(entry, locale), documentKindLabel(entry, locale), draftDestination(entry, locale)].join(' · '),
    at: entry.savedAt,
  }));
  if (selection) {
    const withdrawn = selection.state === 'stale' || selection.state === 'concealed';
    const identifier =
      selection.state === 'ready'
        ? choices.find((choice) => choice.row.id === selection.entry.id)?.reference
        : undefined;
    const title =
      selection.state === 'ready'
        ? (selection.entry.title ?? m.own_drafts_no_title({}, { locale }))
        : m.own_drafts_title({}, { locale });
    const canEdit =
      selection.state === 'ready' && commands && admittedOwnDraftAction(selection.entry, identity.accountId, 'edit');
    const comparing = localWriting?.state === 'ready';
    return (
      <div ref={inspection} className={frame} aria-busy={selection.state === 'loading'}>
        {!withdrawn ? (
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={() => departure.requestNavigation(closeSelection)}
          >
            {m.own_drafts_return({}, { locale })}
          </Button>
        ) : null}
        <h1 ref={selectionHeading} tabIndex={-1} className={heading}>
          {title}
          {identifier && <bdi className="ms-2 font-mono text-xs text-muted-foreground">{identifier}</bdi>}
        </h1>
        {eraseRecovery}
        {feedback}
        {selection.state === 'ready' ? (
          <div className="space-y-1">
            <DraftDestination entry={selection.entry} locale={locale} />
            <p className="text-sm text-muted-foreground">
              {!editingSource ? (
                <>
                  {m.own_drafts_saved_at({}, { locale })}{' '}
                  <time dateTime={selection.entry.savedAt}>{timestamp(selection.entry.savedAt, locale)}</time>
                  {' · '}
                </>
              ) : null}
              {m.own_drafts_language({}, { locale })}{' '}
              {selection.entry.language ?? m.own_drafts_language_unknown({}, { locale })}
              {' · '}
              {m.own_drafts_licence({}, { locale })} {selection.entry.licence}
            </p>
          </div>
        ) : null}
        {selection.state === 'loading' ? <p role="status">{m.own_drafts_opening_selection({}, { locale })}</p> : null}
        {withdrawn ? (
          <div className="space-y-3">
            <p id={`${controlId}-reason`} role="status">
              {selection.state === 'stale'
                ? m.rwdraftcontinue_changed({}, { locale })
                : m.own_drafts_selection_unavailable({}, { locale })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                ref={selectionRecovery}
                aria-describedby={`${controlId}-reason`}
                type="button"
                className={control}
                {...movementHandlers(retryPage)}
              >
                {m.rwdraftcontinue_reload({}, { locale })}
              </Button>
              <Button type="button" variant="ghost" className={restartControl} {...movementHandlers(restart)}>
                {restartLabel}
              </Button>
            </div>
          </div>
        ) : null}
        {selection.state === 'unavailable' ? (
          <div className="space-y-2" role="alert">
            <p id={`${controlId}-reason`}>{m.own_drafts_read_failed({}, { locale })}</p>
            <Button
              ref={selectionRecovery}
              aria-describedby={`${controlId}-reason`}
              type="button"
              className={control}
              onClick={retrySelection}
            >
              {m.own_drafts_retry_selection({}, { locale })}
            </Button>
          </div>
        ) : null}
        {selection.state === 'ready' ? (
          <>
            {editingSource && commands ? (
              <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
                <OwnDraftEditor
                  identity={identity}
                  entry={selection.entry}
                  selection={selection.selection}
                  source={editingSource}
                  sourceDate={timestamp(
                    editingSource === 'browser' && localWriting?.state === 'ready'
                      ? new Date(localWriting.writing.updated).toISOString()
                      : selection.entry.savedAt,
                    locale,
                  )}
                  browserWriting={localWriting?.state === 'ready' ? localWriting.writing : null}
                  commands={commands}
                  authority={selection.selection}
                  current={() =>
                    current() &&
                    editorAdmission.current.selection === selection.selection &&
                    editorAdmission.current.source === editingSource
                  }
                  onRevisionReplacement={retireRevision}
                  onCancel={() => {
                    recoveryFocus.current = `${controlId}-${editingSource}-source`;
                    setEditingSource(null);
                  }}
                  onAcknowledged={acknowledged}
                />
              </div>
            ) : (
              <section className="min-w-0 space-y-4" aria-labelledby={`${controlId}-choose-body`}>
                <h2
                  id={`${controlId}-choose-body`}
                  className={comparing && canEdit ? 'text-lg font-semibold' : 'sr-only'}
                >
                  {canEdit ? m.own_drafts_choose_body({}, { locale }) : m.own_drafts_body_heading({}, { locale })}
                </h2>
                {comparing ? (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    {canEdit ? (
                      <p className="text-sm text-muted-foreground">{m.own_drafts_body_choice_hint({}, { locale })}</p>
                    ) : null}
                    <Button
                      type="button"
                      variant="link"
                      className={`${control} px-0 lg:hidden`}
                      aria-controls={`${controlId}-browser-heading`}
                      onClick={() => {
                        if (current()) document.getElementById(`${controlId}-browser-heading`)?.focus();
                      }}
                    >
                      {m.own_drafts_browser_source({}, { locale })} <span aria-hidden="true">↓</span>
                    </Button>
                  </div>
                ) : null}
                {localWriting?.state === 'loading' ? (
                  <p role="status">{m.own_drafts_browser_loading({}, { locale })}</p>
                ) : null}
                {localWriting?.state === 'unavailable' ? (
                  <p role="status">{m.own_drafts_browser_unavailable({}, { locale })}</p>
                ) : null}
                <div className={comparing ? 'grid min-w-0 items-start gap-6 lg:grid-cols-2' : 'min-w-0'}>
                  <article
                    className="min-w-0 space-y-3 border-t border-border pt-4 [overflow-wrap:anywhere]"
                    aria-labelledby={`${controlId}-server-heading`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <h3 id={`${controlId}-server-heading`} className="font-semibold">
                        {m.own_drafts_server_source({}, { locale })}
                      </h3>
                      {canEdit ? (
                        <Button
                          type="button"
                          className={`${control} w-full sm:w-auto`}
                          disabled={eraseState?.state === 'uncertain' || eraseState?.state === 'sending'}
                          id={`${controlId}-server-source`}
                          onClick={() => startEditor('server')}
                        >
                          {m.own_drafts_use_server({}, { locale })}
                        </Button>
                      ) : null}
                    </div>
                    <OwnDraftBodyPreview
                      document={documentForInspection(selection.selection)}
                      source="server"
                      visitKey={JSON.stringify([
                        identityKey,
                        selectionGeneration.current,
                        selection.entry.id,
                        selection.selection.revision,
                      ])}
                      documentLanguage={selection.entry.language}
                      locale={locale}
                      current={() =>
                        current() &&
                        editorAdmission.current.selection === selection.selection &&
                        editorAdmission.current.source === null
                      }
                    />
                  </article>
                  {localWriting?.state === 'ready' ? (
                    <section
                      className="min-w-0 space-y-4 border-t border-border pt-4 wrap-anywhere"
                      aria-labelledby={`${controlId}-browser-heading`}
                    >
                      <header className="space-y-1">
                        <h3 id={`${controlId}-browser-heading`} tabIndex={-1} className="scroll-mt-24 font-semibold">
                          {m.own_drafts_browser_source({}, { locale })}
                        </h3>
                        {localWriting.writing.payload.title ? (
                          <p className="font-medium">{localWriting.writing.payload.title}</p>
                        ) : null}
                        <p className="text-sm text-muted-foreground">
                          {m.thread_draft_dated(
                            { date: timestamp(new Date(localWriting.writing.updated).toISOString(), locale) },
                            { locale },
                          )}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {m.own_drafts_revision({}, { locale })}{' '}
                          <ResourceIdentifier
                            label={m.own_drafts_revision({}, { locale })}
                            locale={locale}
                            value={localWriting.writing.revision}
                            peers={[selection.entry.revisionId]}
                          />
                        </p>
                      </header>
                      {localWriting.writing.payload.attachmentRepair ? (
                        <p role="status">{m.thread_draft_attachments({}, { locale })}</p>
                      ) : null}
                      {localWriting.writing.state === 'unknown' ? (
                        <p role="status">{m.thread_draft_unknown({}, { locale })}</p>
                      ) : null}
                      {canEdit ? (
                        <Button
                          type="button"
                          className={`${control} w-full sm:w-auto`}
                          disabled={
                            localWriting.writing.state === 'unknown' ||
                            !localWriting.writing.payload.body ||
                            eraseState?.state === 'uncertain' ||
                            eraseState?.state === 'sending'
                          }
                          id={`${controlId}-browser-source`}
                          onClick={() => startEditor('browser')}
                        >
                          {m.own_drafts_use_browser({}, { locale })}
                        </Button>
                      ) : null}
                      <OwnDraftBodyPreview
                        document={localWriting.writing.payload.body}
                        fallbackText={localWriting.writing.payload.text}
                        source="browser"
                        visitKey={JSON.stringify([
                          localWritingKey,
                          selectionGeneration.current,
                          localWriting.writing.revision,
                          localWriting.writing.state,
                        ])}
                        documentLanguage={null}
                        locale={locale}
                        current={() =>
                          current() &&
                          editorAdmission.current.selection === selection.selection &&
                          editorAdmission.current.source === null
                        }
                      />
                    </section>
                  ) : null}
                </div>
                <DraftDetails
                  subjectIds={selection.entry.subjectIds}
                  mediaIds={selection.entry.mediaIds}
                  locale={locale}
                  revisionId={selection.entry.revisionId}
                />
              </section>
            )}
            {commands && admittedOwnDraftAction(selection.entry, identity.accountId, 'erase') ? (
              eraseState?.state === 'review' ? (
                <section
                  role="alertdialog"
                  aria-modal="true"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      cancelErase();
                    } else if (event.key === 'Tab') {
                      const buttons = event.currentTarget.querySelectorAll('button');
                      const target = event.shiftKey ? buttons[buttons.length - 1] : buttons[0];
                      const boundary = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
                      if (document.activeElement === boundary) {
                        event.preventDefault();
                        target?.focus();
                      }
                    }
                  }}
                  aria-labelledby={`${controlId}-erase-title`}
                  className="space-y-3 rounded-lg border border-destructive/50 p-4"
                >
                  <h2 id={`${controlId}-erase-title`} className="font-semibold">
                    {m.own_drafts_erase_review({}, { locale })}
                  </h2>
                  <p>{m.own_drafts_erase_description({}, { locale })}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className={control}
                      id={`${controlId}-erase-cancel`}
                      onClick={cancelErase}
                    >
                      {m.thread_delete_cancel({}, { locale })}
                    </Button>
                    <Button id={`${controlId}-erase-confirm`} type="button" className={control} onClick={submitErase}>
                      {m.own_drafts_erase_confirm({}, { locale })}
                    </Button>
                  </div>
                </section>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  disabled={
                    !!editingSource ||
                    eraseState?.state === 'sending' ||
                    eraseState?.state === 'uncertain' ||
                    !commandCurrent()
                  }
                  id={`${controlId}-erase`}
                  onClick={beginEraseReview}
                >
                  {m.own_drafts_erase({}, { locale })}
                </Button>
              )
            ) : null}
          </>
        ) : null}
      </div>
    );
  }

  const first = rows.find((entry) => admittedOwnDraftAction(entry, identity.accountId, 'resume'));
  return (
    <div className={frame} aria-busy={Boolean(!page || operation)}>
      <header className="grid min-w-0 grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,1fr)_20rem] md:gap-8">
        <div className="min-w-0 space-y-2">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h1 ref={inventoryHeading} tabIndex={-1} className={heading}>
              {m.own_drafts_title({}, { locale })}
            </h1>
            {inventory && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target shrink-0"
                title={m.own_drafts_refresh({}, { locale })}
                {...movementHandlers(refresh)}
              >
                <RefreshCwIcon aria-hidden="true" />
                <span className="sr-only">{m.own_drafts_refresh({}, { locale })}</span>
              </Button>
            )}
          </div>
          {page?.state !== 'changed' ? (
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {m.rw_drafts_queue_hint({}, { locale })}
            </p>
          ) : null}
        </div>
        {inventory && (inventory.index.rows.length > 0 || inventory.query) ? (
          <DraftFinder
            locale={locale}
            query={inventory.query}
            current={current}
            onChange={(query) => {
              if (!current()) return;
              setPageState((previous) =>
                previous && 'index' in previous && previous.index === inventory.index
                  ? { ...previous, query }
                  : previous,
              );
            }}
            onFirstMatch={() => {
              if (operationRef.current || !current()) return;
              if (first) document.getElementById(`${controlId}-${first.id}`)?.focus();
            }}
          />
        ) : null}
      </header>
      {eraseRecovery}
      {feedback}
      {!page || page.state === 'loading' ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">{m.own_drafts_loading({}, { locale })}</span>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : null}
      {page?.state === 'concealed' ? <p role="status">{m.own_drafts_selection_unavailable({}, { locale })}</p> : null}
      {page?.state === 'stale' ? (
        <div role="alert" className="space-y-2">
          <p>{m.own_drafts_restart_required({}, { locale })}</p>
          <Button type="button" className={restartControl} {...movementHandlers(restart)}>
            {restartLabel}
          </Button>
        </div>
      ) : null}
      {page?.state === 'unavailable' || page?.state === 'changed' ? (
        <div className="space-y-2">
          {page.state === 'unavailable' ? <p role="alert">{m.own_drafts_unavailable({}, { locale })}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className={control} {...movementHandlers(retryPage)}>
              {page.state === 'changed' ? m.own_drafts_return({}, { locale }) : m.own_drafts_retry({}, { locale })}
            </Button>
            {page.state === 'unavailable' || coordinates.length > 1 ? (
              <Button type="button" variant="ghost" className={restartControl} {...movementHandlers(restart)}>
                {restartLabel}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {page && (page.state === 'ready' || page.state === 'preparing') ? (
        <>
          {rows.length > 1 && <p className="text-sm font-medium">{m.rwdraftfind_order({}, { locale })}</p>}
          {page.state === 'ready' && !page.query && !rows.length && (
            <p role="status" className="text-sm">
              {page.coordinate === null && page.page.next === null
                ? m.own_drafts_empty({}, { locale })
                : m.own_drafts_empty_page({}, { locale })}
            </p>
          )}
          {page.state === 'preparing' ? <p role="status">{m.own_drafts_preparing({}, { locale })}</p> : null}
          {page.query && rows.length === 0 ? (
            <p role="status" className="border-y border-border py-6 text-sm text-muted-foreground">
              {m.rwdraftfind_no_match({ total: page.index.rows.length }, { locale })}
            </p>
          ) : null}
          {rows.length ? (
            <ol
              role="list"
              className="divide-y divide-border border-y border-border"
              aria-label={m.own_drafts_title({}, { locale })}
            >
              {choices.map((choice) => {
                const entry = choice.row;
                return (
                  <DraftQueueRow
                    key={entry.id}
                    choice={choice}
                    locale={locale}
                    coordinate={page.coordinate}
                    openerId={`${controlId}-${entry.id}`}
                    canInspect={Boolean(admittedOwnDraftAction(entry, identity.accountId, 'resume'))}
                    pending={Boolean(operation)}
                    accountId={identity.accountId}
                    onInspect={() => open(entry)}
                    onStudio={(event) => {
                      if (!current() || operationRef.current) {
                        event.preventDefault();
                        return;
                      }
                      if (router)
                        openDraftStudio(router, event, {
                          accountId: identity.accountId,
                          authnEpoch: page.page.viewer.authnEpoch,
                          coordinates,
                          postId: entry.id,
                          query: page.query,
                        });
                    }}
                  />
                );
              })}
            </ol>
          ) : null}
          {operation ? <p role="status">{m.own_drafts_loading({}, { locale })}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            {coordinates.length > 1 ? (
              <Button type="button" variant="outline" className={control} {...movementHandlers(previousPage)}>
                {m.own_drafts_previous({}, { locale })}
              </Button>
            ) : null}
            {page.coordinate !== null ? (
              <Button type="button" variant="ghost" className={restartControl} {...movementHandlers(restart)}>
                {restartLabel}
              </Button>
            ) : null}
            {isOwnDraftCursor(page.page.next) ? (
              <Button
                type="button"
                variant="outline"
                className={`${control} ms-auto`}
                {...movementHandlers(continuePage)}
              >
                {m.own_drafts_continue({}, { locale })}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
