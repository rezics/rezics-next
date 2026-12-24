import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { isPublicationScopeId } from './publication-scope';

const id = v.pipe(v.string(), v.check(isPublicationScopeId));
const scope = { subjectId: id, placeId: id };
const article = v.nullable(v.strictObject({ postId: id, revisionId: id }));
const selection = v.strictObject({
  ...scope,
  article,
  management: v.optional(v.strictObject({ selectionId: v.nullable(id), canClear: v.boolean() })),
});
export type SummarySelection = v.InferOutput<typeof selection>;
const read = v.strictObject({
  ...scope,
  viewerId: v.nullable(id),
  previewPostId: v.optional(id),
  openingThreadId: v.optional(id),
});
const write = v.strictObject({
  ...scope,
  viewerId: id,
  article,
  expectedSelectionId: v.nullable(id),
  idempotencyKey: v.pipe(v.string(), v.uuid()),
});
export type SummaryChange = v.InferOutput<typeof write>;

async function resource({ subjectId, placeId, viewerId }: v.InferOutput<typeof read>) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  let authorization: string | undefined;
  if (viewerId) {
    if (await prepareSession(request, env as Partial<SessionEnv>)) return;
    const credential = viewerCredential(request);
    if (!credential || sessionSubject(request) !== viewerId) return;
    authorization = credential;
  }
  const client = kernelClient(undefined, authorization);
  return { client, endpoint: client['publication-places']({ placeId })['review-summaries']({ subjectId }) };
}

export const readReviewSummary = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(read, input))
  .handler(async ({ data }): Promise<SummarySelection | null> => {
    const target = await resource(data);
    if (!target) return null;
    const fetch = { cache: 'no-store', redirect: 'manual', signal: getRequest().signal } as const;
    let previewPostId = data.previewPostId;
    if (data.openingThreadId) {
      if (previewPostId || !data.viewerId) return null;
      const opened = await target.client.threads({ id: data.openingThreadId }).get({ fetch });
      if (opened.error || !opened.data) return null;
      const thread = opened.data.thread;
      if (
        thread.id !== data.openingThreadId ||
        thread.placeId !== data.placeId ||
        !isPublicationScopeId(thread.firstPost.id)
      )
        return null;
      previewPostId = thread.firstPost.id;
    }
    const result = await target.endpoint.get({ query: previewPostId ? { previewPostId } : {}, fetch });
    if (result.status !== 200) return null;
    const parsed = v.safeParse(selection, result.data);
    if (!parsed.success) return null;
    const value = parsed.output;
    if (
      value.placeId !== data.placeId ||
      value.subjectId !== data.subjectId ||
      (value.management && !data.viewerId) ||
      (previewPostId && (!value.management || value.article?.postId !== previewPostId))
    )
      return null;
    return value;
  });

export const changeReviewSummary = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(write, input))
  .handler(async ({ data }) => {
    const endpoint = (await resource(data))?.endpoint;
    if (!endpoint) return 'denied' as const;
    const result = await endpoint.put(
      { expectedSelectionId: data.expectedSelectionId, article: data.article },
      {
        headers: { 'idempotency-key': JSON.stringify(data.idempotencyKey) },
        fetch: { cache: 'no-store', redirect: 'manual', signal: getRequest().signal },
      },
    );
    if (result.status === 204) return 'changed' as const;
    if (result.status === 401 || result.status === 403 || result.status === 404) return 'denied' as const;
    if (result.status === 412) return 'stale' as const;
    return 'unknown' as const;
  });
