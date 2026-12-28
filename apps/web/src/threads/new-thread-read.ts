import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { confirmedRealmAddress } from '../community/realm-address-read';
import { readReadingSchedule, type DiscussionMeeting, type ScheduledEdition } from '../community/reading-schedule';
import { isRecord } from '../features/pages/shared';
import { boardCommunitySource, type CommunityPresentation } from './board-community-source';
import { composedCommunityRegion, type CommunityDisplayContext } from '../features/pages/subject-community';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { readThreadSubjects, type ThreadSubject } from './subjects';
import { ownWorkReviews, type OwnWorkReview } from './own-work-reviews';
import type { SubjectPublicationScope } from './publication-scope';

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
  place: CommunityDisplayContext['place'];
  existingReview?: OwnWorkReview;
};

async function prepareThreadReader(request: Request, sessionEnv: Partial<SessionEnv>, expectedReaderSubject: string) {
  await prepareSession(request, sessionEnv);
  const authorization = viewerCredential(request);
  const readerSubject = sessionSubject(request);
  if (!authorization) throw new Error('A signed-in session is required to start a thread.');
  if (!readerSubject || readerSubject !== expectedReaderSubject) throw notFound();
  return { authorization, readerSubject };
}

export async function loadSubjectPublicationPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectPublicationInput,
): Promise<SubjectPublicationPageResult> {
  const { authorization, readerSubject } = await prepareThreadReader(request, sessionEnv, input.expectedReaderSubject);
  const { placeId, subjectId } = input;
  const kind = input.kind === 'question' ? 'discussion' : input.kind;
  const source = await client.subjects({ id: input.subjectId }).threads.get({
    query: { place: placeId, kind, limit: '1' },
    headers: { authorization },
  });
  const evidence: unknown = source.data?.entry;
  const region = composedCommunityRegion(
    { status: source.status, body: source.data },
    { kind: 'subjectThreads', id: subjectId, place: placeId, threadKind: kind, limit: 1 },
    true,
  );
  if (
    region.state !== 'ready' ||
    region.entry?.state !== 'current' ||
    region.entry.action !== 'allowed' ||
    !isRecord(evidence)
  )
    throw notFound();
  const place = region.context.place;
  const realmId = place.kind === 'realm' ? place.id : null;
  const purpose = kind === 'review' ? 'reviews' : 'discussion';
  const presentation = region.entry.policy;
  const sourcePresentation = evidence.policy;
  if (!presentation || !isRecord(sourcePresentation)) throw notFound();
  const sourceCommunity = { realmId, community: sourcePresentation.community };
  const community = boardCommunitySource(sourceCommunity);
  // Only the admitted work can supply a localized title and cover. Its public read grants no authority.
  // A failed hint cannot deny an admitted writer. A concurrent publication still resolves through create's conflict.
  const [[work], existingReview] = await Promise.all([
    kind === 'review' ? readThreadSubjects(client, [subjectId]) : [],
    kind === 'review'
      ? ownWorkReviews(client, authorization, readerSubject, subjectId, request.signal, { placeId })
          .then((page) => page.rows[0])
          .catch(() => undefined)
      : undefined,
  ]);
  request.signal.throwIfAborted();
  return {
    destination: {
      id: place.id,
      realmId,
      ...(place.kind === 'realm' ? { visibility: place.visibility } : {}),
      title: presentation.title,
      purpose,
      community: place.kind === 'realm' && community?.state === 'available' ? community.value : null,
    },
    idempotencyKey: crypto.randomUUID(),
    readerSubject,
    publication:
      input.kind === 'question'
        ? { placeId, subjectId, kind: 'discussion', question: true }
        : { placeId, subjectId, kind },
    subject: {
      id: region.context.subjectId,
      label: region.context.subjectLabel,
      labels: work?.id === subjectId ? work.labels : {},
      ...(work?.id === subjectId && work.type ? { type: work.type } : {}),
      ...(work?.id === subjectId && work.cover
        ? { artwork: { id: work.id, cover: work.cover, types: work.types } }
        : {}),
    },
    place,
    ...(existingReview ? { existingReview } : {}),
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
