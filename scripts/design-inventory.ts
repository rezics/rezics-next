// Discovery leads only. Keep human assignments outside regenerated reports.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { catalogueSources } from '../apps/web/.storybook/catalogues';
import { loadManifest, moduleIdForFile, packageRoots, resolveSpecifier } from './architecture';
import { decisionInventory } from './design-decision-inventory';
import { collectModuleSpecifiers } from './workspace-imports';

const root = dirname(import.meta.dir);
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16e6 }).trimEnd();
const prefix = process.env.DESIGN_INVENTORY ?? 'inventory';
if (!/^[a-z0-9_-]+$/.test(prefix)) throw new Error('Use a simple inventory name');
const out = join(dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir')), '.temp/design/surface-map');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const files = new Set(
  git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .split('\0')
    .filter((f) => f && existsSync(join(root, f)))
    .sort(),
);
const manifest = loadManifest(root);
const packages = packageRoots(root, manifest);
const owners = new Map(manifest.modules.map((m) => [m.id, m.owner]));
const area = (f: string) =>
  f
    .split('/')
    .slice(0, /^(apps|packages|services|tools)\//.test(f) ? 2 : 1)
    .join('/');
const link = (f: string) => '[' + f + '](<' + relative(out, join(root, f)) + '>)';
const ledger = join(out, 'assignments.tsv');
const assignments = new Map<string, string>();
if (existsSync(ledger))
  for (const line of read(ledger).split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const [file, owner, journal] = line.split('\t');
    if (!file || !owner || !journal || assignments.has(file))
      throw new Error('Expected unique source, owner and journal separated by tabs in ' + ledger);
    assignments.set(file, owner + ' · ' + journal);
  }

type Entry = { type: string; id: string; importPath: string };
const indexes = new Map<string, string>();
const cases = new Map<string, string[]>();
const missing: string[] = [];
for (const arg of process.argv.slice(2)) {
  const id = arg.split('=')[0]!;
  const cat = catalogueSources.find((c) => c.id === id);
  const path = arg.slice(id.length + 1);
  if (!cat || !path || indexes.has(id)) throw new Error('Pass catalogue=file once per saved index.json');
  indexes.set(id, resolve(path));
  const entries: Entry[] = Object.values(JSON.parse(read(resolve(path))).entries);
  for (const e of entries) {
    if (e.type !== 'story') continue;
    const file = join(cat.workspace, e.importPath);
    if (!files.has(file) || !cat.sources.some((s) => file.startsWith(s + '/src/'))) {
      missing.push(id + ' ' + e.id + ' ' + file);
      continue;
    }
    if (!cases.has(file)) cases.set(file, []);
    cases.get(file)!.push(e.id);
  }
}

const imports = new Map<string, string[]>();
const callers = new Map<string, string[]>();
const stories = new Map<string, string>();
const paths = new Map<string, string[]>();
const kinds = new Map<string, string>();
const routes = new Map<string, string>();
const add = (map: Map<string, string[]>, key: string, value: string) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key)!.push(value);
};
function routeKind(source: string, path: string) {
  if (!path.startsWith('/')) return path === '__root' ? 'root' : 'unresolved';
  if (/\bcomponent:\s*Outlet\b/.test(source)) return 'outlet';
  if (/\bcomponent:\s*\(\) => null/.test(source)) return 'null';
  if (/\bcomponent:/.test(source)) return 'component';
  return /\bserver:/.test(source) ? 'server' : 'no component';
}
const address = (path: string) => path.replaceAll('_/', '/').replace(/(.)\/$/, '$1');
for (const f of files) {
  if (/\.(stories\.tsx|mdx)$/.test(f)) {
    const cat = catalogueSources.find((c) => c.sources.some((s) => f.startsWith(s + '/src/')));
    stories.set(f, cat?.id ?? 'special');
    kinds.set(f, f.endsWith('.mdx') ? 'guide' : 'story');
  } else if (f.includes('/.storybook/')) kinds.set(f, 'catalogue');
  else if (/\/(tests?|fixtures|androidTest)\/|\.(test|spec)\./.test(f)) continue;
  else if (
    f.startsWith('apps/') &&
    !f.includes('/scripts/') &&
    /(?:\.html|\/manifest\.json|AndroidManifest\.xml|\/(?:main|preload|protocol|shell|worker|client|router)\.(?:tsx?|rs)|\.java)$/.test(
      f,
    )
  )
    kinds.set(f, 'host');
  if (!/^(apps|packages|services|tools|scripts)\/.*\.tsx?$/.test(f)) continue;
  const source = read(f);
  for (const spec of new Set(collectModuleSpecifiers(f, source))) {
    for (const dep of resolveSpecifier(root, f, spec, packages, files)) {
      add(imports, f, dep);
      add(callers, dep, f);
    }
  }
  if (
    f.startsWith('apps/') &&
    !kinds.has(f) &&
    !f.includes('/stories/') &&
    /\b(?:createRoot|hydrateRoot)\(/.test(source) &&
    f.endsWith('.tsx')
  )
    kinds.set(f, 'host');
  if (stories.has(f)) {
    for (const match of source.matchAll(/\bpath\s*=\s*\{?["'](\/[^"'?#]*)(?:[?#]|["'](?!\s*\+))/g))
      add(paths, area(f) + address(match[1]!), f);
  } else if (f.includes('/src/routes/') && !f.includes('/-')) {
    const path = source.match(/createFileRoute\(['"]([^'"]+)/)?.[1];
    const id = path ?? (f.includes('__root.') ? '__root' : 'unresolved');
    routes.set(f, id);
    kinds.set(f, routeKind(source, id));
  } else if (!kinds.has(f) && f.endsWith('.tsx') && !f.includes('/stories/')) {
    kinds.set(
      f,
      /<(?:\w*?(?:Dialog|Drawer|Sheet|Popover|Modal|Overlay|DropdownMenu)|dialog)\b|role=["'](?:alert)?dialog["']/.test(
        source,
      )
        ? 'overlay lead'
        : 'view lead',
    );
  }
}

// A concrete example such as /feeds/books can exercise /feeds_/$feedId.
const routedExamples = new Map<string, string[]>();
const exampleRoutes = new Map<string, string[]>();
const addresses = new Set([...routes].map(([f, id]) => area(f) + address(id)));
for (const [file, id] of routes) {
  const pattern = area(file) + address(id);
  const segments = pattern.split('/');
  for (const [path, sources] of paths) {
    if (path !== pattern) {
      if (!pattern.includes('$') || addresses.has(path)) continue;
      const parts = path.split('/');
      if (parts.length !== segments.length || !segments.every((part, i) => part === parts[i] || /^\$\w+$/.test(part)))
        continue;
    }
    for (const story of sources) {
      add(routedExamples, file, story);
      add(exampleRoutes, story, file);
    }
  }
}

const sourceFile = prefix + '.generated.tsv';
const decisionFile = prefix + '.decisions.generated.tsv';
const decisions = decisionInventory(new Set([...files].filter((f) => lstatSync(join(root, f)).isFile())), read, area);
const report = [
  '# Interface sources',
  git('rev-parse', 'HEAD') + (git('status', '--porcelain') ? ' + local edits' : ''),
  root,
  'Open ' +
    link('ref/web/route-inventory.md') +
    ' for scenarios. See ' +
    sourceFile +
    ' for all files, imports and callers. Assignment gaps do not establish review status.',
  'Find example — check helpers and composed states before adding a story. Trace examples — open the listed sources and follow another caller in the TSV. For hosts, check native entry and return even when a story exists.',
  'See ' +
    decisionFile +
    ' for ' +
    decisions.leads +
    ' decision leads in ' +
    decisions.checked +
    ' inspected files. Join by source to find owners, callers and examples. Inspect each journey after the last choice before counting a problem.',
  '## Catalogues',
];
for (const cat of catalogueSources) {
  const sources = [...stories.keys()].filter((f) => stories.get(f) === cat.id && kinds.get(f) === 'story');
  const count = sources.reduce((n, f) => n + (cases.get(f)?.length ?? 0), 0);
  report.push(
    '- ' +
      link(cat.workspace + '/.storybook/main.ts') +
      ' · ' +
      cat.id +
      ' · ' +
      sources.length +
      ' story files · ' +
      (indexes.has(cat.id) ? count + ' indexed cases from ' + indexes.get(cat.id) : 'index absent'),
  );
}
const rows = [
  'source\tarea\tmodule\towner\tkind\troute\tcatalogue\tcases\timports\tcallers\texample leads\tother caller samples\tassignment',
];
const groups = new Map<string, string[]>();
const totals = new Map<string, number>();
for (const f of files) {
  const module = moduleIdForFile(f, manifest) ?? '';
  const owner = owners.get(module) ?? '';
  const kind = kinds.get(f) ?? 'support';
  const path = routes.get(f);
  const deps = imports.get(f) ?? [];
  const examples = new Set((callers.get(f) ?? []).filter((c) => stories.has(c)));
  // Only suggest shared renderer imports for routed components. Shell controls connect unrelated pages.
  if (kind === 'component')
    for (const dep of deps) {
      if (!dep.endsWith('.tsx') || area(dep) !== area(f) || /\/(frame\.|shell\/|stories\/)/.test(dep)) continue;
      for (const caller of callers.get(dep) ?? []) if (stories.has(caller)) examples.add(caller);
    }
  for (const story of routedExamples.get(f) ?? []) examples.add(story);
  examples.delete(f);
  const cat = stories.get(f);
  const follow = cat
    ? deps
        .filter((d) => d.endsWith('.tsx') && !d.includes('/stories/'))
        .flatMap((d) =>
          (callers.get(d) ?? [])
            .filter((c) => !stories.has(c) && !assignments.has(c) && !c.includes('/stories/'))
            .slice(0, 3),
        )
    : [];
  rows.push(
    [
      f,
      area(f),
      module,
      owner,
      kind,
      path,
      cat,
      cases.get(f)?.join(' '),
      deps.join(' '),
      callers.get(f)?.join(' '),
      [...examples].join(' '),
      [...new Set([...(exampleRoutes.get(f) ?? []), ...follow])].filter((c) => !assignments.has(c)).join(' '),
      assignments.get(f),
    ].join('\t'),
  );
  totals.set(area(f), (totals.get(area(f)) ?? 0) + 1);
  if (assignments.has(f)) continue;
  let gap = '';
  if (kind === 'story' && cat && indexes.has(cat) && !cases.has(f)) gap = 'Check index';
  else if (kind === 'component' || kind === 'overlay lead' || kind === 'host')
    gap = examples.size ? 'Trace examples' : 'Find example';
  else if (path) gap = 'Check parent or destination';
  if (gap)
    add(
      groups,
      [gap, area(f), kind, path && kind === 'component' ? address(path).split('/')[1] || 'home' : '']
        .filter(Boolean)
        .join(' · '),
      '- ' + (path ?? '') + ' ' + link(f) + ' ' + owner + ' ' + [...examples].slice(0, 2).map(link).join(' '),
    );
}
report.push(
  '## Source areas',
  ...[...totals]
    .filter(([a]) => !a.startsWith('.') && !files.has(a))
    .map(([a, n]) => '- ' + link(a) + ' · ' + n + ' files'),
);
report.push(
  '## Assigned sources',
  ...[...assignments].map(([f, n]) => '- ' + (files.has(f) ? link(f) : 'Missing ' + f) + ' · ' + n),
);
if (missing.length) report.push('## Unmatched index entries', ...missing);
for (const [title, items] of [...groups].sort(([a], [b]) => a.localeCompare(b)))
  report.push('## ' + title + ' (' + items.length + ')', ...items);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, sourceFile), rows.join('\n') + '\n');
writeFileSync(join(out, decisionFile), decisions.tsv);
writeFileSync(join(out, prefix + '.generated.md'), report.join('\n\n') + '\n');
console.log(join(out, prefix + '.generated.md'), join(out, sourceFile), join(out, decisionFile));
