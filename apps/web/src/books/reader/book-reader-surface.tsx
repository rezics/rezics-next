import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { PublicByline } from './public-byline';
import { ReadingLink } from './reading-link';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { QueryClientContext } from '@tanstack/react-query';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { BookOpen, ChevronRight, GitBranch, List, X } from 'lucide-react';
import {
  Component,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import { readerSessionSource, useReaderVisit } from '../../reader/lifetime';
import type { ReadCredentialMode } from '../../reader/lifetime/contract';
import { AtlasDisclosureProvider } from '../../atlas/disclosure';
import { hostedChapterNumber } from './chapter-number';
import { BookOutlineView } from './outline';
import { dismissReadingDisclosure, ReaderWorkspace } from './reader-workspace';
import { bookDisplayAttributes, BookDisplaySettings, useBookDisplay } from './display-settings';
import { useReaderControls } from './reading-controls';
import { useReadingLayout } from './reading-layout';
import { ReadingBookmarks } from './reading-bookmarks';
import { ReadingContents } from './reading-contents';
import { ReadingTools } from './reading-tools';
import { useReadingTitles, type ReadingDestinations } from './reading-titles';
import { sameBookLanguagePreference } from './languages';
import { BookLanguageControls } from './language-controls';
import { pageGeometry, pageStrip } from './page-position';
import { readingChoicePending, useContinuousReading, type ChapterTurn } from './continuous-reading';
import { ChapterProgress } from './chapter-progress';
import { useChapterReturn } from './chapter-return';
import { PostReadingBody } from '../../threads/reading-body';
import type { BookContentsMovement, BookContentsNavigation } from './contents-navigation';
import { createCheckpointPosition, type ReaderPassagePosition } from './checkpoint-position';
import { createBookReader, type BookReader, type BookReaderNavigation, type BookReaderFocus } from './reader-state';
import {
  uninstalledHostedBookSource,
  samePublication,
  type BookAddress,
  type BookPage,
  type BookChapterPage,
  type BookContentsPage,
  type BookContentsAddress,
  type BookChapterAddress,
  type HostedBookSource,
} from './source';
import { ChapterFind } from './chapter-find';

const control = 'ui-control text-start';
const readingControl = 'ui-control-sm text-start';
const offlinePublicRevision = () => 0;
const focusable = 'rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';
export type HostedBookReaderProps = {
  address: BookAddress;
  source?: HostedBookSource;
  locale?: string;
  /** Host publication/target/viewer admission identity; replacement retires equal body bytes. */
  readingIdentity: unknown;
  /** An admitted anonymous read survives the browser's first session lookup. */
  credentialMode?: ReadCredentialMode | 'offline-public';
  /** Optional installed canonical route mapper. The reader invents no Content URLs. */
  hrefForAddress?: (address: BookAddress, contentsReturn?: BookContentsAddress | null) => string | null;
  /** One bounded originating contents position supplied by the route. */
  contentsReturn?: BookContentsAddress | null;
  onNavigate?: BookReaderNavigation;
  /** A routed reader must accept the exact incoming page under a fresh, matching visit. */
  stageTurn?: (turn: ChapterTurn) => void;
  arrival?: ChapterTurn;
  crossing?: (turn: ChapterTurn) => boolean;
  onReload?: (focus?: BookReaderFocus) => void;
  /** Explicitly revealed outline and bounded return coordinates, scoped by the route host. */
  contentsNavigation?: BookContentsNavigation;
  /** Establish a route-owned scope at mount; return the generation only when it was replaced. */
  prepareContentsScope?: () => number | undefined;
  focusOnRead?: { focus: BookReaderFocus; owner: Element | null };
  /** Returning to an opening can retain the current chapter position just like the Tools action. */
  exit?: ReactNode | ((leave: (href: string) => void) => ReactNode);
  /** Chapter actions resolve the currently displayed text only when activated. */
  destinations?: ReadingDestinations;
  /** Publication-level destinations supplied by the route, including the server render. */
  publicationLinks?: ReactNode | ((leave: (href: string) => void) => ReactNode);
  publicationActions?: ReactNode | ((leave: (href: string) => void) => ReactNode);
  /** A localized summary for the admitted publication's root contents. */
  contentsNote?: string | undefined;
  /** Only online Contents with a linked Subject can offer another catalogue. */
  otherPublications?: ReactNode;
  /** An alternate reading mode for this exact release, independent of the chapter checkpoint. */
  interactiveReading?: { href: string; label: string } | undefined;
  /** Interactive publications can present the native outline and checkpoint as one tab. */
  renderContents?: ((address: BookContentsAddress, chapters: ReactNode) => ReactNode) | undefined;
  /** Independent route to current contents, outside the frozen reader's selection and cursor history. */
  currentPublicationLink?: ReactNode;
  /** Only an admitted older online chapter can request the same placement in another publication. */
  renderCurrentChapter?: (page: BookChapterPage, isCurrent: () => boolean) => ReactNode;
  /** A route can leave a refused selection without reopening it through ordinary Contents navigation. */
  renderRecovery?: (retrySelection: boolean) => ReactNode;
  /** Only the ordinary installed reading route offers a temporary tab return. */
  ordinarySubject?: string | null | undefined;
  /** Native Library checkpoint controls share the admitted page lifetime. */
  renderCheckpoint?: (
    page: BookPage,
    isCurrent: () => boolean,
    position: ReaderPassagePosition,
    ending: HTMLElement | null,
  ) => ReactNode;
  /** Private named passages are independent of the single saved reading position. */
  renderBookmarks?: (page: BookChapterPage, isCurrent: () => boolean, position: ReaderPassagePosition) => ReactNode;
  /** The installed host can offer discussion navigation for the currently admitted chapter. */
  renderDiscussion?: (page: BookChapterPage, isCurrent: () => boolean) => ReactNode;
  /** Only the online route supplies a citation destination for a selected passage. */
  renderQuote?: (page: BookChapterPage, isCurrent: () => boolean, article: RefObject<HTMLElement | null>) => ReactNode;
  /** Share and report actions require a current chapter read by the online host. */
  renderChapterActions?: (page: BookChapterPage, isCurrent: () => boolean) => ReactNode;
  /** An admitted region rendered by the existing Commerce progress/resume owner. */
  renderProgress?: (page: BookChapterPage, isCurrent: () => boolean) => ReactNode;
};

/** A mounted reader usable with a supplied native projection source, without a second Studio/editor. */
type OnlineFeatures = {
  PostReadingBody: typeof import('../../threads/hosted-reading-body').PostReadingBody;
  freePassage: typeof import('../../narrata/free-passage').freePassage;
  renderBookAtlas: typeof import('./atlas').renderBookAtlas;
  ChapterManuscriptDetails: typeof import('./book-subjects').ChapterManuscriptDetails;
};

export function BookReaderSurface({
  address,
  source = uninstalledHostedBookSource,
  locale = getLocale(),
  readingIdentity,
  credentialMode = 'session',
  contentsReturn,
  contentsNavigation,
  prepareContentsScope,
  onNavigate,
  stageTurn,
  arrival,
  crossing,
  onReload,
  focusOnRead,
  ...props
}: HostedBookReaderProps & { online?: OnlineFeatures }) {
  const client = useContext(QueryClientContext);
  const session = useMemo(() => readerSessionSource(client), [client]);
  const offline = credentialMode === 'offline-public';
  const sessionRevision = offline
    ? offlinePublicRevision
    : credentialMode === 'anonymous'
      ? session.publicReadSnapshot
      : session.snapshot;
  const addressKey = JSON.stringify(address);
  const boundary = useRef<{
    source: HostedBookSource;
    addressKey: string;
    locale: string;
    readingIdentity: unknown;
    credentialMode: NonNullable<HostedBookReaderProps['credentialMode']>;
    publication: BookAddress['publication'];
    languagePreference: BookAddress['languagePreference'];
    contentsNavigation: BookContentsNavigation | undefined;
  } | null>(null);
  const readLocale = useCallback(() => locale, [locale]);
  const owner = useMemo(() => ({}), [source, addressKey, locale, readingIdentity, credentialMode]);
  const incarnation = useRef({ owner, generation: 0 });
  if (incarnation.current.owner !== owner)
    incarnation.current = { owner, generation: incarnation.current.generation + 1 };
  const route = useReaderVisit(`${addressKey}:${incarnation.current.generation}`, locale, readLocale);
  const [reopening, setReopening] = useState<{ owner: object; address: BookAddress } | null>(null);
  const openingAddress = reopening?.owner === owner ? reopening.address : address;
  const transition = useMemo(
    () => ({ active: arrival, departing: undefined as ChapterTurn | undefined }),
    [owner, arrival],
  );
  // The outgoing reader can remain on screen only for its own exact, in-flight replacement.
  const handingOff = () => !!transition.departing && !!crossing?.(transition.departing);
  const reader = useMemo(() => {
    const sessionVersion = sessionRevision();
    return createBookReader(source, openingAddress, locale, () => sessionRevision() === sessionVersion, {
      routeCurrent: () => route.isCurrent() || handingOff(),
      ...(!reopening && arrival ? { initialChapter: arrival.page } : {}),
      ...(contentsNavigation !== undefined ? { contentsNavigation } : {}),
      ...(contentsReturn !== undefined ? { contentsReturn } : {}),
      ...(onNavigate !== undefined ? { navigate: onNavigate } : {}),
      ...(onReload !== undefined ? { reload: onReload } : {}),
      ...(focusOnRead !== undefined ? { initialFocus: focusOnRead.focus } : {}),
    });
  }, [
    source,
    addressKey,
    locale,
    readingIdentity,
    sessionRevision,
    transition,
    route,
    reopening,
    owner,
    contentsNavigation,
    prepareContentsScope,
  ]);
  useLayoutEffect(() => {
    const disconnect = reader.connect(() => {
      const former = boundary.current;
      boundary.current = {
        source,
        addressKey,
        locale,
        readingIdentity,
        credentialMode,
        publication: address.publication,
        languagePreference: address.languagePreference,
        contentsNavigation,
      };
      const scopeGeneration = prepareContentsScope?.();
      if (scopeGeneration !== undefined) return scopeGeneration;
      if (
        former &&
        former.contentsNavigation === contentsNavigation &&
        (former.locale !== locale ||
          former.credentialMode !== credentialMode ||
          !sameBookLanguagePreference(former.languagePreference, address.languagePreference) ||
          !samePublication(former.publication, address.publication) ||
          (former.addressKey === addressKey &&
            (former.source !== source || former.readingIdentity !== readingIdentity)))
      ) {
        contentsNavigation?.retire();
        return contentsNavigation?.generation();
      }
    });
    const stopSession = offline ? undefined : session.subscribe(reader.current);
    return () => {
      stopSession?.();
      disconnect();
    };
  }, [reader, session, credentialMode, offline]);
  useLayoutEffect(() => {
    if (!route.current() && !handingOff()) reader.retire();
  });
  return (
    <BookReaderView
      {...props}
      reader={reader}
      source={source}
      transition={transition}
      stageTurn={
        onNavigate
          ? stageTurn &&
            ((turn) => {
              transition.departing = turn;
              stageTurn(turn);
            })
          : (turn) => {
              transition.active = turn;
              reader.enterNeighbour(turn.page, turn.forward);
            }
      }
      offline={offline}
      {...(contentsReturn ? { contentsReturn } : {})}
      {...(source.languages ? { languageSource: source.languages } : {})}
      locale={locale}
      {...(focusOnRead !== undefined ? { focusOwner: focusOnRead.owner } : {})}
      restart={() => {
        if (onReload) {
          onReload();
          return;
        }
        if (route.current()) setReopening({ owner, address: reader.getSnapshot().address });
      }}
    />
  );
}

type ViewProps = Pick<
  HostedBookReaderProps,
  | 'hrefForAddress'
  | 'contentsReturn'
  | 'exit'
  | 'publicationActions'
  | 'destinations'
  | 'publicationLinks'
  | 'contentsNote'
  | 'otherPublications'
  | 'interactiveReading'
  | 'renderContents'
  | 'currentPublicationLink'
  | 'renderCurrentChapter'
  | 'renderRecovery'
  | 'renderProgress'
  | 'renderCheckpoint'
  | 'ordinarySubject'
  | 'renderBookmarks'
  | 'renderDiscussion'
  | 'renderQuote'
  | 'renderChapterActions'
> & {
  online?: OnlineFeatures;
  reader: BookReader;
  source: HostedBookSource;
  transition: { active: ChapterTurn | undefined };
  stageTurn: HostedBookReaderProps['stageTurn'];
  offline: boolean;
  locale: string;
  restart: () => void;
  focusOwner?: Element | null;
  languageSource?: import('./languages').BookLanguageSource;
};

function BookReaderView({
  reader,
  source,
  transition,
  stageTurn,
  locale,
  restart,
  hrefForAddress,
  contentsReturn,
  exit: exitAction,
  publicationActions,
  publicationLinks,
  destinations,
  contentsNote,
  otherPublications,
  interactiveReading,
  renderContents,
  currentPublicationLink,
  renderCurrentChapter,
  renderRecovery,
  renderProgress,
  renderCheckpoint,
  ordinarySubject,
  renderBookmarks,
  renderDiscussion,
  renderChapterActions,
  renderQuote,
  focusOwner,
  languageSource,
  offline,
  online,
}: ViewProps) {
  const state = useSyncExternalStore(reader.subscribe, reader.getSnapshot, reader.getSnapshot);
  const options = { locale: locale as never };
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLElement>(null);
  const article = useRef<HTMLElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const intent = useMemo<{ current: { owner: Element | null } | null; resume: boolean }>(
    () => ({
      current: focusOwner === undefined ? null : { owner: focusOwner },
      resume: !!focusOwner?.matches('a[data-slot="checkpoint-resume"]'),
    }),
    [reader],
  );
  const display = useBookDisplay();
  const page = state.page;
  const [ending, setEnding] = useState<HTMLDivElement | null>(null);
  const selectedRelease = page?.address.publication.releaseRevisionId;
  const earlierRelease =
    state.state === 'ready' &&
    !offline &&
    selectedRelease &&
    page?.currentReleaseRevisionId &&
    selectedRelease !== page.currentReleaseRevisionId;
  const isPageCurrent = useCallback(
    () => reader.canShow() && reader.getSnapshot() === state && state.state === 'ready',
    [reader, state],
  );
  const arrival = page && transition.active?.page === page ? transition.active : undefined;
  useLayoutEffect(() => {
    if (page && !arrival) transition.active = undefined;
  }, [transition, arrival, page]);
  const layoutOwner = useReadingLayout();
  const { layout } = layoutOwner;
  const paged = layout.mode === 'paged';
  const active = page?.kind === 'chapter' && state.state === 'ready' ? page : null;
  const controls = useReaderControls(active, isPageCurrent, arrival?.immersive);
  const rtl = active?.direction === 'rtl' || (active?.direction === 'auto' && article.current?.matches(':dir(rtl)'));
  const flow = useContinuousReading({
    page: active,
    source,
    locale,
    root,
    article,
    current: isPageCurrent,
    arrival,
    turn: !offline ? stageTurn : undefined,
    layout,
    typography: JSON.stringify(display.display),
    hide: () => controls.show(false),
  });
  const { edge } = flow;
  const turnPage = (forward: boolean) => {
    if (!stageTurn && !offline && active) {
      const sheet = article.current && pageStrip(article.current);
      if (sheet) {
        const { index, count } = pageGeometry(sheet);
        if (forward ? index < count - 1 : index > 0) return flow.step(forward);
      }
      const step = forward ? active.next : active.previous;
      if (step.state === 'available') reader.openChapter(step.address);
    } else flow.step(forward);
  };
  const checkpointPosition = useMemo(
    () => createCheckpointPosition(page, article, isPageCurrent, intent.resume ? heading : undefined, !!arrival),
    [page, isPageCurrent, intent, arrival],
  );
  const act = (action: (focus: BookReaderFocus) => void, keyboard = true) => {
    if (!reader.current() || reader.getSnapshot() !== state) return;
    intent.current = keyboard ? { owner: document.activeElement } : null;
    action(keyboard ? { kind: 'heading' } : null);
  };
  const navigate = (address: BookAddress, movement: BookContentsMovement = 'level', keyboard = true) =>
    act((focus) => {
      if (address.kind === 'chapter') reader.openChapter(address, focus);
      else reader.openContents(address, movement, focus);
    }, keyboard);
  const changeLanguage = useCallback(
    (address: import('./source').BookChapterAddress, keyboard: boolean) => {
      if (!reader.current() || reader.getSnapshot() !== state) return;
      intent.current = keyboard ? { owner: document.activeElement } : null;
      reader.openChapter(address, keyboard ? { kind: 'heading' } : null);
    },
    [reader, state, intent],
  );
  const currentPage = useRef(page);
  currentPage.current = page;

  useEffect(() => {
    // Changing focus during a request cancels its later focus transfer.
    const moved = (event: FocusEvent) => {
      if (!intent.current) return;
      const owner = intent.current.owner;
      if (event.target !== owner && !(event.target === document.body && !owner?.isConnected)) intent.current = null;
    };
    const cancel = () => {
      intent.current = null;
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
      intent.current = null;
    };
  }, [reader]);
  useLayoutEffect(() => {
    if (!state.focus || !intent.current || state.state === 'loading') return;
    const pending = intent.current;
    const frame = requestAnimationFrame(() => {
      if (!reader.current() || reader.getSnapshot() !== state || intent.current !== pending) return;
      const active = document.activeElement;
      if (active !== pending.owner && !(active === document.body && !pending.owner?.isConnected)) return;
      const row =
        state.focus?.kind === 'occurrence' && state.focus.occurrenceId
          ? rows.current.get(state.focus.occurrenceId)
          : null;
      // The same placement can offer a different translation from the pinned chapter.
      const target = row?.getAttribute('aria-current') === 'location' ? row : heading.current;
      intent.current = null;
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [reader, state]);
  useLayoutEffect(() => checkpointPosition.connect(), [checkpointPosition]);
  const chapterReturn = useChapterReturn(
    !offline && page?.kind === 'chapter' && state.state === 'ready' ? page : null,
    locale,
    root,
    checkpointPosition,
    isPageCurrent,
    ordinarySubject,
  );

  const titles = useReadingTitles(
    page?.kind === 'chapter' ? page : null,
    locale,
    active && !offline ? destinations : undefined,
    isPageCurrent,
    chapterReturn.leave,
  );
  const labels = {
    contents: m.book_reader_contents({}, options),
    unavailable: m.book_reader_unavailable({}, options),
  };
  const localHref = (supplied?: string | null) =>
    supplied?.startsWith('/') && !supplied.startsWith('//') && !/[\\\s]/.test(supplied) ? supplied : null;
  const destination: BookDestination = (target, title, extra) => {
    const selected =
      target.kind === 'contents' && state.address.selection
        ? { ...target, selection: state.address.selection }
        : target;
    const address =
      selected.kind === 'contents' ? reader.resolveContents(selected, extra?.movement ?? 'level') : selected;
    const origin = address.kind === 'chapter' ? reader.outline.origin(address.selection.occurrenceId) : null;
    const supplied = hrefForAddress?.(address, origin ? { ...origin, selection: address.selection } : undefined);
    // Only the host's origin-local canonical addresses can become native links.
    const href = localHref(supplied);
    const appearance = extra?.appearance ?? 'control';
    const variant = extra?.selected ? 'secondary' : appearance === 'control' ? 'outline' : 'ghost';
    const layout =
      appearance === 'breadcrumb'
        ? 'min-w-0 shrink justify-start px-1 font-normal text-muted-foreground [&_bdi]:min-w-0 [&_bdi]:wrap-anywhere'
        : appearance === 'row'
          ? 'w-full min-w-0 justify-between gap-3 rounded-md px-2 py-2 font-normal aria-current:font-medium'
          : '';
    const size = appearance === 'control' ? 'default' : 'sm';
    const className = cn(size === 'sm' ? readingControl : control, layout);
    const ref = (element: HTMLElement | null) => {
      if (!extra?.row) return;
      if (element) rows.current.set(extra.row, element);
      else rows.current.delete(extra.row);
    };
    return href ? (
      <a
        href={href}
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        aria-current={extra?.selected ? 'location' : undefined}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            event.shiftKey
          )
            return;
          event.preventDefault();
          navigate(address, extra?.movement, event.detail === 0);
        }}
      >
        {title}
      </a>
    ) : (
      <Button
        ref={ref}
        type="button"
        variant={variant}
        size={size}
        className={className}
        aria-current={extra?.selected ? 'location' : undefined}
        onClick={(event) => {
          navigate(address, extra?.movement, event.detail === 0);
        }}
      >
        {title}
      </Button>
    );
  };

  useEffect(() => {
    if (!active) return;
    const key = (event: KeyboardEvent) => {
      if (
        !reader.current() ||
        currentPage.current !== active ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !root.current ||
        readingChoicePending(root.current) ||
        !(event.target instanceof Element) ||
        // A route change can leave focus on the shell's main region until the first reader action.
        (!root.current.contains(event.target) &&
          event.target !== document.body &&
          event.target !== root.current.closest('main')) ||
        event.target.closest(
          'input,textarea,select,button,a,summary,audio[controls],video[controls],[data-slot="subject-map"],' +
            '[contenteditable]:not([contenteditable="false"]),[role=button],[role=textbox],[role=slider],[role=combobox],' +
            '[role=menu],[role=listbox],[role=tree],[role=tablist],[role=radiogroup],[role=toolbar],[role=grid]',
        )
      )
        return;
      const direction =
        active.direction === 'auto' ? getComputedStyle(article.current ?? root.current).direction : active.direction;
      const forward =
        event.key === (direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight') ||
        (paged && ['PageDown', 'ArrowDown', ' '].includes(event.key));
      const backward =
        event.key === (direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft') ||
        (paged && ['PageUp', 'ArrowUp'].includes(event.key));
      if (!forward && !backward) return;
      if (!paged && (event.repeat || offline || (forward ? active.next : active.previous).state !== 'available'))
        return;
      event.preventDefault();
      // A spread moves inside the sheet, so window coordinates can stay unchanged.
      checkpointPosition.cancelRestore();
      turnPage(forward);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [reader, active, paged, offline, stageTurn, checkpointPosition]);

  const edgeNotice = edge ? (
    <div
      className={cn(
        'fixed inset-x-1 z-10 mx-auto flex w-fit max-w-[min(40rem,96%)] max-h-[40dvh] overflow-y-auto flex-wrap items-center justify-center gap-2 rounded-md border bg-background px-3 py-1 text-sm shadow-sm',
        edge.side === 'next' ? 'bottom-14' : 'top-14',
      )}
      role="status"
      data-slot="chapter-edge"
    >
      <div className="min-w-0 flex-1 text-start wrap-anywhere">
        <bdi className="block font-semibold">{edge.title}</bdi>
        {!edge.result
          ? m.book_reader_loading({}, options)
          : edge.result.state === 'denied'
            ? m.book_reader_denied({}, options)
            : edge.result.state === 'changed'
              ? m.book_reader_changed({}, options)
              : edge.result.state === 'unavailable'
                ? m.book_reader_unavailable({}, options)
                : m.book_reader_selection_unavailable({}, options)}
      </div>
      {edge.result?.state === 'unavailable' && (
        <Button type="button" size="sm" variant="outline" className="ui-control" onClick={flow.retry}>
          {m.book_reader_retry({}, options)}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={m.library_entry_reading_close({}, options)}
        onClick={flow.dismiss}
      >
        <X aria-hidden="true" className="size-4" />
      </Button>
    </div>
  ) : null;
  const title =
    page?.title ??
    (state.address.kind === 'contents' ? m.book_reader_contents({}, options) : m.book_reader_title({}, options));
  const rootContents = page
    ? {
        kind: 'contents' as const,
        publication: page.address.publication,
        parentOccurrenceId: null,
        cursor: null,
        selection: page.address.selection,
        ...(page.address.languagePreference ? { languagePreference: page.address.languagePreference } : {}),
      }
    : null;
  const rootPage = page?.kind === 'contents' && page.address.parentOccurrenceId === null;
  const note =
    contentsNote &&
    rootPage &&
    state.state === 'ready' &&
    !offline &&
    !page.address.languagePreference &&
    selectedRelease &&
    selectedRelease === page.currentReleaseRevisionId &&
    page.address.publication.structureRevisionId === page.currentStructureRevisionId
      ? contentsNote
      : null;
  const story = !offline && state.state === 'ready' && page?.kind === 'chapter' ? interactiveReading : undefined;
  const chapterHref = (address: BookChapterAddress) => {
    const origin = reader.outline.origin(address.selection.occurrenceId) ?? contentsReturn;
    return localHref(hrefForAddress?.(address, origin ? { ...origin, selection: address.selection } : undefined));
  };
  const visitChapter = (address: BookChapterAddress, keyboard: boolean) => navigate(address, 'exact', keyboard);
  const exit = typeof exitAction === 'function' ? exitAction(chapterReturn.leave) : exitAction;
  const links =
    !offline && (page || state.state === 'idle' || state.state === 'loading')
      ? typeof publicationLinks === 'function'
        ? publicationLinks(chapterReturn.leave)
        : publicationLinks
      : null;
  const offers =
    !offline && (page || state.state === 'idle' || state.state === 'loading')
      ? typeof publicationActions === 'function'
        ? publicationActions(chapterReturn.leave)
        : publicationActions
      : null;
  const checkpoint =
    page && renderCheckpoint ? (
      <ProgressRegion key={JSON.stringify(page.address)} unavailable={m.book_reader_progress_unavailable({}, options)}>
        <CheckpointOwner
          ending={ending}
          render={renderCheckpoint}
          page={page}
          current={isPageCurrent}
          position={checkpointPosition}
        />
      </ProgressRegion>
    ) : null;
  const trail =
    page && rootContents && !rootPage && !offline ? (
      <ChapterTrail
        page={page}
        label={m.book_reader_context({}, options)}
        fullPath={m.book_reader_full_path({}, options)}
        rootLink={destination(rootContents, m.book_reader_root({}, options), { appearance: 'breadcrumb' })}
        destination={destination}
      />
    ) : null;
  const outline = (
    <BookOutlineView
      reader={reader}
      locale={locale}
      page={page}
      selection={state.address.selection}
      destination={destination}
      registerRow={(id, element) => {
        if (element) rows.current.set(id, element);
        else rows.current.delete(id);
      }}
    />
  );
  const chapters = page?.kind === 'contents' && (
    <>
      {renderContents && checkpoint}
      <Contents
        otherPublications={state.state === 'ready' && !offline && otherPublications}
        page={page}
        locale={locale}
        destination={destination}
      />
      {outline}
    </>
  );
  const ReadingBody = online?.PostReadingBody ?? PostReadingBody;
  const body = (item: BookChapterPage, selected: boolean) => (
    <AtlasDisclosureProvider value={{ chapter: hostedChapterNumber(item) }}>
      <ReadingBody
        {...item.body}
        {...(selected && online && !offline && state.state === 'ready'
          ? {
              linkedVideos: true,
              renderExtension: story
                ? (occurrence: DocumentExtensionOccurrence) =>
                    online.freePassage(occurrence, isLocale(locale) ? locale : getLocale()) ??
                    online.renderBookAtlas(occurrence)
                : online.renderBookAtlas,
            }
          : {})}
        documentLanguage={item.language}
        documentDirection={item.direction}
        readerIdentity={item}
        isReaderCurrent={isPageCurrent}
        wideVisitKey={JSON.stringify(item.address)}
        locale={locale}
        returnFromFootnotes={selected}
      />
    </AtlasDisclosureProvider>
  );
  const adjacent = (item: BookChapterPage, side: 'previous' | 'next') => (
    <section
      key={JSON.stringify(item.address)}
      data-slot="adjacent-chapter"
      data-neighbour={side}
      inert
      dir={item.direction}
    >
      <header className="mx-auto grid w-full max-w-3xl justify-items-center text-center">
        <h2 className="max-w-[34ch] py-1 text-[1.85rem] leading-tight font-work-title font-semibold text-balance wrap-anywhere sm:py-3 sm:text-[2.625rem]">
          <bdi>{item.title}</bdi>
        </h2>
      </header>
      <div
        data-slot="adjacent-text"
        {...bookDisplayAttributes(display.display)}
        lang={item.language ?? ''}
        dir={item.direction}
        className="book-reading-display min-w-0"
      >
        {body(item, false)}
      </div>
    </section>
  );
  return (
    <>
      {page?.kind !== 'chapter' && exit && <div className="mx-auto w-full max-w-3xl">{exit}</div>}
      <ReaderWorkspace
        chapter={page?.kind === 'chapter'}
        exit={exit}
        rootRef={root}
        layout={layout}
        gestures={controls.gestures(paged, !!rtl, turnPage)}
        renderChapter={
          page?.kind === 'chapter'
            ? (header) => (
                <div data-slot="chapter-window">
                  {!paged &&
                    flow.previous
                      .slice()
                      .reverse()
                      .map((item) => adjacent(item, 'previous'))}
                  <section
                    key={JSON.stringify(page.address)}
                    data-slot="chapter-sheet"
                    data-paged={paged}
                    dir={page.direction}
                  >
                    {header}
                    {page.currentLocationUnavailable && (
                      <p role="status" className="text-sm text-muted-foreground">
                        {m.book_reader_language_location_unavailable({}, options)}
                      </p>
                    )}
                    <article
                      ref={article}
                      {...bookDisplayAttributes(display.display)}
                      aria-labelledby={headingId}
                      lang={page.language ?? ''}
                      dir={page.direction}
                      tabIndex={-1}
                      className={`book-reading-display min-w-0 ${focusable}`}
                    >
                      {body(page, true)}
                    </article>
                    {!offline && page.next.state === 'end' && (
                      <p className="book-end">{m.book_reader_last({}, options)}</p>
                    )}
                  </section>
                  {!paged && flow.next.map((item) => adjacent(item, 'next'))}
                </div>
              )
            : undefined
        }
        headingId={headingId}
        headingRef={heading}
        title={titles?.heading ?? <bdi>{title}</bdi>}
        titleNote={earlierRelease ? m.book_reader_earlier_published_version({}, options) : note}
        titleNoteAction={
          earlierRelease && page?.kind === 'chapter' && renderCurrentChapter ? (
            <PublicationChoices
              key={JSON.stringify(page.address)}
              label={m.book_reader_current_publication({}, options)}
            >
              {currentPublicationLink}
              {renderCurrentChapter(page, isPageCurrent)}
            </PublicationChoices>
          ) : earlierRelease ? (
            currentPublicationLink
          ) : null
        }
        titleLabel={
          page?.kind === 'contents' && title !== labels.contents ? (
            <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <List aria-hidden="true" className="size-4" />
              {labels.contents}
            </p>
          ) : null
        }
        identity={
          page &&
          !rootPage &&
          ((page.kind === 'contents' && page.publicationTitle !== title) ||
            story ||
            (page.kind === 'chapter' && page.byline)) ? (
            <p
              className={cn(
                'flex min-w-0 flex-wrap items-start gap-x-2 text-sm font-medium leading-relaxed',
                page.kind === 'chapter' && 'justify-center text-muted-foreground tracking-wide',
                story && 'items-center',
              )}
            >
              {page.kind !== 'chapter' && (
                <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              {page.kind === 'contents' && page.publicationTitle !== title && <bdi>{page.publicationTitle}</bdi>}
              {page.kind === 'chapter' && page.byline && (
                <PublicByline byline={page.byline} locale={locale} offline={Boolean(offline)} />
              )}
              {story && (
                <ReadingLink
                  className="ui-control-sm inline-flex min-w-0 items-center gap-1.5 px-1 text-foreground underline underline-offset-4 hover:no-underline"
                  href={story.href}
                >
                  <GitBranch aria-hidden className="size-4 shrink-0" />
                  {story.label}
                </ReadingLink>
              )}
            </p>
          ) : null
        }
        contents={page?.kind === 'contents' && trail}
        controls={
          page?.kind !== 'chapter' && (links || offers) ? (
            <>
              {links}
              {offers}
            </>
          ) : null
        }
        readingPosition={
          page?.kind === 'chapter' ? (
            <>
              {titles?.bar}
              <ReadingBookmarks
                key={'bookmarks-' + JSON.stringify(page.address)}
                groupName={headingId}
                locale={locale}
                beforeOpen={(element) => checkpointPosition.beforeTools(element)}
                checkpoint={checkpoint}
                bookmarks={
                  renderBookmarks &&
                  !offline &&
                  state.state === 'ready' && (
                    <ProgressRegion unavailable={m.book_reader_progress_unavailable({}, options)}>
                      <CheckpointOwner
                        render={renderBookmarks}
                        page={page}
                        current={isPageCurrent}
                        position={checkpointPosition}
                      />
                    </ProgressRegion>
                  )
                }
              />
              <BookDisplaySettings {...display} {...layoutOwner} locale={locale} groupName={headingId} />
              <ReadingTools
                destinations={titles?.menu}
                key={'tools-' + JSON.stringify(page.address)}
                groupName={headingId}
                locale={locale}
                endingRef={!offline && renderCheckpoint && state.state === 'ready' ? setEnding : undefined}
                find={
                  state.state === 'ready' && (
                    <ChapterFind
                      snapshot={page.body.document}
                      article={article}
                      current={isPageCurrent}
                      locale={locale}
                    />
                  )
                }
                language={
                  !offline &&
                  languageSource && (
                    <BookLanguageControls
                      source={languageSource}
                      page={page}
                      current={isPageCurrent}
                      navigate={changeLanguage}
                      locale={locale}
                    />
                  )
                }
                progress={
                  renderProgress && (
                    <ProgressRegion unavailable={m.book_reader_progress_unavailable({}, options)}>
                      <ProgressOwner render={renderProgress} page={page} current={isPageCurrent} />
                    </ProgressRegion>
                  )
                }
                discussion={!offline && renderDiscussion?.(page, isPageCurrent)}
                chapterActions={!offline && state.state === 'ready' && renderChapterActions?.(page, isPageCurrent)}
                manuscript={
                  online && !offline && state.state === 'ready' && page.manuscript && isLocale(locale) ? (
                    <div className="contents" onClick={chapterReturn.followReference}>
                      <online.ChapterManuscriptDetails
                        manuscript={page.manuscript}
                        locale={locale}
                        isCurrent={isPageCurrent}
                      />
                    </div>
                  ) : null
                }
                offers={offers}
                links={links}
              />
            </>
          ) : renderContents ? null : (
            checkpoint
          )
        }
        busy={state.state === 'loading'}
        locale={locale}
        mobileToolsHidden={controls.hidden}
      >
        {page?.kind === 'chapter' ? (
          <>
            {!offline && state.state === 'ready' && renderQuote?.(page, isPageCurrent, article)}
            {edgeNotice}
            {active && (
              <ChapterProgress
                page={active}
                locale={locale}
                flow={{ ...flow, step: turnPage }}
                paged={paged}
                rtl={!!rtl}
                offline={offline}
                href={chapterHref}
                visit={visitChapter}
                contents={
                  !offline && (
                    <ReadingContents
                      key={JSON.stringify(active.address)}
                      source={source}
                      current={isPageCurrent}
                      page={active}
                      locale={locale}
                      href={chapterHref}
                      visit={visitChapter}
                    />
                  )
                }
              />
            )}
          </>
        ) : page?.kind === 'contents' ? (
          renderContents ? (
            renderContents(page.address, chapters)
          ) : (
            chapters
          )
        ) : (
          <div className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 justify-items-start gap-4 border-y py-6 wrap-anywhere">
            {state.address.kind === 'contents' &&
            state.address.cursor &&
            state.state !== 'retired' &&
            state.state !== 'idle' &&
            state.state !== 'loading' &&
            state.state !== 'not-installed' &&
            (!renderRecovery || !state.address.selection || state.state === 'unavailable') ? (
              <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                {m.book_reader_contents_recovery({}, options)}
              </p>
            ) : null}
            <p role="status" className="max-w-prose leading-relaxed text-muted-foreground">
              {state.state === 'loading' || state.state === 'idle'
                ? m.book_reader_loading({}, options)
                : state.state === 'not-installed'
                  ? m.book_reader_not_installed({}, options)
                  : state.state === 'denied'
                    ? m.book_reader_denied({}, options)
                    : state.state === 'not-found'
                      ? m.book_reader_not_found({}, options)
                      : state.state === 'changed' || state.state === 'retired'
                        ? m.book_reader_changed({}, options)
                        : labels.unavailable}
            </p>
            {state.state !== 'loading' && state.state !== 'idle' && state.state !== 'not-installed' ? (
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button
                  className={control}
                  variant="outline"
                  onClick={(event) => {
                    if (state.state === 'retired') {
                      intent.current = event.detail === 0 ? { owner: document.activeElement } : null;
                      restart();
                    } else act((focus) => reader.retry(focus), event.detail === 0);
                  }}
                >
                  {m.book_reader_retry({}, options)}
                </Button>
                {state.state !== 'retired' && !offline && renderRecovery ? (
                  renderRecovery(state.state === 'unavailable')
                ) : state.state !== 'retired' ? (
                  <>
                    {state.address.kind === 'contents' ? (
                      state.address.cursor &&
                      destination({ ...state.address, cursor: null }, m.book_reader_first_page({}, options), {
                        movement: 'first',
                      })
                    ) : (
                      <Button
                        className={control}
                        variant="ghost"
                        onClick={(event) =>
                          act((focus) => reader.openContents(undefined, 'exact', focus), event.detail === 0)
                        }
                      >
                        {labels.contents}
                      </Button>
                    )}
                    {state.address.kind === 'contents' && state.address.selection
                      ? destination(
                          {
                            kind: 'chapter',
                            publication: state.address.publication,
                            selection: state.address.selection,
                            ...(state.address.languagePreference
                              ? { languagePreference: state.address.languagePreference }
                              : {}),
                          },
                          m.book_reader_return_chapter({}, options),
                        )
                      : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </ReaderWorkspace>
    </>
  );
}

export type BookDestination = (
  address: BookAddress,
  title: ReactNode,
  extra?: {
    selected?: boolean;
    row?: string;
    appearance?: 'control' | 'breadcrumb' | 'row';
    movement?: BookContentsMovement;
  },
) => ReactNode;

function ChapterTrail({
  page,
  label,
  rootLink,
  destination,
  fullPath,
}: {
  page: BookPage;
  label: string;
  fullPath: string;
  rootLink: ReactNode;
  destination: BookDestination;
}) {
  const ancestors = page.ancestors;
  const mobile = useIsMobile();
  const compact = ancestors.length > (mobile ? 1 : 2);
  const trail = (items: BookPage['ancestors']) =>
    items.map((ancestor) => (
      <li key={ancestor.occurrenceId} className="flex min-w-0 max-w-full items-center gap-1">
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
        {destination(ancestor.contents, <bdi>{ancestor.title}</bdi>, { appearance: 'breadcrumb' })}
      </li>
    ));
  return (
    <nav aria-label={label} className="relative -mx-1 min-w-0" onKeyDown={dismissReadingDisclosure}>
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-sm">
        <li className="min-w-0 max-w-full">{rootLink}</li>
        {compact ? (
          <li className="min-w-0 max-w-full">
            <details
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }}
            >
              <NativeDisclosureSummary
                className="ui-control-sm flex min-w-8 w-fit items-center justify-center text-muted-foreground hover:bg-muted"
                title={fullPath}
              >
                <Ellipsis aria-hidden="true" className="size-4" />
                <span className="sr-only">{fullPath}</span>
              </NativeDisclosureSummary>
              <ol className="absolute start-0 z-10 grid max-h-[40dvh] w-full max-w-sm grid-cols-1 overflow-y-auto overscroll-contain rounded-lg border bg-popover p-2 text-popover-foreground shadow-lg">
                {trail(ancestors.slice(0, -1))}
              </ol>
            </details>
          </li>
        ) : null}
        {trail(compact ? ancestors.slice(-1) : ancestors)}
      </ol>
    </nav>
  );
}

function Contents({
  otherPublications,
  page,
  locale,
  destination,
}: {
  otherPublications: ReactNode;
  page: BookContentsPage;
  locale: string;
  destination: BookDestination;
}) {
  const options = { locale: locale as never };
  // An exact body mismatch alone does not establish that the occurrence moved.
  const samePosition =
    page.selected?.state === 'moved' &&
    page.selected.contents.parentOccurrenceId === page.address.parentOccurrenceId &&
    page.rows.some((row) => 'chapter' in row && row.occurrenceId === page.address.selection?.occurrenceId);
  return page.selected && page.selected.state !== 'unavailable' ? (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-wrap items-center gap-3 border-y py-3">
      {destination(page.selected.chapter, m.book_reader_return_chapter({}, options))}
      {otherPublications}
      {page.selected.state === 'moved' && !samePosition ? (
        <>
          <p className="text-sm leading-relaxed text-muted-foreground">{m.book_reader_moved({}, options)}</p>
          {page.currentReleaseRevisionId && page.currentReleaseRevisionId === page.address.publication.releaseRevisionId
            ? destination(page.selected.contents, m.book_reader_current_location({}, options), { movement: 'exact' })
            : null}
        </>
      ) : null}
    </div>
  ) : page.selected?.state === 'unavailable' ? (
    <>
      <p role="status" className="text-sm text-muted-foreground">
        {m.book_reader_selection_unavailable({}, options)}
      </p>
      {otherPublications}
    </>
  ) : otherPublications ? (
    <div>{otherPublications}</div>
  ) : null;
}

function CheckpointOwner<Page extends BookPage>({
  render,
  page,
  current,
  position,
  ending = null,
}: {
  ending?: HTMLElement | null;
  render: (
    page: Page,
    isCurrent: () => boolean,
    position: ReaderPassagePosition,
    ending: HTMLElement | null,
  ) => ReactNode;
  page: Page;
  current: () => boolean;
  position: ReaderPassagePosition;
}) {
  return render(page, current, position, ending);
}

function ProgressOwner({
  render,
  page,
  current,
}: {
  render: NonNullable<HostedBookReaderProps['renderProgress']>;
  page: BookChapterPage;
  current: () => boolean;
}) {
  return render(page, current);
}
class ProgressRegion extends Component<{ children: ReactNode; unavailable: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="status" className="text-sm text-muted-foreground">
        {this.props.unavailable}
      </p>
    ) : (
      this.props.children
    );
  }
}

/** Looking at a saved chapter does not need a read of its current counterpart. */
function PublicationChoices({ label, children }: { label: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <NativeDisclosure
      label={label}
      className="w-full"
      onKeyDown={dismissReadingDisclosure}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      {expanded ? <div className="grid min-w-0 grid-cols-1 gap-1 text-start">{children}</div> : null}
    </NativeDisclosure>
  );
}
