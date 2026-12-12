import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

const scratch = join(import.meta.dir, '../../.temp');

// Each suite owns its cleanup list, including directories allocated before a fixture throws.
export function fixtureDirectories(prefix: string) {
  const paths: string[] = [];
  return {
    async create() {
      await mkdir(scratch, { recursive: true });
      const path = await mkdtemp(join(scratch, prefix));
      paths.push(path);
      return path;
    },
    async cleanup() {
      await Promise.all(paths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
    },
  };
}
