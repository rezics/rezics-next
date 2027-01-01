import {
  lazy,
  Suspense,
  useCallback,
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
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import type { SavedChapterExit } from '../../library/continue/hosted-checkpoint-return';
import type { PassageExit } from '../../library/continue/passage-directory-return';
import { websiteSignInHref } from '../../session/return-target';
import { readerSessionSource, type ReaderSessionSource } from '../../reader/lifetime';
import type { ReadCredentialMode } from '../../reader/lifetime/contract';
import { createBookContentsNavigation } from './contents-navigation';
import { sameBookLanguagePreference, type BookLanguagePreference } from './languages';
import { bookCatalogueReturn, createBookCatalogueNavigation, withBookCatalogueReturn } from './catalogue-navigation';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, BookOpen, LogIn, Printer } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { narrataPlayLabel } from '../../narrata/book';
import { GamebookContents } from '../../narrata/contents/tabs';
import { chapterRecordFragment, editionReadingFragment } from './book-link';
import { BookPublicationsList, PublicationHeading } from './book-publications-list';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { m } from '../../paraglide/messages.js';
import { localizeHref, type Locale } from '../../paraglide/runtime.js';
import { NativeHostedBookReader } from './native-hosted-book-reader';
import { PublicBookOpening, type OpeningOrigin } from './public-opening';
import { EpubDownload } from './epub-download';
import { NativeBookDownload } from './native-book-download';
import { offlineChapterHref } from './offline-visit';
import { offlineBookHref } from './offline-source';
import { ChapterQuote } from './chapter-quote';
import { ChapterActions } from './reading-actions';
import { hostedChapterNumber } from './chapter-number';
import { subjectHref } from '../../subject/subject-href';
import { OtherPublications } from './other-publications';
import { CurrentChapterAction } from './current-chapter';
import { HostedBookDiscussion } from './discussion';
import {
  bodySearch,
  bookWorkReturn,
  hostedBookAddressHref,
  hostedBookHref,
  hostedBookLanguageSearch,
  hostedBookSearch,
  hostedBookSubjectHref,
  hostedOpeningHref,
  type HostedBookSearch,
} from './address';
import { checkpointBody } from './checkpoint-api';
import { HostedBookCheckpoint } from './checkpoint';
import { AccountPassageBookmarks } from './account-passage-bookmarks';
import { passageBookmarkChapterOf } from './passage-bookmarks';
import type { DevicePassageAddress } from './device-passage-bookmarks';
import { DevicePassageBookmarks } from './device-passage-bookmarks-panel';
import { createPassageReopen, type PassageOrigin } from './passage-reopen';
import { reportPassage } from './report-passage';
import { PassageDestination } from './passage-destination';
import { contentsEstimate } from './estimates';
import type { NativeHostedBookAdmissionSource } from './native-source';
import { sameBookAddress, type BookChapterPage, type BookPage } from './source';
import type { ChapterTurn } from './continuous-reading';
import type { ReaderPassagePosition } from './checkpoint-position';
import type { BookReaderFocus, BookReaderNavigation } from './reader-state';
import type { HostedBookReaderProps } from './hosted-book-reader';
import type { HostedBookVisit } from './visit';

const GamebookRoutePanel = lazy(async () => ({
  default: (await import('../../narrata/route-panel')).GamebookRoutePanel,
}));

export { readHostedBookVisit } from './native-visit';
export {
  parseHostedBookSearch,
  hostedBookHref,
  hostedBookAddressHref,
  hostedBookSearch,
  hostedBookSubjectHref,
} from './address';
export { HostedBookReaderLink, HostedBookSubjectReaderLink } from './link';
export type { HostedBookSearch } from './address';
export type { HostedBookVisit } from './visit';

/** A single in-flight scroll crossing. No body in search, history, router data or retained outline. */
function chapterCrossing() {
  let pending: { scope: string; turn: ChapterTurn; href: string; loading: boolean } | undefined;
  const clear = () => {
    pending = undefined;
  };
  return {
    clear,
    matches(href: string) {
      return pending?.href === href;
    },
    pendingFor(scope: string | null, turn: ChapterTurn) {
      return !!pending && pending.scope === scope && pending.turn === turn;
    },
    async replace(scope: string, turn: ChapterTurn, href: string, navigate: (href: string) => Promise<void>) {
      const own = { scope, turn, href, loading: false };
      pending = own;
      try {
        await navigate(href);
      } finally {
        // The Router may resolve just before React commits the arriving route.
        requestAnimationFrame(() => {
          if (pending === own) clear();
        });
      }
    },
    observe(href: string) {
      if (!pending) return;
      if (pending.loading || pending.href !== href) clear();
      else pending.loading = true;
    },
    arrive(scope: string | null, visit: HostedBookVisit) {
      if (
        !pending?.loading ||
        pending.scope !== scope ||
        visit.state !== 'ready' ||
        !sameBookAddress(visit.address, pending.turn.page.address)
      )
        return;
      return pending.turn;
    },
  };
}

/** Only public outline rows and coordinates survive chapter movement. */
export function createHostedBookNavigation(historyKey?: () => string | undefined) {
  const crossing = chapterCrossing();
  const contents = createBookContentsNavigation();
  const catalogues = createBookCatalogueNavigation();
  const passage = createPassageReopen();
  // One ordinary in-book activation. Shared and new-tab opening links carry no return state.
  let opening: { href: string; origin: OpeningOrigin } | undefined;
  let releaseFromOpening: string | undefined;
  let chaptersSelected = false;
  let scope: { identity: string; preference: BookLanguagePreference | undefined } | null = null;
  let pendingFocus: HostedBookReaderProps['focusOnRead'];
  let focusScope: string | undefined;
  let pendingChooserOpen = false;
  let catalogueFocus: { owner: Element | null; catalogueId: string | null } | undefined;
  let stopFocus: (() => void) | undefined;
  const cancelFocus = () => {
    pendingFocus = undefined;
    focusScope = undefined;
    pendingChooserOpen = false;
    catalogueFocus = undefined;
    stopFocus?.();
    stopFocus = undefined;
  };
  const watchFocus = (owner: Element | null, cancel: () => void) => {
    const moved = (event: FocusEvent) => {
      // Crossing from a chapter to a different route path gives the shell temporary focus.
      if (catalogueFocus && !owner?.isConnected && event.target === document.getElementById('main-content')) {
        catalogueFocus.owner = document.activeElement;
        return;
      }
      if (event.target !== owner && !(event.target === document.body && !owner?.isConnected)) cancel();
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  };
  return {
    contents,
    crossing,
    catalogues,
    passage,
    chaptersSelected: () => chaptersSelected,
    selectChapters(selected: boolean) {
      chaptersSelected = selected;
    },
    stageOpening(href: string, origin: OpeningOrigin) {
      opening = { href, origin };
    },
    openingFor(href: string) {
      return opening?.href === href ? opening.origin : undefined;
    },
    observeOpening(href: string, release?: string, fromOpening = false) {
      if (opening?.href !== href) opening = undefined;
      if (fromOpening) releaseFromOpening = release;
      else if (release !== releaseFromOpening) releaseFromOpening = undefined;
    },
    cameFromOpening: (release: string) => release === releaseFromOpening,
    stagePassage(owner: string, address: DevicePassageAddress, href: string, origin?: PassageOrigin) {
      cancelFocus();
      const focusOwner = document.activeElement;
      passage.stage(
        owner,
        address,
        href,
        (cancel) => watchFocus(focusOwner, cancel),
        origin && { ...origin, historyKey: historyKey?.() },
      );
    },
    bind(identity: string, preference?: BookLanguagePreference) {
      const replaced = scope !== null && scope.identity !== identity;
      // The Router keeps outline rows across pending remounts. Their targets and cursors depend on preference.
      const languageChanged = scope !== null && !sameBookLanguagePreference(scope.preference, preference);
      scope = { identity, preference };
      if (replaced || languageChanged) {
        chaptersSelected = false;
        contents.retire();
        if (replaced) cancelFocus();
        return contents.generation();
      }
    },
    retireReading() {
      crossing.clear();
      releaseFromOpening = undefined;
      passage.cancel();
      chaptersSelected = false;
      contents.retire();
      scope = null;
      if (pendingFocus && !pendingChooserOpen) cancelFocus();
      pendingChooserOpen = false;
    },
    retire() {
      crossing.clear();
      opening = undefined;
      releaseFromOpening = undefined;
      passage.cancel();
      chaptersSelected = false;
      contents.retire();
      catalogues.retire();
      scope = null;
      cancelFocus();
    },
    captureFocus(focus: BookReaderFocus, fromChooser = false, destinationScope?: string) {
      passage.cancel();
      cancelFocus();
      if (!focus || typeof document === 'undefined') return;
      focusScope = destinationScope;
      pendingChooserOpen = fromChooser;
      const owner = document.activeElement;
      pendingFocus = { owner, focus };
      stopFocus = watchFocus(owner, cancelFocus);
    },
    captureCatalogueFocus(catalogueId: string | null, keyboard: boolean) {
      passage.cancel();
      cancelFocus();
      if (!keyboard || typeof document === 'undefined') return;
      const owner = document.activeElement;
      catalogueFocus = { owner, catalogueId };
      stopFocus = watchFocus(owner, cancelFocus);
    },
    focusOnRead(identity?: string) {
      const expected = focusScope ?? scope?.identity;
      return expected === undefined || identity === undefined || expected === identity ? pendingFocus : undefined;
    },
    catalogueFocusOnRead: () => catalogueFocus,
    cancelFocus,
  };
}
export type HostedBookNavigation = ReturnType<typeof createHostedBookNavigation>;

// One bounded visit per live Router survives loader/pending remounts. It is never history payload.
const contentsVisits = new WeakMap<
  AnyRouter,
  { navigation: HostedBookNavigation; credentialMode: ReadCredentialMode }
>();

export function continuingBookChapter(router: AnyRouter, href: string) {
  return contentsVisits.get(router)?.navigation.crossing.matches(href) ?? false;
}

/** Bind the route's contents and focus memory to its existing Router and credential lifetime. */
export function hostedBookNavigationForRouter(
  router: AnyRouter,
  client: QueryClient | undefined,
  credentialMode: ReadCredentialMode = 'session',
): HostedBookNavigation {
  const existing = contentsVisits.get(router);
  if (existing) {
    existing.credentialMode = credentialMode;
    return existing.navigation;
  }

  const navigation = createHostedBookNavigation(() => router.state.resolvedLocation?.state.__TSR_key);
  const visit = { navigation, credentialMode };
  contentsVisits.set(router, visit);
  let path = router.state.location.pathname;
  const session = readerSessionSource(client);
  let publicRevision = session.publicReadSnapshot();
  const stopSession = session.subscribe(() => {
    const revision = session.publicReadSnapshot();
    if (visit.credentialMode === 'session' || revision !== publicRevision) navigation.retire();
    publicRevision = revision;
  });
  if (typeof window !== 'undefined') window.addEventListener('pagehide', navigation.retire);
  const stopRoute = router.subscribe('onBeforeLoad', ({ fromLocation, toLocation }) => {
    navigation.crossing.observe(toLocation.publicHref);
    const release = 'release' in toLocation.search ? toLocation.search.release : undefined;
    navigation.observeOpening(
      toLocation.publicHref,
      typeof release === 'string' ? release : undefined,
      fromLocation?.pathname === toLocation.pathname &&
        'view' in fromLocation.search &&
        fromLocation.search.view === 'opening' &&
        !('openingRevision' in fromLocation.search),
    );
    if (toLocation.publicHref) navigation.passage.observe(toLocation.publicHref, toLocation.state.__TSR_key);
    if (toLocation.pathname === path) return;
    if (/\/books\/[^/]+\/read\/?$/.test(toLocation.pathname)) {
      // Publication changes retire chapter/TOC memory; the independent chooser return stays in this Router.
      navigation.retireReading();
      path = toLocation.pathname;
      return;
    }
    navigation.retire();
    contentsVisits.delete(router);
    stopSession();
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', navigation.retire);
    stopRoute();
  });
  return navigation;
}

export type HostedBookVisitViewProps = {
  savedExit?: SavedChapterExit | undefined;
  resolvePassageExit?: ((viewer: string) => PassageExit | undefined) | undefined;
  visit: HostedBookVisit;
  responseVersion?: number;
  chapterDownloads?: ReactNode;
  locale: Locale;
  navigate: (href: string) => void;
  replaceChapter?: (href: string) => Promise<void>;
  reload: () => void;
  navigation?: HostedBookNavigation;
  location?: { catalogueId: string; search: HostedBookSearch };
  /** Supplied only when the existing Commerce owner has admitted an occurrence-aware region. */
  renderProgress?: HostedBookReaderProps['renderProgress'];
};

export function hostedBookSessionSubject(visit: HostedBookVisit): string | undefined {
  if (visit.state === 'ready') {
    const { viewer } = visit.admission;
    return viewer.kind === 'session' ? viewer.subject : undefined;
  }
  return 'returnViewer' in visit ? visit.returnViewer : undefined;
}

const retiredVisit: HostedBookVisit = { state: 'changed' };

/** A rerender after retirement must never bind the loader's old offers to a new viewer. */
function useAdmittedVisit(
  prepared: HostedBookVisit,
  session: ReaderSessionSource,
  reload: () => void,
  responseVersion?: number,
): HostedBookVisit {
  const subject = prepared.state === 'catalogues' ? prepared.sessionReader : hostedBookSessionSubject(prepared);
  const admitted = prepared.state === 'ready' || prepared.state === 'catalogues' || !!subject;
  const revision = subject && prepared.state !== 'catalogues' ? session.snapshot : session.publicReadSnapshot;
  // A successful reload can share equal loader data. Give both the gate and the mounted source
  // a fresh identity only with a new response, never on a session notification or a pending reload.
  const { admission, visit } = useMemo(
    () => ({ admission: { generation: revision() }, visit: admitted ? { ...prepared } : prepared }),
    [prepared, responseVersion, revision, admitted],
  );
  const [hidden, setHidden] = useState<typeof admission | 'hidden'>();
  const suspended = hidden === 'hidden';
  useEffect(() => {
    // The opening owns its own restoration. A chapter, contents or chooser needs a fresh route read.
    if (!admitted && !suspended) return;
    const hide = () => setHidden('hidden');
    const show = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      // Even a response that settled while hidden predates the restored visit.
      setHidden(admission);
      if (admitted) reload();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [admission, admitted, reload, suspended]);

  const current = () => {
    if (!admitted) return true;
    if (suspended || hidden === admission || revision() !== admission.generation) return false;
    // A loader can finish after the document has observed a different account.
    const observed = session.read();
    if (!observed) return true;
    return subject ? observed.state === 'signed-in' && observed.subject === subject : observed.state === 'signed-out';
  };
  return useSyncExternalStore(session.subscribe, current, () => true) ? visit : retiredVisit;
}

function SparsePublication({
  locale,
  count,
  stalled,
  advance,
  retry,
}: {
  locale: Locale;
  count: number;
  stalled: boolean;
  advance: () => Promise<void>;
  retry: () => void;
}) {
  const [stopped, setStopped] = useState(count > 0 && count % 32 === 0);
  const [failed, setFailed] = useState(false);
  const options = { locale };
  useVisibleRead(count, stopped || stalled || failed ? null : 200, () => {
    void advance().catch(() => setFailed(true));
  });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {stalled || failed ? (
        <>
          <p role="status">{m.book_reader_unavailable({}, options)}</p>
          <Button variant="outline" onClick={retry}>
            {m.book_reader_retry({}, options)}
          </Button>
        </>
      ) : (
        <>
          {!stopped && <p role="status">{m.subject_relation_loading({}, options)}</p>}
          <Button variant="outline" onClick={() => setStopped(!stopped)}>
            {stopped ? m.search_collection_check_start({}, options) : m.search_collection_check_stop({}, options)}
          </Button>
        </>
      )}
    </div>
  );
}

/** One production visit, using the retained native source and document reader. No body cache in the router. */
export function HostedBookVisitView({
  visit: prepared,
  savedExit: chapterExit,
  resolvePassageExit,
  chapterDownloads,
  responseVersion,
  locale,
  navigate,
  replaceChapter,
  reload,
  navigation,
  location,
  renderProgress,
}: HostedBookVisitViewProps) {
  const localNavigation = useMemo(createHostedBookNavigation, []);
  const coordinates = navigation ?? localNavigation;
  const client = useContext(QueryClientContext);
  const session = readerSessionSource(client);
  const visit = useAdmittedVisit(prepared, session, reload, responseVersion);
  const openingGeneration = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  // A failed chapter without a Subject has no returnViewer. Only the live passage origin can offer Back.
  const failedReader =
    visit.state === 'not-found' ||
    visit.state === 'unavailable' ||
    visit.state === 'denied' ||
    (visit.state === 'changed' && visit !== retiredVisit)
      ? session.read()
      : undefined;
  const visitViewer = hostedBookSessionSubject(visit);
  const returnViewer = visitViewer ?? (failedReader?.state === 'signed-in' ? failedReader.subject : undefined);
  const memo = reportPassage(useRouter({ warn: false }), returnViewer);
  const savedExit = chapterExit ?? (returnViewer ? resolvePassageExit?.(returnViewer) : undefined);
  const passageOwner =
    visit.state === 'ready' && visit.admission.viewer.kind === 'session'
      ? JSON.stringify([visit.admission.publication.id, locale, visit.admission.viewer.subject, session.snapshot()])
      : null;
  const scopeForPublication = (atHead: boolean) => {
    if (visit.state !== 'ready') return null;
    const { publication, viewer, currentReleaseRevisionId, currentStructureRevisionId } = visit.admission;
    return JSON.stringify([
      publication.id,
      atHead ? currentStructureRevisionId : publication.structureRevisionId,
      atHead ? currentReleaseRevisionId : publication.releaseRevisionId,
      currentReleaseRevisionId,
      currentStructureRevisionId,
      locale,
      viewer.kind,
      viewer.kind === 'session' ? viewer.subject : null,
      viewer.kind === 'anonymous' ? session.publicReadSnapshot() : session.snapshot(),
    ]);
  };
  const readingScope = scopeForPublication(false);

  const arrival = useMemo(() => coordinates.crossing.arrive(readingScope, visit), [coordinates, readingScope, visit]);
  useLayoutEffect(() => {
    if (arrival) coordinates.crossing.clear();
  }, [coordinates, arrival]);
  // Only the observed head can receive keyboard focus across a release change.
  const headScope = scopeForPublication(true) ?? undefined;
  const preference = visit.state === 'ready' ? visit.address.languagePreference : undefined;
  const prepareContentsScope = useCallback(
    () => (readingScope === null ? undefined : coordinates.bind(readingScope, preference)),
    [coordinates, readingScope, preference],
  );
  useLayoutEffect(() => {
    if (readingScope === null) coordinates.retireReading();
  }, [coordinates, readingScope, visit]);
  const chooser =
    visit.state === 'catalogues'
      ? { subjectId: visit.page.subjectId, cursor: location?.search.cursor ?? null }
      : location?.search.view === 'catalogues'
        ? { subjectId: location.catalogueId, cursor: location.search.cursor ?? null }
        : null;
  // The originating Contents window owns its locale and cursor.
  const workReturn = bookWorkReturn(location?.search.workReturn, visit.state === 'ready' ? undefined : locale);
  const catalogueReturn = chooser ? null : bookCatalogueReturn(location?.search ?? {});
  const openingOrigin =
    visit.state === 'opening' && !visit.openingRevision
      ? coordinates.openingFor(hostedOpeningHref(visit.catalogueId, locale))
      : undefined;
  const catalogueScope = chooser ?? catalogueReturn ?? openingOrigin?.chooser;
  const catalogueIdentity = catalogueScope
    ? JSON.stringify([catalogueScope.subjectId, locale, session.publicReadSnapshot()])
    : null;
  const observedCatalogueCursor = visit.state === 'catalogues' ? chooser?.cursor : undefined;
  const sparseCursor = visit.state === 'catalogues' && !visit.page.items.length ? visit.page.nextCursor : null;
  useLayoutEffect(() => {
    if (catalogueIdentity === null) {
      coordinates.catalogues.retire();
      return;
    }
    if (coordinates.catalogues.bind(catalogueIdentity)) coordinates.cancelFocus();
    if (observedCatalogueCursor !== undefined) coordinates.catalogues.observe(observedCatalogueCursor, !!sparseCursor);
  }, [catalogueIdentity, coordinates, observedCatalogueCursor, sparseCursor, visit]);
  const catalogueHeading = useRef<HTMLHeadingElement>(null);
  const catalogueRegion = useRef<HTMLElement>(null);
  const catalogueFocus = coordinates.catalogueFocusOnRead();
  const catalogueGeneration = coordinates.catalogues.generation();
  useLayoutEffect(() => {
    if (!chooser || !catalogueFocus || sparseCursor) return;
    const frame = requestAnimationFrame(() => {
      if (
        coordinates.catalogues.generation() !== catalogueGeneration ||
        coordinates.catalogueFocusOnRead() !== catalogueFocus
      )
        return;
      const active = document.activeElement;
      if (active !== catalogueFocus.owner && !(active === document.body && !catalogueFocus.owner?.isConnected)) return;
      const row = [
        ...(catalogueRegion.current?.querySelectorAll<HTMLAnchorElement>('[data-book-catalogue]') ?? []),
      ].find((element) => element.dataset.bookCatalogue === catalogueFocus.catalogueId);
      coordinates.cancelFocus();
      (row ?? catalogueHeading.current)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [
    visit,
    locale,
    coordinates,
    catalogueFocus,
    catalogueGeneration,
    chooser?.subjectId,
    chooser?.cursor,
    sparseCursor,
  ]);
  useEffect(
    () => () => {
      if (!navigation) coordinates.retire();
    },
    [coordinates, navigation],
  );
  const admission = useMemo<NativeHostedBookAdmissionSource>(
    () => ({
      getSnapshot: () => (visit.state === 'ready' ? visit.admission : { state: 'unavailable' }),
      subscribe: () => () => {},
    }),
    [visit],
  );
  const open = useCallback<BookReaderNavigation>(
    (address, contentsReturn, focus) => {
      const changesRelease =
        visit.state === 'ready' &&
        address.publication.releaseRevisionId !== visit.address.publication.releaseRevisionId;
      coordinates.captureFocus(focus, false, changesRelease ? headScope : undefined);
      const href = withBookCatalogueReturn(
        hostedBookAddressHref(
          address,
          locale,
          contentsReturn,
          visit.state === 'ready' ? visit.subjectId : undefined,
          workReturn,
        ),
        catalogueReturn,
      );
      navigate(href);
    },
    [locale, navigate, visit, coordinates, catalogueReturn, workReturn, headScope],
  );
  const focusOnRead = coordinates.focusOnRead(readingScope ?? undefined);
  const reread = (focus: BookReaderFocus = null) => {
    coordinates.captureFocus(focus);
    reload();
  };
  if (visit.state === 'opening')
    return (
      <PublicBookOpening
        key={JSON.stringify([locale, visit.catalogueId, visit.openingRevision])}
        catalogueId={visit.catalogueId}
        expectedRevisionId={visit.openingRevision}
        origin={openingOrigin}
        locale={locale}
      />
    );
  const options = { locale };
  const workExitLabel =
    workReturn && /^\/[^/]+\/subjects\/[^/]+\/[^/]+\/editions(?:[?#]|$)/.test(workReturn)
      ? m.literary_edition_compare_change({}, options)
      : workReturn?.endsWith(editionReadingFragment)
        ? m.book_reader_back_to_edition({}, options)
        : workReturn?.endsWith(chapterRecordFragment)
          ? m.book_reader_back_to_chapter({}, options)
          : m.publication_back({}, options);
  const linkClass =
    'ui-control inline-flex items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring';
  const ordinaryActivation = (event: MouseEvent<HTMLElement>) =>
    event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
  const failure =
    visit.state === 'denied'
      ? m.book_reader_denied({}, options)
      : visit.state === 'not-found'
        ? m.book_reader_not_found({}, options)
        : visit.state === 'changed'
          ? m.book_reader_changed({}, options)
          : m.book_reader_unavailable({}, options);
  if (chooser) {
    const page = visit.state === 'catalogues' ? visit.page : null;
    const trail = coordinates.catalogues.trailForVisit(catalogueIdentity, chooser.cursor, page !== null);
    const longPage = (page?.items.length ?? 0) > 8;
    const sparse = sparseCursor && coordinates.catalogues.sparseVisit(chooser.cursor, sparseCursor);
    const navigation = (footer = false) => (
      <VisitedPageNavigation
        section={m.book_reader_catalogues_heading({}, options)}
        footer={footer}
        locale={locale}
        current={chooser.cursor ?? undefined}
        offered={sparse ? null : page?.nextCursor}
        trail={trail}
        href={(cursor) => hostedBookSubjectHref(chooser.subjectId, locale, cursor, workReturn)}
        onMove={({ href, keyboard }, cursor, move) => {
          if (!coordinates.catalogues.bound(catalogueIdentity)) return;
          coordinates.captureCatalogueFocus(null, keyboard);
          coordinates.catalogues.stage(cursor ?? null, move === 'previous' ? 'exact' : move);
          navigate(href);
        }}
      />
    );
    return (
      <section
        ref={catalogueRegion}
        className="mx-auto grid min-w-0 max-w-3xl grid-cols-1 gap-4 py-4 sm:py-8"
        lang={locale}
        data-slot="hosted-book-catalogues"
      >
        <a
          className="ui-control inline-flex w-fit items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          href={workReturn ?? `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(chooser.subjectId)}`}
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          {workExitLabel}
        </a>
        <PublicationHeading
          key={page ? catalogueIdentity : null}
          subjectId={page?.subjectId}
          heading={catalogueHeading}
          label={
            page?.items.some((item) => item.sourceRevisionId)
              ? m.book_reader_catalogues_heading({}, options)
              : undefined
          }
          locale={locale}
        />
        {longPage && navigation()}
        {page ? (
          <>
            {sparse && sparseCursor ? (
              <SparsePublication
                key={JSON.stringify([catalogueIdentity, chooser.cursor, sparseCursor])}
                locale={locale}
                count={sparse.count}
                stalled={sparse.stalled || trail.prior.includes(sparseCursor)}
                advance={async () => {
                  if (!coordinates.catalogues.bound(catalogueIdentity) || !sparse.stage()) return;
                  const href = hostedBookSubjectHref(chooser.subjectId, locale, sparseCursor, workReturn);
                  if (replaceChapter) await replaceChapter(href);
                  else navigate(href);
                }}
                retry={() => {
                  if (!coordinates.catalogues.bound(catalogueIdentity)) return;
                  coordinates.catalogues.stage(chooser.cursor);
                  reload();
                }}
              />
            ) : page.items.length === 0 ? (
              <p role="status" className="max-w-prose text-muted-foreground">
                {!chooser.cursor && !page.nextCursor
                  ? m.book_reader_catalogues_none({}, options)
                  : m.book_reader_catalogues_empty({}, options)}
              </p>
            ) : (
              <BookPublicationsList
                items={page.items}
                locale={locale}
                actionFor={(item) => {
                  const href = withBookCatalogueReturn(
                    hostedBookHref(item.catalogueId, locale, {
                      subject: page.subjectId,
                      release: item.revisionId,
                      workReturn,
                    }),
                    chooser,
                  );
                  return {
                    kind: 'link',
                    href,
                    onClick(event) {
                      if (!ordinaryActivation(event)) return;
                      event.preventDefault();
                      coordinates.captureFocus(event.detail === 0 ? { kind: 'heading' } : null, true);
                      navigate(href);
                    },
                  };
                }}
              />
            )}
          </>
        ) : (
          <>
            <p role="status">{failure}</p>
            {chooser.cursor !== null ? (
              <p className="text-sm text-muted-foreground">{m.book_reader_catalogues_recovery({}, options)}</p>
            ) : null}
          </>
        )}
        {!page && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={(event) => {
              if (!coordinates.catalogues.bound(catalogueIdentity)) return;
              coordinates.captureCatalogueFocus(null, event.detail === 0);
              reload();
            }}
          >
            {m.book_reader_retry({}, options)}
          </Button>
        )}
        {navigation(longPage)}
      </section>
    );
  }
  const catalogueReturnHref =
    catalogueReturn && !workReturn
      ? hostedBookSubjectHref(catalogueReturn.subjectId, locale, catalogueReturn.cursor ?? undefined, workReturn)
      : null;
  const exitLabel = visit.state === 'ready' && visit.address.kind === 'chapter' ? 'sr-only lg:not-sr-only' : undefined;
  const catalogueReturnLink = catalogueReturnHref ? (
    <a
      className={linkClass}
      href={catalogueReturnHref}
      onClick={(event) => {
        if (!ordinaryActivation(event)) return;
        event.preventDefault();
        coordinates.captureCatalogueFocus(location?.catalogueId ?? null, event.detail === 0);
        navigate(catalogueReturnHref);
      }}
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      <span className={exitLabel}>{m.book_reader_catalogues_return({}, options)}</span>
    </a>
  ) : null;
  // Library links carry a Subject, but no browsing history or slug. The Subject route
  // checks access and resolves today's canonical overview independently.
  const workHref =
    workReturn ??
    (!catalogueReturn && visit.state === 'ready' && visit.subjectId
      ? `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(visit.subjectId)}`
      : undefined);
  const workReturnLink = workHref ? (
    <a
      className={linkClass}
      href={workHref}
      onClick={(event) => {
        if (event.defaultPrevented || !ordinaryActivation(event)) return;
        event.preventDefault();
        navigate(workHref);
      }}
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      <span className={exitLabel}>{workExitLabel}</span>
    </a>
  ) : null;
  const libraryReturnLink =
    savedExit && (savedExit.preview === 'passages' ? returnViewer : visitViewer) ? (
      <a
        className={linkClass}
        href={localizeHref(
          savedExit.preview === 'passages'
            ? '/library/continue#account-bookmarks'
            : savedExit.preview === 'books'
              ? '/books'
              : savedExit.preview
                ? '/library'
                : '/library/continue',
          { locale },
        )}
        onClick={(event) => {
          if (!ordinaryActivation(event)) return;
          event.preventDefault();
          if (session.snapshot() === openingGeneration) savedExit.go();
        }}
      >
        <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
        <span className={exitLabel}>
          {savedExit.preview === 'passages'
            ? m.library_passage_back({}, options)
            : savedExit.preview === 'books'
              ? m.books_discovery_return({}, options)
              : savedExit.preview
                ? m.library_hosted_return_shelf({}, options)
                : m.library_hosted_return({}, options)}
        </span>
      </a>
    ) : null;
  const savedReturnLink = memo ? (
    <button type="button" className={linkClass} onClick={memo.go}>
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      <span className={exitLabel}>
        {memo.from === 'schedule'
          ? m.collection_lists_reading_schedule({}, options)
          : m.knowledge_memo_insert_back({}, options)}
      </span>
    </button>
  ) : (
    libraryReturnLink
  );
  const search = location?.search ?? (visit.state === 'ready' ? hostedBookSearch(visit.address) : undefined);
  const catalogueId = visit.state === 'ready' ? visit.address.publication.id : location?.catalogueId;
  const contents = search && (search.view === 'contents' || (search.view === undefined && !search.occurrence));
  const renderRecovery = (retrySelection: boolean) => {
    const books = savedReturnLink ? null : (
      <a className={linkClass} href={localizeHref('/books', { locale })}>
        {m.rw_home_books({}, options)}
      </a>
    );
    if (!catalogueId || !search) return books;
    // Reader navigation restores the active selection. Recovery must start a fresh, unselected visit.
    const root = (release?: string) =>
      withBookCatalogueReturn(
        hostedBookHref(catalogueId, locale, {
          view: 'contents',
          subject: search.subject,
          release,
          language: search.language,
          preferred: search.preferred,
          workReturn,
        }),
        catalogueReturn,
      );
    const link = (href: string, label: string, movement: 'root' | 'first' | 'chapter') => (
      <a
        className={linkClass}
        href={href}
        onClick={(event) => {
          if (!ordinaryActivation(event)) return;
          event.preventDefault();
          if (movement === 'root') coordinates.retireReading();
          if (movement === 'first')
            coordinates.contents.stage({ parentOccurrenceId: search.parent ?? null, cursor: null }, 'first');
          coordinates.captureFocus(event.detail === 0 ? { kind: 'heading' } : null);
          navigate(href);
        }}
      >
        {label}
      </a>
    );
    const leaveSelection = search.occurrence || search.parent || search.view === 'chapter';
    const first = contents && search.cursor && (!search.occurrence || retrySelection);
    return (
      <>
        {leaveSelection ? link(root(search.release), m.book_reader_root({}, options), 'root') : null}
        {search.release ? link(root(), m.knowledge_current_open({}, options), 'root') : null}
        {first
          ? link(
              hostedBookHref(catalogueId, locale, {
                ...search,
                workReturn,
                view: 'contents',
                cursor: undefined,
                returnParent: undefined,
                returnCursor: undefined,
              }),
              m.book_reader_first_page({}, options),
              'first',
            )
          : null}
        {contents && search.occurrence && retrySelection
          ? link(
              hostedBookHref(catalogueId, locale, {
                ...search,
                workReturn,
                view: 'chapter',
                parent: undefined,
                cursor: undefined,
                returnParent: search.parent,
                returnCursor: search.cursor,
              }),
              m.book_reader_return_chapter({}, options),
              'chapter',
            )
          : null}
        {books}
      </>
    );
  };
  if (visit.state !== 'ready') {
    return (
      <section className="mx-auto grid max-w-3xl gap-4 px-4 py-8" lang={locale} data-slot="hosted-book-visit">
        {savedReturnLink}
        <h1 className="text-2xl font-semibold">
          {contents ? m.book_reader_contents({}, options) : m.book_reader_title({}, options)}
        </h1>
        {contents && search?.cursor && (!search.occurrence || visit.state === 'unavailable') ? (
          <p className="text-sm text-muted-foreground">{m.book_reader_contents_recovery({}, options)}</p>
        ) : null}
        <p role="status">{failure}</p>
        <div className="flex min-w-0 flex-wrap gap-2">
          {workReturnLink}
          {catalogueReturnLink}
          <Button
            className="ui-control text-start"
            variant="outline"
            onClick={(event) => reread(event.detail === 0 ? { kind: 'heading' } : null)}
          >
            {m.book_reader_retry({}, options)}
          </Button>
          {renderRecovery(visit.state === 'unavailable')}
        </div>
      </section>
    );
  }
  const origin = visit.address.kind === 'contents' ? visit.address : visit.contentsReturn;
  const subjectId = visit.subjectId;
  const viewer = visit.admission.viewer;
  // Only reading preferences and independent discovery returns cross releases.
  const bookId = visit.address.publication.id;
  const release = visit.address.publication.releaseRevisionId;
  const gamebook =
    visit.address.kind === 'contents' && release && visit.gamebookEntryId && visit.narrataPlayHref
      ? {
          catalogueId: bookId,
          release,
          gamebookEntryId: visit.gamebookEntryId,
          playHref: visit.narrataPlayHref,
          readerOrigin: {
            ...hostedBookSearch(visit.address),
            subject: catalogueReturn?.subjectId ?? subjectId,
            workReturn,
            ...(catalogueReturn && {
              catalogueReturn: '1' as const,
              catalogueCursor: catalogueReturn.cursor ?? undefined,
            }),
          },
          locale,
          preference,
        }
      : null;
  const { language, preferred } = hostedBookSearch(visit.address);
  const contentsHref = (release?: string) =>
    withBookCatalogueReturn(
      hostedBookHref(bookId, locale, {
        view: 'contents',
        release,
        language,
        preferred,
        subject: subjectId,
        workReturn,
      }),
      catalogueReturn,
    );
  const currentContentsHref = contentsHref();
  const openingHref = visit.hasPublicOpening ? hostedOpeningHref(bookId, locale) : null;
  const returnToOpening =
    viewer.kind === 'anonymous' &&
    !savedExit &&
    !subjectId &&
    !workHref &&
    !catalogueReturn &&
    !visit.gamebookEntryId &&
    !!openingHref &&
    !!release &&
    visit.address.kind === 'chapter' &&
    coordinates.cameFromOpening(release);
  const reportVerification = visit.reportVerification;
  const downloadHref = location && offlineChapterHref({ ...location, locale });
  const action = cn(buttonVariants({ variant: 'ghost' }), 'ui-control gap-2 px-2 text-start');
  const openingLink = (leave: (href: string) => void) =>
    openingHref ? (
      <a
        className={returnToOpening ? linkClass : action}
        href={openingHref}
        onClick={(event) => {
          if (!ordinaryActivation(event)) return;
          event.preventDefault();
          if (session.snapshot() !== openingGeneration) return;
          leave(openingHref);
          coordinates.stageOpening(openingHref, {
            generation: openingGeneration,
            chooser: catalogueReturn,
            chapterHref:
              visit.address.kind === 'chapter'
                ? withBookCatalogueReturn(
                    hostedBookAddressHref(visit.address, locale, visit.contentsReturn, subjectId, workReturn),
                    catalogueReturn,
                  )
                : undefined,
            contentsHref,
          });
          navigate(openingHref);
        }}
      >
        {returnToOpening ? (
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
        ) : (
          <BookOpen aria-hidden="true" className="size-4 shrink-0" />
        )}
        <span className={returnToOpening ? exitLabel : undefined}>{m.arc_reader_book_opening({}, options)}</span>
      </a>
    ) : null;
  // The return arrow may lead to a chapter, a Library list or the chooser. The title always names the book.
  const fromRecord = workReturn?.endsWith(chapterRecordFragment);
  const bookOrigin =
    workReturn && fromRecord
      ? bookWorkReturn(new URL(workReturn, 'https://rezics.invalid').searchParams.get('via'))
      : workReturn;
  const bookSubject = subjectId ?? (bookOrigin ? /^\/[^/]+\/subjects\/([^/?#]+)/.exec(bookOrigin)?.[1] : undefined);
  const bookHref = bookSubject
    ? subjectHref({ id: bookSubject, label: visit.admission.publicationTitle }, locale).href
    : undefined;
  const publicationLinks = (leave: (href: string) => void) => (
    <div
      className="mx-auto flex w-full min-w-0 max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 empty:hidden"
      data-book-reader-tools
    >
      {savedExit &&
      workHref &&
      (visit.address.kind !== 'chapter' || !bookHref || (workReturn && workReturn !== bookHref)) ? (
        <a className={action} href={workHref}>
          <BookOpen aria-hidden className="size-4" />
          {workExitLabel}
        </a>
      ) : null}
      {!returnToOpening && openingLink(leave)}
      {viewer.kind === 'anonymous' && visit.address.kind === 'chapter' && location && (
        <a className={action} href={websiteSignInHref(hostedBookHref(bookId, locale, location.search))}>
          <LogIn aria-hidden className="size-4" />
          {m.account_sign_in({}, options)}
        </a>
      )}
    </div>
  );
  const publicationActions = (
    <div
      className="mx-auto flex w-full min-w-0 max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 empty:hidden"
      data-book-reader-tools
    >
      {chapterDownloads}
      {downloadHref && visit.address.kind === 'chapter' && offlineBookHref(visit.address, locale) === downloadHref ? (
        <NativeBookDownload key={downloadHref} href={downloadHref} locale={locale} />
      ) : null}
      {visit.epubExportHref ? (
        <EpubDownload
          key={visit.epubExportHref}
          href={visit.epubExportHref}
          locale={locale}
          className={action}
          session={session}
        />
      ) : null}
      {visit.printHref ? (
        <a className={action} href={visit.printHref}>
          <Printer aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_print_view({}, options)}
        </a>
      ) : null}
    </div>
  );
  return (
    <div className="min-w-0">
      <NativeHostedBookReader
        exit={
          savedReturnLink ??
          (workReturnLink || catalogueReturnLink ? (
            <nav aria-label={catalogueReturnLink ? m.book_reader_catalogues_heading({}, options) : workExitLabel}>
              {workReturnLink ?? catalogueReturnLink}
            </nav>
          ) : returnToOpening ? (
            openingLink
          ) : visit.address.kind === 'chapter' ? (
            <a className={linkClass} href={localizeHref('/books', { locale })}>
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              <span className={exitLabel}>{m.rw_home_books({}, options)}</span>
            </a>
          ) : null)
        }
        address={visit.address}
        ordinarySubject={
          location && !memo && savedExit?.preview !== 'passages' && !location.search.start
            ? (subjectId ?? null)
            : undefined
        }
        {...(bookHref || fromRecord
          ? {
              destinations: {
                bookHref,
                lookupScope: JSON.stringify([readingScope, subjectId, workReturn]),
                navigate,
                chapter: async (page: BookChapterPage, signal: AbortSignal, cursor?: string) => {
                  const { resolveReaderChapter } = await import('./native-chapter-record');
                  signal.throwIfAborted();
                  return resolveReaderChapter({
                    data: {
                      address: page.address,
                      subjectId: subjectId ?? null,
                      chapter: hostedChapterNumber(page) ?? null,
                      workReturn: workReturn ?? null,
                      ...(cursor && { cursor }),
                      locale,
                      viewer,
                    },
                    signal,
                  });
                },
              },
            }
          : {})}
        publicationLinks={publicationLinks}
        publicationActions={publicationActions}
        otherPublications={
          subjectId && (
            <OtherPublications
              key={JSON.stringify([readingScope, subjectId])}
              subjectId={subjectId}
              catalogueId={bookId}
              title={visit.admission.publicationTitle}
              locale={locale}
              workReturn={workReturn}
            />
          )
        }
        contentsNote={visit.estimates && contentsEstimate(visit.estimates, locale)}
        interactiveReading={
          visit.narrataPlayHref ? { href: visit.narrataPlayHref, label: narrataPlayLabel(locale) } : undefined
        }
        renderContents={
          gamebook
            ? (address, chapters) => (
                <GamebookContents
                  address={address}
                  locale={locale}
                  returnToChapters={coordinates.chaptersSelected()}
                  onChapters={coordinates.selectChapters}
                  route={
                    <Suspense fallback={<p role="status">{m.book_reader_loading({}, options)}</p>}>
                      <GamebookRoutePanel {...gamebook} />
                    </Suspense>
                  }
                >
                  {chapters}
                </GamebookContents>
              )
            : undefined
        }
        renderRecovery={renderRecovery}
        currentPublicationLink={
          <a
            href={currentContentsHref}
            className={cn(linkClass, 'underline')}
            onClick={(event) => {
              if (!ordinaryActivation(event)) return;
              event.preventDefault();
              coordinates.captureFocus(event.detail === 0 ? { kind: 'heading' } : null, false, headScope);
              navigate(currentContentsHref);
            }}
          >
            {visit.address.kind === 'chapter'
              ? m.book_reader_contents({}, options)
              : m.knowledge_current_open({}, options)}
          </a>
        }
        renderCurrentChapter={(page, isCurrent) => (
          <CurrentChapterAction page={page} current={isCurrent} viewer={viewer} locale={locale} navigate={open} />
        )}
        renderQuote={(page, current, article) => (
          <ChapterQuote
            navigate={open}
            viewer={viewer}
            key={JSON.stringify(page.address)}
            page={page}
            current={current}
            article={article}
            locale={locale}
          />
        )}
        renderChapterActions={(page, isCurrent) => (
          <ChapterActions
            page={page}
            viewer={viewer}
            verification={reportVerification}
            isCurrent={isCurrent}
            locale={locale}
          />
        )}
        contentsReturn={visit.contentsReturn}
        admission={admission}
        locale={locale}
        hrefForAddress={(address, contentsReturn) =>
          withBookCatalogueReturn(
            hostedBookAddressHref(address, locale, contentsReturn ?? origin, visit.subjectId, workReturn),
            catalogueReturn,
          )
        }
        onNavigate={open}
        {...(replaceChapter && readingScope
          ? {
              crossing: (turn: ChapterTurn) => coordinates.crossing.pendingFor(readingScope, turn),
              stageTurn: (turn: ChapterTurn) => {
                const destination = turn.page.address;
                const origin =
                  coordinates.contents.outline.origin(destination.selection.occurrenceId) ?? visit.contentsReturn;
                const href = withBookCatalogueReturn(
                  hostedBookAddressHref(destination, locale, origin, visit.subjectId, workReturn),
                  catalogueReturn,
                );
                coordinates.captureFocus(null);
                void coordinates.crossing.replace(readingScope, turn, href, replaceChapter);
              },
            }
          : {})}
        {...(arrival ? { arrival } : {})}
        onReload={reread}
        contentsNavigation={coordinates.contents}
        prepareContentsScope={prepareContentsScope}
        {...(focusOnRead !== undefined ? { focusOnRead } : {})}
        {...(renderProgress !== undefined ? { renderProgress } : {})}
        renderDiscussion={(page, isCurrent) => {
          const work = catalogueReturn?.subjectId === subjectId ? catalogueReturn : null;
          const { publication, selection } = page.address;
          const sourcePost =
            'postId' in selection.body &&
            !!page.currentReleaseRevisionId &&
            page.currentReleaseRevisionId === publication.releaseRevisionId &&
            page.currentStructureRevisionId === publication.structureRevisionId;
          return work || sourcePost ? (
            <HostedBookDiscussion
              address={page.address}
              origin={work}
              sourcePost={sourcePost}
              locale={locale}
              viewer={viewer}
              isCurrent={isCurrent}
              navigate={navigate}
            />
          ) : null;
        }}
        {...(viewer.kind === 'session' && (subjectId || visit.address.kind === 'chapter')
          ? {
              renderCheckpoint: (
                page: BookPage,
                isCurrent: () => boolean,
                position: ReaderPassagePosition,
                ending: HTMLElement | null,
              ) => {
                const chapter = page.kind === 'chapter' ? passageBookmarkChapterOf(page) : null;
                return (
                  <>
                    {subjectId && (
                      <HostedBookCheckpoint
                        openChapter={open}
                        ending={ending}
                        returnToList={savedExit?.preview === false ? savedExit.go : undefined}
                        fromChapterStart={!!memo || location?.search.start === 'chapter'}
                        onSaved={savedExit?.saved}
                        subjectId={subjectId}
                        viewer={viewer.subject}
                        page={page}
                        position={position}
                        workReturn={workReturn}
                        catalogueReturn={catalogueReturn}
                        locale={locale}
                        isCurrent={isCurrent}
                        reload={reload}
                        navigate={(href, keyboard) => {
                          coordinates.captureFocus(keyboard ? { kind: 'heading' } : null);
                          navigate(href);
                        }}
                      />
                    )}
                    {chapter && page.kind === 'chapter' && passageOwner && (
                      <PassageDestination
                        title={page.title}
                        key={JSON.stringify([passageOwner, chapter])}
                        locale={locale}
                        position={position}
                        isCurrent={isCurrent}
                        take={(back) =>
                          memo?.take(page) ??
                          coordinates.passage.take(passageOwner, page, back) ??
                          (savedExit?.preview === 'passages' ? savedExit.take(page) : undefined)
                        }
                        returnTo={({ address, href }) => {
                          coordinates.stagePassage(passageOwner, address, href);
                          navigate(href);
                        }}
                      />
                    )}
                  </>
                );
              },
              renderBookmarks: (page: BookChapterPage, isCurrent: () => boolean, position: ReaderPassagePosition) => {
                const chapter = passageBookmarkChapterOf(page);
                if (!chapter) return null;
                const reopen = (address: DevicePassageAddress) => {
                  if (!passageOwner || !isCurrent()) return;
                  const href = withBookCatalogueReturn(
                    hostedBookHref(address.catalogueId, locale, {
                      view: 'chapter',
                      subject: subjectId,
                      release: address.publicationRevisionId,
                      occurrence: address.occurrenceId,
                      bodyLanguage: address.bodyLanguage,
                      ...bodySearch(checkpointBody(address)),
                      ...hostedBookLanguageSearch(page.address, address.catalogueId),
                      workReturn,
                    }),
                    catalogueReturn,
                  );
                  const block = position.bookmark();
                  coordinates.stagePassage(
                    passageOwner,
                    address,
                    href,
                    block
                      ? {
                          address: { ...chapter, documentPosition: { blockId: block.blockId, offset: 0 } },
                          href: withBookCatalogueReturn(
                            hostedBookAddressHref(page.address, locale, origin, subjectId, workReturn),
                            catalogueReturn,
                          ),
                        }
                      : undefined,
                  );
                  navigate(href);
                };
                return (
                  <>
                    <AccountPassageBookmarks
                      page={page}
                      openChapter={open}
                      title={page.title}
                      reopen={reopen}
                      key={viewer.subject}
                      chapter={chapter}
                      viewer={viewer.subject}
                      locale={locale}
                      isCurrent={isCurrent}
                      position={position}
                    />
                    {passageOwner && (
                      <DevicePassageBookmarks
                        key={passageOwner}
                        chapter={chapter}
                        page={page}
                        viewer={viewer.subject}
                        locale={locale}
                        isCurrent={isCurrent}
                        position={position}
                        reopen={reopen}
                      />
                    )}
                  </>
                );
              },
            }
          : {})}
      />
    </div>
  );
}
