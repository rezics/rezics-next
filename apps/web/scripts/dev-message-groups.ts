import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, resolve, sep } from 'node:path';
import { rolldown } from 'rolldown';

export const devMessagePrefix = 'virtual:rezics-message-group/';
const internalPrefix = '\0' + devMessagePrefix;
const maxGroupLeaves = 16;

/** Combine generated leaves into stable feature groups while keeping their shared request-local runtime external. */
export function devMessageGroups(appRoot: string, leaves: Iterable<string>) {
  const directory = resolve(appRoot, 'src/paraglide/messages');
  const output = resolve(appRoot, '.temp/dev-message-groups');
  const members = new Map<string, string[]>();
  const groupByLeaf = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const leaf of [...new Set(leaves)].sort()) {
    const [feature, subject] = basename(leaf, '.js').split('_', 2);
    const prefix = subject ? feature + '_' + subject[0] : feature!;
    // Bundled dev retains every export of an imported module for HMR.
    // Keep neighboring message IDs together without loading an entire feature for one label.
    const count = counts.get(prefix) ?? 0;
    const part = Math.floor(count / maxGroupLeaves);
    const key = part === 0 ? prefix : `${prefix}~${part}`;
    counts.set(prefix, count + 1);
    groupByLeaf.set(leaf, key);
    const group = members.get(key) ?? [];
    group.push(leaf);
    members.set(key, group);
  }

  async function compile(keys: Iterable<string>) {
    const build = await rolldown({
      cwd: directory,
      input: [...keys].map((key) => internalPrefix + key),
      makeAbsoluteExternalsRelative: false,
      plugins: [
        {
          name: 'generated-message-leaves',
          resolveId(id, importer) {
            if (id.startsWith(internalPrefix)) return id;
            if (importer?.startsWith(internalPrefix)) return resolve(directory, id);
            if (importer && id.startsWith('.')) {
              const file = resolve(dirname(importer), id);
              if (!file.startsWith(directory + sep))
                return {
                  id:
                    '/' +
                    file
                      .slice(appRoot.length + 1)
                      .split(sep)
                      .join('/'),
                  external: true,
                };
            }
          },
          load(id) {
            if (id.startsWith(internalPrefix))
              return members
                .get(id.slice(internalPrefix.length))!
                .map((leaf) => 'export * from ' + JSON.stringify('./' + leaf) + ';')
                .join('\n');
          },
        },
      ],
    });
    try {
      const result = await build.generate({ format: 'es', minify: true, sourcemap: false });
      const sources = new Map<string, string>();
      for (const chunk of result.output) {
        if (chunk.type !== 'chunk' || !chunk.facadeModuleId?.startsWith(internalPrefix))
          throw new Error('Expected an independent generated message group');
        sources.set(chunk.facadeModuleId.slice(internalPrefix.length), chunk.code);
      }
      return sources;
    } finally {
      await build.close();
    }
  }

  // Real output paths let both the native bundled client and the Worker watch individual groups.
  // Publish only changed bytes; readers always see either the previous complete module or the next.
  async function publish(keys: Iterable<string>) {
    const sources = await compile(keys);
    await mkdir(output, { recursive: true });
    for (const [key, source] of sources) {
      const file = resolve(output, key + '.js');
      const previous = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (previous === source) continue;
      const next = file + '.' + randomUUID() + '.tmp';
      await writeFile(next, source);
      await rename(next, file);
    }
  }
  const requested = new Map<string, Promise<void> | undefined>();
  let tail = Promise.resolve();
  let next: { keys: Set<string>; done: Promise<void> } | undefined;

  function schedule(key: string, refresh = false): Promise<void> {
    const existing = requested.get(key);
    if (existing && !refresh) return existing;
    if (!next) {
      const keys = new Set<string>();
      const done = tail.then(async () => {
        next = undefined;
        await publish(keys);
      });
      // A failed compile can be retried. A later refresh may already own the same group.
      tail = done.catch(() => {
        for (const key of keys) if (requested.get(key) === done) requested.set(key, undefined);
      });
      next = { keys, done };
    }
    next.keys.add(key);
    requested.set(key, next.done);
    return next.done;
  }
  return {
    specifier(leaf: string) {
      const key = groupByLeaf.get(leaf);
      if (!key) throw new Error(`Unknown generated message leaf: ${leaf}`);
      return devMessagePrefix + key;
    },
    barrel() {
      return [...members.keys()]
        .map((key) => 'export * from ' + JSON.stringify(devMessagePrefix + key) + ';')
        .join('\n');
    },
    async resolve(key: string) {
      if (!members.has(key)) return;
      await schedule(key);
      return resolve(output, key + '.js');
    },
    async refresh(leaves: Iterable<string>) {
      const keys = new Set<string>();
      for (const leaf of leaves) {
        const key = groupByLeaf.get(leaf);
        if (key && requested.has(key)) keys.add(key);
      }
      await Promise.all(Array.from(keys, (key) => schedule(key, true)));
    },
  };
}
