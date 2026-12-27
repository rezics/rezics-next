import {
  isPlatformClosedError,
  type DiscussionAssignmentInput,
  type DiscussionClassificationsPage,
  type DiscussionClassificationsQuery,
  type KernelClient,
} from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { problemCode } from '../../kernel/problem-code';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { discussionOpening, fields, id, revision, subjects, target } from './discussion-policy-schema';
import { discussionStarters, type DiscussionStarters } from './discussion-starters';
import { directoryPosition } from './linked-subject-address';
import { validChoiceIds, validManagedQuery } from './managed-address';

const cursor = v.pipe(v.string(), v.regex(directoryPosition));
const choices = v.pipe(
  v.array(id),
  v.maxLength(32),
  v.check((ids) => new Set(ids).size === ids.length),
);
const selection = v.strictObject({
  ...target.entries,
  locale: v.pipe(v.string(), v.minLength(2), v.maxLength(64)),
  threadId: v.exactOptional(id),
  query: v.exactOptional(v.pipe(v.string(), v.check(validManagedQuery))),
  filters: v.exactOptional(v.pipe(v.string(), v.maxLength(1183), v.check(validChoiceIds))),
  emptyFieldId: v.exactOptional(id),
  subjectId: v.exactOptional(id),
  match: v.exactOptional(v.literal('any')),
  descendants: v.exactOptional(v.literal('yes')),
  sort: v.exactOptional(v.picklist(['newest', 'oldest'])),
  questionsOnly: v.exactOptional(v.literal('yes')),
  answerStatus: v.exactOptional(v.picklist(['accepted', 'no-accepted-answer'])),
  cursor: v.exactOptional(cursor),
});
const requestSelection = v.pipe(
  selection,
  v.check(({ threadId, query }) => !threadId || !query),
);
const entry = { id, boardId: id, title: v.nullable(v.pipe(v.string(), v.maxLength(1024))), choices };
const response = v.strictObject({
  realmId: id,
  canManage: v.boolean(),
  supportsAnswerStatus: v.boolean(),
  policyRevision: revision,
  fields,
  subjects,
  coverage: v.picklist(['current', 'incomplete']),
  thread: v.nullable(
    v.strictObject({
      ...entry,
      revision,
      openingRevisionId: id,
      canClassify: v.boolean(),
      approvable: v.pipe(v.array(id), v.maxLength(64)),
    }),
  ),
  discussions: v.pipe(v.array(v.strictObject({ ...entry, ...discussionOpening })), v.maxLength(12)),
  nextCursor: v.nullable(cursor),
});
const decision = v.strictObject({
  ...target.entries,
  threadId: id,
  key: id,
  asManager: v.boolean(),
  policyRevision: revision,
  revision,
  openingRevisionId: id,
  choices,
});

export type DiscussionDecision = v.InferOutput<typeof decision>;
type Changed = { kind: 'saved'; revision: number } | { kind: 'conflict' | 'invalid' | 'unknown' | 'denied' };
type ReadFailure = { kind: 'stale' | 'unavailable' } | { kind: 'denied'; refreshExposure?: true };
type Ready = { kind: 'ready'; page: DiscussionClassificationsPage };
type Read = (Ready & DiscussionStarters) | ReadFailure;

function matches(page: DiscussionClassificationsPage, realmId: string, query: DiscussionClassificationsQuery) {
  if (!v.is(response, page) || page.realmId !== realmId || page.thread?.id !== query.threadId) return false;
  if (query.threadId && (page.discussions.length || page.nextCursor)) return false;
  if (query.answerStatus && !page.supportsAnswerStatus) return false;
  if (query.questionsOnly && page.discussions.some((row) => !row.question)) return false;
  if (page.nextCursor === query.cursor) return false;
  const visible = new Set(page.subjects.map((item) => item.id));
  if (visible.size !== page.subjects.length || (query.subjectId && !visible.has(query.subjectId))) return false;
  const values = new Set<string>();
  for (const field of page.fields) {
    for (const option of field.options) {
      if (values.has(option.id) || (option.subjectId && (!visible.has(option.subjectId) || option.label))) return false;
      if (option.label || option.subjectId) values.add(option.id);
    }
  }
  if (
    query.filters?.split(',').some((key) => !values.has(key)) ||
    (query.emptyFieldId && !page.fields.some((field) => field.id === query.emptyFieldId))
  )
    return false;
  const discussions = page.thread ? [page.thread] : page.discussions;
  return (
    new Set(discussions.map((row) => row.id)).size === discussions.length &&
    discussions.every((row) => row.choices.every((key) => values.has(key)))
  );
}

async function forViewer(request: Request, subject: string, locale?: string) {
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  const credential = viewerCredential(request);
  return credential && sessionSubject(request) === subject ? kernelClient(locale, credential) : null;
}

export const readManagedClassifications = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(requestSelection, input))
  .handler(async ({ data }): Promise<Read> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { realmId, subject, locale, ...query } = data;
    const request = getRequest();
    try {
      const result = await readWithin(
        async (signal): Promise<(Ready & { client: KernelClient }) | ReadFailure> => {
          const client = await forViewer(request, subject, locale);
          if (!client) return { kind: 'denied', refreshExposure: true };
          signal.throwIfAborted();
          const result = await client.realms({ realmId }).discussionClassifications.get({
            query,
            fetch: { cache: 'no-store', redirect: 'manual', signal },
          });
          if (result.status === 401 || result.status === 403) return { kind: 'denied', refreshExposure: true };
          if (result.status === 404) return { kind: 'denied' };
          if (
            result.status === 400 &&
            (query.cursor ||
              query.query ||
              query.answerStatus ||
              query.subjectId ||
              query.emptyFieldId ||
              query.filters ||
              problemCode(result.error) === 'invalid_cursor')
          )
            return { kind: 'stale' };
          if (result.status !== 200 || result.error || !result.data || !matches(result.data, realmId, query))
            return { kind: 'unavailable' };
          return { kind: 'ready', page: result.data, client };
        },
        request.signal,
        2500,
      );
      if (result.kind !== 'ready') return result;
      const starters = await discussionStarters(result.client, result.page.discussions, request.signal);
      return { kind: 'ready', page: result.page, ...starters };
    } catch (error) {
      return isPlatformClosedError(error) ? { kind: 'denied', refreshExposure: true } : { kind: 'unavailable' };
    }
  });

export const setDiscussionClassification = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(decision, input))
  .handler(async ({ data }): Promise<Changed> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { subject, realmId, threadId, key, ...input } = data;
    try {
      const client = await forViewer(getRequest(), subject);
      if (!client) return { kind: 'denied' };
      const body: DiscussionAssignmentInput = input;
      const result = await client
        .realms({ realmId })
        .discussionClassifications({ threadId })
        .put(body, {
          headers: { 'idempotency-key': JSON.stringify(key) },
        });
      if (result.status === 401 || result.status === 403 || result.status === 404) return { kind: 'denied' };
      if (result.status === 409) return { kind: 'conflict' };
      if (result.status === 400 || result.status === 422) return { kind: 'invalid' };
      if (
        result.status !== 200 ||
        result.error ||
        !result.data ||
        !v.is(revision, result.data.revision) ||
        result.data.revision < input.revision
      )
        return { kind: 'unknown' };
      return { kind: 'saved', revision: result.data.revision };
    } catch (error) {
      return { kind: isPlatformClosedError(error) ? 'denied' : 'unknown' };
    }
  });
