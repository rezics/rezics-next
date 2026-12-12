import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test('operation bounds pair distinct operations with their owned evidence', () => {
  const readme = readFileSync(join(import.meta.dir, '../README.md'), 'utf8');
  const table = readme.split('### Operation bounds and growth evidence')[1]?.split('\n### ')[0];
  if (!table) throw new Error('Missing operation bounds');
  const operations = new Set<string>();
  for (const row of table
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)) {
    const [, operation, bound, evidence] = row.split('|').map((cell) => cell.trim());
    if (!operation || !bound || !evidence) throw new Error(`Incomplete operation: ${row}`);
    expect(operations.has(operation), operation).toBe(false);
    operations.add(operation);

    const files = [...evidence.matchAll(/`([^`]+\.test\.ts)`/g)];
    expect(files.length, operation).toBeGreaterThan(0);
    for (const [, file] of files) {
      const root = file!.startsWith('tests/') ? '..' : '../../..';
      const group = /\{([^}]+)\}/.exec(file!);
      for (const path of group ? group[1]!.split(',').map((name) => file!.replace(group[0], name)) : [file!]) {
        expect(existsSync(join(import.meta.dir, root, path)), `${operation} cites ${path}`).toBe(true);
      }
    }
  }
  expect(operations.size).toBeGreaterThan(0);
});
