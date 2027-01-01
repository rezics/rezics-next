import { creditPositionFragment } from './forward-credit-return';
import { pageRepresentation, usePanelAnchor, type Item, type OverviewValue, type Section } from './overview-context';
import { nativePageMessage, PageReadState } from './page-read-state';
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useRouter, useRouterState } from '@tanstack/react-router';
import {
  Fragment,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ComponentProps,
  type RefObject,
} from 'react';
import { isView, PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { subjectViewHref } from '../../subject/subject-href';
import { subjectVisitReturn, withSubjectVisitReturn, workCastVisitReturn } from './subject-visit-navigation';
import { sessionQuery } from '../../session/query';
import { isRecord } from './shared';
import { releaseEntryHref } from '../catalogue/release-fidelity/navigation';
import { contextHref } from './context-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import type { ReleaseCardVisit } from '../catalogue/game-reader/reading/release-card';
import { CoverList, isExactEdition } from './cover-list';
import { gameItemFragment, gameItemReturn } from '../catalogue/game-content-visit';
import { useGameArcVisit } from '../catalogue/game-reader/reading/arc-visit';
import { storyArcType } from '../catalogue/contract/media-types';
import { gameReaderEntry } from '../catalogue/game-reader/model';
import { useEditionFilters, type EditionFacetScan, type EditionSelection } from '../catalogue/edition-filters';
import { editionProperty, gameReleaseType } from '../catalogue/work-release-cards';
import { useNativeReleaseVisit, useReleaseRowFocus } from '../catalogue/native-release-visit';
import { creditVisit } from '../catalogue/credit-inspection/model';
import { appendSeasonEpisodePositions } from '../catalogue/screen-episode-reader/season-contents';
import { holderItems } from './overview-holder-items';
import { statementItems } from './overview-statement-items';
import { admitRelationRetryAt, relationRetryAfterFromCause, relationRetryBlocks } from './relation-retry-admission';
import { loadRelationGroup, relationGroupKey, type RelationGroupRequest } from './relation-stream-query';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { SUBJECT_VIEW_CURSOR_LIMIT } from './view-cursor';
import { admitRelationPage } from './relation-page-admission';
import { RelationEvidenceLink } from './relation-evidence';
import { RelationHistorySlot } from './subject-history-view';
import { sameRelationStream } from './relation-stream-descriptor';
import {
  advanceRelationProgress,
  relationCursor,
  relationFailureStatus,
  startRelationProgress,
  type RelationProgress,
} from './relation-stream-progress';
import { StreamHeading, useStreamHeadingLevel, type StreamHeadingLevel } from './view-heading';
import { CreditList, CreditOrder, orderedCredits } from './credit-directory';
import { workCastAdmitted } from '../catalogue/work-cast/model';
import { WorkCastWindow, type WorkCastNavigation } from '../catalogue/work-cast/view';
import { WorkCharacters } from './work-characters';
import { characterProperty } from './character-directory/model';

let nextRelationIncarnation = 0;
let nextSectionIncarnation = 0;
let nextQueryClientIncarnation = 0;
const sectionIncarnations = new WeakMap<object, number>();
const queryClientIncarnations = new WeakMap<QueryClient, number>();
// Closing blocks new owners. Existing owners keep their weakly recorded lease, including StrictMode resumption.
const privateReadingOwners = new WeakMap<object, WeakSet<object>>();
const closedPrivateReadingObjects = new WeakSet<object>();
const relationAddressLimit = 16;

function currentCursor(section: Section, routeHref: string): string | null {
  if (section.ok && (section.read.kind === 'relations' || section.read.kind === 'links') && section.read.cursor)
    return section.read.cursor;
  return new URL(routeHref, 'https://rezics.invalid').searchParams.get('cursor');
}

function nextAddress(cursors: readonly (string | null)[], index: number, cursor: string) {
  const knownIndex = index + 1;
  if (cursors[knownIndex] === cursor) return { cursors, index: knownIndex };
  let next = [...cursors.slice(0, index + 1), cursor];
  if (next.length > relationAddressLimit) next = next.slice(-relationAddressLimit);
  return { cursors: next, index: next.length - 1 };
}

type OwnedQuery = { client: QueryClient; key: QueryKey };
type StreamOwner = {
  queryClient: QueryClient;
  expectedReader: string | null;
  sessionQuery: object | null;
  suspendedSessionState: object | null;
  readingObjects: object[];
  generation: number;
  mounted: boolean;
  suspended: boolean;
  retired: boolean;
  queries: Map<string, OwnedQuery>;
  stopObserving: (() => void) | undefined;
  matches(generation: number): boolean;
  current(generation: number): boolean;
  retire(updateState?: boolean): void;
};

function queryClientIncarnation(client: QueryClient): number {
  let incarnation = queryClientIncarnations.get(client);
  if (incarnation === undefined) {
    incarnation = ++nextQueryClientIncarnation;
    queryClientIncarnations.set(client, incarnation);
  }
  return incarnation;
}

function sessionReading(client: QueryClient, expectedReader: string) {
  const query = client.getQueryCache().find({ queryKey: sessionQuery.queryKey, exact: true });
  const data: unknown = query?.state.data;
  const session = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : undefined;
  return {
    query: query ?? null,
    state: query?.state ?? null,
    admitted: query?.state.status === 'success' && session?.state === 'signed-in' && session.subject === expectedReader,
  };
}

function sameSessionKey(key: QueryKey): boolean {
  return (
    key.length === sessionQuery.queryKey.length &&
    key.every((part: unknown, index: number) => part === sessionQuery.queryKey[index])
  );
}

function privateReadingObjects(section: Section): object[] {
  const objects: object[] = [section];
  if (!section.ok) return objects;
  objects.push(section.body);
  for (const key of ['workReleaseCards', 'characterProfiles', 'characterPerformances']) {
    const projection = section.body[key];
    if (isRecord(projection)) objects.push(projection);
  }
  for (const key of ['links', 'relations']) {
    const rows = section.body[key];
    if (!Array.isArray(rows)) continue;
    objects.push(rows);
    for (const row of rows) {
      if (typeof row !== 'object' || row === null) continue;
      objects.push(row);
      for (const nested of ['statement', 'summary', 'related']) {
        const value = (row as Record<string, unknown>)[nested];
        if (typeof value === 'object' && value !== null) objects.push(value);
      }
    }
  }
  return objects;
}

function ownerHasPrivateReading(owner: object, readingObject: object): boolean {
  return privateReadingOwners.get(readingObject)?.has(owner) ?? false;
}

function canOwnPrivateReading(readingObjects: object[], owner: object): boolean {
  return readingObjects.every(
    (readingObject) => !closedPrivateReadingObjects.has(readingObject) || ownerHasPrivateReading(owner, readingObject),
  );
}

function claimPrivateReading(readingObjects: object[], owner: object): boolean {
  if (!canOwnPrivateReading(readingObjects, owner)) return false;
  for (const readingObject of readingObjects) {
    let owners = privateReadingOwners.get(readingObject);
    if (!owners) {
      owners = new WeakSet();
      privateReadingOwners.set(readingObject, owners);
    }
    owners.add(owner);
  }
  return true;
}

function closePrivateReading(readingObjects: object[]): void {
  for (const readingObject of readingObjects) closedPrivateReadingObjects.add(readingObject);
}

function clearOwnedQueries(owner: StreamOwner): void {
  const queries = [...owner.queries.values()];
  owner.queries.clear();
  for (const { client, key } of queries) {
    void client.cancelQueries({ queryKey: key, exact: true });
    client.removeQueries({ queryKey: key, exact: true });
  }
}

function sectionIncarnation(section: Section): number {
  let incarnation = sectionIncarnations.get(section);
  if (incarnation === undefined) {
    incarnation = ++nextSectionIncarnation;
    sectionIncarnations.set(section, incarnation);
  }
  return incarnation;
}

function useRelationIncarnation(): string {
  const [incarnation] = useState(() => `relations-${++nextRelationIncarnation}`);
  return incarnation;
}

const actionClass =
  'ui-control text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function failure(status: number | undefined, locale: string, retrySeconds?: number): string {
  const options = { locale: locale as never };
  return status === 409
    ? m.subject_relation_changed({}, options)
    : status === 400 || status === 422
      ? m.subject_relation_invalid({}, options)
      : status === 401 || status === 403 || status === 404
        ? m.subject_relation_unavailable({}, options)
        : status === 429
          ? retrySeconds !== undefined
            ? m.subject_relation_retry_after({ seconds: retrySeconds }, options)
            : m.subject_relation_limited({}, options)
          : nativePageMessage({ status }, locale);
}

export function relationStreamItems(section: Section, value: OverviewValue, limit = Number.POSITIVE_INFINITY) {
  if (!section.ok) return;
  if (section.read.kind !== 'links')
    return statementItems(section, section.read.kind === 'relations' ? section.read.property : undefined, limit, value);

  const found = holderItems(section.body, limit, value.locale, value.reader.spoilerLevel);
  if (found) appendSeasonEpisodePositions(section.read, value, found.items);
  return found;
}

function projectRelationWindow(section: Section | undefined, value: OverviewValue) {
  if (!section?.ok) return;
  const admission = admitRelationPage(section);
  if (!admission.ok) return admission.reason;
  return relationStreamItems(section, value)?.items;
}

function uniqueWindowItems(items: readonly Item[]): Item[] {
  const unique = new Map<string, Item>();
  for (const item of items) {
    const identity = item.statement ?? item.id;
    if (!unique.has(identity)) unique.set(identity, item);
  }
  return [...unique.values()];
}

function EditionList({
  body,
  work,
  software,
  paginated,
  scan,
  pageKey,
  pageCursor,
  history,
  selection,
  visit,
  currentReading,
  items,
  ...props
}: ComponentProps<typeof CoverList> & {
  body: Record<string, unknown>;
  work: string;
  software: boolean;
  paginated: boolean;
  scan?: EditionFacetScan | undefined;
  pageKey: number;
  pageCursor: string | null;
  history: readonly (string | null)[];
  selection: RefObject<EditionSelection | undefined>;
  visit: ReturnType<typeof useNativeReleaseVisit>;
  currentReading(): boolean;
}) {
  const target = useReleaseRowFocus<HTMLElement>();
  const cursor = pageCursor ?? undefined;
  const fragment =
    software && props.value.currentHref
      ? gameItemReturn(new URL(props.value.currentHref, 'https://rezics.invalid').hash)
      : undefined;
  const saved =
    visit.arrival ??
    (fragment?.group === 'release' && !fragment.cursor ? { ...fragment, cursor, selection: undefined } : undefined);
  const arrival =
    saved &&
    saved.cursor === cursor &&
    items.some(
      (item) =>
        item.id === saved.holder &&
        item.statement === saved.statement &&
        item.summary?.type === gameReleaseType &&
        !item.gated &&
        isExactEdition(item, work),
    )
      ? saved
      : undefined;
  const current = isRecord(body.freshness) && body.freshness.caught_up === true;
  const filters = useEditionFilters(
    {
      work,
      software,
      paginated,
      scan,
      arrival,
      turn: visit.turn?.selection,
      rows: Array.isArray(body.links) ? body.links : [],
      cards: current && body.workReleaseCards,
      items,
    },
    props.value.locale,
    props.value.reader.spoilerLevel,
  );
  useLayoutEffect(() => {
    selection.current = filters.selection;
    return () => {
      selection.current = undefined;
    };
  }, [selection, filters.selection]);
  const compact = software || items.every((item) => isExactEdition(item, work));
  const visible = items.filter(filters.matches).map((item) => {
    const release = software && isExactEdition(item, work) ? filters.release(item) : undefined;
    return {
      ...item,
      ...(release ? { release } : {}),
      notes: [...(release?.publication ?? filters.notes(item)), ...item.notes],
    };
  });
  function releaseVisit(item: Item): { release: ReleaseCardVisit; returnTo?: string | undefined } | undefined {
    const statement = item.statement;
    if (
      !statement ||
      item.gated ||
      !item.label.text.trim() ||
      item.summary?.type !== gameReleaseType ||
      !isExactEdition(item, work)
    )
      return;
    const row = { holder: item.id, statement, cursor, history };
    const representation = pageRepresentation(props.value.context);
    const detail = contextHref(
      releaseEntryHref({
        id: item.id,
        label: item.label.text,
        locale: props.value.locale,
        context: representation.context,
      }),
      representation.populationId,
    );
    // The cursor belongs to the validated list address. Only the public membership identifies the row.
    const returnTo = props.returnTo?.split('#', 1)[0];
    const rowReturn = returnTo && returnTo + gameItemFragment({ group: 'release', holder: item.id, statement });
    return {
      returnTo: rowReturn,
      release: {
        contextual:
          !!props.value.realm ||
          representation.population === 'realm' ||
          representation.context !== PAGE_GLOBAL_CONTEXT,
        current: currentReading,
        primary: {
          ref:
            arrival?.holder === item.id && arrival.statement === statement
              ? (node) => {
                  target.current = node;
                }
              : undefined,
          onClick: (event) => {
            if (!currentReading()) event.preventDefault();
            else visit.open(event, row, filters.selection);
          },
        },
        inspect: () =>
          visit.inspect(
            rowReturn ? withSubjectVisitReturn(detail, rowReturn, props.value.locale) : detail,
            row,
            filters.selection,
          ),
      },
    };
  }
  return (
    <Fragment key={pageKey}>
      {saved && saved.cursor === cursor && !arrival && (
        <p
          ref={(node) => {
            target.current = node;
          }}
          tabIndex={-1}
          className="scroll-mt-32 text-sm text-muted-foreground"
        >
          {m.game_release_row_changed({}, { locale: props.value.locale as never })}
        </p>
      )}
      {items.length > 0 && filters.controls}
      {visible.length > 0 && (
        <CoverList
          {...props}
          {...(software ? { itemVisit: releaseVisit } : {})}
          compactRows={compact}
          items={visible}
        />
      )}
    </Fragment>
  );
}

/** Independent state per current subject, Context and node; a More click requests just that stream. */
export function RelationStream(props: {
  value: OverviewValue;
  section: Section;
  node: string;
  view: string;
  title: string;
  titleLang?: string | undefined;
  /** Character-first composition of this already selected forward cast window. */
  workCast?: boolean | undefined;
  /** Direct full-page hosts may select h1; composed hosts supply the shared heading context. */
  headingLevel?: StreamHeadingLevel | undefined;
}) {
  const { value, node, view } = props;
  const queryClient = useQueryClient();
  const routeHref = useRouterState({ select: (state) => state.location.href });
  const representation = pageRepresentation(value.context);
  const identity = JSON.stringify([
    value.subject,
    value.pageTarget,
    value.account ?? null,
    value.realm,
    value.cacheReader ?? null,
    representation,
    value.locale,
    value.reader,
    node,
    view,
    sectionIncarnation(props.section),
    routeHref,
    queryClientIncarnation(queryClient),
  ]);
  const control = useRef<{ identity: string; retire?: ((updateState?: boolean) => void) | undefined } | null>(null);
  if (control.current?.identity !== identity) {
    control.current?.retire?.(false);
    control.current = { identity };
  }
  const registerOwner = useMemo(
    () => (ownerIdentity: string, retire: (updateState?: boolean) => void) => {
      const current = control.current;
      if (current?.identity === ownerIdentity) current.retire = retire;
      return () => {
        const latest = control.current;
        if (latest?.identity === ownerIdentity && latest.retire === retire) latest.retire = undefined;
      };
    },
    [],
  );
  return (
    <StreamState key={identity} identity={identity} routeHref={routeHref} registerOwner={registerOwner} {...props} />
  );
}

function StreamState({
  value,
  section,
  node,
  view,
  title,
  titleLang,
  workCast,
  headingLevel,
  identity,
  routeHref,
  registerOwner,
}: {
  value: OverviewValue;
  section: Section;
  node: string;
  view: string;
  title: string;
  titleLang?: string | undefined;
  workCast?: boolean | undefined;
  headingLevel?: StreamHeadingLevel | undefined;
  identity: string;
  routeHref: string;
  registerOwner: (identity: string, retire: (updateState?: boolean) => void) => () => void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter({ warn: false });
  const anchor = usePanelAnchor(node);
  const inheritedHeadingLevel = useStreamHeadingLevel(node);
  const evidenceHref = useContext(RelationEvidenceLink);
  const relationHistory = useContext(RelationHistorySlot);
  const game = gameReaderEntry(value.subjectType ?? '');
  const software = view === 'editions' && game;
  const requestedCursor = currentCursor(section, routeHref);
  const releaseSelection = useRef<EditionSelection | undefined>(undefined);
  const releaseVisit = useNativeReleaseVisit(
    software &&
      value.readingView === 'editions' &&
      section.ok &&
      section.read.kind === 'links' &&
      section.read.property === editionProperty
      ? JSON.stringify([
          'releases',
          node,
          value.subject,
          value.subjectType,
          value.locale,
          value.realm,
          pageRepresentation(value.context),
          value.cacheReader,
          value.reader,
          section.read.id,
          section.read.context,
          section.read.type,
          section.read.filter,
          section.read.limit,
        ])
      : undefined,
    undefined,
    requestedCursor,
  );
  const restoreCursor = releaseVisit.arrival?.cursor !== requestedCursor ? releaseVisit.arrival?.cursor : undefined;
  type State = {
    page: Section | undefined;
    progress: RelationProgress;
    pageCursor: string | null;
    addressCursors: (string | null)[];
    addressIndex: number;
    pageNumber: number | null;
    emptySkips?: number;
    returnState?: ReturnType<typeof workCastVisitReturn>;
    pending: boolean;
    error?: { status?: number | undefined; retryAt?: number | undefined } | undefined;
    completion?: { terminal: boolean; trigger: HTMLElement | null } | undefined;
  };
  const [state, setState] = useState<State>(() => {
    const pageCursor = restoreCursor ?? requestedCursor;
    const returnState = workCast ? workCastVisitReturn(new URL(routeHref, 'https://rezics.invalid').hash) : undefined;
    const history = releaseVisit.arrival?.history ?? releaseVisit.turn?.history ?? returnState?.history;
    const addressCursors =
      history !== undefined && pageCursor !== null
        ? [...history, pageCursor].slice(-relationAddressLimit)
        : [pageCursor];
    return {
      page: restoreCursor ? undefined : section,
      progress: startRelationProgress(restoreCursor ?? (section.ok ? relationCursor(section.body) : undefined)),
      pageCursor,
      addressCursors,
      addressIndex: addressCursors.length - 1,
      pageNumber: addressCursors[0] === null ? addressCursors.length : null,
      ...(returnState ? { returnState } : {}),
      pending: !!restoreCursor,
    };
  });
  const [, refreshOwner] = useState(0);
  const { page, progress, pageCursor, addressCursors, addressIndex, returnState, pending, error, completion } = state;
  const end = useRef<HTMLParagraphElement>(null);
  const streamTitle = useRef<HTMLHeadingElement>(null);
  const pageTrigger = useRef<HTMLElement | null>(null);
  const retryLink = useRef<HTMLAnchorElement>(null);
  const active = useRef(false);
  const incarnation = useRelationIncarnation();
  const ownerRef = useRef<StreamOwner | null>(null);
  if (ownerRef.current === null) {
    const expectedReader = value.cacheReader ?? null;
    const reading = expectedReader === null ? undefined : sessionReading(queryClient, expectedReader);
    const readingObjects = expectedReader === null ? [] : privateReadingObjects(section);
    const owner = {
      queryClient,
      expectedReader,
      sessionQuery: reading?.query ?? null,
      suspendedSessionState: null,
      readingObjects,
      generation: 0,
      mounted: false,
      suspended: false,
      retired: false,
      queries: new Map<string, OwnedQuery>(),
      stopObserving: undefined,
    } as StreamOwner;
    const unavailable =
      expectedReader !== null &&
      (!canOwnPrivateReading(readingObjects, owner) || !reading?.admitted || reading?.query == null);
    if (unavailable && expectedReader !== null) {
      owner.retired = true;
      closePrivateReading(readingObjects);
    }
    owner.matches = (generation) =>
      !owner.retired && !owner.suspended && owner.mounted && owner.generation === generation;
    owner.current = (generation) => {
      if (!owner.matches(generation)) return false;
      if (owner.expectedReader !== null) {
        const current = sessionReading(owner.queryClient, owner.expectedReader);
        if (current.query !== owner.sessionQuery || !current.admitted) {
          owner.retire();
          return false;
        }
      }
      return true;
    };
    owner.retire = (updateState = true) => {
      if (owner.retired) return;
      owner.retired = true;
      owner.generation += 1;
      active.current = false;
      if (owner.expectedReader !== null) closePrivateReading(owner.readingObjects);
      owner.stopObserving?.();
      owner.stopObserving = undefined;
      clearOwnedQueries(owner);
      if (updateState) {
        setState((previous) => ({
          ...previous,
          page: undefined,
          progress: startRelationProgress(undefined),
          pageCursor: null,
          addressCursors: [null],
          addressIndex: 0,
          pageNumber: 1,
          returnState: undefined,
          pending: false,
          error: undefined,
          completion: undefined,
        }));
        refreshOwner((version) => version + 1);
      }
    };
    ownerRef.current = owner;
  }
  const owner = ownerRef.current;
  const readingGeneration = owner.generation;
  const actualReading =
    owner.expectedReader === null ? undefined : sessionReading(owner.queryClient, owner.expectedReader);
  const currentSession =
    owner.expectedReader === null ||
    (!owner.retired &&
      !owner.suspended &&
      actualReading?.query === owner.sessionQuery &&
      actualReading?.admitted === true);
  const readerUnavailable = owner.expectedReader !== null && !currentSession;
  const visiblePage = currentSession ? page : undefined;
  const projected = projectRelationWindow(visiblePage, value);
  const decodedItems = Array.isArray(projected) ? uniqueWindowItems(projected) : undefined;
  const malformedPage = visiblePage?.ok && decodedItems === undefined;
  const offered = visiblePage?.ok && !malformedPage ? relationCursor(visiblePage.body) : undefined;
  const stopped = currentSession
    ? progress.stopped ||
      (offered &&
      (offered.length > SUBJECT_VIEW_CURSOR_LIMIT || addressCursors.slice(0, addressIndex + 1).includes(offered))
        ? 'cycle'
        : undefined)
    : undefined;
  const visibleError = currentSession ? (error ?? (malformedPage ? {} : undefined)) : undefined;
  const address = new URL(routeHref, 'https://rezics.invalid');
  const exact =
    (!completion &&
      (returnState ||
        (address.hash && address.hash !== '#' + anchor && address.hash !== '#' + node) ||
        address.searchParams.has('evidence'))) ||
    (!!releaseVisit.arrival && releaseVisit.arrival.cursor === (pageCursor ?? undefined));
  const follow =
    !exact && !stopped && !visibleError && value.subject && decodedItems?.length === 0 && (state.emptySkips ?? 0) < 3
      ? offered
      : undefined;
  const visiblePending = currentSession && (pending || !!follow);
  const visibleCompletion = currentSession && !follow ? completion : undefined;
  const editionPage =
    view === 'editions' &&
    value.readingView === 'editions' &&
    visiblePage?.ok &&
    visiblePage.read.kind === 'links' &&
    visiblePage.read.property === editionProperty &&
    !malformedPage
      ? visiblePage
      : undefined;
  const characterPage =
    view === 'characters' &&
    visiblePage?.ok &&
    visiblePage.read.kind === 'relations' &&
    visiblePage.read.property === characterProperty &&
    !malformedPage
      ? visiblePage
      : undefined;
  const pageDirectory = !!(characterPage || editionPage || view === 'credits');
  const retryWait = useRetryWait(currentSession ? error?.retryAt : undefined);
  const order = useContext(CreditOrder);
  const currentCreditVisit = visiblePage ? creditVisit(value, node, visiblePage, view) : undefined;
  const castWindowReady =
    workCast &&
    visiblePage?.ok === true &&
    visiblePage.read.kind === 'relations' &&
    workCastAdmitted(value, visiblePage.read.property);

  useLayoutEffect(() => {
    if (owner.retired) return;
    if (owner.suspended) {
      const current =
        owner.expectedReader === null ? undefined : sessionReading(owner.queryClient, owner.expectedReader);
      if (
        owner.expectedReader !== null &&
        (current?.query !== owner.sessionQuery ||
          current?.admitted !== true ||
          current?.state !== owner.suspendedSessionState ||
          !canOwnPrivateReading(owner.readingObjects, owner))
      ) {
        owner.retire();
        return;
      }
      if (owner.expectedReader !== null && !claimPrivateReading(owner.readingObjects, owner)) {
        owner.retire();
        return;
      }
      owner.suspendedSessionState = null;
      owner.suspended = false;
      owner.generation += 1;
      refreshOwner((version) => version + 1);
    } else if (owner.expectedReader !== null && !claimPrivateReading(owner.readingObjects, owner)) {
      owner.retire();
      return;
    }
    owner.mounted = true;
    const unsubscribe =
      owner.expectedReader === null
        ? undefined
        : owner.queryClient.getQueryCache().subscribe((event) => {
            if (!sameSessionKey(event.query.queryKey)) return;
            if (event.type === 'removed' || event.type === 'added') {
              owner.retire();
              return;
            }
            if (event.type !== 'updated') return;
            const current = sessionReading(owner.queryClient, owner.expectedReader!);
            if (
              event.action.type === 'error' ||
              event.query !== owner.sessionQuery ||
              current.query !== owner.sessionQuery ||
              !current.admitted
            )
              owner.retire();
          });
    owner.stopObserving = unsubscribe;
    if (owner.expectedReader !== null && !owner.retired && !owner.current(owner.generation)) owner.retire();
    const unregister = registerOwner(identity, owner.retire);
    return () => {
      unsubscribe?.();
      if (owner.stopObserving === unsubscribe) owner.stopObserving = undefined;
      unregister();
      owner.mounted = false;
      owner.suspended = true;
      owner.generation += 1;
      active.current = false;
      clearOwnedQueries(owner);
      if (owner.expectedReader !== null) {
        owner.suspendedSessionState = sessionReading(owner.queryClient, owner.expectedReader).state;
        closePrivateReading(owner.readingObjects);
      }
    };
  }, [identity, owner, registerOwner, section]);

  useLayoutEffect(() => {
    if (visiblePending) return;
    const trigger = visibleCompletion?.trigger ?? pageTrigger.current;
    pageTrigger.current = null;
    // Leave a reader who moved elsewhere alone. A new directory page starts at its heading.
    if (!trigger || !owner.current(readingGeneration)) return;
    const doc = trigger.ownerDocument;
    if (doc.activeElement !== trigger && doc.activeElement !== doc.body) return;
    if (visibleError && retryLink.current) {
      retryLink.current.focus();
    } else if (pageDirectory) {
      streamTitle.current?.focus({ preventScroll: true });
      streamTitle.current?.scrollIntoView?.({ block: 'start' });
    } else if (visibleCompletion?.terminal) end.current?.focus({ preventScroll: true });
  }, [owner, readingGeneration, visibleCompletion, visiblePending, visibleError, pageDirectory]);

  useLayoutEffect(() => {
    const title = streamTitle.current;
    if (!title || !releaseVisit.turn || !owner.current(readingGeneration)) return;
    const doc = title.ownerDocument;
    if (doc.activeElement !== doc.body && doc.activeElement?.id !== 'main-content') return;
    title.focus({ preventScroll: true });
    title.scrollIntoView?.({ block: 'start' });
  }, [owner, readingGeneration, releaseVisit.turn]);

  const retryReturn =
    !visiblePage &&
    visibleError &&
    (visibleError.status === undefined || visibleError.status === 429) &&
    pageCursor === restoreCursor;
  const cursor = stopped ? undefined : retryReturn ? restoreCursor : offered;
  const items = decodedItems ?? [];
  const currentView = isView(view) ? view : 'relations';
  const base = value.subject
    ? subjectViewHref({ id: value.subject, label: value.subjectLabel ?? '' }, value.locale, currentView)
    : undefined;
  const arcs =
    game &&
    view === 'contents' &&
    value.readingView === 'contents' &&
    visiblePage?.ok &&
    visiblePage.read.kind === 'links' &&
    visiblePage.read.property === 'wdt:P361' &&
    items.length > 0 &&
    items.every((item) => !item.gated && (item.summary?.type ?? item.type) === storyArcType);
  const relationHref = evidenceHref && value.currentHref ? evidenceHref(value.currentHref) : value.currentHref;
  // The Overview shortcut can enter on the add-on heading. Preserve the stream window
  // before attaching the exact arc row in place of that fragment.
  let returnTo = subjectVisitReturn(arcs ? relationHref?.split('#', 1)[0] : relationHref, value.locale);
  if (returnTo && pageCursor !== null && pageCursor !== requestedCursor) {
    // In-place pagination changes the stream window without changing the browser address.
    const source = new URL(returnTo, 'https://rezics.invalid');
    source.searchParams.set('node', node);
    source.searchParams.set('cursor', pageCursor);
    returnTo = `${source.pathname}${source.search}${source.hash}`;
  }
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const query = new URLSearchParams({ node, ...(cursor ? { cursor } : {}), ...(realm ? { realm } : {}) });
  const href = base ? `${base}?${query}` : undefined;
  const hasPrevious = addressIndex > 0;
  const previousCursor = hasPrevious ? (addressCursors[addressIndex - 1] ?? null) : undefined;
  const previousHref =
    base && hasPrevious
      ? `${base}?${new URLSearchParams({
          node,
          ...(typeof previousCursor === 'string' && previousCursor ? { cursor: previousCursor } : {}),
          ...(realm ? { realm } : {}),
        })}`
      : undefined;
  const restartQuery = new URLSearchParams({ node, ...(realm ? { realm } : {}) });
  const restartHref = base ? `${base}?${restartQuery}` : undefined;
  const castNavigation: WorkCastNavigation | undefined = workCast
    ? {
        view: currentView,
        node,
        cursor: pageCursor,
        hasPrevious,
        hasNext: !!cursor,
        returnHistory: addressCursors.slice(0, addressIndex),
        ...(returnState ? { returnState } : {}),
        ...(restartHref ? { restartHref } : {}),
      }
    : undefined;
  const options = { locale: value.locale as never };
  const evidenceVisit =
    evidenceHref && visiblePage?.ok && visiblePage.read.kind === 'relations'
      ? (item: Item) => {
          if (item.gated || !item.evidenceSlot) return;
          const href = evidenceHref(returnTo ?? routeHref, item.evidenceSlot);
          return href
            ? {
                details: (
                  <a
                    data-slot="relation-evidence-link"
                    href={href}
                    className={cn(buttonVariants({ variant: 'link' }), actionClass)}
                  >
                    {m.relation_evidence_link({}, options)}
                  </a>
                ),
              }
            : undefined;
        }
      : undefined;
  const creditEntry =
    view === 'credits' && visiblePage?.ok && visiblePage.read.kind === 'relations' && value.subject && base
      ? (item: Item) => {
          const evidence = evidenceVisit?.(item);
          if (item.gated || !item.statement || !value.subject) return evidence;
          const source = new URL(returnTo ?? base, 'https://rezics.invalid');
          source.searchParams.set('node', node);
          if (realm) source.searchParams.set('realm', realm);
          if (pageCursor) source.searchParams.set('cursor', pageCursor);
          else source.searchParams.delete('cursor');
          const context = value.context?.id ?? PAGE_GLOBAL_CONTEXT;
          source.hash = creditPositionFragment({ statement: item.statement, target: item.id, context, order });
          const via = subjectVisitReturn(source.pathname + source.search + source.hash, value.locale);
          if (!via) return evidence;
          const slot = item.evidenceSlot;
          if (!slot || !value.cacheReader || realm || context !== PAGE_GLOBAL_CONTEXT)
            return { ...evidence, returnTo: via };
          const editor = subjectViewHref(
            { id: value.subject, label: value.subjectLabel ?? '' },
            value.locale,
            'relation-edit',
          );
          const address = new URLSearchParams({ ...slot, via });
          return {
            returnTo: via,
            details: (
              <div className="flex flex-wrap gap-x-4">
                {evidence?.details}
                <a
                  className={cn(buttonVariants({ variant: 'link' }), actionClass)}
                  aria-label={[m.relation_edit_existing({}, options), title, item.label.text].join(' · ')}
                  href={editor + '?' + address}
                >
                  {m.relation_edit_existing({}, options)}
                </a>
              </div>
            ),
          };
        }
      : evidenceVisit;
  // Back returns to the original browser entry, including after an in-place page turn.
  // Re-read just that address under this stream's current admission and request lifetime.
  useLayoutEffect(() => {
    if (restoreCursor && !page && pending && !error && owner.current(readingGeneration))
      void readPage(restoreCursor, null);
  }, [page, pending, error, restoreCursor, owner, readingGeneration]);

  // Replace an admitted empty address. It has no rows to revisit and consumes no visible page number.
  useVisibleRead(visiblePage, follow && !pending ? 0 : null, () => {
    if (follow && owner.current(readingGeneration)) void readPage(follow, completion?.trigger ?? null, [], 0, true);
  });

  function more(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !cursor ||
      !value.subject
    )
      return;
    const generation = readingGeneration;
    // Keep the native restart path available when admission has changed but React has not committed yet.
    // The first render precedes the layout effect that claims the private
    // reading. Check the live mount and generation when the click arrives.
    if (!currentSession || !owner.current(generation)) return;
    event.preventDefault();
    if (!visiblePending) void readPage(cursor, event.currentTarget, [], !items.length && !retryReturn ? 0 : 1);
  }

  function windowRequest(cursor: string): RelationGroupRequest {
    const representation = pageRepresentation(value.context);
    return {
      subject: value.subject!,
      locale: value.locale,
      view: currentView,
      node,
      cursor,
      realm,
      reader: value.cacheReader ?? null,
      context: representation.context,
      population: representation.population,
      ...(representation.populationId ? { populationId: representation.populationId } : {}),
    };
  }

  const scan: EditionFacetScan | undefined =
    software && editionPage && value.subject && cursor && !visibleError && !visiblePending
      ? {
          cursor,
          async load(target, signal) {
            if (!owner.current(readingGeneration) || signal.aborted || active.current) return;
            const page = await loadRelationGroup({ data: windowRequest(target), signal });
            if (
              !owner.current(readingGeneration) ||
              signal.aborted ||
              !page.ok ||
              !sameRelationStream(editionPage.read, page.read) ||
              !isRecord(page.body.freshness) ||
              page.body.freshness.caught_up !== true ||
              !Array.isArray(page.body.links)
            )
              return;
            const rows = projectRelationWindow(page, value);
            if (!Array.isArray(rows)) return;
            return {
              items: rows,
              rows: page.body.links,
              cards: page.body.workReleaseCards,
              next: relationCursor(page.body),
            };
          },
          show(cursors, trigger, distance) {
            const target = cursors.at(-1);
            if (!target || !owner.current(readingGeneration) || active.current) return;
            void readPage(target, trigger, cursors.slice(0, -1), distance);
          },
        }
      : undefined;

  async function readPage(
    cursor: string,
    trigger: HTMLElement | null,
    skipped: string[] = [],
    distance = 1,
    following = false,
  ) {
    const generation = readingGeneration;
    if (!value.subject || active.current || (error?.status === 429 && relationRetryBlocks(error.retryAt))) return;
    active.current = true;
    // Numbered choices and Retry replace one another, including while a retry is pending.
    pageTrigger.current = pageDirectory && trigger?.ownerDocument.activeElement === trigger ? trigger : null;
    setState((previous) =>
      owner.matches(generation) ? { ...previous, pending: true, error: undefined, completion: undefined } : previous,
    );
    let queryKey: QueryKey | undefined;
    let ownedKey: string | undefined;
    try {
      if (!owner.current(generation)) return;
      const request = windowRequest(cursor);
      queryKey = relationGroupKey(request, incarnation);
      ownedKey = JSON.stringify(queryKey);
      owner.queries.set(ownedKey, { client: queryClient, key: queryKey });
      const result = await queryClient.fetchQuery({
        queryKey,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        queryFn: async ({ signal }) => {
          if (!owner.current(generation)) throw new Error('Retired relation continuation');
          const result = await loadRelationGroup({ data: request, signal });
          if (signal.aborted || !owner.current(generation)) throw new Error('Retired relation continuation');
          return result;
        },
      });
      if (!owner.current(generation)) return;
      let next: Section =
        result.ok && (!section.ok || !sameRelationStream(section.read, result.read))
          ? { ok: false, status: 409 }
          : result;
      const nextItems = projectRelationWindow(next, value);
      if (nextItems === 'over-limit') {
        setState((previous) =>
          owner.matches(generation) ? { ...previous, error: {}, completion: undefined } : previous,
        );
      } else {
        if (next.ok && !Array.isArray(nextItems)) next = { ok: false };
        const rateLimited = !next.ok && next.status === 429;
        const retryAt = !next.ok && next.status === 429 ? admitRelationRetryAt(next.retryAfter) : undefined;
        if (next.ok && owner.expectedReader !== null) {
          const nextObjects = privateReadingObjects(next);
          if (!claimPrivateReading(nextObjects, owner)) {
            owner.retire();
            return;
          }
          closePrivateReading(owner.readingObjects);
          owner.readingObjects = nextObjects;
        }
        const focusTrigger = trigger?.ownerDocument.activeElement === trigger ? trigger : null;
        setState((previous) => {
          if (!owner.matches(generation)) return previous;
          if (rateLimited) {
            return {
              ...previous,
              error: { status: 429, ...(retryAt !== undefined ? { retryAt } : {}) },
              completion: undefined,
            };
          }
          const nextCursor = next.ok ? relationCursor(next.body) : undefined;
          const knownPage = previous.addressCursors[previous.addressIndex + 1] === cursor;
          const prior = skipped.reduce<ReturnType<typeof nextAddress>>(
            (state, skippedCursor) => nextAddress(state.cursors, state.index, skippedCursor),
            distance > skipped.length + 1
              ? { cursors: [], index: -1 }
              : { cursors: previous.addressCursors, index: previous.addressIndex },
          );
          const address =
            next.ok && previous.pageCursor !== cursor
              ? distance === 0
                ? { cursors: [...prior.cursors.slice(0, prior.index), cursor], index: prior.index }
                : nextAddress(prior.cursors, prior.index, cursor)
              : undefined;
          const nextProgress =
            next.ok && !knownPage ? advanceRelationProgress(previous.progress, nextCursor) : previous.progress;
          return {
            ...previous,
            page: next.ok
              ? next
              : distance === 0 && (next.status === undefined || next.status === 503)
                ? previous.page
                : undefined,
            emptySkips: following && next.ok ? (previous.emptySkips ?? 0) + 1 : 0,
            pageCursor: next.ok ? cursor : previous.pageCursor,
            ...(address
              ? {
                  addressCursors: [...address.cursors],
                  addressIndex: address.index,
                  pageNumber: previous.pageNumber === null ? null : previous.pageNumber + distance,
                }
              : {}),
            returnState: next.ok ? undefined : previous.returnState,
            progress: nextProgress,
            error: next.ok ? undefined : { status: next.status },
            completion: next.ok
              ? {
                  terminal: !nextCursor || !!nextProgress.stopped,
                  trigger: focusTrigger,
                }
              : undefined,
          };
        });
        if (distance !== 0 && !next.ok && !rateLimited && owner.current(generation)) void router?.invalidate();
      }
    } catch (cause) {
      if (owner.current(generation)) {
        const status = relationFailureStatus(cause);
        const rateLimited = status === 429;
        const retryAt = rateLimited ? admitRelationRetryAt(relationRetryAfterFromCause(cause)) : undefined;
        setState((previous) =>
          owner.matches(generation)
            ? {
                ...previous,
                page:
                  status === undefined || rateLimited || (distance === 0 && status === 503) ? previous.page : undefined,
                error: { status, ...(rateLimited && retryAt !== undefined ? { retryAt } : {}) },
                completion: undefined,
              }
            : previous,
        );
        if (distance !== 0 && status !== undefined && !rateLimited && owner.current(generation))
          void router?.invalidate();
      }
    } finally {
      if (queryKey && ownedKey) {
        owner.queries.delete(ownedKey);
        queryClient.removeQueries({ queryKey, exact: true });
      }
      if (owner.current(generation)) {
        active.current = false;
        setState((previous) => (owner.matches(generation) ? { ...previous, pending: false } : previous));
      }
    }
  }

  const itemVisit = useGameArcVisit(arcs ? items : undefined, anchor, value, returnTo) ?? evidenceVisit;

  // Missing summaries do not prove that the source role is empty.
  const creditRows = view === 'credits' && visiblePage?.ok ? visiblePage.body[visiblePage.read.kind] : undefined;
  if (
    view === 'credits' &&
    visiblePage?.ok &&
    pageCursor === null &&
    !visibleError &&
    Array.isArray(creditRows) &&
    creditRows.length === 0 &&
    visiblePage.body.next === null &&
    !visibleCompletion &&
    !stopped &&
    !(isRecord(visiblePage.body.count) && visiblePage.body.count.value) &&
    !(isRecord(visiblePage.body.freshness) && visiblePage.body.freshness.caught_up === false)
  )
    return null;

  const showContinuation = href && cursor && !retryWait;
  const showRestart =
    base &&
    (((view === 'credits' || !!characterPage) && !!pageCursor && !hasPrevious) ||
      stopped ||
      (visibleError && !retryWait) ||
      !section.ok ||
      readerUnavailable);
  const directory = view === 'credits' && items.length > 0 && !castWindowReady;
  const contributors =
    directory &&
    visiblePage?.ok &&
    visiblePage.read.kind === 'relations' &&
    visiblePage.read.property === 'schema:contributor';
  const sectionTitle = software ? m.subject_releases({}, options) : arcs ? m.arc_reader_title({}, options) : title;
  const heading = (
    <StreamHeading
      ref={streamTitle}
      tabIndex={pageDirectory ? -1 : undefined}
      level={headingLevel}
      node={node}
      id={`${anchor}-title`}
      lang={software || arcs ? undefined : titleLang}
      className={
        directory
          ? undefined
          : view === 'credits' || arcs
            ? 'text-base font-semibold'
            : cn('text-2xl font-semibold tracking-tight', (characterPage || editionPage) && 'scroll-mt-32')
      }
    >
      {sectionTitle}
    </StreamHeading>
  );
  const showCast = castWindowReady && (items.length > 0 || hasPrevious || returnState);
  const pages: WorkCastNavigation['pages'] =
    base && !visibleError && !stopped && !readerUnavailable && visiblePage?.ok && pageDirectory
      ? {
          locale: value.locale,
          section: sectionTitle,
          busy: visiblePending,
          current: pageCursor ?? undefined,
          offered: showContinuation ? cursor : undefined,
          nextLinkProps: { 'data-slot': 'continue-group', 'aria-describedby': `${node}-status` },
          trail: {
            page: state.pageNumber,
            prior: addressCursors.slice(0, addressIndex).map((entry) => entry ?? undefined),
          },
          href: (target) =>
            `${base}?${new URLSearchParams({ node, ...(target ? { cursor: target } : {}), ...(realm ? { realm } : {}) })}`,
          onMove: ({ href, trigger }, target, direction) => {
            if (!owner.current(readingGeneration) || active.current) return;
            if (visiblePending) return;
            if (direction === 'next' && target) return void readPage(target, trigger, [], !items.length ? 0 : 1);
            if (!software || !editionPage) return false;
            const index = addressCursors.indexOf(target ?? null);
            if (
              !releaseVisit.previous(href, {
                cursor: target ?? null,
                history: index > 0 ? addressCursors.slice(0, index) : [],
                selection: releaseSelection.current,
              })
            )
              return false;
          },
        }
      : undefined;
  const previousPage = view === 'credits' || characterPage ? previousHref : undefined;
  return (
    <section
      id={anchor}
      data-slot="relation-stream"
      data-node={node}
      data-credit-stream={view === 'credits' ? '' : undefined}
      {...(contributors ? { 'aria-label': title } : { 'aria-labelledby': `${anchor}-title` })}
      aria-busy={visiblePending}
      className={cn(
        'min-w-0 scroll-mt-32',
        directory ? '@container' : 'space-y-4',
        arcs && '[&_a]:scroll-mt-32',
        view === 'credits' && !directory && 'border-t border-border py-4',
      )}
    >
      {!directory && !characterPage && heading}
      {follow && !items.length && !editionPage ? null : readerUnavailable ? (
        <p role="alert">{m.subject_relation_unavailable({}, options)}</p>
      ) : showCast ? (
        <WorkCastWindow
          items={orderedCredits(items, order, value.locale)}
          value={value}
          label={title}
          creditVisit={currentCreditVisit}
          navigation={{ ...castNavigation, pages }}
          {...(evidenceVisit ? { itemVisit: evidenceVisit } : {})}
        />
      ) : characterPage ? (
        <WorkCharacters
          section={characterPage}
          heading={heading}
          routeHref={routeHref}
          node={node}
          cursor={pageCursor}
          items={items}
          value={value}
          returnTo={returnTo}
          {...(evidenceVisit ? { itemVisit: evidenceVisit } : {})}
          empty={
            <p role="status">
              {cursor ? m.public_read_sparse({}, options) : m.subject_relation_empty_page({}, options)}
            </p>
          }
        />
      ) : items.length && (view === 'credits' || view === 'works') ? (
        <CreditList
          contributors={!!contributors}
          heading={directory ? heading : undefined}
          items={items}
          value={value}
          label={title}
          creditVisit={currentCreditVisit}
          returnTo={returnTo}
          {...(creditEntry ? { itemVisit: creditEntry } : {})}
        />
      ) : editionPage && value.subject ? (
        <EditionList
          headingLevel={(headingLevel ?? inheritedHeadingLevel) === 1 ? 2 : 3}
          openExactEditions
          pageKey={sectionIncarnation(editionPage)}
          pageCursor={pageCursor}
          history={addressCursors.slice(0, addressIndex)}
          selection={releaseSelection}
          visit={releaseVisit}
          currentReading={() => owner.current(readingGeneration)}
          paginated={!!pageCursor || !!cursor}
          scan={scan}
          work={value.subject}
          software={software}
          body={editionPage.body}
          items={items}
          value={value}
          label={sectionTitle}
          creditVisit={currentCreditVisit}
          returnTo={returnTo}
          {...(evidenceVisit ? { itemVisit: evidenceVisit } : {})}
        />
      ) : items.length ? (
        <CoverList
          headingLevel={view === 'relations' && (headingLevel ?? inheritedHeadingLevel) === 1 ? 2 : 3}
          openExactEditions={
            view === 'editions' &&
            visiblePage?.ok === true &&
            visiblePage.read.kind === 'links' &&
            visiblePage.read.property === editionProperty
          }
          items={items}
          value={value}
          label={sectionTitle}
          creditVisit={currentCreditVisit}
          returnTo={returnTo}
          {...(itemVisit ? { itemVisit } : {})}
        />
      ) : !visibleError && visiblePage ? (
        section.ok ? (
          <p role="status">{cursor ? m.public_read_sparse({}, options) : m.subject_relation_empty_page({}, options)}</p>
        ) : (
          <PageReadState
            key={JSON.stringify(section)}
            failure={section}
            locale={value.locale}
            describedBy={`${node}-status`}
          />
        )
      ) : null}
      {editionPage && !items.length && !visibleError && !follow && (
        <p role="status">{cursor ? m.public_read_sparse({}, options) : m.subject_relation_empty_page({}, options)}</p>
      )}
      <p
        id={`${node}-status`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="text-sm text-muted-foreground"
      >
        {visiblePending
          ? m.subject_relation_loading({}, options)
          : (characterPage || editionPage) && visibleCompletion
            ? visibleCompletion.terminal && !stopped
              ? m.subject_relation_end({ label: sectionTitle }, options)
              : null
            : visibleCompletion
              ? stopped
                ? m.relation_window_completed_stop({ label: title, count: items.length }, options)
                : visibleCompletion.terminal
                  ? m.relation_window_completed_end({ label: title, count: items.length }, options)
                  : m.relation_window_completed_more({ label: title, count: items.length }, options)
              : null}
      </p>
      {(stopped || (visibleCompletion?.terminal && !characterPage && !editionPage)) && (
        <p
          ref={end}
          tabIndex={-1}
          data-slot="relation-stream-end"
          className="rounded-sm text-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {stopped ? m.relation_window_cycle({}, options) : m.subject_relation_end({ label: title }, options)}
        </p>
      )}
      {visibleError && (
        <p role="alert">
          {failure(
            visibleError.status,
            value.locale,
            visibleError.status === 429 && retryWait && error?.retryAt !== undefined
              ? Math.max(0, Math.ceil((error.retryAt - Date.now()) / 1000))
              : undefined,
          )}
        </p>
      )}
      {pages
        ? !showCast && <VisitedPageNavigation {...pages} />
        : (showContinuation || showRestart || previousPage) && (
            <div className={cn('flex flex-wrap items-center gap-3', directory && 'pb-4 @md:ps-[22%]')}>
              {previousPage && (
                <a href={previousPage} rel="prev" className={cn(buttonVariants({ variant: 'outline' }), actionClass)}>
                  {m.subject_connections_previous({}, options)}
                </a>
              )}
              {showContinuation && (
                <a
                  ref={retryLink}
                  data-slot="continue-group"
                  href={href}
                  rel="next"
                  onClick={more}
                  aria-disabled={visiblePending}
                  aria-describedby={`${node}-status`}
                  className={cn(buttonVariants({ variant: 'outline' }), actionClass)}
                >
                  {visibleError
                    ? m.subject_section_retry({}, options)
                    : view === 'credits' || !!characterPage || !!editionPage
                      ? m.subject_connections_next({}, options)
                      : m.subject_section_more({ label: title }, options)}
                </a>
              )}
              {showRestart && (
                <a
                  data-slot="restart-group"
                  href={`${base}?${new URLSearchParams({ node, ...(realm ? { realm } : {}) })}`}
                  className={cn(buttonVariants({ variant: 'link' }), actionClass)}
                >
                  {m.subject_relation_restart({}, options)}
                </a>
              )}
            </div>
          )}
      {relationHistory &&
        !malformedPage &&
        visiblePage?.ok &&
        visiblePage.read.kind === 'relations' &&
        value.subject &&
        visiblePage.read.id === value.subject &&
        relationHistory({
          subject: value.subject,
          label: value.subjectLabel ?? '',
          locale: value.locale,
          view: 'relations',
          node,
          property: visiblePage.read.property,
          direction: 'forward',
          cursor: pageCursor,
        })}
    </section>
  );
}
