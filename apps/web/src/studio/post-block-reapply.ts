import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { configuredKernelOrigin } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { StudioFailure, StudioResult } from './contract';
import { workspaceFailureMessage } from './workspace-language';

const address = v.pipe(v.string(), v.uuid());
const command = v.strictObject({
  accountId: address,
  postId: address,
  baseRevisionId: address,
  sourceRevisionId: address,
  blockId: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  idempotencyKey: address,
});
const receipt = v.object({
  post: v.object({
    id: address,
    threadId: address,
    authorId: address,
    visibility: v.literal('draft'),
    availability: v.literal('available'),
    revisionId: address,
    sha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
    body: v.custom<DocumentSnapshot>(checkDocument),
    createdAt: v.string(),
    revisedAt: v.nullable(v.string()),
    boardId: address,
    licence: v.string(),
    subjectIds: v.array(address),
    mediaIds: v.array(address),
  }),
});
type ReappliedPost = v.InferOutput<typeof receipt>['post'];

function refusal(kind: StudioFailure['kind']): StudioResult<never> {
  return { ok: false, error: { kind, message: workspaceFailureMessage(kind) } };
}

/** Content owns both exact revision reads and the atomic comparison with the current block. */
export const commandPostBlockReapply = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(command, input))
  .handler(async ({ data }): Promise<StudioResult<ReappliedPost>> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const origin = configuredKernelOrigin();
    if (!origin) return refusal('unavailable');
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.accountId) return refusal('denied');

    const { postId, baseRevisionId, sourceRevisionId, blockId, idempotencyKey } = data;
    try {
      const response = await fetch(new URL(`/v1/posts/${postId}:reapplyBlock`, origin), {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: request.signal,
        headers: {
          authorization,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(idempotencyKey),
        },
        body: JSON.stringify({ baseRevisionId, sourceRevisionId, blockId }),
      });
      if (response.status === 412) return refusal('block-stale');
      if (response.status === 401 || response.status === 403) return refusal('denied');
      if (response.status === 404 || response.status === 429) return refusal('unavailable');
      if (response.status >= 400 && response.status < 500) return refusal('invalid');
      if (response.status !== 200) return refusal('uncertain');
      const parsed = v.safeParse(receipt, await response.json());
      if (!parsed.success || parsed.output.post.id !== postId || parsed.output.post.authorId !== data.accountId)
        return refusal('uncertain');
      return { ok: true, value: parsed.output.post };
    } catch {
      return refusal('uncertain');
    }
  });
