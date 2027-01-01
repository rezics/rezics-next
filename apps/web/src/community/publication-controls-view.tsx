import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Menu } from '@rezics/ui/menu';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { Cover } from '@rezics/ui/cover';
import { CoverCredit } from '../shell/cover-credit';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { BookPlus, ChevronDown, RefreshCw } from 'lucide-react';
import { ResourceIdentifier } from '../resource-identifier';
import { RealmClaimDate } from './realm-claim-date';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  createPublicationDraft,
  publicationSubjectSearch,
  type PublicationSend,
  type PublicationTarget,
} from './publication-subject-picker';
import type { PublicationChange } from './publication-controls';
import {
  admittedPublicationCommand,
  unavailablePublicationPreparation,
  type PublicationPrepare,
  type PublicationPresentation,
} from './realm-publication-preparation';
import type { PublishedSubject } from './realm-page-model';
import { sessionQuery, useSession } from '../session/query';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { ShelfContinuationResult } from './realm-queries';
import { useRealmPageLifetime } from './realm-page-lifetime';

export type { PublicationSend, PublicationTarget } from './publication-subject-picker';

type SessionRecord = { state: string; subject?: string | null; csrfToken?: string | null };
type PublicationSessionSource = {
  readonly id: number;
  read: () => SessionRecord | undefined;
  dataUpdateCount: () => number;
  dataUpdatedAt: () => number;
  snapshot: () => number;
  subscribe: (listener: () => void) => () => void;
  release: () => void;
};

const publicationSessionSources = new WeakMap<QueryClient, PublicationSessionSource>();
let nextPublicationSessionSourceId = 0;

function publicationSessionSource(client: QueryClient): PublicationSessionSource {
  const existing = publicationSessionSources.get(client);
  if (existing) return existing;
  const read = () => client.getQueryData<SessionRecord>(sessionQuery.queryKey);
  const dataUpdateCount = () => client.getQueryState(sessionQuery.queryKey)?.dataUpdateCount ?? 0;
  const dataUpdatedAt = () => client.getQueryState(sessionQuery.queryKey)?.dataUpdatedAt ?? 0;
  const identity = () => {
    const value = read();
    return JSON.stringify([
      value?.state ?? 'unknown',
      value?.subject ?? null,
      value?.csrfToken ?? null,
      dataUpdateCount(),
      dataUpdatedAt(),
    ]);
  };
  let previous = identity();
  let revision = 0;
  const listeners = new Set<() => void>();
  const stop = client.getQueryCache().subscribe((event) => {
    const query = event.query;
    if (query.queryKey.length !== 1 || query.queryKey[0] !== sessionQuery.queryKey[0]) return;
    const action = 'action' in event ? event.action : undefined;
    if (
      event.type !== 'removed' &&
      (event.type !== 'updated' ||
        !action ||
        (action.type !== 'success' && action.type !== 'error' && action.type !== 'setState'))
    )
      return;
    const next = identity();
    if (next === previous) return;
    previous = next;
    revision++;
    for (const listener of listeners) listener();
  });
  const source: PublicationSessionSource = {
    id: ++nextPublicationSessionSourceId,
    read,
    dataUpdateCount,
    dataUpdatedAt,
    snapshot: () => revision,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    release() {
      stop();
      listeners.clear();
    },
  };
  publicationSessionSources.set(client, source);
  return source;
}

/** Drop the session cache subscriber so a discarded QueryClient cannot retain publication drafts. */
export function releasePublicationSessionSource(client: QueryClient) {
  const source = publicationSessionSources.get(client);
  if (!source) return;
  source.release();
  publicationSessionSources.delete(client);
}

const noSessionSubscribe = () => () => {};
const noSessionRevision = () => 0;
const usePublicationLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function usePublicationControls(
  realmId: string,
  send: PublicationSend,
  saved: (input: PublicationChange, target: PublicationTarget, head: string) => void,
  currentSubjects: PublishedSubject[] = [],
  enabled = true,
  reader = '',
  prepare: PublicationPrepare = unavailablePublicationPreparation,
  sourceIdentity?: object,
  fixedWork = false,
) {
  const locale = getLocale();
  const pageLifetime = useRealmPageLifetime();
  const pageRevision = useSyncExternalStore(
    pageLifetime?.subscribe ?? noSessionSubscribe,
    pageLifetime?.snapshot ?? noSessionRevision,
    pageLifetime?.snapshot ?? noSessionRevision,
  );
  const queryClient = useContext(QueryClientContext) ?? null;
  const session = useSession();
  const source = queryClient ? publicationSessionSource(queryClient) : null;
  const revision = useSyncExternalStore(
    source?.subscribe ?? noSessionSubscribe,
    source?.snapshot ?? noSessionRevision,
    source?.snapshot ?? noSessionRevision,
  );
  const cached = source?.read();
  const dataUpdateCount = source?.dataUpdateCount() ?? 0;
  const dataUpdatedAt = source?.dataUpdatedAt() ?? 0;
  const cacheIdentity = JSON.stringify([
    cached?.state ?? 'unknown',
    cached?.subject ?? null,
    cached?.csrfToken ?? null,
  ]);
  const sessionIdentity = JSON.stringify([session.state, session.subject ?? null, session.csrfToken]);
  const ready =
    !!source &&
    cached?.state === session.state &&
    (cached?.subject ?? null) === (session.subject ?? null) &&
    (cached?.csrfToken ?? null) === session.csrfToken &&
    session.state === 'signed-in' &&
    typeof session.subject === 'string' &&
    session.subject.length > 0 &&
    (!reader || reader === session.subject) &&
    typeof session.csrfToken === 'string' &&
    session.csrfToken.length > 0;
  const identity = JSON.stringify([
    realmId,
    reader,
    locale,
    enabled,
    ready,
    sessionIdentity,
    source?.id ?? null,
    revision,
    dataUpdateCount,
    dataUpdatedAt,
    cacheIdentity,
    pageLifetime?.scopeKey ?? null,
    pageRevision,
  ]);
  const transportIdentity = useMemo(() => ({}), [send, prepare, sourceIdentity]);
  const currentTransport = useRef(transportIdentity);
  currentTransport.current = transportIdentity;
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const subjects = useRef(currentSubjects);
  subjects.current = currentSubjects;
  const draft = useMemo(() => {
    const current = () => {
      const live = source?.read();
      return (
        ready &&
        currentIdentity.current === identity &&
        currentTransport.current === transportIdentity &&
        (!pageLifetime || (pageLifetime.admitted() && pageLifetime.snapshot() === pageRevision)) &&
        getLocale() === locale &&
        !!queryClient &&
        !!source &&
        publicationSessionSource(queryClient) === source &&
        source.snapshot() === revision &&
        source.dataUpdateCount() === dataUpdateCount &&
        source.dataUpdatedAt() === dataUpdatedAt &&
        JSON.stringify([live?.state ?? 'unknown', live?.subject ?? null, live?.csrfToken ?? null]) === cacheIdentity
      );
    };
    return createPublicationDraft(
      realmId,
      send,
      saved,
      () => subjects.current,
      enabled,
      {
        current,
        watch: (listener) => {
          const stopSession = source?.subscribe(listener);
          const stopPage = pageLifetime?.subscribe(listener);
          return () => {
            stopSession?.();
            stopPage?.();
          };
        },
        startDisconnected: true,
      },
      async (input) => {
        const result = await prepare(input);
        return result.kind === 'ready' && result.preparation.viewer.accountId !== session.subject
          ? { kind: 'denied' }
          : result;
      },
    );
  }, [realmId, identity, transportIdentity]);
  const previousDraft = useRef(draft);
  usePublicationLayoutEffect(() => {
    if (previousDraft.current !== draft) {
      previousDraft.current.retire();
      previousDraft.current = draft;
    }
    return draft.connect();
  }, [draft]);
  const state = useSyncExternalStore(draft.subscribe, draft.getSnapshot, draft.getSnapshot);
  const actions = draft.bind();
  const unresolved = state.busy || state.outcome?.kind === 'unavailable';
  useAuthoringDeparture(
    unresolved || (!fixedWork && !!state.target && state.outcome?.kind !== 'saved'),
    unresolved,
    JSON.stringify([
      realmId,
      reader,
      locale,
      draft.id,
      state.target?.id,
      state.action,
      state.outcome?.kind,
      state.busy,
    ]),
    undefined,
    draft.retire,
  );
  return {
    ...state,
    locked: !enabled || !draft.current() || state.busy || state.outcome?.kind === 'unavailable',
    ...actions,
    scope: `${realmId}:${reader}:${locale}:${source?.id ?? 'no-session-cache'}:${revision}:${draft.id}`,
    observe: () => {
      if (draft.getSnapshot() === state) void actions.inspect();
    },
    current: draft.current,
  };
}

type ReviewFromShelf = (id: string) => void;
type PublicationControlsProps = {
  search?: EntityPickerSearch | undefined;
  control: ReturnType<typeof usePublicationControls>;
  refresh: () => Promise<void>;
  onCommand?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  fixedWork?: boolean | undefined;
  reviewOrigin?: React.RefObject<Element | null>;
  shelf?: (review: ReviewFromShelf | null) => ReactNode;
};

export function PublicationControls(props: PublicationControlsProps) {
  return <PublicationControlsVisit key={props.control.scope} {...props} />;
}

function PublicationSubject({
  id,
  presentation,
  terminal = false,
  headingLevel,
  peer,
  children,
}: {
  id: string;
  presentation: PublicationPresentation | null | undefined;
  terminal?: boolean;
  headingLevel: 3 | 4;
  peer?: string | undefined;
  children?: ReactNode;
}) {
  const label = presentation?.label;
  const cover = presentation?.cover;
  const title = label?.state === 'available' ? label.value : m.realm_publication_selected();
  return (
    <div
      className="flex min-w-0 items-start gap-3 sm:gap-4"
      data-publication-presentation={terminal ? 'terminal' : 'original'}
    >
      {cover?.state === 'available' && (
        <Cover
          subject={{ id, title, types: [] }}
          cover={cover.value}
          src={coverSrc}
          size="sm"
          decorative
          labels={{ withheld: m.subject_cover_withheld(), reveal: m.subject_cover_reveal() }}
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        {peer && (
          <p className="text-sm text-muted-foreground">
            {terminal ? m.realm_publication_terminal_subject() : m.realm_publication_original_subject()}
          </p>
        )}
        <ContentItemHeading
          level={headingLevel}
          tabIndex={-1}
          className="scroll-my-28 text-lg leading-snug font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:text-xl"
        >
          <bdi lang={label?.state === 'available' ? label.language : undefined}>{title}</bdi>
        </ContentItemHeading>
        {label && label.state !== 'available' ? (
          <p data-publication-label={label.state} className="text-sm text-muted-foreground">
            {label.state === 'empty'
              ? m.realm_publication_label_empty()
              : label.state === 'concealed'
                ? m.realm_publication_label_concealed()
                : m.realm_publication_label_unavailable()}
          </p>
        ) : null}
        {cover?.state === 'available' ? (
          <CoverCredit full cover={cover.value} locale={getLocale()} />
        ) : cover ? (
          <p data-publication-cover={cover.state} className="text-sm text-muted-foreground">
            {cover.state === 'empty'
              ? m.realm_publication_cover_empty()
              : cover.state === 'concealed'
                ? m.realm_publication_cover_concealed()
                : m.realm_publication_cover_unavailable()}
          </p>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <ResourceIdentifier value={id} peers={peer ? [peer] : []} />
          {children}
        </div>
      </div>
    </div>
  );
}

type Action = PublicationChange['action'];
function actionLabel(action: Action) {
  return action === 'publish'
    ? m.realm_publication_publish()
    : action === 'withdraw'
      ? m.realm_publication_withdraw()
      : m.realm_publication_reject();
}

function PublicationDecision({
  control,
  fixedWork,
  onCommand,
  inspect,
  back,
}: Pick<PublicationControlsProps, 'control' | 'fixedWork' | 'onCommand'> & {
  inspect: () => void;
  back: () => void;
}) {
  const preparation = control.preparation;
  if (!preparation) return null;
  const { realm, current } = preparation;
  const adopted = current?.verdict === 'adopt';
  const primary: Action = adopted ? 'withdraw' : 'publish';
  const admitted = (['publish', 'withdraw', 'reject'] as const).filter(
    (action) => (!fixedWork || action === primary) && admittedPublicationCommand(preparation, action),
  );
  const primaryChoice = (action: Action) => (adopted ? action !== 'publish' : action === 'publish');
  const choices = admitted.filter(primaryChoice);
  const other = admitted.filter((action) => !primaryChoice(action));
  const button = (action: Action, closeMenu?: () => void) => (
    <Button
      key={action}
      className={closeMenu ? 'ui-menu-row' : 'ui-control'}
      disabled={control.locked}
      variant={action === 'reject' ? 'destructive' : closeMenu ? 'ghost' : action === 'publish' ? 'default' : 'outline'}
      onClick={(event) => {
        onCommand?.(event);
        closeMenu?.();
        void control.change(action);
      }}
    >
      {actionLabel(action)}
    </Button>
  );
  return (
    <div className="min-w-0 space-y-3">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium text-muted-foreground">{m.realm_publication_target()}</p>
            {realm.title.state === 'available' ? (
              <p className="text-lg font-semibold leading-snug">
                <bdi>{realm.title.value}</bdi>
              </p>
            ) : (
              <>
                <p>{m.realm_publication_title_unavailable()}</p>
                <ResourceIdentifier value={realm.realmId} />
              </>
            )}
          </div>
          {!fixedWork && !control.locked && (
            <Button
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              onClick={inspect}
              title={m.realm_publication_read()}
              aria-label={m.realm_publication_read()}
            >
              <RefreshCw aria-hidden />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-2">
          <p className="text-sm">
            {current === null
              ? m.realm_publication_no_decision()
              : adopted
                ? m.realm_publication_current_adopted()
                : current.verdict === 'withdraw'
                  ? m.realm_publication_current_withdrawn()
                  : m.realm_publication_current_rejected()}
          </p>
          {current && <RealmClaimDate value={current.decidedAt} compact className="text-sm text-muted-foreground" />}
        </div>
      </div>
      {control.locked ? null : !admitted.length ? (
        <>
          <p className="text-sm">{m.realm_publication_check_denied()}</p>
          {!fixedWork && (
            <Button className="ui-control" variant="ghost" onClick={back}>
              {m.realm_publication_back()}
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {adopted
              ? fixedWork
                ? m.realm_publication_remove_help()
                : m.realm_publication_reject_help()
              : m.realm_publication_publish_help()}
          </p>
          <ListRowControl data-content-item-slot="actions" className="flex flex-wrap gap-2">
            {choices.map((action) => button(action))}
            {other.length > 0 && (
              <Menu
                title={m.realm_publication_other()}
                trigger={
                  <Button type="button" variant="outline" className="ui-control">
                    {m.realm_publication_other()}
                    <ChevronDown aria-hidden className="size-4 shrink-0" />
                  </Button>
                }
                content={(close) => <div className="ui-menu-list">{other.map((action) => button(action, close))}</div>}
              />
            )}
            {!fixedWork && (
              <Button className="ui-control" variant="ghost" onClick={back}>
                {m.realm_publication_back()}
              </Button>
            )}
          </ListRowControl>
        </>
      )}
    </div>
  );
}

function PublicationControlsVisit({
  control,
  refresh,
  search,
  onCommand,
  fixedWork,
  shelf,
  reviewOrigin,
}: PublicationControlsProps) {
  const [expanded, setOpen] = useState(false);
  const open = fixedWork || expanded;
  const locale = getLocale();
  const searchSubjects = useMemo(() => search ?? publicationSubjectSearch(locale), [search, locale]);
  const selected = control.target;
  const { preparation, preparationState, outcome, busy, action } = control;
  const redirected = preparation && preparation.subject.currentId !== preparation.subject.originalId;
  const unknown = outcome?.kind === 'unavailable';
  const observe = open && !busy && !preparationState && (unknown || outcome?.kind === 'conflict');
  useVisibleRead(outcome, observe ? 0 : null, control.observe);
  const loading = preparationState === 'loading';
  const failedRead = preparationState === 'denied' || preparationState === 'unavailable';
  const chooser = !fixedWork && !selected && !unknown && !failedRead;
  const opener = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const focusRequest = useRef<{
    destination: 'summary' | 'picker' | 'result' | 'shelf';
    origin: Element | null;
    id?: string | undefined;
  } | null>(null);

  usePublicationLayoutEffect(() => {
    if (reviewOrigin?.current && loading) {
      focusRequest.current = { destination: 'summary', origin: reviewOrigin.current };
      reviewOrigin.current = null;
    }
    const request = focusRequest.current;
    if (!request) return;
    const { destination, origin, id } = request;
    if (document.activeElement !== origin && document.activeElement !== document.body) {
      focusRequest.current = null;
      return;
    }
    if ((destination === 'summary' && loading) || (destination === 'result' && busy)) return;
    focusRequest.current = null;
    if (destination === 'shelf') {
      const target = id && document.getElementById(`realm-publication-${id}`)?.querySelector('a');
      (target || opener.current)?.focus();
      return;
    }
    if (destination === 'result') {
      // The Realm caller owns its keyboard handoff after the supplying shelf refresh.
      if (outcome?.kind !== 'saved' || !onCommand) result.current?.focus();
      return;
    }
    if (!open) return;
    const target =
      destination === 'summary'
        ? (summary.current?.querySelector<HTMLElement>('[data-content-item-slot="title"]') ?? result.current)
        : picker.current?.querySelector<HTMLInputElement>('input');
    target?.focus();
    // Put the decision beside the chosen title in view even when the picker was
    // near the bottom of the screen. Keep the start of very long reviews readable.
    const block = target?.closest('fieldset');
    if (block && block.getBoundingClientRect().height < window.innerHeight - 180)
      block.scrollIntoView?.({ block: 'nearest' });
  });

  const choose = (id: string) => {
    if (!open || selected || control.locked) return;
    focusRequest.current = { destination: 'summary', origin: document.activeElement };
    void control.choose({ id });
  };
  const inspect = () => {
    focusRequest.current = { destination: 'summary', origin: document.activeElement };
    setOpen(true);
    if (outcome?.kind === 'conflict') void control.review();
    else void control.inspect();
  };
  const captureCommand = (event: MouseEvent<HTMLButtonElement>) => {
    onCommand?.(event);
    if (event.detail === 0) focusRequest.current = { destination: 'result', origin: event.currentTarget };
  };
  const clear = () => {
    focusRequest.current = { destination: 'picker', origin: document.activeElement };
    control.choose(null);
  };
  const back = () => {
    focusRequest.current = { destination: 'shelf', origin: document.activeElement, id: selected?.id };
    control.choose(null);
    setOpen(false);
  };
  const showResult = busy || !!outcome || (open && !!preparationState && preparationState !== 'ready');
  const resultText = busy
    ? m.realm_publication_saving()
    : loading
      ? m.realm_publication_reading()
      : preparationState === 'denied'
        ? m.realm_publication_check_denied()
        : preparationState === 'unavailable'
          ? m.realm_publication_preparation_unavailable()
          : outcome?.kind === 'saved'
            ? action === 'publish'
              ? m.realm_publication_saved()
              : action === 'reject'
                ? m.realm_publication_rejected()
                : m.realm_publication_removed()
            : outcome?.kind === 'denied'
              ? m.realm_publication_denied()
              : outcome?.kind === 'invalid'
                ? m.realm_publication_invalid()
                : outcome?.kind === 'conflict'
                  ? m.realm_publication_conflict()
                  : null;
  const canInspect =
    (!preparation || unknown) &&
    !busy &&
    !loading &&
    outcome?.kind !== 'conflict' &&
    (selected || preparationState) &&
    (!fixedWork || unknown);
  return (
    <>
      <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
        {!fixedWork && (
          <h3>
            <Button
              ref={opener}
              className="ui-control scroll-my-24"
              variant="outline"
              aria-expanded={!!open}
              onClick={() => {
                focusRequest.current = null;
                if (open) opener.current?.focus();
                setOpen(!open);
              }}
            >
              <BookPlus aria-hidden />
              {m.realm_publication_curate()}
              <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
            </Button>
          </h3>
        )}
        {(open || showResult) && (
          <div className={`@container min-w-0 space-y-3 ${fixedWork ? '' : 'border-b border-border pb-4'}`}>
            {open && selected && (preparation || !showResult) && (
              <fieldset className="grid min-w-0 scroll-my-24 gap-4 @2xl:grid-cols-2 @2xl:gap-8">
                <div className="min-w-0 space-y-3" ref={summary}>
                  <ContentItemFrame
                    as="div"
                    role="group"
                    className="min-w-0"
                    aria-label={m.realm_publication_selected()}
                    data-publication-subject="original"
                  >
                    <PublicationSubject
                      id={selected.id}
                      headingLevel={fixedWork ? 3 : 4}
                      presentation={preparation?.subject.presentation.original}
                      peer={redirected ? preparation.subject.currentId : undefined}
                    >
                      {!fixedWork && !control.locked && (
                        <ListRowControl data-content-item-slot="actions">
                          <Button className="ui-control-sm px-2" size="sm" variant="ghost" onClick={clear}>
                            {m.realm_publication_change()}
                          </Button>
                        </ListRowControl>
                      )}
                    </PublicationSubject>
                  </ContentItemFrame>
                  {redirected && (
                    <div data-publication-subject="terminal" className="min-w-0 border-s border-border ps-3">
                      <PublicationSubject
                        id={preparation.subject.currentId}
                        headingLevel={fixedWork ? 3 : 4}
                        presentation={preparation.subject.presentation.terminal}
                        terminal
                        peer={selected.id}
                      />
                    </div>
                  )}
                </div>
                <PublicationDecision
                  control={control}
                  fixedWork={fixedWork}
                  inspect={inspect}
                  back={back}
                  onCommand={captureCommand}
                />
              </fieldset>
            )}
            {showResult && (
              <div className="min-w-0 max-w-prose space-y-2">
                {selected && !preparation && !loading && !busy && (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {fixedWork && control.receiptRealm ? (
                      <p className="text-lg font-semibold">
                        <bdi>{control.receiptRealm}</bdi>
                      </p>
                    ) : selected.title ? (
                      <p className="text-lg font-semibold">
                        <bdi lang={Object.keys(selected.labels)[0]}>{selected.title}</bdi>
                      </p>
                    ) : (
                      <ResourceIdentifier value={selected.id} />
                    )}
                    {(unknown || outcome?.kind === 'conflict') && action && <span>{actionLabel(action)}</span>}
                  </div>
                )}
                <p
                  ref={result}
                  role="status"
                  tabIndex={-1}
                  className="scroll-my-28 font-medium focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {resultText}
                  {unknown && <span className="block">{m.realm_publication_uncertain()}</span>}
                </p>
              </div>
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
              {unknown && (
                <Button
                  className="ui-control"
                  onClick={(event) => {
                    captureCommand(event);
                    void control.retry();
                  }}
                >
                  {m.realm_publication_retry()}
                </Button>
              )}
              {outcome?.kind === 'conflict' && (
                <>
                  {(!open || failedRead) && !loading && (
                    <Button className="ui-control" onClick={inspect}>
                      {m.realm_publication_review()}
                    </Button>
                  )}
                  {!fixedWork && (
                    <Button className="ui-control" variant="outline" onClick={() => void refresh()}>
                      {m.realm_shelf_restart()}
                    </Button>
                  )}
                </>
              )}
              {open && canInspect && !observe && (
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={inspect}>
                  <RefreshCw aria-hidden />
                  {m.realm_publication_read()}
                </Button>
              )}
              {open && !fixedWork && failedRead && !control.locked && (
                <Button className="ui-control-sm" size="sm" variant="ghost" onClick={clear}>
                  {m.realm_publication_change()}
                </Button>
              )}
              {open && !fixedWork && !control.locked && showResult && (
                <Button className="ui-control-sm" size="sm" variant="ghost" onClick={back}>
                  {m.realm_publication_back()}
                </Button>
              )}
            </div>
            {open && chooser && (
              <div className="min-w-0 max-w-xl space-y-1" ref={picker}>
                <p className="text-sm font-medium">{m.realm_publication_choose()}</p>
                <EntityPicker
                  key={JSON.stringify([control.scope, locale])}
                  disabled={control.locked}
                  label={m.realm_publication_choose()}
                  placeholder={m.realm_publication_search()}
                  value={[]}
                  search={searchSubjects}
                  src={coverSrc}
                  onValueChange={(items) => {
                    if (items[0]) choose(items[0].id);
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
      {shelf?.(open && chooser && !control.locked ? choose : null)}
    </>
  );
}

type ShelfActivation = (action: (intent?: object) => Promise<void>, event: MouseEvent<HTMLButtonElement>) => void;

/** Only an explicit keyboard continuation can hand off focus, while its accepted read still owns the page. */
export function useShelfContinuationFocus(
  shelf: { continuation: ShelfContinuationResult | null; busy: boolean; failure: string | null },
  name: string,
) {
  const boundaryRef = useRef<HTMLHeadingElement>(null);
  const item = useRef<HTMLElement | null>(null);
  const recoveryRef = useRef<HTMLButtonElement>(null);
  const pending = useRef<{ intent: object; trigger: HTMLButtonElement } | null>(null);
  const [result, setResult] = useState<{ receipt: ShelfContinuationResult; text: string } | null>(null);
  const receipt = shelf.continuation;
  const activate: ShelfActivation = (action, event) => {
    pending.current = null;
    setResult(null);
    if (event.detail === 0 && event.currentTarget === document.activeElement) {
      pending.current = { intent: {}, trigger: event.currentTarget };
    }
    void action(pending.current?.intent);
  };

  usePublicationLayoutEffect(() => {
    if (!shelf.busy || !pending.current) return;
    const cancel = () => {
      pending.current = null;
    };
    const moved = (event: FocusEvent) => {
      if (event.target !== pending.current?.trigger) cancel();
    };
    document.addEventListener('pointerdown', cancel);
    document.addEventListener('focusin', moved);
    return () => {
      document.removeEventListener('pointerdown', cancel);
      document.removeEventListener('focusin', moved);
    };
  }, [shelf.busy]);

  usePublicationLayoutEffect(() => {
    const activation = pending.current;
    if (shelf.busy || !activation || receipt?.intent !== activation.intent) return;
    pending.current = null;
    if (!receipt.current()) return;
    // Disabling or removing the activated button can leave focus on the document body.
    const active = document.activeElement;
    if (active !== activation.trigger && active !== document.body) return;
    const target = shelf.failure ? recoveryRef.current : (item.current ?? boundaryRef.current);
    if (!target?.isConnected) return;
    target.focus();
    if (!shelf.failure) {
      setResult({
        receipt,
        text: receipt.count
          ? m.realm_shelf_added({ shelf: name, count: receipt.count })
          : m.realm_shelf_sparse({ shelf: name }),
      });
    }
  }, [receipt, shelf.busy, shelf.failure, name]);

  return {
    boundaryRef,
    itemRef: (node: HTMLElement | null) => {
      item.current = node;
    },
    recoveryRef,
    activate,
    firstId: receipt?.firstId ?? null,
    regionLabel: m.realm_shelf_added_region({ shelf: name }),
    announcement: result?.receipt.current() ? result.text : '',
  };
}

export function ShelfContinuation({
  next,
  busy,
  failure,
  load,
  retry,
  label,
  onContinue,
  recoveryRef,
}: {
  next: string | null;
  busy: boolean;
  failure: 'denied' | 'unavailable' | 'stale' | null;
  load: (restart?: boolean, intent?: object) => Promise<void>;
  retry: (intent?: object) => Promise<void>;
  label: string;
  onContinue?: ShelfActivation;
  recoveryRef?: React.Ref<HTMLButtonElement>;
}) {
  const activate = (event: MouseEvent<HTMLButtonElement>, action: (intent?: object) => Promise<void>) => {
    if (onContinue) onContinue(action, event);
    else void action();
  };
  return (
    <ContentItemFrame as="div" className="min-w-0 space-y-2 [overflow-wrap:anywhere]" aria-busy={busy}>
      {failure ? (
        <p role="status" className="text-sm text-muted-foreground">
          {failure === 'denied'
            ? m.realm_shelf_denied()
            : failure === 'stale'
              ? m.realm_shelf_stale()
              : m.realm_shelf_unavailable()}
        </p>
      ) : null}
      <ListRowControl data-content-item-slot="actions">
        {failure === 'stale' || failure === 'denied' ? (
          <Button
            ref={recoveryRef}
            className="ui-control"
            variant="outline"
            disabled={busy}
            onClick={(event) => activate(event, (intent) => load(true, intent))}
          >
            {m.realm_shelf_restart()}
          </Button>
        ) : failure === 'unavailable' ? (
          <Button
            ref={recoveryRef}
            className="ui-control"
            variant="outline"
            disabled={busy}
            onClick={(event) => activate(event, retry)}
          >
            {busy ? m.realm_shelf_loading() : m.realm_shelf_retry()}
          </Button>
        ) : next ? (
          <Button
            ref={recoveryRef}
            className="ui-control"
            variant="outline"
            disabled={busy}
            onClick={(event) => activate(event, (intent) => load(undefined, intent))}
          >
            {busy ? m.realm_shelf_loading() : label}
          </Button>
        ) : null}
      </ListRowControl>
    </ContentItemFrame>
  );
}
