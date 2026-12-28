import { testRouteKey } from '../../support/test-kernel.ts';
import { readTestRealmSubjectIdentityMappings } from '../realm-identity-reader.ts';
import { randomUUID } from 'node:crypto';
import type { KernelClock } from '../../../src/clock.ts';
import { configureReceiptKeys, readReceiptKeyRing } from '../../../src/command/receipt-key.ts';
import { workerTestEnv } from '../../support/worker-env.ts';

type WorkerMessage = { id: string; ok: boolean; error?: string };
type WorkerRequest = {
  id: string;
  command: string;
  consumer: string;
  partitions: number[];
  at: string;
  traceProgress?: boolean;
};
type Waiter = { matches(line: string): boolean; resolve(line: string): void; reject(error: Error): void };
const PROGRESS_PREFIX = 'NOTIFICATION_EFFECT_PROGRESS ';

/** Keep the production DBOS effect boundary in its own process: the native
 * Auth fixture already owns DBOS in the test process. */
export async function createNotificationEffectHost(
  databaseUrl: string,
  clock: KernelClock,
): Promise<{
  deliver(consumer: string, partitions: readonly number[], traceProgress?: boolean): Promise<void>;
  close(): Promise<void>;
}> {
  const child = Bun.spawn([process.execPath, import.meta.filename], {
    env: {
      ...process.env,
      ...workerTestEnv(),
      NOTIFICATION_EFFECT_DATABASE_URL: databaseUrl,
      NOTIFICATION_EFFECT_EXECUTOR: `notification-${randomUUID()}`,
      NOTIFICATION_EFFECT_WORKER: '1',
    },
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });

  let output = '';
  let errorOutput = '';
  let pending = '';
  const lines: string[] = [];
  const waiters: Waiter[] = [];
  const accept = (line: string) => {
    output += `${line}\n`;
    if (line.startsWith(PROGRESS_PREFIX)) {
      process.stderr.write(`${line}\n`);
      return;
    }
    const index = waiters.findIndex((waiter) => waiter.matches(line));
    if (index >= 0) waiters.splice(index, 1)[0]!.resolve(line);
    else lines.push(line);
  };
  const stdoutTask = (async () => {
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      pending += decoder.decode(result.value, { stream: true });
      const split = pending.split('\n');
      pending = split.pop() ?? '';
      for (const line of split) accept(line.replace(/\r$/, ''));
    }
  })();
  const stderrTask = (async () => {
    const reader = child.stderr.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      errorOutput += decoder.decode(result.value, { stream: true });
    }
  })();

  const waitForLine = async (matches: (line: string) => boolean, timeoutMs: number): Promise<string> => {
    const cached = lines.findIndex(matches);
    if (cached >= 0) return lines.splice(cached, 1)[0]!;
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = { matches, resolve, reject };
      waiters.push(waiter);
      const timer = setTimeout(() => {
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
        reject(new Error(`Timed out waiting for notification effect host; stdout=${output}; stderr=${errorOutput}`));
      }, timeoutMs);
      const originalResolve = waiter.resolve;
      const originalReject = waiter.reject;
      waiter.resolve = (line) => {
        clearTimeout(timer);
        originalResolve(line);
      };
      waiter.reject = (error) => {
        clearTimeout(timer);
        originalReject(error);
      };
      void child.exited.then(async (status) => {
        await stdoutTask;
        const index = waiters.indexOf(waiter);
        if (index >= 0) {
          waiters.splice(index, 1);
          waiter.reject(
            new Error(`Notification effect host exited ${status}; stdout=${output}; stderr=${errorOutput}`),
          );
        }
      });
    });
  };

  const waitForExit = async (timeoutMs: number): Promise<number> => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out stopping notification effect host; stdout=${output}; stderr=${errorOutput}`)),
        timeoutMs,
      );
      void child.exited.then((status) => {
        clearTimeout(timer);
        resolve(status);
      });
    });
  };

  try {
    await waitForLine((line) => line === 'NOTIFICATION_EFFECT_READY', 120_000);
  } catch (error) {
    child.kill('SIGKILL');
    await child.exited;
    await Promise.allSettled([stdoutTask, stderrTask]);
    throw error;
  }

  let closed = false;
  let nextId = 0;
  return {
    async deliver(consumer, partitions, traceProgress) {
      if (closed) throw new Error('Notification effect host is closed');
      const id = `${++nextId}`;
      child.stdin.write(
        `${JSON.stringify({ id, command: 'deliver', consumer, partitions, at: clock().toISOString(), traceProgress })}\n`,
      );
      child.stdin.flush();
      const line = await waitForLine((item) => item.startsWith(`NOTIFICATION_EFFECT_RESULT ${id} `), 300_000);
      const result = JSON.parse(line.slice(`NOTIFICATION_EFFECT_RESULT ${id} `.length)) as WorkerMessage;
      if (!result.ok)
        throw new Error(`Notification effect delivery failed: ${result.error ?? 'unknown worker failure'}`);
    },
    async close() {
      if (closed) return;
      closed = true;
      child.stdin.write('stop\n');
      child.stdin.flush();
      try {
        await waitForLine((line) => line === 'NOTIFICATION_EFFECT_STOPPED', 30_000);
        child.stdin.end();
        const status = await waitForExit(30_000);
        await Promise.allSettled([stdoutTask, stderrTask]);
        if (status !== 0)
          throw new Error(`Notification effect host exited ${status}; stdout=${output}; stderr=${errorOutput}`);
      } catch (error) {
        child.kill('SIGKILL');
        await child.exited;
        await Promise.allSettled([stdoutTask, stderrTask]);
        throw error;
      }
    },
  };
}

async function runWorker(): Promise<void> {
  const [
    { DBOS },
    { Pool },
    { contentEffects, contentNoticeEffects },
    { createContentWorkAccess },
    { createWorkClient },
    { launchWork, shutdownWork, registerEffects },
    { effectWorkflowId },
    { readBatch },
    { installNativeHistory },
    { composeCommunityDomainPorts },
    { composeContentReading },
  ] = await Promise.all([
    import('@dbos-inc/dbos-sdk'),
    import('pg'),
    import('../../../src/content/relays.ts'),
    import('../../../src/content/register.ts'),
    import('../../../src/work/client.ts'),
    import('../../../src/events/effects.ts'),
    import('../../../src/events/effect-workflow-id.ts'),
    import('../../../src/events/log.ts'),
    import('../../../src/composition/history.ts'),
    import('../../../src/composition/community-domain-ports.ts'),
    import('../../../src/composition/content.ts'),
  ]);
  // This child is a plain bun process, not `bun test`, so bunfig test preloads
  // do not install History or bind receipt keys. Enqueue and effect.run both call
  // isIdentityOriginalEffect; command consumers fall back to KERNEL_RECEIPT_KEYS.
  installNativeHistory();
  const databaseUrl = process.env.NOTIFICATION_EFFECT_DATABASE_URL;
  if (!databaseUrl) throw new Error('NOTIFICATION_EFFECT_DATABASE_URL is required');
  const pool = new Pool({ connectionString: databaseUrl, max: 12 });
  let workClient: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  let stopped = false;
  try {
    configureReceiptKeys(pool, readReceiptKeyRing());
    composeCommunityDomainPorts();
    composeContentReading();
    workClient = await createWorkClient(databaseUrl, pool);
    let effectTime = new Date();
    const access = createContentWorkAccess(() => new Date(effectTime), pool);
    const effects = [
      ...contentEffects(pool, workClient, readTestRealmSubjectIdentityMappings),
      ...contentNoticeEffects(pool, access, testRouteKey()),
    ];
    const registered = registerEffects(effects, pool);
    await launchWork({
      databaseUrl,
      ...(process.env.NOTIFICATION_EFFECT_EXECUTOR === undefined
        ? {}
        : { executorId: process.env.NOTIFICATION_EFFECT_EXECUTOR }),
      systemDatabasePool: pool,
    });
    const queue = await DBOS.retrieveQueue('effects');
    if (!queue) throw new Error('Notification effect queue is missing');
    // The fixture drains many workflows on one serial partition in its own
    // database. Shorten the delay between dispatches on that partition.
    await queue.setMinPollingIntervalMs(500);
    process.stdout.write('NOTIFICATION_EFFECT_READY\n');

    const { createInterface } = await import('node:readline');
    const input = createInterface({ input: process.stdin });
    try {
      for await (const line of input) {
        if (line === 'stop') {
          stopped = true;
          break;
        }
        let request: WorkerRequest;
        try {
          request = JSON.parse(line) as typeof request;
          if (request.command !== 'deliver' || !Array.isArray(request.partitions) || typeof request.at !== 'string')
            throw new TypeError('Invalid request');
          const at = new Date(request.at);
          if (!Number.isFinite(at.getTime())) throw new TypeError('Invalid effect clock');
          effectTime = at;
          await deliver(request.consumer, request.partitions, request.traceProgress === true);
          process.stdout.write(
            `NOTIFICATION_EFFECT_RESULT ${request.id} ${JSON.stringify({ id: request.id, ok: true })}\n`,
          );
        } catch (error) {
          const id = (() => {
            try {
              return (JSON.parse(line) as { id?: string }).id ?? 'unknown';
            } catch {
              return 'unknown';
            }
          })();
          const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
          process.stdout.write(
            `NOTIFICATION_EFFECT_RESULT ${id} ${JSON.stringify({ id, ok: false, error: detail.replaceAll('\n', ' | ') })}\n`,
          );
        }
      }
    } finally {
      input.close();
    }

    async function deliver(consumer: string, partitions: number[], traceProgress: boolean): Promise<void> {
      const pending = new Set<string>();
      const started = performance.now();
      let round = 0;
      const progress = (stage: string, envelopes: number, workflows: number) => {
        if (!traceProgress || round > 4) return;
        const elapsedMs = Math.round(performance.now() - started);
        process.stdout.write(
          `${PROGRESS_PREFIX}${stage} round=${round} elapsed_ms=${elapsedMs} envelopes=${envelopes} workflows=${workflows}\n`,
        );
      };
      let hadWork: boolean;
      do {
        hadWork = false;
        round += 1;
        let envelopeCount = 0;
        progress('batch-read-started', 0, 0);
        for (const partition of [...new Set(partitions)].sort((left, right) => left - right)) {
          const result = await readBatch(pool, {
            consumer,
            partition,
            apply: async (envelopes) => {
              const workflowIds = envelopes.flatMap((envelope) =>
                envelope.events.flatMap((event, eventSeq) =>
                  effects
                    .filter((effect) => effect.types.includes(event.type))
                    .map((effect) => effectWorkflowId(envelope, eventSeq, effect.name)),
                ),
              );
              await registered.enqueue(envelopes);
              workflowIds.forEach((id) => pending.add(id));
            },
          });
          if (result.status !== 'read') throw new Error(`Notification effect barrier stopped (${result.status})`);
          if (result.envelopes > 0) hadWork = true;
          envelopeCount += result.envelopes;
        }
        const current = [...pending];
        pending.clear();
        progress('workflow-wait-started', envelopeCount, current.length);
        await Promise.all(current.map((id) => DBOS.retrieveWorkflow(id).getResult()));
        progress('workflow-wait-complete', envelopeCount, current.length);
      } while (hadWork);
    }
  } finally {
    try {
      await shutdownWork();
    } finally {
      try {
        await workClient?.close();
      } finally {
        await pool.end();
      }
    }
  }
  if (stopped) process.stdout.write('NOTIFICATION_EFFECT_STOPPED\n');
}

if (process.env.NOTIFICATION_EFFECT_WORKER === '1') {
  try {
    await runWorker();
  } catch (error) {
    const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`${detail}\n`);
    process.exitCode = 1;
  }
}
