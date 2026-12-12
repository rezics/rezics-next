import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expectGrowthCitations } from '../support/growth-cost-table.ts';

test('named Library growth checks resolve to existing tests', () => {
  const kernel = join(import.meta.dir, '../..');
  const markdown = readFileSync(join(kernel, 'src/library/README.md'), 'utf8');
  const cost = markdown.split('\n## Cost\n')[1]?.split('\n## ')[0];
  if (!cost) throw new Error('Missing Library cost section');
  const citations = cost.match(/`test\/library\/[\w-]+\.test\.ts`:\s*`[^`]+`/g) ?? [];
  expect(citations.length).toBeGreaterThan(0);
  expectGrowthCitations(new Set(citations), { testRoot: kernel, repositoryRoot: join(kernel, '../..') });
});
