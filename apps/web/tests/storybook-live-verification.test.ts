import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { runDeployment } from '../scripts/storybook-deploy.ts';

test('waits for Cloudflare propagation after activating a version', async () => {
  const temp = resolve(import.meta.dir, '../../../.temp');
  mkdirSync(temp, { recursive: true });
  const scratch = mkdtempSync(resolve(temp, 'storybook-live-'));
  const commit = 'a'.repeat(40);
  const previous = 'b'.repeat(40);
  const events: string[] = [];
  let liveReads = 0;
  try {
    await runDeployment({
      dryRun: false,
      keepRouting: true,
      commit,
      cloudflareOutputDir: resolve(scratch, 'output'),
      build: async () => {},
      smoke: async () => {},
      wrangler: async (args) => {
        events.push(args.slice(0, 2).join(' '));
        return args[1] === 'upload' ? 'Worker Version ID: ver-123' : 'deployed';
      },
      fetchBuild: async () => {
        events.push('read live revision');
        liveReads++;
        if (liveReads <= 2) return { commit: previous };
        if (liveReads === 3) throw new Error('HTTP 503');
        return { commit };
      },
      waitForLiveBuildRetry: async () => {
        events.push('wait');
      },
      isTreeClean: async () => [],
      print: (line) => {
        if (line.startsWith('Published')) events.push(line);
      },
    });
    expect(events).toEqual([
      'read live revision',
      'versions upload',
      'versions deploy',
      'read live revision',
      'wait',
      'read live revision',
      'wait',
      'read live revision',
      'Published ver-123',
    ]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
