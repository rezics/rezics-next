import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { costTableProblems, readCostTable } from '../support/growth-cost-table.ts';

const missingGrowthChecks = ['Report effect projection'];

const boardOperationChecks = [
  [
    'Board projection source effect (`board-projection.ts:createBoardEffect`)',
    'test/content/board-read-growth.test.ts',
    'Board projection stays within its bound as T grows',
  ],
  [
    'Board projection candidate upsert (`board-projection.ts:applyBoardCandidate`)',
    'test/content/board-projection.test.ts',
    'checkGrowth proves the declared three-scale machine-independent bound',
  ],
  [
    'Board candidate page, descending (`board-projection.ts:readBoardCandidates`)',
    'test/content/board-read-growth.test.ts',
    'Board candidate page stays within its bound as d grows',
  ],
  [
    'Board candidate page, ascending (`board-projection.ts:pageBoardCandidates`)',
    'test/content/board-read-growth.test.ts',
    'Ascending board candidates and the oldest listing stay within their bound as candidates grow',
  ],
  [
    'Board ordered thread pages (`boards.ts:listBoardThreads`)',
    'test/content/growth-board-sorts.test.ts',
    'board pages under newest, oldest, active and hot, with their disclosure passes, stay within the written bound as threads, boards and hidden candidates grow',
  ],
  [
    'Board rank refresh (`board-ranking.ts`)',
    'test/content/board-hot-refresh.test.ts',
    'one refresh batch stays within its bound as candidates and reactions grow',
  ],
  [
    'Public board point read (`reads.ts:readBoard`)',
    'test/content/growth-threads.test.ts',
    'Public board read stays within its bound as T grows',
  ],
] as const;

test('the content README Cost table cites an existing growth check for every row', () => {
  const readme = join(import.meta.dir, '../../src/content/README.md');
  const options = {
    testRoot: join(import.meta.dir, '../..'),
    repositoryRoot: join(import.meta.dir, '../../../..'),
  };
  const rows = readCostTable(readme);
  const missing = rows.filter((row) => row.check.startsWith('Missing:'));

  expect(missing.map((row) => row.operation).sort()).toEqual([...missingGrowthChecks].sort());
  expect(costTableProblems(readme, options)).toEqual(
    missing.map(
      (row) =>
        `${readme}: operation "${row.operation}": growth check must be a test citation or "None:" followed by a reason`,
    ),
  );
});

test('every Board Cost row resolves to its producer case and a declared test title', () => {
  const readme = join(import.meta.dir, '../../src/content/README.md');
  const options = {
    testRoot: join(import.meta.dir, '../..'),
    repositoryRoot: join(import.meta.dir, '../../../..'),
  };
  const rows = readCostTable(readme);
  const expectedOperations = boardOperationChecks.map(([operation]) => operation).sort();
  const boardRows = rows.filter((row) =>
    expectedOperations.includes(row.operation as (typeof expectedOperations)[number]),
  );

  expect(boardRows.map((row) => row.operation).sort()).toEqual(expectedOperations);
  for (const [operation, path, title] of boardOperationChecks) {
    const row = boardRows.find((candidate) => candidate.operation === operation);
    expect(row, operation).toBeDefined();
    expect(row!.check, operation).toContain(`\`${path}\`: “${title}”`);
  }

  const boardProblems = costTableProblems(readme, options).filter((problem) =>
    expectedOperations.some((operation) => problem.includes(`operation "${operation}"`)),
  );
  expect(boardProblems).toEqual([]);
});
