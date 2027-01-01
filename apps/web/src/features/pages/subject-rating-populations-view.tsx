import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { OverviewContext } from './overview-context';
import { WorkReviewLink } from './work-review-link';
import { useQuery, useQueryClient, type QueryClient, type QueryCacheNotifyEvent } from '@tanstack/react-query';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { useSession } from '../../session/query';
import { readSubjectRatingPopulations } from './subject-rating-populations-actions';
import { type PopulationEnvelope, type PopulationInput, type PopulationItem } from './subject-rating-populations';
import { POPULATION_LIMIT } from './rating-realm-labels';
import type { RatingQuestion } from './subject-ratings';
import { admitRatingRetry } from './rating-retry-admission';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { RatingAggregate, RatingSourceStatus } from './subject-ratings-view';
import { usePopulationPageFocus } from './population-page-focus';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { readSparseWindows } from '../../search/read-sparse-windows';
import type { PageMove } from '../../search/visited-pages';
import {
  acceptPopulationPage,
  populationHistory,
  NATIVE_POPULATION_CURSOR_MAX_LENGTH,
  type PopulationPageRequest,
  type PopulationPosition,
  nextPopulationPage,
  previousPopulationPage,
  populationRequestKey,
  restartPopulationProgress,
  startPopulationProgress,
} from './rating-population-progress';
import { admitPopulationEnvelope } from './population-envelope-admission';
import { browserObservation, browserSessionOwner, cachedBrowserSession } from '../../session';

type Session = ReturnType<typeof useSession>;
export type PopulationTransport = (input: PopulationInput, signal?: AbortSignal) => Promise<PopulationEnvelope>;
const transport: PopulationTransport = (data, signal) =>
  readSubjectRatingPopulations(signal ? { data, signal } : { data });
const actionClass =
  'ui-control focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';
let serial = 0;

/** Subscribes before a mounted owner starts work. Cache observations retire monotonically before React commits. */
class PopulationRegistry {
  readonly id = ++serial;
  epoch = 0;
  private revision = 0;
  private listeners = new Set<() => void>();
  private leases = new Map<string, PopulationLease>();
  private versions = new Map<string, number>();
  private sourceData = new WeakMap<QueryCacheNotifyEvent['query'], unknown>();
  constructor(readonly client: QueryClient) {
    client.getQueryCache().subscribe((event) => this.observe(event));
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.revision;
  serverSnapshot = () => 0;
  private notify() {
    this.revision++;
    for (const listener of this.listeners) listener();
  }
  rememberQuestion(subject: string, locale: string) {
    const query = this.client
      .getQueryCache()
      .find({ queryKey: ['subject-rating', subject, locale, 'question'], exact: true });
    if (query && !this.sourceData.has(query)) this.sourceData.set(query, query.state.data);
  }
  private dataReplaced(query: QueryCacheNotifyEvent['query']) {
    const replaced = this.sourceData.has(query) && this.sourceData.get(query) !== query.state.data;
    this.sourceData.set(query, query.state.data);
    return replaced;
  }
  private observe(event: QueryCacheNotifyEvent) {
    // Observer results are announced before the cache success event. They are not replacements.
    if (event.type !== 'added' && event.type !== 'removed' && event.type !== 'updated') return;
    const { query } = event;
    if (query.queryKey[0] === 'subject-rating' && query.queryKey[3] === 'question') {
      const previous = this.sourceData.get(query);
      const replaced = this.dataReplaced(query);
      if (event.type === 'removed' || (replaced && previous !== undefined)) {
        this.epoch++;
        this.notify();
      }
      return;
    }
    if (event.type === 'removed') this.versions.delete(query.queryHash);
    const key = query.meta?.ratingPopulationLease;
    if (typeof key !== 'string') return;
    const replaced = this.dataReplaced(query);
    const lease = this.leases.get(key);
    if (!lease?.isCurrent() || !lease.ownsQuery?.(query.queryHash)) return;
    if (
      event.type === 'removed' ||
      (replaced && !(event.type === 'updated' && event.action.type === 'success')) ||
      (event.type === 'updated' && event.action.type === 'success' && event.action.manual)
    ) {
      lease.retire();
      this.epoch++;
      this.notify();
    } else if (event.type === 'updated' && event.action.type === 'success') {
      this.versions.set(query.queryHash, this.version(query.queryHash) + 1);
      this.notify();
    }
  }
  version(hash: string) {
    return this.versions.get(hash) ?? 0;
  }
  register(lease: PopulationLease) {
    this.leases.set(lease.key, lease);
  }
  remove(lease: PopulationLease) {
    this.leases.delete(lease.key);
  }
}
const registries = new WeakMap<QueryClient, PopulationRegistry>();
function registryFor(client: QueryClient) {
  let registry = registries.get(client);
  if (!registry) {
    registry = new PopulationRegistry(client);
    registries.set(client, registry);
  }
  return registry;
}
type PopulationLease = { key: string; isCurrent(): boolean; retire(): void; ownsQuery?: (hash: string) => boolean };

export function useRatingPopulations(
  input: {
    subjectId: string;
    question: string;
    questionIdentity?: string;
    locale: string;
    session: Session;
    enabled?: boolean;
  },
  read: PopulationTransport = transport,
) {
  const client = useQueryClient();
  const registry = useMemo(() => registryFor(client), [client]);
  const observationStore = useMemo(() => browserObservation(client), [client]);
  const observation = useSyncExternalStore(
    observationStore.subscribe,
    observationStore.getSnapshot,
    observationStore.getServerSnapshot,
  );
  const sessionOwnerStore = browserSessionOwner;
  const sessionOwner = useSyncExternalStore(
    sessionOwnerStore.subscribe,
    sessionOwnerStore.getSnapshot,
    sessionOwnerStore.getServerSnapshot,
  );
  registry.rememberQuestion(input.subjectId, input.locale);
  useSyncExternalStore(registry.subscribe, registry.snapshot, registry.serverSnapshot);
  const cached = cachedBrowserSession(client);
  const ownsSession = sessionOwner.client === null || sessionOwner.client === client;
  const reader =
    ownsSession &&
    cached.state === 'signed-in' &&
    observation.state === 'signed-in' &&
    observation.observation.subject === cached.subject
      ? (cached.subject ?? null)
      : null;
  const anonymous = ownsSession && cached.state === 'signed-out' && observation.state === 'signed-out';
  const enabled = input.enabled !== false && (anonymous || reader !== null);
  const signature = JSON.stringify([
    registry.id,
    registry.epoch,
    sessionOwner.revision,
    ownsSession,
    input.subjectId,
    input.question,
    input.questionIdentity,
    input.locale,
    reader,
    anonymous,
    observation.state,
    observation.state === 'signed-in' ? observation.observation.id : null,
    enabled,
  ]);
  const desired = useRef({ signature, read });
  desired.current = { signature, read };
  const [owner, setOwner] = useState<{ signature: string; lease: PopulationLease } | null>(null);
  useLayoutEffect(() => {
    if (!enabled) {
      setOwner(null);
      return;
    }
    let live = true;
    const epoch = registry.epoch;
    const observationIdentity = JSON.stringify([
      observation.state,
      observation.state === 'signed-in' ? observation.observation.subject : null,
      observation.state === 'signed-in' ? observation.observation.id : null,
    ]);
    const lease: PopulationLease = {
      key: JSON.stringify([registry.id, sessionOwner.revision, ++serial, input.subjectId, input.question, reader]),
      isCurrent: () => {
        const currentOwner = sessionOwnerStore.getSnapshot();
        const currentObservation = observationStore.getSnapshot();
        const currentSession = cachedBrowserSession(client);
        const currentObservationIdentity = JSON.stringify([
          currentObservation.state,
          currentObservation.state === 'signed-in' ? currentObservation.observation.subject : null,
          currentObservation.state === 'signed-in' ? currentObservation.observation.id : null,
        ]);
        return (
          live &&
          currentOwner === sessionOwner &&
          (currentOwner.client === null || currentOwner.client === client) &&
          registry.epoch === epoch &&
          desired.current.signature === signature &&
          desired.current.read === read &&
          currentObservationIdentity === observationIdentity &&
          (anonymous
            ? currentSession.state === 'signed-out'
            : currentSession.state === 'signed-in' && currentSession.subject === reader)
        );
      },
      retire: () => {
        live = false;
      },
    };
    registry.register(lease);
    setOwner({ signature, lease });
    return () => {
      lease.retire();
      registry.remove(lease);
    };
  }, [
    registry,
    signature,
    enabled,
    reader,
    anonymous,
    observation,
    observationStore,
    sessionOwner,
    sessionOwnerStore,
    read,
    client,
    input.subjectId,
    input.question,
  ]);
  const lease = owner?.signature === signature ? owner.lease : undefined;
  return { lease, reader, registry, client };
}

/** Real directory and exact selected comparisons, isolated from every public cache and head operand. */
export function SubjectRatingPopulations({
  subjectId,
  question,
  locale,
  session,
  enabled = true,
  read = transport,
}: {
  subjectId: string;
  question: RatingQuestion;
  locale: string;
  session: Session;
  enabled?: boolean;
  read?: PopulationTransport;
}) {
  const admission = useRatingPopulations(
    {
      subjectId,
      question: question.id,
      questionIdentity: JSON.stringify([
        question.revision,
        question.grain,
        question.scale.min,
        question.scale.max,
        question.scale.displayStep,
      ]),
      locale,
      session,
      enabled,
    },
    read,
  );
  const key = admission.lease?.key ?? 'inactive';
  // A new reader/visit gets a fresh component and fresh selection, including after ABA restoration.
  return <PopulationVisit key={key} {...{ subjectId, question, locale, read, admission }} />;
}

type Admission = ReturnType<typeof useRatingPopulations>;
function PopulationVisit({
  subjectId,
  question,
  locale,
  read,
  admission,
}: {
  subjectId: string;
  question: RatingQuestion;
  locale: string;
  read: PopulationTransport;
  admission: Admission;
}) {
  const reviewsHref = useContext(OverviewContext)?.reviewsHref;
  const options = { locale: locales.find((item) => item === locale) ?? 'en' };
  const { lease, reader, registry } = admission;
  const [pageState, setPageState] = useState(startPopulationProgress);
  const [selection, setSelection] = useState<{ ids: string[]; revision: number }>({ ids: [], revision: 0 });
  const { request } = pageState;
  const acceptedRequest = pageState.accepted ?? request;
  const selected = selection.ids;
  const cursorKey = populationRequestKey(request);
  const acceptedKey = populationRequestKey(acceptedRequest);
  const selectedKey = JSON.stringify([selection.revision, selected]);
  const wanted = useRef({ cursorKey, acceptedKey, selectedKey });
  wanted.current = { cursorKey, acceptedKey, selectedKey };
  // The same Query owns the whole turn. Only the requested and retained pages keep an address.
  const reached = useRef(new WeakMap<PopulationPageRequest, PopulationPosition>());
  const progress = useRef(pageState);
  progress.current = pageState;
  const helpId = useId();
  const region = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () => mounted.current && lease?.isCurrent() === true;

  function query(kind: 'directory' | 'selected', pageRequest = request) {
    const pageKey = populationRequestKey(pageRequest);
    const operand = kind === 'directory' ? pageKey : selectedKey;
    const queryKey = ['subject-rating-populations', subjectId, question.id, locale, reader, lease?.key, kind, operand];
    const hash = JSON.stringify(queryKey);
    const matches = () =>
      current() &&
      (kind === 'directory'
        ? wanted.current.cursorKey === pageKey || wanted.current.acceptedKey === pageKey
        : wanted.current.selectedKey === selectedKey);
    return {
      queryKey,
      queryHash: hash,
      meta: { ratingPopulationLease: lease?.key },
      staleTime: Infinity,
      gcTime: 0,
      structuralSharing: false,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      enabled: current() && (kind === 'directory' || selected.length > 0),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const version = registry.version(hash);
        if (!matches()) throw new Error('Rating population visit retired');
        if (kind === 'directory' && progress.current.stopped) throw new Error('Rating population traversal stopped');
        const scope = { id: subjectId, question: question.id, locale, expectedReader: reader };
        async function inspect(input: PopulationInput) {
          const value = await read(input, signal);
          signal.throwIfAborted();
          if (!matches() || registry.version(hash) !== version) throw new Error('Rating population response retired');
          const admitted = admitPopulationEnvelope(value, input);
          if (
            !admitted ||
            !matches() ||
            registry.version(hash) !== version ||
            admitted.reader !== reader ||
            admitted.subject !== subjectId ||
            admitted.question !== question.id
          )
            throw new Error('Rating population response retired');
          return admitted;
        }
        if (kind === 'selected') return inspect({ ...scope, selected });
        const state = progress.current;
        const position = reached.current.get(pageRequest);
        const history = position?.history ?? populationHistory(state, pageRequest);
        const turn = await readSparseWindows({
          signal,
          cursor: position?.cursor ?? pageRequest.cursor ?? null,
          history,
          allowEmptyCursor: true,
          current: () => matches() && !progress.current.stopped && registry.version(hash) === version,
          read: (cursor) => {
            reached.current.set(pageRequest, { cursor, history });
            return inspect({ ...scope, ...(cursor !== null && { cursor }) });
          },
          next: ({ result }) => {
            if (result.kind !== 'ready') return;
            const { items, next, incomplete, retryAt } = result.value;
            if (
              items.length ||
              incomplete ||
              !admitRatingRetry(retryAt) ||
              next === null ||
              next.length > NATIVE_POPULATION_CURSOR_MAX_LENGTH
            )
              return;
            return next;
          },
        });
        reached.current.set(pageRequest, { cursor: turn.cursor, history: turn.history });
        return turn.value;
      },
    };
  }
  const directoryOptions = query('directory');
  const acceptedOptions = query('directory', acceptedRequest);
  const selectedOptions = query('selected');
  if (lease)
    lease.ownsQuery = (hash) =>
      current() && [directoryOptions.queryHash, acceptedOptions.queryHash, selectedOptions.queryHash].includes(hash);
  const directory = useQuery(directoryOptions);
  // Keep the accepted page observed while a different request is pending. Its disclosure context
  // remains live, and gcTime: 0 removes superseded queries as soon as both observers move on.
  const acceptedDirectory = useQuery({ ...acceptedOptions, enabled: false });
  const comparison = useQuery(selectedOptions);
  const pageVersion = registry.version(directoryOptions.queryHash);
  const acceptedVersion = registry.version(acceptedOptions.queryHash);
  const selectionVersion = registry.version(selectedOptions.queryHash);
  const directoryGuard = () =>
    current() &&
    wanted.current.cursorKey === cursorKey &&
    wanted.current.acceptedKey === acceptedKey &&
    registry.version(directoryOptions.queryHash) === pageVersion &&
    registry.version(acceptedOptions.queryHash) === acceptedVersion;
  const selectionGuard = () =>
    current() &&
    wanted.current.selectedKey === selectedKey &&
    registry.version(selectedOptions.queryHash) === selectionVersion;
  const guard = () => directoryGuard() && selectionGuard();
  const pending = pageState.accepted?.revision !== request.revision;
  const busy = directory.isFetching || acceptedDirectory.isFetching;
  const directoryKind = directory.data?.result.kind;
  // Transport failures preserve the accepted page; current refusal/withdrawal does not.
  const disclosed = !directoryKind || directoryKind === 'ready' || directoryKind === 'failed';
  const page =
    current() && disclosed && acceptedDirectory.data?.result.kind === 'ready'
      ? acceptedDirectory.data.result.value
      : undefined;
  const observed = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (!current()) return;
    const sources = new Map([
      [acceptedOptions.queryHash, { request: acceptedRequest, version: acceptedVersion, data: acceptedDirectory.data }],
      [directoryOptions.queryHash, { request, version: pageVersion, data: directory.data }],
    ]);
    let next = pageState;
    for (const [hash, source] of sources) {
      if (source.version === observed.current.get(hash)) continue;
      const result = source.data?.result;
      if (result?.kind === 'ready')
        next = acceptPopulationPage(next, source.request, result.value.next, reached.current.get(source.request));
      else if (result && result.kind !== 'failed' && result.kind !== 'idle') next = { ...next, accepted: undefined };
    }
    observed.current = new Map([...sources].map(([hash, source]) => [hash, source.version]));
    if (next !== pageState) setPageState(next);
  }, [directory.data, acceptedDirectory.data, pageVersion, acceptedVersion, cursorKey, acceptedKey]);
  const comparisons = current() && comparison.data?.result.kind === 'ready' ? comparison.data.result.value : undefined;
  const directoryOutcome = directory.isFetching
    ? { kind: 'idle' as const }
    : (directory.data?.result ?? {
        kind: directory.isError ? ('failed' as const) : ('idle' as const),
      });
  const selectedOutcome = comparison.data?.result ?? {
    kind: comparison.isError ? ('failed' as const) : ('idle' as const),
  };
  const visibility = useRef<{ hidden: Set<string>; directory?: PopulationEnvelope; selected?: PopulationEnvelope }>({
    hidden: new Set(),
  });
  if (acceptedDirectory.data && visibility.current.directory !== acceptedDirectory.data) {
    visibility.current.directory = acceptedDirectory.data;
    const retained = new Set([...selected, ...(page?.items.map((item) => item.id) ?? [])]);
    for (const id of visibility.current.hidden) if (!retained.has(id)) visibility.current.hidden.delete(id);
    for (const item of page?.items ?? []) visibility.current.hidden.delete(item.id);
  }
  if (comparison.data && visibility.current.selected !== comparison.data) {
    visibility.current.selected = comparison.data;
    const readable = new Set(comparisons?.items.map((item) => item.id));
    for (const id of selected) {
      if (readable.has(id)) visibility.current.hidden.delete(id);
      else visibility.current.hidden.add(id);
    }
  }
  const choices = page?.items.filter((item) => !visibility.current.hidden.has(item.id)) ?? [];
  const peers = identityPeers(
    [...choices, ...(comparisons?.items ?? [])],
    (item) => item.id,
    (item) => [item.name],
  );
  const choiceLabel = (item: { id: string; name: string }) =>
    peers.has(item.id) ? item.name + ' · ' + shortenIdentifier(item.id, peers.get(item.id)) : item.name;
  const selectedRetryAt =
    selectedOutcome.kind === 'ready'
      ? selectedOutcome.value.retryAt
      : selectedOutcome.kind === 'failed' && 'retryAt' in selectedOutcome
        ? selectedOutcome.retryAt
        : undefined;
  const selectedRetryAfter =
    selectedOutcome.kind === 'ready'
      ? selectedOutcome.value.retryAfter
      : selectedOutcome.kind === 'failed' && 'retryAfter' in selectedOutcome
        ? selectedOutcome.retryAfter
        : undefined;
  const selectedWaiting = useRetryWait(selectedRetryAt);
  const canRetrySelection =
    selected.length > 0 &&
    (selectedOutcome.kind !== 'ready' ||
      comparisons?.incomplete ||
      comparisons?.items.some((item) => item.figure.kind !== 'ready') ||
      selectedRetryAfter !== undefined);
  const pageFocus = usePopulationPageFocus({
    owner: {
      subject: subjectId,
      question: question.id,
      locale,
      read,
      ...(lease?.key !== undefined ? { lease: lease.key } : {}),
      reader,
      isCurrent: current,
    },
    requestKey: cursorKey,
    ready: Boolean(page && !pending && !busy && guard()),
    region,
  });

  const changeSelection = (next: string[]) => {
    if (!selectionGuard() || next.length > POPULATION_LIMIT) return;
    const revision = selection.revision + 1;
    wanted.current = { ...wanted.current, selectedKey: JSON.stringify([revision, next]) };
    setSelection({ ids: next, revision });
  };
  const move = (movement: PageMove, source: HTMLElement, cursor?: string) => {
    if (!directoryGuard() || (movement !== 'first' && (busy || pending))) return;
    const next =
      movement === 'first'
        ? restartPopulationProgress(pageState)
        : movement === 'previous'
          ? previousPopulationPage(pageState, cursor)
          : nextPopulationPage(pageState, page?.next ?? null);
    if (next === pageState) return;
    const nextKey = populationRequestKey(next.request);
    wanted.current = { ...wanted.current, cursorKey: nextKey };
    pageFocus.capture(source, nextKey);
    setPageState(next);
  };
  const retry = (kind: 'directory' | 'selected') => {
    if (kind === 'directory' ? !directoryGuard() || busy || !!pageState.stopped : !selectionGuard()) return;
    if (
      kind === 'directory' &&
      !admitRatingRetry(
        directoryOutcome.kind === 'failed' && 'retryAt' in directoryOutcome ? directoryOutcome.retryAt : undefined,
      )
    )
      return;
    if (kind === 'selected' && !admitRatingRetry(selectedRetryAt)) return;
    // No mutation/invalidation of siblings, own votes, or drafts. Query finally is owned by TanStack.
    if (kind === 'directory') {
      const source = region.current?.ownerDocument.activeElement;
      if (source instanceof HTMLElement) pageFocus.capture(source, cursorKey);
    }
    void (kind === 'directory' ? directory.refetch() : comparison.refetch()).catch(() => {});
  };
  const clear = () => {
    if (!selectionGuard()) return;
    region.current?.querySelector<HTMLElement>('legend')?.focus();
    changeSelection([]);
  };

  if (!lease || !current()) return null;
  return (
    <div ref={region} data-slot="rating-populations" className="min-w-0 space-y-5 border-t pt-5 text-sm">
      <FieldSet aria-describedby={helpId} aria-busy={directory.isFetching}>
        <FieldLegend
          tabIndex={-1}
          className="text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {m.rating_population_choose({}, options)}
        </FieldLegend>
        <FieldDescription id={helpId}>
          {m.rating_population_help({ limit: String(POPULATION_LIMIT) }, options)}
        </FieldDescription>
        <RatingSourceStatus
          outcome={directoryOutcome}
          source="directory"
          showLabel={false}
          locale={locale}
          retry={pageState.stopped ? undefined : () => retry('directory')}
          owner={{ subject: subjectId, incarnation: lease.key, isCurrent: current }}
        />
        {pageState.stopped && <p role="status">{m.relation_window_cycle({}, options)}</p>}
        {page && (
          <>
            {pageState.unusableContinuation && <p role="status">{m.rating_population_unavailable({}, options)}</p>}
            {choices.length === 0 && <p role="status">{m.rating_population_empty_page({}, options)}</p>}
            {page.incomplete && <p role="status">{m.rating_population_concealed({}, options)}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              {choices.map((item) => (
                <Field key={item.id} orientation="horizontal" className="min-w-0">
                  <label
                    className={`flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 border px-3 py-2 wrap-anywhere ${selected.includes(item.id) ? 'border-primary/50 bg-primary/5' : 'hover:bg-muted/50'}`}
                  >
                    <input
                      type="checkbox"
                      aria-describedby={helpId}
                      className="size-4 shrink-0 accent-primary"
                      checked={selected.includes(item.id)}
                      disabled={!selected.includes(item.id) && selected.length >= POPULATION_LIMIT}
                      onChange={() => {
                        if (guard())
                          changeSelection(
                            selected.includes(item.id)
                              ? selected.filter((id) => id !== item.id)
                              : [...selected, item.id],
                          );
                      }}
                    />
                    <span className="min-w-0 wrap-anywhere">
                      <bdi>{item.name}</bdi>
                      {peers.has(item.id) && (
                        <>
                          {' '}
                          <code
                            dir="ltr"
                            className="inline-block max-w-full text-xs text-muted-foreground wrap-anywhere"
                          >
                            {shortenIdentifier(item.id, peers.get(item.id))}
                          </code>
                        </>
                      )}
                    </span>
                  </label>
                </Field>
              ))}
            </div>
            {selected.length === POPULATION_LIMIT && (
              <p role="status">{m.rating_population_limit({ limit: String(POPULATION_LIMIT) }, options)}</p>
            )}
            {(!pending || busy) && !pageState.stopped && !pageState.unusableContinuation && (
              <VisitedPageNavigation
                current={pageState.position}
                offered={page.next}
                section={m.rating_population_choose({}, options)}
                trail={pageState.trail}
                allowEmptyCursor
                locale={locale}
                busy={busy || pending}
                onSelect={(cursor, movement, control) => move(movement, control, cursor)}
              />
            )}
          </>
        )}
        {(pageState.stopped ||
          pageState.unusableContinuation ||
          ((pending || !page) &&
            (reached.current.get(request)?.cursor != null || request.cursor !== undefined || pageState.accepted))) && (
          <Button
            className={actionClass}
            type="button"
            variant="outline"
            onClick={(event) => move('first', event.currentTarget)}
          >
            {m.rating_population_restart({}, options)}
          </Button>
        )}
      </FieldSet>
      {selected.length > 0 && (
        <div
          data-slot="rating-selected"
          data-retry-after={selectedRetryAfter}
          className="min-w-0 space-y-3 border-t pt-5"
          role="region"
          aria-labelledby={`${helpId}-selected`}
          aria-busy={comparison.isFetching}
        >
          <h3 id={`${helpId}-selected`} className="text-base font-semibold">
            {m.rating_population_source_selected({}, options)}
          </h3>
          <RatingSourceStatus
            outcome={selectedOutcome}
            source="selected"
            showLabel={false}
            locale={locale}
            retry={() => retry('selected')}
            owner={{
              subject: subjectId,
              incarnation: `${lease.key}:${selectedKey}`,
              isCurrent: current,
            }}
          />
          {selectedWaiting && selectedOutcome.kind === 'ready' && (
            <p role="status">{m.search_recovery_wait({}, options)}</p>
          )}
          {comparisons?.incomplete && <p role="status">{m.rating_population_concealed({}, options)}</p>}
          <ul className="divide-y divide-border">
            {comparisons?.items.map((item) => (
              <li key={item.id} data-slot="rating-comparison" className="min-w-0">
                <ContentItemFrame
                  as="div"
                  data-slot="content-item-frame"
                  className="min-w-0 space-y-3 py-4 wrap-anywhere"
                >
                  <ContentItemHeading
                    level={4}
                    className="text-[17px] leading-snug font-semibold sm:text-lg md:text-xl"
                  >
                    {m.work_rating_members({ name: item.name }, options)}
                    {peers.has(item.id) && (
                      <>
                        {' '}
                        <ResourceIdentifier
                          value={item.id}
                          peers={peers.get(item.id)}
                          label={m.realm_resource_label({}, options)}
                          locale={locale}
                        />
                      </>
                    )}
                  </ContentItemHeading>
                  <div data-content-item-slot="preview">
                    <PopulationFigure {...{ item, question, locale }} />
                  </div>
                  <ListRowControl data-content-item-slot="actions" className="flex flex-wrap gap-2">
                    {reviewsHref && (
                      <WorkReviewLink href={reviewsHref} id={item.id} name={choiceLabel(item)} locale={locale} />
                    )}
                    <Button
                      className={actionClass}
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (!guard()) return;
                        region.current?.querySelector<HTMLElement>('legend')?.focus();
                        changeSelection(selected.filter((id) => id !== item.id));
                      }}
                    >
                      {m.rating_population_remove({ name: choiceLabel(item) }, options)}
                    </Button>
                  </ListRowControl>
                </ContentItemFrame>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-5">
            {canRetrySelection && selectedOutcome.kind === 'ready' && (
              <Button
                className={actionClass}
                type="button"
                variant="outline"
                aria-disabled={selectedWaiting || undefined}
                onClick={() => {
                  if (selectedWaiting || !admitRatingRetry(selectedRetryAt)) return;
                  retry('selected');
                }}
              >
                {m.subject_section_retry({}, options)}
              </Button>
            )}
            <Button className={actionClass} type="button" variant="outline" onClick={clear}>
              {m.rating_population_clear({}, options)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PopulationFigure({
  item,
  question,
  locale,
}: {
  item: PopulationItem;
  question: RatingQuestion;
  locale: string;
}) {
  const options = { locale: locales.find((item) => item === locale) ?? 'en' };
  if (item.figure.kind !== 'ready')
    return <RatingSourceStatus outcome={item.figure} source="comparison" locale={locale} showLabel={false} />;
  const figure = item.figure.value;
  return (
    <div className="space-y-2">
      <RatingAggregate figure={figure} question={question} locale={locale} />
      {figure.freshness?.asOf && (
        <p className="text-muted-foreground">
          {m.rating_population_as_of(
            {
              date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
                new Date(figure.freshness.asOf),
              ),
            },
            options,
          )}
        </p>
      )}
    </div>
  );
}
