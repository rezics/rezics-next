import { isCollectionTarget } from '@rezics/operations/resource';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import { requestCsrfToken, sessionSubject } from '../../../session/request';
import type { GuideReview } from './collection-guide-review';
import { collectionMemberOf } from '../../reads';
import { writeSession } from '../collection-records';
import {
  captureLibraryEntryRestoreCredential,
  isLibraryEntryRestoreCredential,
  originalEntryRestoreCredential,
} from '../../entry-restore-credential';
import {
  COLLECTION_PRIVATE_COPY_LIMIT,
  COLLECTION_PRIVATE_COPY_REVISION_MAX,
  collectionCopyDigest,
  collectionCopyId,
  type CollectionCopyFailure,
  type CollectionCopyPreview,
  type CollectionCopyResult,
} from './collection-private-copy';
import { collectionTextIssue } from './collection-text-input';

const sessionEnv = () => env as Partial<SessionEnv>;
const id = v.pipe(v.string(), v.regex(collectionCopyId));
const operands = {
  viewer: id,
  sourceCollectionId: id,
  sourceRevision: v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(COLLECTION_PRIVATE_COPY_REVISION_MAX)),
  memberIds: v.pipe(
    v.array(id),
    v.minLength(1),
    v.maxLength(COLLECTION_PRIVATE_COPY_LIMIT),
    v.check((ids) => new Set(ids).size === ids.length),
  ),
};
const previewInput = v.strictObject(operands);
const createInput = v.strictObject({
  ...operands,
  title: v.pipe(
    v.string(),
    v.check((title) => !!title.trim() && collectionTextIssue('title', title) === null),
  ),
  notes: v.optional(
    v.pipe(
      v.array(
        v.strictObject({
          memberId: id,
          note: v.pipe(
            v.string(),
            v.check((value) => collectionTextIssue('note', value) === null),
          ),
        }),
      ),
      v.minLength(1),
      v.maxLength(COLLECTION_PRIVATE_COPY_LIMIT),
    ),
  ),
  previewSha256: v.pipe(v.string(), v.regex(collectionCopyDigest)),
  credential: v.pipe(v.string(), v.check<string>(isLibraryEntryRestoreCredential)),
  idempotencyKey: id,
});

async function admittedBrowser(request: Request, viewer: string) {
  if (request.headers.has('authorization')) return { state: 'forbidden' } as const;
  const session = await writeSession(request, sessionEnv());
  if (!('authorization' in session))
    return { state: session.reason === 'unavailable' ? 'unavailable' : 'forbidden' } as const;
  const csrfToken = requestCsrfToken(request);
  if (!csrfToken || csrfToken !== request.headers.get('x-csrf-token') || sessionSubject(request) !== viewer)
    return { state: 'forbidden' } as const;
  return { state: 'ready', authorization: session.authorization } as const;
}

function failure(status: number | undefined): CollectionCopyFailure {
  if (status === 401 || status === 403) return { state: 'forbidden' };
  if (status === 404 || status === 409 || status === 410 || status === 412) return { state: 'changed' };
  if (status === 400 || status === 413 || status === 422) return { state: 'invalid' };
  return { state: 'unavailable' };
}

type PreviewResult = { state: 'ready'; preview: CollectionCopyPreview; credential: string } | CollectionCopyFailure;

export const previewCollectionPrivateCopy = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(previewInput, input))
  .handler(async ({ data }): Promise<PreviewResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const actor = await admittedBrowser(request, data.viewer);
    if (actor.state !== 'ready') return actor;
    try {
      const result = await kernelClient()
        .collections({ collectionId: data.sourceCollectionId })
        ['copy-preview'].post(
          { sourceRevision: data.sourceRevision, memberIds: data.memberIds },
          { headers: { authorization: actor.authorization }, fetch: { cache: 'no-store', redirect: 'manual' } },
        );
      if (result.status !== 200 || result.error || !result.data) return failure(result.status);
      const { source, members, previewSha256 } = result.data;
      if (
        source.id !== data.sourceCollectionId ||
        source.revision !== data.sourceRevision ||
        !collectionCopyDigest.test(previewSha256) ||
        members.length !== data.memberIds.length ||
        new Set(members.map((member) => member.id)).size !== members.length ||
        members.some(({ id, target }) => !data.memberIds.includes(id) || !isCollectionTarget(target))
      )
        return { state: 'changed' };

      const credential = await captureLibraryEntryRestoreCredential(request, sessionEnv());
      if (!credential) return { state: 'forbidden' };
      return {
        state: 'ready',
        preview: {
          source: { id: source.id, revision: source.revision, title: source.title },
          members: members.map(({ id, target, destination }) => ({
            id,
            target,
            ...(destination ? { destination } : {}),
          })),
          previewSha256,
        },
        credential,
      };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const createCollectionPrivateCopy = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(createInput, input))
  .handler(async ({ data }): Promise<CollectionCopyResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const actor = await admittedBrowser(request, data.viewer);
    if (actor.state !== 'ready') return actor;
    // Keep the sealed bearer and receipt address from the reviewed visit, even when the source is withdrawn.
    const authorization = await originalEntryRestoreCredential(request, sessionEnv(), data.credential).catch(
      () => null,
    );
    if (!authorization) return { state: 'forbidden' };
    const body = {
      title: data.title,
      visibility: 'private' as const,
      copy: {
        sourceCollectionId: data.sourceCollectionId,
        sourceRevision: data.sourceRevision,
        memberIds: data.memberIds,
        previewSha256: data.previewSha256,
        ...(data.notes ? { notes: data.notes } : {}),
      },
    };
    try {
      const result = await kernelClient(undefined, authorization).collections.post(body, {
        headers: { 'idempotency-key': JSON.stringify(data.idempotencyKey) },
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
      if (result.status !== 201 || result.error || !result.data) return failure(result.status);
      const collection = result.data.collection;
      if (
        !collectionCopyId.test(collection.id) ||
        collection.id === data.sourceCollectionId ||
        collection.visibility !== 'private'
      )
        return { state: 'unavailable' };

      return { state: 'created', id: collection.id };
    } catch {
      return { state: 'unavailable' };
    }
  });

export const readGuideReview = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        viewer: id,
        planId: id,
        sourceCollectionId: id,
        cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
      }),
      input,
    ),
  )
  .handler(async ({ data }): Promise<{ state: 'ready'; page: GuideReview } | CollectionCopyFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const actor = await admittedBrowser(getRequest(), data.viewer);
    if (actor.state !== 'ready') return actor;
    try {
      const result = await kernelClient()
        .collections({ collectionId: data.planId })
        .get({
          query: { reviewCopy: true, ...(data.cursor ? { reviewCursor: data.cursor } : {}) },
          headers: { authorization: actor.authorization },
          fetch: { cache: 'no-store', redirect: 'manual' },
        });
      if (result.status !== 200 || result.error || !result.data) return failure(result.status);
      const plan = result.data.collection;
      if (
        plan.id !== data.planId ||
        plan.curatorAccountId !== data.viewer ||
        plan.visibility !== 'private' ||
        !('copiedFrom' in plan) ||
        plan.copiedFrom?.id !== data.sourceCollectionId ||
        !plan.copiedFrom.canReview ||
        !plan.copiedFrom.review
      )
        return { state: 'changed' };
      const { currentRevision, copiedRevision, readings, others, next } = plan.copiedFrom.review;
      const selected = readings.map(({ current, personalNote, noteChanged, destinationChanged, inPlan, position }) => ({
        current: current ? collectionMemberOf(current) : null,
        personalNote,
        noteChanged,
        destinationChanged,
        inPlan,
        position,
      }));
      const extra = others.map(collectionMemberOf);
      const all = [...selected.flatMap((item) => (item.current ? [item.current] : [])), ...extra];
      if (
        !readings.length ||
        readings.length > COLLECTION_PRIVATE_COPY_LIMIT ||
        others.length > COLLECTION_PRIVATE_COPY_LIMIT ||
        new Set(all.map((row) => row.id)).size !== all.length ||
        all.some((row) => !collectionCopyId.test(row.id) || (!row.subject && !row.resource))
      )
        return { state: 'unavailable' };
      return {
        state: 'ready',
        page: {
          sourceTitle: plan.copiedFrom.title,
          planRevision: plan.revision,
          currentRevision,
          copiedRevision,
          readings: selected,
          others: extra,
          next,
        },
      };
    } catch {
      return { state: 'unavailable' };
    }
  });
