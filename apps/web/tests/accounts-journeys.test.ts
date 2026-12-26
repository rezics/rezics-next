import { expect, test } from 'bun:test';
import {
  JOURNEYS,
  finishUnobservedJourneys,
  KERNEL_BEARER_JOURNEYS,
  type JourneyRow,
  renderJourneyTable,
  renderWalkCensus,
} from '../scripts/accounts-journey-walk.ts';

test('only the seven dependent journeys require the Kernel bearer', () => {
  expect([...KERNEL_BEARER_JOURNEYS]).toEqual(['J05', 'J10', 'J11', 'J15', 'J16', 'J17', 'J19']);
});

test('admission EACCES replaces only unobserved rows with the exact first cause and infrastructure owner', () => {
  const pending: JourneyRow[] = JOURNEYS.map((journey) => ({
    ...journey,
    result: 'unobserved',
    reached: 'waiting for the launcher',
    revision: 'source',
    observedAt: '2026-11-07T09:14:00Z',
    elapsed: '0ms',
    cause: 'pending',
    persona: 'none',
    evidence: '.temp/accounts/launcher.log',
  }));
  const passed = { ...pending[0]!, result: 'PASS' as const, cause: 'native callback completed' };
  const cause = "EACCES: permission denied, open '/tmp/rezics-walk-stacks/sequence.next'";
  const finished = finishUnobservedJourneys(
    [passed, ...pending.slice(1)],
    `215 | writeFileSync(...)\n${cause}\n at acquireStackSlot`,
    1,
    '2026-11-07T09:15:00Z',
    317,
  );
  expect(finished[0]).toEqual(passed);
  expect(renderWalkCensus(finished, 'source', '2026-11-07T09:15:00Z')).toContain('1/19 PASS (J01)');
  const table = renderJourneyTable(finished);
  expect(table.match(/^\| J\d\d \|/gm)).toHaveLength(19);
  expect(table).toContain('Performance (shared walk admission)');
  expect(finished.slice(1)).toHaveLength(18);
  for (const row of finished.slice(1)) {
    expect(row.result).toBe('FAIL');
    expect(row.reached).toBe('not reached: dev-stack walk admission/startup');
    expect(row.cause).toBe(cause);
    expect(row.owner).toBe('Performance (shared walk admission)');
    expect(row.persona).toBe('not reached: no persona provisioned');
    expect(row.elapsed).toBe('317ms');
    expect(row.evidence).toBe('.temp/accounts/launcher.log');
  }
});
