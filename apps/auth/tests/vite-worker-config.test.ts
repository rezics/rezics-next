import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

test('the installed Cloudflare plugin resolves the Auth Worker for native serve', () => {
  const result = Bun.spawnSync({
    cmd: [
      'node',
      '--input-type=module',
      '--eval',
      `
        import assert from 'node:assert/strict';
        import { resolveConfig } from 'vite';
        const auth = await resolveConfig({ logLevel: 'silent' }, 'serve', 'development');
        assert.ok(auth.environments.ssr);
        assert.equal(auth.base, '/');
      `,
    ],
    cwd: resolve(import.meta.dir, '..'),
    env: { ...process.env, REZICS_TEST_RUNTIME: '1', REZICS_AUTH_PREPARED_MESSAGES: '1' },
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30_000,
  });
  expect(result.exitCode, result.stdout.toString() + result.stderr.toString()).toBe(0);
}, 35_000);
