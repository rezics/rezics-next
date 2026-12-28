import { benchmarkPrompt } from '@rezics/document/benchmark-tasks';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { BenchmarkTarget } from '@rezics/document/benchmark-tasks';
import { createSponsoredBenchmarkRunner } from '../../benchmarks/provider.ts';
import { jsonParameter } from '../../database/json.ts';
import { routeOf } from '../../route/route.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import type { WorkContext } from '../../work/registry.ts';
import { isActiveKnowledgeAccount } from '../access-port.ts';
import { withWritableNoticeRoute } from '../notices.ts';
import type { Sources } from '../benchmark-shared/disclosure.ts';
import { query } from '../benchmark-shared/model.ts';
import { verify } from './disclosure.ts';
import { sponsorship, type Leg } from './sponsorship.ts';
import { compact, evaluate, pair, type Info, type Task, type Result, type Run } from './model.ts';
import waiting from './waiting.sql';
import claim from './claim.sql';
import settle from './settle.sql';

type Ref = { id: string; version_id: string; route: number };
type Job = { state: string; author_id: string; owner_id: string; payload: Run; info: Info; task: Task };
function measurement<T extends { inputTokens: number | null; outputTokens: number | null }>(input: T) {
  const { inputTokens, outputTokens, ...other } = input;
  return {
    ...other,
    ...(inputTokens !== null ? { inputTokens } : {}),
    ...(outputTokens !== null ? { outputTokens } : {}),
  };
}
async function execute(pool: Sources['pool'], ref: Ref, job: Job, signal: AbortSignal): Promise<Result> {
  const { author_id: accountId, payload, info, task } = job;
  const claimedJob = { ...ref, author_id: accountId, owner_id: job.owner_id };
  const runner = (leg: Leg) => createSponsoredBenchmarkRunner(sponsorship(pool, claimedJob, leg));
  const prompt = benchmarkPrompt(info, task);
  const run = async (leg: 'target' | 'opponent', model: BenchmarkTarget) => ({
    ...measurement(
      await runner(leg).runBenchmarkModel({ ...model, accountId, prompt, outputType: info.outputType, signal }),
    ),
    releaseId: model.releaseId,
    origin: 'platform' as const,
  });
  const left = await run('target', payload.target);
  if (payload.opponent) return { ...pair(left, await run('opponent', payload.opponent)), blind: !!payload.blind };
  if (info.mode === 'rubric') {
    const judge = await runner('judge').judgeBenchmarkOutput({
      ...info.judge!,
      accountId,
      prompt,
      output: left.output,
      rubric: info.rubric!,
      signal,
    });
    return { left, score: judge.score, judge: { ...measurement(judge), releaseId: info.judge!.releaseId } };
  }
  return evaluate(info, task, left);
}

async function processJob(deps: Sources, ref: Ref) {
  const key = { id: ref.id, version: ref.version_id, route: ref.route };
  // Claim before any network traffic. A stalled claim may be marked failed, never automatically billed twice.
  const job = await withWritableNoticeRoute(
    deps.pool,
    ref.route,
    async (db) => (await query<Job>(db)(claim, key)).rows[0],
    Date.now() + 5000,
  );
  if (!job || job.state !== 'running') return;
  let result: Result | null = null;
  try {
    const { target, opponent } = job.payload;
    const active = await withReadTransaction(
      deps.pool,
      async (db) =>
        (await isActiveKnowledgeAccount(db, ref.route, job.owner_id)) &&
        (await isActiveKnowledgeAccount(db, routeOf(job.author_id)!, job.author_id)),
      Date.now() + 5000,
    );
    if (active) {
      await verify(
        deps,
        job.info,
        [job.task],
        [target.releaseId, ...(opponent ? [opponent.releaseId] : [])],
        Date.now() + 5000,
      );
      result = await execute(deps.pool, ref, job, AbortSignal.timeout(65000));
    }
  } catch {
    // Never persist upstream errors, request contents or rejected outputs.
  }
  await withWritableNoticeRoute(
    deps.pool,
    ref.route,
    (db) =>
      query<Record<string, unknown>>(db)(settle, {
        ...key,
        state: result ? 'ready' : 'failed',
        payload: jsonParameter(result ?? {}),
        summary: jsonParameter(result ? compact(result) : {}),
      }),
    Date.now() + 5000,
  );
}

export async function registerBenchmarkWork(context: WorkContext, access: Sources['access']) {
  const name = 'content.benchmark.execute';
  const process = DBOS.registerStep(
    async () => {
      const { pool } = context;
      const pending = await withReadTransaction(pool, (db) => query<Ref>(db)(waiting, {}), Date.now() + 5000);
      for (let i = 0; i < pending.rows.length; i += 2)
        await Promise.all(pending.rows.slice(i, i + 2).map((ref) => processJob({ pool, access }, ref)));
    },
    { name: name + '.page' },
  );
  DBOS.registerWorkflow(async (_scheduledAt: Date) => process(), { name });
  await context.client.applySchedules([
    {
      scheduleName: name + '.every-minute',
      workflowName: name,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
