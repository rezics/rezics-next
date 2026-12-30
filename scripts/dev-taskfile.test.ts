import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('the bundled Task lists commands, groups focused files and reloads the first persona seed environment', () => {
  const root = join(import.meta.dir, '..');
  const task = join(root, 'node_modules/@go-task/cli/bin/task');
  const fixture = mkdtempSync(join(tmpdir(), 'rezics-dev-taskfile-'));
  try {
    const bin = join(fixture, 'node_modules/.bin');
    mkdirSync(bin, { recursive: true });
    mkdirSync(join(fixture, '.temp/local-stack'), { recursive: true });
    copyFileSync(join(root, 'Taskfile.yml'), join(fixture, 'Taskfile.yml'));
    writeFileSync(
      join(bin, 'bun'),
      String.raw`#!/bin/sh
case "$*" in
  'run --cwd services/kernel db up'|'run --cwd services/kernel presence:redis up'|'run --cwd services/kernel search up'|'services/auth/scripts/dev-stack.ts setup')
    exit 0 ;;
  'services/auth/scripts/dev-stack.ts persona')
    printf '%s\n' 'REZICS_TEST_SEED_ENV=ready' > .temp/local-stack/seed.env ;;
  'scripts/datasets/cross-media-seed.ts --dev')
    test "$REZICS_TEST_SEED_ENV" = ready && printf '%s\n' 'Loaded new seed configuration' ;;
  'run --cwd services/kernel check '*|'run --cwd services/auth check '*)
    printf '%s\n' "$@" ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o700 },
    );

    const options = { cwd: fixture, env: { PATH: bin } };
    const listing = Bun.spawnSync([task], options);
    expect(listing.exitCode).toBe(0);
    expect(listing.stdout.toString()).toContain('seed:dev');

    const files = ['test/first.test.ts', 'test/second.test.ts', '--', '-t', 'one scenario'];
    const focused = Bun.spawnSync([task, 'test:kernel', 'test:auth', '--', ...files], options);
    expect(focused.exitCode).toBe(0);
    expect(focused.stdout.toString().trim().split('\n')).toEqual(
      ['kernel', 'auth'].flatMap((service) => [
        'run',
        '--cwd',
        'services/' + service,
        'check',
        '--tests-only',
        ...files,
      ]),
    );
    const mixed = ['test/first.test.ts', 'src/model.ts'];
    const quality = Bun.spawnSync([task, 'test:kernel', '--', ...mixed], options);
    expect(quality.exitCode).toBe(0);
    expect(quality.stdout.toString().trim().split('\n')).toEqual([
      'run',
      '--cwd',
      'services/kernel',
      'check',
      ...mixed,
    ]);

    const seed = Bun.spawnSync([task, 'seed:dev'], options);
    expect(seed.exitCode).toBe(0);
    expect(seed.stdout.toString()).toContain('Loaded new seed configuration');
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
