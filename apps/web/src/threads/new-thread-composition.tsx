import { ReadingFeedbackAction } from '../library/reading-signals/action';
import { useDiscussionForm } from './discussion-form';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { stepAt } from '../subject/step-locator';
import { browserPublicOrigin } from '../shell/origin';
import { normalizeDocument, withDocumentIds, documentVersion, serializeDocument } from '@rezics/document';
import { Cover } from '@rezics/ui/cover';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { coverSrc } from '../media/cover-src';
import { usePublicationSlowMode } from '../community/realm-community/publication-controls';
import { SlowModePortProvider } from './slow-mode';
import { admittedPublicationReturn } from './publication-return';
import { realmReadingReturn } from '../community/realm-reading-return';
import type { DiscussionMeeting, ScheduledEdition } from '../community/reading-schedule';
import { realmClubLabels } from '../community/realm-club-labels';
import { nextBookPoll } from '../community/realm-club-poll';
import { ReadingMeetingPreview } from '../community/reading-schedule-copy-preview';
import type { QueryClient } from '@tanstack/react-query';
import { notFound, useRouter } from '@tanstack/react-router';
import { useCallback, type RefObject, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectPublicationReturn } from '../features/pages/subject-community-navigation';
import { ratingCounts } from '../features/pages/rating-counts';
import { subjectHref } from '../subject/subject-href';
import { startThread } from './actions';
import { threadLocation } from './thread-href';
import { draftFetch, PostComposer } from './composer';
import { NewPostRank } from './subject-boards/rank-invitation';
import { NewPostTemplate } from '../templates/insert-launch';
import type { ReviewWriting } from './contract/review-writing';
import { publicationWritingScope } from './publication-writing-scope';
import { ReviewRatingSelection } from './review-rating-selection';
import { ReviewRating } from './review-rating';
import { STANDARD_QUESTION_ID } from './review-vote';
import { citationScore } from './review-rating-display';
import { WrittenRating } from './own-rating-reviews';
import { LocalWritingPreview } from './local-writing-draft-controls';
import { ResourceIdentifier } from '../resource-identifier';
import { realmReference } from '../community/realm-place';
import { ReviewDestination } from './write-review';
import type { StartedThread, VoteCitation } from './post-writes';
import type { ThreadPublication, ThreadComposerDestination, SubjectPublicationPageResult } from './new-thread-read';
import { PublicRealmQuestions, RelatedDiscussions } from './new-thread-related';
import type { OpeningClassification, PublicationScope } from './publication-scope';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { canSubmitThread } from './review-policy';
import { ReviewThemePicker, type ThemeChoice } from './review-theme-picker';
import { DiscussionSubjects } from './discussion-subjects';
import { FilteredDiscussionSubject, openingSubjectFilter } from './filtered-discussion-subject';
import { CommunityPollFields } from './community-poll-fields';
import { pollInputFromDraft, type CommunityPollDraft, type CommunityPollInput } from './community-poll-draft';
import {
  compositionDestinationPanelKey,
  createCompositionDestinationReader,
  type CompositionDestinationProjection,
} from './composition-destination';
import { CompositionDestinationPanel } from './composition-destination-panel';
import { AuthoringDepartureProvider } from './authoring-departure';
import {
  observeThreadCreationReader,
  threadCreationReaderObservationMatches,
  ThreadCreationLifetimeProvider,
  classificationReturn,
  threadCreationEditorKey,
  threadCreationNavigationContext,
  useThreadCreationLifetime,
  type ThreadCreationReaderAdmission,
} from './thread-creation-lifetime';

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

type NewThreadCompositionProps = {
  board: ThreadComposerDestination;
  idempotencyKey: string;
  readerAdmission: ThreadCreationReaderAdmission;
  returnTo?: string;
  meeting?: DiscussionMeeting & { readId: string };
  bookChoices?: ScheduledEdition[];
  presetSubject?: string;
  presetSubjectTitle?: string;
  presetSubjectType?: string | undefined;
  reviewArtwork?: SubjectPublicationPageResult['subject']['artwork'];
  existingReview?: SubjectPublicationPageResult['existingReview'];
  publication: ThreadPublication;
  publicationLabel?: string;
  credentialMode?: 'anonymous' | 'session' | undefined;
};

export function NewThreadComposition(props: NewThreadCompositionProps) {
  const subjectRoot = props.publication.subjectId;
  const destination = JSON.stringify(props.publication);
  const context = threadCreationEditorKey(
    destination,
    props.presetSubject,
    subjectRoot,
    props.meeting?.id,
    stepAt(props.returnTo),
    classificationReturn(props.returnTo),
    !!props.bookChoices,
  );
  const [editor, setEditor] = useState(() => ({ context, key: props.idempotencyKey }));
  if (editor.context !== context) {
    // Search navigation can reuse loader data. A replacement must never borrow the retired intent's key.
    setEditor({ context, key: crypto.randomUUID() });
    return null;
  }
  return (
    <NewPostTemplate key={editor.context} placeId={props.publication.placeId}>
      <NewPostRank placeId={props.publication.placeId}>
        <NewThreadEditor {...props} idempotencyKey={editor.key} subjectRoot={subjectRoot} />
      </NewPostRank>
    </NewPostTemplate>
  );
}

function NewThreadEditor({
  board,
  idempotencyKey,
  readerAdmission,
  returnTo,
  meeting,
  bookChoices,
  presetSubject,
  presetSubjectTitle,
  presetSubjectType,
  reviewArtwork,
  existingReview,
  subjectRoot,
  publication,
  publicationLabel,
  credentialMode,
}: NewThreadCompositionProps & { subjectRoot: string | undefined }) {
  // Loader refreshes and display-hint changes keep the original draft and immutable command key.
  const [origin] = useState(() => ({
    label: publicationLabel ?? board.title,
    placeId: board.id,
    destination: JSON.stringify(publication),
    purpose: board.purpose,
    publication,
    idempotencyKey,
    presetSubject: presetSubject ?? null,
    presetSubjectTitle: presetSubjectTitle ?? null,
    reviewArtwork,
    existingReview,
    subjectRoot,
    returnTo,
  }));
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
  const slowModePort = usePublicationSlowMode(lifetime.accountId ?? '', publication.kind);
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
  const destination = current && bound && board.id === origin.placeId ? destinationReader.read(board) : undefined;
  const visibleDestination = destination?.community.state === 'global' ? undefined : destination;
  destinationBinding.current = destination ? { boardId: board.id, projection: destination } : null;
  const destinationIsCurrent = useCallback(
    (expected: CompositionDestinationProjection) => {
      const active = destinationBinding.current;
      return Boolean(
        active?.projection === expected &&
        active.boardId === origin.placeId &&
        lifetime.isBound(ticket, false) &&
        lifetime.isCurrent(ticket, false),
      );
    },
    [lifetime, origin.placeId, ticket],
  );
  useLayoutEffect(() => {
    if (!destination) destinationReader.clear();
  }, [Boolean(destination), destinationReader]);
  useLayoutEffect(() => () => destinationReader.clear(), [destinationReader]);
  const [initiallyAdmitted] = useState(() => bound);
  const review = origin.purpose === 'reviews';
  const question = origin.publication.kind === 'discussion' && origin.publication.question;
  const subjectId = origin.publication.kind === 'review' ? origin.publication.subjectId : origin.presetSubject;
  const [reviewTags, setReviewTags] = useState<ThemeChoice[]>([]);
  const [discussionSubjects, setDiscussionSubjects] = useState<Parameters<typeof DiscussionSubjects>[0]['value']>([]);
  const [checkingSubject, setCheckingSubject] = useState(false);
  const subjectsInputId = useId();
  const draftOptionId = useId();
  // Even an incomplete poll and a private save are mutually exclusive.
  const [mode, setMode] = useState<CommunityPollDraft | 'draft' | null>(() =>
    bookChoices ? nextBookPoll(bookChoices) : null,
  );
  const [interactive, setInteractive] = useState(false);
  const accountDraft = mode === 'draft';
  const pollDraft = accountDraft ? null : mode;
  const poll = pollDraft === null ? null : pollInputFromDraft(pollDraft);
  const [ratingPending, setRatingPending] = useState(false);
  const [choosingPlace, setChoosingPlace] = useState<{ saved: string | null } | null>(null);
  const destinationHeading = useRef<HTMLDListElement>(null);
  const reviewWriting = useRef<ReviewWriting | null>(null);
  const [standard, setStandard] = useState<VoteCitation>();
  const [extra, setExtra] = useState<VoteCitation[]>([]);
  const voteCitations = standard ? [standard, ...extra] : extra;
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
      if (locked && lockedSubmissionContext.current.active) return;
      lockedSubmissionContext.current = locked
        ? { active: true, value: cloneSubmissionContext(renderedSubmissionContext.current) }
        : { active: false, value: undefined };
      lifetime.setIntentLocked(ticket, locked);
    },
    [lifetime, ticket],
  );
  const { placeId, subjectId: primarySubject } = origin.publication;
  const form = useDiscussionForm({
    realmId: current && bound && !review && board.realmId === placeId ? placeId : null,
    protectedRealm: board.visibility === 'protected',
    accountId: lifetime.accountId,
    current: () => lifetime.isCurrent(ticket, false),
    disabled: !editable,
    returnTo: origin.returnTo,
  });
  const discussionSubjectIds = discussionSubjects.map(({ id }) => id);
  const discussionTargets = primarySubject ? [primarySubject, ...discussionSubjectIds] : discussionSubjectIds;
  const publicationScope = { placeId, ...(primarySubject ? { subjectId: primarySubject } : {}) };
  const liveSubmissionContext: ThreadSubmissionContext | undefined = bound
    ? origin.publication.kind === 'review'
      ? {
          ...publicationScope,
          kind: 'review',
          subjectId: origin.publication.subjectId,
          ...(reviewTags.length ? { reviewTagIds: reviewTags.map(({ id }) => id) } : {}),
          ...(voteCitations.length === 1
            ? { voteCitation: voteCitations[0]! }
            : voteCitations.length
              ? { voteCitations }
              : {}),
        }
      : {
          ...publicationScope,
          subjectIds: discussionSubjectIds,
          ...(accountDraft
            ? { visibility: 'draft' as const }
            : form.classification
              ? { classification: form.classification }
              : {}),
          ...(question ? { question: true as const } : {}),
          ...(poll === null ? {} : { poll }),
        }
    : undefined;
  renderedSubmissionContext.current = liveSubmissionContext;
  const submissionContext = lockedSubmissionContext.current.active
    ? lockedSubmissionContext.current.value
    : liveSubmissionContext;

  // A refreshed Home can rename a Realm without replacing the author's draft or publication intent.
  const discussionHome = visibleDestination && !meeting && !origin.subjectRoot && !review && board.realmId === placeId;
  const label = discussionHome ? board.title?.trim() || null : origin.label;
  useLayoutEffect(() => {
    const title = `${(bound ? label : null) ?? m.thread_new_heading()} – REZICS`;
    document.title = title;
    document.head
      .querySelectorAll<HTMLMetaElement>('meta[property="og:title"], meta[name="twitter:title"]')
      .forEach((meta) => meta.setAttribute('content', title));
  }, [bound, label]);

  const subjectTitle = origin.presetSubjectTitle ?? m.subject_value_unlabelled();
  const subject =
    bound && origin.subjectRoot ? subjectHref({ id: origin.subjectRoot, label: subjectTitle }, getLocale()) : null;
  const subjectReturn =
    subject && origin.subjectRoot
      ? subjectPublicationReturn(origin.returnTo, [origin.subjectRoot], getLocale())
      : undefined;
  const subjectAddress = subject?.href;
  const initialStep = useMemo(() => {
    const step = stepAt(subjectReturn);
    if (!subjectAddress || !subjectReturn || review || question || !step || typeof window === 'undefined') return;
    const url = new URL(subjectAddress, browserPublicOrigin());
    if ((new URL(subjectReturn, url).searchParams.get('realm') ?? PAGE_GLOBAL_CONTEXT) !== placeId) return;
    if (placeId !== PAGE_GLOBAL_CONTEXT) url.searchParams.set('realm', placeId);
    url.hash = step;
    // A step discussion carries an ordinary, editable citation. Keep the source text out of the address.
    return normalizeDocument({
      version: documentVersion,
      profile: 'blocks',
      doc: withDocumentIds({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: m.recipe_step_reference({ title: subjectTitle }),
                marks: [{ type: 'link', attrs: { href: url.href } }],
              },
            ],
          },
          { type: 'paragraph' },
        ],
      }),
    });
  }, [subjectAddress, subjectReturn, review, question, placeId, subjectTitle]);
  if (!initiallyAdmitted || (!bound && !lifetime.retainsDraft()))
    return <p role="status">{m.thread_authoring_session_changed()}</p>;

  const existing = bound && review && origin.existingReview?.placeId === placeId ? origin.existingReview : undefined;
  const heading = existing
    ? m.thread_review_yours()
    : review
      ? m.thread_review_write()
      : question
        ? m.thread_question_write()
        : m.thread_new_heading();
  const place = bound ? (label ?? m.own_drafts_board_unavailable()) : m.own_drafts_board_unavailable();
  const reference = discussionHome ? realmReference(placeId, board.realmAddress) : null;
  const subjectRealm = bound && origin.subjectRoot && board.realmId === placeId;
  const visibility =
    board.visibility === 'protected'
      ? m.realm_policy_private()
      : (subjectRealm && board.visibility === 'public') || (review && placeId === PAGE_GLOBAL_CONTEXT)
        ? m.realm_setup_public()
        : null;
  const community = visibleDestination?.community;
  const realm = community?.state === 'available' ? community : null;
  const realmLink = realm ? (
    <ShellPathLink
      path={`/realms/${realm.realmId}`}
      href={`/${getLocale()}/realms/${realm.realmId}`}
      className="text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {realm.name}
    </ShellPathLink>
  ) : null;
  const hasRules = realm?.rules.state === 'available';
  const rules = visibleDestination ? (
    <CompositionDestinationPanel
      key={compositionDestinationPanelKey(visibleDestination)}
      destination={visibleDestination}
      isCurrent={destinationIsCurrent}
    />
  ) : null;
  const realmReturn = realm && origin.returnTo === `/${getLocale()}/realms/${realm.realmId}` ? realm : null;
  const delivery = accountDraft
    ? m.thread_new_private_save()
    : review
      ? m.thread_review_publish()
      : m.own_drafts_publish();
  const admitted = current && canSubmitThread(origin.purpose, subjectId);
  const subjectFilter =
    bound &&
    admitted &&
    editable &&
    !accountDraft &&
    !review &&
    !question &&
    !subjectId &&
    !primarySubject &&
    !meeting &&
    board.id === placeId &&
    board.realmId === placeId &&
    board.visibility !== undefined
      ? openingSubjectFilter(origin.returnTo, placeId, getLocale())
      : undefined;
  const subjectSuggestion =
    subjectFilter && form.observation?.result.kind === 'ready' ? (
      <FilteredDiscussionSubject
        realmId={placeId}
        publicRealm={board.visibility === 'public'}
        accountId={lifetime.accountId}
        filter={subjectFilter}
        inputId={subjectsInputId}
        typeLabels={form.observation.result.typeLabels}
        choices={form.observation.choices}
        value={discussionSubjects}
        checking={checkingSubject}
        onChecking={setCheckingSubject}
        onChange={(next) => {
          if (lifetime.isEditable(ticket))
            setDiscussionSubjects((previous) => (previous === discussionSubjects ? next : previous));
        }}
      />
    ) : null;
  const draftChoice =
    bound && admitted && !review && origin.publication.kind === 'discussion' && pollDraft === null ? (
      <>
        <p id={`${draftOptionId}-help`} className="min-w-0 basis-full text-xs text-muted-foreground">
          {interactive ? m.interactive_author_draft_hint() : m.thread_new_private_help()}
          {accountDraft && form.observation?.choices.length ? (
            <span className="mt-1 block text-foreground">{m.thread_new_private_classification()}</span>
          ) : null}
        </p>
        <Field orientation="horizontal" className="min-h-10 min-w-0 grow basis-40 gap-2" inert={!editable}>
          <Checkbox
            id={draftOptionId}
            aria-describedby={`${draftOptionId}-help`}
            checked={accountDraft}
            disabled={!editable}
            onCheckedChange={(checked) => {
              if (!lifetime.isEditable(ticket)) return;
              setMode((previous) => (previous && previous !== 'draft' ? previous : checked ? 'draft' : null));
            }}
          />
          <FieldLabel
            htmlFor={draftOptionId}
            className="min-h-10 min-w-0 cursor-pointer items-center whitespace-normal"
          >
            {m.thread_new_private_option()}
          </FieldLabel>
        </Field>
      </>
    ) : null;
  const reviewOptions = review && admitted && bound && subjectId && lifetime.accountId && (
    <ReviewRatingSelection
      key={searchScope}
      expectedReader={lifetime.accountId}
      credential={lifetime.csrfToken}
      subjectId={subjectId}
      subjectType={presetSubject === subjectId ? presetSubjectType : undefined}
      {...(board.realmId ? { realmId: board.realmId } : {})}
      themes={
        <ReviewThemePicker
          value={reviewTags}
          disabled={!editable}
          onChange={(items) => {
            if (lifetime.isEditable(ticket)) setReviewTags(items);
          }}
        />
      }
      standard={
        <ReviewRating
          subjectId={subjectId}
          subjectType={presetSubject === subjectId ? presetSubjectType : undefined}
          disabled={!editable}
          citation={standard}
          onChange={setStandard}
          full={extra.length >= 5}
          onPendingChange={setRatingPending}
        />
      }
      value={extra}
      limit={standard ? 4 : 5}
      disabled={!editable}
      onChange={(next) => {
        if (lifetime.isEditable(ticket)) setExtra(next);
      }}
    />
  );
  const discussionOptions = bound && !review && (
    <div className="min-w-0 space-y-4" inert={!editable}>
      <DiscussionSubjects
        inputId={subjectsInputId}
        key={searchScope}
        value={discussionSubjects}
        onValueChange={(items) => {
          if (lifetime.isEditable(ticket)) setDiscussionSubjects(items.filter(({ id }) => id !== origin.subjectRoot));
        }}
        {...(origin.subjectRoot ? { requiredSubjectId: origin.subjectRoot } : {})}
        disabled={!editable}
        searchScope={searchScope}
      />
      {bookChoices?.length && pollDraft ? (
        <p className="text-sm text-muted-foreground">{realmClubLabels().choices}</p>
      ) : null}
      {!accountDraft && !interactive ? (
        <CommunityPollFields
          key={JSON.stringify(['community-poll', visit.scopeKey, visit.sessionRevision])}
          value={pollDraft}
          onChange={(next) => {
            if (lifetime.isEditable(ticket)) setMode((previous) => (previous === 'draft' ? previous : next));
          }}
          disabled={!editable}
          isEditable={() => lifetime.isEditable(ticket)}
        />
      ) : null}
    </div>
  );

  return (
    <ThreadCreationLifetimeProvider lifetime={lifetime}>
      <AuthoringDepartureProvider
        navigationContext={threadCreationNavigationContext}
        onNavigationLeave={lifetime.depart}
        {...(review && bound
          ? {
              navigationMessages: {
                title: m.thread_review_leave({ place }),
                unsaved: choosingPlace?.saved
                  ? m.thread_review_copy_saved({ place: choosingPlace.saved })
                  : m.thread_review_leave_unsaved(),
                pending: m.thread_authoring_leave_pending(),
              },
            }
          : {})}
      >
        <article
          className={`mx-auto w-full min-w-0 text-foreground wrap-anywhere ${review ? 'space-y-2' : 'space-y-5'} ${hasRules ? 'max-w-6xl' : 'max-w-3xl'}`}
        >
          <header className="min-w-0 space-y-2">
            <div className={review ? 'flex min-w-0 items-center gap-3' : 'contents'}>
              {review && bound && origin.reviewArtwork && origin.reviewArtwork.id === subjectId && (
                <Cover
                  subject={{ ...origin.reviewArtwork, title: subjectTitle }}
                  cover={origin.reviewArtwork.cover}
                  size="sm"
                  maxBlockSize={76}
                  src={coverSrc}
                  decorative
                  labels={{
                    withheld: m.thread_cover_withheld(),
                    reveal: m.thread_cover_reveal(),
                    credit: m.thread_cover_credit(),
                    via: m.thread_cover_via(),
                  }}
                />
              )}
              <div className={review ? 'min-w-0' : 'space-y-2'}>
                {bound && (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 empty:hidden">
                    {origin.returnTo ? (
                      <CompositionReturn
                        href={origin.returnTo}
                        meeting={!!meeting}
                        label={
                          bookChoices
                            ? m.realm_reading_schedule_heading()
                            : subjectReturn
                              ? subjectTitle
                              : realmReturn?.name
                        }
                      />
                    ) : null}
                    {!review && admitted ? (
                      <ShellPathLink
                        path="/drafts"
                        href={`/${getLocale()}/drafts`}
                        className="ui-control ms-auto inline-flex items-center text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {m.nav_drafts()}
                      </ShellPathLink>
                    ) : null}
                  </div>
                )}
                <PageHeading className={review ? 'text-2xl sm:text-3xl' : ''}>{heading}</PageHeading>
              </div>
            </div>
            {subject && !subjectReturn && (
              <ShellPathLink
                path={`/subjects/${subject.params.id}/${subject.params.slug}`}
                href={subject.href}
                title={m.thread_discussion_subject()}
                className="inline-block max-w-full text-lg font-semibold underline-offset-4 hover:underline"
                dir="auto"
              >
                {subjectTitle}
              </ShellPathLink>
            )}
            {!bound || !lifetime.csrfToken ? <p role="status">{m.rw_drafts_read_only()}</p> : null}
            <div className={review ? 'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm' : 'contents'}>
              <dl
                ref={destinationHeading}
                tabIndex={-1}
                className="flex min-w-0 scroll-mt-24 flex-wrap gap-x-6 gap-y-1 text-sm"
              >
                <div className="flex w-full min-w-0 flex-wrap items-baseline gap-x-2">
                  <dt className={review ? 'sr-only' : 'text-muted-foreground'}>
                    {m.composition_destination_heading()}
                  </dt>
                  <dd className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 font-medium wrap-anywhere">
                    {realm?.name === place && !realmReturn ? realmLink : place}
                    {reference && (
                      <bdi dir="ltr" className="min-w-0 wrap-anywhere text-muted-foreground">
                        {reference}
                      </bdi>
                    )}
                    {interactive ? (
                      <span className="text-primary">{m.interactive_author_audience()}</span>
                    ) : (
                      visibility && <span className="text-muted-foreground">{visibility}</span>
                    )}
                    {subjectRealm && <ResourceIdentifier label={m.realm_resource_label()} value={placeId} />}
                  </dd>
                </div>
                {realm && realm.name !== place ? (
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <dt className="text-muted-foreground">{m.composition_destination_community_label()}</dt>
                    <dd className="min-w-0 font-medium">{realmLink}</dd>
                  </div>
                ) : null}
              </dl>
              {review && bound && editable && (
                <div className="flex min-w-0 grow flex-wrap items-center justify-between gap-x-2 gap-y-1 empty:hidden">
                  {!ratingPending && origin.subjectRoot && (
                    <ReviewDestination
                      writing={existing ? undefined : reviewWriting}
                      onChoosing={setChoosingPlace}
                      subjectId={origin.subjectRoot}
                      subjectTitle={subjectTitle}
                      locale={getLocale()}
                      placeId={placeId}
                      returnTo={origin.returnTo}
                    />
                  )}
                  {admitted &&
                    subjectId &&
                    presetSubject === subjectId &&
                    (presetSubjectType === 'schema:Book' || presetSubjectType === 'bf:Instance') && (
                      <ReadingFeedbackAction subjectId={subjectId} title={subjectTitle} compact />
                    )}
                </div>
              )}
            </div>
            {!hasRules ? rules : null}
            {meeting && origin.returnTo && board.realmId === placeId && destination && editable ? (
              <ReadingMeetingPreview
                key={meeting.readId}
                meeting={meeting}
                href={origin.returnTo}
                current={() => destinationIsCurrent(destination) && lifetime.isEditable(ticket)}
              />
            ) : null}
          </header>
          <div
            className={
              hasRules ? 'grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-10' : 'min-w-0'
            }
          >
            {hasRules ? <aside className="min-w-0 lg:col-start-2 lg:row-start-1">{rules}</aside> : null}
            <div className="min-w-0 lg:col-start-1 lg:row-start-1" inert={!current}>
              {existing ? (
                <div className="flex min-w-0 flex-col items-start gap-2 border-t pt-4">
                  <p>{m.thread_review_duplicate()}</p>
                  {existing.title && (
                    <h2 className="text-lg font-semibold" dir="auto">
                      {existing.title}
                    </h2>
                  )}
                  <WrittenRating review={existing} locale={getLocale()} />
                  <a
                    className={buttonVariants({
                      className: 'ui-control mt-1 h-auto min-h-11 max-w-full whitespace-normal',
                    })}
                    href={threadLocation(
                      getLocale(),
                      existing,
                      undefined,
                      undefined,
                      undefined,
                      origin.returnTo,
                      undefined,
                      origin.returnTo,
                    )}
                  >
                    {m.thread_review_existing()}
                  </a>
                  <LocalWritingPreview
                    actor={lifetime.accountId}
                    scope={publicationWritingScope(origin.publication, [])}
                    admitted={admitted}
                    current={() => lifetime.isCurrent(ticket, false)}
                  />
                </div>
              ) : (
                <SlowModePortProvider port={slowModePort}>
                  {bound && !review && !accountDraft && !(board.visibility === 'protected' && !editable)
                    ? form.control
                    : null}
                  <PostComposer<StartedThread, ThreadSubmissionContext | undefined>
                    initialKey={origin.idempotencyKey}
                    interactive={
                      !review && !question && !meeting && pollDraft === null && bound && admitted
                        ? {
                            subjectIds: discussionSubjectIds,
                            restoreSubjects: (ids) => {
                              if (!lifetime.isEditable(ticket)) return;
                              setDiscussionSubjects(
                                ids
                                  .filter((id) => id !== origin.subjectRoot)
                                  .map(
                                    (id) =>
                                      discussionSubjects.find((item) => item.id === id) ?? {
                                        id,
                                        title: id,
                                        types: [],
                                        typeLabel: '',
                                        cover: null,
                                      },
                                  ),
                              );
                            },
                            onActiveChange: setInteractive,
                          }
                        : undefined
                    }
                    {...(initialStep ? { initialBody: initialStep } : {})}
                    titleRequired
                    publishingSupported={
                      !review &&
                      !question &&
                      !primarySubject &&
                      bound &&
                      admitted &&
                      (placeId === PAGE_GLOBAL_CONTEXT || board.visibility === 'public')
                    }
                    publishingRestricted={!!discussionSubjectIds.length || mode !== null}
                    renderTitleSuggestions={
                      !review && editable && admitted
                        ? (title, focusTitle) => (
                            <>
                              {question && subjectRealm && primarySubject && board.visibility === 'public' && (
                                <PublicRealmQuestions
                                  realmId={placeId}
                                  realm={place}
                                  subjectId={primarySubject}
                                  subject={subjectTitle}
                                  focusTitle={focusTitle}
                                />
                              )}
                              <RelatedDiscussions
                                placeId={placeId}
                                returnTo={origin.returnTo}
                                visibility={board.visibility}
                                title={title}
                                suggestTitle={!question}
                                subjectIds={discussionTargets}
                                focusTitle={focusTitle}
                              />
                            </>
                          )
                        : undefined
                    }
                    opening={{
                      review,
                      reviewType:
                        review && admitted && bound && presetSubject === subjectId ? presetSubjectType : undefined,
                      reviewSubject: review && bound ? (origin.presetSubjectTitle ?? undefined) : undefined,
                      reviewReturn: review ? origin.returnTo : undefined,
                      reviewWriting: review ? reviewWriting : undefined,
                      reviewReminder: submissionContext && 'kind' in submissionContext && bound && !choosingPlace && (
                        <ReviewReminder
                          place={place}
                          visibility={visibility}
                          target={destinationHeading}
                          review={submissionContext}
                        />
                      ),
                      reviewScope:
                        !review && !question && editable && admitted && discussionTargets.length === 1
                          ? { subjectId: discussionTargets[0]!, placeId }
                          : undefined,
                      options: review ? reviewOptions : discussionOptions,
                      subjectSuggestion,
                      draftChoice,
                      delivery,
                      retainedDraft: !bound,
                      context: !bound
                        ? heading
                        : [
                            delivery,
                            heading,
                            place,
                            reference,
                            origin.subjectRoot ? subjectTitle : null,
                            ...reviewTags.map(({ name }) => name),
                            ...discussionSubjects.map(({ title }) => title),
                          ]
                            .filter(Boolean)
                            .join(' · '),
                      recovery: publicationWritingScope(origin.publication, discussionSubjectIds),
                      admitted,
                      hasPollDraft: pollDraft !== null,
                      classificationChanged: !accountDraft && form.changed,
                      ...(!accountDraft && !review && placeId !== PAGE_GLOBAL_CONTEXT
                        ? { recheckClassification: form.recheck }
                        : {}),
                      accountDraft,
                    }}
                    allowEmptyBody={!review && poll !== null}
                    canSubmit={
                      admitted &&
                      !choosingPlace &&
                      !ratingPending &&
                      !checkingSubject &&
                      (review || accountDraft || form.ready || lockedSubmissionContext.current.active) &&
                      (pollDraft === null || poll !== null)
                    }
                    openingScope={publicationScope}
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
                      presentation,
                      licence,
                      publishingAs,
                      submissionContext: originalContext,
                    }) => {
                      if (
                        !lifetime.isCurrent(ticket) ||
                        !originalContext ||
                        (!review && originalContext.placeId !== placeId)
                      )
                        return { ok: false as const, reason: 'unavailable' as const };
                      const draft =
                        'visibility' in originalContext && originalContext.visibility === 'draft'
                          ? originalContext
                          : null;
                      if (Boolean(draft) !== accountDraft || (draft && (review || pollDraft !== null || draft.poll)))
                        return { ok: false as const, reason: 'unavailable' as const };
                      const result = await startThread({
                        data: {
                          title,
                          body,
                          idempotencyKey: key,
                          ...originalContext,
                          ...(presentation ? { presentation, ...(licence ? { licence } : {}) } : {}),
                          ...(publishingAs ? { publishingAs } : {}),
                          ...(mediaIds.length > 0 ? { mediaIds } : {}),
                        },
                        headers: { 'X-CSRF-Token': lifetime.csrfToken },
                        fetch: draftFetch(body),
                      });
                      if (!lifetime.isCurrent(ticket)) return { ok: false as const, reason: 'unavailable' as const };
                      if (result.ok && (!review || publishingAs) && result.thread.placeId !== placeId)
                        return { ok: false as const, reason: 'unavailable' as const };
                      if (
                        result.ok &&
                        publishingAs &&
                        (result.thread.availability !== 'available' ||
                          result.thread.authorId !== publishingAs.accountId ||
                          result.thread.visibility !== 'published' ||
                          result.thread.firstPost.availability !== 'available' ||
                          result.thread.firstPost.authorId !== publishingAs.accountId ||
                          !result.thread.firstPost.publishedByDelegate)
                      )
                        return { ok: false as const, reason: 'unavailable' as const };
                      if (result.ok && draft) {
                        const thread = result.thread;
                        const post = thread.firstPost;
                        const subjects = draft.subjectId
                          ? [draft.subjectId, ...draft.subjectIds.filter((id) => id !== draft.subjectId)]
                          : draft.subjectIds;
                        if (
                          thread.visibility !== 'draft' ||
                          thread.availability !== 'available' ||
                          thread.publishedAt !== undefined ||
                          thread.kind !== 'discussion' ||
                          thread.authorId !== lifetime.accountId ||
                          thread.question !== draft.question ||
                          thread.title !== title ||
                          JSON.stringify(thread.subjectIds) !== JSON.stringify(subjects) ||
                          post.availability !== 'available' ||
                          post.visibility !== 'draft' ||
                          post.authorId !== lifetime.accountId ||
                          post.threadId !== thread.id ||
                          JSON.stringify(post.mediaIds) !== JSON.stringify(mediaIds) ||
                          serializeDocument(post.body) !== serializeDocument(body)
                        )
                          return { ok: false as const, reason: 'unavailable' as const };
                      } else if (result.ok) {
                        document.cookie = `rezics_draft_key=${result.thread.id}.${key}; Path=/; Max-Age=120; SameSite=Lax`;
                      }
                      return result.ok ? { ok: true as const, value: result.thread } : result;
                    }}
                    onSuccess={(thread) => {
                      if (!lifetime.isCurrent(ticket)) return;
                      if (accountDraft) {
                        window.location.assign(`/${getLocale()}/drafts`);
                        return;
                      }
                      window.location.assign(
                        threadLocation(
                          getLocale(),
                          thread,
                          undefined,
                          undefined,
                          undefined,
                          origin.returnTo,
                          undefined,
                          origin.returnTo,
                        ),
                      );
                    }}
                  />
                </SlowModePortProvider>
              )}
            </div>
          </div>
        </article>
      </AuthoringDepartureProvider>
    </ThreadCreationLifetimeProvider>
  );
}

function CompositionReturn({ href, meeting, label }: { href: string; meeting: boolean; label: string | undefined }) {
  const router = useRouter({ warn: false });
  return (
    <a
      data-slot="thread-create-return"
      className="inline-flex min-h-10 min-w-0 max-w-full items-center gap-2 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      href={href}
      onClick={(event) => {
        if (
          !router ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      <span aria-hidden="true">←</span>
      {label ? (
        <bdi className="min-w-0 wrap-anywhere">{label}</bdi>
      ) : meeting ? (
        m.gapmeeting_return()
      ) : classificationReturn(href) ? (
        m.realm_view_classification()
      ) : realmReadingReturn(href) ? (
        m.realm_reading_return()
      ) : admittedPublicationReturn(href) ? (
        m.board_directory_discussion()
      ) : (
        m.library_subject_return_reader()
      )}
    </a>
  );
}

type ThreadSubmissionContext =
  | (PublicationScope & {
      kind: 'review';
      subjectId: string;
      reviewTagIds?: string[];
      voteCitation?: VoteCitation;
      voteCitations?: VoteCitation[];
    })
  | (PublicationScope & {
      subjectId?: string;
      subjectIds: string[];
      question?: true;
      poll?: CommunityPollInput;
      classification?: OpeningClassification;
      visibility?: 'draft';
    });

function cloneSubmissionContext(context: ThreadSubmissionContext | undefined): ThreadSubmissionContext | undefined {
  if (!context) return undefined;
  if ('subjectIds' in context) {
    const poll = context.poll;
    return {
      ...context,
      subjectIds: [...context.subjectIds],
      ...(context.classification
        ? { classification: { ...context.classification, choices: [...context.classification.choices] } }
        : {}),
      ...(poll ? { poll: { ...poll, options: poll.options.map((option) => ({ ...option })) } } : {}),
    };
  }
  return {
    ...context,
    ...(context.reviewTagIds ? { reviewTagIds: [...context.reviewTagIds] } : {}),
    ...(context.voteCitations ? { voteCitations: context.voteCitations.map((vote) => ({ ...vote })) } : {}),
    ...(context.voteCitation ? { voteCitation: { ...context.voteCitation } } : {}),
  };
}

/** The submitted selection is authoritative, including during a retry of a locked request. */
function ReviewReminder({
  place,
  visibility,
  target,
  review,
}: {
  place: string;
  visibility: string | null;
  target: RefObject<HTMLDListElement | null>;
  review: Extract<ThreadSubmissionContext, { kind: 'review' }>;
}) {
  const citations = review.voteCitations ?? (review.voteCitation ? [review.voteCitation] : []);
  const standard = citations.find((vote) => vote.questionId === STANDARD_QUESTION_ID);
  const otherCount = citations.length - Number(!!standard);
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="me-auto h-auto min-h-10 min-w-0 max-w-full flex-wrap justify-start gap-x-3 gap-y-0 px-0 text-start text-sm whitespace-normal max-sm:basis-full"
      onClick={() => {
        target.current?.focus({ preventScroll: true });
        target.current?.scrollIntoView({ block: 'start' });
      }}
    >
      <span className="flex min-w-0 max-w-full items-baseline gap-1.5">
        <bdi className="truncate">{place}</bdi>
        {visibility && <span className="shrink-0 text-muted-foreground">· {visibility}</span>}
      </span>
      <span aria-live="polite" className="min-w-0 tabular-nums wrap-anywhere">
        {citations.length ? (
          <>
            {m.review_rating_shown()} · {standard && <bdi>{citationScore(standard, undefined, getLocale())}</bdi>}
            {standard && otherCount > 0 && ' + '}
            {otherCount > 0 && <bdi>{ratingCounts(getLocale()).total(otherCount)}</bdi>}
          </>
        ) : (
          m.review_rating_excluded()
        )}
      </span>
    </Button>
  );
}
