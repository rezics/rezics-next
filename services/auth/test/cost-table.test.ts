import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { costTableProblems } from '../../kernel/test/support/growth-cost-table.ts';

test('the Auth cost table cites an existing growth check for every row', () => {
  const costPath = join(import.meta.dir, '../cost-contract.md');
  const options = {
    testRoot: join(import.meta.dir, '..'),
    repositoryRoot: join(import.meta.dir, '../../..'),
  };
  expect(costTableProblems(costPath, options)).toEqual([]);
});
