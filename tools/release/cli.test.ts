import { expect, test } from 'bun:test';
import { join } from 'node:path';

// The catalogue checks capability compatibility, but cannot detect a second production entrypoint.
test('the product CLI refuses production before accessing any operator profile', () => {
  for (const args of [
    ['status', '--env=production'],
    ['deploy', 'vault-web', '123', '--env', 'production'],
    ['migrate', 'platform', '123', '--env', 'production'],
    ['rollback', 'account-api', '--env', 'production'],
    ['promote', 'browser', '--channel', 'stable', '--approve'],
  ]) {
    const result = Bun.spawnSync([process.execPath, '--no-env-file', join(import.meta.dir, 'cli.ts'), ...args], {
      env: { PATH: '', REZICS_RELEASE_HOME: '/dev/null' },
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain('rezics/ops');
  }
});
