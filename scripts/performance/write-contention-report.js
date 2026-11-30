import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { classifyBirthLockSample } from './birth-lock-chains.js';

const statementShapes = {
  birthSessionWait: /^SELECT pg_advisory_lock\(\$1::integer, \$2::integer\) FROM set_config\(/i,
  birthSessionTry: /^SELECT pg_try_advisory_lock\(\$1::integer, \$2::integer\) AS acquired$/i,
  birthLockTransfer:
    /^SELECT pg_advisory_unlock\(\$1::integer, \$2::integer\) AS released FROM pg_advisory_xact_lock\(/i,
  deferredChecks: /^SET CONSTRAINTS ALL IMMEDIATE$/i,
};

export function analyzeWriteContention(artifact) {
  const { statementsBefore: before, statementsAfter: after, uniqueCommitted } = artifact;
  if (!Array.isArray(before) || !Array.isArray(after) || !Number.isInteger(uniqueCommitted) || uniqueCommitted < 0) {
    throw new TypeError('Expected native write window with statement snapshots and unique commits');
  }
  // pg_stat_statements counters are cumulative per statement identity, not per request or worker.
  const key = (row) => JSON.stringify([row.id, row.userid, row.toplevel]);
  const preceding = new Map(before.map((row) => [key(row), row]));
  const statements = Object.fromEntries(
    Object.entries(statementShapes).map(([name, pattern]) => {
      const matches = (rows) =>
        rows.filter((row) => row.toplevel && pattern.test(row.shape.trim().replace(/\s+/g, ' ')));
      const ended = matches(after);
      const endedIds = new Set(ended.map(key));
      if (ended.length === 0 || matches(before).some((row) => !endedIds.has(key(row)))) return [name, null];
      let calls = 0;
      let cumulativeMs = 0;
      for (const row of ended) {
        const previous = preceding.get(key(row));
        const callDelta = row.calls - (previous?.calls ?? 0);
        const msDelta = row.ms - (previous?.ms ?? 0);
        if (!Number.isSafeInteger(callDelta) || callDelta < 0 || !Number.isFinite(msDelta) || msDelta < 0) {
          return [name, null];
        }
        calls += callDelta;
        cumulativeMs += msDelta;
      }
      return [name, { calls, cumulativeMs, msPerCall: calls > 0 ? cumulativeMs / calls : null }];
    }),
  );
  const samples = artifact.samples ?? [];
  const birthLockChains = samples
    .filter((sample) => sample.birthLocks)
    .map((sample) => classifyBirthLockSample(sample.birthLocks));
  return {
    uniqueCommitted,
    nativeBirths: artifact.nativeBirths,
    ...(birthLockChains.length && { birthLockChains }),
    statements,
    advisoryWaitSampleSessions: samples.map(({ clients = [] }) =>
      clients
        .filter((row) => row.app === 'capacity-http' && row.wait_event_type === 'Lock' && row.wait_event === 'advisory')
        .reduce((sum, row) => sum + row.n, 0),
    ),
  };
}

if (import.meta.main) {
  const paths = process.argv.slice(2);
  if (paths.length === 1 && paths[0] === '--sample-birth-locks') {
    const query = readFileSync(new URL('./birth-lock-sample.sql', import.meta.url), 'utf8');
    const raw = execFileSync('psql', ['-XwqAt', '-v', 'ON_ERROR_STOP=1', '-c', query], {
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    });
    console.log(JSON.stringify(JSON.parse(raw)));
  } else if (paths.length === 2 && paths[0] === '--grade-birth-locks') {
    console.log(JSON.stringify(classifyBirthLockSample(JSON.parse(readFileSync(paths[1], 'utf8'))), null, 2));
  } else {
    if (paths.length === 0 || paths.length > 2)
      throw new Error('Usage: bun write-contention-report.js baseline.json [candidate.json]');
    console.log(
      JSON.stringify(
        paths.map((path) => analyzeWriteContention(JSON.parse(readFileSync(path, 'utf8')))),
        null,
        2,
      ),
    );
  }
}
