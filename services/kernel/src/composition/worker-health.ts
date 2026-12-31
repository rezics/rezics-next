import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { observeRelayHealth } from '../events/relays.ts';

type Observations = ReturnType<typeof observeRelayHealth>;
type Status = {
  run: string;
  at: number;
  executor: 'main' | 'relations';
  consumers: ReturnType<Observations['snapshot']>;
};

export type WorkerStatusTarget = { file: string; run: string };

const refreshMs = 5_000;
const maxBytes = 256 * 1024;

/** Local tmpfs only. A scheduler never waits for an operator, another executor or the database to report health. */
export function publishWorkerHealth(
  target: WorkerStatusTarget,
  executor: Status['executor'],
  observations: Observations,
) {
  const file = executor === 'main' ? target.file : target.file + '.relations';
  const temporary = file + '.' + target.run;
  let failed = false;
  function publish() {
    const at = Date.now();
    const status: Status = { run: target.run, at, executor, consumers: observations.snapshot(at) };
    try {
      const body = JSON.stringify(status);
      if (Buffer.byteLength(body) > maxBytes) throw new Error('Worker status exceeds the local report limit');
      writeFileSync(temporary, body, { flag: 'wx', mode: 0o600 });
      renameSync(temporary, file);
      failed = false;
    } catch {
      if (!failed) console.error('Worker health report unavailable');
      failed = true;
      // A stale report expires even when storage is unavailable.
      remove(temporary);
    }
  }
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    start() {
      publish();
      timer = setInterval(publish, refreshMs);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      observations.close();
      remove(file);
    },
  };
}

function remove(file: string) {
  try {
    rmSync(file, { force: true });
  } catch {
    console.error('Failed to retire worker health report');
  }
}

function read(file: string, executor: Status['executor']): Status {
  const info = statSync(file);
  if (!info.isFile() || info.size > maxBytes) throw new Error('Invalid worker status file');
  const status: Status = JSON.parse(readFileSync(file, 'utf8'));
  if (
    status.executor !== executor ||
    !Number.isSafeInteger(status.at) ||
    typeof status.run !== 'string' ||
    !status.run ||
    !Array.isArray(status.consumers)
  )
    throw new Error('Invalid worker status');
  return status;
}

/** Check this process and its optional relation thread, even if another replica is still polling. */
export function inspectWorkerHealth(file: string, separateRelations: boolean, at?: number) {
  const main = read(file, 'main');
  const relations = separateRelations ? read(file + '.relations', 'relations') : main;
  const executors = separateRelations ? [main, relations] : [main];
  const now = at ?? Date.now();
  const required = [
    [main, 'effects'],
    [main, 'semantic_provider_review'],
    [main, 'rating_classification_ballot'],
    [relations, 'semantic_links'],
    [relations, 'semantic_subject_page_publication'],
  ] as const;
  const missing = required
    .filter(([owner, name]) => !owner.consumers.some((row) => row.consumer === name))
    .map(([, name]) => name);
  const stale = executors
    .filter((status) => status.run !== main.run || now < status.at || now - status.at > 3 * refreshMs)
    .map(({ executor }) => executor);
  const lagging = executors.flatMap(({ consumers }) =>
    consumers
      .filter((row) => row.state === 'stalled' || ('stalledHomes' in row && (row.stalledHomes ?? 0) > 0))
      .map((row) => row.consumer),
  );
  const ready =
    !missing.length &&
    !stale.length &&
    executors.every(({ consumers }) => consumers.every(({ state }) => state === 'idle' || state === 'working'));
  return { ready, missing, stale, lagging, executors };
}

if (import.meta.main) {
  try {
    const file = process.env.REZICS_WORKER_STATUS_FILE;
    if (!file) throw new Error('Worker health is disabled');
    const report = inspectWorkerHealth(file, Number(process.env.KERNEL_WORKER_RELATION_SESSIONS ?? 0) > 0);
    const blocked = process.argv.includes('--fail-on-lag') && report.lagging.length > 0;
    if (process.argv.includes('--details')) console.log(JSON.stringify(report));
    else if (!report.ready) console.error('Worker relay health unavailable');
    else if (blocked) console.error('Worker has stalled consumers');
    process.exitCode = report.ready && !blocked ? 0 : 1;
  } catch {
    console.error('Missing or invalid worker health report');
    process.exitCode = 1;
  }
}
