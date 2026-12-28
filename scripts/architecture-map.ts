// Reading a checked-in module map does not require the source parser.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ArchitectureManifest, ArchitectureModule, ModuleKind, SourceRoot } from './architecture.ts';

export const MANIFEST_PATH = 'docs/architecture/modules.json';
export const MODULE_MAP_POINTER = 'Other modules: docs/architecture/modules.json';
export const MODULE_MAP_TRUNCATION = '... more modules: read docs/architecture/modules.json';
export const MAX_MODULE_MAP_CHARACTERS = 6_800;

const COMPACT_KIND: Record<ModuleKind, string> = {
  contract: 't',
  core: 'c',
  application: 'a',
  adapter: 'd',
  'composition root': 'r',
  'UI/transport library': 'u',
};

const MODULE_MAP_LEGEND =
  'row module|kind|public entries|allowed dependencies|owner; kind t=contract,c=core,a=app,d=adapter,r=root,u=ui; ' +
  'path k=kernel,w=web,p=package,@=rezics; - = none';

const SELECTED_MODULE_MAP_LEGEND =
  'row module|kind|public entries|allowed dependencies|owner; kind t=contract,c=core,a=app,d=adapter,r=root,u=ui; ' +
  'path k=kernel,w=web,p=package,@=rezics; dir:{...}; - = none';

const globCache = new Map<string, RegExp>();

export function globRegex(pattern: string): RegExp {
  const cached = globCache.get(pattern);
  if (cached) return cached;
  let source = '^';
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index]!;
    if (character === '*') {
      if (pattern[index + 1] === '*') {
        index += 1;
        if (pattern[index + 1] === '/') {
          index += 1;
          source += '(?:.*/)?';
        } else {
          source += '.*';
        }
      } else {
        source += '[^/]*';
      }
    } else if ('\\.+?^${}()|[]'.includes(character)) {
      source += `\\${character}`;
    } else {
      source += character;
    }
  }
  const result = new RegExp(`${source}$`);
  globCache.set(pattern, result);
  return result;
}

export function matchesAny(path: string, patterns: string[] | undefined): boolean {
  return (patterns ?? []).some((pattern) => globRegex(pattern).test(path));
}

// Keep working-tree enumeration and the captured Git tree on the same boundary.
// A workspace can declare an individual entry point beside unrelated build outputs.
export function isRootCandidate(path: string, sourceRoot: SourceRoot): boolean {
  const base = sourceRoot.path.replace(/\/$/, '');
  if (path !== base && !path.startsWith(base + '/')) return false;
  return !matchesAny(path, sourceRoot.exclude);
}

export function isIncludedByRoot(path: string, sourceRoot: SourceRoot): boolean {
  return isRootCandidate(path, sourceRoot) && sourceRoot.extensions.some((extension) => path.endsWith(extension));
}

export function moduleForFile(path: string, manifest: ArchitectureManifest): ArchitectureModule[] {
  return manifest.modules.filter((module) => matchesAny(path, module.paths) && !matchesAny(path, module.excludes));
}

// Consider new workspace source directories even before their first architecture entry.
// A declared root owns its file filters. Top-level tools and native hosts have no implicit JS root.
export function missingWorkspaceRoot(manifest: ArchitectureManifest, file: string): string | undefined {
  const directory = file.match(/^((?:apps|packages|services)\/[^/]+\/src)\/.+\.(?:[cm]?[jt]sx?)$/)?.[1];
  if (!directory || /(?:^|\/)(?:fixtures|stories|tests?)\/|\.(?:test|spec|stories)\./.test(file)) return;
  if (!manifest.sourceRoots.some(({ path }) => file === path || file.startsWith(path + '/'))) return directory;
}

export function ownershipIssue(owners: readonly ArchitectureModule[]): string | undefined {
  if (!owners.length) return 'production file belongs to no declared module';
  if (owners.length > 1) return 'production file belongs to multiple modules: ' + owners.map(({ id }) => id).join(', ');
}

// A directory lookup can offer nearby modules. For a production file use exactly the
// owners the checker sees, even before a new workspace has a manifest entry.
export function productionOwnership(manifest: ArchitectureManifest, file: string) {
  const missing = missingWorkspaceRoot(manifest, file);
  if (missing) return { modules: [], issue: 'missing source root for ' + missing };
  if (!manifest.sourceRoots.some((root) => isIncludedByRoot(file, root))) return;
  const modules = moduleForFile(file, manifest);
  return { modules, issue: ownershipIssue(modules) };
}

/** Only exact registrations need an edit when a file moves. Directory rules still apply to siblings. */
export function fileRegistrations(manifest: ArchitectureManifest, files: readonly string[]) {
  const requested = new Set(files);
  const matches = new Map<string, string[]>();
  const record = (path: string, label: string) => {
    if (requested.has(path)) matches.set(path, [...(matches.get(path) ?? []), label]);
  };
  for (const root of manifest.sourceRoots) record(root.path, 'sourceRoots');
  for (const module of manifest.modules) {
    for (const field of ['paths', 'excludes', 'publicEntries', 'compositionEntries', 'postgresPaths'] as const) {
      for (const entry of module[field] ?? []) record(entry, module.id + '.' + field);
    }
  }
  return matches;
}

function compactModuleId(id: string): string {
  return id.replace(/^kernel-/, 'k').replace(/^web-/, 'w');
}

function compactPublicEntry(entry: string): string {
  if (entry.startsWith('@rezics/')) return entry.replace('@rezics/', '@/');
  return entry
    .replace(/^services\/kernel\/src\//, 'k/')
    .replace(/^apps\/web\/src\//, 'w/')
    .replace(/^packages\//, 'p/');
}

function pathPrefix(pattern: string): string {
  return pattern
    .replace(/\/\*\*$/, '')
    .replace(/\/\*$/, '')
    .replace(/\*$/, '')
    .replace(/\/$/, '');
}

function normalizeSourcePath(path: string): string {
  return path.trim().replaceAll('\\', '/').replace(/^\.\//, '');
}

function prefixesOverlap(sourcePrefix: string, modulePrefix: string): boolean {
  return (
    sourcePrefix === modulePrefix ||
    sourcePrefix.startsWith(`${modulePrefix}/`) ||
    modulePrefix.startsWith(`${sourcePrefix}/`)
  );
}

function coveredByExclude(sourcePrefix: string, excludes: string[] | undefined): boolean {
  return (excludes ?? []).some((pattern) => {
    const excluded = pathPrefix(pattern);
    return sourcePrefix === excluded || sourcePrefix.startsWith(`${excluded}/`);
  });
}

function matchesPublicEntry(module: ArchitectureModule, path: string): boolean {
  return [...module.publicEntries, ...(module.compositionEntries ?? [])].some((entry) => {
    if (entry === path) return true;
    const compact = compactPublicEntry(entry);
    if (compact === path) return true;
    return globRegex(entry).test(path) || globRegex(compact).test(path);
  });
}

function moduleOwnsPath(module: ArchitectureModule, path: string): boolean {
  if (matchesPublicEntry(module, path)) return true;
  const sourcePrefix = pathPrefix(path);
  if (coveredByExclude(sourcePrefix, module.excludes)) return false;
  if (matchesAny(path, module.paths)) return true;
  return module.paths.some((pattern) => prefixesOverlap(sourcePrefix, pathPrefix(pattern)));
}

function groupPathEntries(entries: readonly string[]): string[] {
  const byDirectory = new Map<string, string[]>();
  const rest: string[] = [];
  for (const entry of entries) {
    const slash = entry.lastIndexOf('/');
    if (slash <= 0) {
      rest.push(entry);
      continue;
    }
    const directory = entry.slice(0, slash);
    const base = entry.slice(slash + 1);
    const grouped = byDirectory.get(directory) ?? [];
    grouped.push(base);
    byDirectory.set(directory, grouped);
  }
  const compact: string[] = [];
  for (const directory of [...byDirectory.keys()].sort()) {
    const bases = byDirectory.get(directory)!.sort();
    compact.push(bases.length === 1 ? `${directory}/${bases[0]!}` : `${directory}:{${bases.join(',')}}`);
  }
  return [...compact, ...rest.sort()];
}

interface PathNode {
  files: string[];
  directories: Map<string, PathNode>;
}

function compactPathEntries(entries: readonly string[]): string[] {
  const root: PathNode = { files: [], directories: new Map() };
  for (const entry of entries) {
    const parts = entry.split('/');
    if (parts.length === 1) {
      root.files.push(entry);
      continue;
    }
    let node = root;
    for (const directory of parts.slice(0, -1)) {
      let child = node.directories.get(directory);
      if (!child) {
        child = { files: [], directories: new Map() };
        node.directories.set(directory, child);
      }
      node = child;
    }
    node.files.push(parts[parts.length - 1]!);
  }

  function render(node: PathNode): string {
    const files = node.files.slice().sort();
    const directories = [...node.directories.entries()]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([name, child]) => `${name}:{${render(child)}}`);
    return [...files, ...directories].join(',');
  }

  const compact = render(root);
  return compact ? [compact] : [];
}

function moduleEntryLabel(module: ArchitectureModule, compactDirectories = false): string {
  const entries = module.publicEntries;
  const byPackage = new Map<string, string[]>();
  const other: string[] = [];
  for (const original of entries) {
    const entry = compactPublicEntry(original);
    if (entry.startsWith('@')) {
      const slashAt = entry.indexOf('/');
      const secondSlash = entry.indexOf('/', slashAt + 1);
      const prefix = secondSlash < 0 ? entry : entry.slice(0, secondSlash);
      const suffix = secondSlash < 0 ? '.' : entry.slice(secondSlash + 1);
      const values = byPackage.get(prefix) ?? [];
      values.push(suffix);
      byPackage.set(prefix, values);
    } else {
      other.push(entry);
    }
  }
  const compact = [...byPackage.entries()].map(([prefix, values]) => {
    const sorted = values.sort();
    return sorted.length === 1 && sorted[0] === '.' ? prefix : `${prefix}:{${sorted.join(',')}}`;
  });
  const group = compactDirectories ? compactPathEntries : groupPathEntries;
  const labels = [...compact, ...group(other)];
  if (module.compositionEntries?.length)
    labels.push('root-only{' + group(module.compositionEntries.map(compactPublicEntry)).join(',') + '}');
  return labels.join(',') || '-';
}

function moduleMapRow(module: ArchitectureModule, compactDirectories = false): string {
  const dependencies = module.allowedDependencies.map(compactModuleId).sort().join(',') || '-';
  return [
    compactModuleId(module.id),
    COMPACT_KIND[module.kind],
    moduleEntryLabel(module, compactDirectories) || '-',
    dependencies,
    module.owner,
  ].join('|');
}

function compareModuleId(left: ArchitectureModule, right: ArchitectureModule): number {
  return left.id.localeCompare(right.id);
}

function renderModuleMap(
  modules: readonly ArchitectureModule[],
  compactDirectories = false,
): { legend: string; rows: string[]; text: string } {
  const legend = compactDirectories ? SELECTED_MODULE_MAP_LEGEND : MODULE_MAP_LEGEND;
  const rows = modules
    .slice()
    .sort(compareModuleId)
    .map((module) => moduleMapRow(module, compactDirectories));
  return { legend, rows, text: [legend, ...rows].join('\n') };
}

function fitRows(legend: string, rows: readonly string[], suffix: string, truncation: string): string {
  const extra = suffix ? `\n${suffix}` : '';
  const omitted = `\n${truncation}`;
  let kept = legend;
  for (const row of rows) {
    if (kept.length + 1 + row.length + omitted.length + extra.length > MAX_MODULE_MAP_CHARACTERS)
      return kept + omitted + extra;
    kept += `\n${row}`;
  }
  return kept + extra;
}

export function ownedModulesForPaths(manifest: ArchitectureManifest, paths: readonly string[]): ArchitectureModule[] {
  const owned = new Map<string, ArchitectureModule>();
  for (const raw of paths) {
    const path = normalizeSourcePath(raw);
    if (!path) continue;
    for (const module of manifest.modules) {
      if (moduleOwnsPath(module, path)) owned.set(module.id, module);
    }
  }
  return [...owned.values()].sort(compareModuleId);
}

export function modulesForPaths(manifest: ArchitectureManifest, paths: readonly string[]): ArchitectureModule[] {
  const byId = new Map(manifest.modules.map((module) => [module.id, module]));
  const selected = new Map<string, ArchitectureModule>();
  for (const module of ownedModulesForPaths(manifest, paths)) {
    selected.set(module.id, module);
    for (const dependency of module.allowedDependencies) {
      const resolved = byId.get(dependency);
      if (resolved) selected.set(resolved.id, resolved);
    }
  }
  return [...selected.values()].sort(compareModuleId);
}

export function formatModuleMap(manifest: ArchitectureManifest, paths?: readonly string[]): string {
  if (!paths) {
    const { legend, rows, text } = renderModuleMap(manifest.modules);
    if (text.length <= MAX_MODULE_MAP_CHARACTERS) return text;
    return fitRows(legend, rows, '', MODULE_MAP_TRUNCATION);
  }
  const selected = modulesForPaths(manifest, paths);
  const { text } = renderModuleMap(selected, true);
  const complete = `${text}\n${MODULE_MAP_POINTER}`;
  if (complete.length <= MAX_MODULE_MAP_CHARACTERS) return complete;
  // The owned rows already name every allowed dependency. Read those dependencies' entries on demand.
  const owned = renderModuleMap(ownedModulesForPaths(manifest, paths), true);
  return `${owned.text}\n${MODULE_MAP_POINTER}`;
}

export function loadManifest(rootInput: string): ArchitectureManifest {
  return JSON.parse(readFileSync(join(resolve(rootInput), MANIFEST_PATH), 'utf8')) as ArchitectureManifest;
}
