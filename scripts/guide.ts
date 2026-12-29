// Read the same module boundaries and task comparisons that owners maintain for source lookup and Storybook.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  fileRegistrations,
  loadManifest,
  MANIFEST_PATH,
  ownedModulesForPaths,
  productionOwnership,
} from './architecture-map.ts';
import { localDocumentLinks } from './docs-check.ts';
import { sourceCallers, sourceImportReview } from './architecture.ts';
import { acceptanceReferences } from './acceptance-references.ts';
import { capacityTerms, indexJourneys, inJourneyTopic, journeyPath, storybookOrigin } from './storybook/journeys.ts';
import { readJourneyDirectory } from './storybook/read-journeys.ts';
import { decisions, findDecisions, matches } from './storybook/component-choices.ts';

const root = join(import.meta.dir, '..');

/** Surface the nearest README's opening and the paragraph or table row naming this caller. */
export function handbookLinks(root: string, source: string, text: string, caller: string): string[] {
  let block = 0;
  let intro = true;
  const lines = text.split(/\r?\n/).map((line) => {
    if (/^(?:##+\s|\|)/.test(line)) intro = false;
    if (/^(?:\s*$|#+\s|\||[-*] )/.test(line)) block++;
    return { block, intro };
  });
  const related = new Set<number>();
  const references: { section: (typeof lines)[number]; address: string }[] = [];
  for (const local of localDocumentLinks(root, source, text)) {
    if (local.file === source) continue;
    const section = lines[local.line - 1]!;
    if (local.file === caller) related.add(section.block);
    if (local.file.startsWith('docs/') && local.file.endsWith('.md')) {
      references.push({ section, address: local.anchor ? `${local.file}#${local.anchor}` : local.file });
    }
  }
  const result = new Set<string>();
  for (const { section, address } of references) if (related.has(section.block)) result.add(address);
  // New scenarios also need the API agreement that the README links beside the existing owner.
  if (caller.endsWith('.stories.tsx'))
    for (const { address } of references) if (address.endsWith('#component-api-ownership')) result.add(address);
  for (const { section, address } of references) if (section.intro) result.add(address);
  return [...result];
}

// The engineering owner can serve a different product area. Follow the nearest
// README's introduction instead of guessing the contract from a module ID.
function handbook(documents: Set<string>, caller: string) {
  for (const file of documents) {
    if (!file.endsWith('/README.md')) continue;
    const links = handbookLinks(root, file, readFileSync(join(root, file), 'utf8'), caller);
    if (links.length) return links;
  }
}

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
  const manifest = loadManifest(root);
  const documents = new Set<string>();
  function include(name: string) {
    if (existsSync(join(root, name))) documents.add(name);
  }
  const directory = existsSync(join(root, file)) && statSync(join(root, file)).isDirectory();
  const production = directory ? undefined : productionOwnership(manifest, file);
  const modules = production?.modules ?? ownedModulesForPaths(manifest, [file]);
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
  // A source archive can still resolve ownership without Git history.
  let referencedBy;
  try {
    const references = directory ? [] : acceptanceReferences(root, [file]);
    if (references.length)
      referencedBy = references.map(({ inventory, line, rows, stories, outcomes, via }) => ({
        via,
        inventory,
        line,
        rows,
        stories: all ? stories : stories?.slice(0, 12),
        outcomes: all ? outcomes : outcomes?.slice(0, 12),
        ...(!all && stories && stories.length > 12 && { more: 'Use --all for every cited story export.' }),
        ...(!all && outcomes && outcomes.length > 12 && { more: 'Use --all for every mapped route outcome.' }),
      }));
  } catch {
    referencedBy = 'Unavailable outside a readable Git checkout.';
  }
  let directImports;
  let callers;
  if (!directory && !production?.issue && existsSync(join(root, file))) {
    try {
      directImports = sourceImportReview(root, manifest, file, all);
    } catch {
      directImports = 'Could not read direct imports or the boundary baseline. Ownership is still available.';
    }
    try {
      callers = sourceCallers(root, manifest, file, all);
    } catch {
      callers = { callerReview: 'Caller lookup unavailable. Review production, scripts, stories and tests directly.' };
    }
  }
  return {
    path: file,
    referencedBy,
    directImports,
    ...callers,
    documents: [...documents],
    handbook: handbook(documents, file),
    growth: 'docs/architecture/scale.md#bounded-operations',
    capacity: 'docs/design/README.md#research-and-capacity',
    nearbyExamples: nearbyExamples.length ? nearbyExamples : undefined,
    products: 'docs/products/README.md',
    productAreas: 'docs/areas/README.md',
    manifest: MANIFEST_PATH,
    ownershipIssue: production?.issue,
    registrations: fileRegistrations(manifest, [file]).get(file),
    modules: modules.map(({ id, owner: engineeringOwner, publicEntries, compositionEntries, allowedDependencies }) => {
      if (all || publicEntries.length + (compositionEntries?.length ?? 0) <= 12)
        return { id, engineeringOwner, publicEntries, compositionEntries, allowedDependencies };
      const nearby = publicEntries.filter((entry) => entry.startsWith(parent + '/'));
      return {
        id,
        engineeringOwner,
        nearbyEntries: nearby.slice(0, 12),
        totalEntries: publicEntries.length,
        ...(compositionEntries?.length && {
          nearbyCompositionEntries: compositionEntries.filter((entry) => entry.startsWith(parent + '/')).slice(0, 12),
          totalCompositionEntries: compositionEntries.length,
        }),
        more: 'Use --all to include every public entry and allowed dependency.',
      };
    }),
  };
}

// The family directories contain the same task rows in Git and on the site.
function productGuide(words: string[]) {
  const directory = 'docs/products';
  const map = directory + '/README.md';
  const scope = directory + '/scope.md';
  const families = readdirSync(join(root, directory), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => directory + '/' + name + '/README.md')
    .filter((file) => existsSync(join(root, file)))
    .sort();
  if (!words.length) return { map, scope, families, usage: 'bun run guide products <task>' };
  const results = families.flatMap((file) => {
    const source = readFileSync(join(root, file), 'utf8');
    const lines = source.split(/\r?\n/);
    const byLine = new Map<number, string[]>();
    for (const link of localDocumentLinks(root, file, source)) {
      const targets = byLine.get(link.line) ?? [];
      targets.push(link.anchor ? link.file + '#' + link.anchor : link.file);
      byLine.set(link.line, targets);
    }
    return lines.flatMap((line, index) => {
      if (!line.startsWith('| [') || !matches(line, words)) return [];
      const [task, outcome, boundary] = line
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .split('|')
        .slice(1)
        .map((cell) => cell.trim());
      return [{ task, outcome, boundary, file, line: index + 1, links: byLine.get(index + 1) }];
    });
  });
  return { map, scope, results };
}

async function guide(query: string, path?: string, all = false) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const context = path ? ownerContext(path, all) : undefined;
  if (!words.length)
    return (
      context ?? {
        tasks: decisions.map(({ task }) => task),
        products: 'bun run guide products',
        journeys: 'bun run guide journeys',
        capacity: 'bun run guide capacity',
      }
    );
  if (words[0]?.toLowerCase() === 'products') return { ...productGuide(words.slice(1)), context };
  const capacity = capacityTerms.includes(words[0]!.toLowerCase());
  if (capacity || words[0]?.toLowerCase() === 'journeys') {
    const origin = storybookOrigin + '/?path=';
    const { findJourneys, journeyTopics } = indexJourneys(readJourneyDirectory(root));
    const results = findJourneys(words.slice(1), capacity ? 'capacity' : undefined);
    return {
      guide: origin + journeyPath(capacity ? 'capacity' : undefined),
      ...(capacity
        ? {
            rule: 'docs/design/README.md#research-and-capacity',
            operation: 'docs/architecture/scale.md#from-a-step-to-a-complete-result',
          }
        : {}),
      topics: journeyTopics
        .filter(({ id }) => !results.length || results.some((item) => inJourneyTopic(item, id)))
        .map(({ id, title }) => ({ id, title, guide: origin + journeyPath(id) })),
      journeys: results.map(
        ({ id, title, topic, source, url, owner, access, task, expected, evidence, steps, capacity: boundary }) => ({
          id,
          title,
          topic,
          source,
          url,
          owner,
          access,
          task,
          expected,
          evidence,
          steps,
          ...(boundary && { boundary }),
        }),
      ),
      hint: results.length ? undefined : 'Try fewer words or use a topic ID from the list.',
      context,
    };
  }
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
    console.log('List tasks without arguments. Use --path for owner documents, acceptance references and examples.');
    console.log('Use --all for all cited stories, module entries, dependencies and caller locations.');
    console.log('bun run guide products [task]');
    console.log('bun run guide journeys [topic, task, Handbook heading, story ID or URL]');
    console.log('bun run guide capacity [topic, task or story ID] [--path <caller>]');
    console.log('bun run guide journeys time loop');
    console.log('bun run guide select --path apps/web/src/feeds/editor.tsx');
    console.log('bun run guide --path services/kernel/src/search/discovery.ts');
  } else {
    console.log(JSON.stringify(await guide(positionals.join(' '), values.path, values.all), null, 2));
  }
}
