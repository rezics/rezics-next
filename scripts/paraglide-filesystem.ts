import * as fs from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Paraglide reads its compilation cache directly. Importing it into the translation
 * project as well makes every build read the accumulated output of earlier builds. */
export function paraglideFileSystem(project: string) {
  const compilerCache = join(fs.realpathSync(project), 'cache', 'paraglide-js');
  return {
    ...fs,
    readdirSync: new Proxy(fs.readdirSync, {
      apply(read, receiver, args: [fs.PathLike, ...unknown[]]) {
        const [path] = args;
        const directory = path instanceof URL ? fileURLToPath(path) : path.toString();
        // A Vite release root can reach the same project through a symlink.
        if (basename(directory) === 'paraglide-js' && fs.realpathSync(directory) === compilerCache) return [];
        return Reflect.apply(read, receiver, args);
      },
    }),
  };
}
