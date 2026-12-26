import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { costTableProblems, readCostTable } from '../../kernel/test/support/growth-cost-table.ts';

const missingGrowthChecks: string[] = [];

test('the Auth cost table cites an existing growth check for every row', () => {
  const costPath = join(import.meta.dir, '../cost-contract.md');
  const options = {
    testRoot: join(import.meta.dir, '..'),
    repositoryRoot: join(import.meta.dir, '../../..'),
  };
  const rows = readCostTable(costPath);
  const missing = rows.filter((row) => row.check.startsWith('Missing:'));

  expect(missing.map((row) => row.operation).sort()).toEqual([...missingGrowthChecks].sort());
  expect(costTableProblems(costPath, options)).toEqual(
    missing.map(
      (row) =>
        `${costPath}: operation "${row.operation}": growth check must be a test citation or "None:" followed by a reason`,
    ),
  );
});
