import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const scratch = join(import.meta.dirname, '../.temp');

export function desktopProfile(prefix: string, entry?: string) {
  return async (run: (path: string, profile: string) => void | Promise<void>) => {
    mkdirSync(scratch, { recursive: true, mode: 0o700 });
    const profile = mkdtempSync(join(realpathSync(scratch), prefix));
    try {
      await run(entry ? join(profile, entry) : profile, profile);
    } finally {
      rmSync(profile, { force: true, recursive: true });
    }
  };
}
