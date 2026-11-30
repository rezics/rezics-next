import { expect, test } from 'bun:test';
import { analyzeWriteContention } from './write-contention-report.js';

const statement = (id, shape, calls, ms, toplevel = true) => ({ id, shape, calls, ms, toplevel, userid: '10' });
const advisory = 'SELECT pg_advisory_lock($1::integer, $2::integer) FROM set_config($4, $3::text, $5)';
const force = 'SET CONSTRAINTS ALL IMMEDIATE';

test('matches only the native birth gate and computes statement-window deltas', () => {
  const report = analyzeWriteContention({
    uniqueCommitted: 3,
    statementsBefore: [statement('1', advisory, 10, 90), statement('2', force, 11, 100)],
    statementsAfter: [
      statement('1', advisory, 13, 150),
      statement('2', force, 17, 136),
      statement('3', 'SELECT pg_advisory_lock(hashtextextended($1,$2))', 400, 5000),
      statement('4', advisory, 99, 900, false),
    ],
    samples: [{ clients: [{ app: 'capacity-http', wait_event_type: 'Lock', wait_event: 'advisory', n: 2 }] }],
  });
  expect(report.statements.birthSessionWait).toEqual({ calls: 3, cumulativeMs: 60, msPerCall: 20 });
  expect(report.statements.deferredChecks).toEqual({ calls: 6, cumulativeMs: 36, msPerCall: 6 });
  expect(report.advisoryWaitSampleSessions).toEqual([2]);
  expect(report.uniqueCommitted).toBe(3);
});

test('counter reset or a missing prior statement cannot be reported as an improvement', () => {
  const report = analyzeWriteContention({
    uniqueCommitted: 0,
    statementsBefore: [statement('1', advisory, 10, 90), statement('2', force, 11, 100)],
    statementsAfter: [statement('1', advisory, 1, 3)],
  });
  expect(report.statements.birthSessionWait).toBeNull();
  expect(report.statements.deferredChecks).toBeNull();
});
