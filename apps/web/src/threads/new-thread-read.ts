import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { composedCommunityRegion } from '../features/pages/subject-community';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

type BoardResource = ReturnType<KernelClient['boards']>;
type Board = NonNullable<Awaited<ReturnType<BoardResource['get']>>['data']>['board'];

export type NewThreadPageResult = { board: Board; idempotencyKey: string; readerSubject: string };
export type RealmSubjectThreadPageResult = NewThreadPageResult & {
  subject: { id: string; label: string | null };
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

export async function loadRealmSubjectThreadPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { realmId: string; subjectId: string; expectedReaderSubject: string },
): Promise<RealmSubjectThreadPageResult> {
  const { authorization, readerSubject } = await prepareThreadReader(request, sessionEnv, input.expectedReaderSubject);
  const source = await client.subjects({ id: input.subjectId }).threads.get({
    query: { place: input.realmId, kind: 'discussion', limit: '1' },
    headers: { authorization },
  });
  const evidence = source.data?.entry;
  const region = composedCommunityRegion(
    { status: source.status, body: source.data },
    { kind: 'subjectThreads', id: input.subjectId, place: input.realmId, threadKind: 'discussion', limit: 1 },
    true,
  );
  if (
    evidence?.state !== 'current' ||
    region.state !== 'ready' ||
    region.entry?.state !== 'current' ||
    region.entry.action !== 'allowed'
  )
    throw notFound();
  const board = await readComposerBoard(client, region.entry.board.id, authorization);
  if (
    board.realmId !== input.realmId ||
    board.purpose !== 'discussion' ||
    board.availability !== 'available' ||
    board.visibility === 'taken_down' ||
    board.securityRevision !== evidence.board.securityRevision
  )
    throw notFound();
  return {
    board,
    idempotencyKey: crypto.randomUUID(),
    readerSubject,
    subject: { id: region.context.subjectId, label: region.context.subjectLabel },
  };
}
