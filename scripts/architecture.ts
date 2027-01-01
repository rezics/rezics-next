import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  lstatSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import type { Node, Program } from 'oxc-parser';

import {
  type AddedBinding,
  type RemovedBindings,
  changedBindings,
  changedImports,
  namedUses,
  providerBindings,
  syntaxParser,
} from './module-values.ts';

export type ModuleKind = 'contract' | 'core' | 'application' | 'adapter' | 'composition root' | 'UI/transport library';

export interface SourceRoot {
  path: string;
  extensions: string[];
  exclude?: string[];
  /** Public or private import targets produced from other inputs, never parsed as source. */
  generatedEntries?: string[];
}

export interface ArchitectureModule {
  id: string;
  kind: ModuleKind;
  owner: string;
  paths: string[];
  excludes?: string[];
  publicEntries: string[];
  /** Exact source files offered only to composition roots that already depend on this module. */
  compositionEntries?: string[];
  allowedDependencies: string[];
  capabilities: string[];
  postgresPaths?: string[];
}

export interface ArchitectureManifest {
  version: number;
  sourceRoots: SourceRoot[];
  modules: ArchitectureModule[];
}

export interface ImportEdge {
  specifier: string;
  kind: 'value' | 'type';
  ordinal: number;
  line: number;
  column: number;
  targets: string[];
}

export interface ArchitectureGraph {
  version: 1;
  manifestHash: string;
  environmentHash: string;
  hashes: Record<string, string>;
  imports: Record<string, ImportEdge[]>;
  parseErrors: string[];
}

export interface BoundaryViolation {
  rule: string;
  file: string;
  edge: string;
}

export interface BoundaryGroup {
  owner: string;
  reason: string;
  violations: BoundaryViolation[];
}

export interface BoundaryBaseline {
  version: number;
  modules: Record<string, BoundaryGroup>;
}

export interface AuditResult {
  errors: string[];
  warnings: string[];
  violations: BoundaryViolation[];
  unusedBaseline: Set<string>;
  complete: boolean;
}

export {
  MANIFEST_PATH,
  MAX_MODULE_MAP_CHARACTERS,
  MODULE_MAP_POINTER,
  MODULE_MAP_TRUNCATION,
  formatModuleMap,
  loadManifest,
  modulesForPaths,
} from './architecture-map.ts';
import {
  MANIFEST_PATH,
  formatModuleMap,
  globRegex,
  loadManifest,
  matchesAny,
  ownedModulesForPaths,
  moduleForFile,
  ownershipIssue,
  missingWorkspaceRoot,
  isIncludedByRoot,
  isRootCandidate,
} from './architecture-map.ts';
export const BASELINE_PATH = 'docs/architecture/boundary-baseline.json';
const CACHE_PATH = '.temp/architecture/graph.json';
const KINDS = new Set<ModuleKind>([
  'contract',
  'core',
  'application',
  'adapter',
  'composition root',
  'UI/transport library',
]);
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs']);
const DATA_EXTENSIONS = new Set(['.json', '.webp', '.svg', '.css']);
const EMITTED_SOURCE_EXTENSIONS: Record<string, string[]> = {
  '.js': ['.ts', '.tsx', '.d.ts', '.js'],
  '.jsx': ['.tsx', '.ts', '.d.ts', '.jsx'],
  '.mjs': ['.mts', '.d.mts', '.mjs'],
  '.cjs': ['.cts', '.d.cts', '.cjs'],
};
const FORBIDDEN_PACKAGES = new Set(['elysia', 'pg', 'react', 'react-dom']);
const NODE_BUILTINS = new Set([
  'assert',
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'http',
  'https',
  'module',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'stream',
  'timers',
  'url',
  'util',
  'worker_threads',
]);

const pathMappingsCache = new Map<string, { baseUrl: string; paths: Record<string, string[]> }>();
const transpilerCache = new Map<string, Bun.Transpiler>();
const jsonCache = new Map<string, Record<string, unknown> | undefined>();
let snapshotReader: ((absolute: string) => string | null) | undefined;

function slash(path: string): string {
  return path.split(sep).join('/');
}

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

// This optional projection supports Git's SHA-1 object format only. Its integrity
// check, like the normal architecture graph, uses SHA-256.
function gitBlobId(value: Uint8Array | string) {
  return createHash('sha1')
    .update('blob ' + Buffer.byteLength(value) + '\0')
    .update(value)
    .digest('hex');
}

function canonical(value: unknown): string {
  return JSON.stringify(value);
}

function readText(path: string): string {
  const absolute = resolve(path);
  if (!snapshotReader) return readFileSync(absolute, 'utf8');
  const value = snapshotReader(absolute);
  if (value === null) throw new Error(`Missing architecture input in Git snapshot: ${absolute}`);
  return value;
}

function withSnapshot<T>(reader: (absolute: string) => string | null, inspect: () => T): T {
  const previous = snapshotReader;
  snapshotReader = reader;
  pathMappingsCache.clear();
  jsonCache.clear();
  try {
    return inspect();
  } finally {
    snapshotReader = previous;
    pathMappingsCache.clear();
    jsonCache.clear();
  }
}

function workspaceForPath(path: string): string | undefined {
  const segments = path.split('/');
  if (['apps', 'services', 'packages'].includes(segments[0] ?? '') && segments.length >= 2) {
    return `${segments[0]}/${segments[1]}`;
  }
  return undefined;
}

function workspaceRootForFile(root: string, path: string): string {
  const workspace = workspaceForPath(path);
  return workspace ? join(root, workspace) : root;
}

function readJson(path: string): Record<string, unknown> | undefined {
  const absolute = resolve(path);
  if (jsonCache.has(absolute)) return jsonCache.get(absolute);
  try {
    const result = JSON.parse(readText(absolute)) as Record<string, unknown>;
    jsonCache.set(absolute, result);
    return result;
  } catch {
    jsonCache.set(absolute, undefined);
    return undefined;
  }
}

export function packageRoots(root: string, manifest: ArchitectureManifest): Map<string, string> {
  const workspaces = new Set<string>();
  for (const sourceRoot of manifest.sourceRoots) {
    const workspace = workspaceForPath(sourceRoot.path);
    if (workspace) workspaces.add(workspace);
  }
  const packages = new Map<string, string>();
  for (const workspace of workspaces) {
    const packagePath = join(root, workspace, 'package.json');
    const value = readJson(packagePath);
    if (typeof value?.name === 'string') packages.set(value.name, join(root, workspace));
  }
  return packages;
}

function packageName(specifier: string): string | undefined {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('#')) {
    return undefined;
  }
  const clean = specifier.split(/[?#]/, 1)[0]!;
  const parts = clean.split('/');
  return clean.startsWith('@') ? (parts.length > 1 ? `${parts[0]}/${parts[1]}` : parts[0]) : parts[0];
}

function enumerateProductionFiles(root: string, manifest: ArchitectureManifest): string[] {
  const files: string[] = [];
  for (const sourceRoot of manifest.sourceRoots) {
    const absolute = join(root, sourceRoot.path);
    let info;
    try {
      info = lstatSync(absolute);
    } catch {
      continue;
    }
    if (info.isFile() && isIncludedByRoot(sourceRoot.path, sourceRoot)) files.push(sourceRoot.path);
    if (!info.isDirectory()) continue;
    const visit = (directory: string): void => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const absolutePath = join(directory, entry.name);
        if (entry.isDirectory()) {
          if (!entry.name.startsWith('.') && entry.name !== 'node_modules') visit(absolutePath);
        } else if (entry.isFile()) {
          const path = slash(relative(root, absolutePath));
          if (isIncludedByRoot(path, sourceRoot)) files.push(path);
        }
      }
    };
    visit(absolute);
  }
  return [...new Set(files)].sort();
}

/** Resolve against the same entries before and after an app generates its ignored outputs. */
export function architectureTargets(manifest: ArchitectureManifest, files: string[]): Set<string> {
  const targets = new Set(files);
  for (const root of manifest.sourceRoots) {
    for (const entry of root.generatedEntries ?? []) targets.add(entry);
  }
  return targets;
}

type KnownFiles = Pick<ReadonlySet<string>, 'has'>;

function resolveCandidate(root: string, candidate: string, knownFiles: KnownFiles): string[] {
  const normalized = slash(relative(root, resolve(root, candidate)));
  const candidates = [normalized];
  const emittedExtension = extname(normalized);
  if (EMITTED_SOURCE_EXTENSIONS[emittedExtension]) {
    const base = normalized.slice(0, -emittedExtension.length);
    for (const extension of EMITTED_SOURCE_EXTENSIONS[emittedExtension]!) candidates.push(`${base}${extension}`);
  }
  // The client projection keeps source specifiers in declaration-only workspaces.
  // Prefer an existing source over its declarations, including when both were emitted.
  if (!knownFiles.has(normalized) && /^\.(?:tsx?|[cm]ts)$/.test(emittedExtension)) {
    const suffix = emittedExtension === '.tsx' ? '.ts' : emittedExtension;
    const declaration = normalized.slice(0, -emittedExtension.length) + '.d' + suffix;
    if (knownFiles.has(declaration)) return [declaration];
  }
  // Route parameters and server-only stems can contain dots, e.g. $id_.$slug
  // or session.server. A final dot component need not be a file extension.
  if (!emittedExtension || !candidates.some((path) => knownFiles.has(path))) {
    // A page's own stylesheet or SQL companion is not another implementation
    // of the page. Keep explicit asset imports, including resource queries.
    const sources = [...CODE_EXTENSIONS]
      .map((extension) => normalized + extension)
      .filter((path) => knownFiles.has(path));
    if (sources.length && !knownFiles.has(normalized)) return sources;
    for (const extension of ['.d.ts', '.json', '.sql', '.css', '.yaml', '.yml', '.svg']) {
      candidates.push(`${normalized}${extension}`);
    }
    for (const extension of ['.ts', '.tsx', '.js', '.jsx', '.json']) candidates.push(`${normalized}/index${extension}`);
  }
  return candidates.filter((path) => knownFiles.has(path));
}

function exportKeys(exportsValue: unknown): Array<[string, unknown]> {
  if (
    typeof exportsValue === 'string' ||
    Array.isArray(exportsValue) ||
    exportsValue === null ||
    typeof exportsValue !== 'object'
  ) {
    return [['.', exportsValue]];
  }
  const entries = Object.entries(exportsValue as Record<string, unknown>);
  return entries.some(([key]) => key.startsWith('.')) ? entries : [['.', exportsValue]];
}

function exportKeyMatches(exportKey: string, subpath: string): { matched: boolean; wildcard?: string } {
  if (exportKey === subpath) return { matched: true };
  const star = exportKey.indexOf('*');
  if (star < 0 || exportKey.indexOf('*', star + 1) >= 0) return { matched: false };
  const prefix = exportKey.slice(0, star);
  const suffix = exportKey.slice(star + 1);
  if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix) || subpath.length < prefix.length + suffix.length) {
    return { matched: false };
  }
  return { matched: true, wildcard: subpath.slice(prefix.length, subpath.length - suffix.length) };
}

function exportTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(exportTargets);
  return Object.values(value as Record<string, unknown>).flatMap(exportTargets);
}

function readPathMappings(root: string, sourcePath: string): { baseUrl: string; paths: Record<string, string[]> } {
  const configPath = join(workspaceRootForFile(root, sourcePath), 'tsconfig.json');
  const cached = pathMappingsCache.get(configPath);
  if (cached) return cached;
  const visiting = new Set<string>();
  const readConfig = (path: string): { baseUrl: string; paths: Record<string, string[]> } => {
    const absolute = resolve(path);
    if (visiting.has(absolute)) return { baseUrl: dirname(absolute), paths: {} };
    visiting.add(absolute);
    let config: Record<string, unknown> = {};
    try {
      config = Bun.JSONC.parse(readText(absolute)) as Record<string, unknown>;
    } catch {
      visiting.delete(absolute);
      return { baseUrl: dirname(absolute), paths: {} };
    }
    const parentRefs = Array.isArray(config.extends) ? config.extends : config.extends ? [config.extends] : [];
    let parent = { baseUrl: dirname(absolute), paths: {} as Record<string, string[]> };
    for (const reference of parentRefs) {
      if (typeof reference !== 'string' || reference.startsWith('@')) continue;
      let target = resolve(dirname(absolute), reference);
      if (!extname(target)) target += '.json';
      parent = readConfig(target);
    }
    const options =
      config.compilerOptions && typeof config.compilerOptions === 'object'
        ? (config.compilerOptions as Record<string, unknown>)
        : {};
    const baseUrl =
      typeof options.baseUrl === 'string'
        ? resolve(dirname(absolute), options.baseUrl)
        : options.paths
          ? dirname(absolute)
          : parent.baseUrl;
    const paths =
      options.paths && typeof options.paths === 'object' && !Array.isArray(options.paths)
        ? Object.fromEntries(
            Object.entries(options.paths as Record<string, unknown>).flatMap(([key, values]) =>
              Array.isArray(values)
                ? [[key, values.filter((value): value is string => typeof value === 'string')]]
                : [],
            ),
          )
        : parent.paths;
    visiting.delete(absolute);
    return { baseUrl, paths };
  };
  const result = readConfig(configPath);
  pathMappingsCache.set(configPath, result);
  return result;
}

function aliasTargets(root: string, fromPath: string, specifier: string, knownFiles: KnownFiles): string[] {
  const { baseUrl, paths } = readPathMappings(root, fromPath);
  const targets = new Set<string>();
  for (const [pattern, replacements] of Object.entries(paths)) {
    const star = pattern.indexOf('*');
    let wildcard: string | undefined;
    if (star < 0) {
      if (pattern === specifier) wildcard = '';
    } else {
      const prefix = pattern.slice(0, star);
      const suffix = pattern.slice(star + 1);
      if (specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
        wildcard = specifier.slice(prefix.length, specifier.length - suffix.length);
      }
    }
    if (wildcard === undefined) continue;
    for (const replacement of replacements) {
      const substituted = replacement.replace('*', wildcard);
      for (const target of resolveCandidate(root, join(relative(root, baseUrl), substituted), knownFiles))
        targets.add(target);
    }
  }
  return [...targets].sort();
}

function workspaceExportTargets(
  root: string,
  specifier: string,
  packages: Map<string, string>,
  knownFiles: KnownFiles,
  includePrivate = true,
): string[] {
  const name = packageName(specifier);
  const workspacePath = name ? packages.get(name) : undefined;
  if (!name || !workspacePath) return [];
  const metadata = readJson(join(workspacePath, 'package.json'));
  if (!metadata) return [];
  const suffix = specifier.slice(name.length);
  const requestedSubpath = suffix ? `.${suffix}` : '.';
  const exportsValue = metadata.exports;
  const results = new Set<string>();
  for (const [key, value] of exportKeys(exportsValue)) {
    const match = exportKeyMatches(key, requestedSubpath);
    if (!match.matched) continue;
    for (const target of exportTargets(value)) {
      if (!target.startsWith('./')) continue;
      const substituted = match.wildcard === undefined ? target : target.replaceAll('*', match.wildcard);
      for (const path of resolveCandidate(root, join(relative(root, workspacePath), substituted), knownFiles))
        results.add(path);
    }
  }
  // Resolve deep workspace paths as well so the boundary check can reject export bypasses.
  if (includePrivate && !results.size && suffix.startsWith('/')) {
    for (const path of resolveCandidate(root, join(relative(root, workspacePath), suffix.slice(1)), knownFiles))
      results.add(path);
  }
  return [...results].sort();
}

// Vite resource queries select a loader. Preserve leading # package aliases
// and keep the original specifier for diagnostics.
function resourcePath(specifier: string) {
  return specifier.replace(/(?<=.)[?#].*$/, '');
}

export function resolveSpecifier(
  root: string,
  fromPath: string,
  specifier: string,
  packages: Map<string, string>,
  knownFiles: KnownFiles,
): string[] {
  specifier = resourcePath(specifier);
  const exportedTargets = workspaceExportTargets(root, specifier, packages, knownFiles);
  if (exportedTargets.length) return exportedTargets;
  const targets = new Set<string>();
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    for (const path of resolveCandidate(root, join(dirname(fromPath), specifier), knownFiles)) targets.add(path);
  } else {
    for (const path of aliasTargets(root, fromPath, specifier, knownFiles)) targets.add(path);
    const name = packageName(specifier);
    const workspacePath = name ? packages.get(name) : undefined;
    if (workspacePath) {
      const suffix = specifier.slice(name!.length).replace(/^\//, '');
      if (suffix) {
        for (const path of resolveCandidate(root, join(relative(root, workspacePath), suffix), knownFiles))
          targets.add(path);
      }
    }
  }
  return [...targets].sort();
}

function collectImports(input: string, file: string): { imports: ImportEdge[]; errors: string[] } {
  const extension = extname(file);
  if (!CODE_EXTENSIONS.has(extension)) return { imports: [], errors: [] };
  // Bun's import scanner rejects executable hashbangs. Keep offsets identical for both scanners.
  const source = input.startsWith('#!') ? '//' + input.slice(2) : input;
  const loader =
    extension === '.tsx' || extension === '.jsx'
      ? 'tsx'
      : extension === '.js' || extension === '.mjs' || extension === '.cjs'
        ? 'js'
        : 'ts';
  let transpiler = transpilerCache.get(loader);
  if (!transpiler) {
    transpiler = new Bun.Transpiler({ loader });
    transpilerCache.set(loader, transpiler);
  }
  const errors: string[] = [];
  const valueImports = new Map<string, number>();
  let scannerAvailable = true;
  try {
    for (const found of transpiler.scanImports(source)) {
      valueImports.set(found.path, (valueImports.get(found.path) ?? 0) + 1);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    scannerAvailable = false;
    if (!message.includes('Falling back to classic runtime')) errors.push(`${file}: parser: ${message}`);
  }

  const code = codeCharacterMap(source);
  const patterns = [
    /\bimport\s+(?:type\s+)?(?:(?:[\w$]+)\s*,\s*)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+|[\w$]+)?\s+from\s*(['"])([^'"]+)\1/g,
    /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s*(['"])([^'"]+)\1/g,
    /\bimport\s*(['"])([^'"]+)\1/g,
    /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
    /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
  ];
  const foundAt = new Set<number>();
  const imports: ImportEdge[] = [];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const start = match.index ?? 0;
      if (!code[start] || foundAt.has(start)) continue;
      foundAt.add(start);
      const specifier = match[2];
      if (!specifier) continue;
      const explicitType = /^\s*(?:import|export)\s+type\b/.test(match[0]);
      const remaining = valueImports.get(specifier) ?? 0;
      const kind = explicitType ? 'type' : scannerAvailable ? (remaining === 0 ? 'type' : 'value') : 'value';
      if (!explicitType && remaining > 0) valueImports.set(specifier, remaining - 1);
      const position = start + match[0].lastIndexOf(specifier);
      const before = source.slice(0, position);
      imports.push({
        specifier,
        kind,
        line: before.split('\n').length,
        column: position - before.lastIndexOf('\n'),
        ordinal: 0,
        targets: [],
      });
    }
  }
  for (const [specifier, remaining] of valueImports) {
    for (let index = 0; index < remaining; index += 1) {
      const position = source.indexOf(specifier);
      const before = source.slice(0, Math.max(position, 0));
      imports.push({
        specifier,
        kind: 'value',
        line: before.split('\n').length,
        column: Math.max(position, 0) - before.lastIndexOf('\n'),
        ordinal: 0,
        targets: [],
      });
    }
  }
  const occurrences = new Map<string, number>();
  for (const edge of imports) {
    const key = `${edge.kind}\n${edge.specifier}`;
    edge.ordinal = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, edge.ordinal);
  }
  return { imports, errors };
}

function codeCharacterMap(source: string): Uint8Array {
  const code = new Uint8Array(source.length);
  const regexPrefixWords = new Set([
    'await',
    'case',
    'delete',
    'do',
    'else',
    'in',
    'instanceof',
    'new',
    'of',
    'return',
    'throw',
    'typeof',
    'void',
    'yield',
  ]);
  let state: 'code' | 'single' | 'double' | 'template' | 'line-comment' | 'block-comment' | 'regex' = 'code';
  let escaped = false;
  let inRegexClass = false;
  let canStartRegex = true;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];
    if (state === 'code') {
      if (character === '/' && next === '/') {
        state = 'line-comment';
        index += 1;
      } else if (character === '/' && next === '*') {
        state = 'block-comment';
        index += 1;
      } else if (character === "'" || character === '"' || character === '`') {
        state = character === "'" ? 'single' : character === '"' ? 'double' : 'template';
        escaped = false;
        canStartRegex = false;
      } else if (character === '/' && canStartRegex) {
        state = 'regex';
        escaped = false;
        inRegexClass = false;
      } else if (/[A-Za-z_$]/.test(character ?? '')) {
        const start = index;
        while (index + 1 < source.length && /[\w$]/.test(source[index + 1]!)) index += 1;
        code.fill(1, start, index + 1);
        canStartRegex = regexPrefixWords.has(source.slice(start, index + 1));
      } else if (/[0-9]/.test(character ?? '')) {
        const start = index;
        while (index + 1 < source.length && /[\w.]/.test(source[index + 1]!)) index += 1;
        code.fill(1, start, index + 1);
        canStartRegex = false;
      } else {
        code[index] = 1;
        if (!/\s/.test(character ?? '')) canStartRegex = ![')', ']', '}', '.'].includes(character ?? '');
      }
    } else if (state === 'line-comment') {
      if (character === '\n') state = 'code';
    } else if (state === 'block-comment') {
      if (character === '*' && next === '/') {
        state = 'code';
        index += 1;
      }
    } else if (state === 'single' || state === 'double' || state === 'template') {
      const delimiter = state === 'single' ? "'" : state === 'double' ? '"' : '`';
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === delimiter) {
        state = 'code';
        canStartRegex = false;
      }
    } else if (state === 'regex') {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '[') inRegexClass = true;
      else if (character === ']') inRegexClass = false;
      else if (character === '/' && !inRegexClass) {
        state = 'code';
        canStartRegex = false;
        while (index + 1 < source.length && /[A-Za-z]/.test(source[index + 1]!)) index += 1;
      }
    }
  }
  return code;
}

const resolverFiles = ['architecture.ts', 'architecture-map.ts', 'module-values.ts'];

function environmentHash(root: string, manifest: ArchitectureManifest): string {
  const paths = architectureEnvironmentPaths(manifest);
  const values = [...paths].sort().map((path) => {
    try {
      return [path, sha256(readText(join(root, path)))];
    } catch {
      return [path, 'missing'];
    }
  });
  // An earlier resolver can have missed an edge even when no source file changed.
  values.push(['runtime', Bun.version, Bun.revision, process.platform, process.arch]);
  for (const name of resolverFiles) {
    values.push([name, sha256(readFileSync(new URL(name, import.meta.url)))]);
  }
  return sha256(canonical(values));
}

export function buildGraph(
  rootInput: string,
  manifest: ArchitectureManifest,
  blobs?: Map<string, string>,
): ArchitectureGraph {
  const root = resolve(rootInput);
  pathMappingsCache.clear();
  jsonCache.clear();
  const files = enumerateProductionFiles(root, manifest);
  const knownFiles = architectureTargets(manifest, files);
  const packages = packageRoots(root, manifest);
  const hashes: Record<string, string> = {};
  const imports: Record<string, ImportEdge[]> = {};
  const parseErrors: string[] = [];
  for (const file of files) {
    const source = readFileSync(join(root, file));
    hashes[file] = sha256(source);
    // Bind the bytes already read by this audit, including data assets, without another checkout pass.
    if (blobs) blobs.set(file, gitBlobId(source));
    const parsed = collectImports(source.toString('utf8'), file);
    parseErrors.push(...parsed.errors);
    imports[file] = parsed.imports.map((edge) => ({
      ...edge,
      targets: resolveSpecifier(root, file, edge.specifier, packages, knownFiles),
    }));
  }
  return {
    version: 1,
    manifestHash: sha256(canonical(manifest)),
    environmentHash: environmentHash(root, manifest),
    hashes,
    imports,
    parseErrors,
  };
}

function cachePath(root: string): string {
  return join(root, CACHE_PATH);
}

export function writeGraphCache(rootInput: string, graph: ArchitectureGraph): void {
  const root = resolve(rootInput);
  const path = cachePath(root);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(graph)}\n`);
}

function readGraphCache(root: string): ArchitectureGraph | undefined {
  try {
    return JSON.parse(readFileSync(cachePath(root), 'utf8')) as ArchitectureGraph;
  } catch {
    return undefined;
  }
}

export function changedGraph(
  rootInput: string,
  manifest: ArchitectureManifest,
  changedFiles: string[],
): ArchitectureGraph {
  const root = resolve(rootInput);
  const cached = readGraphCache(root);
  if (!cached) throw new Error('No complete architecture graph cache; run bun scripts/architecture.ts first.');
  const expectedManifestHash = sha256(canonical(manifest));
  const expectedEnvironmentHash = environmentHash(root, manifest);
  if (cached.manifestHash !== expectedManifestHash || cached.environmentHash !== expectedEnvironmentHash) {
    throw new Error('Architecture manifest or workspace resolution changed; run bun scripts/architecture.ts first.');
  }

  const files = enumerateProductionFiles(root, manifest);
  const fileSet = new Set(files);
  pathMappingsCache.clear();
  jsonCache.clear();
  const normalizedChanged = new Set(changedFiles.map((file) => slash(relative(root, resolve(root, file)))));
  const hashes: Record<string, string> = {};
  const actualChanged = new Set<string>();
  for (const file of files) {
    const hash = sha256(readFileSync(join(root, file)));
    hashes[file] = hash;
    if (cached.hashes[file] !== hash) actualChanged.add(file);
  }
  for (const file of Object.keys(cached.hashes)) {
    if (!fileSet.has(file)) actualChanged.add(file);
  }
  const omissions = [...actualChanged].filter((file) => !normalizedChanged.has(file));
  if (omissions.length) {
    throw new Error(`--changed omitted modified source files: ${omissions.sort().join(', ')}`);
  }

  const structureChanged =
    Object.keys(cached.hashes).some((file) => !fileSet.has(file)) || files.some((file) => !(file in cached.hashes));
  const packages = packageRoots(root, manifest);
  const knownFiles = architectureTargets(manifest, files);
  const imports: Record<string, ImportEdge[]> = {};
  const parseErrors: string[] = [];
  for (const file of files) {
    if (!actualChanged.has(file)) {
      const previous = cached.imports[file] ?? [];
      imports[file] = structureChanged
        ? previous.map((edge) => ({
            ...edge,
            targets: resolveSpecifier(root, file, edge.specifier, packages, knownFiles),
          }))
        : previous;
      continue;
    }
    const parsed = collectImports(readFileSync(join(root, file), 'utf8'), file);
    parseErrors.push(...parsed.errors);
    imports[file] = parsed.imports.map((edge) => ({
      ...edge,
      targets: resolveSpecifier(root, file, edge.specifier, packages, knownFiles),
    }));
  }
  const graph: ArchitectureGraph = {
    version: 1,
    manifestHash: cached.manifestHash,
    environmentHash: cached.environmentHash,
    hashes,
    imports,
    parseErrors: [
      ...cached.parseErrors.filter((error) => ![...actualChanged].some((file) => error.startsWith(`${file}:`))),
      ...parseErrors,
    ],
  };
  writeGraphCache(root, graph);
  return graph;
}

/** A repository binding evaluated while importing a file, rather than when using it. */
export interface LoadTimeRead {
  file: string;
  initializer: string;
  binding: string;
  specifier: string;
  line: number;
  column: number;
}

function syntaxChildren(node: Node): Node[] {
  const fields = node as unknown as Record<string, unknown>;
  return (syntaxParser().visitorKeys[node.type] ?? [])
    .filter((key) => !['typeAnnotation', 'typeArguments', 'typeParameters', 'returnType', 'implements'].includes(key))
    .flatMap((key) => {
      const value = fields[key];
      return (Array.isArray(value) ? value.filter(Boolean) : value ? [value] : []) as Node[];
    });
}

function runtimeExpression(node: Node): Node {
  switch (node.type) {
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
    case 'TSTypeAssertion':
    case 'ParenthesizedExpression':
      return runtimeExpression(node.expression);
    default:
      return node;
  }
}

function declarationNode(node: Node): Node | null {
  if (node.type === 'ExportNamedDeclaration') return node.declaration;
  if (node.type === 'ExportDefaultDeclaration') return node.declaration;
  return node;
}

/** Literal leaves contain data only: no runtime imports, functions, getters or constructor calls. */
function literalLeaf(program: Program): boolean {
  const literal = (input: Node): boolean => {
    const node = runtimeExpression(input);
    switch (node.type) {
      case 'Literal':
        return true;
      case 'UnaryExpression':
        return literal(node.argument);
      case 'BinaryExpression':
        return literal(node.left) && literal(node.right);
      case 'ArrayExpression':
        return node.elements.every((item) => item === null || literal(item));
      case 'ObjectExpression':
        return node.properties.every(
          (property) =>
            property.type === 'Property' &&
            !property.computed &&
            property.kind === 'init' &&
            !property.method &&
            literal(property.value),
        );
      // Freezing a literal does not introduce a dependency on another module's initialization.
      case 'CallExpression':
        return (
          node.callee.type === 'MemberExpression' &&
          node.callee.object.type === 'Identifier' &&
          node.callee.object.name === 'Object' &&
          !node.callee.computed &&
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === 'freeze' &&
          node.arguments.length === 1 &&
          literal(node.arguments[0]!)
        );
      default:
        return false;
    }
  };
  return program.body.every((statement) => {
    if (statement.type === 'ImportDeclaration')
      return (
        statement.importKind === 'type' ||
        (statement.specifiers.length > 0 &&
          statement.specifiers.every((item) => item.type === 'ImportSpecifier' && item.importKind === 'type'))
      );
    if (statement.type === 'ExportNamedDeclaration' && statement.source) return statement.exportKind === 'type';
    const node = declarationNode(statement);
    if (!node) return true;
    if (node.type === 'VariableDeclaration')
      return node.kind === 'const' && node.declarations.every((item) => item.init !== null && literal(item.init));
    if (statement.type === 'ExportDefaultDeclaration') return literal(node);
    return (
      node.type === 'TSInterfaceDeclaration' || node.type === 'TSTypeAliasDeclaration' || node.type === 'EmptyStatement'
    );
  });
}

/**
 * Inspect executable syntax without importing production code. Function bodies and instance fields
 * are deferred; local functions invoked by an initializer and class static initializers are eager.
 * External packages are outside the repository graph; workspace packages are resolved normally.
 */
export function findLoadTimeReads(
  root: string,
  graph: Pick<ArchitectureGraph, 'imports'>,
  sourceFiles: readonly string[] = Object.keys(graph.imports),
  preload?: (paths: string[]) => void,
): LoadTimeRead[] {
  const leaves = new Set<string>();
  const code = (file: string) => CODE_EXTENSIONS.has(extname(file)) && !file.endsWith('.d.ts');
  const inspect = (file: string) => {
    const source = readText(join(root, file));
    const parsed = syntaxParser().parseSync(file, source);
    if (parsed.errors.length) throw new Error(`${file}: ${parsed.errors[0]!.message}`);
    if (literalLeaf(parsed.program)) leaves.add(file);
    return { source, program: parsed.program };
  };
  const targetsFor = (file: string, specifier: string) =>
    graph.imports[file]?.find((edge) => edge.specifier === specifier)?.targets ?? [];
  const sources = new Set(sourceFiles.filter(code));
  preload?.([...sources]);
  const reads: LoadTimeRead[] = [];
  for (const file of sources) {
    const { source, program } = inspect(file);
    const imports = new Map<string, string>();
    const functions = new Map<string, Node>();
    const values = new Map<string, Node>();
    for (const statement of program.body) {
      if (statement.type === 'ImportDeclaration' && statement.importKind !== 'type') {
        const specifier = String(statement.source.value);
        if (!targetsFor(file, specifier).length) continue;
        for (const binding of statement.specifiers) {
          if (binding.type !== 'ImportSpecifier' || binding.importKind !== 'type')
            imports.set(binding.local.name, specifier);
        }
      }
      const node = declarationNode(statement);
      if (node?.type === 'FunctionDeclaration' && node.id) functions.set(node.id.name, node);
      if (node?.type === 'VariableDeclaration') {
        for (const item of node.declarations) {
          if (item.id.type === 'Identifier' && item.init) {
            const init = runtimeExpression(item.init);
            values.set(item.id.name, init);
            if (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression')
              functions.set(item.id.name, init);
          }
        }
      }
    }
    if (imports.size === 0) continue;
    const seen = new Set<string>();
    const activeCalls = new Set<Node>();
    const activeValues = new Set<Node>();
    const callScopes: { bindings: Set<string>; functions: Map<string, Node> }[] = [];
    const calledFunction = (name: string, shadowed: Set<string>): Node | undefined => {
      for (let index = callScopes.length - 1; index >= 0; index--) {
        const scope = callScopes[index]!;
        if (scope.bindings.has(name)) return scope.functions.get(name);
      }
      return shadowed.has(name) ? undefined : functions.get(name);
    };
    let initializer = '';
    const report = (node: Node & { name: string }): void => {
      const specifier = imports.get(node.name);
      if (!specifier) return;
      const key = `${initializer}:${node.start}`;
      if (seen.has(key)) return;
      seen.add(key);
      const before = source.slice(0, node.start);
      reads.push({
        file,
        initializer,
        binding: node.name,
        specifier,
        line: before.split('\n').length,
        column: node.start - before.lastIndexOf('\n'),
      });
    };
    const bindNames = (node: Node, names: Set<string>): void => {
      if (node.type === 'Identifier') names.add(node.name);
      else if (node.type === 'AssignmentPattern') bindNames(node.left, names);
      else if (node.type === 'Property') bindNames(node.value, names);
      else for (const child of syntaxChildren(node)) bindNames(child, names);
    };
    const invoke = (node: Node, shadowed: Set<string>): void => {
      if (activeCalls.has(node)) return;
      activeCalls.add(node);
      const local = new Set(shadowed);
      if (
        node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression'
      ) {
        const bindings = new Set<string>();
        for (const parameter of node.params) bindNames(parameter, bindings);
        const localFunctions = new Map<string, Node>();
        const collectLocals = (child: Node): void => {
          if (child.type === 'FunctionDeclaration') {
            if (child.id) {
              bindings.add(child.id.name);
              localFunctions.set(child.id.name, child);
            }
            return;
          }
          if (child.type === 'FunctionExpression' || child.type === 'ArrowFunctionExpression') return;
          if (child.type === 'VariableDeclarator') {
            bindNames(child.id, bindings);
            if (child.id.type === 'Identifier' && child.init) {
              const value = runtimeExpression(child.init);
              if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression')
                localFunctions.set(child.id.name, value);
            }
          }
          for (const next of syntaxChildren(child)) collectLocals(next);
        };
        if (node.body) collectLocals(node.body);
        for (const name of bindings) local.add(name);
        callScopes.push({ bindings, functions: localFunctions });
        for (const parameter of node.params) walk(parameter, local);
        if (node.body) walk(node.body, local);
        callScopes.pop();
      }
      activeCalls.delete(node);
    };
    const walk = (input: Node, shadowed = new Set<string>()): void => {
      const node = runtimeExpression(input);
      switch (node.type) {
        case 'Identifier':
          if (!shadowed.has(node.name)) {
            report(node);
            const value = values.get(node.name);
            if (value && !activeValues.has(value)) {
              activeValues.add(value);
              walk(value, shadowed);
              activeValues.delete(value);
            }
          }
          return;
        case 'ImportDeclaration':
        case 'ExportAllDeclaration':
        case 'ExportSpecifier':
        case 'FunctionDeclaration':
        case 'FunctionExpression':
        case 'ArrowFunctionExpression':
          return;
        case 'ExportNamedDeclaration':
          if (node.declaration) walk(node.declaration, shadowed);
          return;
        case 'MemberExpression':
          walk(node.object, shadowed);
          if (node.computed) walk(node.property, shadowed);
          return;
        case 'Property':
          if (node.computed) walk(node.key, shadowed);
          if (node.kind === 'init') walk(node.value, shadowed);
          return;
        case 'MethodDefinition':
          if (node.computed) walk(node.key, shadowed);
          return;
        case 'PropertyDefinition':
        case 'AccessorProperty':
          if (node.computed) walk(node.key, shadowed);
          if (node.static && node.value) walk(node.value, shadowed);
          return;
        case 'VariableDeclarator':
          if (node.init) walk(node.init, shadowed);
          if (node.id.type !== 'Identifier') walk(node.id, shadowed);
          return;
        case 'ClassDeclaration':
        case 'ClassExpression':
          if (node.superClass) walk(node.superClass, shadowed);
          for (const decorator of node.decorators) walk(decorator, shadowed);
          walk(node.body, shadowed);
          return;
        case 'CallExpression':
        case 'NewExpression': {
          walk(node.callee, shadowed);
          for (const argument of node.arguments) walk(argument, shadowed);
          if (
            node.type === 'CallExpression' &&
            node.callee.type === 'MemberExpression' &&
            !node.callee.computed &&
            node.callee.property.type === 'Identifier' &&
            [
              'map',
              'flatMap',
              'filter',
              'reduce',
              'reduceRight',
              'forEach',
              'some',
              'every',
              'find',
              'findIndex',
              'sort',
              'from',
            ].includes(node.callee.property.name)
          ) {
            for (const argument of node.arguments) {
              const callback = runtimeExpression(argument);
              if (callback.type === 'ArrowFunctionExpression' || callback.type === 'FunctionExpression')
                invoke(callback, shadowed);
              else if (callback.type === 'Identifier') {
                const fn = calledFunction(callback.name, shadowed);
                if (fn) invoke(fn, shadowed);
              }
            }
          }
          const callee = runtimeExpression(node.callee);
          if (callee.type === 'Identifier') {
            const fn = calledFunction(callee.name, shadowed);
            if (fn) invoke(fn, shadowed);
          } else if (callee.type === 'FunctionExpression' || callee.type === 'ArrowFunctionExpression') {
            invoke(callee, shadowed);
          }
          return;
        }
        case 'IfStatement':
          // A process entry point is invoked explicitly, and is never run by importing the module.
          if (source.slice(node.test.start, node.test.end) === 'import.meta.main') return;
          break;
      }
      if (
        node.type.startsWith('TS') &&
        node.type !== 'TSEnumDeclaration' &&
        node.type !== 'TSEnumMember' &&
        node.type !== 'TSModuleDeclaration' &&
        node.type !== 'TSModuleBlock' &&
        node.type !== 'TSParameterProperty'
      )
        return;
      for (const child of syntaxChildren(node)) walk(child, shadowed);
    };
    for (const statement of program.body) {
      const node = declarationNode(statement);
      if (node?.type === 'VariableDeclaration') {
        for (const item of node.declarations) {
          initializer = source.slice(item.id.start, item.id.end);
          walk(item);
        }
      } else {
        initializer = node?.type ?? statement.type;
        walk(statement);
      }
    }
  }
  // Only bindings actually read during initialization need a literal-provider check.
  // Keep deferred helpers and type-only imports out of the published source snapshot.
  const providers = new Set<string>();
  for (const { file, specifier } of reads) {
    for (const target of targetsFor(file, specifier)) {
      if (extname(target) === '.json') leaves.add(target);
      else if (!sources.has(target) && code(target)) providers.add(target);
    }
  }
  if (providers.size) preload?.([...providers]);
  for (const provider of providers) inspect(provider);
  return reads.filter(({ file, specifier }) => !targetsFor(file, specifier).every((target) => leaves.has(target)));
}

export function moduleIdForFile(path: string, manifest: ArchitectureManifest): string | undefined {
  return moduleForFile(path, manifest)[0]?.id;
}

function moduleRank(kind: ModuleKind): number {
  switch (kind) {
    case 'contract':
      return 0;
    case 'core':
      return 1;
    case 'application':
      return 2;
    case 'adapter':
    case 'UI/transport library':
      return 3;
    case 'composition root':
      return 4;
  }
}

export function validateManifest(manifest: ArchitectureManifest): string[] {
  const errors: string[] = [];
  if (manifest.version !== 1) errors.push(`manifest version must be 1 (received ${manifest.version})`);
  if (!Array.isArray(manifest.sourceRoots) || !Array.isArray(manifest.modules))
    return [...errors, 'manifest sourceRoots and modules must be arrays'];
  const ids = new Set<string>();
  const capabilities = new Map<string, string>();
  for (const module of manifest.modules) {
    if (!module.id || ids.has(module.id)) errors.push(`duplicate or empty module id: ${module.id || '<empty>'}`);
    ids.add(module.id);
    if (!KINDS.has(module.kind)) errors.push(`${module.id}: unsupported kind ${String(module.kind)}`);
    if (!module.owner?.trim()) errors.push(`${module.id}: module owner is required`);
    if (!Array.isArray(module.paths) || module.paths.length === 0)
      errors.push(`${module.id}: at least one path is required`);
    if (
      !Array.isArray(module.publicEntries) ||
      !Array.isArray(module.allowedDependencies) ||
      !Array.isArray(module.capabilities)
    ) {
      errors.push(`${module.id}: publicEntries, allowedDependencies, and capabilities must be arrays`);
    }
    if (module.compositionEntries !== undefined && !Array.isArray(module.compositionEntries)) {
      errors.push(`${module.id}: compositionEntries must be an array`);
    }
    for (const field of [
      'paths',
      'excludes',
      'publicEntries',
      'compositionEntries',
      'allowedDependencies',
      'capabilities',
    ] as const) {
      const entries = module[field];
      if (!Array.isArray(entries)) continue;
      const seen = new Set<string>();
      for (const entry of entries) {
        if (field === 'compositionEntries' && (typeof entry !== 'string' || !/^[\w./$-]+\.[cm]?[jt]sx?$/.test(entry))) {
          errors.push(`${module.id}: composition entry must be an exact source path: ${entry}`);
        }
        if (seen.has(entry)) errors.push(`${module.id}: duplicate ${field} entry ${entry}`);
        seen.add(entry);
      }
    }
    for (const capability of module.capabilities ?? []) {
      const owner = capabilities.get(capability);
      if (owner && owner !== module.owner)
        errors.push(`${module.id}: capability ${capability} is also owned by ${owner}`);
      capabilities.set(capability, module.owner);
    }
  }
  for (const module of manifest.modules) {
    for (const dependency of module.allowedDependencies ?? []) {
      if (dependency !== '*' && !ids.has(dependency))
        errors.push(`${module.id}: unknown allowed dependency ${dependency}`);
    }
    if ((module.allowedDependencies ?? []).includes(module.id))
      errors.push(`${module.id}: a module cannot allow itself as a dependency`);
  }
  for (const sourceRoot of manifest.sourceRoots) {
    if (!sourceRoot.path || !Array.isArray(sourceRoot.extensions) || sourceRoot.extensions.length === 0) {
      errors.push(`source root ${sourceRoot.path || '<empty>'}: path and extensions are required`);
      continue;
    }
    const generated = sourceRoot.generatedEntries ?? [];
    if (!Array.isArray(generated)) {
      errors.push(`source root ${sourceRoot.path}: generatedEntries must be an array`);
      continue;
    }
    const { path, extensions } = sourceRoot;
    for (const entry of generated) {
      if (
        typeof entry !== 'string' ||
        entry.includes('*') ||
        entry.split('/').some((part) => !part || part === '.' || part === '..') ||
        !isIncludedByRoot(entry, { path, extensions }) ||
        !matchesAny(entry, sourceRoot.exclude)
      )
        errors.push(`source root ${path}: generated entry must name one excluded output under the root: ${entry}`);
    }
  }
  return errors;
}

function baselineKey(violation: BoundaryViolation): string {
  return `${violation.rule}\n${violation.file}\n${violation.edge}`;
}

export function validateBaseline(baseline: BoundaryBaseline): string[] {
  const errors: string[] = [];
  if (baseline.version !== 1) errors.push(`baseline version must be 1 (received ${baseline.version})`);
  if (!baseline.modules || typeof baseline.modules !== 'object' || Array.isArray(baseline.modules)) {
    return [...errors, 'baseline modules must be grouped by module'];
  }
  const seen = new Set<string>();
  for (const [moduleId, group] of Object.entries(baseline.modules)) {
    if (!group || typeof group !== 'object') {
      errors.push(`rule 8: baseline module ${moduleId} must have an owner, reason, and violations`);
      continue;
    }
    for (const violation of group.violations ?? []) {
      const detail = `${violation.file || '<missing file>'}: ${violation.edge || '<missing edge>'}`;
      if (!group.owner?.trim() || !group.reason?.trim()) {
        errors.push(`rule 8: ${detail}: baseline module ${moduleId} requires an owner and reason`);
      }
      if (!violation.rule || !violation.file || !violation.edge) {
        errors.push(`rule 8: ${detail}: baseline entries require rule, file, and edge`);
      }
      const key = `${moduleId}\n${baselineKey(violation)}`;
      if (seen.has(key)) errors.push(`rule 8: ${detail}: duplicate baseline entry for ${moduleId}`);
      seen.add(key);
    }
  }
  return errors;
}

type CycleImport = Pick<ImportEdge, 'kind' | 'specifier' | 'ordinal'>;

function stableEdge(edge: CycleImport, target: string): string {
  return `${edge.kind} import ${JSON.stringify(edge.specifier)} #${edge.ordinal} => ${target}`;
}

function dependencyEdge(edge: ImportEdge, target: string, reason?: string) {
  return stableEdge(edge, reason ? `${target} (${reason})` : target);
}

function packageExportTargetMap(root: string, manifest: ArchitectureManifest): Map<string, Set<string>> {
  const targets = new Map<string, Set<string>>();
  for (const sourceRoot of manifest.sourceRoots) {
    const workspace = workspaceForPath(sourceRoot.path);
    if (!workspace) continue;
    const metadata = readJson(join(root, workspace, 'package.json'));
    if (!metadata || typeof metadata.name !== 'string') continue;
    for (const [key, value] of exportKeys(metadata.exports)) {
      const publicEntry = key === '.' ? metadata.name : `${metadata.name}${key.slice(1)}`;
      for (const target of exportTargets(value)) {
        if (!target.startsWith('./')) continue;
        const wildcard = key.indexOf('*');
        const starTarget = target.indexOf('*');
        if (wildcard >= 0 && starTarget >= 0) continue;
        const path = slash(relative(root, resolve(root, workspace, target)));
        const entries = targets.get(path) ?? new Set<string>();
        entries.add(publicEntry);
        targets.set(path, entries);
      }
    }
  }
  return targets;
}

function matchesEntry(specifier: string, entries: string[]): boolean {
  return entries.some((entry) => globRegex(entry).test(specifier));
}

function isPublicTarget(
  specifier: string,
  target: string,
  targetModule: ArchitectureModule,
  exportTargets: Map<string, Set<string>>,
): boolean {
  if (matchesEntry(specifier, targetModule.publicEntries)) return true;
  if (targetModule.publicEntries.includes(target)) return true;
  const exports = exportTargets.get(slash(target));
  return exports ? [...exports].some((entry) => matchesEntry(entry, targetModule.publicEntries)) : false;
}

function dependencyIssues(
  source: ArchitectureModule,
  destination: ArchitectureModule,
  specifier: string,
  target: string,
  exports: Map<string, Set<string>>,
): [string, string?][] {
  if (source.id === destination.id) return [];
  const issues: [string, string?][] = [];
  if (
    !isPublicTarget(specifier, target, destination, exports) &&
    !(source.kind === 'composition root' && destination.compositionEntries?.includes(target))
  ) {
    issues.push(['rule 2']);
  }
  const allowed = source.allowedDependencies.includes(destination.id);
  if (!allowed && !source.allowedDependencies.includes('*'))
    issues.push(['rule 3', `${destination.id} is not an allowed dependency`]);
  if (moduleRank(source.kind) < moduleRank(destination.kind))
    issues.push(['rule 3', `${source.kind} cannot depend on ${destination.kind}`]);
  if (
    (source.kind === 'application' && ['adapter', 'composition root'].includes(destination.kind)) ||
    (source.kind === 'adapter' && destination.kind === 'composition root')
  )
    issues.push(['rule 5', `${source.kind} cannot select or import ${destination.kind}`]);
  if (source.kind === 'adapter' && destination.kind === 'adapter' && !allowed)
    issues.push(['rule 5', `unrelated adapter ${destination.id}`]);
  return issues;
}

function forbiddenRuntimeImport(specifier: string): boolean {
  const name = packageName(specifier);
  const normalized = (name ?? specifier).replace(/^node:/, '');
  return (
    specifier === 'bun' ||
    specifier.startsWith('bun:') ||
    specifier.startsWith('node:') ||
    NODE_BUILTINS.has(normalized) ||
    NODE_BUILTINS.has(normalized.replace(/^node:/, ''))
  );
}

function forbiddenEffectImport(specifier: string, target: string | undefined): boolean {
  const name = packageName(specifier);
  return (
    (name !== undefined && (FORBIDDEN_PACKAGES.has(name) || name.toLowerCase().includes('dbos'))) ||
    forbiddenRuntimeImport(specifier) ||
    specifier.endsWith('.sql') ||
    Boolean(target?.endsWith('.sql'))
  );
}

interface LocatedEdge<T = ImportEdge> {
  source: string;
  sourceModule: ArchitectureModule;
  edge: T;
  target: string;
  targetModule: ArchitectureModule;
}

// An edge is in a cycle exactly when its two ends share a component. Label nodes
// once so checking all edges does not rescan the graph for each isolated file.
function componentLabels(nodes: string[], edges: Array<[string, string]>): Map<string, string> {
  const adjacency = new Map<string, string[]>();
  for (const node of nodes) adjacency.set(node, []);
  for (const [source, target] of edges) adjacency.get(source)?.push(target);
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components = new Map<string, string>();
  const visit = (node: string): void => {
    indices.set(node, nextIndex);
    lowLinks.set(node, nextIndex);
    nextIndex += 1;
    stack.push(node);
    onStack.add(node);
    for (const target of adjacency.get(node) ?? []) {
      if (!indices.has(target)) {
        visit(target);
        lowLinks.set(node, Math.min(lowLinks.get(node)!, lowLinks.get(target)!));
      } else if (onStack.has(target)) {
        lowLinks.set(node, Math.min(lowLinks.get(node)!, indices.get(target)!));
      }
    }
    if (lowLinks.get(node) !== indices.get(node)) return;
    while (stack.length) {
      const member = stack.pop()!;
      onStack.delete(member);
      components.set(member, node);
      if (member === node) break;
    }
  };
  for (const node of nodes) if (!indices.has(node)) visit(node);
  return components;
}

function reportCycles(
  files: string[],
  modules: string[],
  locatedEdges: LocatedEdge<CycleImport>[],
  add: (owner: string, rule: string, file: string, edge: string) => void,
): void {
  const sourceFiles = files.filter((file) => CODE_EXTENSIONS.has(extname(file)));
  const valueFileEdges: Array<[string, string]> = [];
  for (const located of locatedEdges) {
    if (located.edge.kind === 'value') valueFileEdges.push([located.source, located.target]);
  }
  const fileLabels = componentLabels(sourceFiles, valueFileEdges);
  const moduleEdges: Array<[string, string]> = locatedEdges
    .filter(({ sourceModule, targetModule }) => sourceModule.id !== targetModule.id)
    .map(({ sourceModule, targetModule }) => [sourceModule.id, targetModule.id]);
  const moduleLabels = componentLabels(modules, moduleEdges);
  for (const { source, sourceModule, edge, target } of locatedEdges) {
    if (edge.kind === 'value' && fileLabels.has(source) && fileLabels.get(source) === fileLabels.get(target))
      add(sourceModule.id, 'rule 3', source, stableEdge(edge, `${target} (value-import cycle)`));
  }
  for (const [source, target] of moduleEdges) {
    if (moduleLabels.get(source) === moduleLabels.get(target))
      add(source, 'rule 3', `<module:${source}>`, `${source} => ${target} (module dependency cycle)`);
  }
}

function baselineKeys(baseline: BoundaryBaseline): Set<string> {
  const keys = new Set<string>();
  for (const [moduleId, group] of Object.entries(baseline.modules)) {
    for (const violation of group.violations) keys.add(`${moduleId}\n${baselineKey(violation)}`);
  }
  return keys;
}

/** Keep reviewed exceptions in their original order. Never turn a finding into permission. */
export function pruneBoundaryBaseline(baseline: BoundaryBaseline, unused: ReadonlySet<string>): BoundaryBaseline {
  const modules: BoundaryBaseline['modules'] = {};
  for (const [id, group] of Object.entries(baseline.modules)) {
    const violations = group.violations.filter((violation) => !unused.has(`${id}\n${baselineKey(violation)}`));
    if (violations.length) modules[id] = { ...group, violations };
  }
  return { ...baseline, modules };
}

export function dependenciesFromGraph(
  manifest: ArchitectureManifest,
  graph: ArchitectureGraph,
): Record<string, string[]> {
  const dependencies = new Map(manifest.modules.map((module) => [module.id, new Set<string>()]));
  for (const [source, imports] of Object.entries(graph.imports)) {
    const sourceModule = moduleForFile(source, manifest)[0];
    if (!sourceModule) continue;
    for (const edge of imports) {
      for (const target of edge.targets) {
        const targetModule = moduleForFile(target, manifest)[0];
        if (targetModule && targetModule.id !== sourceModule.id)
          dependencies.get(sourceModule.id)?.add(targetModule.id);
      }
    }
  }
  return Object.fromEntries([...dependencies.entries()].map(([id, values]) => [id, [...values].sort()]));
}

export function auditArchitecture(
  rootInput: string,
  manifest: ArchitectureManifest,
  baseline: BoundaryBaseline,
  graph: ArchitectureGraph,
): AuditResult {
  const root = resolve(rootInput);
  const errors = validateManifest(manifest);
  const warnings: string[] = [];
  const violations: BoundaryViolation[] = [];
  const currentByModule = new Map<string, Map<string, BoundaryViolation>>();
  const diagnosticContexts = new Map<string, string>();
  const add = (moduleId: string, rule: string, file: string, edge: string, context?: string): void => {
    const violation = { rule, file, edge };
    const key = `${moduleId}\n${baselineKey(violation)}`;
    const group = currentByModule.get(moduleId) ?? new Map<string, BoundaryViolation>();
    group.set(baselineKey(violation), violation);
    currentByModule.set(moduleId, group);
    if (context) diagnosticContexts.set(key, context);
  };

  const targets = architectureTargets(manifest, Object.keys(graph.hashes));
  const files = [...targets].sort();
  const ownerByFile = new Map<string, ArchitectureModule>();
  for (const file of files) {
    const owners = moduleForFile(file, manifest);
    const issue = ownershipIssue(owners);
    if (issue) errors.push(`rule 1: ${file}: ${issue}`);
    else ownerByFile.set(file, owners[0]!);
  }
  const kernelFiles = files.filter((file) => file.startsWith('services/kernel/src/'));
  for (const read of findLoadTimeReads(root, graph, kernelFiles)) {
    const owner = ownerByFile.get(read.file);
    if (owner)
      add(
        owner.id,
        'rule 9',
        read.file,
        `load-time initializer ${read.initializer} reads ${read.binding} from ${read.specifier} at ${read.line}:${read.column}`,
      );
  }
  for (const parseError of graph.parseErrors) errors.push(`parser: ${parseError}`);
  errors.push(...validateBaseline(baseline));
  const modules = new Map(manifest.modules.map((module) => [module.id, module]));
  for (const [moduleId, group] of Object.entries(baseline.modules)) {
    if (!group || typeof group !== 'object') continue;
    const module = modules.get(moduleId);
    if (!module) errors.push(`rule 8: baseline module ${moduleId} has no manifest owner`);
    if (module && group.owner !== module.owner)
      errors.push(
        `rule 8: baseline module ${moduleId} owner ${group.owner} does not match manifest owner ${module.owner}`,
      );
    if (group.reason !== 'pre-boundary code')
      errors.push(`rule 8: baseline module ${moduleId} must use reason pre-boundary code`);
  }
  const packages = packageRoots(root, manifest);
  const exportTargets = packageExportTargetMap(root, manifest);
  for (const module of manifest.modules) {
    for (const entry of module.compositionEntries ?? []) {
      if (ownerByFile.get(entry)?.id !== module.id || !Object.hasOwn(graph.hashes, entry))
        errors.push(`rule 2: ${module.id}: composition entry ${entry} has no source owned by this module`);
      else if (isPublicTarget(entry, entry, module, exportTargets))
        errors.push(`rule 2: ${module.id}: composition entry ${entry} is already public`);
    }
    for (const entry of module.publicEntries) {
      if (entry.includes('*')) continue;
      const candidates = entry.startsWith('@')
        ? workspaceExportTargets(root, entry, packages, targets, false)
        : [entry];
      if (!candidates.some((file) => ownerByFile.get(file)?.id === module.id))
        errors.push(`rule 2: ${module.id}: public entry ${entry} has no target owned by this module`);
    }
  }
  const locatedEdges: LocatedEdge[] = [];

  for (const [source, imports] of Object.entries(graph.imports)) {
    const sourceModule = ownerByFile.get(source);
    if (!sourceModule) continue;
    const sourceIsPackage = source.startsWith('packages/');
    for (const edge of imports) {
      if (
        (sourceModule.kind === 'core' || sourceModule.kind === 'contract') &&
        forbiddenEffectImport(edge.specifier, edge.targets[0])
      ) {
        add(sourceModule.id, 'rule 4', source, stableEdge(edge, edge.targets[0] ?? 'external'));
      }
      const targetPackage = packageName(edge.specifier);
      const targetWorkspace = targetPackage ? packages.get(targetPackage) : undefined;
      if (
        sourceIsPackage &&
        edge.targets.length === 0 &&
        targetWorkspace &&
        /^(apps|services)\//.test(slash(relative(root, targetWorkspace)))
      ) {
        add(sourceModule.id, 'rule 7', source, stableEdge(edge, edge.targets[0] ?? targetWorkspace));
      }

      for (const target of edge.targets) {
        const targetModule = ownerByFile.get(target);
        if (sourceIsPackage && /^(apps|services)\//.test(target)) {
          add(sourceModule.id, 'rule 7', source, stableEdge(edge, target));
        }
        if (!targetModule) continue;
        locatedEdges.push({ source, sourceModule, edge, target, targetModule });
        for (const [rule, reason] of dependencyIssues(
          sourceModule,
          targetModule,
          edge.specifier,
          target,
          exportTargets,
        )) {
          add(
            sourceModule.id,
            rule,
            source,
            dependencyEdge(edge, target, reason),
            `${sourceModule.id} -> ${targetModule.id}`,
          );
        }
      }

      if (edge.specifier.endsWith('.sql') || edge.targets.some((target) => target.endsWith('.sql'))) {
        const postgresImport = sourceModule.kind === 'adapter' && matchesAny(source, sourceModule.postgresPaths);
        if (!postgresImport) add(sourceModule.id, 'rule 5', source, stableEdge(edge, edge.targets[0] ?? 'SQL module'));
      }
    }
  }

  reportCycles(files, [...modules.keys()], locatedEdges, add);

  // At this point only input, parser, owner and baseline validation have contributed errors.
  const complete = errors.length === 0;
  const unusedBaseline = baselineKeys(baseline);
  for (const [moduleId, group] of currentByModule) {
    for (const violation of group.values()) {
      const lookupKey = `${moduleId}\n${baselineKey(violation)}`;
      if (!unusedBaseline.delete(lookupKey)) {
        const context = diagnosticContexts.get(lookupKey);
        errors.push(`${violation.rule}: ${violation.file}: ${violation.edge}${context ? ` [modules ${context}]` : ''}`);
      }
      violations.push(violation);
    }
  }
  const removed = unusedBaseline.size;
  if (complete && removed)
    warnings.push(`Boundary baseline can shrink by ${removed} entr${removed === 1 ? 'y' : 'ies'}.`);
  return { errors: [...new Set(errors)].sort(), warnings, violations, unusedBaseline, complete };
}

export function loadBaseline(rootInput: string): BoundaryBaseline {
  return JSON.parse(readFileSync(join(resolve(rootInput), BASELINE_PATH), 'utf8')) as BoundaryBaseline;
}

function gitOutput(root: string, args: string[], allowMissing = false): string | undefined {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (allowMissing) return undefined;
    throw new Error((result.stderr || `git ${args.join(' ')} exited ${result.status}`).trim());
  }
  return result.stdout ?? '';
}

function gitBaseFiles(root: string, base: string, manifest: ArchitectureManifest): string[] {
  const paths = gitOutput(root, ['ls-tree', '-r', '--name-only', '-z', base])!.split('\0').filter(Boolean);
  return paths.filter((path) => isProductionPath(path, manifest)).sort();
}

function isProductionPath(path: string, manifest: ArchitectureManifest) {
  return manifest.sourceRoots.some((candidate) => {
    if (!isIncludedByRoot(path, candidate)) return false;
    return !path
      .slice(candidate.path.length)
      .split('/')
      .slice(0, -1)
      .some((part) => part.startsWith('.') || part === 'node_modules');
  });
}

function gitBaseText(root: string, base: string, path: string): string | undefined {
  return gitOutput(root, ['show', `${base}:${path}`], true);
}

function architectureEnvironmentPaths(manifest: ArchitectureManifest): Set<string> {
  const paths = new Set<string>(['tsconfig.base.json', 'tsconfig.json']);
  for (const sourceRoot of manifest.sourceRoots) {
    const workspace = workspaceForPath(sourceRoot.path);
    if (workspace) {
      paths.add(`${workspace}/package.json`);
      paths.add(`${workspace}/tsconfig.json`);
    }
  }
  return paths;
}

const publicationByteLimit = 8 * 1024 * 1024;

function readObjects(root: string, env: NodeJS.ProcessEnv, names: string[], mode: '--batch' | '--batch-check') {
  const result = spawnSync('git', ['--no-replace-objects', 'cat-file', mode, '-Z'], {
    cwd: root,
    env,
    input: names.join('\0') + '\0',
    maxBuffer: publicationByteLimit,
    timeout: 2500,
  });
  if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOBUFS') throw result.error;
  if (result.error || result.status !== 0) throw new Error('Cannot read published architecture inputs.');
  return result.stdout;
}

function publishedBodySize(header: string, name: string) {
  if (header === name + ' missing') return;
  const bytes = Number(/^[0-9a-f]+ blob (\d+)$/.exec(header)?.[1]);
  if (!Number.isSafeInteger(bytes)) throw new Error('Invalid published source size.');
  return bytes;
}

// Read both ends in one bounded Git request. Blob lengths are bytes, including for
// source with non-ASCII text. A missing path is normal for an added file or optional config.
export function publicationBlobs(root: string, env: NodeJS.ProcessEnv, names: string[]) {
  const blobs = new Map<string, string>();
  const bytes = readObjects(root, env, names, '--batch');
  let offset = 0;
  for (const name of names) {
    const end = bytes.indexOf(0, offset);
    if (end < 0) throw new Error('Incomplete Git object header.');
    const header = bytes.toString('utf8', offset, end);
    offset = end + 1;
    const size = publishedBodySize(header, name);
    if (size === undefined) continue;
    if (bytes[offset + size] !== 0) throw new Error('Incomplete Git object.');
    blobs.set(name, bytes.toString('utf8', offset, offset + size));
    offset += size + 1;
  }
  return blobs;
}

// Keep both revisions of each source together. Only an oversized request pays for a
// size lookup. Never inspect partial output or retry a timeout or a broken object.
function* publishedSources(root: string, env: NodeJS.ProcessEnv, files: string[], revisions: string[]) {
  for (let index = 0; index < files.length; index += 128) {
    const batch = files.slice(index, index + 128);
    const width = revisions.length;
    const names = batch.flatMap((path) => revisions.map((rev) => rev + ':' + path));
    try {
      yield { batch, blobs: publicationBlobs(root, env, names) };
      continue;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOBUFS' || batch.length === 1) throw error;
    }
    // --batch-check emits the same NUL-terminated headers as --batch, without the bodies.
    const headers = readObjects(root, env, names, '--batch-check').toString('utf8').split('\0');
    if (headers.length !== names.length + 1) throw new Error('Incomplete published source sizes.');
    let start = 0;
    let bytes = 0;
    for (let i = 0; i < batch.length; i++) {
      let size = 0;
      for (let j = i * width; j < (i + 1) * width; j++) {
        const header = headers[j]!;
        size += Buffer.byteLength(header) + 1;
        const body = publishedBodySize(header, names[j]!);
        if (body !== undefined) size += body + 1;
      }
      if (size > publicationByteLimit) throw new Error('Published source exceeds the request limit.');
      if (bytes + size > publicationByteLimit) {
        yield {
          batch: batch.slice(start, i),
          blobs: publicationBlobs(root, env, names.slice(start * width, i * width)),
        };
        start = i;
        bytes = 0;
      }
      bytes += size;
    }
    yield { batch: batch.slice(start), blobs: publicationBlobs(root, env, names.slice(start * width)) };
  }
}

// An unchanged binding can move from a deferred function to a top-level read.
// An unchanged caller can also lose its exemption when a literal provider starts executing code.
function kernelInitializerAdvice(
  root: string,
  sources: Map<string, ImportEdge[]>,
  packages: Map<string, string>,
  targets: KnownFiles,
  preload?: (paths: string[]) => void,
) {
  if (!sources.size) return [];
  try {
    const imports: ArchitectureGraph['imports'] = {};
    for (const [file, entries] of sources) {
      if (!file.startsWith('services/kernel/src/') || file.endsWith('.d.ts')) continue;
      imports[file] = entries.map((edge) => ({
        ...edge,
        targets: resolveSpecifier(root, file, edge.specifier, packages, targets),
      }));
    }
    return findLoadTimeReads(root, { imports }, Object.keys(imports), preload).map(
      (read) =>
        `${read.file}:${read.line}:${read.column} — ${read.initializer} reads ${read.binding} from ${read.specifier} at load time`,
    );
  } catch {
    return ['Kernel initializer review unavailable. Use the architecture comparison with a captured base.'];
  }
}

type PublishedImportInputs = {
  base: string;
  tip: string;
  env: NodeJS.ProcessEnv;
  parsed: ReadonlyMap<string, ImportEdge[]>;
  limit: number;
  generated: ReadonlySet<string>;
  exceptions: string[];
  compared: boolean;
};

const cycleFileLimit = 128;
const cycleSourceLimit = 128 * 1024;

function runtimeSource(file: string, generated: ReadonlySet<string>) {
  return CODE_EXTENSIONS.has(extname(file)) && !/\.d\.[cm]?ts$/.test(file) && !generated.has(file);
}

const nativeContext = 'tools/release/Dockerfile.dockerignore';
type NativeImport = { file: string; edge: ImportEdge; name: string };

// Only the native recipe's allowlist followed by exclusions. A new dialect
// needs review before it can be evidence that a published source is missing.
function nativeSelection(text: string) {
  if (text.length > 64 * 1024) return;
  const rules = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'));
  if (rules.shift() !== '**' || rules.length > 256) return;
  const include: string[] = [];
  const exclude: string[] = [];
  const segment = /^(?:[\w.-]+|\*\*?|\*\.[\w-]+(?:\.\*)?|\.env\*)$/;
  for (const rule of rules) {
    const allow = rule.startsWith('!');
    if (allow && exclude.length) return;
    const path = allow ? rule.slice(1) : rule;
    if (
      path.length > 256 ||
      (path.match(/\*/g)?.length ?? 0) > 4 ||
      path.split('/').some((part) => part === '.' || part === '..' || !segment.test(part))
    )
      return;
    (allow ? include : exclude).push(path);
  }
  if (!include.length) return;
  return (file: string) => {
    let selected = false;
    for (let path = file; path !== '.'; path = dirname(path)) {
      if (matchesAny(path, exclude)) return false;
      selected ||= matchesAny(path, include);
    }
    return selected;
  };
}

function nativePackageAdvice(
  root: string,
  packages: Map<string, string>,
  files: KnownFiles,
  callers: NativeImport[],
  generated: ReadonlySet<string>,
  preload: (paths: string[]) => void,
) {
  // A package can ship its first caller before its architecture root lands.
  // Add only its own name-matched manifest to this review's private resolver.
  const extra = new Map<string, string>();
  for (const { name } of callers) {
    if (packages.has(name) || !/^@rezics\/[\w-]+$/.test(name)) continue;
    const workspace = 'packages/' + name.slice('@rezics/'.length);
    if (files.has(workspace + '/package.json')) extra.set(name, workspace);
  }
  // Keep the selector and any missing registrations in a single publication batch.
  if (extra.size > 127) return;
  preload([nativeContext, ...Array.from(extra.values(), (path) => path + '/package.json')]);
  const selected = nativeSelection(readText(join(root, nativeContext)));
  if (!selected) return;
  const local = new Map(packages);
  for (const [name, path] of extra) {
    const workspace = join(root, path);
    if (readJson(join(workspace, 'package.json'))?.name === name) local.set(name, workspace);
  }
  const missing = new Map<string, string>();
  const seen = new Set<string>();
  for (const { file, edge } of callers) {
    if (seen.has(edge.specifier) || !selected(file)) continue;
    seen.add(edge.specifier);
    const [target, other] = workspaceExportTargets(root, edge.specifier, local, files, false);
    if (!target || other || !target.startsWith('packages/') || !runtimeSource(target, generated)) continue;
    if (!missing.has(target) && !selected(target))
      missing.set(
        target,
        `${file}:${edge.line} — ${edge.specifier} resolves to ${target}, omitted by ${nativeContext}`,
      );
  }
  return [...missing.values()];
}

// A working-tree graph can be dirty or refreshed by a partial check. Only a
// successful owner audit of the exact Git inputs may leave a publication proof.
type CycleSource = [blob: string, imports: [string, ImportEdge['kind'], number][]];
type CycleProjection = {
  base: string;
  tree: string;
  roots: string;
  environment: string;
  sources: Record<string, CycleSource>;
  active: string[];
  unused: string[];
};

function compactSource(blob: string, imports: ImportEdge[]): CycleSource {
  return [blob, imports.map(({ specifier, kind, ordinal }) => [specifier, kind, ordinal])];
}

function cycleGit(root: string, env: NodeJS.ProcessEnv, ...args: string[]) {
  const result = spawnSync('git', ['--no-replace-objects', ...args], {
    cwd: root,
    env,
    encoding: 'utf8',
    maxBuffer: publicationByteLimit,
    timeout: 2500,
  });
  if (result.error || result.status !== 0 || result.stdout.includes('\ufffd'))
    throw new Error('Incomplete cycle inputs.');
  return result.stdout;
}

// Resolve the saved specifiers, including previously unresolved imports. Adding
// or deleting a file can redirect an unchanged caller. A module move can change
// both ends of a type-only edge without changing either source.
function projectedCycles(
  root: string,
  env: NodeJS.ProcessEnv,
  revision: string,
  expected: ArchitectureManifest,
  proof: CycleProjection,
  {
    deadline = performance.now() + 5000,
    predecessor = false,
    original,
  }: {
    deadline?: number;
    predecessor?: boolean;
    original?: { graph: ArchitectureGraph; tracked: Set<string> };
  },
) {
  const inputs = architectureEnvironmentPaths(expected);
  const names = [MANIFEST_PATH, BASELINE_PATH, ...inputs].map((path) => revision + ':' + path);
  const blobs = publicationBlobs(root, env, names);
  const manifest: ArchitectureManifest = JSON.parse(blobs.get(names[0]!)!);
  const baseline: BoundaryBaseline = JSON.parse(blobs.get(names[1]!)!);
  if (original && [...original.tracked].some((path) => !blobs.has(revision + ':' + path)))
    throw new Error('Missing tracked resolver input.');
  if (
    validateManifest(manifest).length ||
    validateBaseline(baseline).length ||
    (!predecessor && canonical(manifest) !== canonical(expected)) ||
    proof.roots !== sha256(canonical(manifest.sourceRoots))
  )
    throw new Error('Changed cycle inputs.');
  const targets = architectureTargets(manifest, Object.keys(proof.sources));
  const files = [...targets];
  const owners = new Map<string, ArchitectureModule>();
  for (const file of files) {
    if (performance.now() > deadline) throw new Error('Cycle ownership budget exhausted.');
    const matches = moduleForFile(file, manifest);
    if (matches.length !== 1) throw new Error('Ambiguous cycle owner.');
    owners.set(file, matches[0]!);
  }
  let unknownInput = false;
  const located: LocatedEdge<CycleImport>[] = [];
  withSnapshot(
    (absolute) => {
      const path = slash(relative(root, absolute));
      // The ordinary resolver treats a missing optional configuration as empty.
      // A file outside this snapshot is unknown, even when a parser catches the error.
      if (!inputs.has(path)) unknownInput = true;
      return blobs.get(revision + ':' + path) ?? null;
    },
    () => {
      if (environmentHash(root, manifest) !== proof.environment) throw new Error('Cycle resolver changed.');
      const packages = packageRoots(root, manifest);
      for (const [source, [, imports]] of Object.entries(proof.sources)) {
        if (performance.now() > deadline) throw new Error('Cycle resolution budget exhausted.');
        const sourceModule = owners.get(source)!;
        for (const [index, [specifier, kind, ordinal]] of imports.entries()) {
          const resolved = resolveSpecifier(root, source, specifier, packages, targets);
          if (original && canonical(original.graph.imports[source]![index]!.targets) !== canonical(resolved))
            throw new Error('Audit resolution differs from Git.');
          for (const target of resolved)
            located.push({
              source,
              sourceModule,
              edge: { specifier, kind, ordinal },
              target,
              targetModule: owners.get(target)!,
            });
        }
      }
    },
  );
  if (unknownInput) throw new Error('Incomplete cycle resolver snapshot.');
  const cycles = new Map<string, string>();
  reportCycles(
    files,
    manifest.modules.map(({ id }) => id),
    located,
    (owner, rule, file, edge) => {
      cycles.set(owner + '\n' + baselineKey({ rule, file, edge }), file + ': ' + edge + ' [' + owner + ']');
    },
  );
  if (performance.now() > deadline) throw new Error('Cycle projection budget exhausted.');
  return { cycles, baseline, manifest };
}

function retainCycleProjection(
  root: string,
  manifest: ArchitectureManifest,
  baseline: BoundaryBaseline,
  graph: ArchitectureGraph,
  blobs: Map<string, string>,
  result: AuditResult,
  head: string,
) {
  const env = { ...process.env, GIT_NO_LAZY_FETCH: '1' };
  const git = (...args: string[]) => cycleGit(root, env, ...args);
  const [base, tree] = head.split('\n');
  if (!base || !tree || base.length !== 40) return;
  const sources: Record<string, CycleSource> = {};
  const config = architectureEnvironmentPaths(manifest);
  const tracked = new Set<string>();
  for (const entry of git('ls-tree', '-rz', tree).split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const file = entry.slice(tab + 1);
    if (config.has(file)) {
      if (!entry.startsWith('100')) return;
      tracked.add(file);
    }
    const resolver = resolverFiles.find((name) => file === 'scripts/' + name);
    if (resolver && gitBlobId(readFileSync(new URL(resolver, import.meta.url))) !== entry.slice(tab - 40, tab)) return;
    if (!isProductionPath(file, manifest)) continue;
    const blob = blobs.get(file);
    if (!blob || !/^100(?:644|755) blob /.test(entry) || entry.slice(tab - 40, tab) !== blob) return;
    sources[file] = compactSource(blob, graph.imports[file]!);
  }
  if (Object.keys(sources).length !== blobs.size) return;
  const proof: CycleProjection = {
    base,
    tree,
    roots: sha256(canonical(manifest.sourceRoots)),
    environment: graph.environmentHash,
    sources,
    active: [],
    unused: [...result.unusedBaseline],
  };
  const original = projectedCycles(root, env, base, manifest, proof, { original: { graph, tracked } });
  if (canonical(baseline) !== canonical(original.baseline)) return;
  proof.active = [...original.cycles.keys()];
  const reviewed = baselineKeys(baseline);
  if (proof.active.some((key) => !reviewed.has(key) || result.unusedBaseline.has(key))) return;
  const body = canonical(proof);
  const header = base + ' ' + sha256(body) + '\n';
  if (Buffer.byteLength(body) + header.length > publicationByteLimit) return;
  const file = cachePath(root) + '.cycles';
  const temporary = file + '.' + randomUUID();
  try {
    writeFileSync(temporary, header + body, { flag: 'wx', mode: 0o600 });
    if (git('rev-parse', 'HEAD', 'HEAD^{tree}').trim() !== head) return;
    renameSync(temporary, file);
    console.log('Retained cycle comparison base ' + base + '.');
  } finally {
    rmSync(temporary, { force: true });
  }
}

function readCycleProjection(root: string) {
  const file = cachePath(root) + '.cycles';
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile() || stat.size > publicationByteLimit) throw new Error('Invalid cycle projection.');
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const offset = 40 + 1 + 64 + 1;
    if (size <= offset || size > publicationByteLimit) throw new Error('Invalid cycle length.');
    const bytes = Buffer.alloc(size);
    if (readSync(fd, bytes, 0, size, 0) !== size) throw new Error('Incomplete cycle projection.');
    const body = bytes.subarray(offset);
    const header = bytes.toString('utf8', 0, offset);
    if (header.slice(41) !== sha256(body) + '\n') throw new Error('Invalid cycle projection digest.');
    const proof: CycleProjection = JSON.parse(body.toString());
    if (header.slice(0, 41) !== proof.base + ' ') throw new Error('Wrong cycle base.');
    return proof;
  } finally {
    closeSync(fd);
  }
}

function comparePublishedCycles(
  root: string,
  env: NodeJS.ProcessEnv,
  proof: CycleProjection,
  base: string,
  tip: string,
  manifest: ArchitectureManifest,
  edited: Map<string, CycleSource>,
  maxFiles: number,
  remaining: number,
) {
  const deadline = performance.now() + 5000;
  function checkTime() {
    if (performance.now() > deadline) throw new Error('Cycle comparison budget exhausted.');
  }
  if (![proof.base, base, tip].every((id) => /^[a-f0-9]{40}$/.test(id))) throw new Error('Unpinned cycle comparison.');
  const git = (...args: string[]) => {
    checkTime();
    return cycleGit(root, env, ...args);
  };
  if (proof.tree !== git('rev-parse', '--verify', proof.base + '^{tree}').trim()) throw new Error('Wrong cycle tree.');
  if (proof.roots !== sha256(canonical(manifest.sourceRoots))) throw new Error('Changed cycle roots.');
  const config = architectureEnvironmentPaths(manifest);
  let count = 0;
  // Mutate only this private decoded copy. Closeout supplies a filtered list,
  // so both legs require their own complete raw delta, including data targets.
  function advance(from: string, to: string, parsed?: Map<string, CycleSource>) {
    git('merge-base', '--is-ancestor', from, to);
    const fields = git(
      'diff',
      '--raw',
      '--no-abbrev',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '-z',
      from,
      to,
      '--',
    ).split('\0');
    if (fields.pop() !== '' || fields.length % 2) throw new Error('Incomplete cycle delta.');
    let changed = false;
    const pending = new Map<string, string>();
    for (let i = 0; i < fields.length; i += 2) {
      checkTime();
      const path = fields[i + 1]!;
      if (
        config.has(path) ||
        path === 'bun.lock' ||
        path === 'package.json' ||
        resolverFiles.some((name) => path === 'scripts/' + name)
      )
        throw new Error('Cycle checker inputs changed.');
      if (path === MANIFEST_PATH || path === BASELINE_PATH) changed = true;
      if (!isProductionPath(path, manifest)) continue;
      changed = true;
      const header = /^:(000000|100644|100755) (000000|100644|100755) ([0-9a-f]{40}) ([0-9a-f]{40}) ([ADM])$/.exec(
        fields[i]!,
      );
      const old = proof.sources[path];
      if (++count > Math.min(maxFiles, 1024) || !header || (header[5] === 'A' ? !!old : old?.[0] !== header[3]))
        throw new Error('Incomplete production path delta.');
      const id = header[4]!;
      if (header[5] === 'D') delete proof.sources[path];
      else if (!CODE_EXTENSIONS.has(extname(path))) proof.sources[path] = [id, []];
      else if (!parsed) pending.set(path, id);
      else {
        const next = parsed.get(path);
        if (!next || next[0] !== id) throw new Error('Missing changed cycle source.');
        proof.sources[path] = next;
      }
    }
    // At most one extra Git batch for the predecessor. Never fetch an omitted
    // tip source here or retry a partial batch as a smaller review.
    if (pending.size) {
      if (pending.size > cycleFileLimit) throw new Error('Large cycle predecessor.');
      checkTime();
      const bodies = publicationBlobs(root, env, [...pending.values()]);
      for (const [path, id] of pending) {
        checkTime();
        const source = bodies.get(id);
        if (source === undefined || Buffer.byteLength(source) > cycleSourceLimit || gitBlobId(source) !== id)
          throw new Error('Unavailable predecessor source.');
        const result = collectImports(source, path);
        if (result.errors.length) throw new Error('Incomplete predecessor imports.');
        const record = compactSource(id, result.imports);
        remaining -= Buffer.byteLength(canonical(record));
        if (remaining < 0) throw new Error('Large cycle delta.');
        proof.sources[path] = record;
      }
    }
    checkTime();
    return changed;
  }

  const previous =
    proof.base !== base && advance(proof.base, base)
      ? projectedCycles(root, env, base, manifest, proof, { deadline, predecessor: true })
      : undefined;
  if (!advance(base, tip, edited) && previous) {
    // The second delta proved both endpoints use these exact inputs.
    if (canonical(previous.manifest) !== canonical(manifest)) throw new Error('Changed cycle manifest.');
    checkTime();
    return { notices: [], active: previous.cycles.size, retired: 0 };
  }
  const active = new Set(previous?.cycles.keys() ?? proof.active);
  const reviewed = previous ? baselineKeys(previous.baseline) : new Set([...proof.active, ...proof.unused]);
  const { cycles, baseline } = projectedCycles(root, env, tip, manifest, proof, { deadline });
  const retained = baselineKeys(baseline);
  const notices: string[] = [];
  for (const [key, label] of cycles) {
    if (!active.has(key)) notices.push((reviewed.has(key) ? 'Restored cycle: ' : 'New cycle: ') + label);
    else if (reviewed.has(key) && !retained.has(key))
      notices.push('Cycle still present after exception removal: ' + label);
  }
  checkTime();
  return { notices, active: cycles.size, retired: [...active].filter((key) => !cycles.has(key)).length };
}

// Only a newly added value edge can start a notice. Search forward from its
// target, sharing tip reads across all starts in the same publication.
function publishedCycles(
  root: string,
  manifest: ArchitectureManifest,
  packages: Map<string, string>,
  targets: KnownFiles,
  starts: LocatedEdge[],
  { tip, env, parsed, limit, generated }: PublishedImportInputs,
) {
  const graph = new Map<string, Set<string>>();
  const reached = new Map<string, ArchitectureModule>();
  let pending: string[] = [];
  let partial = false;

  function follow(source: string, target: string, owner: ArchitectureModule) {
    if (!reached.has(target)) {
      if (reached.size >= limit) {
        partial = true;
        return;
      }
      reached.set(target, owner);
      pending.push(target);
    }
    if (!graph.has(source)) graph.set(source, new Set());
    graph.get(source)!.add(target);
  }
  for (const { source, target, sourceModule } of starts) follow(source, target, sourceModule);

  // Bound the entire walk, even for --imports. A wide barrel or a long
  // chain must never turn publication into a full architecture scan.
  let batches = 0;
  let bytes = 0;
  let inspected = 0;
  try {
    walk: while (pending.length) {
      const level = pending;
      pending = [];
      const missing = level.filter((file) => !parsed.has(file));
      if (missing.length && ++batches > 6) {
        partial = true;
        break;
      }
      const blobs = missing.length
        ? publicationBlobs(
            root,
            env,
            missing.map((file) => tip + ':' + file),
          )
        : undefined;
      for (const file of level) {
        const owner = reached.get(file)!;
        let edges = parsed.get(file);
        if (!edges) {
          const text = blobs?.get(tip + ':' + file);
          const size = text === undefined ? 0 : Buffer.byteLength(text);
          if (text === undefined || size > cycleSourceLimit || bytes + size > 2 * 1024 * 1024) {
            partial = true;
            continue;
          }
          bytes += size;
          const result = collectImports(text, file);
          if (result.errors.length) {
            partial = true;
            continue;
          }
          edges = result.imports;
        }
        for (const edge of edges) {
          if (++inspected > 2048) {
            partial = true;
            break walk;
          }
          if (edge.kind !== 'value' || edge.ordinal !== 1) continue;
          const resolved = resolveSpecifier(root, file, edge.specifier, packages, targets);
          for (const target of resolved) {
            if (!runtimeSource(target, generated) || !matchesAny(target, owner.paths)) continue;
            const [destination, other] = moduleForFile(target, manifest);
            if (destination !== owner || other) continue;
            if (resolved.length === 1) follow(file, target, owner);
            else partial = true;
          }
        }
      }
    }
  } catch {
    partial = true;
  }
  return { partial, notices: cycleWitnesses(graph, starts) };
}

function cycleWitnesses(graph: Map<string, Set<string>>, starts: LocatedEdge[]) {
  // The walk may also reach old cycles. Keep one shortest path through an
  // added edge per affected component, with the actual import location.
  const edges: Array<[string, string]> = [];
  for (const [from, next] of graph) for (const to of next) edges.push([from, to]);
  const labels = componentLabels([...graph.keys()], edges);
  const witnesses = new Map<string, { length: number; notice: string }>();
  for (const { source, edge, target } of starts) {
    const label = labels.get(source);
    if (!label || labels.get(target) !== label) continue;
    const seen = new Set([target]);
    const paths = [[target]];
    for (const path of paths) {
      if (path.length >= (witnesses.get(label)?.length ?? Infinity)) break;
      const file = path.at(-1)!;
      if (file === source) {
        const via = path.map((step) => slash(relative(dirname(source), step))).join(' -> ');
        witnesses.set(label, {
          length: path.length,
          notice: source + ':' + edge.line + ' — value-import cycle via ' + via,
        });
        break;
      }
      for (const next of graph.get(file) ?? []) {
        if (seen.has(next) || labels.get(next) !== label) continue;
        seen.add(next);
        paths.push([...path, next]);
      }
    }
  }
  return [...witnesses.values()].map(({ notice }) => notice);
}

function directImportReview(
  root: string,
  manifest: ArchitectureManifest,
  imports: Map<string, ImportEdge[]>,
  files: KnownFiles,
  options: {
    baseline?: BoundaryBaseline;
    changedKernel?: Map<string, ImportEdge[]>;
    visibilityChanges?: ReadonlySet<ImportEdge>;
    published?: PublishedImportInputs;
    preload?: (paths: string[]) => void;
  } = {},
) {
  const generated = architectureTargets(manifest, []);
  const targets = {
    has(file: string) {
      return generated.has(file) || (files.has(file) && isProductionPath(file, manifest));
    },
  };
  const packages = packageRoots(root, manifest);
  const exports = packageExportTargetMap(root, manifest);
  const recorded = options.baseline && baselineKeys(options.baseline);
  const starts: LocatedEdge[] = [];
  let skippedStarts = false;
  const issues: string[] = [];
  const retained: string[] = [];
  const native: NativeImport[] = [];
  const outsideRoots: string[] = [];
  for (const [file, entries] of imports) {
    const [source, second] = moduleForFile(file, manifest);
    if (!source || second) continue;
    const runtime = options.published && runtimeSource(file, generated);
    const service = runtime && /^services\/(?:auth|kernel|geo)\/src\//.test(file);
    for (const edge of entries) {
      const firstValue =
        runtime && edge.kind === 'value' && edge.ordinal === 1 && !options.visibilityChanges?.has(edge);
      if (service && firstValue) {
        const name = packageName(edge.specifier);
        if (name && (packages.has(name) || name.startsWith('@rezics/'))) native.push({ file, edge, name });
      }
      const resolved = resolveSpecifier(root, file, edge.specifier, packages, targets);
      if (!resolved.length) {
        const otherTargets = resolveSpecifier(root, file, edge.specifier, packages, files);
        if (!otherTargets.length && options.visibilityChanges?.has(edge))
          issues.push(`${file}:${edge.line} — ${edge.specifier} has no published target after entry withdrawal`);
        for (const path of otherTargets) {
          if (targets.has(path)) continue;
          const extension = extname(path);
          if (CODE_EXTENSIONS.has(extension))
            outsideRoots.push(`${file}:${edge.line} — ${path} is outside production roots`);
          else if (
            edge.kind === 'value' &&
            (extension === '.json' || extension === '.sql') &&
            manifest.sourceRoots.some((entry) => isRootCandidate(path, entry))
          )
            outsideRoots.push(`${file}:${edge.line} — ${path} is omitted by the production root's file types`);
        }
      }
      for (const target of resolved) {
        const [destination, other] = moduleForFile(target, manifest);
        if (!destination || other) continue;
        if (firstValue && source === destination && runtimeSource(target, generated)) {
          if (resolved.length !== 1 || starts.length >= cycleFileLimit) skippedStarts = true;
          else starts.push({ source: file, sourceModule: source, edge, target, targetModule: destination });
        }
        const problems = dependencyIssues(source, destination, edge.specifier, target, exports);
        if (!problems.length) continue;
        const label = `${file}:${edge.line} — ${source.id} -> ${destination.id} via ${target}`;
        const open: string[] = [];
        // An exception for one rule does not cover a second problem on the same import.
        for (const [rule, reason] of problems) {
          // The import already existed. Only its entry permission changed.
          if (options.visibilityChanges?.has(edge) && rule !== 'rule 2') continue;
          const detail = reason ?? 'private entry';
          const key = dependencyEdge(edge, target, reason);
          if (recorded?.has(`${source.id}\n${baselineKey({ rule, file, edge: key })}`))
            retained.push(`${label} (${detail})`);
          else open.push(detail);
        }
        if (open.length) issues.push(`${label} (${open.join(', ')})`);
      }
    }
  }
  if (native.length && options.published && options.preload && files.has(nativeContext)) {
    try {
      const advice = nativePackageAdvice(root, packages, files, native, generated, options.preload);
      if (!advice) throw new Error('Unsupported native context');
      outsideRoots.push(...advice);
    } catch {
      options.published.exceptions.push('Review new native workspace imports against ' + nativeContext + ' manually.');
    }
  }
  if (options.published && (starts.length || skippedStarts)) {
    const cycles = publishedCycles(root, manifest, packages, targets, starts, options.published);
    issues.push(...cycles.notices);
    if (!options.published.compared && (cycles.partial || skippedStarts))
      options.published.exceptions.push(
        'Incomplete value-import cycle review. Compare with bun scripts/architecture.ts --changed ' +
          options.published.base,
      );
  }
  const initializers = kernelInitializerAdvice(
    root,
    options.changedKernel ?? imports,
    packages,
    targets,
    options.preload,
  );
  return { issues, retained, outsideRoots, initializers };
}

function workingFiles(root: string): KnownFiles {
  return {
    has(path: string) {
      // Storybook contains maintained callers and providers outside production roots.
      if (path.split('/').some((part) => (part.startsWith('.') && part !== '.storybook') || part === 'node_modules'))
        return false;
      try {
        return lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true;
      } catch (error) {
        // An index fallback under an excluded file cannot be a separate source.
        if ((error as NodeJS.ErrnoException).code === 'ENOTDIR') return false;
        throw error;
      }
    },
  };
}

// Surface a new or retargeted literal claim even when the imported component exists.
// Only the built catalogue can identify the actual React API and decide ownership.
function storyOwnerAdvice(file: string, text: string, changes: NonNullable<ReturnType<typeof changedImports>>) {
  if (!file.endsWith('.stories.tsx') || !text.includes('api-owner')) return;
  function claim(parsed: typeof changes.after) {
    const { body } = parsed.program;
    const exported = body.find((node) => node.type === 'ExportDefaultDeclaration');
    if (!exported) return;
    let meta = runtimeExpression(exported.declaration);
    if (meta.type === 'Identifier') {
      const name = meta.name;
      for (const node of body) {
        if (node.type !== 'VariableDeclaration' || node.kind !== 'const') continue;
        const value = node.declarations.find(({ id }) => id.type === 'Identifier' && id.name === name);
        if (value?.init) meta = runtimeExpression(value.init);
      }
    }
    if (meta.type !== 'ObjectExpression') return;
    let tag: number | undefined;
    let component: string | undefined;
    for (const property of meta.properties) {
      if (property.type !== 'Property' || property.computed) return;
      const { key, value } = property;
      if (key.type !== 'Identifier') continue;
      if (key.name === 'component' && value.type === 'Identifier') component = value.name;
      if (key.name === 'tags' && value.type === 'ArrayExpression')
        tag = value.elements.find((item) => item?.type === 'Literal' && item.value === 'api-owner')?.start;
    }
    if (tag === undefined || !component) return;
    for (const { entries, moduleRequest } of parsed.module.staticImports) {
      const binding = entries.find(({ localName, isType }) => !isType && localName.value === component);
      if (!binding || binding.importName.kind === 'NamespaceObject') continue;
      const path = moduleRequest.value;
      const source = /^\.\.?\//.test(path) ? slash(join(dirname(file), path)) : path;
      return { tag, target: `${binding.importName.name ?? 'default'} from ${source}` };
    }
    return { tag, target: component };
  }
  const current = claim(changes.after);
  if (!current || (changes.before && claim(changes.before)?.target === current.target)) return;
  const line = text.slice(0, current.tag).split('\n').length;
  return (
    `Review ${file}:${line} — api-owner for ${current.target}. Check which other groups tag this API in the catalogue. ` +
    'docs/development/storybook/publication.md#component-api-ownership'
  );
}

/** Read one working file and resolve just its direct imports, including uncommitted neighbors. */
export function sourceImportReview(root: string, manifest: ArchitectureManifest, file: string, all = false) {
  if (!CODE_EXTENSIONS.has(extname(file))) return;
  const files = workingFiles(root);
  if (!files.has(file)) return;
  const source = lstatSync(join(root, file));
  if (!source.isFile() || source.size > 8 * 1024 * 1024) throw new Error('Expected a source file up to 8 MiB.');
  const text = readText(join(root, file));
  const production = isProductionPath(file, manifest);
  const named = text.includes('import') || text.includes('export');
  if (!production && !named) return;
  const { imports, errors } = production ? collectImports(text, file) : { imports: [], errors: [] };
  if (errors.length) throw new Error('Incomplete import list.');
  const { issues, retained, outsideRoots, initializers } = imports.length
    ? directImportReview(root, manifest, new Map([[file, imports]]), files, { baseline: loadBaseline(root) })
    : { issues: [], retained: [], outsideRoots: [], initializers: [] };
  let missing: string[] = [];
  let bindingReview: string | undefined;
  let storyApiOwner: string | undefined;
  try {
    const changes = named ? changedImports(file, undefined, text) : undefined;
    if (named && !changes) throw new Error('Incomplete binding list.');
    if (changes) storyApiOwner = storyOwnerAdvice(file, text, changes);
    const incomplete = new Set<string>();
    missing = addedBindingAdvice(
      root,
      process.env,
      undefined,
      new Map([[file, changes?.added ?? []]]),
      files,
      128,
      incomplete,
    );
    if (incomplete.size) bindingReview = 'Check syntax in providers with incomplete exports.';
  } catch {
    bindingReview = 'Named import review unavailable. Check the relative providers directly.';
  }
  const count = Math.max(issues.length, retained.length, outsideRoots.length, initializers.length, missing.length);
  if (!count && !bindingReview && !storyApiOwner) return;
  const limit = all ? Infinity : 4;
  return {
    missingExports: missing.length ? missing.slice(0, limit) : undefined,
    bindingReview,
    storyApiOwner,
    review: issues.length ? issues.slice(0, limit) : undefined,
    recordedExceptions: retained.length ? retained.slice(0, limit) : undefined,
    kernelInitializers: initializers.length ? initializers.slice(0, limit) : undefined,
    checkWhetherShipped: outsideRoots.length ? outsideRoots.slice(0, limit) : undefined,
    more: count > limit ? 'Use --all for every direct import finding.' : undefined,
  };
}

// Compare additions against the previous published baseline. Retiring an old entry
// still requires a complete graph, even when its import appears to be gone.
function publishedExceptionAdvice(
  root: string,
  env: NodeJS.ProcessEnv,
  base: string,
  tip: string,
  manifest: ArchitectureManifest,
  paths: readonly string[],
  removed: readonly string[],
  detached: Map<string, Set<string>>,
  previous?: ArchitectureManifest,
): string[] {
  const manifestChanged = paths.includes(MANIFEST_PATH);
  const baselineChanged = paths.includes(BASELINE_PATH);
  if (removed.includes(BASELINE_PATH)) return [`Review removed boundary baseline ${BASELINE_PATH}.`];
  if (!manifestChanged && !baselineChanged && !removed.length && !detached.size) return [];
  const name = tip + ':' + BASELINE_PATH;
  const priorBaseline = base + ':' + BASELINE_PATH;
  const names = [name];
  if (baselineChanged) names.push(priorBaseline);
  const blobs = publicationBlobs(root, env, names);
  const text = blobs.get(name);
  if (text === undefined && !baselineChanged) return [];
  if (!text) throw new Error('Missing published boundary baseline.');
  const baseline: BoundaryBaseline = JSON.parse(text);
  const deleted = new Set(removed);
  const notices: string[] = [];
  if (baselineChanged) {
    const issues = validateBaseline(baseline);
    if (issues.length) return issues.map((issue) => 'Review ' + BASELINE_PATH + ' — ' + issue);
    const prior = blobs.get(priorBaseline);
    const before: BoundaryBaseline = prior === undefined ? { version: 1, modules: {} } : JSON.parse(prior);
    for (const issue of compareBaselineEntries(before, baseline)) notices.push('Review ' + issue);
    if (!manifestChanged && !removed.length && !detached.size) return notices;
  }
  // Index only declared paths. Resolving all callers against all modules would turn
  // one manifest edit into a repository scan.
  function visibility(map: ArchitectureManifest) {
    const modules = new Map(map.modules.map((item) => [item.id, item]));
    const entries = new Set(map.modules.flatMap((item) => item.publicEntries));
    const bindings = new Set(map.modules.flatMap((item) => item.compositionEntries ?? []));
    return (source: string, target: string) => {
      const caller = modules.get(source);
      if (!caller) return false;
      return (
        entries.has(target) ||
        (caller.kind === 'composition root' && bindings.has(target)) ||
        (matchesAny(target, caller.paths) && !matchesAny(target, caller.excludes))
      );
    };
  }
  const wasVisible = previous && visibility(previous);
  const nowVisible = previous && visibility(manifest);
  for (const [id, group] of Object.entries(baseline.modules)) {
    for (const { rule, file, edge } of group.violations) {
      if (rule !== 'rule 2') continue;
      const split = edge.lastIndexOf(' => ');
      if (split < 0) continue;
      const target = edge.slice(split + 4);
      if (
        deleted.has(file) ||
        deleted.has(target) ||
        detached.get(file)?.has(edge.slice(0, split + 4)) ||
        (wasVisible && nowVisible && nowVisible(id, target) && !wasVisible(id, target))
      )
        notices.push(`Review a possibly obsolete private-entry exception in ${BASELINE_PATH} for ${file} — ${edge}`);
    }
  }
  return notices;
}

// A directory index, emitted extension or declaration can still supply a moved file.
// Only look among deletions when the published tree has no resolution at all.
function relativeProvider(
  root: string,
  file: string,
  path: string,
  tracked: KnownFiles,
  deleted?: ReadonlySet<string>,
) {
  if (!/^\.\.?\//.test(path)) return;
  // A loader can change a code module's exports. Match data by explicit file name only.
  const resource = resourcePath(path);
  const data = DATA_EXTENSIONS.has(extname(resource));
  const candidate = join(dirname(file), data ? resource : path);
  let found = resolveCandidate(root, candidate, tracked);
  if (!found.length && deleted?.size) found = resolveCandidate(root, candidate, deleted);
  const [provider] = found;
  if (!provider || (!data && DATA_EXTENSIONS.has(extname(provider)))) return;
  if (found.every((target) => target === provider)) return provider;
}

type EntryScope = 'public' | 'composition';
type WithdrawnEntries = {
  paths: ReadonlyMap<string, EntryScope>;
  aliases: ReadonlyMap<string, EntryScope>;
  bindingProviders: ReadonlyMap<string, string>;
  manifest: ArchitectureManifest;
};

// Keep the pre-edit guide and the published check on the same literal path rules.
function callerCandidates(
  root: string,
  env: NodeJS.ProcessEnv,
  providers: ReadonlySet<string>,
  tracked: KnownFiles,
  maxFiles: number,
  tip?: string,
  deleted?: ReadonlySet<string>,
  withdrawn?: WithdrawnEntries,
) {
  const needles = new Set<string>();
  for (const name of withdrawn?.aliases.keys() ?? []) {
    for (const quote of ["'", '"']) {
      needles.add(quote + name + quote);
      needles.add(quote + name + '?');
      needles.add(quote + name + '#');
    }
  }
  for (const name of withdrawn?.bindingProviders.keys() ?? []) {
    for (const quote of ["'", '"']) needles.add(quote + name + quote);
  }
  for (const file of providers) {
    const ext = extname(file);
    if (DATA_EXTENSIONS.has(ext)) {
      for (const end of ["'", '"', '?', '#']) needles.add('/' + basename(file) + end);
      continue;
    }
    const stem = basename(file, ext);
    const forms = [basename(file), stem];
    for (const [emitted, sources] of Object.entries(EMITTED_SOURCE_EXTENSIONS))
      if (sources.includes(ext)) forms.push(stem + emitted);
    if (stem === 'index') forms.push(basename(dirname(file)));
    for (const form of forms) for (const quote of ["'", '"']) needles.add('/' + form + quote);
  }
  if (!needles.size) return [];
  const grep = spawnSync(
    'git',
    [
      '--no-replace-objects',
      'grep',
      '--no-color',
      '--no-textconv',
      '-IzF',
      '-f',
      '-',
      ...(tip ? [tip] : ['--threads=8']),
      '--',
      ...[...CODE_EXTENSIONS].map((ext) => '*' + ext),
    ],
    {
      cwd: root,
      env,
      input: [...needles].join('\n') + '\n',
      encoding: 'utf8',
      timeout: !tip ? 3500 : Number.isFinite(maxFiles) ? 7500 : 30000,
      maxBuffer: Number.isFinite(maxFiles) ? 4 * 1024 * 1024 : 32 * 1024 * 1024,
    },
  );
  if (grep.status === 1 && !grep.error) return [];
  if (grep.status !== 0 || grep.error) throw new Error('Cannot locate callers.');
  // A common leaf name can match many unrelated modules (work, model,
  // index). Resolve the literal path before reading the whole caller blob.
  const callers = new Set<string>();
  for (const record of grep.stdout.split('\n')) {
    const [key, line] = record.split('\0');
    if (!key || !line) continue;
    const file = tip ? key.slice(tip.length + 1) : key;
    if (withdrawn && (withdrawn.aliases.size || withdrawn.bindingProviders.size)) {
      for (const match of line.matchAll(/(['"])([^'"\r\n]+)\1/g)) {
        if (
          (withdrawn.bindingProviders.has(match[2]!) || withdrawn.aliases.has(resourcePath(match[2]!))) &&
          isProductionPath(file, withdrawn.manifest)
        )
          callers.add(key);
      }
    }
    for (const match of line.matchAll(/['"](\.\.?\/[^'"\r\n]+)['"]/g)) {
      // Skip unrelated directories before probing each resolution against the working tree.
      if (!tip && !relativeProvider(root, file, match[1]!, providers)) continue;
      const provider = relativeProvider(root, file, match[1]!, tracked, deleted);
      if (provider && providers.has(provider)) callers.add(key);
    }
  }
  const selected = [...callers];
  if (tip && selected.length > maxFiles) throw new Error('Large caller set.');
  return selected;
}

// Use one working-tree search. A popular production entry must not exhaust the
// separate allowance for its tests, stories and scripts.
export function sourceCallers(root: string, manifest: ArchitectureManifest, file: string, all = false) {
  const data = DATA_EXTENSIONS.has(extname(file));
  if (!data && (!CODE_EXTENSIONS.has(extname(file)) || !isProductionPath(file, manifest))) return;
  const files = workingFiles(root);
  if (!files.has(file)) return;
  if (data && gitOutput(root, ['--literal-pathspecs', 'ls-files', '-z', '--', file]) !== file + '\0') return;
  const limit = 128;
  const callers = callerCandidates(root, process.env, new Set([file]), files, limit);
  if (!callers.length) return;
  const maxBytes = 8 * 1024 * 1024;
  const path = join(root, file);
  const known =
    !data && lstatSync(path).size <= maxBytes ? providerBindings(file, readText(path), new Set()) : undefined;
  const missing = new Set<string>();
  const production: string[] = [];
  const outside: string[] = [];
  for (const caller of callers) (isProductionPath(caller, manifest) ? production : outside).push(caller);

  function list(group: string[]) {
    if (group.length > limit) return 'Over ' + limit + ' candidate files. Inspect the callers directly.';
    const matches = new Map<string, Set<string>>();
    function record(key: string, label: string) {
      if (!matches.has(key)) matches.set(key, new Set());
      matches.get(key)!.add(label);
    }
    let remaining = maxBytes;
    for (const caller of group) {
      if (!files.has(caller)) continue;
      remaining -= lstatSync(join(root, caller)).size;
      if (remaining < 0) return 'Over 8 MiB of caller source. Inspect the callers directly.';
      const text = readText(join(root, caller));
      const syntax = 'Check syntax before relying on this caller list.';
      if (data) {
        const { imports, errors } = collectImports(text, caller);
        for (const { specifier, line } of imports)
          if (relativeProvider(root, caller, specifier, files) === file) record(caller + ':' + line, specifier);
        if (errors.length) record(caller, syntax);
        continue;
      }
      const parsed = namedUses(caller, text, (specifier, name, offset, typeOnly) => {
        if (relativeProvider(root, caller, specifier, files) !== file) return;
        const key = caller + ':' + text.slice(0, offset).split('\n').length;
        record(key, typeOnly ? 'type ' + name : name);
        if (known && name !== 'default' && !known.declarations.has(name) && !known.types.has(name))
          missing.add(key + ' — ' + file + ' does not export ' + name);
      });
      if (parsed === false) record(caller, syntax);
    }
    return preview([...matches].map(([place, names]) => place + ' — ' + [...names].sort().join(', ')));
  }

  function preview(rows: string[]) {
    if (!rows.length) return;
    return all || rows.length <= 4 ? rows : [...rows.slice(0, 4), 'Use --all for all ' + rows.length + ' locations.'];
  }

  const callersInProduction = list(production);
  const callersOutsideProduction = list(outside);
  return { missingExports: preview([...missing]), callersInProduction, callersOutsideProduction };
}

// Verify just newly imported names against unique, explicit local providers at the published tip.
function addedBindingAdvice(
  root: string,
  env: NodeJS.ProcessEnv,
  tip: string | undefined,
  added: Map<string, AddedBinding[]>,
  tracked: KnownFiles,
  maxFiles: number,
  incomplete: Set<string>,
) {
  const uses = new Map<string, { caller: string; name: string; line: number }[]>();
  for (const [caller, bindings] of added) {
    for (const { path, name, line } of bindings) {
      const provider = relativeProvider(root, caller, path, tracked);
      if (!provider || !/\.(?:ts|tsx|mts)$/.test(provider) || /\.d\.m?ts$/.test(provider)) continue;
      if (!uses.has(provider)) uses.set(provider, []);
      uses.get(provider)!.push({ caller, name, line });
    }
  }
  if (uses.size > maxFiles) throw new Error('Large provider set.');
  const files = [...uses.keys()];
  const notices = new Set<string>();
  function check(provider: string, text: string) {
    const known = providerBindings(provider, text, incomplete);
    if (!known) return;
    for (const { caller, name, line } of uses.get(provider)!)
      if (!known.declarations.has(name) && !known.types.has(name))
        notices.add(caller + ':' + line + ' — ' + provider + ' does not export ' + name);
  }
  if (tip) {
    for (const { blobs } of publishedSources(root, env, files, [tip]))
      for (const [key, text] of blobs) check(key.slice(tip.length + 1), text);
  } else {
    let remaining = 8 * 1024 * 1024;
    for (const file of files) {
      const path = join(root, file);
      remaining -= lstatSync(path).size;
      if (remaining < 0) throw new Error('Large local providers.');
      check(file, readText(path));
    }
  }
  return [...notices].sort();
}

// A public entry restricted to composition still needs its application callers reviewed.
function narrowedEntries(previous: ArchitectureManifest, current: ArchitectureManifest) {
  const visible = new Set(current.modules.flatMap((module) => module.publicEntries));
  const composition = new Set(current.modules.flatMap((module) => module.compositionEntries ?? []));
  const lost = new Map<string, EntryScope>();
  for (const module of previous.modules) {
    for (const path of module.compositionEntries ?? [])
      if (!visible.has(path) && !composition.has(path)) lost.set(path, 'composition');
    for (const path of module.publicEntries)
      if (!visible.has(path) && !path.includes('*') && (path.startsWith('@') || CODE_EXTENSIONS.has(extname(path))))
        lost.set(path, 'public');
  }
  return lost;
}

function exactPackageProviders(
  root: string,
  manifest: ArchitectureManifest,
  config: ReadonlyMap<string, string>,
  revision: string,
) {
  const exports = withSnapshot(
    (file) => config.get(revision + ':' + slash(relative(root, file))) ?? null,
    () => packageExportTargetMap(root, manifest),
  );
  // Conditional exports with different providers need a captured-base comparison.
  const providers = new Map<string, string | undefined>();
  for (const [file, names] of exports) {
    for (const name of names) {
      if (/[*\s'"?#]/.test(name)) continue;
      providers.set(name, providers.has(name) ? undefined : file);
    }
  }
  return providers;
}

// An exported name and its file can disappear together. Look up exact declarations
// in the base, then let the ordinary tip resolver decide what each caller can still use.
function withdrawnProviders(
  root: string,
  env: NodeJS.ProcessEnv,
  base: string,
  previous: ArchitectureManifest | undefined,
  lost: ReadonlyMap<string, EntryScope>,
  exceptions: string[],
) {
  const paths = new Map([...lost].filter(([entry]) => !entry.startsWith('@')));
  const aliases = new Map<string, EntryScope>();
  if (!previous || !lost.size) return { paths, aliases };
  const inputs = [...architectureEnvironmentPaths(previous)].filter((path) => path.endsWith('/package.json'));
  if (!inputs.length) return { paths, aliases };
  let config: Map<string, string>;
  try {
    config = publicationBlobs(
      root,
      env,
      inputs.map((path) => base + ':' + path),
    );
  } catch {
    exceptions.unshift('Review withdrawn package entries with a captured base. Package metadata was unavailable.');
    return { paths, aliases };
  }
  const providers = exactPackageProviders(root, previous, config, base);
  for (const [name, file] of providers) {
    if (
      file &&
      lost.has(name) &&
      !file.includes('*') &&
      CODE_EXTENSIONS.has(extname(file)) &&
      isProductionPath(file, previous)
    )
      paths.set(file, 'public');
  }
  for (const [name, file] of providers) {
    const scope = file && paths.get(file);
    if (scope) aliases.set(name, scope);
  }
  return { paths, aliases };
}

// A package entry can keep its path while losing a named re-export. Only follow
// names with the same single provider at both pins, never a redirected alias.
function removedBindingAliases(
  root: string,
  env: NodeJS.ProcessEnv,
  base: string,
  tip: string,
  removed: ReadonlyMap<string, RemovedBindings>,
  options: {
    manifest: ArchitectureManifest;
    previous: ArchitectureManifest | undefined;
    tracked: KnownFiles;
    exceptions: string[];
  },
) {
  const { manifest, previous, tracked, exceptions } = options;
  const inputs = new Set<string>();
  for (const file of removed.keys()) {
    const workspace = workspaceForPath(file);
    if (workspace && tracked.has(workspace + '/package.json')) inputs.add(workspace + '/package.json');
  }
  const aliases = new Map<string, string>();
  if (!inputs.size) return aliases;
  let config: Map<string, string>;
  try {
    config = publicationBlobs(
      root,
      env,
      [...inputs].flatMap((path) => [base + ':' + path, tip + ':' + path]),
    );
  } catch {
    exceptions.unshift('Review removed package bindings directly. Package metadata was unavailable.');
    return aliases;
  }
  const before = exactPackageProviders(root, previous ?? manifest, config, base);
  const after = exactPackageProviders(root, manifest, config, tip);
  for (const [name, file] of before) {
    if (file && removed.has(file) && after.get(name) === file) aliases.set(name, file);
  }
  return aliases;
}

// A moved export can leave an unchanged caller outside production roots.
// Read only literal candidates in the published tree, including native fixtures.
function movedProviderAdvice(
  root: string,
  env: NodeJS.ProcessEnv,
  tip: string,
  removed: Map<string, RemovedBindings>,
  deleted: ReadonlySet<string>,
  tracked: KnownFiles,
  maxFiles: number,
  incomplete: Set<string>,
  withdrawn: WithdrawnEntries,
  formerLeaves: ReadonlySet<string>,
  revisit: (file: string, edge: ImportEdge, scope: EntryScope | 'initializer') => void,
) {
  const providers = new Set([...removed.keys(), ...deleted, ...withdrawn.paths.keys(), ...formerLeaves]);
  const selected = callerCandidates(root, env, providers, tracked, maxFiles, tip, deleted, withdrawn);
  const notices = new Set<string>();
  for (let i = 0; i < selected.length; i += 64) {
    for (const [key, text] of publicationBlobs(root, env, selected.slice(i, i + 64))) {
      const file = key.slice(tip.length + 1);
      if (deleted.size || withdrawn.paths.size || formerLeaves.size) {
        const { imports, errors } = collectImports(text, file);
        if (errors.length) {
          incomplete.add(file);
          continue;
        }
        for (const edge of imports) {
          const alias = withdrawn.aliases.get(resourcePath(edge.specifier));
          if (alias) {
            revisit(file, edge, alias);
            continue;
          }
          const provider = relativeProvider(root, file, edge.specifier, tracked, deleted);
          if (!provider) continue;
          const scope = withdrawn.paths.get(provider);
          if (scope && !deleted.has(provider)) revisit(file, edge, scope);
          if (formerLeaves.has(provider)) revisit(file, edge, 'initializer');
          if (deleted.has(provider))
            notices.add(file + ':' + edge.line + ' — ' + edge.specifier + ' still points to deleted ' + provider);
        }
      }
      if (!removed.size) continue;
      const aliases =
        withdrawn.bindingProviders.size && isProductionPath(file, withdrawn.manifest)
          ? withdrawn.bindingProviders
          : undefined;
      const parsed = namedUses(file, text, (path, name, offset, typeOnly) => {
        const provider = aliases?.get(path) ?? relativeProvider(root, file, path, tracked);
        if (!provider) return;
        const lost = removed.get(provider)?.get(name);
        if (!lost || (typeOnly && lost === 'value')) return;
        const line = text.slice(0, offset).split('\n').length;
        notices.add(file + ':' + line + ' — ' + provider + ' no longer exports ' + name);
      });
      if (parsed === false) incomplete.add(file);
    }
  }
  return [...notices].sort();
}

/** Inspect newly written direct imports from Git. A build-only dependency can legitimately sit outside the graph. */
export function reviewPublishedImports(
  root: string,
  manifest: ArchitectureManifest,
  paths: string[],
  base: string,
  tip: string,
  env: NodeJS.ProcessEnv,
  maxFiles = Infinity,
  removed: readonly string[] = [],
) {
  const files: string[] = [];
  const support: string[] = [];
  for (const file of paths) {
    if (!CODE_EXTENSIONS.has(extname(file))) continue;
    (isProductionPath(file, manifest) ? files : support).push(file);
  }
  const detached = new Map<string, Set<string>>();
  const addedBindings = new Map<string, AddedBinding[]>();
  const removedExports = new Map<string, RemovedBindings>();
  const formerLeaves = new Set<string>();
  const incomplete = new Set<string>();
  const generated = architectureTargets(manifest, []);
  const deleted = new Set(
    removed.filter((path) => {
      const ext = extname(path);
      return !generated.has(path) && (CODE_EXTENSIONS.has(ext) || DATA_EXTENSIONS.has(ext));
    }),
  );
  let parserUnavailable = false;
  if (files.length + deleted.size > maxFiles) throw new Error('Large publication.');
  const additions = new Map<string, ImportEdge[]>();
  const parsed = new Map<string, ImportEdge[]>();
  const cycleEdits = new Map<string, CycleSource>();
  let remaining = publicationByteLimit;
  let projection: CycleProjection | undefined;
  let incompleteCycles = false;
  try {
    projection = readCycleProjection(root);
  } catch {
    incompleteCycles = true;
  }
  const kernel = new Map<string, ImportEdge[]>();
  for (const { batch, blobs } of publishedSources(root, env, files, [tip, base])) {
    for (const file of batch) {
      const source = blobs.get(tip + ':' + file);
      if (source === undefined) throw new Error('Missing published source.');
      const previous = blobs.get(base + ':' + file);
      if (
        !parserUnavailable &&
        (previous?.includes('export') || source.includes('import') || source.includes('export'))
      ) {
        try {
          const changes = changedBindings(file, previous, source);
          if (!changes) incomplete.add(file);
          if (
            file.startsWith('services/kernel/src/') &&
            !file.endsWith('.d.ts') &&
            changes?.before &&
            literalLeaf(changes.before) &&
            !literalLeaf(changes.after)
          )
            formerLeaves.add(file);
          if (changes?.removed?.size) removedExports.set(file, changes.removed);
          if (changes?.added.length) addedBindings.set(file, changes.added);
        } catch {
          // Keep import and exception advice available without native syntax support.
          parserUnavailable = true;
        }
      }
      const before = collectImports(previous ?? '', file);
      const after = collectImports(source, file);
      // A malformed historical source must not hide unrelated broken callers.
      // Keep the comparison incomplete even when the tip repaired that source.
      if (before.errors.length || after.errors.length) {
        incomplete.add(file);
        continue;
      }
      if (parsed.size < cycleFileLimit) parsed.set(file, after.imports);
      if (projection && !incomplete.has(file) && cycleEdits.size < 1024 && remaining > 0) {
        const record = compactSource(gitBlobId(source), after.imports);
        remaining -= Buffer.byteLength(canonical(record));
        if (remaining >= 0) cycleEdits.set(file, record);
      }
      if (file.startsWith('services/kernel/src/') && after.imports.length) kernel.set(file, after.imports);
      const existing = new Set(before.imports.map((edge) => stableEdge(edge, '')));
      const added = after.imports.filter((edge) => !existing.has(stableEdge(edge, '')));
      if (added.length) additions.set(file, added);
      for (const edge of after.imports) existing.delete(stableEdge(edge, ''));
      if (existing.size) detached.set(file, existing);
    }
  }
  let exceptions: string[];
  let previous: ArchitectureManifest | undefined;
  let withdrawn = new Map<string, EntryScope>();
  try {
    if (paths.includes(MANIFEST_PATH)) {
      const name = base + ':' + MANIFEST_PATH;
      const text = publicationBlobs(root, env, [name]).get(name);
      if (text) {
        previous = JSON.parse(text) as ArchitectureManifest;
        withdrawn = narrowedEntries(previous, manifest);
      }
    }
    exceptions = publishedExceptionAdvice(root, env, base, tip, manifest, paths, removed, detached, previous);
  } catch {
    exceptions = [
      'Boundary exception review unavailable. Compare the baseline and confirm unused records with the full architecture scan.',
    ];
  }
  let cycles: ReturnType<typeof comparePublishedCycles> | undefined;
  if (projection) {
    try {
      cycles = comparePublishedCycles(
        root,
        { ...env, GIT_NO_LAZY_FETCH: '1' },
        projection,
        base,
        tip,
        manifest,
        cycleEdits,
        maxFiles,
        remaining,
      );
      for (const notice of cycles.notices) exceptions.push(notice);
    } catch {
      incompleteCycles = true;
    }
  }
  if (incompleteCycles)
    exceptions.push('Incomplete cached cycle comparison. Compare with bun scripts/architecture.ts --changed ' + base);
  // Tests, stories and scripts can add a stale named import after its provider
  // moved on another branch. They never contribute production boundary edges.
  const supportBindings = new Map<string, AddedBinding[]>();
  if (!parserUnavailable && support.length) {
    try {
      if (support.length > maxFiles) throw new Error('Large support publication.');
      for (const { batch, blobs } of publishedSources(root, env, support, [tip, base])) {
        for (const file of batch) {
          const source = blobs.get(tip + ':' + file);
          if (source === undefined) throw new Error('Missing published support source.');
          if (!source.includes('import') && !source.includes('export')) continue;
          const changes = changedImports(file, blobs.get(base + ':' + file), source);
          if (!changes) {
            incomplete.add(file);
            continue;
          }
          if (changes.added.length) supportBindings.set(file, changes.added);
          const advice = storyOwnerAdvice(file, source, changes);
          if (advice) exceptions.push(advice);
        }
      }
    } catch {
      exceptions.unshift(
        Number.isFinite(maxFiles)
          ? 'Check imports outside production with bun scripts/architecture.ts --imports ' + base + ' ' + tip
          : 'Review named imports outside production directly. The source comparison was unavailable.',
      );
    }
  }
  if (parserUnavailable)
    exceptions.unshift(
      'Review named imports, removed exports and Kernel initializers manually. The syntax parser was unavailable.',
    );
  if (
    !additions.size &&
    !kernel.size &&
    !addedBindings.size &&
    !supportBindings.size &&
    !removedExports.size &&
    !deleted.size &&
    !withdrawn.size &&
    !formerLeaves.size
  )
    return { issues: [], outsideRoots: [], initializers: [], exceptions, incomplete: [...incomplete], cycles };
  const tree = spawnSync('git', ['--no-replace-objects', 'ls-tree', '-r', '--name-only', '-z', tip], {
    cwd: root,
    env,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    timeout: 2500,
  });
  if (tree.error || tree.status !== 0) throw new Error('Cannot list published source paths.');
  // Resolve only the names the changed imports can reach. Do not classify the entire tree.
  const tracked = new Set(tree.stdout.split('\0'));
  const moved: string[] = [];
  const supplied = { has: (path: string) => tracked.has(path) || generated.has(path) };
  for (const bindings of [addedBindings, supportBindings]) {
    if (!bindings.size) continue;
    try {
      moved.push(...addedBindingAdvice(root, env, tip, bindings, supplied, maxFiles, incomplete));
    } catch {
      exceptions.unshift(
        Number.isFinite(maxFiles)
          ? 'Check new named imports with bun scripts/architecture.ts --imports ' + base + ' ' + tip
          : 'Review new named imports directly. The published provider list was unavailable.',
      );
    }
  }
  const visibilityChanges = new Set<ImportEdge>();
  if (removedExports.size || deleted.size || withdrawn.size || formerLeaves.size) {
    try {
      const edited = new Set(files);
      const revisit = (file: string, edge: ImportEdge, scope: EntryScope | 'initializer') => {
        if (!isProductionPath(file, manifest)) return;
        if (scope === 'initializer') {
          // Edited callers already include all imports. Revisit only affected edges in unchanged callers.
          if (!file.startsWith('services/kernel/src/') || edited.has(file)) return;
          const edges = kernel.get(file) ?? [];
          edges.push(edge);
          kernel.set(file, edges);
          return;
        }
        if (!previous) return;
        if (scope === 'composition' && moduleForFile(file, previous)[0]?.kind !== 'composition root') return;
        const edges = additions.get(file) ?? [];
        if (edges.some((item) => stableEdge(item, '') === stableEdge(edge, ''))) return;
        edges.push(edge);
        additions.set(file, edges);
        visibilityChanges.add(edge);
      };
      moved.push(
        ...movedProviderAdvice(
          root,
          env,
          tip,
          removedExports,
          deleted,
          supplied,
          maxFiles,
          incomplete,
          {
            ...withdrawnProviders(root, env, base, previous, withdrawn, exceptions),
            bindingProviders: removedBindingAliases(root, env, base, tip, removedExports, {
              manifest,
              previous,
              tracked,
              exceptions,
            }),
            manifest,
          },
          formerLeaves,
          revisit,
        ),
      );
    } catch {
      exceptions.unshift(
        Number.isFinite(maxFiles)
          ? 'Check callers of changed providers with bun scripts/architecture.ts --imports ' + base + ' ' + tip
          : 'Review callers of changed providers directly. The published caller list was unavailable.',
      );
    }
  }
  if (!additions.size && !kernel.size)
    return { issues: moved, outsideRoots: [], initializers: [], exceptions, incomplete: [...incomplete], cycles };
  const inputs = [...architectureEnvironmentPaths(manifest)];
  const config = publicationBlobs(
    root,
    env,
    inputs.map((path) => tip + ':' + path),
  );
  const { issues, outsideRoots, initializers } = withSnapshot(
    (file) => config.get(tip + ':' + slash(relative(root, file))) ?? null,
    () =>
      directImportReview(root, manifest, additions, tracked, {
        changedKernel: kernel,
        published: {
          base,
          tip,
          env,
          parsed,
          limit: Math.min(maxFiles, cycleFileLimit),
          generated,
          exceptions,
          compared: !!cycles,
        },
        visibilityChanges,
        preload(paths) {
          for (const { blobs } of publishedSources(root, env, paths, [tip]))
            for (const [name, value] of blobs) config.set(name, value);
        },
      }),
  );
  return { issues: [...moved, ...issues], outsideRoots, initializers, exceptions, incomplete: [...incomplete], cycles };
}

function auditArchitectureBase(
  root: string,
  base: string,
  currentManifest: ArchitectureManifest,
  currentGraph: ArchitectureGraph,
  changedPaths: readonly string[],
): { baseline: BoundaryBaseline; result: AuditResult } {
  const baseManifestText = gitBaseText(root, base, MANIFEST_PATH);
  const baseBaselineText = gitBaseText(root, base, BASELINE_PATH);
  if (!baseManifestText || !baseBaselineText)
    throw new Error('Captured base is missing the architecture manifest or boundary baseline.');
  const manifest = JSON.parse(baseManifestText) as ArchitectureManifest;
  const baseline = JSON.parse(baseBaselineText) as BoundaryBaseline;

  const environmentPaths = new Set([
    ...architectureEnvironmentPaths(manifest),
    ...architectureEnvironmentPaths(currentManifest),
  ]);

  const baseFiles = gitBaseFiles(root, base, manifest);
  const baseFileSet = architectureTargets(manifest, baseFiles);
  const currentFiles = new Set(Object.keys(currentGraph.hashes));
  const baseImports = new Map<string, ImportEdge[]>();
  const baseHashes: Record<string, string> = {};
  const parseErrors: string[] = [];
  const changedSet = new Set(changedPaths);
  const baseOverrides = new Map<string, string | null>();

  for (const file of baseFiles) {
    if (changedSet.has(file) || !currentFiles.has(file)) {
      const source = gitBaseText(root, base, file);
      if (source === undefined) throw new Error(`Cannot read captured architecture source: ${base}:${file}`);
      baseOverrides.set(resolve(root, file), source);
      baseHashes[file] = sha256(source);
      const parsed = collectImports(source, file);
      parseErrors.push(...parsed.errors);
      baseImports.set(file, parsed.imports);
    } else {
      baseHashes[file] = currentGraph.hashes[file]!;
      baseImports.set(file, currentGraph.imports[file] ?? []);
      parseErrors.push(...currentGraph.parseErrors.filter((error) => error.startsWith(`${file}:`)));
    }
  }

  // Both resolution and the public-entry audit must see the captured exports. An unchanged
  // caller can start importing a private file when only package.json changes.
  for (const path of environmentPaths) baseOverrides.set(resolve(root, path), gitBaseText(root, base, path) ?? null);
  // Unchanged sources are already represented in the candidate graph.
  return withSnapshot(
    (file) => (baseOverrides.has(file) ? baseOverrides.get(file)! : readFileSync(file, 'utf8')),
    () => {
      const unchangedResolution =
        canonical(currentManifest) === canonical(manifest) &&
        currentGraph.environmentHash === environmentHash(root, manifest) &&
        baseFiles.length === currentFiles.size &&
        baseFiles.every((file) => currentFiles.has(file));
      const packages = packageRoots(root, manifest);
      const imports: Record<string, ImportEdge[]> = {};
      for (const file of baseFiles) {
        if (unchangedResolution && !changedSet.has(file)) {
          imports[file] = currentGraph.imports[file] ?? [];
        } else {
          imports[file] = (baseImports.get(file) ?? []).map((edge) => ({
            ...edge,
            targets: resolveSpecifier(root, file, edge.specifier, packages, baseFileSet),
          }));
        }
      }
      const graph: ArchitectureGraph = {
        version: 1,
        manifestHash: sha256(canonical(manifest)),
        environmentHash: environmentHash(root, manifest),
        hashes: baseHashes,
        imports,
        parseErrors,
      };
      return { baseline, result: auditArchitecture(root, manifest, baseline, graph) };
    },
  );
}

export function baselineRegressions(
  previous: BoundaryBaseline,
  current: BoundaryBaseline,
  before: AuditResult,
  after: AuditResult,
): string[] {
  return compareBaselineEntries(
    previous,
    current,
    (key) => before.unusedBaseline.has(key) && !after.unusedBaseline.has(key),
  );
}

function compareBaselineEntries(
  previous: BoundaryBaseline,
  current: BoundaryBaseline,
  restored?: (key: string) => boolean,
): string[] {
  const existing = baselineKeys(previous);
  const errors: string[] = [];
  for (const [id, group] of Object.entries(current.modules)) {
    for (const violation of group.violations) {
      const key = `${id}\n${baselineKey(violation)}`;
      const subject = `${violation.file}: ${violation.edge} [${id}]`;
      if (!existing.has(key)) errors.push(`rule 8: boundary baseline may only shrink; added ${subject}`);
      else if (restored?.(key)) errors.push(`rule 8: restored a resolved boundary violation: ${subject}`);
    }
  }
  return errors.sort();
}

function architectureErrorIdentity(error: string): string {
  return error.replace(/ #\d+ =>/g, ' =>');
}

function changedPathsFromBase(root: string, base: string): string[] {
  const tracked = gitOutput(root, ['diff', '--name-only', '--no-renames', '-z', base, '--'])!;
  const untracked = gitOutput(root, ['ls-files', '--others', '--exclude-standard', '-z'])!;
  return [
    ...new Set(
      `${tracked}\0${untracked}`
        .split('\0')
        .filter(Boolean)
        .map((path) => slash(relative(root, resolve(root, path)))),
    ),
  ].sort();
}

function architectureInputsUnchanged(
  root: string,
  base: string,
  manifest: ArchitectureManifest,
  baseline: BoundaryBaseline,
): boolean {
  const baseManifestText = gitBaseText(root, base, MANIFEST_PATH);
  const baseBaselineText = gitBaseText(root, base, BASELINE_PATH);
  if (!baseManifestText || !baseBaselineText) return false;
  const baseManifest = JSON.parse(baseManifestText) as ArchitectureManifest;
  const baseBaseline = JSON.parse(baseBaselineText) as BoundaryBaseline;
  if (canonical(baseManifest) !== canonical(manifest) || canonical(baseBaseline) !== canonical(baseline)) return false;

  const currentFiles = enumerateProductionFiles(root, manifest);
  const baseFiles = gitBaseFiles(root, base, manifest);
  if (currentFiles.length !== baseFiles.length || currentFiles.some((file, index) => file !== baseFiles[index]))
    return false;

  const environmentPaths = architectureEnvironmentPaths(manifest);
  const relevantPaths = new Set([MANIFEST_PATH, BASELINE_PATH, ...environmentPaths]);
  for (const path of changedPathsFromBase(root, base)) {
    if (
      relevantPaths.has(path) ||
      missingWorkspaceRoot(manifest, path) ||
      manifest.sourceRoots.some((sourceRoot) => isIncludedByRoot(path, sourceRoot))
    )
      return false;
  }
  for (const path of environmentPaths) {
    const baseText = gitBaseText(root, base, path);
    let currentText: string | undefined;
    try {
      currentText = readFileSync(join(root, path), 'utf8');
    } catch {
      currentText = undefined;
    }
    if (baseText !== currentText) return false;
  }
  return true;
}

function architectureDeltaErrors(
  root: string,
  base: string,
  manifest: ArchitectureManifest,
  baseline: BoundaryBaseline,
  currentGraph: ArchitectureGraph,
  currentResult: AuditResult,
): AuditResult {
  const changedPaths = changedPathsFromBase(root, base);
  const previous = auditArchitectureBase(root, base, manifest, currentGraph, changedPaths);
  const previousCounts = new Map<string, number>();
  for (const error of previous.result.errors) {
    const identity = architectureErrorIdentity(error);
    previousCounts.set(identity, (previousCounts.get(identity) ?? 0) + 1);
  }
  const errors: string[] = [];
  for (const path of changedPaths) {
    const missing = missingWorkspaceRoot(manifest, path);
    if (missing && lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile())
      errors.push(`rule 1: ${path}: missing source root for ${missing}`);
  }
  for (const error of currentResult.errors) {
    const identity = architectureErrorIdentity(error);
    const count = previousCounts.get(identity) ?? 0;
    if (count) previousCounts.set(identity, count - 1);
    else errors.push(error);
  }
  errors.push(...baselineRegressions(previous.baseline, baseline, previous.result, currentResult));
  return { ...currentResult, errors: [...new Set(errors)].sort() };
}

export function parseArchitectureArguments(args: string[]) {
  const changed: string[] = [];
  if (args[0] === '--imports') {
    if (args.length !== 3 || !args.slice(1).every((ref) => /^[0-9a-f]{7,64}$/i.test(ref)))
      throw new Error('--imports requires two Git commit IDs.');
    return { changed, imports: [args[1]!, args[2]!] as const };
  }
  if (args.length === 1 && args[0] === '--update-baseline') return { changed, updateBaseline: true };
  let changedBase: string | undefined;
  let map: string[] | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument !== '--map' && argument !== '--changed') throw new Error(`Unknown option: ${argument}`);
    const paths = argument === '--map' ? (map ??= []) : changed;
    while (args[index + 1] && !args[index + 1]!.startsWith('--')) paths.push(args[++index]!);
    if (argument === '--changed' && !changed.length)
      throw new Error('--changed requires a base commit or one or more file paths.');
  }
  if (changed.length === 1 && /^[0-9a-f]{7,64}$/i.test(changed[0]!)) {
    changedBase = changed.pop();
  }
  if (map && changed.length + Number(Boolean(changedBase)) > 0)
    throw new Error('--map and --changed are separate modes.');
  return { changed, ...(changedBase ? { changedBase } : {}), map };
}

async function main(): Promise<void> {
  const root = process.cwd();
  let args: ReturnType<typeof parseArchitectureArguments>;
  try {
    args = parseArchitectureArguments(Bun.argv.slice(2));
    if (args.imports) {
      const [base, tip] = args.imports.map((ref) =>
        gitOutput(root, ['--no-replace-objects', 'rev-parse', '--verify', ref + '^{commit}'])!.trim(),
      ) as [string, string];
      const captured = JSON.parse(
        gitOutput(root, ['--no-replace-objects', 'show', tip + ':' + MANIFEST_PATH])!,
      ) as ArchitectureManifest;
      const changes = gitOutput(root, [
        '--no-replace-objects',
        'diff',
        '--no-renames',
        '--name-status',
        '-z',
        '--diff-filter=ADMT',
        base,
        tip,
        '--',
      ])!.split('\0');
      const paths: string[] = [];
      const removed: string[] = [];
      for (let i = 0; i + 1 < changes.length; i += 2) (changes[i] === 'D' ? removed : paths).push(changes[i + 1]!);
      const { issues, outsideRoots, initializers, exceptions, incomplete, cycles } = reviewPublishedImports(
        root,
        captured,
        paths,
        base,
        tip,
        process.env,
        Infinity,
        removed,
      );
      if (cycles)
        console.log(`Compared cycle keys against ${base}. ${cycles.active} active, ${cycles.retired} retired.`);
      else console.warn('No complete cycle comparison. Use bun scripts/architecture.ts --changed ' + base);
      for (const issue of issues) console.error('Review ' + issue);
      for (const notice of initializers) console.warn('Review ' + notice);
      for (const path of outsideRoots) console.warn('Check whether this file ships: ' + path);
      for (const notice of exceptions) console.warn(notice);
      for (const path of incomplete)
        console.error('Incomplete import comparison. Check syntax in both revisions of ' + path);
      console.log(`${issues.length} direct import issues found between ${base} and ${tip}.`);
      if (incomplete.length) process.exitCode = 2;
      else if (issues.length) process.exitCode = 1;
      return;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
    return;
  }
  let manifest: ArchitectureManifest;
  let baseline: BoundaryBaseline;
  try {
    manifest = loadManifest(root);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
    return;
  }
  const manifestErrors = validateManifest(manifest);
  if (manifestErrors.length) {
    for (const error of manifestErrors) console.error(error);
    process.exitCode = 1;
    return;
  }
  if (args.map) {
    try {
      for (const path of args.map) {
        const owners = ownedModulesForPaths(manifest, [path]);
        const names = owners.map(({ id, owner }) => `${id} (${owner})`);
        console.log(`${path} => ${names.join(', ') || 'No matching module in ' + MANIFEST_PATH}`);
      }
      console.log(formatModuleMap(manifest, args.map.length ? args.map : undefined));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
    return;
  }

  try {
    baseline = loadBaseline(root);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
    return;
  }
  if (args.changedBase) {
    try {
      gitOutput(root, ['rev-parse', '--verify', `${args.changedBase}^{commit}`]);
      if (architectureInputsUnchanged(root, args.changedBase, manifest, baseline)) {
        console.log(
          `Architecture check passed (production architecture inputs unchanged against base ${args.changedBase}).`,
        );
        return;
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
      return;
    }
  }

  let graph: ArchitectureGraph;
  let head: string | undefined;
  if (!args.changed.length && !args.updateBaseline) {
    try {
      head = cycleGit(root, { ...process.env, GIT_NO_LAZY_FETCH: '1' }, 'rev-parse', 'HEAD', 'HEAD^{tree}').trim();
    } catch {
      // The ordinary audit also works outside a Git checkout.
    }
  }
  const blobs = head ? new Map<string, string>() : undefined;
  try {
    graph = args.changed.length ? changedGraph(root, manifest, args.changed) : buildGraph(root, manifest, blobs);
    if (args.changedBase || !args.changed.length) writeGraphCache(root, graph);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
    return;
  }
  const audited = auditArchitecture(root, manifest, baseline, graph);
  if (args.updateBaseline && audited.unusedBaseline.size) {
    // A missing owner or a failed parse can hide a real edge. Only prune a complete graph.
    if (
      !audited.complete ||
      manifest.sourceRoots.some(({ path }) => !lstatSync(join(root, path), { throwIfNoEntry: false }))
    ) {
      console.error('Resolve missing roots, parser, ownership or baseline errors before pruning exceptions.');
      process.exitCode = 1;
    } else {
      const next = pruneBoundaryBaseline(baseline, audited.unusedBaseline);
      writeFileSync(join(root, BASELINE_PATH), JSON.stringify(next, null, 2) + '\n');
      console.log(`Removed ${audited.unusedBaseline.size} resolved boundary exceptions.`);
      audited.warnings = [];
    }
  }
  let result = audited;
  if (args.changedBase) {
    try {
      result = architectureDeltaErrors(root, args.changedBase, manifest, baseline, graph, audited);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
      return;
    }
  }
  if (head && blobs && audited.complete && !audited.errors.length && !result.errors.length) {
    try {
      retainCycleProjection(root, manifest, baseline, graph, blobs, audited, head);
    } catch {
      console.warn('Could not retain the optional publication cycle comparison.');
    }
  }
  for (const warning of result.warnings) console.warn(warning);
  for (const error of result.errors) console.error(error);
  if (result.errors.length) process.exitCode = 1;
  else if (!process.exitCode)
    console.log(
      args.changedBase
        ? `Architecture check passed (${Object.keys(graph.hashes).length} production files against base ${args.changedBase}).`
        : `Architecture check passed (${Object.keys(graph.hashes).length} production files).`,
    );
}

if (import.meta.main) await main();
