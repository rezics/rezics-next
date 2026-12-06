import type { KernelClient } from '@rezics/client';
import { serializeDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { threadWriteRefusal } from '../../threads/actions';
import {
  isRulesDocument,
  parseRulesAuthoringResponse,
  rulesLanguage,
  rulesLicence,
  type RulesAuthoringRead,
  type RulesOpeningCommand,
  type RulesOpeningResult,
} from './contract';

const uuid = v.pipe(v.string(), v.uuid());
const opening = v.object({
  id: uuid,
  revisionId: uuid,
});
const publication = v.object({
  thread: v.object({
    id: uuid,
    placeId: uuid,
    kind: v.literal('discussion'),
    visibility: v.literal('published'),
    authorId: uuid,
    title: v.string(),
    firstPost: opening,
  }),
  post: v.object({
    ...opening.entries,
    threadId: uuid,
    authorId: uuid,
    availability: v.literal('available'),
    visibility: v.literal('published'),
    licence: v.literal(rulesLicence),
    sha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u)),
    body: v.custom<DocumentSnapshot>(isRulesDocument),
  }),
});

type Result = { status: number; data: unknown; headers?: HeadersInit; error?: { value: unknown } };
type RequestOptions = { headers: Record<string, string>; fetch: { cache: 'no-store'; signal: AbortSignal } };
// Temporary declarations for the two rules operations until the mounted client is emitted.
type RulesClient = {
  realms(input: { realmId: string }): {
    rulesAuthoring: { get(options: RequestOptions): Promise<Result> };
    'rules-openings': {
      post(
        body: Pick<RulesOpeningCommand, 'expectedHead' | 'title' | 'body'>,
        options: RequestOptions,
      ): Promise<Result>;
    };
  };
};

export async function prepareRealmRules(
  client: KernelClient,
  authorization: string,
  realmId: string,
  signal: AbortSignal,
): Promise<RulesAuthoringRead> {
  try {
    const result = await (client as unknown as RulesClient).realms({ realmId }).rulesAuthoring.get({
      headers: { authorization },
      fetch: { cache: 'no-store', signal },
    });
    if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
    if (result.status !== 200 || result.error || signal.aborted) return { kind: 'unavailable' };
    const value = parseRulesAuthoringResponse(result.data);
    return value.realm.realmId === realmId ? { kind: 'ready', value } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function publishRealmRulesOpening(
  client: KernelClient,
  authorization: string,
  command: RulesOpeningCommand,
  signal: AbortSignal,
): Promise<RulesOpeningResult> {
  const { realmId, idempotencyKey, ...body } = command;
  try {
    const response = await (client as unknown as RulesClient).realms({ realmId })['rules-openings'].post(body, {
      headers: { authorization, 'idempotency-key': JSON.stringify(idempotencyKey) },
      fetch: { cache: 'no-store', signal },
    });
    if (response.status === 412) return { ok: false, reason: 'conflict' };
    if (response.status !== 201 || response.error)
      return threadWriteRefusal(response.status, response.headers, response.error?.value);
    if (signal.aborted) return { ok: false, reason: 'unavailable' };
    const result = v.safeParse(publication, response.data);
    if (!result.success) return { ok: false, reason: 'unavailable' };
    const { thread, post } = result.output;
    if (
      thread.placeId !== realmId ||
      thread.title !== command.title ||
      thread.authorId !== post.authorId ||
      thread.id !== post.threadId ||
      thread.firstPost.id !== post.id ||
      thread.firstPost.revisionId !== post.revisionId ||
      serializeDocument(post.body) !== serializeDocument(command.body)
    )
      return { ok: false, reason: 'unavailable' };
    return {
      ok: true,
      value: {
        postId: post.id,
        revisionId: post.revisionId,
        title: thread.title,
        authorId: post.authorId,
        body: post.body,
        language: rulesLanguage(post.body),
        licence: post.licence,
        sha256: post.sha256,
      },
    };
  } catch (error) {
    return { ok: false, reason: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
