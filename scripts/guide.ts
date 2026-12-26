// Read the same module boundaries and task comparisons that owners maintain for source lookup and Storybook.
import { existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadManifest, MANIFEST_PATH, ownedModulesForPaths } from './architecture-map.ts';
import { decisions, findDecisions, matches } from './storybook/component-choices.ts';

const root = join(import.meta.dir, '..');

function ownerContext(path: string, all: boolean) {
  const file = relative(root, resolve(root, path));
  if (
    !file ||
    file === '..' ||
    file.startsWith('../') ||
    file.split('/').some((part) => ['.git', '.temp', 'node_modules'].includes(part))
  ) {
    throw new Error('Use a repository source path, for example apps/web/src/feeds/editor.tsx.');
  }
  const modules = ownedModulesForPaths(loadManifest(root), [file]);
  const documents = new Set<string>();
  function include(name: string) {
    if (existsSync(join(root, name))) documents.add(name);
  }
  const directory = existsSync(join(root, file)) && statSync(join(root, file)).isDirectory();
  if (!directory && /\.[^/]+$/.test(file)) include(file.replace(/\.[^/.]+$/, '.md'));
  const parent = directory ? file : dirname(file);
  for (let folder = parent; folder !== '.'; folder = dirname(folder)) {
    include(join(folder, 'AGENTS.md'));
    include(join(folder, 'README.md'));
  }
  // Start a new file with the examples its neighbors already demonstrate.
  const nearbyExamples = decisions.flatMap(({ task, rule, choices }) =>
    choices.flatMap(({ name, caller, webSource }) => {
      const source = webSource ? 'apps/web/src/' + webSource : caller;
      return source && dirname(source) === parent ? [{ task, rule, name, source }] : [];
    }),
  );
  return {
    path: file,
    documents: [...documents],
    nearbyExamples: nearbyExamples.length ? nearbyExamples : undefined,
    productAreas: 'docs/areas/README.md',
    manifest: MANIFEST_PATH,
    modules: modules.map(({ id, owner: engineeringOwner, publicEntries, allowedDependencies }) => {
      if (all || publicEntries.length <= 12) return { id, engineeringOwner, publicEntries, allowedDependencies };
      const nearby = publicEntries.filter((entry) => entry.startsWith(parent + '/'));
      return {
        id,
        engineeringOwner,
        nearbyEntries: nearby.slice(0, 12),
        totalEntries: publicEntries.length,
        more: 'Use --all to include every public entry and allowed dependency.',
      };
    }),
  };
}

async function guide(query: string, path?: string, all = false) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const context = path ? ownerContext(path, all) : undefined;
  if (!words.length) return context ?? { tasks: decisions.map(({ task }) => task) };
  // A fresh checkout can resolve ownership and list tasks before installing the UI parser.
  const { uiInventory } = await import('./storybook/ui-inventory.ts');
  const modules = uiInventory();
  const byName = new Map(modules.flatMap((item) => item.names.map((name) => [name, item] as const)));
  const tasks = findDecisions(words, ({ choices }) => choices.map(({ name }) => byName.get(name)?.entry ?? '')).map(
    ({ task, rule, choices, related, example, ui }) => ({
      task,
      rule,
      choices: choices.map(({ name, use, example, caller, webSource, webExample }) => {
        const item = byName.get(name);
        return {
          name,
          use,
          entry: webSource ? undefined : item?.entry,
          source: webSource ? 'apps/web/src/' + webSource : item && join('packages/ui', item.source),
          caller,
          story: (webSource || webExample ? 'web/' : 'ui/') + example,
        };
      }),
      related: { label: related, story: (ui ? 'ui/' : 'web/') + example },
    }),
  );
  // A raw import is a lead when a task comparison is missing. Keep both kinds of evidence distinct.
  const imports = tasks.length
    ? undefined
    : modules.filter(({ entry, names }) => matches([entry, ...names].join(' '), words));
  return {
    tasks,
    imports,
    context,
    hint: imports?.length === 0 ? 'Try fewer words or run bun run guide to list tasks.' : undefined,
  };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    options: { path: { type: 'string' }, help: { type: 'boolean' }, all: { type: 'boolean' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('bun run guide [UI task or export] [--path <repository file or directory>] [--all]');
    console.log(
      'List tasks without arguments. Use --path for local documents, nearby examples and mapped engineering owners.',
    );
    console.log('Use --all for the full entry and dependency lists of large modules.');
    console.log('bun run guide select --path apps/web/src/feeds/editor.tsx');
    console.log('bun run guide --path services/kernel/src/search/discovery.ts');
  } else {
    console.log(JSON.stringify(await guide(positionals.join(' '), values.path, values.all), null, 2));
  }
}
