import { documentTextWithoutSpoilers } from '@rezics/document';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { withWritableNoticeRoute } from './notices.ts';
import {
  ContentNotFoundError,
  readPost,
  type ContentReadDependencies,
  type PostEntry,
  type RetainContentRead,
} from './reads.ts';
import {
  assessPublicationSignal,
  createPublicationClassifier,
  readPublicationClassifierConfig,
  type PublicationAssessment,
  type PublicationAssessmentSignal,
} from './publication-assessment.ts';
import claim from './publication-assessment-claim.sql';
import currentLease from './publication-assessment-current.sql';
import pending from './publication-assessment-due.sql';
import settle from './publication-assessment-settle.sql';

const SOURCE_DEADLINE_MS = 3_000;
const DISCLOSURE_DEADLINE_MS = 12_000;
const first = {
  through: 'infinity',
  due_at: '-infinity',
  route: -1,
  board_id: '00000000-0000-0000-0000-000000000000',
  signal_id: '00000000-0000-0000-0000-000000000000',
};

function validSignal(route: number, signal: PublicationAssessmentSignal) {
  const postRoute = routeOf(signal.postId);
  return (
    routeOf(signal.boardId) === route &&
    routeOf(signal.id) !== null &&
    postRoute !== null &&
    routeOf(signal.revisionId) === postRoute &&
    routeOf(signal.threadId) === postRoute
  );
}

function selectedPublicBody(signal: PublicationAssessmentSignal, value: PostEntry | null) {
  return value?.availability === 'available' &&
    value.visibility === 'published' &&
    value.boardId === signal.boardId &&
    value.id === signal.postId &&
    value.threadId === signal.threadId &&
    value.revisionId === signal.revisionId
    ? value.body
    : null;
}

function isConcealed(error: unknown) {
  return error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found');
}

export function registerPublicationAssessmentWork(
  context: WorkContext,
  fetch: (request: Request) => Promise<Response>,
  access: Access,
  now: () => number,
): boolean {
  let config: ReturnType<typeof readPublicationClassifierConfig>;
  try {
    config = readPublicationClassifierConfig(context.env);
  } catch {
    console.warn('Content moderation classifier disabled: invalid configuration');
    return false;
  }
  if (!config) return false;
  const { pool, clock } = context;
  const dependencies: ContentReadDependencies = {
    pool,
    access,
    clock,
    deadlineNow: now,
    tokens: readMembershipWorkConfig(context.env).referenceKeys,
  };
  const classifier = createPublicationClassifier(config, fetch);
  const { model } = config;
  let after = first;

  async function page(): Promise<boolean> {
    const due = await withBoundedReadConnection(pool, now() + SOURCE_DEADLINE_MS, (client) =>
      pending.run(client, after),
    );
    if (!due) {
      after = first;
      return false;
    }
    if (!due.due_at || !due.through) throw new Error('Missing publication assessment cursor');
    // A pass has a fixed upper bound. Skip unavailable homes until the next pass.
    const { route, board_id, signal_id, due_at, through } = due;
    after = { route, board_id, signal_id, due_at, through };
    if (!due.writable) return true;
    const key = { route, board_id, signal_id };
    const owned = await withWritableNoticeRoute(
      pool,
      route,
      (client) => nativeSourceQuery(client, claim, { ...key, due_at, as_of: clock().toISOString() }),
      now() + SOURCE_DEADLINE_MS,
    );
    if (!owned?.lease) return true;
    const { post_id, thread_id, revision_id, assessment_attempt, lease } = owned;
    const claimKey = { ...key, post_id, thread_id, revision_id, assessment_attempt, lease };
    const signal = { id: signal_id, boardId: board_id, postId: post_id, threadId: thread_id, revisionId: revision_id };
    let retained: Parameters<RetainContentRead<PostEntry>>[0] | undefined;
    let result: PublicationAssessment | null = null;
    let retry = false;
    try {
      if (validSignal(route, signal)) {
        await assessPublicationSignal(
          {
            model,
            clock,
            async classify(input) {
              // Disclosure can outlast a lease. Recheck before text leaves Content.
              const current = await withWritableNoticeRoute(
                pool,
                route,
                (client) => nativeSourceQuery(client, currentLease, { ...claimKey, as_of: clock().toISOString() }),
                now() + SOURCE_DEADLINE_MS,
              );
              return current ? classifier(input) : null;
            },
            async readText(ref) {
              try {
                const { value } = await readPost(
                  dependencies,
                  ref.threadId,
                  ref.postId,
                  {
                    actor: { kind: 'anonymous' },
                    deadline: now() + DISCLOSURE_DEADLINE_MS,
                  },
                  undefined,
                  (current) => {
                    retained = current;
                  },
                );
                const body = selectedPublicBody(ref, value);
                return body ? documentTextWithoutSpoilers(body) : null;
              } catch (error) {
                if (!isConcealed(error)) throw error;
                return null;
              }
            },
            async stillCurrent(ref) {
              try {
                return retained !== undefined && selectedPublicBody(ref, (await retained()).value) !== null;
              } catch (error) {
                if (!isConcealed(error)) throw error;
                return false;
              }
            },
            async save(_ref, assessment) {
              result = assessment;
            },
          },
          signal,
        );
      }
    } catch {
      retry = true;
    }
    await withWritableNoticeRoute(
      pool,
      route,
      (client) =>
        nativeSourceQuery(client, settle, {
          ...claimKey,
          as_of: clock().toISOString(),
          assessment: result === null ? null : jsonParameter(result),
          retry,
        }),
      now() + SOURCE_DEADLINE_MS,
    );
    return true;
  }

  context.addService(() =>
    startPageService(
      pool,
      { consumer: 'content_publication_assessment', activeMs: 0, idleMs: 500, retryMs: 1_000 },
      page,
    ),
  );
  return true;
}
