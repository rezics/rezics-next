import { ReviewRatingSelection } from './review-rating-selection';
import { RemovedPost } from './post-removed';
import { ReplyContext, type ReplyParentReader, type ReplyParents } from './reply-context';
import { draftFetch, InlinePostEditor } from './composer';
import { erasePost, restorePost as restorePostAction, revisePost, type WriteFailure } from './actions';
import type { ThreadSubject } from './subjects';
import type { VoteCitation } from './post-writes';
import {
  ConversationKind,
  ThreadReviewContext,
  publishedCitationForPost,
  publishedCitationsForPost,
} from './thread-reading-context';
import { RevisionProvenance } from './revision-provenance-view';
import { exactRevisionHref, exactRevisionRoute } from './exact-revision-href';
import { PostHistory } from './post-history';
import { FeedActionBar, feedFeedbackEntries } from '../features/feed/action-bar';
import { Byline } from './byline';
import type { VerificationConfig } from '../report/turnstile';
import { PostActions } from '../report/content-actions';
import type { ThreadPost } from './reads';
import type { PageAuthors } from '../identity/read';
import type { ReactionKind } from '@rezics/ui/reactions';
import { undoToast } from '@rezics/ui/undo-toast';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { PostReadingFrame } from './post-reading-frame';
import { ThreadPostReadingBody } from './post-reading-body';
import { DiscussionPositionEntry, SaveDiscussionPosition } from './thread-reading-position';
import type { DocumentMentions } from '../document-body';
import type { ThreadDocumentMedia } from './document-media-read';
import { ContentActions } from '@rezics/ui/content-actions';
import { useRouter, useRouterState } from '@tanstack/react-router';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { threadLocation, threadSearch } from './thread-href';
import { BoardContext } from './thread-context';
import { ThreadSubjects } from './thread-subjects';
import type { ThreadReadingPage } from './thread-reading';
import { threadPageOperation, threadPageViewerMatches } from './thread-page-advice';
import type { ThreadPageObservation } from './thread-page';
import { admittedBoardReturn, boardReturnMatches, boardReturnRestart, boardPreparedSearch } from './board-navigation';
import { PageHeading } from '../shell/page-heading';
import {
  postCommandSessionIdentity,
  postCommandSessionSource,
  PostCommandLifetime,
  type PostCommandBinding,
} from './post-command-lifetime';

export function ThreadReadingHeader({
  page,
  title,
  watch,
  boardReturn,
  boardReturnCurrent = true,
}: {
  page: ThreadReadingPage;
  title: string | null;
  watch?: ReactNode;
  boardReturn?: string | undefined;
  boardReturnCurrent?: boolean;
}) {
  const origin = admittedBoardReturn(boardReturn);
  const currentOrigin = origin && boardReturnCurrent && boardReturnMatches(origin, page.board?.id, getLocale());
  const subjectReturn = currentOrigin ? boardPreparedSearch({ href: origin }, getLocale()).returnTo : undefined;
  const restart = origin ? boardReturnRestart(origin) : undefined;
  return (
    <header
      data-slot="conversation-header"
      className="min-h-8 min-w-0 scroll-mt-24 space-y-5 px-1 [overflow-wrap:anywhere]"
    >
      <div data-slot="conversation-navigation" className="min-w-0 space-y-1">
        <BoardContext
          realm={page.realm}
          board={page.board}
          boardReturn={currentOrigin ? origin : undefined}
          prominent
        />
        {subjectReturn ? (
          <a
            data-slot="thread-subject-return"
            href={subjectReturn}
            className="inline-flex max-w-full items-center rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {m.subject_connections_return()}
          </a>
        ) : null}
        {currentOrigin ? (
          <a
            href={origin}
            className="inline-flex max-w-full items-center rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {m.board_reading_return()}
          </a>
        ) : origin ? (
          <div role="status" className="space-y-2 text-sm">
            <p>{m.board_reading_return_unavailable()}</p>
            {restart ? (
              <a href={restart} className="underline underline-offset-4">
                {m.board_reading_restart()}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
      <div data-slot="conversation-identity" className="min-w-0 space-y-3">
        <ConversationKind kind={page.thread.kind} />
        <PageHeading className="max-w-[32ch] text-2xl leading-tight text-balance sm:text-3xl">
          {title ?? m.threads_untitled()}
        </PageHeading>
        {watch ? (
          <div data-slot="thread-watch-entry" className="flex min-w-0 flex-wrap items-center gap-2">
            {watch}
          </div>
        ) : null}
        <DiscussionPositionEntry thread={{ id: page.thread.id, title }} boardReturn={origin} />
      </div>
      <div data-slot="conversation-subject-context" className="min-w-0 space-y-3">
        <ThreadSubjects subjects={page.subjects} />
        <ThreadReviewContext
          context={page.reviewContext}
          thread={page.thread}
          posts={page.posts.posts}
          cursor={page.composed?.query.cursor}
          boardReturn={boardReturn}
          locale={getLocale()}
        />
      </div>
      {page.linkedPostUnavailable ? (
        <div data-slot="conversation-status" role="status" className="space-y-2">
          <p>{m.thread_post_unavailable()}</p>
          <a
            href={threadLocation(getLocale(), { id: page.thread.id, title }, undefined, undefined, undefined, origin)}
            className="underline"
          >
            {m.thread_posts_heading()}
          </a>
        </div>
      ) : null}
    </header>
  );
}

function postDeleteFailureText(failure: WriteFailure): string {
  return failure.reason === 'closed' ? m.thread_write_closed() : m.thread_delete_failure();
}

export function copyThreadPostLink(post: Pick<ThreadPost, 'id' | 'threadId'>): Promise<void> {
  const href = threadLocation(getLocale(), { id: post.threadId }, undefined, post.id);
  return navigator.clipboard.writeText(new URL(href, window.location.origin).href);
}

export function ThreadReadingPost({
  post,
  pageIndex,
  composed,
  reactionFieldsAvailable = true,
  reactionViewerAvailable = true,
  readAuthority,
  historyReadAuthority = readAuthority,
  connectingHistoryPost,
  historySessionPending = false,
  authors,
  mentions,
  documentMedia,
  now,
  viewerId,
  personalReady,
  onChange,
  anchorId,
  target,
  counts,
  value,
  signedIn,
  sessionKnown = true,
  returnTo,
  verification,
  onMutation,
  onPageRefresh,
  onOpeningPostChange,
  replyParents,
  replyParentReader,
  replyPending,
  onReply,
  subjects,
  currentVote,
  currentVotes,
  review,
}: {
  post: ThreadPost;
  pageIndex: number;
  composed?: ThreadPageObservation | undefined;
  reactionFieldsAvailable?: boolean;
  reactionViewerAvailable?: boolean;
  readAuthority?: object | undefined;
  historyReadAuthority?: object | undefined;
  connectingHistoryPost?: ThreadPost;
  historySessionPending?: boolean;
  authors: PageAuthors;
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
  onPageRefresh: () => Promise<ThreadReadingPage | undefined>;
  onOpeningPostChange: (restored: boolean) => void;
  replyParents: ReplyParents;
  replyParentReader?: ReplyParentReader | undefined;
  replyPending: boolean;
  onReply: () => void;
  subjects: ThreadSubject[];
  currentVote: VoteCitation | undefined;
  currentVotes?: Record<string, VoteCitation> | undefined;
  review: boolean;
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
  const reactionsAvailable = reactionFieldsAvailable && (!composed || composed.currentness.reactions === 'current');
  const [editing, setEditing] = useState(false);
  const [editSelectionLocked, setEditSelectionLocked] = useState(false);
  const [editCitations, setEditCitations] = useState<VoteCitation[] | undefined>();
  const [editKey, setEditKey] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [existingReviewId, setExistingReviewId] = useState<string>();
  const [, updateIntent] = useState(0);
  const [removedMinHeight, setRemovedMinHeight] = useState<number>();
  const menuButton = useRef<HTMLButtonElement>(null);
  const itemElement = useRef<HTMLLIElement>(null);
  const editOwner = useRef<{ lifetime: PostCommandLifetime; ticket: number; key: string } | undefined>(undefined);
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
  const current = (owner = lifetime, ownerTicket = ticket) => owner.isCurrent(ownerTicket);
  const commandReady = (owner = lifetime, ownerTicket = ticket) => owner.isCommandReady(ownerTicket);
  const feedbackLifetime = useRef(lifetime);
  useEffect(() => {
    setRestoreError('');
    setExistingReviewId(undefined);
    feedbackLifetime.current = lifetime;
  }, [lifetime]);
  const restoreMenuFocus = useRef(false);
  const restorePostFocus = useRef(false);
  const ownsPost = viewerId !== undefined && post.availability === 'available' && authorId === viewerId;

  useEffect(() => {
    if (!current()) {
      restoreMenuFocus.current = false;
      restorePostFocus.current = false;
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
    if (restorePostFocus.current && !editing && post.availability === 'available') {
      restorePostFocus.current = false;
      itemElement.current?.focus();
    }
  }, [editing, post.availability, lifetime, ticket]);

  const labels = {
    moreActions: m.thread_content_more_actions(),
    copyLink: m.thread_content_copy_link(),
    edit: m.thread_content_edit(),
    delete: m.thread_content_delete(),
    deleteTitle: m.thread_delete_title(),
    deleteDescription: m.thread_delete_description(),
    confirmDelete: m.thread_delete_confirm(),
    cancel: m.thread_delete_cancel(),
    deleteFailure: m.thread_delete_failure(),
  };

  async function copyLink() {
    await copyThreadPostLink(post);
  }

  function cancelEdit() {
    if (current()) restoreMenuFocus.current = true;
    editOwner.current = undefined;
    setEditing(false);
  }

  async function refreshCurrentPost(owner = lifetime, ownerTicket = ticket) {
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
      setRestoreError('');
      return refreshedPost;
    } catch {
      if (current(owner, ownerTicket) && command.read === read) {
        setRestoreError(
          command.restoreApplied
            ? m.thread_post_restore_read_failure()
            : command.restoreUncertain
              ? m.thread_post_restore_unknown()
              : m.thread_post_delete_read_failure(),
        );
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
      !(command.locallyDeleted || hasRestoreEligibility(post) || command.restoreApplied)
    )
      return;
    command.restorePending = true;
    if (current(owner, ownerTicket)) {
      setRestoreError('');
      setExistingReviewId(undefined);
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
          setRestoreError(m.thread_post_restore_conflict());
        } else {
          setRestoreError(command.restoreUncertain ? m.thread_post_restore_unknown() : m.thread_post_restore_failure());
        }
        return;
      }
      command.restoreApplied = true;
      command.locallyDeleted = false;
      command.restoreUncertain = false;
      command.restoreKey = undefined;
      if (!current(owner, ownerTicket)) return;
      restorePostFocus.current = true;
      await refreshCurrentPost(owner, ownerTicket);
    } catch {
      if (current(owner, ownerTicket) && command.episode === expectedEpisode) {
        command.restoreUncertain = true;
        setRestoreError(m.thread_post_restore_unknown());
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
    command.locallyDeleted = true;
    command.restoreApplied = false;
    command.restoreUncertain = false;
    if (!current()) return;
    if (removedMinHeight === undefined) setRemovedMinHeight(itemElement.current?.getBoundingClientRect().height);
    if (!current()) return;
    setRestoreError('');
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
        {...(removedMinHeight !== undefined ? { minHeight: removedMinHeight } : {})}
        restoreError={feedbackLifetime.current === lifetime ? restoreError : ''}
        existingReviewId={feedbackLifetime.current === lifetime ? existingReviewId : undefined}
        restored={intent.restoreApplied}
        deadlineUnknown={intent.locallyDeleted && !('restorableUntil' in post && post.restorableUntil)}
        {...(feedbackLifetime.current === lifetime && restoreError
          ? { onRefresh: () => void refreshCurrentPost(lifetime, ticket) }
          : {})}
        onCopyLink={copyLink}
        {...(canRestore ? { onRestore: () => void restoreRemovedPost(lifetime, ticket, intent.episode) } : {})}
      >
        <ReplyContext parentId={post.parentId} parents={replyParents} authors={authors} reader={replyParentReader} />
      </RemovedPost>
    );
  }

  return (
    <PostReadingFrame
      anchorId={anchorId}
      itemRef={itemElement}
      byline={
        <Byline
          author={authorId === undefined ? undefined : authors?.[authorId]}
          createdAt={post.createdAt}
          revisedAt={post.revisedAt}
          now={now}
          showAuthor={authors !== null && authorId !== undefined}
          className="min-h-8 min-w-0 flex-1 basis-40"
        />
      }
      details={
        editing ? null : (
          <footer className="mt-3 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p className="mr-auto min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {m.thread_history_licence()}: {post.licence}
            </p>
            <Collapsible className="contents">
              <CollapsibleTrigger
                aria-controls={`revision-details-${post.id}`}
                render={<Button variant="ghost" size="sm" />}
              >
                {m.thread_provenance_heading()}
              </CollapsibleTrigger>
              <CollapsibleContent
                id={`revision-details-${post.id}`}
                keepMounted
                className="order-last min-w-0 basis-full space-y-3 pt-3"
              >
                <RevisionProvenance
                  revision={post}
                  subjects={subjects}
                  currentVotes={ownsPost ? currentVotes : undefined}
                  currentVote={ownsPost ? (currentVote ?? null) : null}
                  review={review}
                  showLicence={false}
                  publishedCitations={publishedCitationsForPost(composed?.reviewContext, post)}
                  publishedCitation={publishedCitationForPost(composed?.reviewContext, post)}
                  reviewTarget={
                    composed?.reviewContext?.source.postId === post.id &&
                    composed.reviewContext.source.revisionId === post.revisionId
                      ? composed.reviewContext.target
                      : undefined
                  }
                />
                {post.revisionId ? (
                  <a
                    href={exactRevisionHref({ postId: post.id, revisionId: post.revisionId }, getLocale())}
                    className="text-sm underline underline-offset-4"
                  >
                    {m.exact_revision_heading()}
                  </a>
                ) : null}
              </CollapsibleContent>
            </Collapsible>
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
                className="contents"
              />
            ) : null}
          </footer>
        )
      }
      actions={
        <FeedActionBar
          locale={getLocale()}
          href={threadLocation(
            getLocale(),
            { id: post.threadId },
            undefined,
            post.id,
            undefined,
            threadSearch(Object.fromEntries(historyOrigin.searchParams)).boardReturn,
          )}
          title={m.threads_untitled()}
          signedIn={signedIn}
          overflowPending={!sessionKnown}
          plain={target.kind === 'post'}
          layout="detail"
          origin={{ key: String(lifetime.id), isCurrent: () => current() }}
          reaction={
            reactionsAvailable
              ? {
                  target,
                  counts,
                  value,
                  onMutation,
                  personalReady: personalReady && canReact && reactionViewerAvailable,
                  ...(composed ? { sourceWatermark: composed.reactionsAsOf } : {}),
                  settleWithRead: false,
                  reactionOrigin: { key: String(lifetime.id), reader: viewerId ?? null, isCurrent: () => current() },
                }
              : undefined
          }
          reply={{ onReply, disabled: replyPending || !personalReady, label: m.thread_reply_to_post() }}
          overflow={
            editing ? (
              <span />
            ) : ownsPost ? (
              <ContentActions
                key={lifetime.id}
                labels={labels}
                onCopyLink={copyLink}
                onDelete={deletePost}
                onEdit={() => {
                  if (!commandReady() || !ownsPost) return;
                  const key = crypto.randomUUID();
                  editOwner.current = { lifetime, ticket, key };
                  setEditSelectionLocked(false);
                  setEditCitations(undefined);
                  setEditKey(key);
                  setEditing(true);
                }}
                ownsContent
                triggerRef={menuButton}
                extraEntries={feedFeedbackEntries(getLocale(), signedIn, returnTo)}
              />
            ) : (
              <PostActions
                target={target}
                {...(post.revisionId ? { revisionId: post.revisionId } : {})}
                verification={verification}
                extraEntries={feedFeedbackEntries(getLocale(), signedIn, returnTo)}
              />
            )
          }
        >
          {editing ? null : <SaveDiscussionPosition postId={post.id} />}
        </FeedActionBar>
      }
      context={
        <ReplyContext parentId={post.parentId} parents={replyParents} authors={authors} reader={replyParentReader} />
      }
    >
      {editing ? (
        <>
          {review && post.subjectIds.length === 1 && composed?.reviewContext?.source.postId === post.id ? (
            <ReviewRatingSelection
              key={editKey}
              disabled={editSelectionLocked}
              subjectId={post.subjectIds[0]!}
              initialQuestions={
                publishedCitationsForPost(composed?.reviewContext, post)?.flatMap((citation) =>
                  citation.state === 'available' && citation.currentQuestion ? [citation.currentQuestion] : [],
                ) ?? []
              }
              value={editCitations ?? post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : [])}
              onChange={(votes) => {
                const owner = editOwner.current;
                if (!editSelectionLocked && owner?.lifetime.isCommandReady(owner.ticket)) setEditCitations(votes);
              }}
            />
          ) : null}
          <InlinePostEditor
            reviewSelectionKey={editCitations === undefined ? undefined : JSON.stringify(editCitations)}
            onReviewSelectionLock={setEditSelectionLocked}
            initialBody={post.body}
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
            onSubmit={async ({ body, revisionId, idempotencyKey, mediaIds }) => {
              const owner = editOwner.current;
              if (
                !owner ||
                !owner.lifetime.isCommandReady(owner.ticket) ||
                owner.lifetime.binding.postId !== post.id ||
                owner.lifetime.binding.threadId !== post.threadId
              )
                return { ok: false, reason: 'unavailable' };
              const command = {
                postId: owner.lifetime.binding.postId,
                body,
                revisionId,
                idempotencyKey,
                mediaIds: [...mediaIds],
                ...(editCitations === undefined ? {} : { voteCitations: editCitations }),
                ...('licence' in post && typeof post.licence === 'string' ? { licence: post.licence } : {}),
              };
              if (!owner.lifetime.isCommandReady(owner.ticket)) return { ok: false, reason: 'unavailable' };
              const result = await revisePost({
                data: command,
                headers: { 'X-CSRF-Token': owner.lifetime.csrfToken },
                fetch: draftFetch(body),
              });
              if (!owner.lifetime.isCurrent(owner.ticket)) return { ok: false, reason: 'unavailable' };
              return result;
            }}
            onSuccess={(updated) => {
              const owner = editOwner.current;
              if (!owner || !owner.lifetime.isCurrent(owner.ticket)) return;
              editOwner.current = undefined;
              setEditing(false);
              if (!owner.lifetime.isCurrent(owner.ticket)) return;
              onChange(updated);
              if (owner.lifetime.isCurrent(owner.ticket)) void onMutation();
            }}
          />
        </>
      ) : (
        <>
          <ThreadPostReadingBody
            post={post}
            pageIndex={pageIndex}
            documentMedia={documentMedia}
            mentions={mentions}
            readerIdentity={lifetime}
            isReaderCurrent={() => current()}
          />
        </>
      )}
    </PostReadingFrame>
  );
}
