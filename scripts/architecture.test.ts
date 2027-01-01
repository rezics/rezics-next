import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'bun:test';
import {
  auditArchitecture,
  baselineRegressions,
  pruneBoundaryBaseline,
  buildGraph,
  changedGraph,
  formatModuleMap,
  findLoadTimeReads,
  type ArchitectureManifest,
  type BoundaryBaseline,
  loadBaseline,
  loadManifest,
  MAX_MODULE_MAP_CHARACTERS,
  MODULE_MAP_POINTER,
  MODULE_MAP_TRUNCATION,
  modulesForPaths,
  parseArchitectureArguments,
  reviewPublishedImports,
  sourceImportReview,
  validateBaseline,
  validateManifest,
  writeGraphCache,
} from './architecture';

const temporaryRoots: string[] = [];

function fixtureRoot(): string {
  const temp = join(process.cwd(), '.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'architecture-test-'));
  temporaryRoots.push(root);
  return root;
}

function publicationFixture() {
  const root = fixtureRoot();
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = () => {
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '-qm', 'Fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  return { root, commit };
}

function put(root: string, path: string, content: string): void {
  const absolute = join(root, path);
  mkdirSync(join(absolute, '..'), { recursive: true });
  writeFileSync(absolute, content);
}

// The production cases inspect the same real graph. Never copy files onto the checkout
// or keep a second, fixed inventory of callers as new features join a public entry.
function inspectProduction() {
  const root = process.cwd();
  const committed = loadManifest(root);
  const graph = buildGraph(root, committed);
  const result = auditArchitecture(root, committed, loadBaseline(root), graph);
  return { committed, graph, result };
}
let production: ReturnType<typeof inspectProduction> | undefined;

function baseline(): BoundaryBaseline {
  return { version: 1, modules: {} };
}

function manifest(modules: ArchitectureManifest['modules']): ArchitectureManifest {
  return {
    version: 1,
    sourceRoots: [
      { path: 'src', extensions: ['.ts'] },
      { path: 'packages/foo/src', extensions: ['.ts'] },
      { path: 'apps/web/src', extensions: ['.ts'] },
    ],
    modules,
  };
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('architecture boundaries', () => {
  test('reports new cycles, private type imports, effects, unowned files, and package-to-app imports', () => {
    const root = fixtureRoot();
    const current = manifest([
      {
        id: 'main',
        kind: 'application',
        owner: 'platform',
        paths: ['src/main/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
      {
        id: 'peer',
        kind: 'core',
        owner: 'platform',
        paths: ['src/peer/**'],
        publicEntries: ['src/peer/index.ts'],
        compositionEntries: ['src/peer/private.ts'],
        allowedDependencies: [],
        capabilities: [],
      },
      {
        id: 'pure',
        kind: 'core',
        owner: 'platform',
        paths: ['src/core/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
      {
        id: 'runtime-adapter',
        kind: 'adapter',
        owner: 'platform',
        paths: ['src/adapter/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
      {
        id: 'package',
        kind: 'core',
        owner: 'platform',
        paths: ['packages/foo/src/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
      {
        id: 'app',
        kind: 'composition root',
        owner: 'web',
        paths: ['apps/web/src/**'],
        publicEntries: [],
        allowedDependencies: ['peer'],
        capabilities: [],
      },
    ]);
    put(root, 'src/main/a.ts', 'import type { Private } from "../peer/private"; import "./b";\n');
    put(root, 'src/main/b.ts', 'import "./a";\n');
    put(root, 'src/peer/index.ts', "export type { Public } from './public';\n");
    put(root, 'src/peer/private.ts', 'export interface Private { value: string }\n');
    put(root, 'src/peer/public.ts', 'export interface Public { value: string }\n');
    put(root, 'src/core/pure.ts', 'import type React from "react"; import "../adapter/private";\n');
    put(root, 'src/adapter/private.ts', 'export const native = true;\n');
    put(root, 'src/orphan.ts', 'export const orphan = true;\n');
    current.sourceRoots.push({ path: 'main.ts', extensions: ['.ts'] });
    put(root, 'main.ts', 'import "@fixture/foo/world.js?raw";');
    put(root, 'unrelated.ts', 'export const ignored = true;');
    put(
      root,
      'packages/foo/package.json',
      JSON.stringify({ name: '@fixture/foo', exports: { './world.js': './src/index.ts' } }),
    );
    put(root, 'packages/foo/src/index.ts', 'import "../../../apps/web/src/main";\n');
    put(
      root,
      'apps/web/src/main.ts',
      'import type { Private } from "../../../src/peer/private"; export const app = true;\n',
    );

    const graph = buildGraph(root, current);
    expect(graph.imports['main.ts']?.[0]?.targets).toEqual(['packages/foo/src/index.ts']);
    expect(graph.hashes['unrelated.ts']).toBeUndefined();
    const result = auditArchitecture(root, current, baseline(), graph);
    const report = result.errors.join('\n');
    expect(report).toContain('rule 3: src/main/a.ts:');
    expect(report).toContain('value-import cycle');
    expect(report).toContain('rule 2: src/main/a.ts:');
    expect(graph.imports['apps/web/src/main.ts']?.[0]?.targets).toEqual(['src/peer/private.ts']);
    expect(report).not.toContain('rule 2: apps/web/src/main.ts:');
    expect(report).toContain('type import');
    expect(report).toContain('src/peer/private.ts');
    expect(report).toContain('rule 4: src/core/pure.ts:');
    expect(report).toContain('modules pure -> runtime-adapter');
    expect(report).toContain('src/adapter/private.ts');
    expect(report).toContain('rule 1: src/orphan.ts:');
    expect(report).toContain('rule 7: packages/foo/src/index.ts:');
    expect(report).toContain('apps/web/src/main.ts');
    // The recorded private entry and the unapproved dependency share an import.
    const file = 'src/main/a.ts';
    const violations = result.violations.filter((row) => row.file === file && row.rule === 'rule 2');
    const main = { owner: 'platform', reason: 'pre-boundary code', violations };
    put(root, 'docs/architecture/boundary-baseline.json', JSON.stringify({ version: 1, modules: { main } }));
    const direct = sourceImportReview(root, current, file);
    expect(direct?.recordedExceptions).toEqual([
      'src/main/a.ts:1 — main -> peer via src/peer/private.ts (private entry)',
    ]);
    expect(direct?.review).toEqual([
      'src/main/a.ts:1 — main -> peer via src/peer/private.ts (peer is not an allowed dependency)',
    ]);
    expect(sourceImportReview(root, current, 'apps/web/src/main.ts')).toBeUndefined();
    put(root, 'apps/web/src/helper.ts', 'import "../../../unrelated.ts";');
    expect(sourceImportReview(root, current, 'apps/web/src/helper.ts')?.checkWhetherShipped).toEqual([
      'apps/web/src/helper.ts:1 — unrelated.ts is outside production roots',
    ]);
    const peer = current.modules.find(({ id }) => id === 'peer')!;
    peer.compositionEntries!.push('src/peer/*');
    expect(validateManifest(current).join('\n')).toContain('composition entry must be an exact source path');
    peer.publicEntries.push('src/peer/index.ts');
    expect(validateManifest(current)).toContain('peer: duplicate publicEntries entry src/peer/index.ts');
  });

  test('a dotted route or server module and an SDK declaration cannot bypass private imports', () => {
    const root = fixtureRoot();
    const current = manifest([
      {
        id: 'entry',
        kind: 'adapter',
        owner: 'web',
        paths: ['src/index.ts'],
        publicEntries: [],
        allowedDependencies: ['peer'],
        capabilities: [],
      },
      {
        id: 'peer',
        kind: 'adapter',
        owner: 'web',
        paths: ['src/peer/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    current.sourceRoots[0]!.extensions.push('.tsx', '.css');
    const generated = 'src/peer/generated/runtime.js';
    current.sourceRoots[0]!.extensions.push('.js');
    current.sourceRoots[0]!.exclude = ['src/peer/generated/**'];
    current.sourceRoots[0]!.generatedEntries = [generated];
    put(
      root,
      'src/index.ts',
      'import "./peer/$id_.$slug"; import "./peer/session.server"; import "./peer/generated/runtime.js"; export type Row = import("./peer/model.ts").Row;',
    );
    put(root, 'src/peer/$id_.$slug.tsx', 'import "./$id_.$slug.css?inline"; export const route = true;');
    put(root, 'src/peer/$id_.$slug.css', '.title { color: inherit }');
    put(root, 'src/peer/session.server.ts', 'export const server = true;');
    put(root, 'src/peer/model.d.ts', 'export interface Row { id: string }');
    const graph = buildGraph(root, current);
    const result = auditArchitecture(root, current, baseline(), graph);
    const privateImports = result.errors.filter((message) => message.startsWith('rule 2:'));
    expect(privateImports).toHaveLength(4);
    expect(graph.imports['src/peer/$id_.$slug.tsx']?.[0]?.targets).toEqual(['src/peer/$id_.$slug.css']);
    expect(privateImports.join('\n')).toContain('=> ' + generated);
    put(root, generated, 'export const messages = true;');
    expect(buildGraph(root, current)).toEqual(graph);
    expect(privateImports.join('\n')).toContain('type import "./peer/model.ts" #1 => src/peer/model.d.ts');
    writeGraphCache(root, graph);
    put(root, 'src/peer/model.ts', 'export type Row = { id: string };');
    const changed = changedGraph(root, current, ['src/peer/model.ts']);
    expect(changed.imports['src/index.ts']?.find(({ kind }) => kind === 'type')?.targets).toEqual([
      'src/peer/model.ts',
    ]);
  });

  test('reports eager repository reads through aliases, local calls, callbacks and static initialization', () => {
    const root = fixtureRoot();
    const current = manifest([]);
    put(
      root,
      'src/peer.ts',
      'export const value = Object.assign({}, { count: 1 }); export function make() { return value; } export class Base {}',
    );
    put(
      root,
      'src/literals.ts',
      'import type { Value } from "./types"; export const LIMIT = Object.freeze({ count: 4 } as const);',
    );
    put(root, 'src/types.ts', 'export interface Value { count: number }');
    put(root, 'src/deferred.ts', 'export const expensive = Number("3");');
    put(
      root,
      'src/main.ts',
      `
      import { value as remote, make } from './peer';
      import { Base as RemoteBase } from './peer';
      import * as peer from './peer';
      import { LIMIT } from './literals';
      import type { Value } from './types';
      import { expensive } from './deferred';
      export function later() { return expensive; }
      const literal = LIMIT.count;
      const copied = remote;
      const called = make();
      const namespace = peer.value;
      function local() { return remote.count; }
      const indirect = local();
      const callback = [1].map(() => remote.count);
      const immediate = (() => remote.count)();
      const nested = (() => { function read() { return remote; } return read(); })();
      const nestedArrow = (() => { const read = () => remote; return read(); })();
      const deferred = () => remote.count;
      function later(value = remote) { return value; }
      function shadowed(remote: Value) { return remote.count; }
      const shadow = shadowed({ count: 1 });
      type Schema = typeof remote;
      class Fields { instance = remote; static value = remote; method() { return remote; } }
      class Deferred { instance = remote; method() { return remote; } }
      class Inherited extends RemoteBase {}
    `,
    );
    const graph = buildGraph(root, current);
    const reads = findLoadTimeReads(root, graph).filter((read) => read.file === 'src/main.ts');
    const loaded: string[] = [];
    expect(findLoadTimeReads(root, graph, ['src/main.ts'], (paths) => loaded.push(...paths))).toEqual(reads);
    expect(loaded.sort()).toEqual(['src/literals.ts', 'src/main.ts', 'src/peer.ts']);
    expect([...new Set(reads.map((read) => read.initializer))].sort()).toEqual([
      'ClassDeclaration',
      'callback',
      'called',
      'copied',
      'immediate',
      'indirect',
      'namespace',
      'nested',
      'nestedArrow',
    ]);
    expect(reads.every((read) => read.line > 0 && read.column > 0 && read.specifier === './peer')).toBe(true);
    expect(reads.some((read) => read.initializer === 'ClassDeclaration' && read.binding === 'RemoteBase')).toBe(true);
  });

  test('enforces Kernel load-time reads and rechecks a changed literal leaf against the full graph', () => {
    const root = fixtureRoot();
    const current: ArchitectureManifest = {
      version: 1,
      sourceRoots: [{ path: 'services/kernel/src', extensions: ['.ts'] }],
      modules: [
        {
          id: 'kernel',
          kind: 'adapter',
          owner: 'platform',
          paths: ['services/kernel/src/**'],
          publicEntries: [],
          allowedDependencies: [],
          capabilities: [],
        },
      ],
    };
    put(root, 'services/kernel/src/leaf.ts', 'export const LIMIT = 4;');
    put(root, 'services/kernel/src/consumer.ts', `import { LIMIT } from './leaf'; export const limit = LIMIT + 1;`);
    const graph = buildGraph(root, current);
    expect(auditArchitecture(root, current, baseline(), graph).violations.filter((v) => v.rule === 'rule 9')).toEqual(
      [],
    );
    writeGraphCache(root, graph);
    put(root, 'services/kernel/src/leaf.ts', 'export const LIMIT = Number("4");');
    const result = auditArchitecture(
      root,
      current,
      baseline(),
      changedGraph(root, current, ['services/kernel/src/leaf.ts']),
    );
    expect(result.errors.join('\n')).toContain(
      'rule 9: services/kernel/src/consumer.ts: load-time initializer limit reads LIMIT',
    );
  });

  test('Kernel production modules have no cross-module load-time evaluation', () => {
    const { result } = (production ??= inspectProduction());
    expect(result.errors.filter((error) => error.startsWith('rule 1:') || error.startsWith('parser:'))).toEqual([]);
    expect(result.violations.filter((row) => row.rule === 'rule 9')).toEqual([]);
  }, 60_000);

  test('requires an owner and reason on every ratchet group', () => {
    const errors = validateBaseline({
      version: 1,
      modules: {
        core: {
          owner: '',
          reason: '',
          violations: [{ rule: 'rule 2', file: 'src/core.ts', edge: 'type import ./private => src/private.ts' }],
        },
      },
    });
    expect(errors.join('\n')).toContain('rule 8: src/core.ts: type import ./private => src/private.ts');
    expect(errors.join('\n')).toContain('owner and reason');
  });

  test('rechecks changed edges against the complete cached graph', () => {
    const root = fixtureRoot();
    const current = manifest([
      {
        id: 'core',
        kind: 'core',
        owner: 'platform',
        paths: ['src/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    put(root, 'src/a.ts', 'export const a = true;\n');
    put(root, 'src/b.ts', 'export const b = true;\n');
    const clean = buildGraph(root, current);
    writeGraphCache(root, clean);
    put(root, 'src/a.ts', 'import "./b"; export const a = true;\n');
    put(root, 'src/b.ts', 'import "./a"; export const b = true;\n');
    const graph = changedGraph(root, current, ['src/a.ts', 'src/b.ts']);
    const result = auditArchitecture(root, current, baseline(), graph);
    expect(result.errors.join('\n')).toContain('value-import cycle');

    // A fixed cycle can leave two stale exemptions. Reintroducing it used to pass
    // --changed because the same JSON suppressed both edges in the new graph.
    const old: BoundaryBaseline = {
      version: 1,
      modules: { core: { owner: 'platform', reason: 'pre-boundary code', violations: result.violations } },
    };
    const before = auditArchitecture(root, current, old, clean);
    const after = auditArchitecture(root, current, old, graph);
    expect(after.errors).toEqual([]);
    expect(baselineRegressions(old, old, before, after)).toHaveLength(2);
    expect(baselineRegressions(old, old, after, after)).toEqual([]);
    expect(pruneBoundaryBaseline(old, after.unusedBaseline)).toEqual(old);
    expect(pruneBoundaryBaseline(old, before.unusedBaseline)).toEqual(baseline());
  });

  test('a moved package export makes a previously admitted relative import private', () => {
    const root = fixtureRoot();
    const current = manifest([
      {
        id: 'app',
        kind: 'adapter',
        owner: 'web',
        paths: ['apps/web/src/**'],
        publicEntries: [],
        allowedDependencies: ['package'],
        capabilities: [],
      },
      {
        id: 'package',
        kind: 'core',
        owner: 'web',
        paths: ['packages/foo/src/**'],
        publicEntries: ['@fixture/foo'],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    put(root, 'docs/architecture/modules.json', JSON.stringify(current));
    put(root, 'docs/architecture/boundary-baseline.json', JSON.stringify(baseline()));
    put(root, 'apps/web/src/main.ts', 'import "../../../packages/foo/src/old";');
    put(root, 'packages/foo/src/old.ts', 'export const id = 1;');
    put(root, 'packages/foo/src/current.ts', 'export const id = 2;');
    const publish = (entry: string) =>
      put(
        root,
        'packages/foo/package.json',
        JSON.stringify({ name: '@fixture/foo', exports: { '.': './src/' + entry } }),
      );
    publish('old.ts');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '-qm', 'Fixture');
    const base = git('rev-parse', 'HEAD');
    publish('current.ts');
    const changed = Bun.spawnSync([process.execPath, join(import.meta.dir, 'architecture.ts'), '--changed', base], {
      cwd: root,
    });
    expect(changed.exitCode, changed.stderr.toString()).toBe(1);
    expect(changed.stderr.toString()).toContain('rule 2: apps/web/src/main.ts:');
    expect(changed.stderr.toString()).toContain('packages/foo/src/old.ts');

    // A package can drop its public export while the underlying source still exists.
    put(root, 'packages/foo/package.json', JSON.stringify({ name: '@fixture/foo', exports: {} }));
    const missing = auditArchitecture(root, current, baseline(), buildGraph(root, current));
    expect(missing.complete).toBe(false);
    expect(missing.errors.join('\n')).toContain('public entry @fixture/foo has no target');
  });

  test('publication finds a type cycle when both callers are unchanged and their targets move', () => {
    const { root, commit } = publicationFixture();
    const modules = 'docs/architecture/modules.json';
    const contracts = (move: boolean) => {
      const peer = ['src/reference.ts', 'src/exposed.ts', ...(move ? ['src/callback.ts'] : [])];
      const shared = { kind: 'core' as const, owner: 'platform', publicEntries: ['./*'], capabilities: [] };
      return manifest([
        { ...shared, id: 'reader', paths: ['src/**'], excludes: peer, allowedDependencies: ['peer'] },
        { ...shared, id: 'peer', paths: peer, allowedDependencies: ['reader'] },
      ]);
    };
    put(root, '.gitignore', '.temp/\n');
    put(root, modules, JSON.stringify(contracts(false)));
    const edge = 'peer => reader (module dependency cycle)';
    const stale = { rule: 'rule 3', file: '<module:peer>', edge };
    put(
      root,
      'docs/architecture/boundary-baseline.json',
      JSON.stringify({
        version: 1,
        modules: { peer: { owner: 'platform', reason: 'pre-boundary code', violations: [stale] } },
      }),
    );
    put(root, 'src/reader.ts', "export type { Reference } from './reference';");
    put(root, 'src/callback.ts', "export type { Exposed } from './exposed';");
    put(root, 'src/reference/index.ts', 'export type Reference = string;');
    put(root, 'src/exposed/index.ts', 'export type Exposed = number;');
    put(root, 'src/exposed.ts', 'export type Exposed = number;');
    commit();
    const audit = Bun.spawnSync([process.execPath, join(import.meta.dir, 'architecture.ts')], { cwd: root });
    expect(audit.exitCode, audit.stderr.toString()).toBe(0);
    put(root, 'README.md', 'Independent publication');
    const base = commit();

    // The new reference wins over the index. Removing exposed.ts selects the
    // other index. Only the ownership change closes the return direction.
    const next = contracts(true);
    put(root, modules, JSON.stringify(next));
    put(root, 'src/reference.ts', 'export type Reference = string;');
    rmSync(join(root, 'src/exposed.ts'));
    const tip = commit();
    const paths = [modules, 'src/reference.ts'];
    const compare = (revision = tip, changed = paths) =>
      reviewPublishedImports(root, next, changed, base, revision, process.env, 1024, ['src/exposed.ts']);
    put(root, 'src/callback.ts', 'export {};');
    const review = compare();
    expect(review.cycles?.active).toBe(2);
    expect(review.exceptions).toContain('Restored cycle: <module:peer>: ' + edge + ' [peer]');
    expect(review.exceptions).toContain(
      'New cycle: <module:reader>: reader => peer (module dependency cycle) [reader]',
    );
    expect(compare(tip, [modules]).cycles).toBeUndefined();

    put(root, 'src/callback.ts', "export type { Exposed } from './exposed';");
    // The earlier publication already introduced both directions. One has
    // no exception at all. Neither may be attributed to this unrelated file.
    const other = 'src/other.ts';
    put(root, other, 'export const other = 1;');
    const later = commit();
    const again = (limit: number) => reviewPublishedImports(root, next, [other], tip, later, process.env, limit);
    expect(again(1024).cycles).toEqual({ active: 2, retired: 0, notices: [] });
    expect(again(2).cycles).toBeUndefined();
    rmSync(join(root, 'src/reference.ts'));
    const repaired = commit();
    const removed = reviewPublishedImports(root, next, [], later, repaired, process.env, 1024, ['src/reference.ts']);
    expect(removed.cycles).toEqual({ active: 0, retired: 2, notices: [] });
    put(root, 'tsconfig.base.json', '{}');
    const config = commit();
    expect(reviewPublishedImports(root, next, [], repaired, config, process.env).cycles).toBeUndefined();
    put(root, 'README.md', 'Later publication');
    expect(reviewPublishedImports(root, next, [], config, commit(), process.env).cycles).toBeUndefined();
    expect(compare().cycles?.active).toBe(2);
    put(root, '.temp/architecture/graph.json.cycles', 'partial');
    expect(compare().cycles).toBeUndefined();
  });

  test('publication follows a new runtime edge through unchanged sources to the shortest cycle', () => {
    const { root, commit } = publicationFixture();
    const current = manifest([
      {
        id: 'desktop',
        kind: 'adapter',
        owner: 'platform',
        paths: ['src/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    const entry = 'src/registry.ts';
    const prelude = '#!/usr/bin/env -S bun --no-env-file\nexport type Mode = string;';
    put(root, entry, prelude);
    put(
      root,
      'src/plugin.ts',
      ["import type { Mode } from './registry';", "import './indirect';", "export { pick } from './picker';"].join(
        '\n',
      ),
    );
    put(root, 'src/indirect.ts', "import './picker';");
    put(root, 'src/picker.ts', "export const pick = () => import('./registry');");
    put(root, 'src/one.ts', "import './two';");
    put(root, 'src/two.ts', "import './one';");
    const base = commit();
    const source = [prelude, "import './plugin';", "import './one';", "import 'external';"].join('\n');
    put(root, entry, source);
    const tip = commit();
    // The same cycle remains behind an unchanged import. A second occurrence
    // adds no new direction and must not alert again.
    put(root, entry, source + "\nimport './plugin';");
    const later = commit();
    put(root, 'src/picker.ts', 'export const pick = () => {};');

    const review = (from: string, to: string, limit = 1024) =>
      reviewPublishedImports(root, current, [entry], from, to, process.env, limit);
    const result = review(base, tip);
    expect(result.incomplete).toEqual([]);
    expect(result.issues).toEqual(['src/registry.ts:3 — value-import cycle via plugin.ts -> picker.ts -> registry.ts']);
    expect(result.exceptions).toEqual([]);
    expect(review(tip, later).issues).toEqual([]);
    const bounded = review(base, tip, 1);
    expect(bounded.issues).toEqual([]);
    expect(bounded.exceptions.join('\n')).toContain('Incomplete value-import cycle review');
  });

  test('publication checks the first native value import against the shipped workspace entry', () => {
    const { root, commit } = publicationFixture();
    const current = manifest([
      {
        id: 'service',
        kind: 'adapter',
        owner: 'platform',
        paths: ['services/kernel/src/**'],
        publicEntries: [],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    const service = 'services/kernel/src/use.ts';
    const context = 'tools/release/Dockerfile.dockerignore';
    const entry = 'packages/library-contract/src/index.ts';
    const pkg = 'packages/library-contract/package.json';
    const selector = '**\n!services/kernel/src/**\n!packages/*/package.json\n!packages/editor/src/preferences.ts\n';
    const include = '!packages/library-contract/src/**\n';
    current.sourceRoots.push(
      { path: 'services/kernel/src', extensions: ['.ts'] },
      { path: 'packages/editor/src', extensions: ['.ts'] },
    );
    put(root, context, selector + '**/test');
    put(root, pkg, JSON.stringify({ name: '@rezics/library-contract', exports: { '.': './src/index.ts' } }));
    put(root, entry, 'export class Item {}');
    put(
      root,
      'packages/editor/package.json',
      JSON.stringify({
        name: '@rezics/editor',
        exports: { '.': './src/index.ts', './preferences': './src/preferences.ts' },
      }),
    );
    put(root, 'packages/editor/src/index.ts', 'export const ui = {};');
    put(root, 'packages/editor/src/preferences.ts', 'export const settings = {};');
    put(root, 'packages/other/package.json', JSON.stringify({ name: '@rezics/different', exports: './src/index.ts' }));
    put(root, 'packages/other/src/index.ts', 'export const other = true;');
    put(root, service, 'export const old = true;');
    const base = commit();
    const use = "import '@rezics/other'; import { settings } from '@rezics/editor/preferences'; export { settings };";
    put(root, service, "import type { Item } from '@rezics/library-contract'; export type T = Item;\n" + use);
    const types = commit();
    put(
      root,
      service,
      "import { Item } from '@rezics/library-contract'; export const read = () => new Item();\n" + use,
    );
    const missing = commit();
    put(root, 'bun.lock', '{}');
    const locked = commit();
    put(root, context, selector + '!packages/[a-z]*/src/**');
    const unsupported = commit();
    put(root, context, selector + include + '**/test');
    const shipped = commit();
    put(root, pkg, '{}');

    const review = (from: string, to: string, files = [service]) =>
      reviewPublishedImports(root, current, files, from, to, process.env, 1024);
    expect(review(base, types).outsideRoots).toEqual([]);
    expect(review(missing, locked, ['bun.lock']).outsideRoots).toEqual([]);
    const notice = [service + ':1 — @rezics/library-contract resolves to ' + entry + ', omitted by ' + context];
    // The workspace and its caller can precede architecture registration.
    expect(review(types, missing).outsideRoots).toEqual(notice);
    current.sourceRoots.push({ path: 'packages/library-contract/src', extensions: ['.ts'] });
    const result = review(base, missing);
    expect(result.issues).toEqual([]);
    expect(result.outsideRoots).toEqual(notice);
    expect(review(base, shipped).outsideRoots).toEqual([]);
    const unknown = review(base, unsupported);
    expect(unknown.outsideRoots).toEqual([]);
    expect(unknown.exceptions).toEqual(['Review new native workspace imports against ' + context + ' manually.']);
  });

  test('publication follows lost named re-exports through stable package entries', () => {
    const { root, commit } = publicationFixture();
    const provider = 'packages/foo/src/index.ts';
    const pkg = 'packages/foo/package.json';
    const entries = (redirect: string) =>
      JSON.stringify({
        name: '@fixture/foo',
        exports: {
          './transfer': './src/index.ts',
          './redirect': redirect,
          './conditional': { types: './src/source.ts', default: './src/index.ts' },
        },
      });
    put(root, pkg, entries('./src/index.ts'));
    put(
      root,
      'packages/foo/src/source.ts',
      'export class Parse {} export const records = []; export type Row = string;',
    );
    put(root, provider, "export { Parse, records as csv, type Row } from './source';");
    put(
      root,
      'apps/web/src/relay.ts',
      [
        "export { csv as rows } from '@fixture/foo/transfer';",
        "export type { Parse, Row } from '@fixture/foo/transfer';",
      ].join('\n'),
    );
    put(root, 'apps/web/src/page.ts', 'import { Parse as Reader, type AlreadyMissing } from "@fixture/foo/transfer";');
    put(
      root,
      'apps/web/src/other.ts',
      [
        "import { Parse } from '@fixture/foo/redirect';",
        "import { Parse as Conditional } from '@fixture/foo/conditional';",
      ].join('\n'),
    );
    put(root, 'apps/web/tests/example.ts', "import { csv } from '@fixture/foo/transfer';");
    const base = commit();
    put(root, provider, "export type { Parse } from './source';");
    put(root, pkg, entries('./src/source.ts'));
    const tip = commit();
    put(root, provider, "export type { Parse } from './source'; export const version = 2;");
    const next = commit();
    put(root, pkg, '{}');

    // Only two unchanged production callers should consume the bounded search.
    // Closeout omits package.json from the changed source list.
    const review = (paths: string[], limit: number) =>
      reviewPublishedImports(root, manifest([]), paths, base, tip, process.env, limit);
    const result = review([provider], 2);
    expect(result.issues).toEqual([
      'apps/web/src/page.ts:1 — ' + provider + ' no longer exports Parse',
      'apps/web/src/relay.ts:1 — ' + provider + ' no longer exports csv',
      'apps/web/src/relay.ts:2 — ' + provider + ' no longer exports Row',
    ]);
    expect(result.exceptions).toEqual([]);
    expect(result.incomplete).toEqual([]);
    expect(review([provider, pkg], Infinity)).toEqual(result);

    // An additive edit leaves the previous findings alone, even below the caller count.
    const later = reviewPublishedImports(root, manifest([]), [provider], tip, next, process.env, 1);
    expect(later.issues).toEqual([]);
    expect(later.exceptions).toEqual([]);
  });

  test('a story can claim an existing API when its component changes or its meta gains a tag', () => {
    const { root, commit } = publicationFixture();
    const asset = 'apps/library/src/sources/asset.stories.tsx';
    const home = 'apps/library/src/home.stories.tsx';
    const other = 'apps/library/src/other.stories.tsx';
    const scenario = (component: string) =>
      `import { ${component} as App } from '../main';
       const meta = { component: App, tags: ['api-owner'] } satisfies Meta;
       export default meta;`;
    const visit = "import { LibraryApp } from './main'; export default { component: LibraryApp";
    const unchanged = "const Shelf = () => null; export default { component: Shelf, tags: ['api-owner'] };";
    put(root, 'apps/library/src/main.tsx', 'export const LibraryApp = () => null, LauncherApp = () => null;');
    put(root, asset, scenario('LauncherApp'));
    put(root, home, visit + ' };');
    put(root, other, unchanged);
    const base = commit();
    put(root, asset, scenario('LibraryApp'));
    put(root, home, visit + ", tags: ['api-owner'] };");
    put(root, other, unchanged + ' export const NewVisit = {};');
    const tip = commit();
    const current = manifest([]);
    const advice = sourceImportReview(root, current, asset)?.storyApiOwner;
    expect(advice).toContain('LibraryApp');
    put(root, asset, 'export default {};');
    const review = reviewPublishedImports(root, current, [asset, home, other], base, tip, process.env);
    expect(review.issues).toEqual([]);
    expect(review.exceptions).toContain(advice!);
    expect(review.exceptions.join('\n')).toContain(home);
    expect(review.exceptions.join('\n')).not.toContain(other);
  });

  test('prints a compact map', () => {
    const current = manifest([
      {
        id: 'core',
        kind: 'core',
        owner: 'platform',
        paths: ['src/**'],
        publicEntries: ['@rezics/core', '@rezics/core/contracts/*'],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    const output = formatModuleMap(current);
    expect(output).toContain('core|c|@/core:{.,contracts/*}|-');
    expect(output.length).toBeLessThanOrEqual(2_000);

    const bulky = manifest(
      Array.from({ length: 80 }, (_, index) => ({
        id: `mod${String(index).padStart(3, '0')}`,
        kind: 'core' as const,
        owner: 'platform',
        paths: [`src/m${index}/**`],
        publicEntries: Array.from(
          { length: 12 },
          (_, entry) => `src/m${index}/entry-${entry}-quite-long-public-name.ts`,
        ),
        allowedDependencies: [],
        capabilities: [],
      })),
    );
    const overflowing = formatModuleMap(bulky);
    expect(overflowing.length).toBeLessThanOrEqual(MAX_MODULE_MAP_CHARACTERS);
    expect(overflowing).toContain(MODULE_MAP_TRUNCATION);
    expect(overflowing).toContain('mod000|');
  });

  test('keeps selected rows complete and deterministic, with exact fit and overflow accounting', () => {
    const committed = loadManifest(process.cwd());
    const { map: searchPaths } = parseArchitectureArguments(['--map', 'services/kernel/src/search/query.ts']);
    if (!searchPaths) throw new Error('Expected the selected source path');
    expect(() => parseArchitectureArguments(['--map', ...searchPaths, '--changed', 'abcdef0'])).toThrow(
      '--map and --changed are separate modes.',
    );
    const searchModule = modulesForPaths(committed, searchPaths).find(({ id }) => id === 'kernel-search')!;
    const selected = formatModuleMap(committed, searchPaths);
    const selectedRowIds = selected
      .split('\n')
      .slice(1, -1)
      .map((row) => row.split('|', 1)[0]!);
    const dependencyIds = searchModule.allowedDependencies.map((id) =>
      id.replace(/^kernel-/, 'k').replace(/^web-/, 'w'),
    );
    const searchRow = selected.split('\n').find((row) => row.startsWith('ksearch|'))!;
    expect(searchRow).toMatch(/^ksearch\|d\|/);
    expect(searchRow).toContain('search:{');
    expect(searchRow).toContain('index.ts');
    expect(searchRow.split('|')[4]).toBe(searchModule.owner);
    expect(selectedRowIds).toEqual(['ksearch']);
    expect(searchRow.split('|')[3]?.split(',').sort()).toEqual(dependencyIds.sort());
    expect(selected.length).toBeLessThanOrEqual(MAX_MODULE_MAP_CHARACTERS);
    expect(selected).toContain(MODULE_MAP_POINTER);
    expect(selected).not.toContain(MODULE_MAP_TRUNCATION);
    expect(selected).not.toMatch(/^wsearch\|/m);
    expect(formatModuleMap(committed, searchPaths)).toBe(selected);

    const fitting = manifest([
      {
        id: 'owned',
        kind: 'adapter',
        owner: 'platform',
        paths: ['src/owned/**'],
        publicEntries: ['src/owned/index.ts'],
        allowedDependencies: ['dependency'],
        capabilities: [],
      },
      {
        id: 'dependency',
        kind: 'core',
        owner: 'platform',
        paths: ['src/dependency/**'],
        publicEntries: ['src/dependency/index.ts'],
        allowedDependencies: [],
        capabilities: [],
      },
    ]);
    const complete = formatModuleMap(fitting, ['src/owned/index.ts']);
    expect(complete).toContain('owned|');
    expect(complete).toContain('dependency|');
    expect(complete).toContain(MODULE_MAP_POINTER);
    expect(complete).not.toContain(MODULE_MAP_TRUNCATION);
    expect(complete.length).toBeLessThanOrEqual(MAX_MODULE_MAP_CHARACTERS);

    const selectedMapWithEntryLength = (entryLength: number): string =>
      formatModuleMap(
        manifest([
          {
            id: 'owned',
            kind: 'adapter',
            owner: 'platform',
            paths: ['src/owned/**'],
            publicEntries: entryLength === 0 ? [] : ['x'.repeat(entryLength)],
            allowedDependencies: [],
            capabilities: [],
          },
        ]),
        ['src/owned/index.ts'],
      );
    const emptyMap = selectedMapWithEntryLength(0);
    const exactEntryLength = MAX_MODULE_MAP_CHARACTERS - emptyMap.length + 1;
    const exactFit = selectedMapWithEntryLength(exactEntryLength);
    const oneCharacterOver = selectedMapWithEntryLength(exactEntryLength + 1);
    expect(exactFit.length).toBe(MAX_MODULE_MAP_CHARACTERS);
    expect(exactFit).toContain(MODULE_MAP_POINTER);
    expect(exactFit).not.toContain(MODULE_MAP_TRUNCATION);
    expect(oneCharacterOver.length).toBe(MAX_MODULE_MAP_CHARACTERS + 1);
    expect(oneCharacterOver).toContain('owned|d|');
    expect(oneCharacterOver).toContain(MODULE_MAP_POINTER);
    expect(oneCharacterOver).not.toContain(MODULE_MAP_TRUNCATION);
  });

  test('registers extracted packages and admitted source edges at public entries', () => {
    const { graph, committed, result } = (production ??= inspectProduction());
    const module = (id: string) => committed.modules.find((candidate) => candidate.id === id);

    expect(committed.sourceRoots.map(({ path }) => path)).toEqual(
      expect.arrayContaining(['packages/access/src', 'packages/bounds/src', 'packages/operations/src']),
    );
    for (const [id, config] of Object.entries({
      'access-policy': { kind: 'core', owner: 'accounts', publicEntries: ['@rezics/access'], allowedDependencies: [] },
      bounds: { kind: 'core', owner: 'performance', publicEntries: ['@rezics/bounds'], allowedDependencies: [] },
      operations: {
        kind: 'core',
        owner: 'performance',
        publicEntries: expect.arrayContaining([
          '@rezics/operations',
          '@rezics/operations/protocol',
          '@rezics/operations/problem',
        ]),
        allowedDependencies: [],
      },
    }))
      expect(module(id)).toMatchObject(config);
    for (const [id, dependencies] of Object.entries({
      'kernel-access': ['access-policy'],
      'kernel-content': ['operations'],
      'kernel-library': ['access-policy', 'bounds', 'operations'],
      'kernel-platform': ['bounds', 'operations'],
      'kernel-search': ['bounds'],
    }))
      expect(module(id)?.allowedDependencies).toEqual(expect.arrayContaining(dependencies));
    expect(module('kernel-access')?.publicEntries).toContain('services/kernel/src/access/index.ts');
    expect(module('kernel-access')?.allowedDependencies).not.toContain('kernel-search');
    expect(module('kernel-content-community-projection')?.publicEntries).toContain(
      'services/kernel/src/content/community-projection/index.ts',
    );
    expect(module('kernel-semantic')?.publicEntries).toContain('services/kernel/src/semantic/context-literals.ts');
    expect(module('web-commerce')?.publicEntries).toContain('apps/web/src/checkout/reader-origin.ts');
    expect(module('web-search')?.publicEntries).toContain('apps/web/src/search/search.tsx');
    expect(module('web-search')?.publicEntries).toContain('apps/web/src/search/library-action-port.tsx');
    expect(module('web-library')?.publicEntries).toContain('apps/web/src/library/search-action-binding.tsx');

    const entries = new Map([
      ['@rezics/access', 'packages/access/src/index.ts'],
      ['@rezics/bounds', 'packages/bounds/src/index.ts'],
      ['@rezics/operations', 'packages/operations/src/index.ts'],
      ['@rezics/operations/protocol', 'packages/operations/src/protocol.ts'],
      ['@rezics/operations/problem', 'packages/operations/src/problem.ts'],
    ]);
    const used = new Set<string>();
    for (const [file, imports] of Object.entries(graph.imports)) {
      for (const { specifier, targets } of imports) {
        const entry = entries.get(specifier);
        if (!entry) continue;
        expect(targets, file + ' importing ' + specifier).toEqual([entry]);
        if (file.startsWith('services/kernel/src/')) used.add(specifier);
      }
    }
    expect([...used].sort()).toEqual([...entries.keys()].sort());

    const shared = new Set([
      ...entries.values(),
      'services/kernel/src/content/community-projection/index.ts',
      'apps/web/src/checkout/reader-origin.ts',
      'apps/web/src/search/search.tsx',
      'apps/web/src/kernel/client.ts',
    ]);
    const targets = new Set(Object.values(graph.imports).flatMap((edges) => edges.flatMap((edge) => edge.targets)));
    expect([...shared].filter((entry) => !targets.has(entry))).toEqual([]);
    expect(
      result.violations.filter(({ rule, edge }) => rule === 'rule 2' && shared.has(edge.split(' => ').at(-1)!)),
    ).toEqual([]);

    const removedCycles = [
      ['services/kernel/src/library/builtin-runtime.ts', '../semantic/identity-adapters/identity-epoch-read.ts'],
      ['services/kernel/src/library/collection-list-facts.ts', '../semantic/identity-adapters/identity-epoch-read.ts'],
      ['services/kernel/src/library/collection-source-work-native.ts', './collection-source-work.ts'],
      ['services/kernel/src/library/members-preparation.ts', '../history/operational-work-budget.ts'],
      ['services/kernel/src/library/viewer-facts.ts', '../semantic/identity-adapters/identity-epoch-read.ts'],
      ['services/kernel/src/command/operational.ts', '../history/operational-work-budget.ts'],
      ['services/kernel/src/command/operational.ts', '../history/operational-work.ts'],
      ['services/kernel/src/command/operational.ts', '../work/selected-runtime.ts'],
      ['services/kernel/src/access/account-context-native.ts', '../semantic/identity-adapters/identity-epoch-read.ts'],
    ] as const;
    for (const [file, specifier] of removedCycles) {
      const isRemovedCycle = (violation: { rule: string; file: string; edge: string }) =>
        violation.rule === 'rule 3' &&
        violation.file === file &&
        violation.edge.includes(JSON.stringify(specifier) + ' #') &&
        violation.edge.endsWith('(value-import cycle)');
      expect(result.violations.filter(isRemovedCycle)).toEqual([]);
    }
  }, 60_000);
});
