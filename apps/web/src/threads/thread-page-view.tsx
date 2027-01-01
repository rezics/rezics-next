import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { ActionBar } from '@rezics/ui/toolbar';
import { ArrowLeft } from 'lucide-react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { serializeDocument } from '@rezics/document';
import { OpeningLinks } from './opening-links';
import { matchesOpening, sameSubjectOrder, type OpeningReferences } from './opening-references';
import { pathMenuEntry } from '../paths/menu';
import { postAuthorName, savedPostSource } from '../favorites/post';
import { FollowSignIn } from '../library/follow-sign-in';
import { WatchPopover } from './discussion-watch-entry';
import { publicationReturnForPlace } from './publication-return';
import { DiscussionReturn } from '../community/realm-discussion-return';
import { OtherQuestions } from '../community/realm-community/question-queue';
import { ThreadLinks } from './thread-links';
import { ThreadClassification } from './thread-classification';
import { ThreadPublicationPin } from '../community/realm-community/publication-controls';
import { mixedFeedSubjectId } from '../features/pages/subject-community-navigation';
import { threadSubjectReturn } from './thread-subject-return';
import { FavoriteButton, ThreadFavoriteProvider } from '../favorites/entry';
import { RemovedPost } from './post-removed';
import type { OpeningActions } from './thread-activity/view';
import { ReplyContext, type ReplyParentReader, type ReplyParents } from './reply-context';
import { ReviewThemePicker, type ThemeChoice } from './review-theme-picker';
import { draftFetch, InlinePostEditor } from './composer';
import { erasePost, restorePost as restorePostAction, revisePost, type WriteFailure } from './actions';
import type { ThreadSubject } from './subjects';
import type { VoteCitation } from './post-writes';
import { ConversationKind, ThreadReviewContext, publishedCitationsForPost } from './thread-reading-context';
import { RevisionProvenance } from './revision-provenance-view';
import { ReviewRatingSelection } from './review-rating-selection';
import { exactRevisionHref, exactRevisionRoute } from './exact-revision-href';
import { PostHistory } from './post-history';
import { FeedActionBar } from '../features/feed/action-bar';
import { Byline } from './byline';
import type { VerificationConfig } from '../report/contract/contribution-actions';
import { ResourceMoreActions } from '../report/content-actions';
import type { ThreadPost } from './reads';
import type { PageAuthors } from '../identity/read';
import type { MenuEntry } from '@rezics/ui/menu';
import type { ReactionKind } from '@rezics/ui/reactions';
import { undoToast } from '@rezics/ui/undo-toast';
import { Button } from '@rezics/ui/shadcn/button';
import { PostReadingFrame } from './post-reading-frame';
import { PostPresence } from './live-discussion';
import { ReplySubjects } from './reply-correction';
import { PostInspection } from './post-inspection';
import { rememberTranslation } from './post-languages';
import { ThreadPostReadingBody } from './post-reading-body';
import { FicPostLink, ficHref, isFicDocument } from '../library/fic/community/href';
import type { DocumentMentions } from '../document-body';
import type { ThreadDocumentMedia } from './document-media-read';
import { ContentActionMenu, ContentActions } from '@rezics/ui/content-actions';
import { useSession } from '../session/query';
import {
  redirect,
  useLocation,
  useRouter,
  useRouterState,
  getRouteApi,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { QueryClientContext, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { m } from '../paraglide/messages.js';
import { deLocalizeUrl, extractLocaleFromUrl, getLocale } from '../paraglide/runtime.js';
import { needsThreadReviewVotes, threadPageQuery, threadPersonalQuery } from './thread-queries';
import { rememberThreadSlug, threadLocation, threadPostsHeadingId, threadSearch } from './thread-href';
import { PublicationContext } from './thread-context';
import { ThreadSubjects } from './thread-subjects';
import { ThreadReading, type ThreadPageRefreshReason, type ThreadReadingPage } from './thread-reading';
import { SavedDiscussions } from './saved-discussions';
import {
  DiscussionPositionEntry,
  DiscussionPositionProvider,
  SaveDiscussionPosition,
  SavedPostMarker,
} from './thread-reading-position';
import { ThreadUnread } from './thread-unread';
import { threadPageOperation, threadPageViewerMatches } from './thread-page-advice';
import type { ThreadPageObservation } from './thread-page';
import { ClosedErrorPage } from '../shell/closed';
import { isThreadPageCursorError } from './thread-page-errors';
import { ThreadPageError, threadSignInRecovery, UnavailableInboxPost } from './thread-page-error';
import { admittedPollDirectoryReturn } from '../community/realm-community/polls-address';
import type { ReplyQuoteReceiver } from './reply-quote-blocks';
import { PostQuoteCopy } from './post-quote-copy';
import { PostAuthorFollow } from './post-author-follow';
import { isMentionHandle } from '../kernel/mention-handles';
import { ThreadMuteEntry } from './thread-mute-entry';
import { ThreadWatch } from './thread-watch';
import { PageHeading } from '../shell/page-heading';
import { AuthoringDepartureProvider } from './authoring-departure';
import {
  postCommandSessionIdentity,
  postCommandSessionSource,
  PostCommandLifetime,
  type PostCommandBinding,
} from './post-command-lifetime';
import {
  runThreadPageQuery,
  ThreadPageCaller,
  ThreadPageCallerRetired,
  useThreadPageCaller,
  type ThreadPageAdmission,
  type ThreadPageRefreshContinuation,
  type ThreadPageRouteIdentity,
} from './thread-page-caller';

const Route = getRouteApi('/threads/$id_/$slug');

export function ThreadRouteError({ fromInbox, ...props }: ErrorComponentProps & { fromInbox: boolean }) {
  const { id } = Route.useParams();
  const { placeReturn, pollReturn, subjectReturn, post, board, video, sort, cursor } = Route.useSearch();
  // A replacement credential can retire the first load before any page has been admitted.
  const loaded = Route.useLoaderData();
  if (
    loaded &&
    (props.error instanceof ThreadPageCallerRetired ||
      (props.error instanceof Error && props.error.name === 'CancelledError'))
  )
    return <ThreadPage />;
  // Reloading an Inbox link resolves its post locator against the current discussion again.
  if (fromInbox && post && cursor === undefined)
    return (
      <ClosedErrorPage
        {...props}
        genericRecovery={
          isThreadPageCursorError(props.error) ? m.thread_post_notice_position_expired() : m.thread_post_notice_retry()
        }
      />
    );
  return isThreadPageCursorError(props.error) ? (
    <ThreadPageError
      sort={sort}
      threadId={id}
      post={post}
      board={board}
      video={video}
      placeReturn={placeReturn}
      pollReturn={pollReturn}
      subjectReturn={subjectReturn}
    />
  ) : (
    <ClosedErrorPage
      {...props}
      genericRecovery={fromInbox ? null : threadSignInRecovery(props.error, id, post, sort, board, video)}
    />
  );
}

type ReadingContextProps = {
  page: ThreadReadingPage;
  title: string | null;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  publicationReturn?: string | undefined;
  publicationReturnCurrent?: boolean;
};

function readingDestinations({
  page,
  placeReturn,
  pollReturn,
  publicationReturn,
  publicationReturnCurrent = true,
}: ReadingContextProps) {
  const publication = page.publicationPlace;
  const destination =
    publicationReturnCurrent && publication
      ? publicationReturnForPlace(placeReturn, publication.id, getLocale())
      : undefined;
  // A published opening can return to its own Realm. The list must authorize this visitor again.
  const classified =
    destination && new URL(destination, 'https://rezics.invalid').searchParams.get('view') === 'classification';
  const origin =
    !classified ||
    (page.realm &&
      page.realm.id === publication?.id &&
      page.thread.kind === 'discussion' &&
      page.thread.visibility === 'published' &&
      page.thread.availability === 'available' &&
      page.thread.firstPost.visibility === 'published' &&
      page.thread.firstPost.availability === 'available')
      ? destination
      : undefined;
  const directoryReturn =
    publicationReturnCurrent && page.hasPoll
      ? admittedPollDirectoryReturn(pollReturn, { locale: getLocale(), realmId: page.realm?.id ?? null })
      : undefined;
  const subjectReturn = publicationReturnCurrent
    ? threadSubjectReturn(page, publicationReturn, getLocale())
    : undefined;
  return { publication, origin, directoryReturn, subjectReturn };
}

function ThreadReaderTools(props: ReadingContextProps & { mute: ReactNode }) {
  const { page, title, mute, publicationReturnCurrent = true } = props;
  const session = useSession();
  const { origin, directoryReturn, subjectReturn } = readingDestinations(props);
  return (
    <div data-slot="thread-reader-actions">
      <ActionBar label={m.conversation_reader_tools()} className="gap-3 wrap-anywhere">
        {mute}
        {page.thread.availability === 'available' && page.thread.firstPost.availability === 'available' ? (
          <FavoriteButton
            source={title || m.threads_untitled()}
            guestHref={
              publicationReturnCurrent && session.state === 'signed-out'
                ? threadLocation(getLocale(), { id: page.thread.id, title })
                : undefined
            }
          />
        ) : null}
        {publicationReturnCurrent && page.thread.firstPost.availability === 'available' ? (
          <ThreadUnread
            target={{
              thread: { id: page.thread.id, title },
              placeReturn: origin,
              pollReturn: directoryReturn,
              subjectReturn,
            }}
          />
        ) : null}
        <DiscussionPositionEntry
          thread={{ id: page.thread.id, title }}
          placeReturn={origin}
          pollReturn={directoryReturn}
          subjectReturn={subjectReturn}
        />
        {publicationReturnCurrent ? (
          <SavedDiscussions
            returnFor={(id) =>
              id === page.thread.id ? { placeReturn: origin, pollReturn: directoryReturn, subjectReturn } : undefined
            }
          />
        ) : null}
      </ActionBar>
    </div>
  );
}

export function ThreadReadingHeader(
  props: ReadingContextProps & { isCurrent?: () => boolean; notifications?: ReactNode },
) {
  const { page, title, publicationReturnCurrent = true, isCurrent } = props;
  const { publication, origin, directoryReturn, subjectReturn } = readingDestinations(props);
  const returnPath = subjectReturn?.split(/[?#]/u, 1)[0];
  const returnSubjectId = returnPath?.split('/')[3];
  const toQuestions = returnPath?.endsWith('/questions');
  const separateReturn =
    (toQuestions || returnPath?.endsWith('/discussion')) && !page.subjects.some(({ id }) => id === returnSubjectId);
  return (
    <header data-slot="conversation-header" className="min-w-0 scroll-mt-24 space-y-2 [overflow-wrap:anywhere]">
      <div data-slot="conversation-navigation" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {separateReturn && (
          <a
            href={subjectReturn}
            data-content-item-link="thread-subject-return"
            className="ui-control-sm inline-flex items-center gap-1 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            onClick={(event) => {
              if (isCurrent && !isCurrent()) event.preventDefault();
            }}
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
            {toQuestions ? m.thread_discussion_question_view() : m.subject_discussion_return_feed()}
          </a>
        )}
        {publicationReturnCurrent && isCurrent && (
          <DiscussionReturn kind="thread" id={page.thread.id} current={isCurrent} />
        )}
        <PublicationContext
          realm={page.realm}
          global={publication?.kind === 'global'}
          returnHref={
            origin &&
            (origin.split('?', 1)[0]?.endsWith('/discussions') ||
              new URLSearchParams(origin.split('?')[1]).get('source') === 'managed')
              ? `${origin}#discussion-${page.thread.id}`
              : origin
          }
        />
        <ConversationKind
          kind={page.thread.kind}
          question={page.thread.firstPost.availability === 'available' && page.thread.question === true}
        />
        {page.thread.firstPost.availability === 'available' ? (
          <div
            data-slot="thread-pin-actions"
            className="ms-auto flex min-w-0 flex-wrap items-center gap-2 empty:hidden"
          >
            {props.notifications}
            {publicationReturnCurrent && publication ? (
              <ThreadPublicationPin
                placeId={publication.id}
                kind={page.thread.kind}
                threadId={page.thread.id}
                sourceRevisionId={page.thread.firstPost.revisionId}
                title={title ?? m.threads_untitled()}
                {...(isCurrent ? { isCurrent } : {})}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      <PageHeading className="text-2xl leading-tight text-pretty sm:text-3xl">
        {title ?? m.threads_untitled()}
      </PageHeading>
      <div
        data-slot="conversation-subject-context"
        className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 empty:hidden"
      >
        <ThreadSubjects
          subjects={page.subjects}
          review={page.thread.kind === 'review'}
          subjectReturn={subjectReturn}
          realm={publicationReturnCurrent && publication?.kind === 'realm' ? publication.id : undefined}
          placeReturn={origin}
        />
        <ThreadReviewContext
          context={page.reviewContext}
          linkedSubjectId={page.subjects.length === 1 ? page.subjects[0]?.id : undefined}
          thread={page.thread}
          posts={page.posts.posts}
          locale={getLocale()}
        />
      </div>
      {publicationReturnCurrent &&
      isCurrent &&
      publication?.kind === 'realm' &&
      page.realm?.id === publication.id &&
      page.thread.kind === 'discussion' &&
      page.thread.visibility === 'published' &&
      page.thread.availability === 'available' &&
      page.thread.firstPost.availability === 'available' &&
      page.thread.firstPost.visibility === 'published' ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
          <ThreadClassification
            realmId={publication.id}
            publicRealm={page.realm.visibility === 'public'}
            threadId={page.thread.id}
            openingRevisionId={page.thread.firstPost.revisionId}
            isCurrent={isCurrent}
          />
          {origin && page.thread.question && (
            <OtherQuestions
              key={JSON.stringify([page.thread.id, origin, page.viewerId, page.acceptedAnswer?.revisionId])}
              origin={origin}
              threadId={page.thread.id}
              realmId={publication.id}
              publicRealm={page.realm.visibility === 'public'}
              isCurrent={isCurrent}
            />
          )}
          <ThreadLinks
            opening={page.thread.firstPost.body}
            key={JSON.stringify([page.thread.id, page.thread.firstPost.revisionId, page.viewerId])}
            realmId={publication.id}
            threadId={page.thread.id}
            title={title}
            openingRevisionId={page.thread.firstPost.revisionId}
            publicRealm={page.realm.visibility === 'public'}
            origin={origin}
            isCurrent={isCurrent}
          />
        </div>
      ) : null}
      {publicationReturnCurrent && page.thread.firstPost.availability === 'available' ? (
        <DiscussionPositionEntry
          heading
          thread={{ id: page.thread.id, title }}
          placeReturn={origin}
          pollReturn={directoryReturn}
          subjectReturn={subjectReturn}
        />
      ) : null}
      {publicationReturnCurrent && page.linkedPostUnavailable ? (
        <div data-slot="conversation-status" role="status" className="space-y-2">
          <p>{m.thread_post_unavailable()}</p>
          <a
            href={threadLocation(
              getLocale(),
              { id: page.thread.id, title },
              undefined,
              undefined,
              undefined,
              origin,
              directoryReturn,
              subjectReturn,
            )}
            className="inline-flex ui-control items-center font-medium underline underline-offset-4"
          >
            {m.thread_posts_heading()}
          </a>
        </div>
      ) : null}
    </header>
  );
}

type ActiveThreadRefresh = {
  active: boolean;
  accepted: boolean;
  provider: QueryClient;
  navigationPath?: string;
  navigationAuthorized?: boolean;
  continuation?: ThreadPageRefreshContinuation;
  nextCaller?: ThreadPageCaller;
  invalidate(): void;
  retire(): void;
};

function samePostIds(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

// The parent connects the caller in a layout effect. A new private window has no local drafts
// to preserve until its first disclosure. Once mounted, keep the existing redaction path on loss.
function ThreadReadingWindow({
  connecting,
  ...reading
}: ComponentProps<typeof ThreadReading> & { connecting: boolean }) {
  const disclosed = useRef(false);
  useLayoutEffect(() => {
    if (reading.pageCurrent) disclosed.current = true;
  }, [reading.pageCurrent]);
  return connecting && !disclosed.current ? null : <ThreadReading {...reading} />;
}

export const ThreadPostOrigin = createContext<{ postId: string; control: ReactNode } | null>(null);

export function ThreadPage() {
  const origin = useContext(ThreadPostOrigin);
  const loadedPage = Route.useLoaderData();
  const [refreshed, setRefreshed] = useState<{
    source: typeof loadedPage;
    scope: object;
    page: ThreadReadingPage;
    admission: ThreadPageAdmission;
  }>();
  const { state: session, subject } = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const routeLoading = useRouterState({ select: (state) => state.isLoading });
  const location = useLocation();
  const id = Route.useParams().id;
  const slug = Route.useParams().slug;
  const search = threadSearch(Route.useSearch());
  const { cursor, sort, post, placeReturn, pollReturn } = search;
  const locale = getLocale();
  const resume = threadLocation(
    locale,
    { id },
    cursor,
    post,
    {
      ...(search.historyReturn ? { token: search.historyReturn } : {}),
      ...(search.historyRevision ? { revisionId: search.historyRevision } : {}),
    },
    placeReturn,
    pollReturn,
    search.subjectReturn,
    sort,
    search.board,
    search.video,
  );
  const returnTo = location.hash.replace(/^#/, '') === 'reply' ? `${resume.split('#')[0]}#reply` : resume;
  const routeSearch = JSON.stringify(location.search);
  const routeScope = useMemo(() => ({}), [id, cursor, post, slug, locale, location.pathname, routeSearch, queryClient]);
  const readScope = useMemo(() => ({}), [routeScope, loadedPage.callerAdmission.id]);
  const activeRefresh = refreshed?.source === loadedPage && refreshed.scope === readScope ? refreshed : undefined;
  const activePage = activeRefresh?.page ?? loadedPage;
  const activeAdmission = activeRefresh?.admission ?? loadedPage.callerAdmission;
  // History prepares its own reader. Replacing page advice for the same route and disclosure keeps that visit.
  const historyReadAuthority = useMemo(
    () => ({}),
    [
      routeScope,
      activePage.thread.boardId,
      activePage.thread.securityRevision,
      activePage.composed?.target.boardSecurityRevision,
    ],
  );
  const identity = useMemo<ThreadPageRouteIdentity>(
    () => ({
      id,
      ...(cursor === undefined ? {} : { cursor }),
      ...(sort ? { sort } : {}),
      ...(post === undefined ? {} : { post }),
      slug,
      locale,
      credentialMode: activeAdmission.identity.credentialMode,
    }),
    [id, cursor, post, sort, slug, locale, activeAdmission.identity.credentialMode],
  );
  const binding = useThreadPageCaller(activeAdmission, activePage, identity);
  const caller = binding.caller;
  const callbackRevision = JSON.stringify([
    caller?.admission.id ?? null,
    caller?.sessionRevision ?? 0,
    caller?.connectionTicket ?? 0,
  ]);
  const callbackTicket = useMemo(
    () => caller?.captureEffects(),
    [caller, caller?.sessionRevision, caller?.connectionTicket],
  );
  const isCallbackCurrent = () => !!caller && !!callbackTicket && caller.isEffectTicketCurrent(callbackTicket);
  const pageIsPrivate = activeAdmission.identity.credentialMode === 'session' || activePage.viewerId !== undefined;
  const currentPageUnavailable =
    !binding.current ||
    locale !== activeAdmission.identity.locale ||
    (pageIsPrivate &&
      activePage.viewerId !== undefined &&
      (session !== 'signed-in' || activePage.viewerId !== subject));
  const mountedPublicRoute = useRef<object | undefined>(undefined);
  const preserveHistoryOnConnect =
    currentPageUnavailable &&
    mountedPublicRoute.current === routeScope &&
    session === 'signed-in' &&
    !!subject &&
    activePage.viewerId === subject &&
    caller?.awaitsFirstConnection() === true;
  useLayoutEffect(() => {
    mountedPublicRoute.current = !currentPageUnavailable && activeAdmission.publicRead ? routeScope : undefined;
  }, [activeAdmission.publicRead, currentPageUnavailable, routeScope]);
  const rereadForSession =
    session === 'signed-in' &&
    !!subject &&
    !currentPageUnavailable &&
    activeAdmission.identity.credentialMode === 'anonymous' &&
    activePage.composed?.viewer.kind === 'anonymous';
  const subjectReturn = rereadForSession && activePage.dedicatedFeed ? undefined : search.subjectReturn;
  const rereadAdmission = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!rereadForSession || routeLoading || rereadAdmission.current === activeAdmission.id) return;
    // The public page can render immediately. Reply advice needs a page read for the current account.
    rereadAdmission.current = activeAdmission.id;
    void router.invalidate({ filter: (match) => match.routeId === Route.id });
  }, [activeAdmission.id, rereadForSession, routeLoading, router]);
  const page = activePage;
  // Both personal and favorite reads need this window's ordered targets on their very first render.
  const pageIds = useMemo(() => page.posts.posts.map((post) => post.id), [page.posts.posts, activeAdmission.id]);
  const [localPosts, setLocalPosts] = useState<{ source: string[]; ids: string[] }>();
  const favoriteIds = localPosts?.source === pageIds ? localPosts.ids : pageIds;
  // Only a local change such as an appended reply can supersede the loader's list for this page.
  const receivePostIds = useCallback(
    (ids: string[]) => {
      if (!caller || !callbackTicket || !caller.isEffectTicketCurrent(callbackTicket)) return;
      setLocalPosts((previous) => {
        if (samePostIds(pageIds, ids)) return undefined;
        if (previous?.source === pageIds && samePostIds(previous.ids, ids)) return previous;
        return { source: pageIds, ids };
      });
    },
    [caller, callbackTicket, pageIds],
  );
  // Composed rows bring their own reactions. Extending the list must not suspend a live draft.
  const postIds = page.composed ? pageIds : favoriteIds;
  const readReviewVotes = needsThreadReviewVotes(page);
  const personalOptions = useMemo(
    () => threadPersonalQuery(id, cursor, postIds, { readReviewVotes }),
    [id, cursor, postIds, readReviewVotes],
  );
  const personalAttempt = useMemo(() => {
    if (!caller || caller.isRetired()) return undefined;
    try {
      return caller.beginPersonalRead(personalOptions.queryKey, JSON.stringify([id, cursor ?? null, ...postIds]));
    } catch (error) {
      if (error instanceof ThreadPageCallerRetired) return undefined;
      throw error;
    }
  }, [
    caller,
    personalOptions.queryKey,
    id,
    cursor,
    postIds,
    caller?.sessionRevision,
    caller?.connectionTicket,
    caller?.personalRevision,
  ]);
  const personalAdmitted = !!caller && !caller.isRetired();
  const personalQuery = useQuery({
    ...personalOptions,
    queryKey: personalAdmitted ? personalOptions.queryKey : ['thread-personal', 'inactive', id],
    gcTime: 0,
    enabled:
      session === 'signed-in' &&
      personalAdmitted &&
      binding.current &&
      !!caller?.personalSessionReady() &&
      !!caller?.isConnectedCurrent(),
    structuralSharing: false,
    queryFn: async (context) => {
      if (!caller || !personalAttempt) throw new ThreadPageCallerRetired();
      const original = personalOptions.queryFn;
      if (!original) throw new ThreadPageCallerRetired();
      return caller.readPersonal(personalAttempt, () => original(context));
    },
  });
  const personal =
    session === 'signed-in' && subject && caller && personalAttempt
      ? (caller.selectPersonal(personalQuery.data, personalAttempt) as typeof personalQuery.data)
      : undefined;
  const currentProvider = useRef(queryClient);
  currentProvider.current = queryClient;
  const currentRead = useRef<{ scope: object; sequence: number; operation?: ActiveThreadRefresh }>({
    scope: readScope,
    sequence: 0,
  });
  const retiredReadOperations = useRef<ActiveThreadRefresh[]>([]);
  if (currentRead.current.scope !== readScope) {
    if (currentRead.current.operation) retiredReadOperations.current.push(currentRead.current.operation);
    currentRead.current = { scope: readScope, sequence: 0 };
  }
  const retireObsoleteOperation = (operation: ActiveThreadRefresh) => {
    if (operation.accepted && operation.navigationAuthorized && currentProvider.current === operation.provider) {
      operation.invalidate();
      return;
    }
    operation.retire();
  };
  useLayoutEffect(() => {
    for (const operation of retiredReadOperations.current.splice(0)) retireObsoleteOperation(operation);
  }, [readScope]);
  useLayoutEffect(() => {
    if (personalAdmitted) return;
    queryClient.removeQueries({ queryKey: personalOptions.queryKey, exact: true });
  }, [personalAdmitted, personalOptions.queryKey, queryClient]);
  const routeRevision = useRef(0);
  const callerRef = useRef(caller);
  callerRef.current = caller;
  useLayoutEffect(() => {
    const unsubscribe = router.subscribe('onBeforeLoad', ({ toLocation }) => {
      const operation = currentRead.current.operation;
      if (operation?.accepted && operation.navigationPath === toLocation.pathname) {
        operation.navigationAuthorized = true;
        return;
      }
      routeRevision.current++;
      currentRead.current.sequence++;
      operation?.retire();
      const samePlace =
        toLocation.pathname === router.state.location.pathname &&
        JSON.stringify(toLocation.search) === JSON.stringify(router.state.location.search);
      const localeChanged = getLocale() !== callerRef.current?.admission.identity.locale;
      if (!samePlace || localeChanged) callerRef.current?.retireMounted();
    });
    return () => {
      unsubscribe();
      if (currentRead.current.operation) retireObsoleteOperation(currentRead.current.operation);
    };
  }, [router]);
  const mounted = useRef(true);
  const mountedGeneration = useRef(0);
  useEffect(() => {
    mounted.current = true;
    mountedGeneration.current++;
    return () => {
      mounted.current = false;
      mountedGeneration.current++;
      if (currentRead.current.operation) retireObsoleteOperation(currentRead.current.operation);
    };
  }, []);
  const restoredLocation = useRef<string | undefined>(undefined);
  useEffect(() => {
    const visit = JSON.stringify([location.state.__TSR_key, location.href]);
    if (restoredLocation.current === visit || currentPageUnavailable || !isCallbackCurrent()) return;
    restoredLocation.current = visit;
    if (!location.hash.replace(/^#/, '')) window.scrollTo?.(0, 0);
  }, [location, callbackRevision, currentPageUnavailable]);

  async function refreshThreadQueries() {
    if (!isCallbackCurrent()) throw new ThreadPageCallerRetired();
    await queryClient.invalidateQueries({ queryKey: ['thread-page', id] });
    if (!isCallbackCurrent()) throw new ThreadPageCallerRetired();
    await queryClient.invalidateQueries({ queryKey: ['thread-personal', id] });
    if (!isCallbackCurrent()) throw new ThreadPageCallerRetired();
  }

  async function refreshThreadPage(recovery = false, reason?: ThreadPageRefreshReason) {
    if (!recovery && (!isCallbackCurrent() || !caller || !callbackTicket)) throw new ThreadPageCallerRetired();
    // An owner can edit from an anonymous SSR page before the signed-in reader connects.
    const freshAdmission =
      recovery ||
      ((reason === 'discussion-title' || reason === 'review-opening') &&
        activeAdmission.identity.credentialMode === 'anonymous' &&
        session === 'signed-in');
    const currentCaller = caller;
    const currentTicket = callbackTicket;
    const read = currentRead.current;
    const sequence = ++read.sequence;
    if (read.operation?.accepted) read.operation.invalidate();
    else read.operation?.retire();
    const mode = session === 'signed-in' ? 'session' : 'anonymous';
    const feedSubjectId = mixedFeedSubjectId(search.subjectReturn, locale, id);
    const reader = feedSubjectId && mode === 'session' ? (subject ?? undefined) : undefined;
    const query = threadPageQuery(id, cursor, mode, undefined, post, reader, sort, feedSubjectId);
    const nextIdentity: ThreadPageRouteIdentity = {
      id,
      ...(cursor === undefined ? {} : { cursor }),
      ...(sort ? { sort } : {}),
      ...(post === undefined ? {} : { post }),
      slug,
      locale,
      credentialMode: mode,
    };
    const nextCaller = ThreadPageCaller.capture(queryClient, nextIdentity, undefined, query.queryKey);
    let continuation: ThreadPageRefreshContinuation;
    try {
      continuation = freshAdmission
        ? nextCaller.beginRefreshContinuation({ session: nextCaller.admission.session })
        : currentCaller!.beginRefreshContinuation(currentTicket!);
    } catch (error) {
      nextCaller.retireFromRouteChange();
      throw error;
    }
    const routeTicket = routeRevision.current;
    const mountedTicket = mountedGeneration.current;
    let accepted = false;
    const operation: ActiveThreadRefresh = {
      active: true,
      accepted: false,
      provider: queryClient,
      continuation,
      nextCaller,
      invalidate() {
        if (!this.active) return;
        this.active = false;
        continuation.invalidate();
      },
      retire() {
        this.invalidate();
        nextCaller.retireFromRouteChange();
      },
    };
    read.operation = operation;
    const routeIsCurrent = () =>
      operation.active &&
      mounted.current &&
      mountedGeneration.current === mountedTicket &&
      currentProvider.current === queryClient &&
      continuation.client === queryClient &&
      continuation.sourceId === nextCaller.clientSourceId &&
      getLocale() === locale &&
      routeRevision.current === routeTicket &&
      currentRead.current === read &&
      read.scope === readScope &&
      read.sequence === sequence &&
      read.operation === operation &&
      router.state.location.pathname === location.pathname &&
      JSON.stringify(router.state.location.search) === routeSearch;
    const sourceSession = freshAdmission ? nextCaller.admission.session : currentTicket!.session;
    const boundaryPeers = freshAdmission ? [] : [nextCaller];
    const current = () =>
      routeIsCurrent() &&
      continuation.isCurrent() &&
      nextCaller.isRefreshContinuationCurrent({ session: sourceSession });
    nextCaller.setRefreshGuard(() => routeIsCurrent() && (freshAdmission || continuation.isCurrent()));
    try {
      if (freshAdmission && !routeIsCurrent()) throw new ThreadPageCallerRetired();
      await continuation.runOwnedCacheBoundary(
        'cancel',
        () => queryClient.cancelQueries({ queryKey: ['thread-page', id] }, { silent: true, revert: true }),
        boundaryPeers,
      );
      if (!current()) throw new Error('Thread reader changed');
      // Retire pre-command pages as well as in-flight reads, so navigation cannot reuse their old bodies.
      await continuation.runOwnedCacheBoundary(
        'remove',
        () => queryClient.removeQueries({ queryKey: ['thread-page', id] }),
        boundaryPeers,
      );
      if (!current()) throw new Error('Thread reader changed');
      continuation.handoffQueryAuthority(!freshAdmission);
      const updated = await runThreadPageQuery(
        queryClient,
        nextCaller,
        query,
        (guarded) => queryClient.fetchQuery({ ...guarded, staleTime: 0, retry: false }),
        continuation,
      );
      if (!current() || 'redirect' in updated) throw new Error('Current thread page unavailable');
      if (session === 'signed-in' && updated.viewerId !== undefined && (!subject || updated.viewerId !== subject))
        throw new Error('Current thread reader unavailable');
      nextCaller.assertReadCurrent();
      const destination = threadLocation(
        locale,
        { id: updated.thread.id, title: updated.thread.title },
        cursor,
        post,
        {
          ...(search.historyReturn ? { token: search.historyReturn } : {}),
          ...(search.historyRevision ? { revisionId: search.historyRevision } : {}),
        },
        placeReturn,
        pollReturn,
        search.subjectReturn,
        sort,
        search.board,
        search.video,
      );
      if (!current()) throw new Error('Thread reader changed');
      accepted = true;
      operation.accepted = true;
      nextCaller.setRefreshGuard(routeIsCurrent);
      const publicationCurrent = () =>
        routeIsCurrent() && nextCaller.isRefreshContinuationCurrent({ session: sourceSession });
      if (!publicationCurrent()) throw new Error('Thread reader changed');
      setRefreshed({ source: loadedPage, scope: readScope, page: updated, admission: nextCaller.admission });
      if (!publicationCurrent()) throw new Error('Thread reader changed');
      if (mode === 'anonymous') rememberThreadSlug(updated.thread.id, updated.thread.title);
      if (!publicationCurrent()) throw new Error('Thread reader changed');
      const destinationLocation = deLocalizeUrl(new URL(destination, window.location.origin));
      if (destinationLocation.pathname !== location.pathname) {
        operation.navigationPath = destinationLocation.pathname;
        const currentAnchor = location.hash.replace(/^#/, '');
        const hash =
          currentAnchor === 'reply' || currentAnchor === threadPostsHeadingId
            ? `#${currentAnchor}`
            : destinationLocation.hash;
        await router.navigate({
          to: `${destinationLocation.pathname}${destinationLocation.search}${hash}`,
          replace: true,
        });
        if (
          !operation.navigationAuthorized ||
          routeRevision.current !== routeTicket ||
          currentProvider.current !== queryClient ||
          mountedGeneration.current !== mountedTicket ||
          getLocale() !== locale ||
          (operation.active && !continuation.isCurrent()) ||
          router.state.location.pathname !== destinationLocation.pathname ||
          JSON.stringify(router.state.location.search) !== routeSearch
        )
          throw new Error('Thread navigation changed');
      }
      return updated;
    } finally {
      if (!accepted) nextCaller.retireFromRouteChange();
      nextCaller.clearRefreshGuard();
      continuation.release();
      operation.invalidate();
      if (read.operation === operation) delete read.operation;
    }
  }

  useLayoutEffect(() => {
    if (getLocale() === activeAdmission.identity.locale) return;
    callerRef.current?.retireMounted();
    currentRead.current.operation?.retire();
  }, [locale, activeAdmission.identity.locale]);
  if (origin && origin.postId === post && page.linkedPostUnavailable) {
    const opening =
      !currentPageUnavailable &&
      page.thread.availability === 'available' &&
      page.thread.firstPost.availability === 'available' &&
      page.thread.firstPost.id !== post
        ? {
            isCurrent: isCallbackCurrent,
            href: threadLocation(locale, page.thread, undefined, page.thread.firstPost.id),
          }
        : undefined;
    return (
      <UnavailableInboxPost
        back={origin.control}
        title={opening ? (page.thread.title ?? m.threads_untitled()) : m.thread_post_unavailable()}
        opening={opening}
      />
    );
  }
  return (
    <AuthoringDepartureProvider sessionBound="subject">
      {currentPageUnavailable ? (
        <div role="alert" className="mx-auto max-w-3xl space-y-3 p-4">
          {origin?.control}
          <p>{m.thread_post_unavailable()}</p>
          <Button className="ui-control" onClick={() => void refreshThreadPage(true).catch(() => {})}>
            {m.thread_post_refresh()}
          </Button>
        </div>
      ) : null}
      <ThreadFavoriteProvider
        pageOwner={callbackRevision}
        threadId={id}
        postIds={[page.thread.firstPost.id, ...favoriteIds]}
        batchEnabled={page.thread.kind === 'discussion'}
        pageReady={
          binding.current &&
          !currentPageUnavailable &&
          session === 'signed-in' &&
          !!caller &&
          caller.personalSessionReady() &&
          caller.isConnectedCurrent()
        }
        isCurrent={isCallbackCurrent}
      >
        <DiscussionPositionProvider
          threadId={id}
          viewerId={subject}
          admitted={
            binding.current &&
            !currentPageUnavailable &&
            session === 'signed-in' &&
            !!caller &&
            caller.personalSessionReady() &&
            caller.isConnectedCurrent()
          }
          visitKey={callbackRevision}
          isCurrent={isCallbackCurrent}
        >
          <ThreadReadingWindow
            key={JSON.stringify([id, cursor, post])}
            connecting={
              (cursor !== undefined || post !== undefined) &&
              currentPageUnavailable &&
              activeAdmission.identity.credentialMode === 'session' &&
              session === 'signed-in' &&
              !!subject &&
              page.viewerId === subject &&
              caller?.awaitsFirstConnection() === true
            }
            page={page}
            readAuthority={readScope}
            historyReadAuthority={historyReadAuthority}
            preserveHistoryOnConnect={preserveHistoryOnConnect}
            activityQueryKey={activeAdmission.queryKey}
            readerSubject={subject}
            Post={ThreadReadingPost}
            personal={personal}
            replyReadPending={routeLoading || personalQuery.isFetching}
            session={session}
            pageCurrent={!currentPageUnavailable}
            pageCallbackRevision={callbackRevision}
            isPageCallbackCurrent={isCallbackCurrent}
            onNavigate={(href) => {
              void router.navigate({ href });
            }}
            returnTo={returnTo}
            renderHeader={(title, visiblePage) => (
              <ThreadReadingHeader
                page={visiblePage}
                title={title}
                placeReturn={placeReturn}
                pollReturn={pollReturn}
                publicationReturn={subjectReturn}
                notifications={
                  <WatchPopover
                    // A refresh replaces private Watch authority without dismissing the reader's panel.
                    key={JSON.stringify([loadedPage.callerAdmission.id, session, subject])}
                    title={m.thread_reply_notifications()}
                    current={isCallbackCurrent}
                  >
                    <ThreadWatch
                      threadId={visiblePage.thread.id}
                      title={title ?? m.threads_untitled()}
                      session={session}
                      sessionKnown={session !== 'unknown'}
                      viewerId={subject ?? undefined}
                      sessionStamp={callbackRevision}
                      readAuthority={readScope}
                      admitted={
                        binding.current &&
                        !currentPageUnavailable &&
                        (session !== 'signed-in' ||
                          (!!caller && caller.personalSessionReady() && caller.isConnectedCurrent()))
                      }
                      {...(visiblePage.composed && threadPageViewerMatches(visiblePage.composed, subject)
                        ? {
                            observation: visiblePage.composed,
                            ...(visiblePage.composed.currentness.watch === 'current' &&
                            visiblePage.composed.watch.state === 'current'
                              ? { initialWatching: visiblePage.composed.watch.watching }
                              : {}),
                          }
                        : {})}
                      returnTo={threadLocation(
                        locale,
                        { id, title },
                        cursor,
                        post,
                        undefined,
                        placeReturn,
                        pollReturn,
                        search.subjectReturn,
                        sort,
                      )}
                      isCurrent={isCallbackCurrent}
                      refreshAdvice={async () => {
                        await refreshThreadPage();
                      }}
                    />
                  </WatchPopover>
                }
                isCurrent={isCallbackCurrent}
                publicationReturnCurrent={!currentPageUnavailable}
              />
            )}
            renderReaderTools={(title, visiblePage) =>
              session === 'signed-in' ? (
                <ThreadReaderTools
                  page={visiblePage}
                  title={title}
                  placeReturn={placeReturn}
                  pollReturn={pollReturn}
                  publicationReturn={subjectReturn}
                  publicationReturnCurrent={!currentPageUnavailable}
                  mute={
                    subject &&
                    binding.current &&
                    !currentPageUnavailable &&
                    caller?.personalSessionReady() &&
                    caller.isConnectedCurrent() &&
                    visiblePage.thread.firstPost.availability === 'available' &&
                    visiblePage.composed &&
                    threadPageViewerMatches(visiblePage.composed, subject) ? (
                      <ThreadMuteEntry
                        key={JSON.stringify(['mute', visiblePage.thread.id, subject, callbackRevision])}
                        threadId={visiblePage.thread.id}
                        viewerId={subject}
                        isCurrent={isCallbackCurrent}
                      />
                    ) : null
                  }
                />
              ) : null
            }
            onMutation={refreshThreadQueries}
            onPageRefresh={(reason) => refreshThreadPage(false, reason)}
            onPostIdsChange={receivePostIds}
          />
        </DiscussionPositionProvider>
      </ThreadFavoriteProvider>
    </AuthoringDepartureProvider>
  );
}

function postDeleteFailureText(failure: WriteFailure): string {
  return failure.reason === 'closed' ? m.thread_write_closed() : m.thread_delete_failure();
}

function threadPostShareLocation(locale: string, post: Pick<ThreadPost, 'id' | 'threadId'>, title?: string | null) {
  const thread = title === undefined ? { id: post.threadId } : { id: post.threadId, title };
  return threadLocation(locale, thread, undefined, post.id);
}

export function copyThreadPostLink(post: Pick<ThreadPost, 'id' | 'threadId'>, title?: string | null): Promise<void> {
  const locale = extractLocaleFromUrl(window.location.href) ?? getLocale();
  const href = threadPostShareLocation(locale, post, title);
  return navigator.clipboard.writeText(new URL(href, window.location.origin).href);
}

function PostReturn({ postId }: { postId: string }) {
  const origin = useContext(ThreadPostOrigin);
  return origin?.postId === postId ? origin.control : null;
}

export function ThreadReadingPost({
  post,
  interactivePilot,
  placeId,
  threadTitle,
  pageIndex,
  documentIndex = pageIndex,
  composed,
  reactionFieldsAvailable = true,
  reactionViewerAvailable = true,
  cardViewerId,
  readAuthority,
  historyReadAuthority = readAuthority,
  connectingHistoryPost,
  historySessionPending = false,
  authors,
  postAuthors = authors,
  mentions,
  documentMedia,
  now,
  viewerId,
  personalReady,
  onChange,
  anchorId,
  returnTo,
  target,
  counts,
  value,
  signedIn,
  sessionKnown = true,
  verification,
  onMutation,
  onPageRefresh,
  onOpeningPostChange,
  parentInPath,
  replyParents,
  replyParentReader,
  replyPending,
  replyUnavailable = false,
  guestReplyHref,
  boardIntent,
  onQuoteReply,
  onReply,
  linkedReply,
  acceptedAnswerAction,
  acceptedAnswerFeedback,
  readerTools,
  openingActions,
  subjects,
  currentVote,
  review,
  openingTitle,
  reviewPlace,
  reviewScope,
}: {
  post: ThreadPost;
  interactivePilot?: boolean;
  placeId: string;
  threadTitle?: string | null | undefined;
  pageIndex: number;
  documentIndex?: number;
  composed?: ThreadPageObservation | undefined;
  reactionFieldsAvailable?: boolean;
  reactionViewerAvailable?: boolean;
  /** A selected card can carry the current Post vote independently of public coverage. */
  cardViewerId?: string | null;
  readAuthority?: object | undefined;
  historyReadAuthority?: object | undefined;
  connectingHistoryPost?: ThreadPost;
  historySessionPending?: boolean;
  authors: PageAuthors;
  postAuthors?: PageAuthors;
  mentions: DocumentMentions;
  documentMedia?: ThreadDocumentMedia | undefined;
  now: string;
  viewerId: string | undefined;
  personalReady: boolean;
  onChange: (post: ThreadPost) => void;
  anchorId: string;
  target: { kind: 'thread' | 'post'; id: string };
  counts: Partial<Record<ReactionKind, number>>;
  value: ReactionKind | null;
  signedIn: boolean;
  sessionKnown?: boolean;
  returnTo: string;
  verification: VerificationConfig;
  onMutation: () => Promise<void>;
  onPageRefresh: (reason?: ThreadPageRefreshReason) => Promise<ThreadReadingPage | undefined>;
  onOpeningPostChange: (restored: boolean) => void;
  parentInPath?: boolean;
  replyParents: ReplyParents;
  replyParentReader?: ReplyParentReader | undefined;
  replyPending: boolean;
  replyUnavailable?: boolean;
  guestReplyHref?: string | undefined;
  boardIntent?: string | undefined;
  onQuoteReply?: ReplyQuoteReceiver | undefined;
  onReply: () => void;
  linkedReply?: { originSubject: string | undefined } | undefined;
  acceptedAnswerAction?: ReactNode;
  acceptedAnswerFeedback?: ReactNode;
  readerTools?: ReactNode;
  openingActions?: OpeningActions | undefined;
  subjects: ThreadSubject[];
  currentVote: VoteCitation | undefined;
  review: boolean;
  openingTitle?: string | undefined;
  reviewPlace?: string | undefined;
  reviewScope?: import('./publication-scope').SubjectPublicationScope | undefined;
}) {
  const router = useRouter();
  const historyOriginHref = useRouterState({ select: (state) => state.location.publicHref });
  const historyOrigin = new URL(historyOriginHref, 'https://rezics.invalid');
  const composedViewerCurrent = !composed || threadPageViewerMatches(composed, viewerId);
  const canReact =
    !composed ||
    (composedViewerCurrent &&
      threadPageOperation(composed, target, `${target.kind}.set_reaction`, post) === 'available' &&
      threadPageOperation(composed, target, `${target.kind}.clear_reaction`, post) === 'available');
  const countsAvailable = reactionFieldsAvailable && (!composed || composed.currentness.reactions === 'current');
  // The member slot can be known before any public total exists. A private vote never establishes a score.
  const privateVote =
    signedIn &&
    canReact &&
    reactionViewerAvailable &&
    (composed ? composed.viewer.kind === 'account' : !!cardViewerId && cardViewerId === viewerId);
  const [editing, setEditing] = useState(false);
  const [translating, setTranslating] = useState<PostCommandLifetime>();
  const [editSelectionLocked, setEditSelectionLocked] = useState(false);
  const [editSubjectIds, setEditSubjectIds] = useState<string[]>();
  const [editTags, setEditTags] = useState<ThemeChoice[] | undefined>();
  const [editCitations, setEditCitations] = useState<VoteCitation[] | undefined>();
  const [editKey, setEditKey] = useState('');
  const [titleReadback, setTitleReadback] = useState<{ owner: PostCommandLifetime; pending: boolean }>();
  const [restoreError, setRestoreError] = useState<{ message: string; retryRead?: boolean }>();
  const [existingReviewId, setExistingReviewId] = useState<string>();
  const [, updateIntent] = useState(0);
  const [removedMinHeight, setRemovedMinHeight] = useState<number>();
  const localMenu = useRef<HTMLButtonElement>(null);
  const menuButton = openingActions?.menuButton ?? localMenu;
  const itemElement = useRef<HTMLLIElement>(null);
  const editOwner = useRef<
    | { lifetime: PostCommandLifetime; ticket: number; key: string; references: OpeningReferences | undefined }
    | undefined
  >(undefined);
  const queryClient = useContext(QueryClientContext);
  const sessionSource = useMemo(() => postCommandSessionSource(queryClient), [queryClient]);
  const sessionRevision = useSyncExternalStore(
    sessionSource.subscribe,
    sessionSource.snapshot,
    sessionSource.serverSnapshot,
  );
  const sessionRecord = sessionSource.read();
  const previousLifetime = useRef<PostCommandLifetime | undefined>(undefined);
  const originalDeleteContinuation = previousLifetime.current?.continuesAfterOwnWrite(post) ?? false;
  const authorId = 'authorId' in post ? (post.authorId ?? undefined) : undefined;
  const postRevisionId = 'revisionId' in post ? post.revisionId : undefined;
  const ownThemes =
    review &&
    signedIn &&
    composedViewerCurrent &&
    authorId === viewerId &&
    composed?.reviewContext?.source.threadId === post.threadId &&
    composed.reviewContext.source.postId === post.id &&
    composed.reviewContext.source.revisionId === postRevisionId
      ? composed.reviewContext.themes
      : undefined;
  const references =
    target.kind === 'thread' &&
    !review &&
    signedIn &&
    personalReady &&
    composedViewerCurrent &&
    composed?.openingReferences?.threadId === target.id &&
    matchesOpening(composed.openingReferences, post, viewerId)
      ? composed.openingReferences
      : undefined;
  const admittedReferences = useRef(references);
  admittedReferences.current = references;
  const binding: PostCommandBinding = {
    client: queryClient,
    source: sessionSource,
    sourceRevision: sessionRevision,
    session: sessionRecord,
    readAuthority,
    postId: post.id,
    threadId: post.threadId,
    revisionId: originalDeleteContinuation ? previousLifetime.current!.revisionId : postRevisionId,
    authorId: authorId ?? (originalDeleteContinuation ? previousLifetime.current!.binding.authorId : undefined),
    availability: originalDeleteContinuation ? previousLifetime.current!.binding.availability : post.availability,
    restorableUntil: originalDeleteContinuation
      ? previousLifetime.current!.binding.restorableUntil
      : 'restorableUntil' in post
        ? post.restorableUntil
        : undefined,
    target,
    signedIn,
    personalReady,
    viewerId,
  };
  const bindingRef = useRef(binding);
  bindingRef.current = binding;
  const lifetime = useMemo(
    () => new PostCommandLifetime(binding, () => bindingRef.current),
    [
      queryClient,
      sessionSource,
      sessionRevision,
      postCommandSessionIdentity(sessionRecord),
      readAuthority,
      post.id,
      post.threadId,
      binding.revisionId,
      binding.authorId,
      binding.availability,
      binding.restorableUntil,
      target.kind,
      target.id,
      signedIn,
      personalReady,
      viewerId,
    ],
  );
  const historyPost = connectingHistoryPost?.id === post.id ? connectingHistoryPost : post;
  const historyRevisionId = historyPost.availability === 'available' ? historyPost.revisionId : undefined;
  const historySecurityRevision = historyPost.availability === 'available' ? historyPost.securityRevision : undefined;
  const historyScope = useMemo(
    () => ({}),
    [
      historyReadAuthority,
      signedIn,
      personalReady,
      viewerId,
      post.id,
      post.threadId,
      historyRevisionId,
      historySecurityRevision,
      target.kind,
      target.id,
    ],
  );
  // The public page can hydrate before the browser knows which reader owns the first click.
  const historyReady = !historySessionPending && !editing && Boolean(historyRevisionId);
  const mountedHistory = useRef<object | undefined>(undefined);
  useLayoutEffect(() => {
    if (!connectingHistoryPost) mountedHistory.current = historyReady ? historyScope : undefined;
  }, [connectingHistoryPost, historyReady, historyScope]);
  // The list stays inert while its new caller connects. Keep only a matching history visit already mounted.
  const showHistory = historyReady && (!connectingHistoryPost || mountedHistory.current === historyScope);
  previousLifetime.current = lifetime;
  useSyncExternalStore(lifetime.subscribe, lifetime.snapshot, lifetime.serverSnapshot);
  useLayoutEffect(() => lifetime.connect(), [lifetime]);
  const ticket = lifetime.connectionTicket;
  const intent = lifetime.intent;
  // The Undo callback predates the delete read. Its deadline belongs to the currently mounted native entry.
  const mountedPost = useRef(post);
  useLayoutEffect(() => {
    mountedPost.current = post;
  }, [post]);
  const current = (owner = lifetime, ownerTicket = ticket) => owner.isCurrent(ownerTicket);
  const commandReady = (owner = lifetime, ownerTicket = ticket) => owner.isCommandReady(ownerTicket);
  function canEditLinks() {
    const owner = editOwner.current;
    return (
      !!owner?.references &&
      owner.key === editKey &&
      owner.references === admittedReferences.current &&
      owner.lifetime.isCommandReady(owner.ticket)
    );
  }
  const realmOpening =
    target.kind === 'thread' &&
    !review &&
    post.availability === 'available' &&
    post.visibility === 'published' &&
    placeId !== PAGE_GLOBAL_CONTEXT;
  const openingLinks =
    editSubjectIds !== undefined ? (canEditLinks() ? 'changed' : 'retired') : realmOpening ? 'unchanged' : undefined;
  const titleReadbackCurrent = titleReadback?.owner === lifetime;
  const feedbackLifetime = useRef(lifetime);
  useEffect(() => {
    setRestoreError(undefined);
    setExistingReviewId(undefined);
    feedbackLifetime.current = lifetime;
  }, [lifetime]);
  const restoreMenuFocus = useRef(false);
  // A newly visible post intentionally gets a new command lifetime. Keep
  // only the keyboard destination through that transition within this read.
  const focusOwner = useMemo(() => ({}), [readAuthority, sessionSource, sessionRevision, viewerId, post.id]);
  const restorePostFocus = usePageResultFocus(focusOwner);
  function rememberRestoreFocus() {
    const source = itemElement.current?.ownerDocument.activeElement;
    if (source instanceof HTMLElement) restorePostFocus.capture(source);
  }
  useLayoutEffect(() => {
    // The page can supply a new row before it reconnects the list.
    if (itemElement.current?.closest('[inert]')) return;
    if (!editing && post.availability === 'available') restorePostFocus.settle(itemElement.current);
    else if (restoreError) restorePostFocus.settle(null);
  }, [editing, post.availability, restoreError, restorePostFocus]);
  const ownsPost = viewerId !== undefined && post.availability === 'available' && authorId === viewerId;
  const fic = placeId !== PAGE_GLOBAL_CONTEXT && post.availability === 'available' && isFicDocument(post.body);

  useEffect(() => {
    if (!current()) {
      restoreMenuFocus.current = false;
      return;
    }
    if (restoreMenuFocus.current && !editing) {
      if (menuButton.current) {
        restoreMenuFocus.current = false;
        menuButton.current.focus();
      } else if (post.availability !== 'available') {
        restoreMenuFocus.current = false;
        itemElement.current?.focus();
      }
    }
  }, [editing, post.availability, lifetime, ticket]);

  const labels = {
    moreActions: m.thread_content_more_actions(),
    copyLink: m.thread_content_copy_link(),
    edit: m.thread_content_edit(),
    delete: review ? m.thread_review_delete() : m.thread_content_delete(),
    deleteTitle: review
      ? m.thread_review_delete_title({ title: threadTitle ?? m.threads_untitled() })
      : m.thread_delete_title(),
    deleteDescription:
      review && reviewPlace
        ? m.thread_review_delete_description({ place: reviewPlace }) + ' ' + m.thread_delete_description()
        : m.thread_delete_description(),
    confirmDelete: review ? m.thread_review_delete() : m.thread_delete_confirm(),
    cancel: m.thread_delete_cancel(),
    deleteFailure: m.thread_delete_failure(),
  };

  const actionHref = threadLocation(
    getLocale(),
    { id: post.threadId, ...(threadTitle === undefined ? {} : { title: threadTitle }) },
    undefined,
    target.kind === 'post' ? post.id : undefined,
    undefined,
    threadSearch(Object.fromEntries(historyOrigin.searchParams)).placeReturn,
  );
  const shareHref =
    target.kind === 'post'
      ? threadPostShareLocation(getLocale(), post, threadTitle)
      : threadLocation(getLocale(), { id: target.id, ...(threadTitle === undefined ? {} : { title: threadTitle }) });

  async function copyLink() {
    if (target.kind === 'post') return copyThreadPostLink(post, threadTitle);
    await navigator.clipboard.writeText(new URL(shareHref, window.location.origin).href);
  }

  function cancelEdit() {
    if (current()) restoreMenuFocus.current = true;
    editOwner.current = undefined;
    setEditSubjectIds(undefined);
    setEditing(false);
  }

  function invalidateReview(value: ThreadPost | undefined) {
    if (!review || value?.availability !== 'available' || value.subjectIds.length !== 1) return;
    const id = value.subjectIds[0]!;
    void queryClient?.invalidateQueries({ queryKey: ['subject-page', id] });
    void queryClient?.invalidateQueries({ queryKey: ['subject-view-pages', id] });
  }

  async function refreshRevisedOpening(owner: PostCommandLifetime, ownerTicket: number) {
    if (!current(owner, ownerTicket)) return;
    setTitleReadback({ owner, pending: true });
    try {
      await onPageRefresh(review ? 'review-opening' : 'discussion-title');
      if (current(owner, ownerTicket)) setTitleReadback(undefined);
    } catch {
      if (current(owner, ownerTicket)) setTitleReadback({ owner, pending: false });
    }
  }

  async function refreshCurrentPost(owner = lifetime, ownerTicket = ticket, conflict = false) {
    if (!current(owner, ownerTicket)) return;
    const command = owner.intent;
    const read = ++command.read;
    try {
      if (!current(owner, ownerTicket) || command.read !== read) return;
      const page = await onPageRefresh();
      if (!current(owner, ownerTicket) || command.read !== read) return;
      if (!page || page.viewerId !== owner.binding.viewerId) throw new Error('Current thread page unavailable');
      command.locallyDeleted = false;
      const refreshedPost = page.posts.posts.find((item) => item.id === owner.binding.postId);
      if (refreshedPost?.availability === 'erased') command.restoreApplied = false;
      if (!current(owner, ownerTicket) || command.read !== read) return;
      setRestoreError(undefined);
      return refreshedPost;
    } catch {
      if (current(owner, ownerTicket) && command.read === read) {
        setRestoreError({
          retryRead: true,
          message: conflict
            ? m.thread_post_restore_conflict()
            : command.restoreApplied
              ? m.thread_post_restore_read_failure()
              : command.restoreUncertain
                ? m.thread_post_restore_unknown()
                : m.thread_post_delete_read_failure(),
        });
      }
      return;
    }
  }

  function hasRestoreEligibility(value: ThreadPost | undefined) {
    if (!value || value.availability !== 'erased') return false;
    if (!('restorableUntil' in value) || !value.restorableUntil) return false;
    const deadline = new Date(value.restorableUntil).getTime();
    return Number.isFinite(deadline) && Date.now() < deadline;
  }

  async function restoreRemovedPost(owner = lifetime, ownerTicket = ticket, expectedEpisode = owner.intent.episode) {
    const command = owner.intent;
    if (
      !commandReady(owner, ownerTicket) ||
      command.episode !== expectedEpisode ||
      command.restorePending ||
      !(command.locallyDeleted || hasRestoreEligibility(mountedPost.current) || command.restoreApplied)
    )
      return;
    command.restorePending = true;
    rememberRestoreFocus();
    if (current(owner, ownerTicket)) {
      setRestoreError(undefined);
      setExistingReviewId(undefined);
    }
    async function reconcile(conflict: boolean) {
      // The read can establish visibility, not which request restored the post.
      // A still-deleted post requires a deliberate Restore under its current deadline.
      const observed = await refreshCurrentPost(owner, ownerTicket, conflict);
      if (!current(owner, ownerTicket) || command.episode !== expectedEpisode) return;
      if (observed?.availability === 'available') {
        command.restoreUncertain = false;
        command.restoreKey = undefined;
        command.eraseApplied = false;
        command.eraseKey = undefined;
        invalidateReview(observed);
        return;
      }
      if (observed?.availability === 'erased') {
        setRestoreError({ message: conflict ? m.thread_post_restore_conflict() : m.thread_post_still_deleted() });
      }
    }
    try {
      // A confirmed write is never repeated because its subsequent read failed.
      if (command.restoreApplied) {
        await refreshCurrentPost(owner, ownerTicket);
        return;
      }
      if (command.restoreUncertain) {
        const refreshedPost = await refreshCurrentPost(owner, ownerTicket);
        if (
          !current(owner, ownerTicket) ||
          command.episode !== expectedEpisode ||
          !hasRestoreEligibility(refreshedPost)
        )
          return;
      }
      if (!commandReady(owner, ownerTicket) || command.episode !== expectedEpisode) return;
      command.restoreKey ??= crypto.randomUUID();
      const result = await restorePostAction({
        data: { postId: owner.binding.postId, idempotencyKey: command.restoreKey },
        headers: { 'X-CSRF-Token': owner.csrfToken },
      });
      if (!current(owner, ownerTicket) || command.episode !== expectedEpisode) return;
      if (!result.ok) {
        command.restoreUncertain = result.reason === 'unavailable';
        if (result.reason === 'conflict') {
          command.restoreKey = undefined;
          setExistingReviewId(result.existingReviewId);
          await reconcile(true);
        } else if (command.restoreUncertain) await reconcile(false);
        else setRestoreError({ message: m.thread_post_restore_failure() });
        return;
      }
      command.restoreApplied = true;
      command.locallyDeleted = false;
      command.restoreUncertain = false;
      command.restoreKey = undefined;
      if (!current(owner, ownerTicket)) return;
      const restored = await refreshCurrentPost(owner, ownerTicket);
      if (current(owner, ownerTicket)) invalidateReview(restored);
    } catch {
      if (current(owner, ownerTicket) && command.episode === expectedEpisode) {
        command.restoreUncertain = true;
        await reconcile(false);
      }
    } finally {
      command.restorePending = false;
      if (current(owner, ownerTicket) && command.episode === expectedEpisode) updateIntent((value) => value + 1);
    }
  }

  async function deletePost() {
    const command = lifetime.intent;
    if (!commandReady() || !ownsPost || command.erasePending) return;
    if (command.eraseApplied && command.restoreApplied && post.availability === 'available') {
      command.episode += 1;
      command.eraseKey = undefined;
      command.eraseApplied = false;
      command.restoreKey = undefined;
      command.restoreApplied = false;
      command.restoreUncertain = false;
      command.locallyDeleted = false;
    } else if (command.eraseApplied) {
      return;
    } else {
      command.episode += 1;
    }
    const episode = command.episode;
    command.erasePending = true;
    command.eraseKey ??= crypto.randomUUID();
    const idempotencyKey = command.eraseKey;
    let result: Awaited<ReturnType<typeof erasePost>>;
    try {
      if (!commandReady() || command.episode !== episode) {
        command.erasePending = false;
        return;
      }
      result = await erasePost({
        data: {
          postId: lifetime.binding.postId,
          idempotencyKey,
          ...(lifetime.binding.target.kind === 'thread' ? { openingThreadId: lifetime.binding.target.id } : {}),
        },
        headers: { 'X-CSRF-Token': lifetime.csrfToken },
      });
    } catch (error) {
      command.erasePending = false;
      if (current() && command.episode === episode) {
        updateIntent((value) => value + 1);
        throw error;
      }
      return;
    }
    command.erasePending = false;
    if (!current() || command.episode !== episode) return;
    if (!result.ok) {
      updateIntent((value) => value + 1);
      throw new Error(postDeleteFailureText(result));
    }
    command.eraseApplied = true;
    invalidateReview(post);
    command.locallyDeleted = true;
    command.restoreApplied = false;
    command.restoreUncertain = false;
    if (!current()) return;
    if (removedMinHeight === undefined) setRemovedMinHeight(itemElement.current?.getBoundingClientRect().height);
    if (!current()) return;
    setRestoreError(undefined);
    setExistingReviewId(undefined);
    if (!current()) return;
    const refreshed = await refreshCurrentPost(lifetime, ticket);
    if (!current() || command.episode !== episode) return;
    if (!refreshed) {
      // This byte-free placeholder records the applied deletion, not a native expiry or a read grant.
      onChange({
        id: lifetime.binding.postId,
        threadId: lifetime.binding.threadId,
        route: post.route,
        parentId: post.parentId,
        body: null,
        sha256: null,
        availability: 'erased',
        removed: true,
        ...('authorId' in post ? { authorId: post.authorId } : {}),
        ...('revisionId' in post ? { revisionId: post.revisionId } : {}),
      });
    }
    if (!current()) return;
    restoreMenuFocus.current = true;
    updateIntent((value) => value + 1);
    if (lifetime.binding.target.kind === 'thread') onOpeningPostChange(false);
    if (!current()) return;
    undoToast(m.thread_post_deleted_toast(), () => void restoreRemovedPost(lifetime, ticket, episode), {
      undo: m.thread_post_undo(),
    });
  }

  if (post.availability !== 'available') {
    const canRestore =
      post.availability === 'erased' &&
      commandReady() &&
      !intent.restoreApplied &&
      (intent.locallyDeleted || hasRestoreEligibility(post));
    return (
      <RemovedPost
        post={post}
        authors={authors}
        now={now}
        {...(viewerId !== undefined ? { viewerId } : {})}
        anchorId={anchorId}
        itemRef={itemElement}
        menuButton={menuButton}
        openingActions={openingActions}
        {...(removedMinHeight !== undefined ? { minHeight: removedMinHeight } : {})}
        restoreError={feedbackLifetime.current === lifetime ? restoreError?.message : undefined}
        existingReviewId={feedbackLifetime.current === lifetime ? existingReviewId : undefined}
        restored={intent.restoreApplied}
        deadlineUnknown={intent.locallyDeleted && !('restorableUntil' in post && post.restorableUntil)}
        {...(feedbackLifetime.current === lifetime && restoreError?.retryRead
          ? {
              onRefresh: () => {
                if (!current()) return;
                rememberRestoreFocus();
                void refreshCurrentPost(lifetime, ticket);
              },
            }
          : {})}
        onCopyLink={copyLink}
        {...(canRestore ? { onRestore: () => void restoreRemovedPost(lifetime, ticket, intent.episode) } : {})}
      >
        <ReplyContext parentId={post.parentId} parents={replyParents} authors={authors} reader={replyParentReader} />
      </RemovedPost>
    );
  }

  const author = authorId === undefined ? undefined : postAuthors?.[authorId];
  const authorName = postAuthorName(author?.id === authorId ? author : undefined);
  const postSource = savedPostSource(
    threadTitle || m.threads_untitled(),
    { createdAt: post.createdAt, isReply: post.parentId !== null },
    authorName,
  );
  const contentTitle =
    target.kind === 'post'
      ? [m.thread_branch_position({ position: pageIndex + 1 }), authorName].filter(Boolean).join(' · ')
      : (threadTitle ?? undefined);
  const guestReply =
    target.kind === 'post' && guestReplyHref
      ? {
          returnTo: guestReplyHref,
          target: [
            m.thread_branch_position({ position: pageIndex + 1 }),
            author && author.id === authorId && author.state !== 'deleted' ? author.displayName : null,
            threadTitle ?? m.threads_untitled(),
          ]
            .filter(Boolean)
            .join(' · '),
        }
      : undefined;
  const guestSaveHref =
    !signedIn && sessionKnown && sessionRecord?.state === 'signed-out'
      ? threadPostShareLocation(getLocale(), post, threadTitle)
      : undefined;
  const byline = (previewAction: ReactNode) => (
    <Byline
      peers={authors}
      author={author}
      size={target.kind === 'thread' ? 'default' : 'sm'}
      createdAt={post.createdAt}
      revisedAt={post.revisedAt}
      publishedByDelegate={post.publishedByDelegate}
      now={now}
      showAuthor={authors !== null && authorId !== undefined}
      className="min-h-8 min-w-0 flex-1 basis-40"
      previewAction={previewAction}
    />
  );
  const identity =
    !editing &&
    authorId &&
    !ownsPost &&
    author?.id === authorId &&
    author.state !== 'deleted' &&
    isMentionHandle(author.handle) ? (
      signedIn && personalReady && viewerId ? (
        <PostAuthorFollow
          key={lifetime.id}
          authorId={authorId}
          handle={author.handle}
          viewerId={viewerId}
          isCurrent={() => commandReady()}
          render={byline}
          returnFocus={() =>
            itemElement.current?.querySelector<HTMLAnchorElement>('header [data-slot="hover-card-trigger"]') ?? null
          }
        />
      ) : !signedIn && sessionKnown && sessionRecord?.state === 'signed-out' ? (
        byline(<FollowSignIn full author={author.handle} returnTo={`${returnTo.split('#')[0]}#${anchorId}`} />)
      ) : (
        byline(null)
      )
    ) : (
      byline(null)
    );

  return (
    <PostReadingFrame
      anchorId={anchorId}
      itemRef={itemElement}
      byline={identity}
      presence={
        signedIn && personalReady && composedViewerCurrent && !titleReadbackCurrent ? (
          <PostPresence
            threadId={post.threadId}
            postId={post.id}
            opening={target.kind === 'thread'}
            row={itemElement}
          />
        ) : null
      }
      actions={
        <PostInspection
          postId={post.id}
          placement={
            signedIn && sessionKnown && !editing
              ? { source: postSource, current: () => current(), reply: target.kind === 'post' }
              : undefined
          }
          guestSave={guestSaveHref && target.kind === 'post' ? { href: guestSaveHref, source: postSource } : undefined}
          correction={
            linkedReply &&
            !editing &&
            target.kind === 'post' &&
            post.visibility === 'published' &&
            post.revisionId &&
            post.subjectIds?.length ? (
              <ReplySubjects
                originSubject={linkedReply.originSubject}
                key={lifetime.id}
                reply={{ postId: post.id, revisionId: post.revisionId }}
                current={() => current()}
              />
            ) : null
          }
          search={historyOrigin.search}
          triggerRef={menuButton}
          extraEntries={openingActions && [openingActions.refreshEntry, openingActions.erasureEntry]}
          readerTools={target.kind === 'thread' && sessionKnown ? readerTools : undefined}
          details={
            editing ? null : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <p className="mr-auto min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {m.thread_history_licence()}: {post.licence}
                </p>
                <div className="min-w-0 basis-full empty:hidden">
                  <RevisionProvenance
                    revision={post}
                    subjects={subjects}
                    currentVote={ownsPost ? (currentVote ?? null) : null}
                    review={review}
                    showLicence={false}
                    publishedCitations={publishedCitationsForPost(composed?.reviewContext, post)}
                    reviewTarget={
                      composed?.reviewContext?.source.postId === post.id &&
                      composed.reviewContext.source.revisionId === post.revisionId
                        ? composed.reviewContext.target
                        : undefined
                    }
                  />
                </div>
                {post.revisionId ? (
                  <a
                    href={exactRevisionHref({ postId: post.id, revisionId: post.revisionId }, getLocale())}
                    className="ui-touch-target inline-flex min-h-9 items-center text-sm underline underline-offset-4"
                  >
                    {m.exact_revision_heading()}
                  </a>
                ) : null}
                {showHistory ? (
                  <PostHistory
                    postId={post.id}
                    readAuthority={historyScope}
                    returnOrigin={{
                      pathname: historyOrigin.pathname,
                      search: historyOrigin.search,
                    }}
                    navigateToExactRevision={(identity, historyReturn) => {
                      void router.navigate(exactRevisionRoute(identity, historyReturn));
                    }}
                    {...(viewerId ? { viewerId } : {})}
                    review={review}
                  />
                ) : null}
                <div className="flex min-w-0 basis-full flex-wrap items-center gap-2 border-t pt-2 empty:hidden">
                  <SaveDiscussionPosition postId={post.id} />
                  <ThreadUnread postId={post.id} />
                </div>
              </div>
            )
          }
        >
          {(entries) => {
            const menu = (entries: MenuEntry[]) =>
              editing || translating === lifetime ? (
                <span />
              ) : !sessionKnown || titleReadbackCurrent ? (
                <ContentActionMenu
                  title={labels.moreActions}
                  contentTitle={contentTitle}
                  entries={entries}
                  triggerRef={menuButton}
                  closeOnNavigation
                />
              ) : ownsPost ? (
                <ContentActions
                  key={lifetime.id}
                  closeOnNavigation
                  labels={labels}
                  contentTitle={contentTitle}
                  extraEntries={[...entries, pathMenuEntry(target)]}
                  onCopyLink={copyLink}
                  onDelete={deletePost}
                  onEdit={() => {
                    if (!commandReady() || !ownsPost) return;
                    if (fic) {
                      void router.navigate({ href: ficHref(getLocale(), post.id) });
                      return;
                    }
                    const key = crypto.randomUUID();
                    editOwner.current = { lifetime, ticket, key, references };
                    setEditSubjectIds(undefined);
                    setEditSelectionLocked(false);
                    setEditCitations(undefined);
                    setEditTags(undefined);
                    setEditKey(key);
                    setEditing(true);
                  }}
                  ownsContent
                  triggerRef={menuButton}
                />
              ) : (
                <ResourceMoreActions
                  favoriteMode="none"
                  contentTitle={contentTitle}
                  triggerRef={menuButton}
                  extraEntries={entries}
                  target={target}
                  ruleSource={{ kind: 'place', id: placeId }}
                  {...(post.revisionId ? { revisionId: post.revisionId } : {})}
                  canonicalHref={shareHref}
                  sourceIsCurrent={() => current()}
                  verification={verification}
                />
              );
            return (
              <FeedActionBar
                locale={getLocale()}
                {...(sessionKnown ? { publicShareHref: shareHref } : {})}
                href={actionHref}
                title={threadTitle ?? m.threads_untitled()}
                signedIn={signedIn}
                layout="detail"
                origin={{ key: String(lifetime.id), isCurrent: () => current() }}
                reaction={
                  countsAvailable || privateVote
                    ? {
                        target,
                        counts: countsAvailable ? counts : {},
                        completeCounts: countsAvailable,
                        value,
                        // Acknowledged votes stay in the current queue. Invalidating the page retires reply advice.
                        personalReady: personalReady && canReact && reactionViewerAvailable,
                        ...(composed ? { sourceWatermark: composed.reactionsAsOf } : {}),
                        settleWithRead: false,
                        reactionOrigin: {
                          key: String(lifetime.id),
                          reader: viewerId ?? null,
                          isCurrent: () => current(),
                        },
                      }
                    : undefined
                }
                replyCount={openingActions?.replyCount}
                replyUnavailable={target.kind === 'post' && replyUnavailable}
                reply={
                  target.kind === 'thread'
                    ? openingActions?.reply
                    : {
                        onReply,
                        disabled: replyPending || !personalReady,
                        label: m.thread_reply_to_post(),
                        guestReply,
                      }
                }
                shareMenu={
                  target.kind === 'post'
                    ? {
                        triggerRef: menuButton,
                        render: (share) => menu(share ? [share, ...entries] : entries),
                      }
                    : undefined
                }
                overflow={target.kind === 'thread' ? menu(entries) : undefined}
              >
                {editing ? null : acceptedAnswerAction}
                {!editing && target.kind === 'thread' ? (
                  <FavoriteButton postId={post.id} source={postSource} guestHref={guestSaveHref} />
                ) : null}
                {acceptedAnswerFeedback ? <div className="basis-full">{acceptedAnswerFeedback}</div> : null}
              </FeedActionBar>
            );
          }}
        </PostInspection>
      }
      context={
        <>
          <PostReturn postId={post.id} />
          <SavedPostMarker postId={post.id} />
          {post.parentId && post.parentId !== post.id && !parentInPath ? (
            <ReplyContext
              parentId={post.parentId}
              parents={replyParents}
              authors={authors}
              reader={replyParentReader}
            />
          ) : null}
        </>
      }
    >
      {editing ? (
        <>
          {review && viewerId && post.subjectIds.length === 1 && composed?.reviewContext?.source.postId === post.id ? (
            <ReviewRatingSelection
              key={editKey}
              expectedReader={viewerId}
              credential={lifetime.csrfToken}
              disabled={editSelectionLocked}
              subjectId={post.subjectIds[0]!}
              subjectType={
                composed.reviewContext.target.state === 'available' &&
                composed.reviewContext.target.subject.id === post.subjectIds[0]
                  ? composed.reviewContext.target.subject.kind
                  : undefined
              }
              initialQuestions={
                publishedCitationsForPost(composed?.reviewContext, post)?.flatMap((citation) =>
                  citation.state === 'available' && citation.currentQuestion?.id === citation.questionId
                    ? [citation.currentQuestion]
                    : [],
                ) ?? []
              }
              published={post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : [])}
              value={editCitations ?? post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : [])}
              onChange={(votes) => {
                const owner = editOwner.current;
                if (!editSelectionLocked && owner?.lifetime.isCommandReady(owner.ticket)) setEditCitations(votes);
              }}
            />
          ) : null}
          {ownThemes && (
            <ReviewThemePicker
              key={editKey + '-themes'}
              value={editTags ?? ownThemes.author}
              automatic={ownThemes.automatic}
              disabled={editSelectionLocked}
              onChange={(items) => {
                const owner = editOwner.current;
                if (!editSelectionLocked && owner?.lifetime.isCommandReady(owner.ticket)) setEditTags(items);
              }}
            />
          )}
          {realmOpening && <p className="mb-1 text-sm text-muted-foreground">{m.thread_opening_links_approval()}</p>}
          {openingLinks === 'retired' ? (
            <p role="alert" className="text-sm text-destructive">
              {m.thread_opening_links_retired()}
            </p>
          ) : references && canEditLinks() ? (
            <OpeningLinks
              key={editKey}
              source={references}
              selected={editSubjectIds ?? references.subjectIds}
              disabled={editSelectionLocked}
              current={canEditLinks}
              onChange={(ids) => {
                if (editSelectionLocked || !canEditLinks()) return;
                setEditSubjectIds(sameSubjectOrder(ids, references.subjectIds) ? undefined : ids);
              }}
            />
          ) : null}
          <InlinePostEditor
            publishedPostId={post.id}
            interactiveEdit={
              interactivePilot || post.presentation
                ? {
                    presentation: post.presentation,
                    title: openingTitle,
                    licence: 'licence' in post && typeof post.licence === 'string' ? post.licence : undefined,
                    subjectIds: editSubjectIds ?? post.subjectIds,
                    restoreSubjects: (ids) => {
                      if (editSelectionLocked || !references || !canEditLinks()) return;
                      setEditSubjectIds(sameSubjectOrder(ids, references.subjectIds) ? undefined : ids);
                    },
                  }
                : undefined
            }
            destination={threadTitle ?? undefined}
            reviewScope={editSubjectIds === undefined ? reviewScope : undefined}
            openingLinks={openingLinks}
            {...(editOwner.current?.references ? { bodyLabel: m.thread_new_body_label() } : {})}
            reviewOpening={review && target.kind === 'thread'}
            onRevisionReplacement={
              (review || editOwner.current?.references) && target.kind === 'thread'
                ? () => {
                    const owner = editOwner.current;
                    cancelEdit();
                    if (owner?.lifetime.isCurrent(owner.ticket))
                      void refreshRevisedOpening(owner.lifetime, owner.ticket);
                  }
                : undefined
            }
            selectionKey={
              editCitations === undefined && editTags === undefined && editSubjectIds === undefined
                ? undefined
                : JSON.stringify([editCitations, editTags?.map((tag) => tag.id), editSubjectIds])
            }
            onSelectionLock={setEditSelectionLocked}
            initialBody={post.body}
            initialTitle={openingTitle}
            initialMediaIds={post.mediaIds}
            inspectionAdmission={{
              authority: editOwner.current?.lifetime ?? lifetime,
              current: () => {
                const owner = editOwner.current;
                return !!owner && owner.lifetime.isCurrent(owner.ticket);
              },
            }}
            revisionId={post.revisionId}
            idempotencyKey={editKey}
            containerId={post.threadId}
            onCancel={cancelEdit}
            onSubmit={async ({ body, title, revisionId, idempotencyKey, mediaIds, presentation, licence }) => {
              const owner = editOwner.current;
              if (
                !owner ||
                !owner.lifetime.isCommandReady(owner.ticket) ||
                owner.lifetime.binding.postId !== post.id ||
                owner.lifetime.binding.threadId !== post.threadId ||
                owner.key !== editKey ||
                (editSubjectIds !== undefined && (!canEditLinks() || revisionId !== owner.references?.revisionId))
              )
                return { ok: false, reason: 'unavailable' };
              const command = {
                postId: owner.lifetime.binding.postId,
                body,
                ...(presentation === undefined ? {} : { presentation }),
                revisionId,
                idempotencyKey,
                mediaIds:
                  editSubjectIds !== undefined && serializeDocument(body) === serializeDocument(post.body)
                    ? [...post.mediaIds]
                    : [...mediaIds],
                ...(editSubjectIds === undefined ? {} : { subjectIds: [...editSubjectIds] }),
                ...(title === undefined ? {} : { title }),
                ...(openingTitle === undefined && editSubjectIds === undefined
                  ? {}
                  : { readCurrentOpeningTitle: review ? ('review' as const) : ('discussion' as const) }),
                ...(editTags && ownThemes ? { reviewTagIds: editTags.map((tag) => tag.id) } : {}),
                ...(editCitations === undefined ? {} : { voteCitations: editCitations }),
                ...(licence
                  ? { licence }
                  : 'licence' in post && typeof post.licence === 'string'
                    ? { licence: post.licence }
                    : {}),
              };
              if (!owner.lifetime.isCommandReady(owner.ticket)) return { ok: false, reason: 'unavailable' };
              const result = await revisePost({
                data: command,
                headers: { 'X-CSRF-Token': owner.lifetime.csrfToken },
                fetch: draftFetch(body),
              });
              if (!owner.lifetime.isCurrent(owner.ticket)) return { ok: false, reason: 'unavailable' };
              if (result.ok && editSubjectIds !== undefined) {
                const revised = result.post;
                if (
                  revised.availability !== 'available' ||
                  revised.id !== post.id ||
                  revised.threadId !== post.threadId ||
                  revised.authorId !== viewerId ||
                  !revised.revisionId ||
                  revised.revisionId === revisionId ||
                  !Array.isArray(revised.subjectIds) ||
                  !sameSubjectOrder(revised.subjectIds, editSubjectIds)
                )
                  return { ok: false, reason: 'unavailable' };
              }
              return result;
            }}
            onSuccess={(updated) => {
              const owner = editOwner.current;
              if (!owner || !owner.lifetime.isCurrent(owner.ticket)) return;
              editOwner.current = undefined;
              setEditSubjectIds(undefined);
              setEditing(false);
              if (!owner.lifetime.isCurrent(owner.ticket)) return;
              invalidateReview(post);
              // The response carries the revised Post, not the admission for its new opening.
              if (target.kind === 'thread') {
                void refreshRevisedOpening(owner.lifetime, owner.ticket);
                return;
              }
              onChange(updated);
              if (owner.lifetime.isCurrent(owner.ticket)) void onMutation();
            }}
          />
        </>
      ) : (
        <>
          {titleReadbackCurrent && titleReadback?.pending === false ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => void refreshRevisedOpening(lifetime, ticket)}
            >
              {m.thread_post_refresh()}
            </Button>
          ) : null}
          <ThreadPostReadingBody
            post={post}
            interactive={
              interactivePilot &&
              post.presentation &&
              !review &&
              !titleReadbackCurrent &&
              signedIn &&
              sessionKnown &&
              personalReady &&
              viewerId &&
              composedViewerCurrent
                ? { visit: lifetime.id, title: threadTitle ?? undefined }
                : undefined
            }
            boardIntent={boardIntent}
            guestBoardHref={guestReplyHref && !replyUnavailable && !titleReadbackCurrent ? guestSaveHref : undefined}
            translationAuthor={
              ownsPost && !fic && post.visibility === 'published' && signedIn && personalReady && !titleReadbackCurrent
                ? {
                    current: () => commandReady(),
                    currentHref: actionHref,
                    onEditing: (active) => setTranslating(active ? lifetime : undefined),
                    opening: target.kind === 'thread',
                    write: async (command) => {
                      if (!commandReady()) return { ok: false, reason: 'forbidden' };
                      return revisePost({
                        data: command,
                        headers: { 'X-CSRF-Token': lifetime.csrfToken },
                        fetch: draftFetch(command.body),
                      });
                    },
                    committed: (updated, language) => {
                      if (!current() || updated.availability !== 'available' || updated.id !== post.id) return;
                      const pin = updated.translations?.choices.find((row) => row.language === language);
                      if (pin) rememberTranslation(post.id, pin);
                      onChange(updated);
                      if (current()) void onMutation();
                    },
                  }
                : undefined
            }
            author={author?.state !== 'deleted' ? author?.displayName || author?.handle || undefined : undefined}
            reply={
              signedIn && personalReady && !replyPending && !replyUnavailable && !titleReadbackCurrent
                ? onQuoteReply
                : undefined
            }
            pageIndex={documentIndex}
            documentMedia={documentMedia}
            mentions={mentions}
            readerIdentity={lifetime}
            isReaderCurrent={() => current()}
          />
          {fic ? <FicPostLink postId={post.id} /> : null}
          {post.revisionId && !titleReadbackCurrent ? (
            <PostQuoteCopy
              key={lifetime.id}
              postId={post.id}
              revisionId={post.revisionId}
              frame={itemElement}
              onQuoteReply={signedIn && personalReady && !replyPending && !replyUnavailable ? onQuoteReply : undefined}
              isCurrent={() => current()}
            />
          ) : null}
        </>
      )}
    </PostReadingFrame>
  );
}
