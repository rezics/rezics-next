import { measureInput } from './elapsed-time';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ProgressReadingAction, completionLabel, useReadingAction } from '../reading-finish/action';
import { bookReading, bookSessionSubject } from '../reading-finish/target';
import { CompareViewing, ViewingDateComparison, ViewingDates, useViewingDates } from './film-dates';
import { ResourceIdentifier } from '../../../resource-identifier';
import { plannedFilms, ViewingFilters, ViewingVersions } from './film-viewings';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { ResultEmptyState } from '../../../search/result-empty-state';
import { progressDecimalIssue } from './progress-decimal-input';
import { ProgressDecimalInput } from './progress-decimal-input-field';
import { progressAddressIssue, progressIndexAddress } from './progress-address';
import { ActivityNavigation } from '../navigation';
import { LibraryReturnLink } from '../../workspace/library-return-link';
import { ProgressAddressCorrection } from './progress-address-correction';
import { Exposure, useOperation } from '../../../kernel/exposure';
import { viewerExposureQuery } from '../../../kernel/viewer-exposure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Field, FieldLabel, FieldLegend } from '@rezics/ui/shadcn/field';
import { ProgressChoice } from './progress-actions';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import type { CoverRatio } from '@rezics/ui/cover';
import { ContentActionTrigger } from '@rezics/ui/content-actions';
import { ResourceDetails } from '../../../resource-details';
import { progressIndexSubjects } from './progress-subjects';
import { ProgressPicker, pickerSubject, type ProgressPickerSubject } from './progress-picker';
import { ProgressRow } from '@rezics/ui/progress-row';
import { ContentItem } from '@rezics/ui/content-item';
import { MetaLine } from '@rezics/ui/meta-line';
import { ListRowControl } from '@rezics/ui/list-row';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query';
import { personalRead } from '../../../session/reading-policy';
import {
  progressIndexAdmission,
  progressIndexSession,
  progressRowContext,
  useProgressAction,
  useProgressEpisode,
  type ProgressAuthority,
} from './progress-index-origin';
import { useLibraryWorkspaceAdmission } from '../../workspace/library-workspace-admission';
import { useHistoryAddress } from '../history-current-origin';
import { useSession } from '../../../session';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageHeading } from '../../../shell/page-heading';
import { csrfHeaders } from '../../../session/browser-state';
import { fullDateTime } from '../../../threads/byline-time';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../../threads/authoring-departure';
import {
  applyProgressSnapshot,
  type ProgressFailure,
  type ProgressFinishInput,
  type ProgressIndex,
  type ProgressState,
  type ProgressMode,
  type ProgressStartInput,
} from './progress-reads';
import { progressFailureMessage, progressRecord } from './progress-label';
import type { ProgressChoices } from './progress-profile';
import {
  admitProgressIndexWindow,
  progressIndexWindowAddress,
  progressIndexWindowQueryKey,
  progressIndexWindowRouteState,
  progressIndexWindowSnapshot,
  stageProgressIndexWindow,
  startProgressIndexWindows,
  type ProgressIndexCoordinate,
  type ProgressIndexWindowMove,
  type ProgressIndexWindowState,
} from './progress-index-windows';
import {
  progressIndexHref,
  progressIndexReturnSelectionFromLocationState,
  progressIndexSelectionLocationState,
  progressReturnContextForPage,
  progressReturnLocationState,
  progressStartDraftChanged,
  progressStartDraftFromPage,
  progressStartDraftNavigationContext,
  progressStartDraftNavigationMessages,
  type ProgressIndexReturnSelection,
  type ProgressReturnContext,
  type ProgressStartDraft,
} from './progress-start-draft-navigation';
import {
  finishProgressSession,
  startProgressSession,
  readProgressChoices,
  readCurrentViewerProgressIndex,
  type CurrentViewerProgressIndex,
} from './progress-server';
import { rowRatio, SubjectCover } from '../../subject-row';
import { displayLibraryTitle, LibraryTitle } from '../../title';
import { ProgressIndexWorkspace } from './progress-index-workspace';

const modeChoices: { value: ProgressMode; label: () => string }[] = [
  { value: 'scalar_amount', label: () => m.library_progress_mode_amount() },
  { value: 'cursor_position', label: () => m.library_progress_mode_cursor() },
  { value: 'completed_units', label: () => m.library_progress_mode_units() },
];

function stateLabel(state: ProgressIndex['sessions'][number]['state']): string {
  if (state === 'completed') return m.library_progress_state_completed();
  if (state === 'abandoned') return m.library_progress_state_abandoned();
  return m.library_progress_state_active();
}

const buttonClass = cn(buttonVariants({ variant: 'outline' }), 'ui-control text-center');

const paginationClass = cn(
  buttonVariants({ variant: 'outline' }),
  'h-auto min-h-7 min-w-7 max-w-full whitespace-normal text-center wrap-anywhere max-md:hitbox-[9px] pointer-coarse:hitbox-[9px]',
);

function ProgressReturnRecovery({
  selection,
  search,
  currentWorkId,
  current,
}: {
  selection: ProgressIndexReturnSelection;
  search: { subjectId?: string; state?: string; mode?: string; profileId?: string };
  currentWorkId?: string | undefined;
  current?: (() => boolean) | undefined;
}) {
  return (
    <section className="space-y-3">
      <p role="status">{m.library_progress_discovery_stale()}</p>
      <nav className="flex flex-wrap gap-2" aria-label={m.library_progress_return_to_progress()}>
        <Link
          to="/library/progress"
          search={search}
          onClick={(event) => {
            if (current && !current()) event.preventDefault();
          }}
          className={buttonClass}
        >
          {m.library_collections_first_page()}
        </Link>
        {currentWorkId === selection.subjectId ? (
          <Link
            to="/library/progress"
            search={search.state ? { subjectId: currentWorkId } : { ...search, subjectId: currentWorkId }}
            onClick={(event) => {
              if (current && !current()) event.preventDefault();
            }}
            className={buttonClass}
          >
            {search.state ? (
              <>
                {m.library_progress_discovery_exact_subject()} · {m.rwmultiresult_all()}
              </>
            ) : (
              m.library_progress_restart()
            )}
          </Link>
        ) : null}
      </nav>
    </section>
  );
}

const subscribe = () => () => {};
type ProgressRowReview = (id: string) => Promise<ProgressIndex['sessions'][number] | null>;
function onlyDisplayLayoutChanged(previous: Record<string, unknown>, current: Record<string, unknown>): boolean {
  if (previous.layout === current.layout) return false;
  const entries = (value: Record<string, unknown>) =>
    Object.entries(value)
      .filter(([key]) => key !== 'layout')
      .sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify(entries(previous)) === JSON.stringify(entries(current));
}

type ProgressHistoryLocation = { href?: string; search?: unknown; state?: unknown };

/** Installed router history identity: TSR key on state, then href. ParsedLocation has no `.key`. */
function progressHistoryLocationKey(location: ProgressHistoryLocation): string {
  if (location.state && typeof location.state === 'object') {
    const state = location.state as { key?: unknown; __TSR_key?: unknown };
    if (typeof state.key === 'string' && state.key.length > 0) return state.key;
    if (typeof state.__TSR_key === 'string' && state.__TSR_key.length > 0) return state.__TSR_key;
  }
  return typeof location.href === 'string' ? location.href : '';
}

function progressSearchRecord(search: unknown): Record<string, unknown> {
  return search && typeof search === 'object' && !Array.isArray(search) ? (search as Record<string, unknown>) : {};
}

function progressSearchCursor(search: unknown): string | null {
  const cursor = progressSearchRecord(search).cursor;
  return typeof cursor === 'string' ? cursor : null;
}
type ProgressWindowActions = {
  previous?: (keyboard: boolean) => void;
  first?: (keyboard: boolean) => void;
  more?: (keyboard: boolean) => void;
  retry?: () => void;
  refresh?: (keyboard: boolean) => void;
  focusToken?: string;
  consumeFocus?: (token: string) => void;
};

type ProgressCommand<Input, Sender> = {
  data: Input;
  headers: NonNullable<ReturnType<typeof csrfHeaders>>;
  send: Sender;
};
const progressOperations = [
  'progress_session.list',
  'progress_session.create',
  'progress_session.read',
  'progress_session.complete',
  'progress_session.abandon',
] as const;

type CurrentViewerProgressIndexProps = {
  loader: CurrentViewerProgressIndex;
  requested: { subjectId?: string; state?: string; mode?: string; profileId?: string; cursor?: string };
  returnSelection?: ProgressIndexReturnSelection | undefined;
  sourceReturnTo?: string | undefined;
};

/** Mounted by the real route: loader provenance is authority only for SSR/initial hydration. */
export function CurrentViewerProgressIndexPage({
  loader,
  requested,
  returnSelection: explicitReturnSelection,
  sourceReturnTo,
}: CurrentViewerProgressIndexProps) {
  const renderedSession = useSession();
  const client = useQueryClient();
  const router = useRouter();
  const location = useLocation();
  const instance = useId();
  const { store, value: scoped } = useLibraryWorkspaceAdmission(progressOperations);
  const admitted = useOperation('progress_session.list');
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const locale = getLocale();
  const subjectId = requested.subjectId ?? '';
  const state = requested.state ?? null;
  const mode = requested.mode ?? null;
  const profileId = requested.profileId ?? null;
  const cursor = requested.cursor ?? null;
  const addressIssue = progressAddressIssue(requested);
  const viewer = hydrated ? scoped.subject : loader.viewer;
  const allowed = hydrated ? progressIndexAdmission(client, 'progress_session.list', admitted) : loader.page.signedIn;
  const address = useHistoryAddress('/library/progress', requested.cursor, locale);
  const listEpisode = store.version('progress_session.list');
  const returnScope = JSON.stringify([
    viewer,
    scoped.viewer,
    listEpisode,
    subjectId,
    state,
    mode,
    profileId,
    cursor,
    locale,
  ]);
  // A returned entry opens a fresh address observation. Its request lifetime does not identify the entry.
  const scope = JSON.stringify([returnScope, address.key]);
  const departureId = useRef<string | undefined>(undefined);
  const historyReturn = progressSearchRecord(progressSearchRecord(location.state).progressIndexBack);
  const browserReturnSelection =
    hydrated &&
    historyReturn.scope === returnScope &&
    typeof historyReturn.id === 'string' &&
    historyReturn.id !== departureId.current
      ? progressIndexReturnSelectionFromLocationState(historyReturn, locale)
      : undefined;
  const returnSelection = explicitReturnSelection ?? browserReturnSelection;
  const origin = useProgressEpisode(
    scope,
    () => {
      if (getLocale() !== locale || !address.isCurrent()) return false;
      if (!hydrated) return !!viewer && allowed;
      const now = progressIndexSession(client, renderedSession);
      return (
        !!viewer &&
        store.read().viewer === scoped.viewer &&
        store.version('progress_session.list') === listEpisode &&
        now.state === 'signed-in' &&
        now.subject === viewer
      );
    },
    () => store.read().subject !== viewer,
    () => !hydrated || progressIndexAdmission(client, 'progress_session.list', admitted),
  );
  const matches = (result: CurrentViewerProgressIndex | undefined) =>
    !!viewer &&
    result?.viewer === viewer &&
    result.locale === locale &&
    result.requested.subjectId === subjectId &&
    (result.requested.state ?? null) === state &&
    (result.requested.mode ?? null) === mode &&
    (result.requested.profileId ?? null) === profileId &&
    result.requested.cursor === cursor &&
    result.page.signedIn &&
    result.page.subjectId === subjectId &&
    (result.page.state ?? null) === state &&
    (result.page.mode ?? null) === mode &&
    (result.page.profileId ?? null) === profileId;
  // Each newly delivered loader may seed its matching scope once. A retained
  // loader cannot seed another lifetime after identity/admission retirement.
  const loaderSource = useRef({ loader, origin });
  if (loaderSource.current.loader !== loader) loaderSource.current = { loader, origin };
  const queryKey = [
    'library',
    'progress',
    'current-viewer',
    viewer,
    subjectId,
    state,
    mode,
    profileId,
    cursor,
    locale,
    origin.generation,
    instance,
  ] as const;
  const listVersion = store.dispatchVersion('progress_session.list');
  const readCursorOverride = useRef<ProgressIndexCoordinate | undefined>(undefined);
  const query = useQuery({
    ...personalRead,
    queryKey,
    queryFn: async ({ signal }) => {
      // The Query observer may start the read before the new controls' layout effects mount.
      const currentRead = () =>
        !signal.aborted &&
        !origin.retired &&
        origin.validate() &&
        origin.available() &&
        store.dispatchVersion('progress_session.list') === listVersion;
      if (!currentRead()) throw new CancelledError();
      const readCursor = readCursorOverride.current === undefined ? cursor : readCursorOverride.current;
      readCursorOverride.current = undefined;
      const readAddress = { ...requested };
      if (readCursor === null) delete readAddress.cursor;
      else readAddress.cursor = readCursor;
      const result = await readCurrentViewerProgressIndex({ data: readAddress, signal }).catch((error: unknown) => {
        if (!currentRead()) throw new CancelledError();
        throw error;
      });
      if (!currentRead()) throw new CancelledError();
      if (result.requested.cursor !== readCursor) throw new Error('Progress response cursor mismatch');
      return readCursor === cursor ? result : { ...result, requested: { ...result.requested, cursor } };
    },
    enabled: personalRead.enabled && hydrated && !!viewer && allowed && !addressIssue,
    // Do not duplicate the bounded loader read on hydration. Invalidations still refetch.
    initialData: loaderSource.current.origin === origin && matches(loader) ? loader : undefined,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  // A loader refresh and a query refresh are both fresh sources, without becoming
  // draft/reset identities. A rejected envelope also retires the previous query page.
  const latest = useRef({ origin, loader, query: query.data, result: query.data });
  if (latest.current.origin !== origin) {
    latest.current = { origin, loader, query: query.data, result: query.data };
  } else {
    if (latest.current.loader !== loader) {
      latest.current.loader = loader;
      latest.current.result = loader;
    }
    if (latest.current.query !== query.data) {
      latest.current.query = query.data;
      latest.current.result = query.data;
    }
  }
  const result = hydrated ? latest.current.result : loader;
  // A cache delivery can replace provenance before React commits its notification.
  // Retire the page operand without automatically replaying the bounded list read.
  const currentResult = () => {
    const state = client.getQueryState<CurrentViewerProgressIndex>(queryKey);
    return state?.data !== query.data ? state?.data : result;
  };
  const source = useProgressEpisode(origin, () => {
    const state = client.getQueryState<CurrentViewerProgressIndex>(queryKey);
    return !origin.retired && origin.validate() && state?.status !== 'error' && matches(currentResult());
  });
  const windowIdentity = JSON.stringify([
    viewer,
    scoped.viewer,
    listVersion,
    subjectId,
    state,
    mode,
    profileId,
    locale,
  ]);
  const routeWindow = progressIndexWindowRouteState(location.state);
  const routeWindowBook = routeWindow
    ? client.getQueryData<ProgressIndexWindowState>(progressIndexWindowQueryKey(routeWindow.visit))
    : undefined;
  const sourceReadIsCurrent = (read: string | undefined) =>
    !!read &&
    client
      .getQueryCache()
      .getAll()
      .some((entry) => JSON.stringify(entry.queryKey) === read && entry.state.status === 'success');
  const routeWindowMatches = (book: ProgressIndexWindowState | undefined) =>
    !!routeWindow &&
    routeWindow.to === cursor &&
    book?.identity === windowIdentity &&
    ((book.staged?.id === routeWindow.move &&
      book.staged.from === routeWindow.from &&
      book.staged.to === routeWindow.to &&
      sourceReadIsCurrent(book.staged.sourceRead)) ||
      (book.lastMovement === routeWindow.move && book.current === routeWindow.to));
  const visitRef = useRef<{
    identity: string;
    visit: string;
    addressKey: string;
    locationKey: string;
    search: Record<string, unknown>;
  } | null>(null);
  const oldVisit = visitRef.current?.visit;
  const sameRouteMove = routeWindowMatches(routeWindowBook);
  const previousVisit = visitRef.current;
  const historyLocationKey = progressHistoryLocationKey(location);
  const resetVisit =
    !previousVisit ||
    previousVisit.identity !== windowIdentity ||
    (previousVisit.addressKey !== address.key && !sameRouteMove) ||
    (previousVisit.locationKey !== historyLocationKey &&
      !sameRouteMove &&
      !onlyDisplayLayoutChanged(previousVisit.search, progressSearchRecord(location.search)));
  if (resetVisit) {
    visitRef.current = {
      identity: windowIdentity,
      visit: sameRouteMove && routeWindow ? routeWindow.visit : crypto.randomUUID(),
      addressKey: address.key,
      locationKey: historyLocationKey,
      search: progressSearchRecord(location.search),
    };
  } else if (visitRef.current) {
    visitRef.current = {
      ...visitRef.current,
      addressKey: address.key,
      locationKey: historyLocationKey,
      search: progressSearchRecord(location.search),
    };
  }
  const visit = visitRef.current!;
  const windowKey = progressIndexWindowQueryKey(visit.visit);
  const cachedWindows = client.getQueryData<ProgressIndexWindowState>(windowKey);
  const windows = cachedWindows?.identity === windowIdentity ? cachedWindows : undefined;
  const [windowRevision, renderWindows] = useState(0);
  const focusedMove = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (oldVisit && oldVisit !== visit.visit)
      client.removeQueries({ queryKey: progressIndexWindowQueryKey(oldVisit), exact: true });
  }, [client, oldVisit, visit.visit]);
  useLayoutEffect(() => {
    const unsubscribe = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      if (!fromLocation?.pathname.replace(/\/$/, '').endsWith('/library/progress')) return;
      const targetWindow = progressIndexWindowRouteState(toLocation.state);
      const stagedWindow = targetWindow
        ? client.getQueryData<ProgressIndexWindowState>(progressIndexWindowQueryKey(targetWindow.visit))
        : undefined;
      const validWindowMove =
        targetWindow?.visit === visit.visit &&
        stagedWindow?.identity === windowIdentity &&
        stagedWindow.staged?.id === targetWindow.move &&
        stagedWindow.staged.from === targetWindow.from &&
        stagedWindow.staged.to === targetWindow.to &&
        stagedWindow.staged.sourceLocation === progressHistoryLocationKey(fromLocation) &&
        sourceReadIsCurrent(stagedWindow.staged.sourceRead);
      const sameAddress =
        progressIndexWindowAddress(progressIndexAddress(fromLocation.search)) ===
          progressIndexWindowAddress(progressIndexAddress(toLocation.search)) &&
        progressSearchCursor(fromLocation.search) === progressSearchCursor(toLocation.search);
      const layoutOnly = onlyDisplayLayoutChanged(
        progressSearchRecord(fromLocation.search),
        progressSearchRecord(toLocation.search),
      );
      if (validWindowMove || (sameAddress && layoutOnly)) return;
      client.removeQueries({ queryKey: windowKey, exact: true });
      client.removeQueries({
        predicate: (entry) =>
          entry.queryKey[0] === 'library' &&
          entry.queryKey[1] === 'progress' &&
          entry.queryKey[2] === 'current-viewer' &&
          entry.queryKey.at(-1) === instance,
      });
    });
    return unsubscribe;
  }, [client, instance, router, visit.visit, windowIdentity, windowKey]);
  const admittedCursor = result?.page.admittedCursor === undefined ? cursor : result.page.admittedCursor;
  // Render from the response provenance. Committing or moving a window still requires mounted controls.
  const pageCanAdmitWindow =
    hydrated &&
    allowed &&
    query.isSuccess &&
    matches(result) &&
    (result?.page.viewerState === undefined || result.page.viewerState === 'signed_in') &&
    !result?.page.addressIssue &&
    !addressIssue &&
    !origin.retired &&
    origin.validate() &&
    !source.retired &&
    source.validate() &&
    store.dispatchVersion('progress_session.list') === listVersion &&
    progressIndexAdmission(client, 'progress_session.list', admitted);
  useLayoutEffect(() => {
    if (!pageCanAdmitWindow || admittedCursor === undefined || !origin.isCurrent() || !source.isCurrent()) return;
    const existing = client.getQueryData<ProgressIndexWindowState>(windowKey);
    let next: ProgressIndexWindowState;
    if (existing?.identity !== windowIdentity) {
      const saved = returnSelection?.windowCoordinates;
      const savedSearch = returnSelection?.indexSearch;
      const exactReturnAddress =
        !!savedSearch &&
        JSON.stringify([
          savedSearch.subjectId ?? '',
          savedSearch.state ?? null,
          savedSearch.mode ?? null,
          savedSearch.profileId ?? null,
          savedSearch.cursor ?? null,
        ]) === JSON.stringify([subjectId, state, mode, profileId, cursor]);
      const useReturnedPath = !result?.page.cursorRestarted && exactReturnAddress && saved?.current === admittedCursor;
      next = {
        identity: windowIdentity,
        predecessors: useReturnedPath ? [...saved.predecessors] : [],
        current: admittedCursor,
      };
    } else {
      next = admitProgressIndexWindow(existing, {
        identity: windowIdentity,
        ...(routeWindow ? { move: routeWindow.move } : {}),
        requested: cursor,
        admitted: admittedCursor,
        ...(result?.page.cursorRestarted ? { restarted: true } : {}),
        eligible: true,
      });
    }
    if (next !== existing) {
      client.setQueryData(windowKey, next);
      renderWindows((value) => value + 1);
      for (const queryEntry of client
        .getQueryCache()
        .findAll({ queryKey: ['library', 'progress', 'current-viewer'] })) {
        if (queryEntry.queryKey.at(-1) === instance && JSON.stringify(queryEntry.queryKey) !== JSON.stringify(queryKey))
          client.removeQueries({ queryKey: queryEntry.queryKey, exact: true });
      }
    }
  }, [
    admittedCursor,
    client,
    cursor,
    instance,
    pageCanAdmitWindow,
    queryKey,
    renderWindows,
    result,
    returnSelection,
    routeWindow,
    state,
    subjectId,
    mode,
    profileId,
    windowIdentity,
    windowKey,
    windowRevision,
  ]);
  const currentReadAllowed = () =>
    hydrated &&
    !!viewer &&
    allowed &&
    origin.isCurrent() &&
    address.isCurrent() &&
    store.dispatchVersion('progress_session.list') === listVersion &&
    progressIndexAdmission(client, 'progress_session.list', admitted);
  const exactWindow = windows?.identity === windowIdentity && windows.current === admittedCursor ? windows : undefined;
  const moveWindow = (kind: ProgressIndexWindowMove, target: ProgressIndexCoordinate, keyboard: boolean) => {
    if (!pageCanAdmitWindow || admittedCursor === undefined || !currentReadAllowed() || !source.isCurrent()) return;
    const base = exactWindow ?? startProgressIndexWindows(windowIdentity, admittedCursor);
    if (base.current === undefined) return;
    const move = crypto.randomUUID();
    const staged = stageProgressIndexWindow(base, {
      id: move,
      kind,
      from: base.current,
      to: target,
      sourceLocation: historyLocationKey,
      sourceRead: JSON.stringify(queryKey),
      keyboard,
    });
    const targetWindow = client.setQueryData<ProgressIndexWindowState>(windowKey, staged);
    dates?.stage(targetWindow?.staged);
    renderWindows((value) => value + 1);
    const search = {
      ...(subjectId ? { subjectId } : {}),
      ...(state ? { state } : {}),
      ...(mode ? { mode } : {}),
      ...(profileId ? { profileId } : {}),
      ...(target === null ? {} : { cursor: target }),
    };
    const navigation = router.navigate({
      to: '/library/progress',
      search: search as never,
      state: { progressIndexWindow: { visit: visit.visit, move, from: base.current, to: target } } as never,
    });
    void navigation.finally(() => {
      const currentLocation = router.state.location;
      if (progressHistoryLocationKey(currentLocation) === historyLocationKey) {
        const current = client.getQueryData<ProgressIndexWindowState>(windowKey);
        if (current?.staged?.id === move) {
          const { staged: _staged, ...accepted } = current;
          client.setQueryData(windowKey, accepted);
          renderWindows((value) => value + 1);
        }
      } else {
        const currentMove = progressIndexWindowRouteState(currentLocation.state);
        if (currentMove?.visit !== visit.visit || currentMove.move !== move)
          client.removeQueries({ queryKey: windowKey, exact: true });
      }
    });
  };
  const retryWindowTarget =
    windows?.staged?.to === cursor
      ? () => {
          if (!currentReadAllowed()) return;
          readCursorOverride.current = cursor;
          void query.refetch();
        }
      : undefined;
  const windowActions: ProgressWindowActions = {
    ...(pageCanAdmitWindow && exactWindow?.predecessors.length
      ? { previous: (keyboard: boolean) => moveWindow('previous', exactWindow.predecessors.at(-1)!, keyboard) }
      : {}),
    ...(pageCanAdmitWindow && admittedCursor !== null
      ? { first: (keyboard: boolean) => moveWindow('first', null, keyboard) }
      : {}),
    ...(pageCanAdmitWindow && result?.page.next
      ? { more: (keyboard: boolean) => moveWindow('more', result.page.next!, keyboard) }
      : {}),
    ...(retryWindowTarget ? { retry: retryWindowTarget } : {}),
    ...(pageCanAdmitWindow
      ? {
          refresh: () => {
            if (!currentReadAllowed()) return;
            readCursorOverride.current = exactWindow?.current ?? admittedCursor;
            void query.refetch();
          },
        }
      : {}),
    ...(windows?.lastMovement && focusedMove.current !== windows.lastMovement && !returnSelection
      ? { focusToken: windows.lastMovement }
      : {}),
    consumeFocus: (token) => {
      if (focusedMove.current !== token) focusedMove.current = token;
    },
  };
  const returnCoordinates = progressIndexWindowSnapshot(exactWindow);
  const rememberBrowserReturn = (context: ProgressReturnContext) => {
    if (!context.startedAt || !currentReadAllowed() || !source.isCurrent() || result?.page.cursorRestarted) return;
    const entry = router.history.location;
    if (progressHistoryLocationKey(entry) !== historyLocationKey) return;
    const id = crypto.randomUUID();
    departureId.current = id;
    try {
      // Keep the opener on the list entry. The detail keeps its existing explicit return context.
      router.history.replace(
        entry.href,
        {
          ...entry.state,
          progressIndexBack: {
            id,
            scope: returnScope,
            ...progressIndexSelectionLocationState(context, context.startedAt),
          },
        } as never,
        { ignoreBlocker: true },
      );
    } catch {
      // The exact session still opens if this browser cannot write its history state.
    }
  };
  const rowSource = useRef<{ page?: ProgressIndex; contexts: Set<string> }>({ contexts: new Set() });
  const authority: ProgressAuthority = {
    key: source,
    isCurrent: () =>
      origin.isCurrent() && source.isCurrent() && store.dispatchVersion('progress_session.list') === listVersion,
    permits: (operation, rendered) =>
      !source.retired && source.validate() && hydrated && progressIndexAdmission(client, operation, rendered),
    episode: (operation) => store.dispatchVersion(operation),
    retained: (operation) =>
      scoped.granted[progressOperations.indexOf(operation as (typeof progressOperations)[number])] === true,
    rowCurrent: (context) => {
      const page = currentResult()?.page;
      if (rowSource.current.page !== page) {
        rowSource.current = { ...(page ? { page } : {}), contexts: new Set(page?.sessions.map(progressRowContext)) };
      }
      return rowSource.current.contexts.has(context);
    },
    headers: () => {
      if (!origin.isCurrent() || !source.isCurrent() || !hydrated) return null;
      const now = progressIndexSession(client, renderedSession);
      return now.csrfToken ? { 'x-csrf-token': now.csrfToken } : null;
    },
  };
  const dates = useViewingDates(
    pageCanAdmitWindow ? result?.page : undefined,
    admittedCursor ?? null,
    visit.visit,
    sameRouteMove ? windows?.staged : undefined,
    () => authority.isCurrent() && currentResult()?.page === result?.page,
  );
  if (addressIssue || (matches(result) && result?.page.addressIssue))
    return (
      <>
        <ActivityNavigation active="progress" />
        <ProgressAddressCorrection address={requested} issue={addressIssue ?? result?.page.addressIssue} />
      </>
    );
  if (!viewer && (hydrated ? renderedSession.state === 'signed-out' : loader.page.viewerState === 'signed_out'))
    return (
      <article className="max-w-4xl space-y-6">
        {!requested.subjectId ? <LibraryReturnLink /> : null}
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        <p role="status">{m.library_progress_discovery_signed_out()}</p>
        <a
          href={`/auth/sign-in?return_to=${encodeURIComponent(`/${locale}/library/progress`)}`}
          className={buttonClass}
        >
          {m.account_sign_in()}
        </a>
      </article>
    );
  if (hydrated && !allowed && viewer && scoped.observation) {
    const exposure = client.getQueryState(viewerExposureQuery(scoped.observation).queryKey);
    const decision = exposure?.data;
    if (exposure?.status === 'error' || decision?.state === 'unavailable' || decision?.subject === viewer)
      return (
        <article className="max-w-4xl space-y-6">
          <ActivityNavigation active="progress" />
          <PageHeading>{m.library_progress_heading()}</PageHeading>
          <p role="status">
            {exposure?.status === 'error' || decision?.state === 'unavailable'
              ? m.library_progress_unavailable()
              : m.library_progress_discovery_forbidden()}
          </p>
        </article>
      );
  }
  if (origin.retired || source.retired || query.isError || !matches(result))
    return (
      <article className="max-w-4xl space-y-6">
        <ActivityNavigation active="progress" />
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        {returnSelection ? (
          <ProgressReturnRecovery
            selection={returnSelection}
            search={{
              ...(requested.subjectId ? { subjectId: requested.subjectId } : {}),
              ...(requested.state ? { state: requested.state } : {}),
              ...(requested.mode ? { mode: requested.mode } : {}),
              ...(requested.profileId ? { profileId: requested.profileId } : {}),
            }}
            currentWorkId={returnSelection.subjectId}
            current={authority?.isCurrent}
          />
        ) : null}
        {!viewer || !allowed ? (
          <p role="status">
            {renderedSession.state === 'unavailable'
              ? m.library_progress_unavailable()
              : m.library_progress_discovery_loading()}
          </p>
        ) : null}
        {viewer && allowed ? (
          <>
            <p role="status">
              {query.isFetching ? m.library_progress_discovery_loading() : m.library_progress_unavailable()}
            </p>
            <ProgressAddressCorrection address={requested} pending={query.isFetching} />
            <Button
              className="ui-control"
              variant="outline"
              disabled={query.isFetching}
              onClick={() => {
                if (retryWindowTarget) retryWindowTarget();
                else if (currentReadAllowed()) {
                  readCursorOverride.current = admittedCursor;
                  void query.refetch();
                }
              }}
            >
              {retryWindowTarget ? m.library_progress_retry() : m.library_progress_index_refresh()}
            </Button>
          </>
        ) : null}
      </article>
    );
  return (
    <div hidden={hydrated && !allowed}>
      <ViewingDates.Provider value={dates}>
        <ProgressIndexPage
          key={`${scope}:${source.generation}`}
          page={result!.page}
          cursor={admittedCursor}
          loading={query.isFetching}
          retry={
            retryWindowTarget ??
            (() => {
              if (!currentReadAllowed()) return;
              readCursorOverride.current = admittedCursor;
              void query.refetch();
            })
          }
          authority={authority}
          returnSelection={returnSelection}
          focusOnBrowserReturn={!explicitReturnSelection && !!browserReturnSelection}
          rememberBrowserReturn={rememberBrowserReturn}
          sourceReturnTo={sourceReturnTo}
          windowActions={windowActions}
          windowCoordinates={returnCoordinates}
          reviewRow={async (id) => {
            const readAddress = { ...requested };
            if (admittedCursor === null) delete readAddress.cursor;
            else if (admittedCursor !== undefined) readAddress.cursor = admittedCursor;
            const response = await readCurrentViewerProgressIndex({ data: readAddress });
            if (response.requested.cursor !== (readAddress.cursor ?? null))
              throw new Error('Progress review cursor mismatch');
            const fresh = { ...response, requested: { ...response.requested, cursor } };
            if (
              !matches(fresh) ||
              fresh.page.addressIssue ||
              (fresh.page.viewerState && fresh.page.viewerState !== 'signed_in')
            )
              throw new Error('Progress review origin mismatch');
            return fresh.page.sessions.find((row) => row.id === id) ?? null;
          }}
        />
      </ViewingDates.Provider>
    </div>
  );
}

export function ProgressIndexPage(props: {
  page: ProgressIndex;
  cursor?: string | null;
  loading?: boolean;
  retry?: () => void;
  authority?: ProgressAuthority;
  reviewRow?: ProgressRowReview;
  returnSelection?: ProgressIndexReturnSelection | undefined;
  focusOnBrowserReturn?: boolean;
  rememberBrowserReturn?: (context: ProgressReturnContext) => void;
  sourceReturnTo?: string | undefined;
  windowActions?: ProgressWindowActions;
  windowCoordinates?: ReturnType<typeof progressIndexWindowSnapshot>;
}) {
  return (
    <AuthoringDepartureBoundary
      navigationContext={progressStartDraftNavigationContext}
      navigationMessages={progressStartDraftNavigationMessages()}
    >
      <ProgressIndexPageContent {...props} />
    </AuthoringDepartureBoundary>
  );
}

function ProgressIndexPageContent({
  page,
  cursor,
  loading = false,
  retry,
  authority,
  reviewRow,
  returnSelection,
  focusOnBrowserReturn = false,
  rememberBrowserReturn,
  sourceReturnTo,
  windowActions,
  windowCoordinates,
}: {
  page: ProgressIndex;
  cursor?: string | null;
  loading?: boolean;
  retry?: () => void;
  authority?: ProgressAuthority;
  reviewRow?: ProgressRowReview;
  returnSelection?: ProgressIndexReturnSelection | undefined;
  focusOnBrowserReturn?: boolean;
  rememberBrowserReturn?: (context: ProgressReturnContext) => void;
  sourceReturnTo?: string | undefined;
  windowActions?: ProgressWindowActions;
  windowCoordinates?: ReturnType<typeof progressIndexWindowSnapshot>;
}) {
  const router = useRouter();
  const identity = authority?.key ?? page;
  const creatable = useOperation('progress_session.create');
  const readJournal = useOperation('progress_session_journal.read');
  const updateJournal = useOperation('progress_session_journal.update');
  const journalAllowed = readJournal && updateJournal;
  const admission = useRef(creatable);
  admission.current = creatable;
  const episode = useProgressAction(authority, 'progress_session.create', creatable, identity);
  const current = () => episode.isCurrent() && admission.current;
  const intent = useRef<ProgressCommand<ProgressStartInput, typeof startProgressSession> | null>(null);
  const initialDraft = useRef(progressStartDraftFromPage(page));
  const completedStart = useRef(false);
  const pendingNavigation = useRef<HTMLAnchorElement | null>(null);
  const pendingReturnContext = useRef<ReturnType<typeof progressReturnContextForPage> | undefined>(undefined);
  const replayingNavigation = useRef<HTMLAnchorElement | null>(null);
  const departureRef = useRef<{ release: () => void } | null>(null);
  const focusedReturn = useRef<string | null>(null);
  const focusedMovement = useRef<string | null>(null);
  const sessionsHeading = useRef<HTMLHeadingElement | null>(null);
  // A finish response is authoritative for that occurrence only. Leave every other row and cursor alone.
  const [departures, setDepartures] = useState<{ page: ProgressIndex; ids: string[]; state: ProgressState }>();
  const departed = departures?.page === page ? departures : undefined;
  const observedRows = progressIndexSubjects(page.sessions);
  const sessions = departed ? observedRows.filter((row) => !departed.ids.includes(row.id)) : observedRows;
  const receipt = departed ? observedRows.find((row) => row.id === departed.ids.at(-1)) : undefined;
  const [chosen, setChosen] = useState(() => {
    const subject = page.selectedSubject;
    return subject ? [pickerSubject(subject)] : [];
  });
  const [filterSubjectSelection, setFilterSubject] = useState<ProgressPickerSubject[]>();
  const filterSubject = filterSubjectSelection ?? (page.selectedSubject ? [pickerSubject(page.selectedSubject)] : []);
  const filterSubjectId = filterSubjectSelection === undefined ? page.subjectId : filterSubjectSelection[0]?.id;
  const [filterKind, setFilterKind] = useState<'none' | 'state' | 'mode' | 'profile'>(() =>
    page.state ? 'state' : page.mode ? 'mode' : page.profileId ? 'profile' : 'none',
  );
  const [filterValue, setFilterValue] = useState(() => page.state ?? page.mode ?? page.profileId ?? '');
  const [seenIdentity, setSeenIdentity] = useState(episode);
  const [version, setVersion] = useState<ProgressPickerSubject[]>([]);
  const subject = chosen[0]?.id ?? '';
  const [choices, setChoices] = useState<ProgressChoices>(page.progressChoices);
  const [choicesUnavailable, setChoicesUnavailable] = useState(page.choicesUnavailable ?? false);
  const [selectedMode, setMode] = useState<ProgressMode | undefined>(page.progressChoices?.[0]?.mode);
  const [selectedUnit, setUnit] = useState('');
  const mode = choices?.find((choice) => choice.mode === selectedMode)?.mode ?? choices?.[0]?.mode;
  const units = choices?.find((choice) => choice.mode === mode)?.units ?? [];
  const pair = units.find((unit) => unit.id === selectedUnit) ?? units[0];
  const progressDefaultUnit = units[0]?.id ?? '';
  const unit = pair?.id ?? progressDefaultUnit;
  const acceptsTotal = mode === 'scalar_amount' && pair?.total !== 'forbidden';
  const choiceRequest = useRef(0);
  const [choosing, setChoosing] = useState(false);
  const [total, setTotal] = useState('');
  const [withPercent, setWithPercent] = useState(false);
  const elapsed = mode === 'scalar_amount' && pair?.dimension === 'elapsed_seconds';
  const percent = elapsed ? units.find((item) => item.dimension === 'percent' && item.total !== 'required') : undefined;
  const additionalUnit = withPercent && percent ? percent.id : undefined;
  const totalInput = measureInput(total, pair?.dimension);
  const [validateTotal, setValidateTotal] = useState(false);
  const [key, setKey] = useState(page.idempotencyKey);
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const discoveryAddress = {
    ...(filterSubjectId ? { subjectId: filterSubjectId } : {}),
    ...(filterKind === 'state' && filterValue ? { state: filterValue } : {}),
    ...(filterKind === 'mode' && filterValue ? { mode: filterValue } : {}),
    ...(filterKind === 'profile' && filterValue.trim() ? { profileId: filterValue.trim() } : {}),
  };
  const currentFilterAddress = {
    ...(page.subjectId ? { subjectId: page.subjectId } : {}),
    ...(page.state ? { state: page.state } : {}),
    ...(page.mode ? { mode: page.mode } : {}),
    ...(page.profileId ? { profileId: page.profileId } : {}),
  };
  const selectedReturnRow = returnSelection
    ? sessions.find(
        (session) =>
          session.id === returnSelection.sessionId &&
          session.subjectId === returnSelection.subjectId &&
          (returnSelection.startedAt === undefined || session.startedAt === returnSelection.startedAt),
      )
    : undefined;
  const missingReturnRow =
    !!returnSelection && !selectedReturnRow && !departed?.ids.includes(returnSelection.sessionId);

  useEffect(() => {
    if (
      !selectedReturnRow ||
      (focusOnBrowserReturn && (loading || page.cursorRestarted)) ||
      (authority !== undefined && !authority.isCurrent()) ||
      authority?.rowCurrent(progressRowContext(selectedReturnRow)) === false
    )
      return;
    const row = Array.from(document.querySelectorAll<HTMLElement>('[data-progress-session-id]')).find(
      (candidate) => candidate.dataset.progressSessionId === selectedReturnRow.id,
    );
    if (!row || !returnSelection) return;
    const focusKey = `${returnSelection.sessionId}:${returnSelection.startedAt ?? ''}`;
    if (focusedReturn.current === focusKey) return;
    focusedReturn.current = focusKey;
    const active = document.activeElement;
    if (
      focusOnBrowserReturn &&
      active &&
      !row.contains(active) &&
      active !== document.body &&
      active !== document.documentElement &&
      active !== document.getElementById('main-content') &&
      active !== sessionsHeading.current
    )
      return;
    row.focus();
    if (row.hasAttribute('data-returned-viewing')) row.scrollIntoView({ block: 'center' });
  }, [authority, focusOnBrowserReturn, loading, page.cursorRestarted, returnSelection, selectedReturnRow]);

  useEffect(() => {
    const token = windowActions?.focusToken;
    if (
      !token ||
      focusedMovement.current === token ||
      selectedReturnRow ||
      (authority !== undefined && !authority.isCurrent())
    )
      return;
    sessionsHeading.current?.focus();
    focusedMovement.current = token;
    windowActions?.consumeFocus?.(token);
  }, [authority, selectedReturnRow, windowActions]);

  if (seenIdentity !== episode) {
    setSeenIdentity(episode);
    initialDraft.current = progressStartDraftFromPage(page);
    completedStart.current = false;
    if (!authority || (seenIdentity.identity !== episode.identity && seenIdentity.revoked)) intent.current = null;
    if (intent.current) {
      setAlert(m.library_progress_unavailable());
      setPending(false);
    } else {
      setChoices(page.progressChoices);
      setChoicesUnavailable(page.choicesUnavailable ?? false);
      choiceRequest.current++;
      setChoosing(false);
      setVersion([]);
      setTotal('');
      setWithPercent(false);
      setValidateTotal(false);
      setUnit('');
      setMode(page.progressChoices?.[0]?.mode);
      setKey(authority ? crypto.randomUUID() : page.idempotencyKey);
      setAlert(null);
      setPending(false);
      const next = page.selectedSubject;
      setChosen(next ? [pickerSubject(next)] : []);
      setFilterSubject(undefined);
      setFilterKind(page.state ? 'state' : page.mode ? 'mode' : page.profileId ? 'profile' : 'none');
      setFilterValue(page.state ?? page.mode ?? page.profileId ?? '');
    }
  }

  const draftLocked = pending || (!!authority && intent.current !== null);
  const [, renderDraft] = useState(0);
  const draftScope = JSON.stringify([subject, chosen[0]?.type, version[0]?.id, mode, unit, additionalUnit, total, key]);
  const draftRef = useRef<{ scope: string; token: object }>({ scope: draftScope, token: {} });
  if (draftRef.current.scope !== draftScope) draftRef.current = { scope: draftScope, token: {} };
  const draft = draftRef.current;
  const draftCurrent = () => current() && draftRef.current === draft;
  const changeDraft = (change: () => void) => {
    if (!draftCurrent() || episode.pending || (!!authority && intent.current !== null)) return;
    draftRef.current = { scope: draftScope, token: {} };
    renderDraft((value) => value + 1);
    change();
  };

  const startDraft: ProgressStartDraft = {
    subjectId: subject,
    versionSubjectId: version[0]?.id ?? '',
    mode,
    unit,
    ...(additionalUnit ? { additionalUnit } : {}),
    total,
  };
  const changed = progressStartDraftChanged(initialDraft.current, startDraft);
  const needsDeparture = () => current() && !completedStart.current && (changed || pending || intent.current !== null);
  const openSession = (link: HTMLAnchorElement, context: ProgressReturnContext) => {
    rememberBrowserReturn?.(context);
    void router.navigate({
      href: link.getAttribute('href') ?? link.href,
      state: progressReturnLocationState(context) as never,
    });
  };
  const departure = useAuthoringDeparture(
    needsDeparture,
    () => pending || intent.current !== null,
    JSON.stringify([episode.generation, startDraft, pending, intent.current !== null]),
    () => {
      departureRef.current?.release();
      const link = pendingNavigation.current;
      pendingNavigation.current = null;
      const context = pendingReturnContext.current;
      pendingReturnContext.current = undefined;
      if (link?.isConnected) {
        if (context) {
          openSession(link, context);
        } else {
          replayingNavigation.current = link;
          link.click();
        }
      }
    },
    undefined,
    undefined,
    progressStartDraftNavigationMessages(),
    progressStartDraftNavigationContext,
  );
  departureRef.current = departure;

  function protectNavigation(event: ReactMouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest('a') as HTMLAnchorElement | null;
    if (!link) return;
    if (authority && !authority.isCurrent()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (replayingNavigation.current === link) {
      replayingNavigation.current = null;
      return;
    }
    if (
      !event.defaultPrevented &&
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      !link.target &&
      !link.hasAttribute('download') &&
      link.origin === window.location.origin
    ) {
      let rowId = '';
      try {
        rowId = decodeURIComponent(link.pathname.split('/').at(-1) ?? '');
      } catch {
        /* Invalid local paths remain ordinary navigation. */
      }
      const row = observedRows.find((session) => session.id === rowId);
      const context =
        row && authority?.isCurrent() !== false && authority?.rowCurrent(progressRowContext(row)) !== false
          ? progressReturnContextForPage(
              page,
              cursor,
              getLocale(),
              row.id,
              row.subjectId,
              sourceReturnTo,
              row.startedAt,
              windowCoordinates,
            )
          : undefined;
      if (context && link.pathname.endsWith(`/library/progress/${encodeURIComponent(rowId)}`)) {
        event.preventDefault();
        event.stopPropagation();
        if (departure.hasOwner && needsDeparture()) {
          pendingNavigation.current = link;
          pendingReturnContext.current = context;
          departure.requestDiscard();
        } else {
          openSession(link, context);
        }
        return;
      }
    }
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.target ||
      link.hasAttribute('download') ||
      link.origin !== window.location.origin ||
      !departure.hasOwner ||
      !needsDeparture()
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    pendingNavigation.current = link;
    pendingReturnContext.current = undefined;
    departure.requestDiscard();
  }

  async function onStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const origin = episode;
    if (!current() || !draftCurrent() || origin.pending || (!intent.current && (!mode || !pair))) return;
    if (!intent.current) {
      setValidateTotal(true);
      if (acceptsTotal && progressDecimalIssue(totalInput, pair, pair?.total === 'required')) return;
    }
    origin.pending = true;
    setAlert(null);
    setPending(true);
    const totalValue = acceptsTotal ? totalInput : '';
    try {
      const headers = authority ? authority.headers() : csrfHeaders();
      if (!headers || !current()) return;
      const command = (intent.current ??= {
        data: {
          subjectId: subject.trim(),
          ...(version[0] ? { versionSubjectId: version[0].id } : {}),
          mode: mode!,
          unit,
          ...(additionalUnit ? { additionalMeasures: [{ unit: additionalUnit }] } : {}),
          idempotencyKey: key,
          ...(totalValue ? { total: totalValue } : {}),
        },
        headers,
        send: startProgressSession,
      });
      const result = await command.send({ data: command.data, headers: command.headers });
      if (!draftCurrent()) return;
      if (!result.ok) {
        setAlert(progressFailureMessage(result.reason));
        if (authority && result.reason !== 'unavailable') {
          intent.current = null;
          draftRef.current = { scope: draftScope, token: {} };
          setKey(crypto.randomUUID());
        }
        return;
      }
      intent.current = null;
      completedStart.current = true;
      departure.release();
      draftRef.current = { scope: draftScope, token: {} };
      setKey(crypto.randomUUID());
      if (!current()) return;
      const context = progressReturnContextForPage(
        page,
        null,
        getLocale(),
        result.id,
        command.data.subjectId,
        sourceReturnTo,
      );
      const location = router.buildLocation({ to: '/library/progress/$id', params: { id: result.id } });
      await router.navigate({
        href: location.href,
        ...(context ? { state: progressReturnLocationState(context) as never } : {}),
      });
    } catch {
      if (draftCurrent()) setAlert(m.library_progress_unavailable());
    } finally {
      if (current()) {
        origin.pending = false;
        setPending(false);
      }
    }
  }

  if (page.addressIssue)
    return (
      <ProgressAddressCorrection
        address={{
          subjectId: page.subjectId,
          ...(page.state ? { state: page.state } : {}),
          ...(page.mode ? { mode: page.mode } : {}),
          ...(page.profileId ? { profileId: page.profileId } : {}),
          ...(cursor === undefined || cursor === null ? {} : { cursor }),
        }}
        issue={page.addressIssue}
      />
    );
  if (page.staleContinuation)
    return (
      <article className="max-w-4xl space-y-6">
        <ActivityNavigation active="progress" />
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        <p role="status">{m.library_progress_discovery_stale()}</p>
        {returnSelection ? (
          <ProgressReturnRecovery
            selection={returnSelection}
            search={currentFilterAddress}
            currentWorkId={returnSelection.subjectId}
            current={authority?.isCurrent}
          />
        ) : (
          <Link
            to="/library/progress"
            search={currentFilterAddress}
            onClick={(event) => {
              if (authority && !authority.isCurrent()) event.preventDefault();
            }}
            className={buttonClass}
          >
            {m.library_collections_first_page()}
          </Link>
        )}
      </article>
    );
  const viewerState = page.viewerState ?? (page.signedIn ? 'signed_in' : 'signed_out');
  if (viewerState !== 'signed_in' && !(viewerState === 'unavailable' && page.signedIn))
    return (
      <article className="max-w-4xl space-y-6">
        <ActivityNavigation active="progress" />
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        <p role="status">
          {viewerState === 'signed_out'
            ? m.library_progress_discovery_signed_out()
            : viewerState === 'forbidden'
              ? m.library_progress_discovery_forbidden()
              : viewerState === 'account_retired'
                ? m.library_progress_discovery_account_retired()
                : m.library_progress_unavailable()}
        </p>
        {viewerState === 'signed_out' ? (
          <a
            href={`/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/library/progress`)}`}
            className={buttonClass}
          >
            {m.account_sign_in()}
          </a>
        ) : null}
        {viewerState === 'unavailable' ? (
          <Button className="ui-control" variant="outline" disabled={loading} onClick={retry}>
            {m.library_progress_retry()}
          </Button>
        ) : null}
      </article>
    );
  const film = page.selectedSubject?.type === 'schema:Movie' && page.selectedSubject.id === page.subjectId;
  const startingFilm = chosen[0]?.type === 'schema:Movie';
  const fixedFilmUnit = startingFilm && choices?.length === 1 && units.length === 1 && acceptsTotal;
  const ratio = rowRatio(sessions.map((session) => session.subject));
  const discoveryFilterOptions = [
    { value: 'none', label: m.library_progress_discovery_any_filter() },
    { value: 'state', label: m.library_progress_discovery_state_filter() },
    { value: 'mode', label: m.library_progress_discovery_mode_filter() },
    { value: 'profile', label: m.library_progress_discovery_profile() },
  ];
  const discoveryStateOptions = [
    { value: '', label: m.library_progress_discovery_any_filter() },
    { value: 'active', label: m.library_progress_state_active() },
    { value: 'completed', label: m.library_progress_state_completed() },
    { value: 'abandoned', label: m.library_progress_state_abandoned() },
  ];
  const discoveryModeOptions = [
    { value: '', label: m.library_progress_discovery_any_filter() },
    ...modeChoices.map((choice) => ({ value: choice.value, label: choice.label() })),
  ];
  // The empty active list reached from Reader already identifies this work.
  // Keep the filter accessible without putting a second work picker ahead of setup.
  const readerStart =
    creatable &&
    viewerState === 'signed_in' &&
    !!page.subjectId &&
    page.selectedSubject?.id === page.subjectId &&
    page.state === 'active' &&
    !page.sessions.length &&
    !cursor &&
    !page.next &&
    page.progressChoices?.some((choice) => choice.units.some((item) => item.dimension === 'elapsed_seconds')) === true;
  const progressUnitOptions = units.map((choice) => ({ value: choice.id, label: choice.label }));
  return (
    <ProgressIndexWorkspace
      film={film}
      historyReturn={progressIndexHref(page, null, getLocale())}
      currentWork={
        page.selectedSubject ? (
          <nav
            aria-label={m.library_progress_return_to_subject()}
            className="flex min-w-0 flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-x-3">
              <span className="text-xl font-semibold [overflow-wrap:anywhere]">
                <LibraryTitle label={page.selectedSubject.label} locale={getLocale()} />
              </span>
              {film && <ResourceIdentifier value={page.subjectId} label={m.library_progress_subject()} />}
            </div>
            {bookReading(page.selectedSubject.type) && page.selectedSubject.id === page.subjectId && (
              <ProgressReadingAction
                subject={page.selectedSubject}
                current={() => authority?.isCurrent() !== false && !loading && !pending}
                refresh={() => windowActions?.refresh?.(false)}
              />
            )}
            {film && (
              <Exposure operation="library_entry.list">
                <Link
                  to="/library"
                  search={plannedFilms}
                  className="ui-control inline-flex items-center text-sm underline underline-offset-4"
                  preload={false}
                >
                  {m.library_film_planned()}
                </Link>
              </Exposure>
            )}
            <a
              className={buttonClass}
              href={
                sourceReturnTo ??
                subjectHref(
                  {
                    id: page.selectedSubject.id,
                    label: displayLibraryTitle(page.selectedSubject.label, getLocale()).text,
                  },
                  getLocale(),
                ).href
              }
            >
              {m.library_progress_return_to_subject()}
            </a>
          </nav>
        ) : null
      }
      loadingStatus={
        loading || page.cursorRestarted ? (
          <p role="status" aria-live="polite">
            {loading ? m.library_progress_discovery_loading() : m.library_progress_history_restarted()}
          </p>
        ) : null
      }
      returnRecovery={
        missingReturnRow && returnSelection ? (
          <ProgressReturnRecovery
            selection={returnSelection}
            search={currentFilterAddress}
            currentWorkId={returnSelection.subjectId}
            current={authority?.isCurrent}
          />
        ) : null
      }
      sessionsHeading={sessionsHeading}
      discovery={
        <>
          {film && <ViewingFilters page={page} />}
          <div className="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-2">
            <details
              open={
                (!!page.subjectId && !page.selectedSubject) ||
                (filterKind !== 'none' && (!film || filterKind !== 'state') && !readerStart) ||
                undefined
              }
              className="min-w-0 space-y-3 open:w-full"
            >
              <LibraryDisclosureSummary className="text-sm font-medium">
                {m.library_progress_discovery_filter_by()}
                {readerStart ? ' · ' + m.library_progress_state_active() : null}
              </LibraryDisclosureSummary>
              <div className="grid min-w-0 items-end gap-3 @min-[30rem]/progress:grid-cols-[minmax(0,1fr)_auto]">
                <Field>
                  <span className="text-sm font-medium">{m.library_progress_discovery_exact_subject()}</span>
                  <ProgressPicker
                    value={filterSubject}
                    label={m.library_progress_discovery_exact_subject()}
                    {...(authority ? { isCurrent: authority.isCurrent } : {})}
                    onValueChange={setFilterSubject}
                  />
                </Field>
                {filterSubjectId ? (
                  <Button type="button" className="ui-control" variant="ghost" onClick={() => setFilterSubject([])}>
                    {m.library_progress_address_clear()}
                  </Button>
                ) : null}
              </div>
              {filterSubjectId && !filterSubject.length ? (
                <p className="text-sm text-muted-foreground">{m.library_subject_unavailable()}</p>
              ) : null}
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <ProgressChoice
                  label={m.library_progress_discovery_filter_by()}
                  value={filterKind}
                  options={discoveryFilterOptions}
                  onValueChange={(value) => {
                    if (value === 'none' || value === 'state' || value === 'mode' || value === 'profile') {
                      setFilterKind(value);
                      setFilterValue('');
                    }
                  }}
                />
                {filterKind === 'state' || filterKind === 'mode' ? (
                  <ProgressChoice
                    label={
                      filterKind === 'state'
                        ? m.library_progress_discovery_state_filter()
                        : m.library_progress_discovery_mode_filter()
                    }
                    value={filterValue}
                    options={filterKind === 'state' ? discoveryStateOptions : discoveryModeOptions}
                    onValueChange={setFilterValue}
                  />
                ) : null}
                {filterKind === 'profile' ? (
                  <div className="min-w-0 space-y-2">
                    {page.profileChoices?.length ? (
                      <ProgressChoice
                        label={m.library_progress_discovery_profile()}
                        value={page.profileChoices.some((choice) => choice.value === filterValue) ? filterValue : ''}
                        options={page.profileChoices}
                        onValueChange={setFilterValue}
                      />
                    ) : null}
                    <details
                      open={
                        Boolean(filterValue && !page.profileChoices?.some((choice) => choice.value === filterValue)) ||
                        !page.profileChoices?.length
                      }
                    >
                      <LibraryDisclosureSummary>{m.library_progress_discovery_historical()}</LibraryDisclosureSummary>
                      <Field className="gap-2 py-2">
                        <FieldLabel htmlFor="progress-profile-filter">
                          {m.library_progress_discovery_profile_filter()}
                        </FieldLabel>
                        <Input
                          id="progress-profile-filter"
                          value={filterValue}
                          onChange={(event) => setFilterValue(event.currentTarget.value)}
                        />
                      </Field>
                    </details>
                  </div>
                ) : null}
              </div>
              <Link to="/library/progress" search={discoveryAddress} state={{} as never} className={buttonClass}>
                {m.library_progress_address_apply()}
              </Link>
            </details>
            {!film && filterKind === 'none' && !page.state && !page.mode && !page.profileId ? (
              <Link
                to="/library/progress"
                search={{ ...(filterSubjectId ? { subjectId: filterSubjectId } : {}), state: 'active' }}
                state={{} as never}
                className="ui-control inline-flex items-center text-sm font-medium text-primary underline underline-offset-4"
              >
                {m.library_insights_active()}
              </Link>
            ) : null}
            {page.subjectId || page.state || page.mode || page.profileId ? (
              <Link
                to="/library/progress"
                search={{}}
                state={{} as never}
                className="ui-control inline-flex items-center text-sm text-primary underline underline-offset-4"
              >
                {m.library_progress_discovery_reset()}
              </Link>
            ) : null}
          </div>
        </>
      }
      sessionContent={
        <>
          <ViewingDateComparison />
          {departed && receipt ? (
            <div role="status" className="space-y-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {receipt.subject ? (
                  <LibraryTitle label={receipt.subject.label} locale={getLocale()} />
                ) : (
                  m.library_subject_unavailable()
                )}
                <span className="font-semibold">{stateLabel(departed.state)}</span>
                {receipt.allowedActions?.open.allowed !== false ? (
                  <Exposure operation="progress_session.read">
                    <SessionLink
                      id={receipt.id}
                      journal={
                        departed.state === 'completed' &&
                        !!bookSessionSubject(receipt) &&
                        receipt.allowedActions?.edit.allowed !== false &&
                        journalAllowed
                      }
                    />
                  </Exposure>
                ) : null}
              </div>
              {sessionIdentityMetadata(receipt)}
            </div>
          ) : null}
          {viewerState === 'unavailable' ? (
            <div className="space-y-3">
              <p role="status">{m.library_progress_unavailable()}</p>
              {retry ? (
                <Button className="ui-control" variant="outline" disabled={loading} onClick={retry}>
                  {m.library_progress_retry()}
                </Button>
              ) : null}
            </div>
          ) : sessions.length ? (
            <ol className="divide-y divide-border">
              {sessions.map((session) => (
                <SessionRow
                  key={authority ? session.id : `${session.id}:${session.revision}`}
                  session={session}
                  ratio={ratio}
                  sourcePage={page}
                  journalAllowed={journalAllowed}
                  authority={authority}
                  reviewRow={reviewRow}
                  refreshWindow={windowActions?.refresh}
                  onDeparture={(state) =>
                    setDepartures((prior) => ({
                      page,
                      ids: [...(prior?.page === page ? prior.ids : []), session.id],
                      state,
                    }))
                  }
                  returnFocus={session === selectedReturnRow}
                />
              ))}
            </ol>
          ) : (
            <ResultEmptyState
              locale={getLocale()}
              title={
                cursor || page.next
                  ? m.library_progress_page_empty()
                  : page.subjectId && page.selectedSubject && !page.state && !page.mode && !page.profileId
                    ? m.library_progress_measure_work_empty()
                    : page.emptyKind === 'filtered-empty' || page.subjectId || page.state || page.mode || page.profileId
                      ? m.library_progress_discovery_empty_filtered()
                      : m.library_progress_discovery_empty_owner()
              }
            />
          )}
        </>
      }
      windowControls={
        cursor || page.next || windowActions?.previous || windowActions?.refresh ? (
          <Exposure operation="progress_session.list">
            <nav
              aria-label={m.library_progress_index_reader_pagination()}
              className="flex flex-wrap gap-2 max-md:gap-5 max-md:px-2 pointer-coarse:gap-5 pointer-coarse:px-2"
            >
              {windowActions?.previous ? (
                <Button
                  variant="outline"
                  className={paginationClass}
                  disabled={loading}
                  onClick={(event) => windowActions.previous?.(event.detail === 0)}
                >
                  {m.library_progress_index_previous()}
                </Button>
              ) : null}
              {cursor ? (
                windowActions?.first ? (
                  <Button
                    variant="outline"
                    className={paginationClass}
                    disabled={loading}
                    onClick={(event) => windowActions.first?.(event.detail === 0)}
                  >
                    {m.library_collections_first_page()}
                  </Button>
                ) : (
                  <Link
                    to="/library/progress"
                    search={currentFilterAddress}
                    state={{} as never}
                    onClick={(event) => {
                      if (authority && !authority.isCurrent()) event.preventDefault();
                    }}
                    className={paginationClass}
                  >
                    {m.library_collections_first_page()}
                  </Link>
                )
              ) : null}
              {page.next ? (
                windowActions?.more ? (
                  <Button
                    variant="outline"
                    className={paginationClass}
                    disabled={loading}
                    onClick={(event) => windowActions.more?.(event.detail === 0)}
                  >
                    {m.library_progress_more()}
                  </Button>
                ) : (
                  <Link
                    to="/library/progress"
                    search={{ ...currentFilterAddress, cursor: page.next }}
                    state={{} as never}
                    onClick={(event) => {
                      if (authority && !authority.isCurrent()) event.preventDefault();
                    }}
                    className={paginationClass}
                  >
                    {m.library_progress_more()}
                  </Link>
                )
              ) : null}
              {windowActions?.refresh ? (
                <Button
                  variant="outline"
                  className={paginationClass}
                  disabled={loading}
                  onClick={(event) => windowActions.refresh?.(event.detail === 0)}
                >
                  {m.library_progress_index_refresh()}
                </Button>
              ) : null}
            </nav>
          </Exposure>
        ) : null
      }
      startOpen={
        viewerState === 'signed_in' &&
        ((!page.subjectId && !page.state) || readerStart) &&
        !page.mode &&
        !page.profileId &&
        !sessions.length &&
        !cursor &&
        !page.next
      }
      startContent={
        creatable ? (
          <Exposure operation="progress_session.create">
            <Field>
              <span className="text-sm font-medium">{m.library_progress_discovery_exact_subject()}</span>
              <ProgressPicker
                key={episode.generation}
                isCurrent={draftCurrent}
                disabled={draftLocked}
                value={chosen}
                onValueChange={async (value) => {
                  if (!draftCurrent() || episode.pending || (!!authority && intent.current !== null)) return;
                  draftRef.current = { scope: draftScope, token: {} };
                  renderDraft((value) => value + 1);
                  const request = ++choiceRequest.current;
                  const latest = () => current() && request === choiceRequest.current;
                  setChosen(value);
                  setWithPercent(false);
                  setVersion([]);
                  setTotal('');
                  setChoices(undefined);
                  setChoicesUnavailable(false);
                  setChoosing(true);
                  setAlert(null);
                  try {
                    if (!latest()) return;
                    const next = value[0]
                      ? await readProgressChoices({ data: value[0].type ?? value[0].types[0] ?? '' })
                      : undefined;
                    if (!latest()) return;
                    setChoices(next);
                    setMode(next?.[0]?.mode);
                    setUnit('');
                    setTotal('');
                  } catch {
                    if (latest()) {
                      setChoicesUnavailable(true);
                      setAlert(m.library_progress_unavailable());
                    }
                  } finally {
                    if (latest()) setChoosing(false);
                  }
                }}
              />
            </Field>
            {alert && !choices?.length ? <p role="alert">{alert}</p> : null}
            {choicesUnavailable ? <p role="status">{m.library_progress_unavailable()}</p> : null}
            {chosen.length > 0 && !choosing && !choices?.length && !alert && !choicesUnavailable ? (
              <p role="status" className="text-muted-foreground">
                {m.library_progress_unsupported()}
              </p>
            ) : null}
            {choices?.length && !choosing ? (
              <form className="@container/start min-w-0 max-w-xl space-y-5" noValidate onSubmit={onStart}>
                <input type="hidden" name="idempotencyKey" value={key} />
                <input type="hidden" name="subjectId" value={subject} />
                <Field>
                  <span className="text-sm font-medium">
                    {startingFilm ? m.library_film_cut() : m.library_progress_version()}
                  </span>
                  {startingFilm && (
                    <ViewingVersions
                      sessions={sessions}
                      subjectId={subject}
                      selected={version[0]}
                      disabled={draftLocked}
                      choose={(value) => changeDraft(() => setVersion(value))}
                    />
                  )}
                  {(!startingFilm || !version[0]) && (
                    <ProgressPicker
                      key={episode.generation}
                      isCurrent={draftCurrent}
                      disabled={draftLocked}
                      label={startingFilm ? m.library_film_cut() : m.library_progress_version()}
                      value={version}
                      onValueChange={(value) => {
                        changeDraft(() => setVersion(value));
                      }}
                    />
                  )}
                  <p className="text-sm text-muted-foreground">
                    {startingFilm ? m.library_film_scope() : m.library_progress_version_scope()}
                  </p>
                  {!version[0] ? (
                    <p className="text-sm text-muted-foreground">{m.library_progress_no_version()}</p>
                  ) : null}
                </Field>
                {!startingFilm && (
                  <p className="text-sm text-muted-foreground">{m.library_progress_new_session_scope()}</p>
                )}
                {!fixedFilmUnit &&
                  (choices.length > 1 || !units.some((item) => item.dimension === 'elapsed_seconds')) && (
                    <fieldset className="space-y-3">
                      <FieldLegend variant="label">{m.library_progress_mode()}</FieldLegend>
                      <RadioGroup
                        name="progress-mode"
                        disabled={draftLocked}
                        value={mode}
                        onValueChange={(value) => {
                          changeDraft(() => setMode(value as ProgressMode));
                        }}
                        className="flex flex-wrap gap-x-6 gap-y-3"
                      >
                        {choices
                          ?.map((allowed) => modeChoices.find((choice) => choice.value === allowed.mode)!)
                          .map((choice) => (
                            <label key={choice.value} className="flex items-center gap-2 text-sm">
                              <RadioGroupItem value={choice.value} />
                              {choice.label()}
                            </label>
                          ))}
                      </RadioGroup>
                    </fieldset>
                  )}
                <div className="grid min-w-0 gap-4 @min-[17rem]/start:grid-cols-2">
                  {!fixedFilmUnit && (
                    <ProgressChoice
                      id="progress-unit"
                      name="unit"
                      label={m.library_progress_unit()}
                      value={unit}
                      options={progressUnitOptions}
                      disabled={draftLocked}
                      onValueChange={(value) =>
                        changeDraft(() => {
                          if (value === unit) return;
                          setUnit(value);
                          setWithPercent(false);
                          setTotal('');
                          setValidateTotal(false);
                        })
                      }
                    />
                  )}
                  {acceptsTotal ? (
                    <Field className="gap-2">
                      <FieldLabel htmlFor="progress-total">
                        {m.library_progress_total()}
                        {fixedFilmUnit && pair?.label ? ' · ' + pair.label : null}
                      </FieldLabel>
                      <ProgressDecimalInput
                        id="progress-total"
                        name="total"
                        dimension={pair?.dimension}
                        disabled={draftLocked}
                        rules={pair}
                        issue={
                          validateTotal ? progressDecimalIssue(totalInput, pair, pair?.total === 'required') : null
                        }
                        required={pair?.total === 'required'}
                        value={total}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          changeDraft(() => setTotal(value));
                        }}
                      />
                    </Field>
                  ) : null}
                </div>
                {percent ? (
                  <label className="ui-control flex items-center gap-2 text-sm">
                    <Checkbox
                      aria-label={m.library_audio_add_percent()}
                      checked={withPercent}
                      disabled={draftLocked}
                      onCheckedChange={(checked) => changeDraft(() => setWithPercent(checked === true))}
                    />
                    {m.library_audio_add_percent()}
                  </label>
                ) : null}
                {mode === 'scalar_amount' &&
                (elapsed || pair?.dimension === 'percent') &&
                chosen[0]?.type === 'schema:Book' &&
                version[0]?.type !== 'bf:Instance' ? (
                  <p className="text-sm text-muted-foreground">{m.library_audio_edition_hint()}</p>
                ) : null}
                {alert ? (
                  <p role="alert" className="rounded-lg border border-border bg-card p-3">
                    {alert}
                  </p>
                ) : null}
                <Button
                  className="ui-control"
                  type="submit"
                  disabled={pending || (!!authority && !authority.permits('progress_session.create', creatable))}
                >
                  {startingFilm ? m.library_film_start() : m.library_progress_start()}
                </Button>
              </form>
            ) : null}
          </Exposure>
        ) : null
      }
      onClickCapture={protectNavigation}
    />
  );
}

function sessionIdentityMetadata(session: ProgressIndex['sessions'][number]) {
  const film = session.subject?.type === 'schema:Movie';
  const locale = getLocale();
  return (
    <MetaLine
      items={[
        session.subject?.typeLabel,
        session.versionSubjectId ? (
          session.versionSubject ? (
            <span>
              {film ? m.library_diary_film_edition() : m.library_progress_version()} ·{' '}
              <LibraryTitle label={session.versionSubject.label} locale={locale} />
            </span>
          ) : film ? (
            m.library_diary_film_unavailable()
          ) : (
            m.library_subject_unavailable()
          )
        ) : film ? (
          m.library_diary_film_none()
        ) : null,
        <>
          {film ? m.library_diary_recorded_start() : m.library_progress_started()}:{' '}
          <time dateTime={session.startedAt}>{fullDateTime(session.startedAt, locale)}</time>
        </>,
      ]}
    />
  );
}

function SessionLink({ id, journal }: { id: string; journal: boolean }) {
  return (
    <a
      className="ui-control inline-flex items-center underline underline-offset-4"
      href={`/${getLocale()}/library/progress/${encodeURIComponent(id)}${journal ? '#reading-journal' : ''}`}
    >
      {journal ? m.reading_finish_correct() : m.library_progress_discovery_action_open()}
    </a>
  );
}

function SessionRow({
  session: initial,
  ratio,
  sourcePage,
  journalAllowed,
  authority,
  reviewRow,
  refreshWindow,
  onDeparture,
  returnFocus = false,
}: {
  session: ProgressIndex['sessions'][number];
  ratio: CoverRatio;
  sourcePage: ProgressIndex;
  journalAllowed: boolean;
  authority?: ProgressAuthority | undefined;
  reviewRow?: ProgressRowReview | undefined;
  refreshWindow?: ProgressWindowActions['refresh'];
  onDeparture: (state: ProgressState) => void;
  returnFocus?: boolean | undefined;
}) {
  const readable = useOperation('progress_session.read');
  const completable = useOperation('progress_session.complete');
  const abandonable = useOperation('progress_session.abandon');
  const listable = useOperation('progress_session.list');
  const admission = useRef({ completable, abandonable });
  admission.current = { completable, abandonable };
  // Only a meaningful fresh row invalidates a completion within an observed viewer lifetime.
  const identity = authority ? JSON.stringify(initial) : sourcePage;
  const nativeContext = progressRowContext(initial);
  const complete = useProgressAction(
    authority,
    'progress_session.complete',
    completable,
    identity,
    () => authority?.rowCurrent(nativeContext) !== false,
  );
  const abandon = useProgressAction(
    authority,
    'progress_session.abandon',
    abandonable,
    identity,
    () => authority?.rowCurrent(nativeContext) !== false,
  );
  const review = useProgressAction(
    authority,
    'progress_session.list',
    listable,
    identity,
    () => authority?.rowCurrent(nativeContext) !== false,
  );
  const row = useProgressEpisode(identity, () => true);
  const current = (action?: 'complete' | 'abandon') =>
    row.isCurrent() &&
    authority?.isCurrent() !== false &&
    (!action ||
      (action === 'complete'
        ? complete.isCurrent() && admission.current.completable
        : abandon.isCurrent() && admission.current.abandonable));
  const intent = useRef<ProgressCommand<ProgressFinishInput, typeof finishProgressSession> | null>(null);
  const [session, setSession] = useState(initial);
  const [seenIdentity, setSeenIdentity] = useState({ identity, complete, abandon, review, row });
  const [confirming, setConfirming] = useState<'complete' | 'abandon' | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ProgressFailure['reason'] | null>(null);
  const needsReview = useRef(false);
  const rejectedAction = useRef<'complete' | 'abandon' | null>(null);
  const reviewRequest = useRef<object | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  if (
    identity !== seenIdentity.identity ||
    complete !== seenIdentity.complete ||
    abandon !== seenIdentity.abandon ||
    review !== seenIdentity.review ||
    row !== seenIdentity.row
  ) {
    const sameRow = identity === seenIdentity.identity;
    const action = intent.current?.data.action ?? confirming ?? rejectedAction.current;
    const previousAction = action === 'complete' ? seenIdentity.complete : seenIdentity.abandon;
    const nextAction = action === 'complete' ? complete : abandon;
    setSeenIdentity({ identity, complete, abandon, review, row });
    if (review !== seenIdentity.review) {
      reviewRequest.current = null;
      setReviewing(false);
    }
    // A sibling admission change cannot release this action's pending lease.
    if (!sameRow || row !== seenIdentity.row || (action && previousAction !== nextAction)) {
      if (!authority || previousAction.revoked) {
        intent.current = null;
        if (authority) setKey(crypto.randomUUID());
      }
      if (!sameRow) {
        setSession(initial);
        needsReview.current = false;
        rejectedAction.current = null;
      }
      setConfirming(intent.current?.data.action ?? null);
      reviewRequest.current = null;
      setReviewing(false);
      setReviewed(false);
      setError(intent.current ? 'unavailable' : needsReview.current ? error : null);
      setPending(false);
    }
  }
  const renderedRow = useRef(session);
  renderedRow.current = session;
  const confirmation = useRef({ value: confirming, token: {} });
  if (confirmation.current.value !== confirming) confirmation.current = { value: confirming, token: {} };
  const confirmed = confirmation.current;
  const rowCurrent = (action?: 'complete' | 'abandon') =>
    current(action) && authority?.rowCurrent(nativeContext) !== false && renderedRow.current === session;
  const confirm = (action: 'complete' | 'abandon' | null) => {
    if (
      !rowCurrent(action ?? undefined) ||
      complete.pending ||
      abandon.pending ||
      needsReview.current ||
      reviewRequest.current ||
      (intent.current && intent.current.data.action !== action) ||
      (action && session.state !== 'active')
    )
      return;
    if (confirmation.current.value === action) return;
    confirmation.current = { value: action, token: {} };
    setConfirming(action);
  };
  const progress = progressRecord(session, getLocale());
  async function finish(action: 'complete' | 'abandon') {
    const origin = action === 'complete' ? complete : abandon;
    if (
      !rowCurrent(action) ||
      needsReview.current ||
      reviewRequest.current ||
      session.state !== 'active' ||
      confirmation.current !== confirmed ||
      confirmed.value !== action ||
      origin.pending ||
      (intent.current && intent.current.data.action !== action)
    )
      return;
    origin.pending = true;
    setPending(true);
    setError(null);
    try {
      const headers = authority ? authority.headers() : csrfHeaders();
      if (!headers || !rowCurrent(action)) return;
      const command = (intent.current ??= {
        data: {
          sessionId: session.id,
          revision: session.revision,
          idempotencyKey: key,
          action,
        },
        headers,
        send: finishProgressSession,
      });
      const result = await command.send({ data: command.data, headers: command.headers });
      if (!rowCurrent(action)) return;
      if (!result.ok) {
        setError(result.reason);
        if (result.reason !== 'unavailable') {
          intent.current = null;
          needsReview.current = true;
          rejectedAction.current = action;
          confirmation.current = { value: null, token: {} };
          setConfirming(null);
          setReviewed(false);
        }
        return;
      }
      if (result.session.id !== command.data.sessionId) {
        setError('unavailable');
        return;
      }
      intent.current = null;
      confirmation.current = { value: null, token: {} };
      if (
        sourcePage.state &&
        result.session.state !== sourcePage.state &&
        result.session.revision >= session.revision
      ) {
        onDeparture(result.session.state);
        return;
      }
      setSession((current) =>
        result.session.id === current.id && result.session.revision >= current.revision
          ? applyProgressSnapshot(current, result.session)
          : current,
      );
      setKey(crypto.randomUUID());
      setConfirming(null);
    } catch {
      if (rowCurrent(action)) setError('unavailable');
    } finally {
      if (rowCurrent(action)) {
        origin.pending = false;
        setPending(false);
      }
    }
  }
  async function reviewCurrentRow() {
    if (!reviewRow || !needsReview.current || reviewRequest.current || !rowCurrent() || !review.isCurrent()) return;
    const actionOrigin = rejectedAction.current === 'abandon' ? abandon : complete;
    const request = {};
    reviewRequest.current = request;
    setReviewing(true);
    const isCurrent = () =>
      reviewRequest.current === request &&
      rowCurrent() &&
      review.isCurrent() &&
      !actionOrigin.retired &&
      actionOrigin.validate();
    try {
      const fresh = await reviewRow(session.id);
      if (!isCurrent()) return;
      // A successful read can omit a session another device moved out of the current filter.
      if (!fresh && refreshWindow) {
        refreshWindow(false);
        return;
      }
      if (!fresh || fresh.id !== session.id || fresh.revision < session.revision) {
        setError('unavailable');
        return;
      }
      // Reading only replaces the displayed row. A new menu action and confirmation
      // capture a new command; the rejected command can never be rebased or replayed.
      needsReview.current = false;
      confirmation.current = { value: null, token: {} };
      setConfirming(null);
      setSession(fresh);
      setKey(crypto.randomUUID());
      setError(null);
      setReviewed(true);
    } catch {
      if (isCurrent()) setError('unavailable');
    } finally {
      if (isCurrent()) {
        reviewRequest.current = null;
        setReviewing(false);
      }
    }
  }
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const book = bookSessionSubject(session);
  const journal = book && readable && journalAllowed && session.allowedActions?.open.allowed !== false;
  const reading = useReadingAction({
    admitted: !!journal && listable && completable && !confirming && !pending && !reviewing && !needsReview.current,
    subject: book && { id: book.id, type: book.type, label: displayLibraryTitle(book.label, getLocale()).text },
    session,
    current: () => rowCurrent('complete') && !intent.current && !complete.pending && !abandon.pending,
    refresh: () => refreshWindow?.(false),
  });
  const entries: MenuEntry[] = [
    ...(readable && session.allowedActions?.edit.allowed === true
      ? [
          {
            type: 'link' as const,
            label: m.library_progress_discovery_edit(),
            href: `/${getLocale()}/library/progress/${encodeURIComponent(session.id)}`,
          },
        ]
      : []),
    ...(session.subject
      ? [
          {
            type: 'link' as const,
            label: m.library_menu_open(),
            href: subjectHref(
              {
                id: session.subject.id,
                label: displayLibraryTitle(session.subject.label, getLocale()).text,
              },
              getLocale(),
            ).href,
          },
        ]
      : []),
    ...(reading
      ? [
          {
            type: 'item' as const,
            label: m.reading_finish_dated(),
            onSelect: () => reading.start(menuTrigger.current),
          },
        ]
      : []),
    ...(session.state === 'active' && session.allowedActions?.complete.allowed !== false && completable
      ? [
          {
            type: 'item' as const,
            label: completionLabel(session),
            onSelect: () => confirm('complete'),
          },
        ]
      : []),
    ...(session.state === 'active' && session.allowedActions?.abandon.allowed !== false && abandonable
      ? [
          {
            type: 'item' as const,
            label: m.library_progress_abandon(),
            onSelect: () => confirm('abandon'),
          },
        ]
      : []),
  ];
  const title = session.subject
    ? displayLibraryTitle(session.subject.label, getLocale())
    : { text: m.library_subject_unavailable(), lang: undefined };
  const viewing =
    sourcePage.subjectId === session.subjectId &&
    session.subject?.type === 'schema:Movie' &&
    session.subject.id === session.subjectId;
  const returnedViewing = viewing && returnFocus && sourcePage.state === 'completed';
  const cut =
    viewing && session.versionSubject && session.versionSubject.id === session.versionSubjectId
      ? displayLibraryTitle(session.versionSubject.label, getLocale())
      : undefined;
  const record = viewing
    ? (cut ?? {
        text: session.versionSubjectId ? m.library_diary_film_unavailable() : m.library_diary_film_none(),
        lang: undefined,
      })
    : title;
  const started = viewing ? fullDateTime(session.startedAt, getLocale()) : '';
  const unmeasured =
    viewing &&
    session.mode === 'scalar_amount' &&
    session.amount === null &&
    session.total === null &&
    !session.measures?.length;
  const meaning =
    session.meaning === 'unknown'
      ? m.library_progress_discovery_meaning_unknown()
      : session.meaning === 'unavailable' || !session.unitLabel
        ? m.library_progress_index_reader_history_unavailable()
        : null;
  const restrictedActions = session.allowedActions
    ? (
        [
          [m.library_progress_discovery_action_open(), session.allowedActions.open],
          [m.library_progress_discovery_edit(), session.allowedActions.edit],
          [completionLabel(session), session.allowedActions.complete],
          [m.library_progress_abandon(), session.allowedActions.abandon],
        ] as const
      ).filter(([, action]) => !action.allowed)
    : [];
  return (
    <ContentItem
      data-progress-session-id={session.id}
      tabIndex={returnFocus ? -1 : undefined}
      title={record.text}
      {...(viewing && {
        primaryLinkLabel: [record.text, title.text, m.library_diary_recorded_start(), started].join(' · '),
      })}
      {...(record.lang ? { titleLang: record.lang } : {})}
      headingLevel={3}
      data-returned-viewing={returnedViewing ? '' : undefined}
      className={
        returnedViewing
          ? 'focus:outline-2 focus:outline-offset-2 focus:outline-ring'
          : 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      }
      {...(readable && session.allowedActions?.open.allowed !== false
        ? { href: `/${getLocale()}/library/progress/${encodeURIComponent(session.id)}` }
        : {})}
      visual={
        viewing ? null : (
          <div className="w-[72px] shrink-0 sm:w-24">
            <SubjectCover subject={session.subject} ratio={ratio} size="fill" />
          </div>
        )
      }
      metadata={
        viewing ? (
          <span>
            {m.library_diary_recorded_start()} · <time dateTime={session.startedAt}>{started}</time>
          </span>
        ) : (
          sessionIdentityMetadata(session)
        )
      }
      state={unmeasured ? null : <span className="text-sm font-medium">{stateLabel(session.state)}</span>}
      preview={
        <div className="space-y-2">
          <div className="pointer-events-none">
            <ProgressRow
              value={!session.unitLabel || progress.percent == null ? null : progress.percent / 100}
              label={
                unmeasured
                  ? stateLabel(session.state)
                  : session.mode === 'cursor_position' && session.position != null && session.locator
                    ? session.locator + ' · ' + progress.text
                    : progress.text
              }
              menu={
                <ListRowControl className="pointer-events-auto max-md:p-2.5 pointer-coarse:p-2.5">
                  <ResourceDetails
                    triggerRef={menuTrigger}
                    label={m.library_progress_details()}
                    className="text-sm"
                    renderMenu={(details, triggerRef) => (
                      <Menu
                        title={m.library_collection_actions()}
                        trigger={
                          <ContentActionTrigger
                            ref={triggerRef}
                            size="icon-xs"
                            aria-label={m.library_collection_actions()}
                            className="max-md:hitbox-[11px] pointer-coarse:hitbox-[11px]"
                          />
                        }
                        entries={[...entries, ...details]}
                      />
                    )}
                  >
                    <div className="mt-2 flex flex-col gap-2">
                      {unmeasured && meaning ? <p>{meaning}</p> : null}
                      {!session.unitLabel ? <p>{m.library_progress_unit_unspecified()}</p> : null}
                      <dl>
                        <dt>
                          {m.library_progress_mode()} / {m.library_progress_unit()}
                        </dt>
                        <dd>
                          <code className="break-all">
                            {session.mode} / {session.unit}
                          </code>
                        </dd>
                      </dl>
                    </div>
                    {restrictedActions.length ? (
                      <div className="mt-3">
                        <p className="font-medium">{m.library_progress_discovery_actions()}</p>
                        <ul className="mt-2 space-y-1">
                          {restrictedActions.map(([label, action]) => (
                            <li key={label}>
                              {label}:{' '}
                              {action.reason === 'session_not_active'
                                ? m.library_progress_discovery_action_not_active()
                                : m.library_progress_discovery_action_not_authorized()}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </ResourceDetails>
                </ListRowControl>
              }
            />
          </div>
          {reading?.dialog}
          {journal && session.state === 'completed' && session.allowedActions?.edit.allowed !== false ? (
            <ListRowControl className="w-fit">
              <SessionLink id={session.id} journal />
            </ListRowControl>
          ) : null}
          {viewing && readable && session.state === 'completed' ? (
            <CompareViewing row={session} label={[record.text, started].join(' · ')} />
          ) : null}
          {meaning && !unmeasured ? <p className="text-sm text-muted-foreground">{meaning}</p> : null}
          {confirming ? (
            <Exposure operation={confirming === 'abandon' ? 'progress_session.abandon' : 'progress_session.complete'}>
              <ListRowControl className="flex flex-wrap gap-2">
                <Button
                  className={book ? 'ui-control h-auto whitespace-normal' : 'ui-control'}
                  disabled={
                    pending ||
                    (!!authority &&
                      !authority.permits(
                        confirming === 'complete' ? 'progress_session.complete' : 'progress_session.abandon',
                        confirming === 'complete' ? completable : abandonable,
                      ))
                  }
                  onClick={() => void finish(confirming)}
                >
                  {confirming === 'complete'
                    ? completionLabel(session, true)
                    : m.library_progress_confirm_abandon()}
                </Button>
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={pending || !!intent.current}
                  onClick={() => {
                    if (confirmation.current === confirmed) confirm(null);
                  }}
                >
                  {m.library_progress_cancel()}
                </Button>
              </ListRowControl>
            </Exposure>
          ) : null}
          {error ? (
            <p role="alert" className="relative text-sm">
              {progressFailureMessage(error)}
            </p>
          ) : null}
          {needsReview.current ? (
            <ListRowControl>
              <Button
                className="ui-control"
                variant="outline"
                disabled={reviewing || !reviewRow || !review.isCurrent()}
                onClick={() => void reviewCurrentRow()}
              >
                {m.library_progress_finish_recovery_review()}
              </Button>
            </ListRowControl>
          ) : null}
          {reviewed ? <p role="status">{m.library_progress_finish_recovery_reviewed()}</p> : null}
        </div>
      }
    />
  );
}
