import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../../..');

test('the gallery refuses to advertise a Route Review missing from the selected build', async () => {
  const temporaryRoot = join(root, '.temp');
  mkdirSync(temporaryRoot, { recursive: true });
  const output = mkdtempSync(join(temporaryRoot, 'visual-review-test-'));
  try {
    await Bun.write(join(output, 'index.json'), JSON.stringify({ entries: {} }));
    const result = Bun.spawnSync(['bun', 'apps/web/scripts/serve-visual-review.ts'], {
      cwd: root,
      env: { ...process.env, STORYBOOK_OUTPUT_DIR: output },
      timeout: 4_000,
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stdout.toString()).not.toContain('Open http');
    expect(result.stderr.toString()).toContain('The gallery index is missing route-review--application-route.');
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});
