import { bunCheckArgs } from '../../../scripts/bun-check.ts';
import { spawnSync } from 'node:child_process';
import { Client } from 'pg';
import { hostname } from 'node:os';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, moduleExtensionFiles, POSTGRES_IMAGE, schemaDumps } from './database.ts';
import { validateKernelMigrationVersions } from './migration-versions.ts';
import {
  capture as captureIn,
  rerunGrowthFailures,
  runLaneSuite,
  runTestFiles as runTestFilesIn,
  scheduleFiles as scheduleFilesIn,
  testCommand,
  type CheckRunTiming,
  type FileOutcome,
  type FileRunner,
  type FileTiming,
} from '../../../scripts/test-lanes.ts';
import { readLatest, timingsDirectory } from './check-timings.ts';
import { runOnCheckHost } from '../../../scripts/stack-run.ts';
import { remoteCheckPhaseReporter } from '../../../scripts/remote-check.ts';
import type { CandidateSourceManifest } from '../../../scripts/check-source.ts';
import { affectedTests } from './affected.ts';
import { buildSearchImage, cgroupArgs, subjectAutoCreateIndexSetting, waitForSearch } from './search.ts';
import { withCommandPhase } from './command-phases.ts';
import { prepareReyloAnalysisCache } from './reylo-cache.ts';
import { writeReyloProject } from './reylo-project.ts';
import {
  captureArtifactReturns,
  registerArtifactDeclarations,
  writeArtifactCatalog,
} from '../../../scripts/check-artifacts.ts';
import {
  beginDetachedDockerRm,
  dockerNetworkArgs,
  isolatedPostgresSocketDir,
  newCompilerNonce,
  ownerProcessIdentity,
  postgresPublishArgs,
  reportDockerSettlement,
  retainOriginalAndCleanupFailure,
  resolvePostgresListenUrl,
  retryDockerCreateOnce,
  runDocker,
  settleDockerAttempt,
  settleDockerContainerRemoval,
  type PostgresListen,
} from '../../../scripts/compiler-database.ts';

const directory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pid = String(process.pid);
let container = '';
let searchContainer = '';
let reyloDirectory = '';
let analysisDispose: (() => void) | undefined;
let postgresListen: PostgresListen | undefined;
let failedFileOutputs: string[] = [];
let currentCheckNonces = new Set<string>();
const POSTGRES_MAX_CONNECTIONS = 500;
const POSTGRES_CONNECTION_SAMPLE_MS = 250;
const POSTGRES_ACTIVITY_QUERY = 'SELECT datname, count(*) FROM pg_stat_activity GROUP BY datname';

// Cloned from the migrated template once and never used as a template; Reylo reads every analysis from it.
const ANALYSIS_DATABASE = 'kernel_analysis';
const SCHEMA_DIAGNOSTICS = 'services/kernel/.temp/schema-diagnostics';

/** A bounded changed range, with pg_dump's object headings even when the change is deep inside a table. */
function schemaDifference(path: string, expected: string | null, actual: string): string {
  const before = expected === null ? [] : expected.split('\n');
  const after = actual.split('\n');
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  const clip = (line: string) => (line.length > 160 ? `${line.slice(0, 160)} [line truncated]` : line);
  const object = (lines: string[]) => {
    for (let index = Math.min(start, lines.length - 1); index >= 0; index--) {
      if (lines[index]!.startsWith('-- Name: ')) return clip(lines[index]!);
    }
    return 'no preceding pg_dump object heading';
  };
  const preview = (lines: string[], prefix: string): string[] => {
    const rendered = (part: string[]) => part.map((line) => `${prefix}${clip(line)}`);
    return lines.length <= 32
      ? rendered(lines)
      : [...rendered(lines.slice(0, 16)), `... ${lines.length - 32} lines omitted ...`, ...rendered(lines.slice(-16))];
  };
  const contextStart = Math.max(0, start - 3);
  const contextEnd = Math.min(3, before.length - endBefore, after.length - endAfter);
  return [
    `--- ${path} (expected${expected === null ? ', MISSING' : ''})`,
    `+++ ${path} (actual)`,
    `Expected object: ${object(before)}`,
    `Actual object: ${object(after)}`,
    `@@ -${contextStart + 1},${endBefore + contextEnd - contextStart} +${contextStart + 1},${endAfter + contextEnd - contextStart} @@`,
    ...preview(before.slice(contextStart, start), ' '),
    ...preview(before.slice(start, endBefore), '-'),
    ...preview(after.slice(start, endAfter), '+'),
    ...preview(after.slice(endAfter, endAfter + contextEnd), ' '),
    'Diff preview is bounded to 32 changed lines per side and 160 characters per line; full dumps are retained.',
    '',
  ].join('\n');
}

/** Compare the generator's already-normalized output verbatim, before any compiler or journey runs. */
export async function assertSchemaConsistency(
  dumps: Readonly<Record<string, string>>,
  moduleDirectory = directory,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  for (const [path, actual] of Object.entries(dumps)) {
    if (path.length > 300 || !/^db\/(?:[a-z][a-z0-9_]*\/)?schema\.sql$/.test(path)) {
      fail('Invalid schema dump path; expected db/schema.sql or db/<module>/schema.sql');
    }
    const file = Bun.file(resolve(moduleDirectory, path));
    const expected = (await file.exists()) ? await file.text() : null;
    if (expected !== null && expected === actual) continue;

    const source = 'Checked source commit/tree: UNKNOWN (no retained source provenance at this boundary).';
    let message = `${expected === null ? 'Missing expected schema file:' : 'Schema dump differs from'} ${path}.\n${source}`;
    try {
      const root = resolve(moduleDirectory, '../..');
      let parent = resolve(moduleDirectory);
      for (const component of ['.temp', 'schema-diagnostics']) {
        parent = resolve(parent, component);
        try {
          mkdirSync(parent);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        }
        const stats = lstatSync(parent);
        if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error('Unsafe schema diagnostic directory');
      }
      const artifacts = mkdtempSync(resolve(parent, 'schema-'));
      const returned = [relative(root, artifacts).split(sep).join('/')];
      const stage = env.REZICS_CHECK_ARTIFACTS_DIR;
      const physicalRunId = env.REZICS_CHECK_ARTIFACTS_PHYSICAL_RUN_ID;
      let handoff = false;
      if (stage !== undefined && physicalRunId !== undefined) {
        try {
          await registerArtifactDeclarations(root, stage, physicalRunId, returned);
          handoff = true;
        } catch {
          message += '\nArtifact handoff unavailable; local diagnostic files remain available.';
        }
      }
      const expectedPath = resolve(artifacts, expected === null ? 'expected.missing.txt' : 'expected.sql');
      const actualPath = resolve(artifacts, 'actual.sql');
      const diffPath = resolve(artifacts, 'difference.diff');
      const diff = schemaDifference(path, expected, actual);
      writeFileSync(expectedPath, expected ?? `Missing expected schema file: ${path}\n`, { flag: 'wx' });
      writeFileSync(actualPath, actual, { flag: 'wx' });
      writeFileSync(diffPath, `${source}\n${diff}`, { flag: 'wx' });
      message += `\nExpected: ${expectedPath}\nActual: ${actualPath}\nDiff: ${diffPath}\nWorkspace artifact directory: ${returned[0]}\n${diff}`;
      try {
        if (handoff) await captureArtifactReturns(root, stage!, physicalRunId!, returned);
        if (env.REZICS_CHECK_ID) writeArtifactCatalog(root, env.REZICS_CHECK_ID, returned);
      } catch {
        message += '\nArtifact return unavailable; local diagnostic files remain available.';
      }
    } catch {
      message += '\nSchema diagnostics could not be retained; schema consistency still failed.';
    }
    fail(message);
  }
}

function reyloQueriesFor(config: string): string {
  return resolve(dirname(resolve(config)), 'reylo/.cache', 'queries');
}

function reyloEntryCount(config: string): number {
  try {
    return readdirSync(reyloQueriesFor(config)).filter((file) => file.endsWith('.json')).length;
  } catch {
    return 0;
  }
}

function seconds(started: number): number {
  return Math.round(((performance.now() - started) / 1000) * 1000) / 1000;
}

export type CheckPlan = {
  files: string[] | null;
  tests: string[];
  testArguments?: string[];
  testsOnly?: true;
  fullQuality?: true;
};

function resolveTypeScriptImport(fromFile: string, specifier: string, moduleDirectory: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  const extension = extname(base);
  const candidates =
    extension === '.ts'
      ? [base]
      : extension
        ? [`${base.slice(0, -extension.length)}.ts`]
        : [`${base}.ts`, resolve(base, 'index.ts')];
  return candidates.find((candidate) => pathIsWithin(moduleDirectory, candidate) && existsSync(candidate)) ?? null;
}

/** Whether a check plan's static relative-import closure reads the search URL. */
export function planNeedsSearch(plan: CheckPlan, moduleDirectory: string): boolean {
  if (plan.files === null) return true;
  const root = resolve(moduleDirectory);
  const visited = new Set<string>();
  const pending = plan.tests.map((file) => resolve(root, file));
  const transpiler = new Bun.Transpiler({ loader: 'ts' });
  while (pending.length) {
    const file = pending.pop()!;
    if (visited.has(file) || !pathIsWithin(root, file) || !existsSync(file)) continue;
    visited.add(file);
    let source: string;
    let imports: ReturnType<typeof transpiler.scanImports>;
    try {
      source = readFileSync(file, 'utf8');
      if (source.includes('OPENSEARCH_URL')) return true;
      // Bun's import scanner treats a shebang as invalid syntax, even though the runtime accepts it.
      const scanSource = source.startsWith('#!') ? source.replace(/^#![^\r\n]*(?:\r?\n|$)/, '') : source;
      imports = transpiler.scanImports(scanSource);
    } catch {
      // An incomplete static plan must pay for search rather than fail or omit a needed service.
      return true;
    }
    for (const imported of imports) {
      const dependency = resolveTypeScriptImport(file, imported.path, root);
      if (dependency && !visited.has(dependency)) pending.push(dependency);
    }
  }
  return false;
}

/** Keep search startup behind all configured quality checks. */
export async function runChecksThenStartSearch<T>(
  needsSearch: boolean,
  checks: () => void | Promise<void>,
  startSearch: () => T | Promise<T>,
): Promise<T | null> {
  await checks();
  return needsSearch ? await startSearch() : null;
}

function moduleTests(moduleDirectory: string): string[] {
  return Array.from(new Bun.Glob('test/**/*.test.ts').scanSync({ cwd: moduleDirectory })).sort();
}

function affectedMaximum(env: NodeJS.ProcessEnv): number {
  const value = env.KERNEL_CHECK_AFFECTED_MAX;
  if (value === undefined) return 60;
  const maximum = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(maximum)) {
    throw new Error('KERNEL_CHECK_AFFECTED_MAX must be a positive integer');
  }
  return maximum;
}

function pathIsWithin(parent: string, candidate: string): boolean {
  const path = relative(parent, candidate);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function checkPlan(args: string[], moduleDirectory: string): CheckPlan {
  const root = resolve(moduleDirectory);
  const allTests = moduleTests(root);
  if (args.length === 0) return { files: null, tests: allTests };

  let rootRealPath: string | null;
  try {
    rootRealPath = realpathSync(root);
  } catch {
    rootRealPath = null;
  }
  const files = new Set<string>();
  const testFiles = new Set(allTests);
  for (const argument of args) {
    const normalized = resolve(root, argument.startsWith('./') ? argument.slice(2) : argument);
    if (!rootRealPath || !pathIsWithin(root, normalized)) {
      throw new Error(`Check path must name an existing file inside ${moduleDirectory}: ${argument}`);
    }

    try {
      const stats = statSync(normalized);
      if (!pathIsWithin(rootRealPath, realpathSync(normalized))) throw new Error();
      if (stats.isDirectory()) {
        let selectsTest = false;
        for (const file of new Bun.Glob('**/*.test.ts').scanSync({ cwd: normalized })) {
          const candidate = resolve(normalized, file);
          if (!pathIsWithin(rootRealPath, realpathSync(candidate))) throw new Error();
          const selected = relative(root, candidate).split(sep).join('/');
          files.add(selected);
          if (testFiles.has(selected)) selectsTest = true;
        }
        if (!selectsTest) throw new Error();
      } else if (stats.isFile()) {
        files.add(relative(root, normalized).split(sep).join('/'));
      } else {
        throw new Error();
      }
    } catch {
      throw new Error(`Check path must name an existing file inside ${moduleDirectory}: ${argument}`);
    }
  }

  const sortedFiles = Array.from(files).sort();
  return {
    files: sortedFiles,
    tests: sortedFiles.filter((file) => file.endsWith('.test.ts')),
  };
}

/** Repository-relative paths changed since `revision`: committed, staged, unstaged and untracked. */
export function gitChangedPaths(revision: string, repository: string = resolve(directory, '../..')): string[] {
  const git = (args: string[]): string => {
    const result = spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`);
    return result.stdout;
  };
  const changed = new Set(git(['diff', '--name-only', '--no-relative', '-z', `${revision}...HEAD`]).split('\0'));
  // A rename lists its new path, then its old path as a separate field.
  const status = git(['status', '--porcelain', '-z', '--untracked-files=all']).split('\0');
  for (let index = 0; index < status.length; index += 1) {
    const entry = status[index]!;
    if (entry.length < 4) continue;
    changed.add(entry.slice(3));
    if (/[RC]/.test(entry.slice(0, 2))) changed.add(status[(index += 1)] ?? '');
  }
  changed.delete('');
  return Array.from(changed).sort();
}

/** The revision affected mode compares against: the flag wins over the environment; the flag and its value leave `args`. */
function affectedRevision(args: string[], env: NodeJS.ProcessEnv): { revision: string | null; files: string[] } {
  const files: string[] = [];
  let revision: string | null = null;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === '--affected') {
      revision = args[(index += 1)] ?? '';
      if (revision === '' || revision.startsWith('--')) throw new Error('--affected needs a revision');
    } else if (argument.startsWith('--affected=')) {
      revision = argument.slice('--affected='.length);
      if (revision === '') throw new Error('--affected needs a revision');
    } else {
      files.push(argument);
    }
  }
  return { revision: revision ?? (env.KERNEL_CHECK_AFFECTED || null), files };
}

/**
 * Plan a run from its arguments. With affected mode on and no file arguments, the changed paths choose the test files:
 * a list behaves as if those files were named, `all` as a run with no arguments, and an empty list as a run with
 * arguments that names no test file. The announcement is the line to print first, or null outside affected mode.
 */
export function planCheck(
  args: string[],
  moduleDirectory: string,
  options: { env?: NodeJS.ProcessEnv; changed?: (revision: string) => string[] } = {},
): { plan: CheckPlan; announcement: string | null } {
  if (args[0] === '--full-quality') {
    const files = args.slice(1);
    if (!files.length || files.some((file) => !file.endsWith('.test.ts')))
      throw new Error('Kernel full-quality group requires explicit test files');
    return {
      plan: { ...checkPlan(files, moduleDirectory), fullQuality: true },
      announcement: 'Kernel file group: global compiler, lint and format with selected native tests.',
    };
  }
  if (args[0] === '--tests-only') {
    const separator = args.indexOf('--');
    const names = args.slice(1, separator < 0 ? undefined : separator);
    if (!names.length || names.some((name) => !name.endsWith('.test.ts')))
      throw new Error('Kernel tests-only mode requires explicit test files');
    const plan = checkPlan(names, moduleDirectory);
    return {
      plan: { ...plan, testsOnly: true, ...(separator < 0 ? {} : { testArguments: args.slice(separator + 1) }) },
      announcement: 'Kernel tests-only: native setup and selected tests; compiler, lint and format remain unverified.',
    };
  }
  const separator = args.indexOf('--');
  if (separator >= 0) {
    const selected = planCheck(args.slice(0, separator), moduleDirectory, options);
    return { ...selected, plan: { ...selected.plan, testArguments: args.slice(separator + 1) } };
  }
  const { revision, files } = affectedRevision(args, options.env ?? process.env);
  if (files.length > 0 || revision === null) return { plan: checkPlan(files, moduleDirectory), announcement: null };

  const root = resolve(moduleDirectory);
  const total = moduleTests(root).length;
  const env = options.env ?? process.env;
  const cap = affectedMaximum(env);
  const changed = (options.changed ?? gitChangedPaths)(revision);
  const selection = affectedTests(resolve(root, '../..'), root, changed);
  if (selection.kind === 'all') {
    return {
      plan: { files: [], tests: [] },
      announcement: `Affected mode: unverified, 0 of ${total} test files selected (${selection.reason})`,
    };
  }
  let latest: Record<string, FileTiming> = {};
  try {
    latest = readLatest(timingsDirectory(moduleDirectory, env));
  } catch {
    // A synthetic module tree or missing Git metadata has no shared timing directory; unknown times rank last.
  }
  const wall = (file: string): number => {
    const value = latest[file]?.wall;
    return typeof value === 'number' && Number.isFinite(value) ? value : Infinity;
  };
  const ranked = selection.tests.sort((a, b) => {
    const distanceA = a.distance ?? Infinity;
    const distanceB = b.distance ?? Infinity;
    if (distanceA !== distanceB) return distanceA < distanceB ? -1 : 1;
    const wallA = wall(a.file);
    const wallB = wall(b.file);
    if (wallA !== wallB) return wallA < wallB ? -1 : 1;
    return a.file < b.file ? -1 : a.file > b.file ? 1 : 0;
  });
  const selected = ranked.slice(0, cap).map(({ file }) => file);
  return {
    plan: selected.length > 0 ? checkPlan(selected, moduleDirectory) : { files: [], tests: [] },
    announcement: `Affected mode: tests, ${selected.length} of ${total} test files selected (${ranked.length} reachable, cap ${cap})`,
  };
}

const FILE_DIAGNOSTIC = /^(.+?)\(\d+,\d+\): error (?:TS|reylo)\d+\b/;
const GLOBAL_DIAGNOSTIC = /^error (?:TS|reylo)\d+\b/;

function diagnosticPath(line: string): string | null | undefined {
  if (GLOBAL_DIAGNOSTIC.test(line)) return null;
  return line.match(FILE_DIAGNOSTIC)?.[1];
}

export function ownDiagnostics(output: string, files: string[] | null): string[] {
  const ownedFiles = files === null ? null : new Set(files);
  const diagnostics: string[] = [];
  let current: string[] = [];
  let keepCurrent = false;

  const flush = (): void => {
    if (keepCurrent) diagnostics.push(current.join('\n'));
    current = [];
    keepCurrent = false;
  };

  for (const line of output.split(/\r\n?|\n/)) {
    const path = diagnosticPath(line);
    if (path !== undefined) {
      flush();
      current = [line];
      keepCurrent = path === null || ownedFiles === null || ownedFiles.has(path);
    } else if (current.length > 0 && /^[\t ]+/.test(line)) {
      current.push(line);
    } else {
      flush();
    }
  }
  flush();
  return diagnostics;
}

/** Include changed kernel sources in file-mode diagnostics, even when the caller named only test files. */
export function diagnosticFiles(
  files: string[],
  moduleDirectory: string,
  revision: string | null,
  changed: (revision: string) => string[] = gitChangedPaths,
): string[] {
  if (!revision) return files;
  const repository = resolve(moduleDirectory, '../..');
  const prefix = `${relative(repository, resolve(moduleDirectory)).split(sep).join('/')}/`;
  const all = new Set(files);
  for (const file of changed(revision)) if (file.startsWith(prefix)) all.add(file.slice(prefix.length));
  return Array.from(all).sort();
}

/** Bind both full and selected compiler spawns to the check's explicit Reylo project. */
export function invokeTypecheck<T>(
  program: string,
  _files: string[] | null,
  baseEnvironment: NodeJS.ProcessEnv,
  reyloConfig: string,
  invoke: (program: string, args: string[], environment: NodeJS.ProcessEnv) => T,
): T {
  const args = bunCheckArgs('tsconfig.json', { mapped: true });
  const environment = { ...baseEnvironment, REYLO_CONFIG: reyloConfig };
  return invoke(program, args, environment);
}

/** The environment of every process one test file starts: its own database copy, the shared search node and Reylo's analysis database. */
export function fileEnvironment(
  base: NodeJS.ProcessEnv,
  file: { url: string; database: string; searchUrl?: string; reyloConfig: string },
): NodeJS.ProcessEnv {
  const environment = { ...base };
  delete environment.OPENSEARCH_URL;
  return {
    ...environment,
    DATABASE_URL: file.url.replace(/\/rezics(?=\?)/, `/${file.database}`),
    ...(file.searchUrl ? { OPENSEARCH_URL: file.searchUrl } : {}),
    REYLO_CONFIG: file.reyloConfig,
    KERNEL_POOL_ACQUIRE_TIMEOUT_MS: '2000',
  };
}

export { rerunGrowthFailures, testCommand };

/** Run the planned test files longest first, each on its own database. */
export function runTestFiles<T>(
  files: string[],
  latest: Record<string, FileTiming>,
  concurrency: number,
  runner: FileRunner<T>,
): Promise<FileOutcome<T>[]> {
  return runTestFilesIn('kernel', files, latest, concurrency, runner);
}

/** Run independent files through a fixed-size worker pool, cleaning up each created database. */
export function scheduleFiles<T>(
  files: string[],
  concurrency: number,
  runner: FileRunner<T>,
): Promise<FileOutcome<T>[]> {
  return scheduleFilesIn('kernel_test', files, concurrency, runner);
}

function hasDiagnosticLine(output: string): boolean {
  return output.split(/\r\n?|\n/).some((line) => diagnosticPath(line) !== undefined);
}

const formatExtensions = new Set([
  '.astro',
  '.cjs',
  '.cts',
  '.css',
  '.gql',
  '.graphql',
  '.html',
  '.js',
  '.jsx',
  '.json',
  '.json5',
  '.jsonc',
  '.less',
  '.md',
  '.mdx',
  '.mjs',
  '.mts',
  '.scss',
  '.svelte',
  '.toml',
  '.ts',
  '.tsx',
  '.vue',
  '.yaml',
  '.yml',
]);

function formattedFiles(files: string[]): string[] {
  return files.filter((file) => formatExtensions.has(extname(file).toLowerCase()));
}

export function run(program: string, args: string[], env: NodeJS.ProcessEnv = process.env): string {
  const result = spawnSync(program, args, { cwd: directory, env, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${program} ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`);
  return String(result.stdout).trim();
}

export function capture(
  program: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ status: number; output: string }> {
  return captureIn(program, args, env, directory);
}

export type CapturedCommand = { status: number; output: string };
export type QualityCommand = (
  program: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) => Promise<CapturedCommand> | CapturedCommand;
export type QualityPrograms = { checker: string; lintProgram: string; formatProgram: string };
export type QualityOutcome = { diagnostics: string[]; qualityFailures: string[]; compilerOutput: string };

function commandFailed(program: string, args: string[], output: string): string {
  return `${program} ${args.join(' ')} failed:\n${output}`;
}

function lintArgs(files: string[] | null): string[] | null {
  if (files === null) return ['lint', '--no-script', '--config', '../../.oxlintrc.json', '.'];
  const selected = files.filter((file) => file.endsWith('.ts'));
  return selected.length ? ['lint', '--no-script', '--config', '../../.oxlintrc.json', ...selected] : null;
}

function formatCommandArgs(files: string[] | null): string[] | null {
  if (files === null) return ['--check', '.'];
  const selected = formattedFiles(files);
  return selected.length ? ['--check', '--no-error-on-unmatched-pattern', ...selected] : null;
}

/** Owned and global TS/Reylo diagnostics are product failures; an exit with no file/line diagnostic is infrastructure. */
export function classifyTypecheckResult(result: CapturedCommand, ownedFiles: string[] | null): QualityOutcome {
  if (result.status !== 0 && !hasDiagnosticLine(result.output)) {
    fail(`bun check exited with status ${result.status} without diagnostics:\n${result.output}`);
  }
  return {
    diagnostics: result.status === 0 ? [] : ownDiagnostics(result.output, ownedFiles),
    qualityFailures: [],
    compilerOutput: result.output,
  };
}

export async function collectLintFormatFailures(
  files: string[] | null,
  programs: QualityPrograms,
  env: NodeJS.ProcessEnv,
  captureCommand: QualityCommand,
): Promise<string[]> {
  const failures: string[] = [];
  const lint = lintArgs(files);
  if (lint) {
    const result = await captureCommand(programs.lintProgram, lint, env);
    if (result.status !== 0) failures.push(commandFailed(programs.lintProgram, lint, result.output));
  }
  const format = formatCommandArgs(files);
  if (format) {
    const result = await captureCommand(programs.formatProgram, format, env);
    if (result.status !== 0) failures.push(commandFailed(programs.formatProgram, format, result.output));
  }
  return failures;
}

export function combinedCheckFailure(quality: QualityOutcome, failedFiles: string[]): string | null {
  const parts: string[] = [];
  if (quality.diagnostics.length) parts.push(quality.diagnostics.join('\n'));
  parts.push(...quality.qualityFailures);
  if (failedFiles.length) {
    parts.push(`Kernel tests failed for ${failedFiles.length} file(s):\n${failedFiles.join('\n')}`);
  }
  if (quality.diagnostics.length) parts.push(`Compiler output:\n${quality.compilerOutput}`);
  return parts.length ? parts.join('\n\n') : null;
}

export function withQualityFailures(message: string, quality: QualityOutcome): string {
  const gathered = combinedCheckFailure(quality, []);
  return gathered ? `${gathered}\n\n${message}` : message;
}

export type KernelCheckStages = {
  plan: CheckPlan;
  environment: NodeJS.ProcessEnv;
  reyloConfig: string;
  ownedFiles: string[] | null;
  programs: QualityPrograms;
  captureCommand: QualityCommand;
  productFailures?: string[];
  aroundCompiler?: <T>(work: () => Promise<T>) => Promise<T>;
  onQualitySeconds?: (seconds: number) => void;
  afterQuality?: (quality: QualityOutcome) => Promise<void>;
  runTests: (files: string[]) => Promise<string[]>;
};

/**
 * A module CREATE EXTENSION migration is executable SQL and a product policy failure, not an engine-startup failure.
 * Selected tests still run; the check fails once with this message among the other reached product failures.
 */
export function moduleExtensionPolicyFailure(root = directory): string | null {
  const files = moduleExtensionFiles(root);
  return files.length ? `Module migrations must not create extensions:\n${files.join('\n')}` : null;
}

function asFailureMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Default mode completes typecheck, lint and format for product failures before selected tests. Tests-only mode
 * keeps native setup, selected tests and product-policy failures while leaving compiler and quality unverified.
 * One final failure lists owned/global compiler diagnostics, lint/format and other product failures and the exact
 * failed files. Infrastructure (compiler exit without diagnostics, spawn failure, after-quality/test setup) stops at
 * that stage and keeps any product failures already collected visible.
 */
export async function runKernelCheckStages(input: KernelCheckStages): Promise<void> {
  const aroundCompiler = input.aroundCompiler ?? (async <T>(work: () => Promise<T>) => work());
  const productFailures = input.productFailures ?? [];
  const quality: QualityOutcome = { diagnostics: [], qualityFailures: [...productFailures], compilerOutput: '' };
  if (!input.plan.testsOnly) {
    const qualityFiles = input.plan.fullQuality ? null : input.plan.files;
    try {
      const typecheck = await aroundCompiler(() =>
        Promise.resolve(
          invokeTypecheck(
            input.programs.checker,
            qualityFiles,
            input.environment,
            input.reyloConfig,
            input.captureCommand,
          ),
        ),
      );
      const classified = classifyTypecheckResult(typecheck, input.plan.fullQuality ? null : input.ownedFiles);
      quality.diagnostics = classified.diagnostics;
      quality.compilerOutput = classified.compilerOutput;
    } catch (error) {
      fail(withQualityFailures(asFailureMessage(error), quality));
    }
    const qualityStarted = performance.now();
    try {
      quality.qualityFailures = [
        ...productFailures,
        ...(await collectLintFormatFailures(qualityFiles, input.programs, input.environment, input.captureCommand)),
      ];
    } catch (error) {
      fail(withQualityFailures(asFailureMessage(error), quality));
    }
    input.onQualitySeconds?.(seconds(qualityStarted));
  }
  try {
    await input.afterQuality?.(quality);
  } catch (error) {
    fail(withQualityFailures(asFailureMessage(error), quality));
  }
  let failedFiles: string[];
  try {
    failedFiles = await input.runTests(input.plan.tests);
  } catch (error) {
    fail(withQualityFailures(asFailureMessage(error), quality));
  }
  const message = combinedCheckFailure(quality, failedFiles);
  if (message) fail(message);
}

async function psql(sql: string): Promise<void> {
  const result = await capture('docker', [
    'exec',
    container,
    'psql',
    '-U',
    'rezics',
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    sql,
  ]);
  if (result.status !== 0) throw new Error(`psql -c ${sql} failed:\n${result.output}`);
}

export const KERNEL_CHECK_PID_LABEL = 'rezics.kernel.check.pid';
export const KERNEL_CHECK_NONCE_LABEL = 'rezics.kernel.check.nonce';

function postgresVolumeName(ownerPid: string, nonce: string): string {
  return `rezics-kernel-pg-${ownerPid}-${nonce.replace(/[^A-Za-z0-9_.-]/g, '-')}`;
}

export function docker(args: string[]): string {
  return runDocker(args, { cwd: directory, env: process.env });
}

type DockerCommand = (args: string[]) => string;

const POSTGRES_LOG_TAIL_LINES = 300;
const POSTGRES_ERROR_SEVERITIES = ['ERROR', 'FATAL', 'PANIC'] as const;
type PostgresErrorSeverity = (typeof POSTGRES_ERROR_SEVERITIES)[number];

type PostgresErrorCount = { count: number; firstMessage: string };

/** Summarize server error records from a bounded tail of PostgreSQL's prefixed log output. */
export function formatPostgresErrors(output: string): string | null {
  const grouped = new Map<string, Map<PostgresErrorSeverity, PostgresErrorCount>>();
  const lines = output.split(/\r\n?|\n/).slice(-POSTGRES_LOG_TAIL_LINES);

  for (const line of lines) {
    const match = line.match(/\[([0-9A-Z]{5})\]\s+(ERROR|FATAL|PANIC):\s*(.*)$/);
    if (!match) continue;

    const sqlstate = match[1]!;
    const severity = match[2] as PostgresErrorSeverity;
    const message = match[3]!.trim();
    const severities = grouped.get(sqlstate) ?? new Map<PostgresErrorSeverity, PostgresErrorCount>();
    const previous = severities.get(severity);
    if (previous) previous.count += 1;
    else severities.set(severity, { count: 1, firstMessage: message });
    grouped.set(sqlstate, severities);
  }

  if (grouped.size === 0) return null;

  const summary = [`PostgreSQL server errors from the last ${POSTGRES_LOG_TAIL_LINES} log lines, grouped by SQLSTATE:`];
  for (const sqlstate of [...grouped.keys()].sort()) {
    for (const severity of POSTGRES_ERROR_SEVERITIES) {
      const entry = grouped.get(sqlstate)!.get(severity);
      if (entry) summary.push(`  ${sqlstate} ${severity}: ${entry.count}; first: ${entry.firstMessage}`);
    }
  }
  return summary.join('\n');
}

/** Read and summarize PostgreSQL's recent error records; this runs only after a failed check. */
export function reportPostgresErrors(
  containerId: string,
  dockerCommand: DockerCommand = docker,
  write: (message: string) => void = (message) => process.stderr.write(message),
): boolean {
  if (!containerId) return false;

  let logs: string;
  try {
    logs = dockerCommand(['logs', '--tail', String(POSTGRES_LOG_TAIL_LINES), containerId]);
  } catch {
    return false;
  }

  const summary = formatPostgresErrors(logs);
  if (summary) write(`${summary}\n`);
  return summary?.split(/\r\n?|\n/).some((line) => /^\s+53100\s/.test(line)) ?? false;
}

type DatabaseDiskUsage = { free: string; size: string };

function parseDatabaseDiskUsage(output: string): DatabaseDiskUsage | null {
  const row = output
    .trim()
    .split(/\r\n?|\n/)
    .map((line) => line.trim().split(/\s+/))
    .find((columns) => columns.at(-1) === '/var/lib/postgresql');
  if (!row || row.length < 6) return null;
  const size = row[1];
  const free = row[3];
  if (!size || !free || !/^\d+$/.test(size) || !/^\d+$/.test(free)) return null;
  return { free, size };
}

/** Report an environment failure only for database storage exhaustion, returning its retryable exit code. */
export function reportCheckFailure(
  containerId: string,
  failedOutputs: readonly string[],
  dockerCommand: DockerCommand = docker,
  write: (message: string) => void = (message) => process.stderr.write(message),
  host = hostname(),
): 1 | 75 {
  if (containerId) write(`kernel check database container=${containerId}\n`);
  const serverStorageFull = reportPostgresErrors(containerId, dockerCommand, write);
  const fileStorageFull = failedOutputs.some((output) => output.includes('No space left on device'));
  if (!serverStorageFull && !fileStorageFull) return 1;

  let { free, size } = { free: 'unknown', size: 'unknown' };
  if (containerId) {
    try {
      const output = dockerCommand(['exec', containerId, 'df', '-B1', '/var/lib/postgresql']);
      const diskUsage = parseDatabaseDiskUsage(output);
      if (diskUsage) ({ free, size } = diskUsage);
    } catch {
      // Disk usage is diagnostic only; a failed df still reports the storage failure.
    }
  }
  write(
    `kernel check: environment failure: database storage full (SQLSTATE 53100) on ${host}; ${free} of ${size} bytes free\n`,
  );
  return 75;
}

export type PostgresActivityRow = { datname: string | null; count: string | number };

export type PostgresConnectionSampler = {
  start: () => void;
  sample: () => Promise<void>;
  stop: () => Promise<void>;
  peakFor: (database: string) => number;
  peakTotal: () => number;
};

/** Sample total and per-database connection peaks without allowing sampling errors to affect a test file. */
export function createPostgresConnectionSampler(
  query: (sql: string) => Promise<PostgresActivityRow[]>,
  intervalMs = POSTGRES_CONNECTION_SAMPLE_MS,
): PostgresConnectionSampler {
  const databasePeaks = new Map<string, number>();
  let totalPeak = 0;
  let interval: ReturnType<typeof setInterval> | undefined;
  let sampling: Promise<void> | undefined;
  let running = false;

  const sample = async (): Promise<void> => {
    if (sampling) return sampling;
    sampling = (async () => {
      try {
        const rows = await query(POSTGRES_ACTIVITY_QUERY);
        let total = 0;
        for (const row of rows) {
          const count = Number(row.count);
          if (!Number.isFinite(count) || count < 0) continue;
          total += count;
          if (row.datname) databasePeaks.set(row.datname, Math.max(databasePeaks.get(row.datname) ?? 0, count));
        }
        totalPeak = Math.max(totalPeak, total);
      } catch {
        // The sampler is diagnostic only; an unavailable sample must not affect the file being checked.
      }
    })().finally(() => {
      sampling = undefined;
    });
    return sampling;
  };

  return {
    start: () => {
      if (running) return;
      running = true;
      void sample();
      interval = setInterval(() => {
        if (running) void sample();
      }, intervalMs);
    },
    sample,
    stop: async () => {
      running = false;
      if (interval) clearInterval(interval);
      interval = undefined;
      await sampling;
    },
    peakFor: (database) => databasePeaks.get(database) ?? 0,
    peakTotal: () => totalPeak,
  };
}

export function formatFileConnectionResult(file: string, result: 'PASS' | 'FAIL', peak: number): string {
  return `${file}: ${result}; peak database connections ${peak}`;
}

function kernelFileProgressSource(run: string | undefined) {
  let manifest: CandidateSourceManifest | undefined;
  if (run && /^[a-zA-Z0-9-]+$/.test(run)) {
    const path = resolve(directory, '../../.temp/check-host', `source-manifest-${run}.json`);
    try {
      manifest = JSON.parse(readFileSync(path, 'utf8')) as CandidateSourceManifest;
    } catch {
      // A check can run without a prepared source manifest. Progress is still available.
    }
  }
  const fileDigests = new Map<string, string>();
  const prefix = 'services/kernel/';
  for (const entry of Array.isArray(manifest?.entries) ? manifest.entries : []) {
    if (entry?.kind === 'file' && typeof entry.path === 'string' && entry.path.startsWith(prefix)) {
      fileDigests.set(entry.path.slice(prefix.length), entry.sha256);
    }
  }
  return (file: string) => ({
    run,
    revision: manifest?.head,
    sourceSha256: manifest?.sourceSha256,
    fileSha256: fileDigests.get(file),
  });
}

export function formatConnectionRunSummary(
  peakTotal: number,
  filePeaks: ReadonlyMap<string, number>,
  maxConnections = POSTGRES_MAX_CONNECTIONS,
): string {
  const highest = [...filePeaks.entries()]
    .sort(([fileA, peakA], [fileB, peakB]) => peakB - peakA || fileA.localeCompare(fileB))
    .slice(0, 3)
    .map(([file, peak]) => `${file}=${peak}`);
  return `PostgreSQL connections: peak ${peakTotal}/${maxConnections} max_connections; highest file peaks: ${highest.join(', ') || 'none'}`;
}

export type PostgresContainerOptions = {
  /** Keep PostgreSQL durability enabled for physical publication and replay checks. */
  durable?: boolean;
  /** Enable statement attribution only in a disposable profiling run. */
  statements?: boolean;
  /** Match the durable database capacity control without changing ordinary check sizing. */
  capacityBuffers?: boolean;
  /** Host directory bind-mounted so callers in a private network namespace can use the Unix socket. */
  socketDirectory?: string;
  /** Labels this start's container so a failed `docker run` can reap it; a fresh nonce by default. */
  nonce?: string;
  /** Retains every exact create identity for same-run terminal cleanup, including a timed-out retry. */
  attemptNonces?: Set<string>;
  /** Host lifetime label lets the physical supervisor recover an orphaned data volume. */
  runId?: string;
};

function postgresSocketMount(socketDirectory: string): string[] {
  if (!isAbsolute(socketDirectory) || /[:\n\r,\s]/.test(socketDirectory))
    throw new Error('Disposable PostgreSQL socket directory must be an absolute path');
  chmodSync(socketDirectory, 0o1777);
  return ['-v', `${socketDirectory}:/rezics-pg-socket:z`, '-e', 'PGHOST=/rezics-pg-socket'];
}

/** Official image `docker_process_sql` clears PGHOST and talks to `/var/run/postgresql`. */
export const isolatedPostgresUnixSockets = '/rezics-pg-socket,/var/run/postgresql';

export function startPostgresContainer(
  dockerCommand: DockerCommand = docker,
  options: PostgresContainerOptions = {},
): string {
  const nonce = options.nonce ?? newCompilerNonce(Number(pid));
  const durability = options.durable ? 'on' : 'off';
  const compression = process.env.REZICS_CAPACITY_WAL_COMPRESSION;
  const walSize = process.env.REZICS_CAPACITY_MAX_WAL_SIZE;
  if (compression !== undefined || walSize !== undefined) {
    if (!(options.durable && options.capacityBuffers && process.env.REZICS_CAPACITY_RUN))
      throw new Error('WAL comparison requires the durable Book capacity fixture with 256 MiB shared buffers');
    if (compression !== 'off' && compression !== 'lz4') throw new Error('Expected off or lz4 for WAL compression');
    if (walSize !== undefined && walSize !== '256MB' && walSize !== '1GB')
      throw new Error('Expected 256MB or 1GB for the Book checkpoint comparison');
  }
  const socketDirectory = options.socketDirectory;
  const socketMount = socketDirectory ? postgresSocketMount(socketDirectory) : [];
  const network = socketDirectory ? [] : dockerNetworkArgs();
  const publish = socketDirectory ? [] : postgresPublishArgs(Number(pid), network);
  const start = (attemptNonce: string): string => {
    options.attemptNonces?.add(attemptNonce);
    try {
      const volume = postgresVolumeName(pid, attemptNonce);
      const volumeArgs = [
        'volume',
        'create',
        '--label',
        `${KERNEL_CHECK_PID_LABEL}=${pid}`,
        '--label',
        `${KERNEL_CHECK_NONCE_LABEL}=${attemptNonce}`,
        ...(options.runId ? ['--label', `rezics.check.run=${options.runId}`] : []),
        volume,
      ];
      const created = dockerCommand(volumeArgs).trim();
      if (created !== volume)
        throw new Error(`Kernel PostgreSQL created unexpected volume ${JSON.stringify(created)} (expected ${volume})`);
      return dockerCommand([
        'run',
        '-d',
        '--stop-timeout',
        '2',
        '--rm',
        ...network,
        ...cgroupArgs(),
        ...(process.env.REZICS_CAPACITY_PRIMARY_CPUS
          ? ['--cpuset-cpus', process.env.REZICS_CAPACITY_PRIMARY_CPUS]
          : []),
        '--label',
        `${KERNEL_CHECK_PID_LABEL}=${pid}`,
        '--label',
        `${KERNEL_CHECK_NONCE_LABEL}=${attemptNonce}`,
        ...publish,
        // Keep PostgreSQL data on disk instead of consuming memory that the check slot admission does not reserve.
        '--mount',
        `type=volume,source=${volume},destination=/var/lib/postgresql`,
        ...socketMount,
        '-e',
        'POSTGRES_USER=rezics',
        '-e',
        'POSTGRES_PASSWORD=rezics',
        '-e',
        'POSTGRES_DB=rezics',
        POSTGRES_IMAGE,
        '-c',
        `fsync=${durability}`,
        '-c',
        `synchronous_commit=${durability}`,
        '-c',
        `full_page_writes=${durability}`,
        // Observe the whole private cluster, including relay commits. Keep
        // the extra clock reads out of the ordinary acceptance database.
        ...(options.durable && options.capacityBuffers && process.env.REZICS_CAPACITY_COSTS === '1'
          ? ['-c', 'track_wal_io_timing=on']
          : []),
        ...(options.statements
          ? [
              '-c',
              'shared_preload_libraries=pg_stat_statements',
              '-c',
              'pg_stat_statements.track=all',
              '-c',
              'pg_stat_statements.track_planning=on',
              '-c',
              'pg_stat_statements.max=16000',
              '-c',
              'track_io_timing=on',
              '-c',
              'track_functions=pl',
            ]
          : []),
        '-c',
        options.durable && options.capacityBuffers ? 'shared_buffers=256MB' : 'shared_buffers=32MB',
        '-c',
        'work_mem=8MB',
        '-c',
        `max_wal_size=${walSize ?? '256MB'}`,
        ...(compression === undefined ? [] : ['-c', `wal_compression=${compression}`]),
        // Each concurrent file opens several pools of up to ten connections; the default 100 runs out.
        '-c',
        `max_connections=${POSTGRES_MAX_CONNECTIONS}`,
        // The split Main fixture exercises the native prepared-transaction path.
        '-c',
        'max_prepared_transactions=16',
        '-c',
        'log_line_prefix=%m [%p] [%e] ',
        ...(socketDirectory ? ['-c', `unix_socket_directories=${isolatedPostgresUnixSockets}`] : []),
      ]);
    } catch (error) {
      const settlement = settleDockerAttempt(
        KERNEL_CHECK_NONCE_LABEL,
        attemptNonce,
        [
          { name: KERNEL_CHECK_PID_LABEL, value: pid },
          { name: KERNEL_CHECK_NONCE_LABEL, value: attemptNonce },
        ],
        dockerCommand,
      );
      if (settlement.status === 'unsettled')
        throw retainOriginalAndCleanupFailure(error, settlement.error, 'Kernel PostgreSQL create failed');
      reportDockerSettlement(settlement, `Kernel create nonce ${attemptNonce}`);
      throw error;
    }
  };
  return retryDockerCreateOnce(nonce, start, () => newCompilerNonce(Number(pid)));
}

export function searchCheckRunArgs(image: string, nonce: string): string[] {
  return [
    'run',
    '-d',
    ...cgroupArgs(),
    ...(process.env.REZICS_CAPACITY_PUBLISHER_CPUS
      ? ['--cpuset-cpus', process.env.REZICS_CAPACITY_PUBLISHER_CPUS]
      : []),
    '--label',
    `${KERNEL_CHECK_PID_LABEL}=${pid}`,
    '--label',
    `${KERNEL_CHECK_NONCE_LABEL}=${nonce}`,
    '-p',
    '127.0.0.1::9200',
    '--tmpfs',
    '/usr/share/opensearch/data:rw,size=1g,uid=1000,gid=1000,mode=0755',
    '-e',
    'discovery.type=single-node',
    '-e',
    subjectAutoCreateIndexSetting,
    '-e',
    'DISABLE_SECURITY_PLUGIN=true',
    '-e',
    'DISABLE_INSTALL_DEMO_CONFIG=true',
    '-e',
    'OPENSEARCH_JAVA_OPTS=-Xms512m -Xmx512m',
    image,
  ];
}

export function cleanupStale(kind: 'check' | 'derived' = 'check', dockerCommand: DockerCommand = docker): void {
  // The owner label drives both container and named-volume cleanup after its process is affirmatively gone.
  const ownerLabel = `rezics.kernel.${kind}.pid`;
  const containerOwners = dockerCommand([
    'ps',
    '-a',
    '--filter',
    `label=${ownerLabel}`,
    '--format',
    `{{.Label "${ownerLabel}"}}`,
  ])
    .split('\n')
    .map((owner) => owner.trim())
    .filter((owner) => owner.length > 0);
  const volumeOwners = dockerCommand([
    'volume',
    'ls',
    '--filter',
    `label=${ownerLabel}`,
    '--format',
    `{{.Label "${ownerLabel}"}}`,
  ])
    .split('\n')
    .map((owner) => owner.trim())
    .filter((owner) => owner.length > 0);
  for (const owner of new Set([...containerOwners, ...volumeOwners])) {
    const ownerPid = Number(owner);
    if (!/^[1-9]\d*$/.test(owner) || !Number.isSafeInteger(ownerPid))
      throw new Error(`Kernel check Docker returned an invalid owner pid: ${owner}`);
    let alive = true;
    try {
      process.kill(ownerPid, 0);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ESRCH') alive = false;
      else if (code !== 'EPERM') throw error;
    }
    if (!alive) {
      const settlement = settleDockerAttempt(ownerLabel, owner, [{ name: ownerLabel, value: owner }], dockerCommand);
      if (settlement.status === 'unsettled') throw settlement.error;
      reportDockerSettlement(settlement, `Kernel stale owner pid ${owner}`);
      rmSync(isolatedPostgresSocketDir(ownerPid), { recursive: true, force: true });
    }
  }
}

export function cleanup(
  containers: readonly string[] = [searchContainer, container],
  dockerCommand: DockerCommand = docker,
  wait = true,
  attemptNonces: ReadonlySet<string> = currentCheckNonces,
): void {
  postgresListen?.stop();
  postgresListen = undefined;
  rmSync(isolatedPostgresSocketDir(Number(pid)), { recursive: true, force: true });
  const failures: unknown[] = [];
  if (!wait) {
    for (const id of containers) {
      if (id) beginDetachedDockerRm(id, { cwd: directory, env: process.env });
    }
  } else {
    // Every production-created container has one of these exact nonces; label reconciliation also finds a container
    // whose docker run timed out before returning its ID. Direct-ID cleanup remains for isolated helper callers.
    if (attemptNonces.size === 0) {
      for (const id of containers) {
        if (!id) continue;
        const settlement = settleDockerContainerRemoval(id, dockerCommand);
        if (settlement.status === 'unsettled') failures.push(settlement.error);
        else reportDockerSettlement(settlement, `Kernel container ${id}`);
      }
    }
    for (const nonce of attemptNonces) {
      const settlement = settleDockerAttempt(
        KERNEL_CHECK_NONCE_LABEL,
        nonce,
        [
          { name: KERNEL_CHECK_PID_LABEL, value: pid },
          { name: KERNEL_CHECK_NONCE_LABEL, value: nonce },
        ],
        dockerCommand,
      );
      if (settlement.status === 'unsettled') failures.push(settlement.error);
      else reportDockerSettlement(settlement, `Kernel create nonce ${nonce}`);
    }
  }
  if (reyloDirectory) rmSync(reyloDirectory, { recursive: true, force: true });
  analysisDispose?.();
  if (failures.length) {
    const details = failures.map((error) => (error instanceof Error ? error.message : String(error)));
    throw new AggregateError(failures, `Kernel check resource settlement is unsettled: ${details.join('; ')}`);
  }
}

function fail(message: string): never {
  throw new Error(message);
}

let placing = false;

/**
 * Hands the planned files to the shared placement decision. The plan was computed here, where Git history is; the host
 * runs exactly those files. An affected selection of no tests stays here: an empty file list would be read as the
 * whole suite. Returns the remote exit code, or null when the check runs in this process.
 */
export async function placeKernelCheck(
  plan: CheckPlan,
  env: NodeJS.ProcessEnv = process.env,
  locations: { root: string; cwd: string; moduleDirectory?: string } = {
    root: resolve(directory, '../..'),
    cwd: directory,
  },
): Promise<number | null> {
  if (plan.files?.length === 0) return null;
  let estimateMs: number | undefined;
  if (plan.files !== null) {
    try {
      const latest = readLatest(timingsDirectory(locations.moduleDirectory ?? directory, env));
      const timings = plan.files.map((file) => latest[file]);
      if (timings.every((timing) => timing !== undefined && Number.isFinite(timing.wall) && timing.wall >= 0)) {
        const estimate = Math.ceil(timings.reduce((total, timing) => total + timing!.wall, 0) * 1000);
        if (Number.isSafeInteger(estimate)) estimateMs = estimate;
      }
    } catch {
      // A synthetic module tree or check host without Git metadata has no shared timing directory.
    }
  }
  const forwardedEnv: string[] = [];
  const skipCleanup = env.KERNEL_CHECK_SKIP_STALE_CLEANUP === '1';
  if (skipCleanup) forwardedEnv.push('KERNEL_CHECK_SKIP_STALE_CLEANUP=1');
  if (env.KERNEL_CHECK_DURABLE_DATABASE === '1') forwardedEnv.push('KERNEL_CHECK_DURABLE_DATABASE=1');
  if (env.KERNEL_CHECK_STATEMENTS === '1') forwardedEnv.push('KERNEL_CHECK_STATEMENTS=1');
  if (env.KERNEL_CHECK_CAPACITY_BUFFERS === '1') forwardedEnv.push('KERNEL_CHECK_CAPACITY_BUFFERS=1');
  if (env.KERNEL_CHECK_CONCURRENCY) {
    if (skipCleanup) forwardedEnv.push('env');
    forwardedEnv.push(`KERNEL_CHECK_CONCURRENCY=${env.KERNEL_CHECK_CONCURRENCY}`);
  }
  const phaseEvent = remoteCheckPhaseReporter(env);
  return runOnCheckHost(
    {
      label: 'kernel check',
      root: locations.root,
      cwd: locations.cwd,
      returns: [SCHEMA_DIAGNOSTICS],
      command: [
        ...(forwardedEnv.length ? ['env', ...forwardedEnv] : []),
        'bun',
        'scripts/check.ts',
        ...(plan.fullQuality ? ['--full-quality'] : []),
        ...(plan.testsOnly ? ['--tests-only'] : []),
        ...(plan.files ?? []),
        ...(plan.testArguments ? ['--', ...plan.testArguments] : []),
      ],
      ...(phaseEvent === undefined ? {} : { phaseEvent }),
      ...(estimateMs === undefined ? {} : { estimateMs }),
    },
    env,
  );
}

async function main(): Promise<void> {
  const { plan, announcement } = planCheck(process.argv.slice(2), directory);
  if (announcement) console.log(announcement);
  if (announcement?.startsWith('Affected mode: unverified,')) return;
  validateKernelMigrationVersions(directory, new Date());

  placing = true;
  let placed: number | null;
  try {
    placed = await placeKernelCheck(plan);
  } finally {
    placing = false;
  }
  if (placed !== null) {
    process.exitCode = placed;
    return;
  }
  const runStarted = performance.now();
  let compilerSeconds = 0;
  let qualitySeconds = 0;
  const productFailures: string[] = [];
  const extensionFailure = moduleExtensionPolicyFailure();
  if (extensionFailure) productFailures.push(extensionFailure);

  // Remote hosts are shared: only this run's explicit cleanup may remove their containers.
  if (process.env.KERNEL_CHECK_SKIP_STALE_CLEANUP !== '1' && !process.env.KERNEL_CHECK_ON_REMOTE) cleanupStale();
  const durableDatabase = process.env.KERNEL_CHECK_DURABLE_DATABASE === '1';
  let url = '';
  let env: NodeJS.ProcessEnv = process.env;
  await withCommandPhase('database-image', async () => {
    process.stdout.write(`Kernel check database owner ${ownerProcessIdentity()}\n`);
    container = startPostgresContainer(docker, {
      durable: durableDatabase,
      statements: process.env.KERNEL_CHECK_STATEMENTS === '1',
      capacityBuffers: process.env.KERNEL_CHECK_CAPACITY_BUFFERS === '1',
      attemptNonces: currentCheckNonces,
      ...(process.env.REZICS_CHECK_RUN === undefined ? {} : { runId: process.env.REZICS_CHECK_RUN }),
    });
    process.stdout.write(`Kernel check database container=${container}\n`);
    postgresListen = await resolvePostgresListenUrl(container, Number(pid));
    process.stdout.write(`Kernel check database ready: container=${container}\n`);
    if (durableDatabase) {
      const recorded = docker([
        'exec',
        container,
        'psql',
        '-XAt',
        '-U',
        'rezics',
        '-d',
        'rezics',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        "SELECT current_setting('fsync'), current_setting('synchronous_commit'), current_setting('full_page_writes')",
      ]).trim();
      if (recorded !== 'on|on|on') throw new Error(`Kernel check database durability is incomplete (${recorded})`);
      process.stdout.write('Kernel check database durability: fsync=on synchronous_commit=on full_page_writes=on\n');
    }
    url = postgresListen.url;
    if (process.env.REZICS_CAPACITY_PRIMARY_CPUS) {
      const actual = docker(['inspect', '-f', '{{.HostConfig.CpusetCpus}}', container]).trim();
      if (actual !== process.env.REZICS_CAPACITY_PRIMARY_CPUS) throw new Error('Unexpected database placement');
      console.info('Placement database ' + actual);
    }
    process.env.KERNEL_DATABASE_CONTAINER = container;
    env = { ...process.env, DATABASE_URL: url, KERNEL_DATABASE_CONTAINER: container };
  });

  // A lifetime stop can precede the remote shell's phase summary. Report actual boundaries while work runs.
  async function observeSql<T>(phase: string, work: () => T | Promise<T>): Promise<T> {
    if (!process.env.REZICS_CHECK_PHASES) return work();
    const report = (edge: 'start' | 'end') => {
      try {
        const elapsedMs = Math.round(performance.now() - runStarted);
        writeSync(2, `Kernel check SQL phase=${phase} edge=${edge} runElapsedMs=${elapsedMs}\n`);
      } catch {
        // A closed diagnostic stream cannot change the result of the phase.
      }
    };
    report('start');
    try {
      return await work();
    } finally {
      report('end');
    }
  }
  const sqlCommandPhase = <T>(phase: string, work: () => T | Promise<T>) =>
    withCommandPhase(phase, () => observeSql(phase, work));

  await sqlCommandPhase('migrations', () => {
    migrate(url);
  });
  let dumps: Record<string, string> = {};
  await sqlCommandPhase('sql-schema', async () => {
    dumps = schemaDumps(url);
    await assertSchemaConsistency(dumps);
  });

  // The host's warm analysis, shared with typecheck: an unchanged SQL file is not analysed, and the compiler and the tests
  // read every entry offline. A failed generation keeps this run's own analysis, so TypeScript reports the SQL errors.
  const analysisStarted = performance.now();
  const analysis = await sqlCommandPhase('sql-analysis', () =>
    prepareReyloAnalysisCache(env, {
      schemaDumps: () => dumps,
      phase: (name, work) => observeSql(`sql-analysis-${name}`, work),
    }),
  );
  analysisDispose = analysis.dispose;
  let reyloConfig: string;
  if (analysis.available) {
    reyloConfig = analysis.environment.REYLO_CONFIG!;
    process.stdout.write(
      `Kernel SQL analysis cache: analyzed ${analysis.analyzedFiles} of ${analysis.totalFiles} files, ${analysis.writtenEntries} statement entries written in ${seconds(analysisStarted)}s.\n`,
    );
  } else {
    // The copies share the template's schema and object ids, so one analysis holds for all of them.
    await psql(`CREATE DATABASE ${ANALYSIS_DATABASE} TEMPLATE rezics`);
    const temporaryRoot = resolve(directory, '.temp');
    mkdirSync(temporaryRoot, { recursive: true });
    reyloDirectory = mkdtempSync(resolve(temporaryRoot, 'reylo-'));
    reyloConfig = writeReyloProject(reyloDirectory, url.replace(/\/rezics(?=\?)/, `/${ANALYSIS_DATABASE}`));
    process.stdout.write(`Kernel SQL analysis cache unavailable; analysing every statement in this run.\n`);
  }
  const analysisEnvironment: NodeJS.ProcessEnv = { ...env, REYLO_CONFIG: reyloConfig };
  const compilerConfig = reyloConfig;
  const compilerEntriesBefore = reyloEntryCount(compilerConfig);

  const checker = resolve(directory, '../../node_modules/.bin/bun');
  const oxfmt = resolve(directory, '../../node_modules/.bin/oxfmt');
  let searchUrl: string | undefined;
  const ownedFiles =
    plan.files === null || plan.fullQuality
      ? null
      : diagnosticFiles(plan.files, directory, process.env.KERNEL_CHECK_AFFECTED || null);

  await runKernelCheckStages({
    plan,
    environment: analysisEnvironment,
    reyloConfig,
    ownedFiles,
    programs: { checker, lintProgram: process.execPath, formatProgram: oxfmt },
    captureCommand: capture,
    productFailures,
    aroundCompiler: async (work) => {
      const started = performance.now();
      try {
        return await withCommandPhase('compiler', work);
      } finally {
        compilerSeconds += seconds(started);
      }
    },
    onQualitySeconds: (value) => {
      qualitySeconds += value;
    },
    afterQuality: async () => {
      searchUrl =
        (await runChecksThenStartSearch(
          planNeedsSearch(plan, directory),
          () => undefined,
          async () =>
            withCommandPhase('database-image', async () => {
              const searchImage = buildSearchImage();
              const searchNonce = newCompilerNonce(Number(pid));
              currentCheckNonces.add(searchNonce);
              try {
                searchContainer = docker(searchCheckRunArgs(searchImage, searchNonce));
              } catch (error) {
                const settlement = settleDockerAttempt(
                  KERNEL_CHECK_NONCE_LABEL,
                  searchNonce,
                  [
                    { name: KERNEL_CHECK_PID_LABEL, value: pid },
                    { name: KERNEL_CHECK_NONCE_LABEL, value: searchNonce },
                  ],
                  docker,
                );
                if (settlement.status === 'unsettled')
                  throw retainOriginalAndCleanupFailure(error, settlement.error, 'Kernel search create failed');
                reportDockerSettlement(settlement, `Kernel search create nonce ${searchNonce}`);
                throw error;
              }
              if (process.env.REZICS_CAPACITY_PUBLISHER_CPUS) {
                const expected = process.env.REZICS_CAPACITY_PUBLISHER_CPUS;
                const actual = docker(['inspect', '-f', '{{.HostConfig.CpusetCpus}}', searchContainer]).trim();
                if (actual !== expected) throw new Error('Unexpected search placement');
                analysisEnvironment.REZICS_CAPACITY_SEARCH_CONTAINER = searchContainer;
                console.info('Placement search ' + actual);
              }
              const searchPortOutput = docker(['port', searchContainer, '9200/tcp']);
              const searchPortMatch = searchPortOutput.match(/127\.0\.0\.1:(\d+)/);
              if (!searchPortMatch?.[1]) fail(`Could not determine the test search port: ${searchPortOutput}`);
              const started = `http://127.0.0.1:${searchPortMatch[1]}`;
              await waitForSearch(started, searchContainer);
              return started;
            }),
        )) ?? undefined;
    },
    runTests: async (testFiles) => {
      const nativeClone = analysis.available
        ? (await import('../../auth/scripts/dev-stack-native.ts')).developmentNativeClones(analysis, dumps)
        : undefined;
      const progressSource = kernelFileProgressSource(process.env.REZICS_CHECK_RUN);
      const samplerClient = new Client({
        connectionString: url.replace(/\/rezics(?=\?)/, '/postgres'),
        application_name: 'kernel-check-connection-sampler',
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      });
      let samplerConnected = false;
      try {
        await samplerClient.connect();
        samplerConnected = true;
      } catch (error) {
        process.stderr.write(
          `PostgreSQL connection sampling is unavailable: ${error instanceof Error ? error.message : String(error)}\n`,
        );
      }
      const sampler = createPostgresConnectionSampler(async (sql) => {
        if (!samplerConnected) return [];
        const result = await samplerClient.query(sql);
        return result.rows as PostgresActivityRow[];
      });
      const filePeaks = new Map<string, number>();
      sampler.start();
      let failedFiles: string[] = [];
      const outputByFile = new Map<string, string>();
      const testStarted = performance.now();
      try {
        const result = await runLaneSuite({
          service: 'kernel',
          directory,
          files: testFiles,
          ...(plan.testArguments ? { testArguments: plan.testArguments } : {}),
          partial: plan.files !== null,
          runTiming: (): CheckRunTiming => {
            const testSeconds = seconds(testStarted);
            const totalSeconds = seconds(runStarted);
            return {
              compilerSeconds,
              qualitySeconds,
              testSeconds,
              totalSeconds,
              otherSeconds: Math.max(
                0,
                Math.round((totalSeconds - compilerSeconds - qualitySeconds - testSeconds) * 1000) / 1000,
              ),
              analysisEntries: {
                compilerBefore: compilerEntriesBefore,
                compilerAfter: reyloEntryCount(compilerConfig),
                sharedAfter: reyloEntryCount(reyloConfig),
              },
            };
          },
          onRunTiming: (timing) => {
            process.stdout.write(
              `Kernel check phases: compiler=${timing.compilerSeconds}s quality=${timing.qualitySeconds}s tests=${timing.testSeconds}s other=${timing.otherSeconds}s total=${timing.totalSeconds}s\n`,
            );
            process.stdout.write(
              `Reylo analysis entries: compiler=${timing.analysisEntries.compilerBefore}->${timing.analysisEntries.compilerAfter}; shared-test-project=${timing.analysisEntries.sharedAfter}\n`,
            );
          },
          createDatabase: (database) => psql(`CREATE DATABASE ${database} TEMPLATE rezics`),
          dropDatabase: (database) => psql(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`),
          environment: (database) => ({
            ...fileEnvironment(analysisEnvironment, { url, database, ...(searchUrl ? { searchUrl } : {}), reyloConfig }),
            ...nativeClone?.(database),
          }),
          onFileComplete: (outcome, timing, retry) => {
            const peak = sampler.peakFor(outcome.database);
            if (retry !== 'complete') {
              if (outcome.error) outputByFile.set(outcome.file, outcome.error.message);
              else outputByFile.delete(outcome.file);
              timing.peakConnections = peak;
              filePeaks.set(outcome.file, peak);
              const testCases = timing.tests.reduce((total, test) => total + test.time, 0);
              process.stdout.write(
                `Kernel file phases: ${outcome.file} clone=${timing.create}s module-load=${timing.moduleLoad === undefined ? 'unmeasured' : `${timing.moduleLoad}s`} outside-tests=${timing.outsideTests}s test-cases=${Math.round(testCases * 1000) / 1000}s process=${timing.wall}s drop=${timing.drop}s fixture-phases=${timing.fixturePhases === undefined ? 'unmeasured' : JSON.stringify(timing.fixturePhases)}\n`,
              );
              process.stdout.write(
                `${formatFileConnectionResult(outcome.file, outcome.error ? 'FAIL' : 'PASS', peak)}\n`,
              );
            }
            const progress = {
              ...progressSource(outcome.file),
              file: outcome.file,
              attempt: retry === 'complete' ? 2 : 1,
              result: retry === 'pending' ? 'retry-pending' : outcome.error ? 'failed' : 'passed',
              seconds: timing.wall,
              peakConnections: peak,
            };
            process.stdout.write(`[kernel-file] ${JSON.stringify(progress)}\n`);
          },
        });
        failedFiles = result.failed;
        failedFileOutputs = failedFiles.flatMap((file) => {
          const output = outputByFile.get(file);
          return output === undefined ? [] : [output];
        });
      } finally {
        await sampler.stop();
        if (samplerConnected) await samplerClient.end().catch(() => undefined);
        process.stdout.write(`${formatConnectionRunSummary(sampler.peakTotal(), filePeaks)}\n`);
      }
      process.stderr.write(`Reylo analyses written: ${reyloEntryCount(reyloConfig)}\n`);
      return failedFiles;
    },
  });
}

if (import.meta.main) {
  currentCheckNonces = new Set();
  // While the shared placement has the run, it forwards the signal and releases the host slot. A local run removes
  // the containers this process started.
  process.on('SIGINT', () => {
    if (placing) return;
    cleanup([searchContainer, container], docker, false);
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    if (placing) return;
    cleanup([searchContainer, container], docker, false);
    process.exit(143);
  });

  let original: unknown;
  try {
    await main();
  } catch (error) {
    original = error;
    process.exitCode = reportCheckFailure(container, failedFileOutputs);
    console.error(error);
  } finally {
    try {
      await withCommandPhase('cleanup', () => cleanup());
    } catch (cleanupError) {
      const combined = retainOriginalAndCleanupFailure(
        original ?? cleanupError,
        cleanupError,
        original ? 'Kernel check failed' : 'Kernel check cleanup failed',
      );
      if (original) console.error(combined);
      else throw combined;
    }
  }
}
