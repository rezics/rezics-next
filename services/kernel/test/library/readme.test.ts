import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expectGrowthCitations } from '../support/growth-cost-table.ts';

test('named Library growth checks resolve to existing tests', () => {
  const kernel = join(import.meta.dir, '../..');
  const library = join(kernel, 'src/library');
  const readGuide = (name: string) => readFileSync(join(library, name), 'utf8');
  const markdown = readGuide('README.md');
  const cost = markdown.split('\n## Cost\n')[1]?.split('\n## ')[0];
  if (!cost) throw new Error('Missing Library cost section');
  const guides = readdirSync(library).filter((name) => /^cost-[\w-]+\.md$/.test(name));
  expect(guides.length).toBeGreaterThan(0);
  for (const name of guides) expect(cost).toContain(`(${name})`);
  const evidence = [cost, ...guides.map(readGuide)].join('\n');
  const citations = evidence.match(/`test\/library\/[\w-]+\.test\.ts`:\s*`[^`]+`/g) ?? [];
  expect(citations.length).toBeGreaterThan(0);
  expectGrowthCitations(new Set(citations), { testRoot: kernel, repositoryRoot: join(kernel, '../..') });
});
