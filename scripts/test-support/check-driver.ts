import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Keep synthetic checkouts self-contained, with the same standalone driver dependencies as a regular checkout. */
export function copyCheckDriver(root: string, gate = false): void {
  const scripts = resolve(import.meta.dir, '..');
  const files = [
    'remote-check.ts',
    'check-host/docker',
    'check-host-pressure.ts',
    'check-ssh.ts',
    'check-git.ts',
    'directory-lease.ts',
    'check-artifacts.ts',
    'check-output-tree.ts',
    'check-prepared-input-bounds.ts',
    'check-placement.ts',
    'check-source.ts',
    'check-custody.ts',
    'cross-media-dump-cache.ts',
    'datasets/dump-pins.ts',
  ];
  if (gate)
    files.push(
      'gate.ts',
      'gate-workspace-results.ts',
      'check-results.ts',
      'stack-run.ts',
      'stack-lease.ts',
      'test-lanes.ts',
    );
  for (const file of files) {
    const target = join(root, 'scripts', file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(scripts, file), target);
  }
}
