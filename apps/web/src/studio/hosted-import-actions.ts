import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { checkDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import type { SessionEnv } from '../session/client';
import type { StudioResult } from './contract';
import {
  hostedDocumentTarget,
  hostedId,
  hostedKey,
  hostedOpeningVisibility,
  hostedOwnerViewer,
  hostedRootAppendRequest,
} from './hosted-contract';
import {
  hostedImportDraftBytes,
  matchesImportTarget,
  type HostedImportAddress,
  type HostedImportTransport,
} from './hosted-import-write';
import { manuscriptImport } from './hosted-import-manuscript';
import { createManuscriptNative } from './manuscript-native';
import { hostedOccurrenceId } from './hosted-structure';
import { studioAuthoringGrant } from './authoring-admission';
import { createHostedBookNative, hostedFailure } from './hosted-native';

const address = { catalogueId: hostedId, expectedViewer: hostedOwnerViewer };
const writeIssue = 'The import result could not be confirmed. Retry the same operation.';
const readIssue = 'The current private Book could not be read. Try again.';

const requireImport = createServerOnlyFn(async (input: HostedImportAddress, mutation = false) => {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const { env } = await import('cloudflare:workers');
  const { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } = await import('../session/request');
  const { kernelClient, hasKernelOrigin } = await import('../kernel/client');
  await prepareSession(request, env as Partial<SessionEnv>);
  const accountId = sessionSubject(request);
  const credential = viewerCredential(request);
  const csrf = requestCsrfToken(request);
  if (
    !credential ||
    accountId !== input.expectedViewer.accountId ||
    (mutation && (!csrf || csrf !== request.headers.get('x-csrf-token')))
  )
    return hostedFailure('denied', 'This import belongs to the original signed-in account.');
  if (!hasKernelOrigin()) return hostedFailure('unavailable', readIssue);
  const grant = await studioAuthoringGrant(credential, 'studio_book_import');
  if (grant !== 'available')
    return hostedFailure(grant, grant === 'denied' ? 'Your account cannot import chapters.' : readIssue);
  const client = kernelClient(undefined, credential);
  const native = createHostedBookNative(client);
  const owner = await native.readOwn(accountId, input.catalogueId, request.signal, input.expectedViewer);
  if (!owner.ok) return owner.error.kind === 'stale' ? hostedFailure('unavailable', readIssue) : owner;
  if (hostedOpeningVisibility(owner.value.item) !== 'draft')
    return hostedFailure('denied', 'Chapter import is available for private Book drafts.');
  const { item: book, viewer } = owner.value;
  const manuscript =
    book.threadId === null
      ? manuscriptImport(createManuscriptNative(client, viewer), owner.value, request.signal)
      : null;
  return { ok: true as const, value: { request, env, client, native, book, manuscript } };
});

async function currentDestination(
  { book, client, request, manuscript }: Extract<Awaited<ReturnType<typeof requireImport>>, { ok: true }>['value'],
  viewerId: string,
): Promise<Awaited<ReturnType<HostedImportTransport['destination']>>> {
  if (book.threadId === null) return manuscript ? manuscript.destination() : hostedFailure('unavailable', readIssue);
  const result = await client.threads({ id: book.threadId }).get({
    fetch: { signal: request.signal, cache: 'no-store' },
  });
  if (result.status === 401 || result.status === 403) return hostedFailure('denied', 'This Book is unavailable.');
  const thread = result.data?.thread;
  const post = thread?.firstPost;
  if (
    result.error ||
    !thread ||
    thread.id !== book.threadId ||
    thread.kind !== 'discussion' ||
    post?.availability !== 'available' ||
    post.id !== book.catalogueId ||
    post.authorId !== viewerId ||
    post.threadId !== book.threadId ||
    post.parentId !== null ||
    post.visibility !== 'draft' ||
    post.revisionId !== book.postRevisionId
  )
    return hostedFailure('unavailable', readIssue);
  return {
    ok: true,
    value: {
      headRevisionId: book.headRevisionId,
      placeId: thread.placeId,
      licence: thread.licence,
      subjectIds: thread.subjectIds,
    },
  };
}

const readDestination = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        ...address,
        resume: v.exactOptional(
          v.strictObject({
            target: hostedDocumentTarget,
            page: v.nullable(
              v.strictObject({
                headRevisionId: hostedId,
                cursor: v.pipe(v.string(), v.minLength(1), v.maxLength(4096)),
              }),
            ),
          }),
        ),
      }),
      input,
    ),
  )
  .handler(async ({ data }): Promise<Awaited<ReturnType<HostedImportTransport['destination']>>> => {
    try {
      const admitted = await requireImport(data);
      if (!admitted.ok) return admitted;
      if (data.resume) {
        const { manuscript, native } = admitted.value;
        if (!manuscript) return hostedFailure('denied', readIssue);
        return await manuscript.resume(native, data.resume);
      }
      return await currentDestination(admitted.value, data.expectedViewer.accountId);
    } catch {
      return hostedFailure('unavailable', readIssue);
    }
  });

const createChapter = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        ...address,
        placeId: v.nullable(hostedId),
        title: v.pipe(v.string(), v.maxLength(512)),
        document: v.custom<DocumentSnapshot>(checkDocument),
        licence: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
        subjectIds: v.pipe(v.array(hostedId), v.maxLength(128)),
        createKey: hostedKey,
      }),
      input,
    ),
  )
  .handler(async ({ data }): Promise<Awaited<ReturnType<HostedImportTransport['create']>>> => {
    try {
      const draft = { title: data.title, document: data.document };
      if (hostedImportDraftBytes(draft) === null) return hostedFailure('invalid', 'This chapter document is invalid.');
      const admitted = await requireImport(data, true);
      if (!admitted.ok) return admitted;
      const { request, env, client } = admitted.value;
      const destination = await currentDestination(admitted.value, data.expectedViewer.accountId);
      if (!destination.ok) return destination;
      if (
        destination.value.placeId !== data.placeId ||
        destination.value.licence !== data.licence ||
        destination.value.subjectIds.length !== data.subjectIds.length ||
        destination.value.subjectIds.some((id, index) => id !== data.subjectIds[index])
      )
        return hostedFailure('denied', 'The chapter destination no longer matches this Book.');
      if (admitted.value.manuscript) return await admitted.value.manuscript.create(data);
      if (data.placeId === null) return hostedFailure('denied', 'The Book has no discussion destination.');
      const { startThreadRequest, threadWriteRefusal } = await import('../threads/studio-document');
      const { editionDocumentDigest } = await import('../content-editions/edition-model');
      const result = await startThreadRequest(
        {
          placeId: data.placeId,
          title: data.title,
          body: draft.document,
          licence: data.licence,
          subjectIds: data.subjectIds,
          idempotencyKey: data.createKey,
          visibility: 'draft',
        },
        request,
        env as Partial<SessionEnv>,
        client,
        threadWriteRefusal,
      );
      if (!result.ok) {
        if (result.reason === 'forbidden' || result.reason === 'closed')
          return hostedFailure('denied', 'The destination refuses this chapter draft.');
        if (result.reason === 'invalid' || result.reason === 'conflict')
          return hostedFailure('invalid', 'The destination rejected this chapter draft.');
        return hostedFailure('uncertain', writeIssue);
      }
      const { thread } = result;
      const post = thread.firstPost;
      if (
        thread.kind !== 'discussion' ||
        thread.visibility !== 'draft' ||
        thread.authorId !== data.expectedViewer.accountId ||
        thread.placeId !== data.placeId ||
        thread.licence !== data.licence ||
        thread.title !== data.title ||
        thread.subjectIds.length !== data.subjectIds.length ||
        thread.subjectIds.some((id, index) => id !== data.subjectIds[index]) ||
        post.availability !== 'available' ||
        post.threadId !== thread.id ||
        post.visibility !== 'draft' ||
        post.authorId !== data.expectedViewer.accountId ||
        post.mediaIds.length ||
        post.sha256 !== (await editionDocumentDigest(draft.document)) ||
        serializeDocument(post.body) !== serializeDocument(draft.document)
      )
        return hostedFailure('uncertain', writeIssue);
      return {
        ok: true,
        value: { threadId: thread.id, postId: post.id, revisionId: post.revisionId, sha256: post.sha256 },
      };
    } catch {
      return hostedFailure('uncertain', writeIssue);
    }
  });

const placeChapter = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(hostedRootAppendRequest, input))
  .handler(async ({ data }): Promise<Awaited<ReturnType<HostedImportTransport['place']>>> => {
    try {
      const admitted = await requireImport(data, true);
      if (!admitted.ok) return admitted;
      const { client, native, request, book, manuscript } = admitted.value;
      const { target, occurrenceId } = data.body;
      if ((await hostedOccurrenceId(data.catalogueId, data.idempotencyKey)) !== occurrenceId)
        return hostedFailure('invalid', 'The placement address is invalid.');
      if (!matchesImportTarget(book, target))
        return hostedFailure('invalid', 'The chapter does not belong to this import.');
      if ('documentId' in target) {
        if (!manuscript) return hostedFailure('denied', readIssue);
        const confirmed = await manuscript.confirm(target);
        // A failed read says nothing about an earlier append whose response was lost.
        if (!confirmed.ok)
          return confirmed.error.kind === 'stale' ? hostedFailure('unavailable', readIssue) : confirmed;
        return await native.appendRootChapter(data, request.signal);
      }
      const exact = await client
        .posts({ id: target.postId })
        .revisions({ revisionId: target.revisionId })
        .get({ fetch: { signal: request.signal, cache: 'no-store' } });
      if (exact.status === 401 || exact.status === 403)
        return hostedFailure('denied', 'This imported chapter is no longer available.');
      const post = exact.data?.post;
      if (
        exact.error ||
        post?.availability !== 'available' ||
        post.id !== target.postId ||
        post.threadId !== target.threadId ||
        post.revisionId !== target.revisionId ||
        post.sha256 !== target.sha256 ||
        post.authorId !== data.expectedViewer.accountId ||
        post.parentId !== null ||
        post.visibility !== 'draft'
      )
        return hostedFailure('unavailable', 'The exact imported chapter could not be confirmed.');
      return await native.appendRootChapter(data, request.signal);
    } catch {
      return hostedFailure('uncertain', writeIssue);
    }
  });

function csrfHeader(csrf: string) {
  return { 'X-CSRF-Token': csrf };
}

async function importRequest<Result>(
  request: () => Promise<StudioResult<Result>>,
  operation: 'read' | 'write',
): Promise<StudioResult<Result>> {
  try {
    return await request();
  } catch {
    return operation === 'write' ? hostedFailure('uncertain', writeIssue) : hostedFailure('unavailable', readIssue);
  }
}

export const hostedImportTransport: HostedImportTransport = {
  destination: (data, signal) => importRequest(() => readDestination({ data, signal }), 'read'),
  create: (input, signal, csrf) =>
    importRequest(
      () => createChapter({ data: { ...input, subjectIds: [...input.subjectIds] }, signal, headers: csrfHeader(csrf) }),
      'write',
    ),
  place: ({ catalogueId, expectedViewer, idempotencyKey, ...body }, signal, csrf) =>
    importRequest(
      () =>
        placeChapter({
          data: { catalogueId, expectedViewer, idempotencyKey, body },
          signal,
          headers: csrfHeader(csrf),
        }),
      'write',
    ),
};
