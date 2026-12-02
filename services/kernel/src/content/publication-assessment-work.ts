import { DBOS } from '@dbos-inc/dbos-sdk';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { WORK_APPLICATION } from '../work/client.ts';
import type { WorkContext } from '../work/registry.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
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
  type PublicationAssessmentSignal,
} from './publication-assessment.ts';

const WORKFLOW = 'content.moderation.assess-publication';
const SOURCE_DEADLINE_MS = 3_000;
const DISCLOSURE_DEADLINE_MS = 12_000;
const MAX_AGE_MS = 24 * 60 * 60 * 1_000;

function operands(signal: PublicationAssessmentSignal) {
  const route = routeOf(signal.boardId);
  const postRoute = routeOf(signal.postId);
  if (
    route === null ||
    routeOf(signal.id) === null ||
    postRoute === null ||
    routeOf(signal.revisionId) !== postRoute ||
    routeOf(signal.threadId) !== postRoute
  )
    return null;
  return [route, signal.boardId, signal.id, signal.postId, signal.threadId, signal.revisionId] as const;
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
): ((signal: PublicationAssessmentSignal) => Promise<void>) | undefined {
  let config: ReturnType<typeof readPublicationClassifierConfig> = null;
  try {
    config = readPublicationClassifierConfig(context.env);
  } catch {
    console.warn('Content moderation classifier disabled: invalid configuration');
  }
  const { pool, clock } = context;
  const dependencies: ContentReadDependencies | null = config && {
    pool,
    access,
    clock,
    deadlineNow: now,
    tokens: readMembershipWorkConfig(context.env).referenceKeys,
  };
  const classifier = config && createPublicationClassifier(config, fetch);
  const model = config?.model;
  const step = DBOS.registerStep(
    async (signal: PublicationAssessmentSignal) => {
      if (!classifier || !dependencies || !model) return;
      const key = operands(signal);
      if (!key) return;
      const ageCutoff = new Date(clock().getTime() - MAX_AGE_MS);
      const [route] = key;
      const { value: pending } = await moderationReadSnapshot(
        pool,
        route,
        now() + SOURCE_DEADLINE_MS,
        async (client) => {
          const exists = await client.query(
            `SELECT 1 FROM content.publication_frequency_signal
           WHERE route=$1 AND board_id=$2 AND signal_id=$3 AND post_id=$4 AND thread_id=$5 AND revision_id=$6
             AND detected_at >= $7 AND assessment IS NULL`,
            [...key, ageCutoff],
          );
          return exists.rowCount === 1;
        },
      );
      if (!pending) return;

      let retained: Parameters<RetainContentRead<PostEntry>>[0] | undefined;
      await assessPublicationSignal(
        {
          classify: classifier,
          model,
          clock,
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
            await withWritableNoticeRoute(
              pool,
              route,
              async (client) => {
                await client.query(
                  `UPDATE content.publication_frequency_signal SET assessment=$8::jsonb
                 WHERE route=$1 AND board_id=$2 AND signal_id=$3 AND post_id=$4 AND thread_id=$5 AND revision_id=$6
                   AND detected_at >= $7 AND assessment IS NULL`,
                  [...key, new Date(clock().getTime() - MAX_AGE_MS), JSON.stringify(assessment)],
                );
              },
              now() + SOURCE_DEADLINE_MS,
            );
          },
        },
        signal,
      );
    },
    {
      name: `${WORKFLOW}.classify`,
      retriesAllowed: true,
      intervalSeconds: 5,
      backoffRate: 2,
      maxAttempts: 3,
    },
  );
  DBOS.registerWorkflow((signal: PublicationAssessmentSignal) => step(signal), { name: WORKFLOW });
  if (!config) return undefined;
  return async (signal) => {
    if (!operands(signal)) return;
    const { id, boardId, postId, threadId, revisionId } = signal;
    await context.client.enqueue(
      {
        applicationName: WORK_APPLICATION,
        workflowName: WORKFLOW,
        workflowID: `${WORKFLOW}:${id}`,
        workflowIDReusePolicy: 'return-existing',
        queueName: 'moderation-assessment',
      },
      { id, boardId, postId, threadId, revisionId },
    );
  };
}
