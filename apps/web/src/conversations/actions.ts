import {
  parseConversation,
  type Conversation,
  type ConversationDraft,
  type ConversationReceipt,
  type ConversationSummary,
  type PublishedConversation,
} from '@rezics/document/conversation';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { MediaProblem } from '../media/kernel';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { recordPageReadCacheControl } from '../security/page-cache';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import type { SessionEnv } from '../session/client';

// Published IDs use random UUIDs independent of the account partition.
export const uuid = v.pipe(v.string(), v.uuid());

export type Viewer = { accountId: string; csrf: string };
export type Page = { items: ConversationSummary[]; nextCursor: string | null };
export type Preview = { conversation: Conversation; previewSha256: string };
export type Failure = 'unavailable' | 'denied' | 'missing' | 'invalid' | 'stale' | 'uncertain';
export type Outcome<T> = { ok: true; value: T } | { ok: false; reason: Failure };
const fail = (reason: Failure) => ({ ok: false, reason }) as const;
const success = <T>(value: T) => ({ ok: true, value }) as const;
const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const sha256 = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const localId = v.pipe(v.string(), v.regex(/^[\w-]{1,80}$/));
const nullableId = v.nullable(uuid);
export const roleFilter = v.picklist(['about', 'generatedBy', 'participant', 'application']);
export type Role = v.InferOutput<typeof roleFilter>;
const list = v.strictObject({
  items: v.array(
    v.strictObject({
      id: uuid,
      revisionId: uuid,
      title: v.string(),
      messageCount: v.pipe(v.number(), v.integer(), v.minValue(1)),
    }),
  ),
  nextCursor: v.nullable(cursor),
});
const receipt = { id: uuid, revisionId: uuid, publicId: nullableId, publicationId: nullableId };
const conversation = v.pipe(v.unknown(), v.transform(parseConversation));
const draft = v.strictObject({ ...receipt, conversation });
const publication = v.strictObject({
  id: uuid,
  revisionId: uuid,
  conversation,
  anonymous: v.boolean(),
  edited: v.boolean(),
  excerpt: v.boolean(),
});
const selection = v.strictObject({
  title: v.string(),
  anonymous: v.boolean(),
  edited: v.boolean(),
  messageIds: v.pipe(v.array(localId), v.minLength(1), v.maxLength(2000)),
  replacements: v.exactOptional(
    v.pipe(v.array(v.strictObject({ find: v.string(), replace: v.string() })), v.maxLength(32)),
  ),
});
const review = { id: uuid, expectedRevisionId: uuid, selection };
const command = v.variant('kind', [
  v.strictObject({ kind: v.literal('create'), conversation }),
  v.strictObject({ kind: v.literal('update'), id: uuid, expectedRevisionId: uuid, conversation }),
  v.strictObject({ kind: v.literal('preview'), ...review }),
  v.strictObject({
    kind: v.literal('publish'),
    ...review,
    expectedPublicationId: nullableId,
    previewSha256: sha256,
    permissionConfirmed: v.literal(true),
  }),
  v.strictObject({ kind: v.literal('discard'), id: uuid, expectedRevisionId: uuid }),
  v.strictObject({ kind: v.literal('withdraw'), id: uuid, expectedPublicationId: uuid }),
]);
export type Command = v.InferOutput<typeof command>;
export type CommandValue = ConversationDraft | ConversationReceipt | Preview;
const getClient = createServerOnlyFn(async (accountId?: string) => {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  if (!hasKernelOrigin()) return fail('unavailable');
  try {
    await prepareSession(request, env as Partial<SessionEnv>);
  } catch (error) {
    return fail(error instanceof MediaProblem && error.problem.status === 403 ? 'denied' : 'unavailable');
  }
  const authorization = viewerCredential(request);
  if (accountId && (!authorization || sessionSubject(request) !== accountId)) return fail('denied');
  if (
    request.method === 'POST' &&
    (!requestCsrfToken(request) || requestCsrfToken(request) !== request.headers.get('x-csrf-token'))
  )
    return fail('denied');
  return success({
    client: kernelClient(undefined, authorization ?? undefined),
    fetch: { signal: request.signal, cache: 'no-store' as const, redirect: 'manual' as const },
  });
});

function response<T>(
  result: { status: number; data?: unknown; error?: unknown },
  schema: v.GenericSchema<unknown, T>,
  write = false,
): Outcome<T> {
  if (result.status === 200 && !result.error) return success(v.parse(schema, result.data));
  if (result.status === 403 || result.status === 401) return fail('denied');
  if (result.status === 404 || result.status === 410) return fail('missing');
  if (result.status === 412 || result.status === 409) return fail('stale');
  if ([400, 413, 422].includes(result.status)) return fail('invalid');
  return fail(write ? 'uncertain' : 'unavailable');
}

export const readConversations = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) =>
    v.parse(
      v.union([
        v.strictObject({ accountId: uuid, cursor: v.exactOptional(cursor) }),
        v.strictObject({ subjectId: uuid, role: v.exactOptional(roleFilter), cursor: v.exactOptional(cursor) }),
      ]),
      input,
    ),
  )
  .handler(async ({ data }): Promise<Outcome<Page>> => {
    const session = await getClient('accountId' in data ? data.accountId : undefined);
    if (!session.ok) return session;
    const { client, fetch } = session.value;
    const query = data.cursor ? { cursor: data.cursor } : {};
    const result =
      'accountId' in data
        ? await client.accounts({ accountId: data.accountId }).conversations.get({ query, fetch })
        : await client
            .subjects({ id: data.subjectId })
            .conversations.get({ query: { ...query, ...(data.role ? { role: data.role } : {}) }, fetch });
    return response(result, list);
  });

export const readDraft = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => v.parse(v.strictObject({ accountId: uuid, id: uuid }), input))
  .handler(async ({ data: { accountId, id } }): Promise<Outcome<ConversationDraft>> => {
    const session = await getClient(accountId);
    if (!session.ok) return session;
    const { client, fetch } = session.value;
    const result = response(await client.accounts({ accountId }).conversations({ id }).get({ fetch }), draft);
    return result.ok && result.value.id !== id ? fail('unavailable') : result;
  });

export const readPublication = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => v.parse(v.strictObject({ id: uuid, revisionId: v.exactOptional(uuid) }), input))
  .handler(async ({ data: { id, revisionId } }): Promise<Outcome<PublishedConversation>> => {
    const session = await getClient();
    if (!session.ok) return session;
    const { client, fetch } = session.value;
    const result = response(
      await client.conversations({ id }).get({ query: revisionId ? { revisionId } : {}, fetch }),
      publication,
    );
    return result.ok && (result.value.id !== id || (revisionId && result.value.revisionId !== revisionId))
      ? fail('missing')
      : result;
  });

const mutate = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) =>
    v.parse(v.strictObject({ accountId: uuid, key: v.pipe(v.string(), v.uuid()), action: command }), input),
  )
  .handler(async ({ data: { accountId, key, action } }): Promise<Outcome<CommandValue>> => {
    const session = await getClient(accountId);
    if (!session.ok) return session;
    const { client, fetch } = session.value;
    const options = { fetch, headers: { 'idempotency-key': JSON.stringify(key) } };
    const base = client.accounts({ accountId }).conversations;
    if (action.kind === 'create')
      return response(await base.post({ conversation: action.conversation }, options), draft, true);
    const item = base({ id: action.id });
    if (action.kind === 'preview')
      return response(
        await item.preview.post(
          { expectedRevisionId: action.expectedRevisionId, selection: action.selection },
          options,
        ),
        v.strictObject({ conversation, previewSha256: sha256 }),
      );
    if (action.kind === 'update') {
      const saved = response(
        await item.put({ expectedRevisionId: action.expectedRevisionId, conversation: action.conversation }, options),
        draft,
        true,
      );
      return saved.ok && saved.value.id !== action.id ? fail('uncertain') : saved;
    }
    if (action.kind === 'discard') {
      const result = response(
        await item.discard.post({ expectedRevisionId: action.expectedRevisionId }, options),
        v.strictObject(receipt),
        true,
      );
      return result.ok && result.value.id !== action.id ? fail('uncertain') : result;
    }
    const result =
      action.kind === 'publish'
        ? await item.publish.post(
            {
              expectedRevisionId: action.expectedRevisionId,
              expectedPublicationId: action.expectedPublicationId,
              selection: action.selection,
              permissionConfirmed: true,
              previewSha256: action.previewSha256,
            },
            options,
          )
        : await item.withdraw.post({ expectedPublicationId: action.expectedPublicationId }, options);
    const confirmed = response(result, v.strictObject(receipt), true);
    if (
      confirmed.ok &&
      (confirmed.value.id !== action.id ||
        (action.kind === 'publish'
          ? !confirmed.value.publicId || !confirmed.value.publicationId
          : confirmed.value.publicationId !== null))
    )
      return fail('uncertain');
    return confirmed;
  });

export async function sendConversation(
  viewer: Viewer,
  key: string,
  action: Command,
  signal: AbortSignal,
): Promise<Outcome<CommandValue>> {
  try {
    return await mutate({
      data: { accountId: viewer.accountId, key, action },
      headers: { 'x-csrf-token': viewer.csrf },
      signal,
    });
  } catch (error) {
    if (isPlatformClosedError(error)) return fail('denied');
    return fail(action.kind === 'preview' ? 'unavailable' : 'uncertain');
  }
}
