import { ListsStart, NewListLink } from '../collection-lists-start';
import { useSparseNavigation, type SparseTurn } from '../../../search/use-sparse-navigation';
import {
  shownDirectoryPages,
  skipDirectoryPage,
  collectionPosition,
  CollectionPageTrail,
  useCollectionPages,
  type PageLink,
} from './collection-page-trail';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { ResultEmptyState } from '../../../search/result-empty-state';
import {
  mineCollectionsTitleLimit,
  admitMineCollectionsAddress,
  type MineCollectionsAddressError,
} from './mine-collections-address';
import { MineCollectionsAddressRecovery } from './mine-collections-address-recovery';
import { Exposure, useOperation, useOperationAdmission } from '../../../kernel/exposure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { numberedPageClass, pageActionClass, PageNavigation } from '@rezics/ui/page-navigation';
import { EmptyState } from '@rezics/ui/empty-state';
import { rememberCollection, restoreCollection } from './mine-collections-return';
import { Link, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { PlusIcon, LibraryBig } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { personalRead } from '../../../session/reading-policy';
import { useSession } from '../../../session';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageHeading } from '../../../shell/page-heading';
import { CollectionSections } from '../../workspace/collection-sections';
import { LibraryWorkspace } from '../../workspace/panes';
import { ListToolbar } from '@rezics/ui/toolbar';
import { PinControl } from '../../workspace/pin-control';
import { matchesPinsOrigin, type LibraryPinsRead } from '../../workspace/pins-read';
import { useLibraryReadOrigin, type AcceptedPinsOrigin } from '../../workspace/pins-current';
import {
  MineCollectionsWindowsVisit,
  type MineCollectionsLayout,
  type MineCollectionsWindowAction,
  type MineCollectionsWindowsSnapshot,
} from './mine-collections-windows/visit';
import type { MineCollection, MineCollectionsPage } from './mine-collections';
import { ownedSavedQueries, SavedQueryDirectory } from './saved-query-directory';
import { MineCollectionsWorkspace } from './mine-collections-workspace';
import { readCollectionWindow, type CollectionWindow } from './mine-collections-window';
import { type MineCollectionsAddress, type MineCollectionsViewerPage } from './mine-collections-route';
import {
  CollectionBrowseList,
  distinguishCollections,
  CollectionViewPair,
  type CollectionBrowseLayout,
  type CollectionBrowseRecord,
} from './collection-browser';

const subscribe = () => () => {};
const emptyWindowsSnapshot: MineCollectionsWindowsSnapshot = {
  coordinates: [],
  current: null,
  movement: null,
  cursorReset: false,
  focusReady: false,
  revision: 0,
};
const getEmptyWindowsSnapshot = () => emptyWindowsSnapshot;

function matchesViewer(page: MineCollectionsViewerPage | undefined, subject: string, address: MineCollectionsAddress) {
  return (
    !address.addressError &&
    !page?.requested.addressError &&
    page?.sessionSubject === subject &&
    page.page.signedIn &&
    page.requested.title === address.title &&
    page.requested.cursor === address.cursor &&
    page.requested.layout === address.layout
  );
}

type Directory = '/collections/mine' | '/library/collections';
const DirectoryPath = createContext<Directory>('/library/collections');

/** Both products use the same prepared account, current window and departure lifetime. */
export function OwnedCollectionDirectory({ initial, path }: { initial: MineCollectionsViewerPage; path: Directory }) {
  // The current location changes before the active match's search while a loader is pending.
  const location = useLocation();
  const windows = useRef<MineCollectionsWindowsVisit | null>(null);
  if (!windows.current) windows.current = new MineCollectionsWindowsVisit();
  useEffect(() => windows.current!.attach(), []);
  if (location.pathname.replace(/\/$/, '') !== path) return null;
  const search = admitMineCollectionsAddress(location.search);
  return (
    <DirectoryPath.Provider value={path}>
      <MineCollectionsCurrentViewer
        initial={initial}
        windows={windows.current}
        locationKey={location.href}
        layout={search.layout}
        {...(search.title ? { title: search.title } : {})}
        {...(search.addressError ? { addressError: search.addressError } : {})}
        {...(search.cursor ? { cursor: search.cursor } : {})}
      />
    </DirectoryPath.Provider>
  );
}

/** The default private route observes the browser viewer independently of retained loader data. */
export function MineCollectionsCurrentViewer({
  initial,
  title = '',
  layout = 'rows',
  cursor,
  addressError,
  windows,
  locationKey,
}: {
  initial: MineCollectionsViewerPage;
  addressError?: MineCollectionsAddressError;
  title?: string;
  layout?: CollectionBrowseLayout;
  cursor?: string;
  windows?: MineCollectionsWindowsVisit;
  locationKey?: string;
}) {
  const path = useContext(DirectoryPath);
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = useSession();
  const canList = useOperation('collection.list');
  const canListPins = useOperation('library_pin.list');
  const subject = hydrated ? (session.state === 'signed-in' ? session.subject : null) : initial.sessionSubject;
  const admitted = !hydrated || canList;
  const pinsAdmitted = !hydrated || canListPins;
  const admittedAddress = admitMineCollectionsAddress({ cursor, layout, title, addressError });
  const address: MineCollectionsAddress = { ...admittedAddress, cursor: admittedAddress.cursor ?? null };
  const locale = getLocale();
  const origin = useLibraryReadOrigin(JSON.stringify([address, locale]), initial.sessionSubject);
  const [mountedOrigin, setMountedOrigin] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (origin.mounted()) setMountedOrigin(origin.lifetime);
  }, [origin.lifetime]);
  const originMounted = mountedOrigin === origin.lifetime && origin.mounted();
  const authorityKey = admittedAddress.addressError
    ? null
    : mineCollectionsWindowAuthority(origin, locale, address.title);
  const sparseTurn = useMemo<SparseTurn>(() => ({}), [path, authorityKey, address.layout]);
  useLayoutEffect(() => {
    windows?.observe(authorityKey, address.cursor, address.layout, locationKey);
  }, [windows, authorityKey, address.cursor, address.layout, locationKey]);
  const key = JSON.stringify([subject, admitted, pinsAdmitted, address, locale, origin.lifetime]);
  const [lifetime, setLifetime] = useState({ key, generation: 0, seed: true });
  if (lifetime.key !== key) setLifetime({ key, generation: lifetime.generation + 1, seed: false });

  if (admittedAddress.addressError) return <MineCollectionsAddressRecovery path={path} address={admittedAddress} />;

  if (!subject || (!admitted && !pinsAdmitted)) {
    const page: MineCollectionsPage = {
      signedIn: hydrated ? session.state !== 'signed-out' : initial.page.signedIn,
      state: session.state === 'unknown' ? 'preparing' : subject && !admitted ? 'denied' : 'unavailable',
      collections: [],
      next: null,
    };
    return (
      <MineCollectionsPageView page={page} pins={{ state: 'closed' }} layout={layout} {...(cursor ? { cursor } : {})} />
    );
  }
  return (
    <MineCollectionsViewerRead
      key={lifetime.generation}
      subject={subject}
      address={address}
      locale={locale}
      hydrated={hydrated}
      pinsAdmitted={pinsAdmitted}
      collectionsAdmitted={admitted}
      origin={origin}
      originMounted={originMounted}
      initial={initial}
      seed={lifetime.seed}
      {...(windows ? { windows } : {})}
      authorityKey={authorityKey}
      sparseTurn={sparseTurn}
    />
  );
}

function mineCollectionsWindowAuthority(
  origin: ReturnType<typeof useLibraryReadOrigin>,
  locale: string,
  title?: string,
): string | null {
  const current = origin.workspaceAdmission.read();
  const observation = current.observation;
  if (
    !origin.hydrated ||
    !origin.subject ||
    !observation ||
    observation.subject !== origin.subject ||
    current.allowed[1] !== true
  )
    return null;
  return JSON.stringify([
    origin.subject,
    current.viewer,
    observation.id,
    current.episodes[1],
    current.dispatch[1],
    current.allowed[1],
    locale,
    title,
  ]);
}

function MineCollectionsViewerRead({
  subject,
  address,
  locale,
  hydrated,
  pinsAdmitted,
  collectionsAdmitted,
  origin,
  originMounted,
  initial,
  seed,
  windows,
  authorityKey,
  sparseTurn,
}: {
  subject: string;
  address: MineCollectionsAddress;
  locale: string;
  hydrated: boolean;
  pinsAdmitted: boolean;
  collectionsAdmitted: boolean;
  origin: ReturnType<typeof useLibraryReadOrigin>;
  originMounted: boolean;
  initial: MineCollectionsViewerPage;
  seed: boolean;
  windows?: MineCollectionsWindowsVisit;
  authorityKey: string | null;
  sparseTurn: SparseTurn;
}) {
  // A retired admission/address cannot reuse a previous lifetime's private cache, including ABA returns.
  const [lifetime] = useState(() => crypto.randomUUID());
  const [initialData] = useState(() => (seed && matchesViewer(initial, subject, address) ? initial : undefined));
  const queryKey = [
    'mine-collections-current-viewer',
    subject,
    locale,
    address.cursor,
    address.layout,
    address.title,
    lifetime,
  ];
  const client = useQueryClient();
  const query = useQuery<CollectionWindow>({
    ...personalRead,
    queryKey,
    enabled: hydrated && personalRead.enabled,
    queryFn: async ({ signal }) => {
      if (!origin.mounted() || !origin.isCurrent()) throw new Error('Retired My Collections read');
      const result = await readCollectionWindow(
        admitMineCollectionsAddress({
          ...address,
          cursor: address.cursor ?? undefined,
        }),
        signal,
        client.getQueryData<CollectionWindow>(queryKey),
      );
      if (!origin.mounted() || !origin.isCurrent() || !matchesViewer(result, subject, address))
        throw new Error('Unaccepted My Collections read');
      return result;
    },
    initialData,
    gcTime: 0,
    retry: false,
    refetchInterval: ({ state }) =>
      state.status === 'success' && state.data?.preparation && state.data.page.state === 'preparing' ? 200 : false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // Router invalidation (including a completed pin command) refreshes this lifetime's
  // actual read. A retained loader response never becomes a fallback for a replacement.
  const previousLoader = useRef(initial);
  useEffect(() => {
    if (previousLoader.current === initial) return;
    previousLoader.current = initial;
    void query.refetch();
  }, [initial, query.refetch]);
  const accepted =
    !query.isError && origin.isCurrent() && matchesViewer(query.data, subject, address) ? query.data : undefined;
  // The initial envelope is itself the parent's same-prepared viewer/address authority.
  // Older pure fixtures omit nested provenance; a supplied conflicting provenance always fails closed.
  const pins =
    accepted &&
    pinsAdmitted &&
    origin.pinsCurrent() &&
    (!accepted.pins.origin || matchesPinsOrigin(accepted.pins.origin, subject, 100))
      ? accepted.pins
      : { state: 'closed' as const };
  const current = useRef(false);
  current.current = !!accepted && pins.state === 'loaded';
  const admittedCollections =
    !!accepted &&
    collectionsAdmitted &&
    originMounted &&
    origin.mounted() &&
    origin.isCurrent() &&
    origin.collectionsCurrent() &&
    accepted.page.signedIn &&
    (!accepted.page.state || accepted.page.state === 'loaded');
  const path = useContext(DirectoryPath);
  const router = useRouter();
  const navigate = useNavigate();
  const [stay, setStay] = useState(false);
  const scope = JSON.stringify([path, authorityKey, address.layout]);
  const shown = shownDirectoryPages(router, scope);
  const movement = windows?.getSnapshot().movement;
  const cursor = address.cursor ?? null;
  // Library displays both kinds. My lists alone can have a window of only built-ins and saved rules.
  const sparse = useSparseNavigation({
    turn: sparseTurn,
    cursor,
    prior: shown,
    next:
      path === '/collections/mine' &&
      windows &&
      authorityKey &&
      !stay &&
      admittedCollections &&
      accepted &&
      !accepted.page.cursorReset &&
      movement?.action !== 'previous' &&
      !shown.includes(cursor) &&
      !accepted.page.collections.some(manualList)
        ? accepted.page.next
        : null,
    replace: (target) => {
      if (!windows || !authorityKey || !origin.mounted() || !origin.isCurrent() || !origin.collectionsCurrent()) return;
      if (
        document.activeElement?.closest('input,textarea,[contenteditable=true],[role=dialog]') ||
        !windows.skipEmpty(authorityKey, cursor, target)
      ) {
        setStay(true);
        return;
      }
      skipDirectoryPage(router, scope, cursor, target);
      void navigate({
        to: path,
        search: { layout: address.layout, ...(address.title ? { title: address.title } : {}), cursor: target },
        replace: true,
        resetScroll: false,
      });
    },
  });
  const preparingWindow = sparse.pending || (!!accepted?.preparation && accepted.page.state === 'preparing');
  useEffect(() => {
    if (!windows || !authorityKey || preparingWindow) return;
    if (admittedCollections && accepted && !sparse.cycle) {
      windows.accept(authorityKey, address.cursor ?? null, accepted.page.cursorReset === true);
      return;
    }
    if (
      origin.mounted() &&
      origin.collectionsCurrent() &&
      (query.isError || sparse.cycle || (!!accepted && accepted.page.state !== 'loaded'))
    )
      windows.failMovement(authorityKey, address.cursor ?? null);
  }, [
    windows,
    authorityKey,
    preparingWindow,
    sparse.cycle,
    admittedCollections,
    accepted,
    address.cursor,
    query.isError,
    query.data,
  ]);
  const pinsOrigin: AcceptedPinsOrigin = {
    lifetime: origin.pins,
    isCurrent: () => current.current && origin.pinsCurrent(),
    queryKey,
  };
  const admittedCursor = accepted?.page.cursorReset ? null : (address.cursor ?? null);
  return (
    <MineCollectionsPageView
      page={
        sparse.pending || sparse.cycle
          ? { signedIn: true, state: sparse.cycle ? 'unavailable' : 'preparing', collections: [], next: null }
          : accepted && collectionsAdmitted && origin.collectionsCurrent()
            ? accepted.page
            : {
                signedIn: true,
                state: !collectionsAdmitted ? 'denied' : query.isError || query.data ? 'unavailable' : 'preparing',
                collections: [],
                next: null,
              }
      }
      preparingWindow={preparingWindow}
      pins={pins}
      pinsOrigin={pinsOrigin}
      title={address.title ?? ''}
      layout={address.layout}
      viewerId={subject}
      {...(windows ? { windows } : {})}
      windowAuthorityKey={authorityKey}
      windowCurrent={() => !!admittedCollections && origin.collectionsCurrent() && origin.isCurrent()}
      onMove={(action, target, element) => {
        if (!windows || !authorityKey || !admittedCollections || !origin.collectionsCurrent() || !origin.isCurrent())
          return false;
        return windows.beginMovement(authorityKey, action, admittedCursor, target, element);
      }}
      onLayoutChange={(nextLayout, source) => {
        const currentCursor = accepted?.page.cursorReset ? null : (address.cursor ?? null);
        if (windows && authorityKey && admittedCollections)
          windows.beginLayoutChange(authorityKey, currentCursor, nextLayout, source);
      }}
      onRetry={(element) => {
        if (windows && authorityKey) windows.retryMovement(authorityKey, address.cursor ?? null, element);
        void query.refetch();
      }}
      {...(address.cursor ? { cursor: address.cursor } : {})}
    />
  );
}

function manualList(row: MineCollection) {
  return !row.builtinKind && row.membershipKind !== 'dynamic';
}

function browseRecords(
  collections: readonly MineCollection[],
  directory: string,
  viewerId?: string | null,
): CollectionBrowseRecord[] {
  const savedQueryIds = new Set(viewerId ? ownedSavedQueries(collections, viewerId).map(({ id }) => id) : []);
  return collections
    .filter(({ id }) => !savedQueryIds.has(id))
    .map((collection) => ({
      ...collection,
      preview: collection.preview ?? { state: 'unavailable' },
      returnTo: directory,
    }));
}

export function MineCollectionsPageView({
  page,
  preparingWindow = false,
  pins,
  pinsOrigin,
  title = '',
  layout = 'rows',
  cursor,
  viewerId,
  windows,
  windowAuthorityKey,
  windowCurrent,
  onMove,
  onLayoutChange,
  onRetry,
}: {
  page: MineCollectionsPage;
  preparingWindow?: boolean;
  pins: LibraryPinsRead;
  pinsOrigin?: AcceptedPinsOrigin;
  title?: string;
  layout?: CollectionBrowseLayout;
  cursor?: string;
  viewerId?: string | null;
  windows?: MineCollectionsWindowsVisit;
  windowAuthorityKey?: string | null;
  windowCurrent?: () => boolean;
  onMove?: (action: MineCollectionsWindowAction, target: string | null, element: HTMLElement) => boolean;
  onLayoutChange?: (layout: CollectionBrowseLayout, source?: HTMLElement) => void;
  onRetry?: (element: HTMLElement) => void;
}) {
  const path = useContext(DirectoryPath);
  const lists = path === '/collections/mine';
  const navigate = useNavigate();
  const router = useRouter();
  const savedQueryCapability = useOperationAdmission('collection.create');
  const canCreate = savedQueryCapability === 'available';
  const canReadLibrary = useOperation('library_entry.list');
  const canEditRules = useOperation('collection.update');
  const loaded = page.signedIn && (!page.state || page.state === 'loaded');
  const requestedAddress = admitMineCollectionsAddress({ cursor, layout, addressError: page.invalidAddress });
  const requestedCursor = requestedAddress.cursor;
  const currentCursor = page.cursorReset ? undefined : requestedCursor;
  const criteria = title ? { title } : {};
  const label = m.library_collections_search();
  const preset = useMemo(() => {
    if (!page.signedIn || page.state === 'denied' || page.invalidAddress) return null;
    return {
      list: {
        label,
        scopeLabel: lists ? m.collection_lists_mine() : m.library_collections_heading(),
        placeholder: m.library_collections_prefix(),
        query: title,
        maxLength: mineCollectionsTitleLimit,
        onSubmit(value: string) {
          void navigate({ to: path, search: { layout, ...(value ? { title: value } : {}) } });
        },
      },
    };
  }, [page.signedIn, page.state, page.invalidAddress, label, title, layout, navigate, path, lists]);
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const search = new URLSearchParams({ layout, ...criteria, ...(currentCursor ? { cursor: currentCursor } : {}) });
  const currentHref = `/${getLocale()}${path}?${search}`;
  // Never put a private title search or a search-bound cursor on a work or list address.
  const returnHref = lists && title ? `/${getLocale()}${path}` : currentHref;
  const creationReturn = loaded && !title && (currentCursor || layout !== 'rows') ? returnHref : undefined;
  const exploreHref = `/${getLocale()}${canReadLibrary ? '/library' : '/search'}`;
  const exploreLabel = canReadLibrary ? m.library_heading() : m.search_heading();
  const directoryRef = useRef<HTMLElement>(null);
  const setLayout = (next: CollectionBrowseLayout) => {
    const source = directoryRef.current?.querySelector<HTMLElement>('[data-slot="view-pair"] button:focus');
    onLayoutChange?.(next, source ?? undefined);
    void navigate({
      to: path,
      search: { ...criteria, ...(currentCursor ? { cursor: currentCursor } : {}), layout: next },
      resetScroll: false,
    });
  };
  const windowSnapshot = useSyncExternalStore(
    windows?.subscribe ?? subscribe,
    windows?.getSnapshot ?? getEmptyWindowsSnapshot,
    getEmptyWindowsSnapshot,
  );
  const collectionRegion = useRef<HTMLDivElement>(null);
  const pendingViewFocus = useRef(false);
  useEffect(() => {
    const directory = directoryRef.current;
    if (!directory || !windows || !windowAuthorityKey) return;
    // This reader remounts on an address change. Keep focus in the directory while it prepares,
    // then return to the active view or recovery action only if the user has stayed here.
    const retained = pendingViewFocus.current && document.activeElement === directory;
    pendingViewFocus.current = false;
    if (!retained && !windows.consumeLayoutFocus(windowAuthorityKey, requestedCursor ?? null, layout)) return;
    if (preparingWindow || page.state === 'preparing') {
      pendingViewFocus.current = true;
      directory.focus({ preventScroll: true });
      return;
    }
    const action = directory.querySelector<HTMLElement>(
      loaded ? '[data-slot="view-pair"] button[aria-pressed="true"]' : '[data-collections-state] :is(button,a)',
    );
    (action ?? collectionRegion.current ?? directory).focus({ preventScroll: true });
  }, [windows, windowAuthorityKey, requestedCursor, layout, loaded, preparingWindow, page.state]);
  useEffect(() => {
    if (loaded && viewerId && collectionRegion.current && windowCurrent?.()) {
      restoreCollection(router, collectionRegion.current, viewerId, currentHref);
    }
  }, [loaded, viewerId, currentHref, router, windowCurrent]);
  const currentCoordinate = currentCursor ?? null;
  const hasCurrentCoordinate =
    windowSnapshot.current === currentCoordinate && windowSnapshot.coordinates.at(-1) === currentCoordinate;
  const trail = useCollectionPages({
    scope: JSON.stringify([path, windowAuthorityKey, layout]),
    current: currentCoordinate,
    next: page.next,
    mine: true,
    ready: loaded && !!windowAuthorityKey && !!windowCurrent?.(),
    reset: !!page.cursorReset,
  });
  const pageSearch = (target: string | null) => ({ ...criteria, layout, ...(target ? { cursor: target } : {}) });
  function admitPage(target: string | null, trigger: HTMLElement) {
    const action =
      target === null
        ? 'first'
        : target === page.next
          ? 'next'
          : hasCurrentCoordinate && windowSnapshot.coordinates.at(-2) === target
            ? 'previous'
            : 'jump';
    return !onMove || onMove(action, target, trigger);
  }
  function jump(target: string | null, trigger: HTMLButtonElement) {
    if (admitPage(target, trigger)) void navigate({ to: path, search: pageSearch(target) });
  }
  const pageLink: PageLink = (target, label, content, rel) => (
    <Link
      to={path}
      activeOptions={{ exact: true }}
      aria-label={label}
      rel={rel}
      search={pageSearch(target)}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          (event.button !== 0 && event.detail !== 0) ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        if (!admitPage(target, event.currentTarget)) event.preventDefault();
      }}
      className={cn(pageActionClass, numberedPageClass)}
    >
      {content}
    </Link>
  );
  const paged = loaded && !!(currentCursor || trail.next);
  useEffect(() => {
    if (!loaded || !windows || !windowAuthorityKey || !windowSnapshot.focusReady) return;
    if (!windowCurrent?.()) {
      windows.cancelMovementFocus(windowAuthorityKey);
      return;
    }
    if (windows.consumeFocus(windowAuthorityKey))
      (collectionPosition(trail.positionRef.current) ?? collectionRegion.current)?.focus();
  }, [loaded, windows, windowAuthorityKey, windowSnapshot.focusReady, windowCurrent, trail.positionRef]);
  // Native order and cursors belong to the whole account window. A sparse window can still continue.
  const matches = lists ? page.collections.filter(manualList) : page.collections;
  const navigationCollections = loaded ? (page.navigationCollections ?? matches) : [];
  const { collections, comparisons, pinLabels } = distinguishCollections(
    loaded ? browseRecords(matches, returnHref, viewerId) : [],
    navigationCollections,
    pins,
  );
  const firstPageEmpty = loaded && !title && !matches.length && !currentCursor && !page.next;
  const createAction =
    !lists && loaded && canCreate ? (
      <a
        href={`/${getLocale()}/collections/new`}
        title={m.library_collection_new()}
        className={buttonVariants({ className: 'ui-control max-md:ml-auto max-md:size-11 max-md:p-0' })}
      >
        <PlusIcon aria-hidden="true" />
        <span className="max-md:sr-only">{m.library_collection_new()}</span>
      </a>
    ) : null;
  if (requestedAddress.addressError) return <MineCollectionsAddressRecovery path={path} address={requestedAddress} />;
  const directory = (
    <section
      ref={directoryRef}
      tabIndex={-1}
      aria-labelledby="mine-collections-directory-heading"
      className="min-w-0 space-y-4"
      data-current-directory
    >
      {lists ? (
        <>
          <ListsStart mine firstList={firstPageEmpty} returnTo={creationReturn} />
          {loaded && !firstPageEmpty ? (
            <ListToolbar
              label={m.collection_lists_mine()}
              className="border-y py-1"
              scope={
                <a
                  href={`/${getLocale()}/library/collections`}
                  className={buttonVariants({ variant: 'link', className: 'ui-control px-0' })}
                >
                  <LibraryBig aria-hidden />
                  {m.library_all_collections()}
                </a>
              }
              view={<CollectionViewPair layout={layout} onLayoutChange={setLayout} />}
            />
          ) : null}
        </>
      ) : (
        <ListToolbar
          label={m.library_collections_heading()}
          scope={
            <PageHeading id="mine-collections-directory-heading" className="text-lg sm:text-xl">
              <Link to={path} search={{ layout }} className="hover:underline">
                {m.library_collections_heading()}
              </Link>
            </PageHeading>
          }
          fields={
            loaded && page.collections.length ? (
              <Exposure operation="library_label.list">
                <Link to="/library/labels" className={buttonVariants({ variant: 'ghost' })}>
                  {m.library_labels_heading()}
                </Link>
              </Exposure>
            ) : null
          }
          view={loaded && !firstPageEmpty ? <CollectionViewPair layout={layout} onLayoutChange={setLayout} /> : null}
          actions={firstPageEmpty ? null : createAction}
        />
      )}
      {preset && !inHeader ? (
        <form
          role="search"
          aria-label={label}
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            preset.list.onSubmit(String(new FormData(event.currentTarget).get('title') ?? '').trim());
          }}
        >
          <Input
            key={title}
            type="search"
            name="title"
            autoComplete="off"
            aria-label={label}
            placeholder={label}
            defaultValue={title}
            maxLength={mineCollectionsTitleLimit}
          />
          <Button type="submit">{m.search_submit()}</Button>
        </form>
      ) : null}
      {page.signedIn && (page.cursorReset || windowSnapshot.cursorReset) ? (
        <p role="status">{m.library_collections_cursor_reset()}</p>
      ) : null}
      {!page.signedIn ? (
        <EmptyState
          title={m.library_sign_in()}
          actions={
            <a
              href={`/auth/sign-in?return_to=${encodeURIComponent(currentHref)}`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m.account_sign_in()}
            </a>
          }
        />
      ) : preparingWindow ? (
        <p role="status" data-collection-preparation>
          {m.library_navigation_loading()}
        </p>
      ) : !loaded ? (
        <div data-collections-state={page.state}>
          <EmptyState
            title={
              page.state === 'preparing'
                ? m.library_collections_preparing()
                : page.state === 'denied'
                  ? m.library_collections_denied()
                  : page.state === 'error'
                    ? m.library_collections_read_failed()
                    : m.library_collections_unavailable()
            }
            role={page.state === 'error' || page.state === 'unavailable' ? 'alert' : 'status'}
            tone={page.state === 'preparing' ? 'default' : 'attention'}
            actions={
              page.state === 'denied' ? (
                lists ? null : (
                  <a href={exploreHref} className={buttonVariants({ variant: 'outline' })}>
                    {exploreLabel}
                  </a>
                )
              ) : onRetry ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  onClick={(event) => onRetry(event.currentTarget)}
                >
                  {m.library_collections_retry()}
                </Button>
              ) : (
                <a href={currentHref} className={buttonVariants({ variant: 'outline' })}>
                  {m.library_collections_retry()}
                </a>
              )
            }
          />
        </div>
      ) : (
        <div
          ref={collectionRegion}
          role="group"
          aria-label={lists ? m.collection_lists_mine() : m.library_collections_heading()}
          tabIndex={-1}
          className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-3 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          data-collections-list-region
        >
          {paged ? (
            <Exposure operation="collection.list">
              <CollectionPageTrail trail={trail} link={pageLink} jump={jump} />
            </Exposure>
          ) : null}
          {title && matches.length ? (
            <p role="status" className="text-sm wrap-anywhere text-muted-foreground">
              {m.library_collections_matches({ title, count: matches.length })}
            </p>
          ) : null}
          {collections.length ? (
            <CollectionBrowseList
              collections={collections}
              layout={layout}
              menuFor={(collection: CollectionBrowseRecord) => (
                <PinControl
                  collectionId={collection.id}
                  target={pinLabels.get(collection.id)}
                  pins={pins}
                  mode="collection"
                  origin={pinsOrigin}
                />
              )}
            />
          ) : matches.length ? null : title && !currentCursor && !page.next ? (
            <ResultEmptyState
              locale={getLocale()}
              headingLevel={2}
              title={<span className="wrap-anywhere">{m.library_collections_no_prefix({ title })}</span>}
              actions={
                <Link to={path} search={{ layout }} className={buttonVariants({ variant: 'outline' })}>
                  {m.header_search_clear()}
                </Link>
              }
            />
          ) : firstPageEmpty ? (
            <EmptyState
              title={lists && canCreate ? m.collection_lists_empty() : m.library_collections_empty()}
              role="status"
              description={
                canCreate
                  ? lists
                    ? m.collection_lists_start()
                    : m.library_collections_start()
                  : m.library_collections_start_unavailable()
              }
              actions={lists && canCreate ? <NewListLink returnTo={creationReturn} /> : createAction}
            />
          ) : (
            <ResultEmptyState
              locale={getLocale()}
              headingLevel={2}
              title={lists ? m.collection_lists_page_empty() : m.library_collections_page_empty()}
            />
          )}
          {!lists && viewerId && (!title || ownedSavedQueries(matches, viewerId).length > 0) ? (
            <SavedQueryDirectory
              collections={matches}
              capability={savedQueryCapability}
              viewerId={viewerId}
              canEditRules={canEditRules}
              currentHref={currentHref}
            />
          ) : null}
        </div>
      )}
      {paged ? (
        <Exposure operation="collection.list">
          <PageNavigation
            aria-label={lists ? m.collection_lists_mine() : m.library_collections_heading()}
            className="gap-0 border-t border-border pt-3"
          >
            <CollectionPageTrail trail={trail} link={pageLink} jump={jump} footer />
          </PageNavigation>
        </Exposure>
      ) : null}
    </section>
  );
  return (
    <LibraryWorkspace
      header={
        !lists && page.signedIn ? (
          <CollectionSections
            directoryHref={title || currentCursor || layout !== 'rows' ? currentHref : undefined}
            pins={pins}
            collections={navigationCollections}
            comparisons={comparisons}
            collectionsState={page.state ?? 'loaded'}
            showCollectionsNotice={false}
          />
        ) : null
      }
    >
      <MineCollectionsWorkspace
        directory={directory}
        pins={pins}
        pinLabels={pinLabels}
        pinsOrigin={pinsOrigin}
        signedIn={page.signedIn}
        returnTo={loaded && viewerId ? returnHref : undefined}
        onVisit={(event) => {
          if (viewerId && windowCurrent?.()) rememberCollection(router, event, viewerId, currentHref, returnHref);
        }}
      />
    </LibraryWorkspace>
  );
}
