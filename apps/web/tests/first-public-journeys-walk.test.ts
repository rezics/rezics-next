import { expect, test } from 'bun:test';
import { FIRST_PUBLIC_JOURNEY_PATHS } from '../scripts/first-public-journeys-paths.ts';
import { journeyReportMarkdown } from '../scripts/first-public-journeys-table.ts';

test('the first-public journey walk names each of the 17 paths once', () => {
  expect(FIRST_PUBLIC_JOURNEY_PATHS).toHaveLength(17);
  expect(FIRST_PUBLIC_JOURNEY_PATHS.map((path) => path.id)).toEqual(
    Array.from({ length: 17 }, (_, index) => `P${String(index + 1).padStart(2, '0')}`),
  );
  expect(new Set(FIRST_PUBLIC_JOURNEY_PATHS.map((path) => path.job)).size).toBe(17);
  expect(new Set(FIRST_PUBLIC_JOURNEY_PATHS.map((path) => path.owner))).toEqual(
    new Set(['Settings', 'Accounts', 'Inbox', 'Library']),
  );
});

test('the walk table writer names every path once with the observed result', () => {
  const markdown = journeyReportMarkdown('abc123def0', 'fd920c9cdb', [
    {
      id: 'P01',
      status: 'FAIL-unreached',
      persona: 'setup',
      elapsedMs: 530,
      firstWrong: 'WORKFLOW_RETIREMENT_DISPATCH missing',
    },
  ]);
  expect(markdown).toContain('| P01 |');
  expect(markdown).toContain('| FAIL-unreached |');
  expect(markdown).toContain('0/17');
  expect(markdown).toContain('WORKFLOW_RETIREMENT_DISPATCH missing');
  for (const path of FIRST_PUBLIC_JOURNEY_PATHS) expect(markdown).toContain(`| ${path.id} |`);
});

test('current-dev observations exclude candidates and superseded commits', () => {
  const candidate = journeyReportMarkdown(
    'candidate-commit',
    'integrated-commit',
    [{ id: 'P01', status: 'OBSERVED', persona: 'signed-in', elapsedMs: 400 }],
    { devRevision: 'integrated-commit' },
  );
  expect(candidate).toContain('Observed **0/17**');
  expect(candidate).toContain('| FAIL |');
  expect(candidate).toContain('candidate source candidate- is outside current dev');

  const integrated = journeyReportMarkdown(
    'integrated-commit',
    'integrated-commit',
    [{ id: 'P01', status: 'OBSERVED', persona: 'signed-in', elapsedMs: 400 }],
    { devRevision: 'integrated-commit' },
  );
  expect(integrated).toContain('Observed **1/17**');
  expect(integrated).toContain('| OBSERVED |');
  expect(integrated).toContain('16 paths unobserved');
  expect(integrated).not.toContain('All 17 paths passed');

  const superseded = journeyReportMarkdown(
    'old-commit',
    'old-commit',
    [{ id: 'P01', status: 'OBSERVED', persona: 'signed-in', elapsedMs: 400 }],
    { devRevision: 'new-commit' },
  );
  expect(superseded).toContain('Observed **0/17**');
  expect(superseded).toContain('integrated dev is new-commit');
});

test('walk results distinguish seed and hydration failures from the anonymous paths that ran', () => {
  const markdown = journeyReportMarkdown(
    'abc123def0',
    'fd920c9cdb',
    [{ id: 'P02', status: 'FAIL-unreached', persona: 'anonymous', elapsedMs: 1200, firstWrong: 'save unreached' }],
    {
      seedCause: 'seed exited 1: Import transport request failed',
      seedElapsedMs: 4_200,
      hydration: { ok: false, detail: 'html[data-hydrated] timeout', elapsedMs: 60_000 },
    },
  );
  expect(markdown).toContain('Import transport request failed');
  expect(markdown).toContain('4.200 s');
  expect(markdown).toContain('Mixed anonymous paths still ran');
  expect(markdown).toContain('Public /en hydration: failed');
});
