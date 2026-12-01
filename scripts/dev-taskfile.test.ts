import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('the bundled Task lists commands and reloads the first persona seed environment', () => {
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
  'run --cwd services/kernel db up'|'run --cwd services/kernel search up'|'services/auth/scripts/dev-stack.ts setup')
    exit 0 ;;
  'services/auth/scripts/dev-stack.ts persona')
    printf '%s\n' 'REZICS_TEST_SEED_ENV=ready' > .temp/local-stack/seed.env ;;
  'scripts/datasets/cross-media-seed.ts --dev')
    test "$REZICS_TEST_SEED_ENV" = ready && printf '%s\n' 'Loaded new seed configuration' ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o700 },
    );

    const options = { cwd: fixture, env: { PATH: bin } };
    const listing = Bun.spawnSync([task], options);
    expect(listing.exitCode).toBe(0);
    expect(listing.stdout.toString()).toContain('seed:dev');

    const seed = Bun.spawnSync([task, 'seed:dev'], options);
    expect(seed.exitCode).toBe(0);
    expect(seed.stdout.toString()).toContain('Loaded new seed configuration');
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
