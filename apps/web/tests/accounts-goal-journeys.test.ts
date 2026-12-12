import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  JOURNEYS,
  finishUnobservedJourneys,
  KERNEL_BEARER_JOURNEYS,
  parseJourneyTable,
  renderJourneyTable,
  renderWalkCensus,
  replaceWalkCensus,
} from '../scripts/accounts-goal-walk.ts';

const capabilities = resolve(import.meta.dir, '../../../docs/goals/accounts.capabilities.md');
const published = readFileSync(capabilities, 'utf8');

test('every first-public Accounts journey has a published row with causal repair ownership', () => {
  const rows = parseJourneyTable(published);
  expect(rows.map((row) => row.id)).toEqual(JOURNEYS.map((journey) => journey.id));
  expect(rows).toHaveLength(19);
  for (const [index, row] of rows.entries()) {
    const expected = JOURNEYS[index]!;
    expect(row.journey).toBe(expected.journey);
    expect([expected.owner, 'Performance (shared walk admission)', 'Content (walk stack startup)']).toContain(
      row.owner,
    );
    expect(row.persona.length).toBeGreaterThan(0);
    expect(row.evidence).toMatch(/^\.temp\/accounts\//);
    expect(['PASS', 'FAIL', 'unobserved']).toContain(row.result);
    expect(row.reached.length).toBeGreaterThan(0);
    expect(row.revision.length).toBeGreaterThan(0);
    expect(row.elapsed.length).toBeGreaterThan(0);
    expect(row.cause.length).toBeGreaterThan(0);
    if (row.result !== 'unobserved') {
      expect(row.revision).toMatch(/^[0-9a-f]{40}$/);
      expect(row.observedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(row.elapsed).toMatch(/^\d+ms$/);
      expect(row.reached).not.toBe('—');
    }
  }
});

test('the journey table round-trips without dropping a repair owner', () => {
  const rows = parseJourneyTable(published);
  expect(parseJourneyTable(`## First-public journeys\n\n${renderJourneyTable(rows)}\n`)).toEqual(rows);
});

test('only the seven dependent journeys require the Kernel bearer', () => {
  expect([...KERNEL_BEARER_JOURNEYS]).toEqual(['J05', 'J10', 'J11', 'J15', 'J16', 'J17', 'J19']);
});

test('census refresh preserves surrounding prose and publishes the next due date', () => {
  const rows = parseJourneyTable(published);
  const census = renderWalkCensus(rows, rows[0]!.revision, rows[0]!.observedAt, '2026-11-07T03:42:43Z', true);
  expect(census).toMatch(/^Round .+ Next hourly due 2026-11-07T03:42:43Z\.$/);
  expect(replaceWalkCensus(published, census)).toContain(census);
  const withProse = `## First-public journeys\n\nCensus refresh locates the dated census line. Round 2026-11-07T00:00:00Z on \`abc\`. The table-shape check does not start Storybook.\n`;
  expect(replaceWalkCensus(withProse, 'Round 2026-11-07T01:00:00Z on `def`.')).toContain('dated census line');
  expect(replaceWalkCensus(withProse, 'Round 2026-11-07T01:00:00Z on `def`.')).toContain(
    'Round 2026-11-07T01:00:00Z on `def`.',
  );
});

test('admission EACCES replaces only unobserved rows with the exact first cause and infrastructure owner', () => {
  const rows = parseJourneyTable(published);
  const pending = rows.map((row) => ({ ...row, result: 'unobserved' as const }));
  const passed = { ...rows[0]!, result: 'PASS' as const, cause: 'native callback completed' };
  const cause = "EACCES: permission denied, open '/tmp/rezics-walk-stacks/sequence.next'";
  const finished = finishUnobservedJourneys(
    [passed, ...pending.slice(1)],
    `215 | writeFileSync(...)\n${cause}\n at acquireStackSlot`,
    1,
    '2026-11-07T09:15:00Z',
    317,
  );
  expect(finished[0]).toEqual(passed);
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
