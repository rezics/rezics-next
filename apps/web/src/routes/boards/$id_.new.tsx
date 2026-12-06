import { QuestionCandidates } from '../../community/realm-latest/question-candidates';
import { realmReadingReturn } from '../../community/realm-reading-return';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { QueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, notFound } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { startThread } from '../../threads/actions';
import { threadLocation } from '../../threads/thread-href';
import { boardPreparedSearch, boardRequestHref, boardReturnMatches } from '../../threads/board-navigation';
import { draftFetch, PostComposer } from '../../threads/composer';
import { ReviewFields } from '../../threads/review-fields';
import type { StartedThread, VoteCitation } from '../../threads/post-writes';
import { readNewThreadPage } from '../../threads/reads';
import type { SubjectPublicationPageResult, ThreadComposerDestination } from '../../threads/new-thread-read';
import { PageHeading } from '../../shell/page-heading';
import { canSubmitThread } from '../../threads/review-policy';
import { DiscussionSubjects } from '../../threads/discussion-subjects';
import { contentSubjectPreset } from '../../threads/content-subject-search';
import { CommunityPollFields } from '../../threads/community-poll-fields';
import {
  pollInputFromDraft,
  type CommunityPollDraft,
  type CommunityPollInput,
} from '../../threads/community-poll-draft';
import {
  compositionDestinationPanelKey,
  createCompositionDestinationReader,
  type CompositionDestinationProjection,
} from '../../threads/composition-destination';
import { CompositionDestinationPanel } from '../../threads/composition-destination-panel';
import { AuthoringDepartureProvider } from '../../threads/authoring-departure';
import {
  observeThreadCreationReader,
  threadCreationReaderObservationMatches,
  ThreadCreationLifetimeProvider,
  threadCreationEditorKey,
  threadCreationNavigationContext,
  threadCreationPreset,
  useThreadCreationLifetime,
  type ThreadCreationReaderAdmission,
} from '../../threads/thread-creation-lifetime';

export const Route = createFileRoute('/boards/$id_/new')({
  beforeLoad: requireSignedIn,
  loader: ({ params, context }) =>
    loadAdmittedNewThreadPage(context.queryClient, params.id, (expectedReaderSubject) =>
      readNewThreadPage({ data: { id: params.id, expectedReaderSubject } }),
    ),
  validateSearch: threadCreationPreset,
  head: ({ loaderData, match }) =>
    pageHead(
      { title: loaderData?.board.title ?? m.thread_new_heading(), robots: 'noindex, nofollow' },
      pageHeadContext(match.pathname),
    ),
  component: NewThreadPage,
});

export async function loadAdmittedNewThreadPage(
  client: QueryClient,
  id: string,
  read: (expectedReaderSubject: string) => Promise<Awaited<ReturnType<typeof readNewThreadPage>>>,
): Promise<Awaited<ReturnType<typeof readNewThreadPage>> & { readerAdmission: ThreadCreationReaderAdmission }> {
  return loadAdmittedThreadComposer(client, async (subject) => {
    const page = await read(subject);
    if (page.board.id !== id) throw notFound();
    return page;
  });
}

export async function loadAdmittedThreadComposer<Page extends { readerSubject: string }>(
  client: QueryClient,
  read: (expectedReaderSubject: string) => Promise<Page>,
): Promise<Page & { readerAdmission: ThreadCreationReaderAdmission }> {
  const observation = observeThreadCreationReader(client);
  if (!observation) throw notFound();
  const page = await read(observation.subject);
  if (!threadCreationReaderObservationMatches(client, observation, page.readerSubject)) throw notFound();
  return { ...page, readerAdmission: { observation, actualSubject: page.readerSubject } };
}

function NewThreadPage() {
  const { board, idempotencyKey, readerAdmission } = Route.useLoaderData();
  const { subject: presetSubject, subjectTitle: presetSubjectTitle, returnTo, boardReturn } = Route.useSearch();
  const { credentialMode } = Route.useRouteContext();
  return (
    <NewThreadComposition
      board={board}
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      credentialMode={credentialMode}
      {...(returnTo ? { returnTo } : {})}
      {...(boardReturn ? { boardReturn } : {})}
      {...(presetSubject ? { presetSubject } : {})}
      {...(presetSubjectTitle ? { presetSubjectTitle } : {})}
    />
  );
}

type NewThreadCompositionProps = {
  board: ThreadComposerDestination;
  idempotencyKey: string;
  readerAdmission: ThreadCreationReaderAdmission;
  returnTo?: string;
  boardReturn?: string;
  presetSubject?: string;
  presetSubjectTitle?: string;
  publication?: SubjectPublicationPageResult['publication'];
  publicationLabel?: string;
  credentialMode?: 'anonymous' | 'session' | undefined;
};

export function NewThreadComposition(props: NewThreadCompositionProps) {
  const subjectRoot = props.publication?.subjectId;
  const destination = props.publication ? JSON.stringify(props.publication) : props.board.id;
  const context = threadCreationEditorKey(destination, props.presetSubject, subjectRoot);
  const [editor, setEditor] = useState(() => ({ context, key: props.idempotencyKey }));
  if (editor.context !== context) {
    // Search navigation can reuse loader data. A replacement must never borrow the retired intent's key.
    setEditor({ context, key: crypto.randomUUID() });
    return null;
  }
  return <NewThreadEditor key={editor.context} {...props} idempotencyKey={editor.key} subjectRoot={subjectRoot} />;
}

function NewThreadEditor({
  board,
  idempotencyKey,
  readerAdmission,
  returnTo,
  boardReturn,
  presetSubject,
  presetSubjectTitle,
  subjectRoot,
  publication,
  publicationLabel,
  credentialMode,
}: NewThreadCompositionProps & { subjectRoot: string | undefined }) {
  // Loader refreshes and display-hint changes keep the original draft and immutable command key.
  const [origin] = useState(() => {
    const locale = getLocale();
    const exactBoardReturn =
      !publication && boardReturn && boardReturnMatches(boardReturn, board.id, locale) ? boardReturn : undefined;
    const boardSearch = exactBoardReturn
      ? boardPreparedSearch({ href: exactBoardReturn }, locale)
      : returnTo
        ? { returnTo }
        : {};
    return {
      label: publicationLabel ?? board.title,
      boardId: board.id,
      destination: publication ? JSON.stringify(publication) : board.id,
      purpose: board.purpose,
      publication,
      idempotencyKey,
      presetSubject: presetSubject ?? null,
      presetSubjectTitle: presetSubjectTitle ?? null,
      subjectRoot,
      returnTo: publication ? returnTo : boardSearch.returnTo,
      boardSearch,
      boardReturn: publication
        ? undefined
        : (exactBoardReturn ?? (returnTo ? boardRequestHref(locale, board.id, boardSearch) : undefined)),
    };
  });
  const visit = useThreadCreationLifetime(
    {
      boardId: origin.destination,
      purpose: origin.purpose,
      initialKey: origin.idempotencyKey,
      ...(presetSubject ? { initialSubject: presetSubject } : {}),
    },
    readerAdmission,
  );
  const { lifetime, ticket, current, bound } = visit;
  const slowModeSource = useMemo(() => {
    const identity = board;
    let admitted = false;
    let retired = false;
    return {
      identity,
      current: () => {
        const isCurrent = board === identity && lifetime.isCurrent(ticket, false);
        if (isCurrent) admitted = true;
        else if (admitted) retired = true;
        return isCurrent && !retired;
      },
    };
  }, [board, lifetime, ticket]);
  const [destinationReader] = useState(() => createCompositionDestinationReader());
  const destinationBinding = useRef<{ boardId: string; projection: CompositionDestinationProjection } | null>(null);
  const destination = current && bound && board.id === origin.boardId ? destinationReader.read(board) : undefined;
  const visibleDestination = origin.publication && destination?.community.state === 'global' ? undefined : destination;
  destinationBinding.current = destination ? { boardId: board.id, projection: destination } : null;
  const destinationIsCurrent = useCallback(
    (expected: CompositionDestinationProjection) => {
      const active = destinationBinding.current;
      return Boolean(
        active?.projection === expected &&
        active.boardId === origin.boardId &&
        lifetime.isBound(ticket, false) &&
        lifetime.isCurrent(ticket, false),
      );
    },
    [lifetime, origin.boardId, ticket],
  );
  useLayoutEffect(() => {
    if (!destination) destinationReader.clear();
  }, [Boolean(destination), destinationReader]);
  useLayoutEffect(() => () => destinationReader.clear(), [destinationReader]);
  const [initiallyAdmitted] = useState(() => bound);
  const review = origin.purpose === 'reviews';
  const [subjectId, setSubjectId] = useState<string | null>(origin.presetSubject);
  const [discussionSubjects, setDiscussionSubjects] = useState(() =>
    origin.presetSubject && !origin.subjectRoot
      ? [contentSubjectPreset(origin.presetSubject, origin.presetSubjectTitle ?? m.thread_discussion_subject())]
      : [],
  );
  const discussionSubjectIds = [
    ...(origin.subjectRoot ? [origin.subjectRoot] : []),
    ...discussionSubjects.map(({ id }) => id),
  ];
  const [pollDraft, setPollDraft] = useState<CommunityPollDraft | null>(null);
  const poll = pollDraft === null ? null : pollInputFromDraft(pollDraft);
  const [voteCitations, setVoteCitations] = useState<VoteCitation[]>([]);
  const lockedSubmissionContext = useRef({
    active: false,
    value: undefined as ThreadSubmissionContext | undefined,
  });
  const renderedSubmissionContext = useRef<ThreadSubmissionContext | undefined>(undefined);
  const editable = lifetime.isEditable(ticket);
  const searchScope = JSON.stringify([visit.scopeKey, lifetime.accountId, lifetime.csrfToken, visit.sessionRevision]);

  const handleIntentLockChange = useCallback(
    (locked: boolean) => {
      if (!lifetime.isCurrent(ticket)) return;
      lockedSubmissionContext.current = locked
        ? { active: true, value: cloneSubmissionContext(renderedSubmissionContext.current) }
        : { active: false, value: undefined };
      lifetime.setIntentLocked(ticket, locked);
    },
    [lifetime, ticket],
  );
  const handleSubjectChange = useCallback(
    (next: string | null) => {
      if (!lifetime.isEditable(ticket)) return;
      setSubjectId(next);
      setVoteCitations([]);
    },
    [lifetime, ticket],
  );
  const handleVoteCitationChange = useCallback(
    (next: VoteCitation[]) => {
      if (lifetime.isEditable(ticket)) setVoteCitations(next);
    },
    [lifetime, ticket],
  );
  const liveSubmissionContext: ThreadSubmissionContext | undefined = bound
    ? review
      ? {
          ...(origin.publication ? { placeId: origin.publication.placeId } : { boardId: origin.boardId }),
          kind: 'review',
          subjectId: origin.publication?.subjectId ?? subjectId ?? '',
          ...(voteCitations.length === 1
            ? { voteCitation: voteCitations[0]! }
            : voteCitations.length
              ? { voteCitations }
              : {}),
        }
      : {
          ...(origin.publication
            ? { placeId: origin.publication.placeId, subjectId: origin.publication.subjectId }
            : { boardId: origin.boardId }),
          subjectIds: discussionSubjects.map(({ id }) => id),
          ...(poll === null ? {} : { poll }),
        }
    : undefined;
  renderedSubmissionContext.current = liveSubmissionContext;
  const submissionContext = lockedSubmissionContext.current.active
    ? lockedSubmissionContext.current.value
    : liveSubmissionContext;

  useLayoutEffect(() => {
    const title = `${(bound ? origin.label : null) ?? m.thread_new_heading()} – REZICS`;
    document.title = title;
    document.head
      .querySelectorAll<HTMLMetaElement>('meta[property="og:title"], meta[name="twitter:title"]')
      .forEach((meta) => meta.setAttribute('content', title));
  }, [bound, origin.label]);

  if (!initiallyAdmitted) return <p role="status">{m.thread_authoring_session_changed()}</p>;

  return (
    <ThreadCreationLifetimeProvider lifetime={lifetime}>
      <AuthoringDepartureProvider
        navigationContext={threadCreationNavigationContext}
        onNavigationLeave={lifetime.depart}
      >
        <article className="max-w-6xl space-y-8 text-foreground">
          <header className="space-y-3">
            {origin.returnTo ? (
              <a
                data-slot="thread-create-return"
                className="text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                href={origin.returnTo}
              >
                {realmReadingReturn(origin.returnTo) ? m.realm_reading_return() : m.library_subject_return_reader()}
              </a>
            ) : null}
            {bound ? (
              <p className="text-sm font-medium text-muted-foreground">{origin.label ?? m.threads_untitled()}</p>
            ) : null}
            <PageHeading>{review && origin.publication ? m.thread_review_write() : m.thread_new_heading()}</PageHeading>
          </header>
          <div
            className={
              visibleDestination ? 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]' : 'min-w-0'
            }
          >
            {visibleDestination ? (
              <aside className="min-w-0 lg:col-start-2 lg:row-start-1">
                <CompositionDestinationPanel
                  key={compositionDestinationPanelKey(visibleDestination)}
                  destination={visibleDestination}
                  isCurrent={destinationIsCurrent}
                  scopedPublication={Boolean(origin.publication)}
                />
              </aside>
            ) : null}
            <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1" inert={!editable}>
              {bound && origin.subjectRoot && !review && (
                <dl data-slot="discussion-root-subject" className="min-w-0 text-sm [overflow-wrap:anywhere]">
                  <dt className="text-muted-foreground">{m.thread_discussion_subject()}</dt>
                  <dd className="font-semibold">{origin.presetSubjectTitle ?? m.subject_value_unlabelled()}</dd>
                </dl>
              )}
              {bound ? (
                review ? (
                  <ReviewFields
                    key={searchScope}
                    {...(origin.presetSubject ? { initialSubjectId: origin.presetSubject } : {})}
                    {...(origin.presetSubjectTitle ? { initialSubjectTitle: origin.presetSubjectTitle } : {})}
                    onSubjectChange={handleSubjectChange}
                    onVoteCitationsChange={handleVoteCitationChange}
                    {...(board.realmId ? { realmId: board.realmId } : {})}
                    disabled={!editable}
                    fixedSubject={Boolean(origin.publication)}
                    searchScope={searchScope}
                  />
                ) : (
                  <DiscussionSubjects
                    key={searchScope}
                    value={discussionSubjects}
                    onValueChange={(items) => {
                      if (lifetime.isEditable(ticket))
                        setDiscussionSubjects(items.filter(({ id }) => id !== origin.subjectRoot));
                    }}
                    {...(origin.subjectRoot ? { requiredSubjectId: origin.subjectRoot } : {})}
                    disabled={!editable}
                    searchScope={searchScope}
                  />
                )
              ) : (
                <p role="status">{m.thread_authoring_session_changed()}</p>
              )}
              {bound && !review ? (
                <CommunityPollFields
                  key={JSON.stringify(['community-poll', visit.scopeKey, visit.sessionRevision])}
                  value={pollDraft}
                  onChange={setPollDraft}
                  disabled={!editable}
                  isEditable={() => lifetime.isEditable(ticket)}
                />
              ) : null}
              <PostComposer<StartedThread, ThreadSubmissionContext | undefined>
                initialKey={origin.idempotencyKey}
                titleRequired
                allowEmptyBody={!review && poll !== null}
                renderTitleSuggestions={
                  !origin.publication &&
                  origin.purpose === 'discussion' &&
                  editable &&
                  board.purpose === 'discussion' &&
                  board.visibility === 'published' &&
                  board.availability === 'available'
                    ? (title, focusTitle) => (
                        <QuestionCandidates
                          key={searchScope}
                          boardId={origin.boardId}
                          title={title}
                          topicIds={discussionSubjectIds}
                          locale={getLocale()}
                          isCurrent={() => lifetime.isEditable(ticket)}
                          focusTitle={focusTitle}
                        />
                      )
                    : undefined
                }
                canSubmit={
                  current && canSubmitThread(origin.purpose, subjectId) && (pollDraft === null || poll !== null)
                }
                {...(origin.publication
                  ? { openingScope: { placeId: origin.publication.placeId, subjectId: origin.publication.subjectId } }
                  : { boardId: origin.boardId })}
                openingImages={!review}
                slowModeScopeKey={JSON.stringify([
                  'new-thread',
                  origin.destination,
                  origin.purpose,
                  subjectId,
                  getLocale(),
                  credentialMode,
                ])}
                {...(credentialMode === undefined ? {} : { slowModeCredentialMode: credentialMode })}
                slowModeSource={slowModeSource}
                submissionContext={submissionContext}
                onIntentLockChange={handleIntentLockChange}
                onSubmit={async ({
                  title,
                  body,
                  idempotencyKey: key,
                  mediaIds,
                  submissionContext: originalContext,
                }) => {
                  if (!lifetime.isCurrent(ticket)) return { ok: false as const, reason: 'unavailable' as const };
                  const result = await startThread({
                    data: {
                      title,
                      body,
                      idempotencyKey: key,
                      ...originalContext!,
                      ...(mediaIds.length > 0 ? { mediaIds } : {}),
                    },
                    headers: { 'X-CSRF-Token': lifetime.csrfToken },
                    fetch: draftFetch(body),
                  });
                  if (!lifetime.isCurrent(ticket)) return { ok: false as const, reason: 'unavailable' as const };
                  if (result.ok)
                    document.cookie = `rezics_draft_key=${result.thread.id}.${key}; Path=/; Max-Age=120; SameSite=Lax`;
                  return result.ok ? { ok: true as const, value: result.thread } : result;
                }}
                onSuccess={(thread) => {
                  if (!lifetime.isCurrent(ticket)) return;
                  window.location.assign(
                    threadLocation(
                      getLocale(),
                      thread,
                      undefined,
                      undefined,
                      undefined,
                      origin.boardReturn,
                      undefined,
                      origin.publication ? origin.returnTo : undefined,
                    ),
                  );
                }}
              />
            </div>
          </div>
          {bound && !origin.publication ? (
            <Link
              to="/boards/$id"
              params={{ id: origin.boardId }}
              search={origin.boardSearch}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m.board_threads_heading()}
            </Link>
          ) : null}
        </article>
      </AuthoringDepartureProvider>
    </ThreadCreationLifetimeProvider>
  );
}

type ThreadSubmissionContext =
  | (({ boardId: string } | { placeId: string }) & {
      kind: 'review';
      subjectId: string;
      voteCitation?: VoteCitation;
      voteCitations?: VoteCitation[];
    })
  | (({ boardId: string } | { placeId: string; subjectId: string }) & {
      subjectIds: string[];
      poll?: CommunityPollInput;
    });

function cloneSubmissionContext(context: ThreadSubmissionContext | undefined): ThreadSubmissionContext | undefined {
  if (!context) return undefined;
  if ('subjectIds' in context) {
    const poll = context.poll;
    return {
      ...context,
      subjectIds: [...context.subjectIds],
      ...(poll ? { poll: { ...poll, options: poll.options.map((option) => ({ ...option })) } } : {}),
    };
  }
  return {
    ...('placeId' in context ? { placeId: context.placeId } : { boardId: context.boardId }),
    kind: 'review',
    subjectId: context.subjectId,
    ...(context.voteCitations ? { voteCitations: context.voteCitations.map((vote) => ({ ...vote })) } : {}),
    ...(context.voteCitation ? { voteCitation: { ...context.voteCitation } } : {}),
  };
}
