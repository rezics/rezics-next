import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { SearchProgress } from '../search/search-window/progress';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { useCallback, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ActivityTime } from '@rezics/ui/relative-time';
import { datedChoices } from '../dated-choices';
import { m } from '../paraglide/messages.js';
import { languageName } from '../subject/language';
import { knowledgeDiscoveryExactHref, type KnowledgeDiscoveryDocument } from './discovery';
import {
  canRestartKnowledgeDiscovery,
  KnowledgeDiscoveryReading,
  type KnowledgeDiscoveryBinding,
  type KnowledgeDiscoverySnapshot,
} from './discovery-visit';

const ignoreSubscribe = () => () => {};
const idleSnapshot: KnowledgeDiscoverySnapshot = { state: 'preparing', cursor: null, busy: true };
const controlClass = 'ui-control text-start leading-snug';
const linkClass =
  'inline-flex max-w-full items-center rounded-sm text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function localeOptions(locale: string) {
  return { locale: locale as never };
}

export function KnowledgeDiscoveryReturnLink({ href, locale }: { href: string; locale: string }) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl px-4 pt-4 sm:px-6">
      <a href={href} className={linkClass}>
        {m.knowledge_discovery_return({}, localeOptions(locale))}
      </a>
    </div>
  );
}

function DiscoveryNotice({
  message,
  descriptionId,
  alert,
  action,
}: {
  message: string;
  descriptionId: string;
  alert?: boolean | undefined;
  action?: ReactNode | undefined;
}) {
  return (
    <div role={alert ? 'alert' : 'status'} className="min-w-0 space-y-3 text-sm text-muted-foreground">
      <p id={descriptionId} className="min-w-0 break-words [overflow-wrap:anywhere]">
        {message}
      </p>
      {action}
    </div>
  );
}

type DocumentAction = (document: KnowledgeDiscoveryDocument, label: string) => ReactNode;

function publicationChoices(documents: readonly KnowledgeDiscoveryDocument[], locale: string) {
  return datedChoices(documents, locale, (document) => ({
    id: document.publicationId,
    title: document.title,
    context: document.language ? (languageName(document.language, locale) ?? document.language) : '',
    at: document.publishedAt,
  }));
}

function DiscoveryRow({
  documentAction,
  locale,
  choice,
  returnTo,
}: {
  locale: string;
  choice: ReturnType<typeof publicationChoices>[number];
  documentAction?: DocumentAction | undefined;
  returnTo: string;
}) {
  const options = localeOptions(locale);
  const { row: document, context: language, date, reference, detail, repeated } = choice;
  const label = repeated ? [document.title, detail].filter(Boolean).join(' · ') : document.title;
  return (
    <li className="min-w-0 border-t border-border pt-2">
      <a
        href={knowledgeDiscoveryExactHref(locale, document, returnTo)}
        aria-label={label === document.title ? undefined : label}
        {...(documentAction ? { target: '_blank', rel: 'noreferrer' } : {})}
        className={`${linkClass} min-h-11 font-medium text-foreground`}
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{document.title}</span>
        {documentAction && <ExternalLink aria-hidden className="ms-1 size-4 shrink-0" />}
      </a>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
        {language && (
          <span>
            <span className="sr-only">{m.knowledge_language({}, options)} </span>
            <bdi className="[overflow-wrap:anywhere]">{language}</bdi>
          </span>
        )}
        <span>
          {m.knowledge_published({}, options)}{' '}
          {date ? (
            <time dateTime={document.publishedAt}>{date}</time>
          ) : (
            <ActivityTime value={document.publishedAt} locale={locale} inspect />
          )}
        </span>
        {reference && <bdi className="font-mono text-xs">{reference}</bdi>}
      </div>
      {documentAction?.(document, label)}
    </li>
  );
}

export type KnowledgeDiscoveryPanelProps = {
  documentAction?: DocumentAction | undefined;
  locale: string;
  returnTo: string;
  snapshot: KnowledgeDiscoverySnapshot;
  noteAction?: ReactNode;
  onPage?: ((positions: CursorPage[]) => void) | undefined;
  onAdvance?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onRestart?: (() => void) | undefined;
};

/** Illustrative and live discovery share this region; native proof stays with Search. */
export function KnowledgeDiscoveryPanel({
  documentAction,
  locale,
  returnTo,
  snapshot,
  noteAction,
  onPage,
  onAdvance,
  onRetry,
  onRestart,
}: KnowledgeDiscoveryPanelProps) {
  const options = localeOptions(locale);
  const headingId = useId();
  const descriptionId = useId();
  const documents = snapshot.state === 'ready' ? (snapshot.page?.documents ?? []) : [];
  const next = snapshot.state === 'ready' ? (snapshot.page?.next ?? null) : null;
  const positions = snapshot.positions ?? firstCursorPage(snapshot.cursor ?? undefined);
  const laterPage = !!positions.at(-1)?.cursor;
  const atEnd = snapshot.state === 'ready' && laterPage && next === null && documents.length > 0;
  const sparse = snapshot.state === 'ready' && documents.length === 0 && next !== null;
  const empty = snapshot.state === 'ready' && documents.length === 0 && next === null;
  const preparingContinuation = snapshot.state === 'preparing' && snapshot.frontier !== undefined;
  const initialPreparing = snapshot.state === 'preparing' && snapshot.frontier === undefined;
  const checking = preparingContinuation || sparse;
  const waiting = useRetryWait(checking ? undefined : snapshot.retryAt);
  const replacing = initialPreparing && snapshot.cursor !== null;
  const boundaryRef = useRef<HTMLElement>(null);
  const keyboardActivation = useRef<{ kind: string; key: string; button: HTMLButtonElement } | null>(null);
  const orientationRequest = useRef<{ source: KnowledgeDiscoverySnapshot; expectedCursor: string | null } | null>(null);
  const removeOrientationListeners = useRef<(() => void) | null>(null);

  const cancelOrientation = useCallback(() => {
    orientationRequest.current = null;
    const remove = removeOrientationListeners.current;
    removeOrientationListeners.current = null;
    remove?.();
  }, []);

  function requestOrientation(expectedCursor: string | null) {
    cancelOrientation();
    orientationRequest.current = { source: snapshot, expectedCursor };

    const onFocusIn = (event: FocusEvent) => {
      if (event.target === document.body || event.target === document.documentElement) return;
      cancelOrientation();
    };
    const onPointerMovement = () => cancelOrientation();
    const onKeyMovement = () => cancelOrientation();
    const onDeparture = () => cancelOrientation();
    const onVisibility = () => {
      if (document.hidden) cancelOrientation();
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('pointerdown', onPointerMovement, true);
    document.addEventListener('pointermove', onPointerMovement, true);
    document.addEventListener('keydown', onKeyMovement, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onDeparture);
    window.addEventListener('pagehide', onDeparture);
    removeOrientationListeners.current = () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('pointerdown', onPointerMovement, true);
      document.removeEventListener('pointermove', onPointerMovement, true);
      document.removeEventListener('keydown', onKeyMovement, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onDeparture);
      window.removeEventListener('pagehide', onDeparture);
    };
  }

  function actionButton(
    kind: string,
    action: (() => void) | undefined,
    label: string,
    expectedCursor: string | null,
    describedBy?: string,
  ) {
    if (!action) return null;
    return (
      <Button
        type="button"
        variant="outline"
        className={controlClass}
        disabled={snapshot.busy || waiting}
        {...(describedBy ? { 'aria-describedby': describedBy } : {})}
        onKeyDown={(event) => {
          if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
            keyboardActivation.current = { kind, key: event.key, button: event.currentTarget };
          } else {
            keyboardActivation.current = null;
            cancelOrientation();
          }
        }}
        onKeyUp={(event) => {
          const activation = keyboardActivation.current;
          if (activation?.button === event.currentTarget && activation.key === event.key) {
            window.setTimeout(() => {
              if (keyboardActivation.current === activation) keyboardActivation.current = null;
            }, 0);
          }
        }}
        onPointerDown={() => {
          keyboardActivation.current = null;
          cancelOrientation();
        }}
        onClick={(event) => {
          const activation = keyboardActivation.current;
          const keyboard =
            event.detail === 0 &&
            activation !== null &&
            activation.kind === kind &&
            activation.button === event.currentTarget;
          keyboardActivation.current = null;
          if (keyboard) requestOrientation(expectedCursor);
          else cancelOrientation();
          try {
            action();
          } catch (error) {
            cancelOrientation();
            throw error;
          }
        }}
      >
        {snapshot.busy ? m.knowledge_discovery_preparing({}, options) : label}
      </Button>
    );
  }

  useLayoutEffect(() => {
    return () => {
      keyboardActivation.current = null;
      cancelOrientation();
    };
  }, [cancelOrientation, locale, returnTo]);

  useLayoutEffect(() => {
    const request = orientationRequest.current;
    if (!request || snapshot === request.source) return;
    if (snapshot.state === 'retired' || snapshot.cursor !== request.expectedCursor) {
      cancelOrientation();
      return;
    }
    if (snapshot.busy) {
      if (snapshot.state !== 'preparing') cancelOrientation();
      return;
    }

    const currentBoundary =
      snapshot.state === 'ready' ||
      (snapshot.state === 'preparing' && snapshot.frontier !== undefined) ||
      snapshot.state === 'denied' ||
      snapshot.state === 'unavailable' ||
      snapshot.state === 'restart';
    if (!currentBoundary) {
      cancelOrientation();
      return;
    }

    cancelOrientation();
    const boundary = boundaryRef.current;
    if (
      boundary?.isConnected &&
      boundary.getClientRects().length > 0 &&
      !boundary.closest('[hidden], [inert], [aria-hidden="true"]') &&
      window.getComputedStyle(boundary).visibility === 'visible'
    )
      boundary.focus();
  }, [cancelOrientation, snapshot]);

  const hasStateDescription =
    initialPreparing ||
    snapshot.state === 'denied' ||
    snapshot.state === 'unavailable' ||
    snapshot.state === 'restart' ||
    preparingContinuation ||
    empty ||
    sparse ||
    atEnd;
  const restart =
    snapshot.cursor !== null &&
    snapshot.state !== 'restart' &&
    snapshot.state !== 'ready' &&
    canRestartKnowledgeDiscovery(snapshot);
  let presentationState: string;
  if (snapshot.state === 'preparing') {
    presentationState = preparingContinuation
      ? 'preparing-frontier'
      : replacing
        ? 'replacing-results'
        : 'initial-preparation';
  } else if (snapshot.state === 'ready') {
    presentationState = sparse
      ? 'sparse-continuation'
      : empty
        ? 'empty-terminal'
        : atEnd
          ? 'nonempty-exhaustion'
          : 'results';
  } else {
    presentationState = snapshot.state;
  }

  return (
    <section
      ref={boundaryRef}
      data-slot="subject-knowledge"
      data-discovery-state={presentationState}
      tabIndex={-1}
      className="min-w-0 space-y-4 text-foreground [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      aria-labelledby={headingId}
      aria-describedby={hasStateDescription ? descriptionId : undefined}
      aria-busy={snapshot.busy || initialPreparing}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id={headingId} className="text-base font-semibold">
          {m.knowledge_discovery_heading({}, options)}
        </h2>
        {noteAction}
      </div>
      {initialPreparing ? (
        <p id={descriptionId} role="status" className="text-sm text-muted-foreground">
          {m.knowledge_discovery_preparing({}, options)}
        </p>
      ) : null}
      {snapshot.state === 'denied' ? (
        <DiscoveryNotice
          message={m.knowledge_discovery_denied({}, options)}
          descriptionId={descriptionId}
          action={actionButton(
            'retry',
            onRetry,
            m.knowledge_discovery_retry({}, options),
            snapshot.cursor,
            descriptionId,
          )}
        />
      ) : null}
      {snapshot.state === 'unavailable' ? (
        <DiscoveryNotice
          message={m.knowledge_discovery_unavailable({}, options)}
          descriptionId={descriptionId}
          alert
          action={actionButton(
            'retry',
            onRetry,
            m.knowledge_discovery_retry({}, options),
            snapshot.cursor,
            descriptionId,
          )}
        />
      ) : null}
      {snapshot.state === 'restart' ? (
        <DiscoveryNotice
          message={m.knowledge_discovery_restart_needed({}, options)}
          descriptionId={descriptionId}
          alert
          action={actionButton('restart', onRestart, m.knowledge_discovery_restart({}, options), null, descriptionId)}
        />
      ) : null}
      {checking ? (
        <DiscoveryNotice
          message={sparse ? m.knowledge_discovery_sparse({}, options) : m.knowledge_discovery_preparing({}, options)}
          descriptionId={descriptionId}
          action={
            onAdvance && (
              <SearchProgress
                key={JSON.stringify([locale, returnTo, positions.at(-1)?.cursor])}
                receipt={snapshot}
                limit={32}
                delay={(checks) => ((checks + 1) % 8 === 0 ? 1000 : 150)}
                locale={locale}
                retryAt={snapshot.retryAt}
                suspended={snapshot.busy}
                read={onAdvance}
                describedBy={descriptionId}
              />
            )
          }
        />
      ) : null}
      {empty ? (
        <p id={descriptionId} role="status" className="text-sm text-muted-foreground">
          {!laterPage ? m.knowledge_discovery_empty({}, options) : m.knowledge_discovery_end({}, options)}
        </p>
      ) : null}
      {documents.length > 0 ? (
        <ul className="min-w-0 space-y-1">
          {publicationChoices(documents, locale).map((choice) => (
            <DiscoveryRow
              documentAction={documentAction}
              key={`${choice.row.documentId}:${choice.row.revisionId}:${choice.row.publicationId}`}
              locale={locale}
              choice={choice}
              returnTo={returnTo}
            />
          ))}
        </ul>
      ) : null}
      {atEnd ? (
        <p id={descriptionId} role="status" className="text-sm text-muted-foreground">
          {m.knowledge_discovery_end({}, options)}
        </p>
      ) : null}
      {snapshot.state === 'ready' && !sparse && onPage && (
        <VisitedPageNavigation
          section={m.knowledge_discovery_heading({}, options)}
          locale={locale}
          busy={snapshot.busy || waiting}
          {...cursorPageNavigation(positions, next, (pages, trigger, keyboard) => {
            if (keyboard && trigger === document.activeElement) requestOrientation(pages.at(-1)?.cursor ?? null);
            else cancelOrientation();
            onPage(pages);
          })}
        />
      )}
      {restart && actionButton('restart', onRestart, m.knowledge_discovery_restart({}, options), null)}
    </section>
  );
}

type KnowledgeDiscoveryReader = ConstructorParameters<typeof KnowledgeDiscoveryReading>[0];

export function KnowledgeDiscoveryCaller({
  documentAction,
  binding,
  returnTo,
  read,
  current,
  noteAction,
}: {
  noteAction?: ReactNode;
  documentAction?: DocumentAction | undefined;
  binding: KnowledgeDiscoveryBinding;
  returnTo: string;
  read: KnowledgeDiscoveryReader;
  current: () => boolean;
}) {
  const live = useRef(current);
  live.current = current;
  const readRef = useRef(read);
  readRef.current = read;
  const [reading, setReading] = useState<KnowledgeDiscoveryReading | null>(null);
  const subscribe = reading?.subscribe ?? ignoreSubscribe;
  const snapshot = useSyncExternalStore(
    subscribe,
    () => reading?.getSnapshot() ?? idleSnapshot,
    () => reading?.getSnapshot() ?? idleSnapshot,
  );
  useLayoutEffect(() => {
    const instance = new KnowledgeDiscoveryReading(
      async (request) => {
        if (!live.current()) return { state: 'unavailable', status: 503 };
        const result = await readRef.current(request);
        if (!live.current()) return { state: 'unavailable', status: 503 };
        return result;
      },
      binding,
      () => live.current(),
    );
    let refresh: (() => void) | undefined;
    const onPageHide = (event: PageTransitionEvent) => {
      if (event.persisted) refresh = instance.requireRestart();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh?.();
      refresh = undefined;
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    setReading(instance);
    // Wait for the owner's layout effect to bind this visit. A replaced instance rejects the deferred open.
    queueMicrotask(() => void instance.open(null));
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      instance.retire();
      setReading((currentReading) => (currentReading === instance ? null : currentReading));
    };
  }, [binding.subjectId, binding.locale, binding.visitHref, binding.sessionRevision]);
  const actions = reading?.actions(snapshot);
  return (
    <KnowledgeDiscoveryPanel
      documentAction={documentAction}
      locale={binding.locale}
      returnTo={returnTo}
      snapshot={snapshot}
      noteAction={noteAction}
      onPage={actions?.turnPage}
      onAdvance={actions?.advance}
      onRetry={actions?.retry}
      onRestart={actions?.restart}
    />
  );
}
