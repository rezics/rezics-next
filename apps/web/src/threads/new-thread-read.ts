import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { confirmedRealmAddress } from '../community/realm-address-read';
import { readReadingSchedule, type DiscussionMeeting, type ScheduledEdition } from '../community/reading-schedule';
import { readSubjectPublicationEntry } from '../features/pages/subject-publication-entry';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { boardCommunitySource, type CommunityPresentation } from './board-community-source';
import { readThreadSubjects, type ThreadSubject } from './subjects';
import { ownWorkReviews, type OwnWorkReview } from './own-work-reviews';
import { isPublicationScopeId, type SubjectPublicationPlace, type SubjectPublicationScope } from './publication-scope';

export type SubjectPublicationInput = SubjectPublicationScope & {
  kind: 'discussion' | 'review' | 'question';
  expectedReaderSubject: string;
};
export type ThreadComposerDestination = {
  id: string;
  realmId: string | null;
  realmAddress?: string | null;
  visibility?: 'public' | 'protected';
  title: string | null;
  purpose: 'discussion' | 'reviews';
  community: CommunityPresentation | null;
};
export type ThreadPublication =
  | { kind: 'discussion'; placeId: string; subjectId?: string; question?: true }
  | { kind: 'review'; placeId: string; subjectId: string };

type DiscussionPublicationPage = {
  idempotencyKey: string;
  readerSubject: string;
  destination: ThreadComposerDestination;
  publication: { kind: 'discussion'; placeId: string };
  meeting?: DiscussionMeeting;
  bookChoices?: ScheduledEdition[];
};

export type SubjectPublicationPageResult = {
  idempotencyKey: string;
  readerSubject: string;
  destination: ThreadComposerDestination;
  publication: ThreadPublication & { subjectId: string };
  subject: Pick<ThreadSubject, 'id' | 'type' | 'label' | 'labels'> & {
    artwork?: Pick<ThreadSubject, 'id' | 'cover' | 'types'>;
  };
  place: SubjectPublicationPlace;
  existingReview?: OwnWorkReview;
};

type NewThreadPageInput = { id: string; expectedReaderSubject: string };
export function validateNewThreadPageInput(input: unknown): NewThreadPageInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('id' in input) ||
    typeof input.id !== 'string' ||
    input.id.length > 128 ||
    !('expectedReaderSubject' in input) ||
    typeof input.expectedReaderSubject !== 'string' ||
    input.expectedReaderSubject.length === 0 ||
    input.expectedReaderSubject.length > 128
  )
    throw notFound();
  return { id: input.id, expectedReaderSubject: input.expectedReaderSubject };
}

export function validateSubjectPublicationInput(input: SubjectPublicationInput) {
  if (
    !input ||
    !isPublicationScopeId(input.placeId) ||
    (input.kind !== 'discussion' && input.kind !== 'review' && input.kind !== 'question') ||
    !isPublicationScopeId(input.subjectId) ||
    'audienceId' in input
  )
    throw notFound();
  const reader = validateNewThreadPageInput({
    id: input.placeId,
    expectedReaderSubject: input.expectedReaderSubject,
  });
  return {
    placeId: input.placeId,
    subjectId: input.subjectId,
    kind: input.kind,
    expectedReaderSubject: reader.expectedReaderSubject,
  };
}

async function prepareThreadReader(request: Request, sessionEnv: Partial<SessionEnv>, expectedReaderSubject: string) {
  await prepareSession(request, sessionEnv);
  const authorization = viewerCredential(request);
  const readerSubject = sessionSubject(request);
  if (!authorization) throw new Error('A signed-in session is required to start a thread.');
  if (!readerSubject || readerSubject !== expectedReaderSubject) throw notFound();
  return { authorization, readerSubject };
}

async function readSubjectPublication(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectPublicationInput,
  purpose: 'compose' | 'review-copy',
) {
  const { authorization, readerSubject } = await prepareThreadReader(request, sessionEnv, input.expectedReaderSubject);
  const { placeId, subjectId } = input;
  const kind = input.kind === 'question' ? 'discussion' : input.kind;
  const entry = await readSubjectPublicationEntry(client, authorization, { subjectId, placeId, kind });
  if (!entry) throw notFound();
  // Only the admitted work can supply a localized title and cover. Its public read grants no authority.
  // A failed hint cannot deny an admitted writer. A concurrent publication still resolves through create's conflict.
  const [[work], existingReview] = await Promise.all([
    kind === 'review' && purpose === 'compose' ? readThreadSubjects(client, [subjectId]) : [],
    kind === 'review'
      ? ownWorkReviews(client, authorization, readerSubject, subjectId, request.signal, { placeId })
          .then((page) => page.rows[0])
          .catch(() => undefined)
      : undefined,
  ]);
  request.signal.throwIfAborted();
  const publication: SubjectPublicationPageResult['publication'] =
    input.kind === 'question'
      ? { placeId, subjectId, kind: 'discussion', question: true }
      : { placeId, subjectId, kind };
  return {
    entry,
    work,
    advice: {
      readerSubject,
      publication,
      place: entry.context.place,
      ...(existingReview ? { existingReview } : {}),
    },
  };
}

/** Changing place needs current advice and conflicts. Only the receiving route prepares a command. */
export async function loadReviewDestination(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectPublicationInput & { kind: 'review' },
) {
  const { advice } = await readSubjectPublication(client, request, sessionEnv, input, 'review-copy');
  return advice;
}

export async function loadSubjectPublicationPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectPublicationInput,
): Promise<SubjectPublicationPageResult> {
  const { entry, work, advice } = await readSubjectPublication(client, request, sessionEnv, input, 'compose');
  const { place } = advice;
  const { subjectId } = input;
  return {
    destination: {
      id: place.id,
      realmId: place.kind === 'realm' ? place.id : null,
      ...(place.kind === 'realm' ? { visibility: place.visibility } : {}),
      title: entry.title,
      purpose: advice.publication.kind === 'review' ? 'reviews' : 'discussion',
      community: entry.community,
    },
    idempotencyKey: crypto.randomUUID(),
    ...advice,
    subject: {
      id: entry.context.subjectId,
      label: entry.context.subjectLabel,
      labels: work?.id === subjectId ? work.labels : {},
      ...(work?.id === subjectId && work.type ? { type: work.type } : {}),
      ...(work?.id === subjectId && work.cover
        ? { artwork: { id: work.id, cover: work.cover, types: work.types } }
        : {}),
    },
  };
}

export async function loadDiscussionPublicationPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { placeId: string; expectedReaderSubject: string; meetingId?: string; bookPoll?: 'next' },
): Promise<DiscussionPublicationPage> {
  const { authorization, readerSubject } = await prepareThreadReader(request, sessionEnv, input.expectedReaderSubject);
  const { placeId, meetingId, bookPoll } = input;
  if ((meetingId !== undefined || bookPoll) && placeId === PAGE_GLOBAL_CONTEXT) throw notFound();
  let meeting: DiscussionMeeting | undefined;
  let bookChoices: ScheduledEdition[] | undefined;
  let destination: ThreadComposerDestination = {
    id: placeId,
    title: null,
    realmId: null,
    purpose: 'discussion',
    community: null,
  };
  if (placeId !== PAGE_GLOBAL_CONTEXT) {
    const result = await client.realms({ realmId: placeId }).home.get({
      headers: { authorization },
      fetch: { cache: 'no-store', signal: request.signal },
    });
    // A readable Realm need not allow participation. Check the same viewer observation as Realm Home.
    if (
      result.status !== 200 ||
      result.error ||
      result.data?.realm?.realmId !== placeId ||
      result.data.realm.state !== 'active' ||
      result.data.presentation?.realmId !== placeId ||
      result.data.actions?.state !== 'current' ||
      !result.data.viewer ||
      'state' in result.data.viewer ||
      result.data.viewer.readability !== 'allowed' ||
      result.data.viewer.participation !== 'allowed'
    )
      throw notFound();
    const { readingSchedule, ...presentation } = result.data.presentation;
    if (meetingId !== undefined || bookPoll) {
      // The same Home observation must still disclose the schedule and admit discussion here.
      if (
        result.data.realm.ownershipState !== 'owned' ||
        result.data.realm.governanceReadOnly !== false ||
        (result.data.viewer.membership.state !== 'member' && result.data.actions.manage.state !== 'available')
      )
        throw notFound();
      const schedule = readReadingSchedule(readingSchedule);
      if (!schedule) throw notFound();
      if (bookPoll) {
        // Only exact public Editions enter this editable draft. Keep the assignments and links private.
        const books = new Map<string, ScheduledEdition>();
        for (const { edition } of schedule) if (edition) books.set(edition.id, edition);
        bookChoices = [...books.values()];
      } else {
        const selected = schedule.find(({ id }) => id === meetingId);
        if (!selected) throw notFound();
        meeting = {
          id: selected.id,
          date: selected.date,
          reading: selected.reading,
          title: selected.edition?.label ?? null,
        };
      }
    }
    const community = boardCommunitySource({
      ...{ realmId: placeId, community: { ...presentation, join: { membership: 'unknown', action: null } } },
    });
    destination = {
      ...destination,
      title: result.data.realm.title,
      ...(!meeting &&
        !bookPoll && {
          realmAddress: await confirmedRealmAddress(client, result.data.realm, request.signal, authorization),
        }),
      realmId: placeId,
      visibility: result.data.realm.visibility,
      community: community?.state === 'available' ? community.value : null,
    };
  }
  return {
    destination,
    readerSubject,
    idempotencyKey: crypto.randomUUID(),
    publication: { placeId, kind: 'discussion' },
    ...(meeting ? { meeting } : {}),
    ...(bookChoices ? { bookChoices } : {}),
  };
}
