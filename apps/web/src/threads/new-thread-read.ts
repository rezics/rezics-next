import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { isRecord } from '../features/pages/shared';
import { boardCommunitySource } from './board-community-source';
import { composedCommunityRegion, type CommunityDisplayContext } from '../features/pages/subject-community';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

type BoardResource = ReturnType<KernelClient['boards']>;
type Board = NonNullable<Awaited<ReturnType<BoardResource['get']>>['data']>['board'];

export type NewThreadPageResult = { board: Board; idempotencyKey: string; readerSubject: string };
export type SubjectPublicationInput = {
  placeId: string;
  subjectId: string;
  kind: 'discussion' | 'review';
  expectedReaderSubject: string;
};
export type ThreadComposerDestination = Pick<Board, 'id' | 'realmId' | 'title' | 'purpose' | 'community'> &
  Partial<Pick<Board, 'visibility' | 'availability'>>;
export type SubjectPublicationPageResult = Omit<NewThreadPageResult, 'board'> & {
  destination: ThreadComposerDestination;
  publication: Omit<SubjectPublicationInput, 'expectedReaderSubject'>;
  subject: { id: string; label: string | null };
  place: CommunityDisplayContext['place'];
};

async function prepareThreadReader(request: Request, sessionEnv: Partial<SessionEnv>, expectedReaderSubject: string) {
  await prepareSession(request, sessionEnv);
  const authorization = viewerCredential(request);
  const readerSubject = sessionSubject(request);
  if (!authorization) throw new Error('A signed-in session is required to start a thread.');
  if (!readerSubject || readerSubject !== expectedReaderSubject) throw notFound();
  return { authorization, readerSubject };
}

async function readComposerBoard(client: KernelClient, id: string, authorization: string): Promise<Board> {
  const result = await client.boards({ id }).get({ headers: { authorization } });
  if (result.error || !result.data) {
    if (result.status === 404) throw notFound();
    throw new Error('Kernel board read failed');
  }
  if (result.data.board.id !== id) throw notFound();
  return result.data.board;
}

/** Preparing a composer reads its board with current authority; submission authorizes separately. */
export async function loadNewThreadPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { id: string; expectedReaderSubject: string },
): Promise<NewThreadPageResult> {
  const { authorization, readerSubject } = await prepareThreadReader(request, sessionEnv, input.expectedReaderSubject);
  const board = await readComposerBoard(client, input.id, authorization);
  return { board, idempotencyKey: crypto.randomUUID(), readerSubject };
}

export async function loadSubjectPublicationPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectPublicationInput,
): Promise<SubjectPublicationPageResult> {
  const { authorization, readerSubject } = await prepareThreadReader(request, sessionEnv, input.expectedReaderSubject);
  const source = await client.subjects({ id: input.subjectId }).threads.get({
    query: { place: input.placeId, kind: input.kind, limit: '1' },
    headers: { authorization },
  });
  const evidence: unknown = source.data?.entry;
  const region = composedCommunityRegion(
    { status: source.status, body: source.data },
    { kind: 'subjectThreads', id: input.subjectId, place: input.placeId, threadKind: input.kind, limit: 1 },
    true,
  );
  if (
    region.state !== 'ready' ||
    region.entry?.state !== 'current' ||
    region.entry.action !== 'allowed' ||
    !region.entry.policy ||
    !isRecord(evidence) ||
    !isRecord(evidence.policy)
  )
    throw notFound();
  const place = region.context.place;
  const realmId = place.kind === 'realm' ? place.id : null;
  const sourceCommunity = { realmId, community: evidence.policy.community };
  const community = boardCommunitySource(sourceCommunity);
  return {
    destination: {
      id: place.id,
      realmId,
      title: region.entry.policy.title,
      purpose: input.kind === 'review' ? 'reviews' : 'discussion',
      community:
        place.kind === 'realm' && community?.state === 'available' && community.value.spaceId === place.spaceId
          ? community.value
          : null,
    },
    idempotencyKey: crypto.randomUUID(),
    readerSubject,
    publication: { placeId: input.placeId, subjectId: input.subjectId, kind: input.kind },
    subject: { id: region.context.subjectId, label: region.context.subjectLabel },
    place,
  };
}
