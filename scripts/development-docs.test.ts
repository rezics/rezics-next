import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';

const root = resolve(import.meta.dir, '..');
const workflow = ['README', 'feature-design', 'delivery', 'verification', 'efficiency', 'maintenance'];
const goals = ['accounts', 'semantic', 'search', 'content', 'commerce', 'imports', 'web', 'performance'];
const documents = [
  'AGENTS.md',
  'docs/architecture.md',
  ...workflow.map((name) => `docs/development/${name}.md`),
  'docs/goals/README.md',
  ...goals.map((name) => `docs/goals/${name}.md`),
];

function links(file: string): string[] {
  return [...readFileSync(resolve(root, file), 'utf8').matchAll(/\[[^\]]+\]\(([^)]+)\)/g)]
    .map((match) => match[1]!)
    .filter((target) => !/^[a-z]+:|^#/i.test(target))
    .map((target) => relative(root, resolve(root, dirname(file), target.split('#')[0]!)));
}

test('delegated work has one manager contact and a fallback from every dispatch entry point', () => {
  const owner = 'docs/development/delivery.md';
  const section = readFileSync(resolve(root, owner), 'utf8').split('## Worker questions\n')[1]?.split('\n## ')[0];
  expect(section).toBeDefined();
  for (const marker of ['{dispatching manager}', '{return path}', 'send_message_to_thread']) {
    expect(section).toContain(marker);
  }
  for (const file of [
    'AGENTS.md',
    '.agents/skills/rezics-workflow/SKILL.md',
    'docs/development/ownership.md',
    'docs/development/supermanager.md',
  ]) {
    const text = readFileSync(resolve(root, file), 'utf8');
    const contacts = [...text.matchAll(/\]\(([^)]+)#worker-questions\)/g)];
    expect(
      contacts.some(([, path]) => resolve(root, dirname(file), path!) === resolve(root, owner)),
      file,
    ).toBe(true);
  }
});

test('the development workflow and every Goal definition are tracked documents, linked from AGENTS.md', () => {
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
