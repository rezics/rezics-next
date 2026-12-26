import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { applications } from './application.ts';
import { execute } from './engine.ts';
import { profile } from './runtime.ts';
import { updates } from './updates.ts';

test('production rejects successful dev artifacts before download, migration or activation', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-test-'));
  const previous = process.env.PATH;
  try {
    writeFileSync(
      join(root, 'config.json'),
      JSON.stringify({ context: 'rezics-production', domain: 'rezics.com', configRevision: '1' }),
    );
    const run = {
      path: '.github/workflows/product-build.yml',
      status: 'completed',
      conclusion: 'success',
      event: 'workflow_dispatch',
      head_branch: 'dev',
      head_sha: 'a'.repeat(40),
      run_attempt: 1,
      head_repository: { full_name: 'rezics/rezics-next' },
    };
    writeFileSync(join(root, 'gh'), "#!/bin/sh\necho '" + JSON.stringify(run) + "'\n", { mode: 0o700 });
    process.env.PATH = root;
    const p = { ...profile('production', root), dockerHost: 'unix:///missing.sock' };
    await expect(execute(p, 'deploy', 'account-api', '12')).rejects.toThrow('main build');
    await expect(execute(p, 'migrate', 'platform', '12')).rejects.toThrow('main build');
    expect(existsSync(join(root, 'installed.json'))).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    rmSync(root, { recursive: true, force: true });
  }
});

test('channel changes require approval and Worker rollback requires an exact version', async () => {
  await expect(applications(['promote', 'vault', '--channel', 'stable'])).rejects.toThrow('--approve');
  await expect(updates('rollback', 'latest', '.')).rejects.toThrow('version ID');
});
