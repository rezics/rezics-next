import { Input } from '@rezics/ui/shadcn/input';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { ResultEmptyState } from '../search/result-empty-state';
import {
  mineCollectionsTitleLimit,
  admitMineCollectionsAddress,
  type MineCollectionsAddressError,
} from './mine-collections-address';
import { MineCollectionsAddressRecovery } from './mine-collections-address-recovery';
import { Exposure, useOperation, useOperationAdmission } from '../kernel/exposure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EmptyState } from '@rezics/ui/empty-state';
import { rememberCollection, restoreCollection } from './mine-collections-return';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { personalRead } from '../session/reading-policy';
import { useSession } from '../session';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { CurrentLibraryNavigation } from './library-nav';
import { PinControl } from './pin-control';
import { matchesPinsOrigin, type LibraryPinsRead } from './pins-read';
import { useLibraryReadOrigin, type AcceptedPinsOrigin } from './pins-current';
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
  collectionActionTarget,
  distinguishCollections,
  CollectionLayoutSelect,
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
  const authorityKey = admittedAddress.addressError ? null : mineCollectionsWindowAuthority(origin, locale);
  useLayoutEffect(() => {
    windows?.observe(authorityKey, address.cursor, address.layout, locationKey);
  }, [windows, authorityKey, address.cursor, address.layout, locationKey]);
  const key = JSON.stringify([subject, admitted, pinsAdmitted, address, locale, origin.lifetime]);
  const [lifetime, setLifetime] = useState({ key, generation: 0, seed: true });
  if (lifetime.key !== key) setLifetime({ key, generation: lifetime.generation + 1, seed: false });

  if (admittedAddress.addressError) return <MineCollectionsAddressRecovery address={admittedAddress} />;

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
    />
  );
}

function mineCollectionsWindowAuthority(
  origin: ReturnType<typeof useLibraryReadOrigin>,
  locale: string,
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
  const preparingWindow = !!accepted?.preparation && accepted.page.state === 'preparing';
  const admittedCollections =
    !!accepted &&
    collectionsAdmitted &&
    originMounted &&
    origin.mounted() &&
    origin.isCurrent() &&
    origin.collectionsCurrent() &&
    accepted.page.signedIn &&
    (!accepted.page.state || accepted.page.state === 'loaded');
  useEffect(() => {
    if (!windows || !authorityKey || preparingWindow) return;
    if (admittedCollections && accepted) {
      windows.accept(authorityKey, address.cursor ?? null, accepted.page.cursorReset === true);
      return;
    }
    if (
      origin.mounted() &&
      origin.collectionsCurrent() &&
      (query.isError || (!!accepted && accepted.page.state !== 'loaded'))
    )
      windows.failMovement(authorityKey, address.cursor ?? null);
  }, [
    windows,
    authorityKey,
    preparingWindow,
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
        accepted && collectionsAdmitted && origin.collectionsCurrent()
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
      onLayoutChange={(nextLayout) => {
        const currentCursor = accepted?.page.cursorReset ? null : (address.cursor ?? null);
        if (windows && authorityKey && admittedCollections)
          windows.beginLayoutChange(authorityKey, currentCursor, nextLayout);
      }}
      onRetry={(element) => {
        if (windows && authorityKey) windows.retryMovement(authorityKey, address.cursor ?? null, element);
        void query.refetch();
      }}
      {...(address.cursor ? { cursor: address.cursor } : {})}
    />
  );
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
      ...(collection.builtinKind || collection.membershipKind === 'dynamic' ? {} : { returnTo: directory }),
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
  onLayoutChange?: (layout: CollectionBrowseLayout) => void;
  onRetry?: (element: HTMLElement) => void;
}) {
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
        scopeLabel: m.library_collections_heading(),
        placeholder: m.library_collections_prefix(),
        query: title,
        maxLength: mineCollectionsTitleLimit,
        onSubmit(value: string) {
          void navigate({ to: '/library/collections', search: { layout, ...(value ? { title: value } : {}) } });
        },
      },
    };
  }, [page.signedIn, page.state, page.invalidAddress, label, title, layout, navigate]);
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const search = new URLSearchParams({ layout, ...criteria, ...(currentCursor ? { cursor: currentCursor } : {}) });
  const currentHref = `/${getLocale()}/library/collections?${search}`;
  const exploreHref = `/${getLocale()}${canReadLibrary ? '/library' : '/search'}`;
  const exploreLabel = canReadLibrary ? m.library_heading() : m.search_heading();
  const setLayout = (next: CollectionBrowseLayout) => {
    onLayoutChange?.(next);
    void navigate({
      to: '/library/collections',
      search: { ...criteria, ...(currentCursor ? { cursor: currentCursor } : {}), layout: next },
    });
  };
  const windowSnapshot = useSyncExternalStore(
    windows?.subscribe ?? subscribe,
    windows?.getSnapshot ?? getEmptyWindowsSnapshot,
    getEmptyWindowsSnapshot,
  );
  const collectionRegion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (loaded && viewerId && collectionRegion.current && windowCurrent?.()) {
      restoreCollection(router, collectionRegion.current, viewerId, currentHref);
    }
  }, [loaded, viewerId, currentHref, router, windowCurrent]);
  const currentCoordinate = currentCursor ?? null;
  const hasCurrentCoordinate =
    windowSnapshot.current === currentCoordinate && windowSnapshot.coordinates.at(-1) === currentCoordinate;
  const canPrevious =
    loaded && !!windows && !!windowAuthorityKey && hasCurrentCoordinate && windowSnapshot.coordinates.length > 1;
  const canFirst = loaded && currentCursor !== undefined;
  useEffect(() => {
    if (!loaded || !windows || !windowAuthorityKey || !windowSnapshot.focusReady) return;
    if (!windowCurrent?.()) {
      windows.cancelMovementFocus(windowAuthorityKey);
      return;
    }
    if (windows.consumeFocus(windowAuthorityKey)) collectionRegion.current?.focus();
  }, [loaded, windows, windowAuthorityKey, windowSnapshot.focusReady, windowCurrent]);
  const matches = page.collections;
  const collections = loaded ? distinguishCollections(browseRecords(matches, currentHref, viewerId)) : [];
  const navigationCollections = page.navigationCollections ?? page.collections;
  const firstPageEmpty = loaded && !title && !page.collections.length && !currentCursor && !page.next;
  const createAction =
    loaded && canCreate ? (
      <a
        href={`/${getLocale()}/collections/new`}
        title={m.library_collection_new()}
        className={buttonVariants({ className: 'ui-control max-md:ml-auto max-md:size-11 max-md:p-0' })}
      >
        <PlusIcon aria-hidden="true" />
        <span className="max-md:sr-only">{m.library_collection_new()}</span>
      </a>
    ) : null;
  if (requestedAddress.addressError) return <MineCollectionsAddressRecovery address={requestedAddress} />;
  const directory = (
    <section aria-labelledby="mine-collections-directory-heading" className="min-w-0 space-y-4" data-current-directory>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div id="mine-collections-directory-heading" className="min-w-0">
          <PageHeading>
            <Link to="/library/collections" search={{ layout }} className="hover:underline">
              {m.library_collections_heading()}
            </Link>
          </PageHeading>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-md:w-full">
          {page.signedIn ? (
            <CurrentLibraryNavigation
              current="collections"
              currentHref={title || currentCursor || layout !== 'rows' ? currentHref : undefined}
              pins={pins}
              collections={loaded ? navigationCollections : []}
              collectionsState={page.state ?? 'loaded'}
              showCollectionsNotice={false}
            />
          ) : null}
          {loaded && page.collections.length ? (
            <Exposure operation="library_label.list">
              <Link to="/library/labels" className={buttonVariants({ variant: 'ghost' })}>
                {m.library_labels_heading()}
              </Link>
            </Exposure>
          ) : null}
          {loaded && !firstPageEmpty ? <CollectionLayoutSelect layout={layout} onLayoutChange={setLayout} /> : null}
          {firstPageEmpty ? null : createAction}
        </div>
      </header>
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
                <a href={exploreHref} className={buttonVariants({ variant: 'outline' })}>
                  {exploreLabel}
                </a>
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
          role="region"
          aria-label={m.library_collections_heading()}
          tabIndex={-1}
          className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-6 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          data-collections-list-region
        >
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
                  target={collectionActionTarget(collection)}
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
                <Link to="/library/collections" search={{ layout }} className={buttonVariants({ variant: 'outline' })}>
                  {m.header_search_clear()}
                </Link>
              }
            />
          ) : firstPageEmpty ? (
            <EmptyState
              title={m.library_collections_empty()}
              role="status"
              description={canCreate ? m.library_collections_start() : m.library_collections_start_unavailable()}
              actions={createAction}
            />
          ) : (
            <ResultEmptyState locale={getLocale()} headingLevel={2} title={m.library_collections_page_empty()} />
          )}
          {viewerId && (!title || ownedSavedQueries(matches, viewerId).length > 0) ? (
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
      {loaded && (canPrevious || canFirst || page.next) ? (
        <Exposure operation="collection.list">
          <nav aria-label={m.library_collections_heading()} className="flex flex-wrap gap-2">
            {canPrevious ? (
              <Link
                to="/library/collections"
                search={{
                  ...criteria,
                  ...(windowSnapshot.coordinates.at(-2) ? { cursor: windowSnapshot.coordinates.at(-2)! } : {}),
                  layout,
                }}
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
                  if (onMove && !onMove('previous', windowSnapshot.coordinates.at(-2) ?? null, event.currentTarget))
                    event.preventDefault();
                }}
                className={buttonVariants({ variant: 'outline' })}
              >
                {m.library_collections_previous()}
              </Link>
            ) : null}
            {canFirst ? (
              <Link
                to="/library/collections"
                search={{ layout, ...criteria }}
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
                  if (onMove && !onMove('first', null, event.currentTarget)) event.preventDefault();
                }}
                className={buttonVariants({ variant: 'outline' })}
              >
                {m.library_collections_first_page()}
              </Link>
            ) : null}
            {page.next ? (
              <Link
                to="/library/collections"
                search={{ cursor: page.next, layout, ...criteria }}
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
                  if (onMove && !onMove('next', page.next, event.currentTarget)) event.preventDefault();
                }}
                className={buttonVariants({ variant: 'outline' })}
              >
                {title ? m.library_next_page() : m.library_collection_more()}
              </Link>
            ) : null}
          </nav>
        </Exposure>
      ) : null}
    </section>
  );
  return (
    <MineCollectionsWorkspace
      directory={directory}
      pins={pins}
      pinsOrigin={pinsOrigin}
      signedIn={page.signedIn}
      returnTo={loaded && viewerId ? currentHref : undefined}
      onVisit={(event) => {
        if (viewerId && windowCurrent?.()) rememberCollection(router, event, viewerId, currentHref);
      }}
    />
  );
}
