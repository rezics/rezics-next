import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { BookShelfError, changeBookPlan, readBookShelf, readSelectedBooks } from '@rezics/client/reading-shelf';
import { changeReadNext, readNextHeader, readNextPage, ReadNextError } from '@rezics/client/read-next';
import { isPlatformClosedError } from '../../session/reading-policy';
import { kernelClient, requestLocale } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader } from '../../session/expected-reader';
import { admitsCollectionOperation, readCollectionViewerActions } from '../collections/collection-records';
import type { ShelfWindow } from './contract';

const id = v.pipe(v.string(), v.uuid());
const key = { idempotencyKey: id };
const revision = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483647));
const change = v.variant('action', [
  v.strictObject({ ...key, action: v.literal('plan'), subjectId: id }),
  v.strictObject({ ...key, action: v.literal('clear'), subjectId: id, revision, incarnationId: v.nullable(id) }),
  v.strictObject({ ...key, action: v.literal('add'), subjectId: id, revision: v.union([v.literal(0), revision]) }),
  v.strictObject({ ...key, action: v.literal('move'), memberId: id, revision, after: v.exactOptional(v.nullable(id)) }),
  v.strictObject({ ...key, action: v.literal('remove'), memberId: id, revision }),
]);
const cursor = (max: number) => v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(max)));
const selection = v.variant('view', [
  v.strictObject({ view: v.literal('books'), subjectId: v.exactOptional(id), cursor: cursor(32768) }),
  v.strictObject({ view: v.literal('next'), cursor: cursor(4096) }),
]);

async function prepare(expectedReader: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
    expectedReader,
    expectedCredential: request.headers.get('x-csrf-token') ?? '',
  });
  if (!authorization) throw new Error('Library reader changed');
  const language = requestLocale(request) ?? 'en';
  return {
    client: kernelClient(language, authorization),
    viewer: { accountId: expectedReader, authorization, signal: request.signal },
    source: { language, signal: request.signal },
  };
}

export const loadBookWindow = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(v.strictObject({ viewer: id, selection }), input))
  .handler(async ({ data }): Promise<ShelfWindow> => {
    const { client, viewer, source } = await prepare(data.viewer);
    const { cursor } = data.selection;
    if (data.selection.view === 'next') {
      const page = await readNextPage(client, viewer, { limit: 6, ...(cursor && { cursor }) });
      const subjectIds = page.members.flatMap((member) => (member.subjectId ? [member.subjectId] : []));
      const [actions, { books }] = await Promise.all([
        page.collectionId ? readCollectionViewerActions(client, page.collectionId, viewer.authorization) : undefined,
        readSelectedBooks(client, { ...source, subjectIds }),
      ]);
      return {
        view: 'next',
        ...page,
        books,
        move: admitsCollectionOperation(actions, 'collection:update', 'collection_member.move'),
        remove: admitsCollectionOperation(actions, 'collection:update', 'collection_member.delete'),
      };
    }
    const { subjectId } = data.selection;
    const page = await readBookShelf(client, { ...source, ...(subjectId && { subjectId }), ...(cursor && { cursor }) });
    // Failure of the secondary Collection read never replaces the reader's shelf.
    const header = await readNextHeader(client, viewer).catch((error) => {
      if (isPlatformClosedError(error) || (error instanceof ReadNextError && error.status === 401)) throw error;
      return null;
    });
    const actions = header?.collectionId
      ? await readCollectionViewerActions(client, header.collectionId, viewer.authorization)
      : undefined;
    const allowed =
      !header?.collectionId || admitsCollectionOperation(actions, 'collection:update', 'collection_member.create');
    return { view: 'books', ...page, queueRevision: allowed ? (header?.revision ?? null) : null };
  });

export const saveBookChoice = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(v.strictObject({ viewer: id, change }), input))
  .handler(async ({ data }): Promise<'saved' | 'changed' | 'unknown'> => {
    const { client, viewer } = await prepare(data.viewer);
    const input = data.change;
    try {
      if (input.action === 'plan' || input.action === 'clear') await changeBookPlan(client, input);
      else await changeReadNext(client, viewer, input);
      return 'saved';
    } catch (error) {
      if (isPlatformClosedError(error)) throw error;
      if (
        (error instanceof BookShelfError || error instanceof ReadNextError) &&
        [400, 401, 403, 404, 409, 412, 422].includes(error.status)
      )
        return 'changed';
      return 'unknown';
    }
  });
