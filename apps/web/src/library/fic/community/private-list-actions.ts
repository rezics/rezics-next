import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { routedId } from '../../../accounts/identity-lookup';
import type { SessionEnv } from '../../../kernel/client';
import { locales } from '../../../paraglide/runtime.js';
import {
  admitsCollectionOperation,
  fromKernel,
  isRecord,
  kernelHeaders,
  readCollectionViewerActions,
} from '../../collections/collection-records';
import { loadCollectionDestination } from '../../collections/reader/collection-read';
import { access, postPoint } from './actions';

const id = v.custom<string>(routedId);
const placement = v.strictObject({
  viewer: id,
  locale: v.picklist(locales),
  postId: id,
  revisionId: id,
  collectionId: id,
  reviewedTitle: v.pipe(v.string(), v.nonEmpty(), v.maxLength(512)),
  position: v.picklist(['first', 'last']),
  key: v.pipe(v.string(), v.uuid()),
});

export const placeRecommendation = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => v.parse(placement, input))
  .handler(async ({ data }) => {
    const session = await access(data).catch(() => null);
    if (!session) return { state: 'source' } as const;
    const { client, credential, signal } = session;
    const { collectionId, postId } = data;
    const [list, permissions] = await Promise.all([
      loadCollectionDestination(client, getRequest(), env as Partial<SessionEnv>, collectionId, 'private').catch(
        () => null,
      ),
      readCollectionViewerActions(client, collectionId, credential),
    ]);
    if (
      !list ||
      list.title !== data.reviewedTitle ||
      !admitsCollectionOperation(permissions, 'collection:update', 'collection_member.create')
    )
      return { state: 'list' } as const;
    const post = await postPoint(client, signal, postId, { view: 'card' }).catch(() => null);
    if (post?.kind !== 'recommendation' || post.revisionId !== data.revisionId) return { state: 'source' } as const;

    // Ordinary Post placements guard the audience inside the native write. If-Match on add
    // applies to exact Subject destinations only. A retry keeps the original end and key.
    const result = await client.collections({ collectionId }).members.post(
      {
        target: { family: 'post', id: postId },
        expectedVisibility: 'private',
        ...(data.position === 'first' ? { after: null } : {}),
      },
      { headers: kernelHeaders(credential, data.key), fetch: { signal, cache: 'no-store', redirect: 'manual' } },
    );
    const problem = result.error?.value;
    if (isRecord(problem) && (problem.effect_status === 'unknown' || problem.effect_status === 'applied'))
      return { state: 'unknown' } as const;
    const member = result.data?.member;
    const receipt = fromKernel(
      result,
      result.status === 201 && routedId(member?.id) && member?.target?.family === 'post' && member.target.id === postId
        ? member.id
        : '',
    );
    if (receipt.ok) return { state: 'placed', memberId: receipt.id } as const;
    if (receipt.reason === 'unavailable') return { state: 'unknown' } as const;
    if (receipt.reason === 'forbidden' || receipt.reason === 'invalid' || receipt.reason === 'closed')
      return { state: 'source' } as const;
    return { state: receipt.reason === 'full' ? 'full' : 'list' } as const;
  });
