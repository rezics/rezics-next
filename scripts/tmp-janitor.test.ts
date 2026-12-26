import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanTemporaryEntries, ownedTemporaryDirectory } from './tmp-janitor.ts';
import { tmpdir } from 'node:os';

function temporaryDirectory() {
  return ownedTemporaryDirectory(tmpdir(), 'janitor-');
}

const agedNow = () => Date.now() + 3 * 24 * 60 * 60 * 1000;
// Keep the real caller's cwd, fds and mappings, independent of host daemons with protected procfs entries.
function inspectCaller() {
  const t = temporaryDirectory();
  symlinkSync('/proc/self', join(t.path, `${process.pid}`));
  symlinkSync('/proc/net', join(t.path, 'net'));
  return t.path;
}

test('janitor removes stale known entries, preserving recent, unknown and symlink entries', () => {
  const t = temporaryDirectory();
  const processDirectory = inspectCaller();
  const stale = [
    '.abc123-0.hm',
    'node-compile-cache',
    'rezics-web-check-old',
    '.tmpAb1234',
    'playwright_chromiumdev_profile-old',
  ];
  for (const name of stale) {
    const path = join(t.path, name);
    if (name.endsWith('.hm')) writeFileSync(path, '');
    else {
      mkdirSync(path);
      writeFileSync(join(path, 'file'), 'fixture');
    }
  }
  writeFileSync(join(t.path, 'unrelated'), 'keep');
  symlinkSync(join(t.path, 'unrelated'), join(t.path, 'rezics-web-check-link'));
  expect(cleanTemporaryEntries({ root: t.path, processDirectory }).removed).toEqual([]);
  const preview = cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow(), dryRun: true });
  expect(preview.errors).toEqual([]);
  expect(preview.removed.map((path) => path.slice(t.path.length + 1)).sort()).toEqual(stale.sort());
  expect(existsSync(join(t.path, stale[0]!))).toBe(true);
  const result = cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow() });
  expect(result.errors).toEqual([]);
  expect(readdirSync(t.path).sort()).toEqual(['rezics-web-check-link', 'unrelated']);
  expect(cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow() }).removed).toEqual([]);
});

test('live cwd, descriptors, hard links and mappings reserve stale trees until released', () => {
  const t = temporaryDirectory();
  const processDirectory = inspectCaller();
  const busy = join(t.path, 'rezics-web-check-live');
  const cwd = join(t.path, 'rezics-web-worker-cwd');
  mkdirSync(busy);
  mkdirSync(cwd);
  const file = join(busy, 'open');
  writeFileSync(file, 'mapped');
  const alias = join(t.path, '.ab12-0.hm');
  linkSync(file, alias);
  const fd = openSync(file, 'r');
  const previous = process.cwd();
  try {
    process.chdir(cwd);
    expect(cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow() }).removed).toEqual([]);
    process.chdir(previous);
    expect(cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow() }).removed).toEqual([cwd]);
  } finally {
    process.chdir(previous);
    closeSync(fd);
  }
  // mmap must remain protected after the creating descriptor has closed.
  const mapped = Bun.mmap(file);
  expect(cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow() }).removed).toEqual([]);
  expect(new TextDecoder().decode(mapped)).toBe('mapped');
});

test('an unreadable process view refuses the entire pass before removing any entry', () => {
  const t = temporaryDirectory();
  const processDirectory = join(t.path, 'proc');
  const pid = join(processDirectory, `${process.pid}`);
  mkdirSync(join(pid, 'fd'), { recursive: true });
  mkdirSync(join(pid, 'maps')); // EISDIR simulates unavailable process inspection without requiring root.
  const marker = join(t.path, '.a12-0.hm');
  writeFileSync(marker, '');
  expect(() => cleanTemporaryEntries({ root: t.path, processDirectory, now: agedNow() })).toThrow(
    'cannot inspect live process',
  );
  expect(existsSync(marker)).toBe(true);
});

test('scratch removal handles read-only trees without following links', () => {
  const t = temporaryDirectory();
  const owned = ownedTemporaryDirectory(t.path, 'owned-');
  const nested = join(owned.path, 'readonly');
  mkdirSync(nested);
  writeFileSync(join(nested, 'file'), '');
  writeFileSync(join(t.path, 'keep'), 'keep');
  symlinkSync(t.path, join(nested, 'outside'));
  chmodSync(join(nested, 'file'), 0o444);
  chmodSync(nested, 0o500);
  chmodSync(owned.path, 0o500);
  owned.close();
  owned.close();
  expect(existsSync(owned.path)).toBe(false);
  expect(existsSync(join(t.path, 'keep'))).toBe(true);
});

test('a failing test cleans forgotten fixture trees and its invocation scratch directory', () => {
  const t = temporaryDirectory();
  const support = resolve(import.meta.dir, './tmp-janitor.ts');
  const preload = resolve(import.meta.dir, './test-environment.ts');
  writeFileSync(join(t.path, 'bunfig.toml'), `[test]\npreload = [${JSON.stringify(preload)}]\n`);
  writeFileSync(
    join(t.path, 'failure.test.ts'),
    `
    import { test } from 'bun:test';
    import { writeFileSync, chmodSync } from 'node:fs';
    import { tmpdir } from 'node:os';
    import { ownedTemporaryDirectory } from ${JSON.stringify(support)};
    test('failure', () => {
      const t = ownedTemporaryDirectory(tmpdir(), 'failing-');
      writeFileSync('paths.json', JSON.stringify([t.path, process.env.TMPDIR]));
      chmodSync(t.path, 0o500);
      throw new Error('intentional fixture failure');
    });
  `,
  );
  const result = spawnSync(process.execPath, ['test', './failure.test.ts'], { cwd: t.path, encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('intentional fixture failure');
  const paths = JSON.parse(readFileSync(join(t.path, 'paths.json'), 'utf8')) as string[];
  expect(paths.every((path) => !existsSync(path))).toBe(true);
});

test('repeated invocations confine runtime scratch and disable Node compile caching', () => {
  const t = temporaryDirectory();
  expect(t.env.TMPDIR).toBe(t.path);
  expect(t.env.NODE_DISABLE_COMPILE_CACHE).toBe('1');
  expect(t.env.NODE_COMPILE_CACHE).toBe('');
  // Simulate a day's repeated runs: only the currently owned run occupies scratch entries.
  for (let hour = 0; hour < 24; hour++) {
    const run = ownedTemporaryDirectory(join(t.path, 'runs'), 'run-');
    for (let index = 0; index < 20; index++) writeFileSync(join(run.path, `.${index.toString(16)}-0.hm`), '');
    run.close();
    expect(readdirSync(join(t.path, 'runs'))).toEqual([]);
  }
});
