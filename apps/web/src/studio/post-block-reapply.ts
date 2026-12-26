import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed.ts';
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
type PostResource = ReturnType<KernelClient['posts']>;
type ReapplyResult = Awaited<ReturnType<PostResource['$reapplyBlock']['post']>>;
type ReappliedPost = Extract<NonNullable<ReapplyResult['data']>['post'], { availability: 'available' }>;

function refusal(kind: StudioFailure['kind']): StudioResult<never> {
  return { ok: false, error: { kind, message: workspaceFailureMessage(kind) } };
}

/** Content owns both exact revision reads and the atomic comparison with the current block. */
export const commandPostBlockReapply = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(command, input))
  .handler(async ({ data }): Promise<StudioResult<ReappliedPost>> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (!hasKernelOrigin()) return refusal('unavailable');
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.accountId) return refusal('denied');

    const { postId, baseRevisionId, sourceRevisionId, blockId, idempotencyKey } = data;
    try {
      const result = await kernelClient(undefined, authorization)
        .posts({ id: postId })
        .$reapplyBlock.post(
          { baseRevisionId, sourceRevisionId, blockId },
          {
            headers: { 'idempotency-key': JSON.stringify(idempotencyKey) },
            fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
          },
        );
      if (result.error) {
        const { status } = result;
        if (status === 412) return refusal('block-stale');
        if (status === 401 || status === 403) return refusal('denied');
        if (status === 404 || status === 429) return refusal('unavailable');
        return refusal(status >= 400 && status < 500 ? 'invalid' : 'uncertain');
      }
      if (result.status !== 200) return refusal('uncertain');
      const post = result.data.post;
      if (
        post.availability !== 'available' ||
        post.visibility !== 'draft' ||
        post.id !== postId ||
        post.authorId !== data.accountId
      )
        return refusal('uncertain');
      return { ok: true, value: post };
    } catch (error) {
      if (isPlatformClosedError(error)) return refusal('denied');
      return refusal('uncertain');
    }
  });
