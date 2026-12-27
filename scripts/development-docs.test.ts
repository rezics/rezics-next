import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { handbookLinks } from './guide.ts';

const root = resolve(import.meta.dir, '..');

test('a caller finds its own contract before general advice and skips neighboring routes', () => {
  const readme = `# Content
[Model](../../docs/product-model.md)
## Operations
[Reports](../../docs/benchmarks.md#reports)
use [disclosure](reports.ts).

| [Open](tasks.ts) | [Task](../../docs/benchmarks.md#optional-execution) |
| [Create](books.ts) | [Book](../../docs/book-discovery.md) |`;
  const lookup = (file: string) => handbookLinks(root, 'services/example/README.md', readme, 'services/example/' + file);
  expect(lookup('reports.ts')).toEqual(['docs/benchmarks.md#reports', 'docs/product-model.md']);
  expect(lookup('books.ts')).toEqual(['docs/book-discovery.md', 'docs/product-model.md']);
  expect(lookup('new.ts')).toEqual(['docs/product-model.md']);
});

const workflow = ['README', 'feature-design', 'delivery', 'verification', 'efficiency', 'maintenance'];
const areas = readdirSync(resolve(root, 'docs/areas')).filter(
  (file) => file.endsWith('.md') && !file.endsWith('.capabilities.md'),
);
const documents = [
  'AGENTS.md',
  'docs/architecture.md',
  ...workflow.map((name) => `docs/development/${name}.md`),
  ...areas.map((name) => `docs/areas/${name}`),
];

function links(file: string): string[] {
  return [...readFileSync(resolve(root, file), 'utf8').matchAll(/\[[^\]]+\]\(([^)]+)\)/g)]
    .map((match) => match[1]!)
    .filter((target) => !/^[a-z]+:|^#/i.test(target))
    .map((target) => relative(root, resolve(root, dirname(file), target.split('#')[0]!)));
}

test('delegation entry points link to the manager contact procedure', () => {
  const owner = 'docs/development/delivery.md';
  expect(readFileSync(resolve(root, owner), 'utf8')).toMatch(/^## Worker questions$/m);
  for (const file of ['AGENTS.md', '.agents/skills/rezics-workflow/SKILL.md', 'docs/development/ownership.md']) {
    const text = readFileSync(resolve(root, file), 'utf8');
    const contacts = [...text.matchAll(/\]\(([^)]+)#worker-questions\)/g)];
    expect(
      contacts.some(([, path]) => resolve(root, dirname(file), path!) === resolve(root, owner)),
      file,
    ).toBe(true);
  }
});

test('the development workflow and every product area are tracked documents, linked from AGENTS.md', () => {
  const tracked = new Set(
    execFileSync('git', ['ls-files', '-z', '--', ...documents], { cwd: root, encoding: 'utf8' }).split('\0'),
  );
  const reachable = new Set<string>();
  const pending = ['AGENTS.md'];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (reachable.has(file)) continue;
    reachable.add(file);
    if (!documents.includes(file)) continue;
    const targets = links(file);
    for (const target of targets) {
      expect(existsSync(resolve(root, target)), `${file} links to missing ${target}`).toBe(true);
      pending.push(target);
    }
  }
  for (const file of documents) {
    expect(tracked.has(file), `${file} must be tracked`).toBe(true);
    expect(reachable.has(file), `${file} must be reachable from AGENTS.md`).toBe(true);
    expect(readFileSync(resolve(root, file), 'utf8').trim().length).toBeGreaterThan(0);
  }
});
