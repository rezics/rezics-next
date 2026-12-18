import { defaultPolicy, type ControlPolicy } from './policy.ts';
import { closeSync, openSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { TrainResolver, TrainResolverInfrastructureError, type TrainConflict } from './train-resolver.ts';
import { policyOwnerConflictGit } from './owner-conflict.ts';
import { groupMembers, processIdentity, sameProcess, type ProcessIdentity } from './process.ts';
import { authenticatedManager } from './priority-authority.ts';
import { CONTINUATION_DIRECTORY } from './continuation.ts';
import { createHash, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { Database } from 'bun:sqlite';
import defaults from '../defaults.json';
import {
  controlPlaneReleaseBrief,
  isProtectedRiskPath,
  matchesPath,
  parseBrief,
  protectedRiskAreasForBrief,
  readRiskOwnership,
} from './briefs.ts';
import { selectAffectedChecks } from './check-plan.ts';
import { StaleAttemptError } from './contracts.ts';
import type {
  AttemptFence,
  ControlPlaneBatchManifest,
  ControlPlaneBatchRefContinuation,
  ControlPlaneBatchResult,
  ControlPlaneBatchDisposition,
  ControlPlaneBatchSupersession,
  ControlPlaneBatchSupersessionResult,
  ControlPlaneBatchSource,
  ControlPlaneScopeApprovalReceipt,
  ControlPlaneBatchDevHandoff,
  ControlPlaneBatchDevHandoffRequest,
  AttemptRef,
  DevLandingTranspileHandoff,
  GateOutcome,
  GateOutcomeSink,
  GateStage,
  LandingRequest,
  RebaseConflictContext,
} from './contracts.ts';
import { ensureGateOutcomeRefusal } from './guards.ts';
import { recordFlow } from './flow.ts';
import {
  LandingTranspileInterruptedError,
  transpileLandingCandidate,
  type LandingTranspileResult,
} from './landing-transpile.ts';
import {
  LandingArchitectureInterruptedError,
  architectureDiagnosticFile,
  auditLandingArchitecture,
  checkLandingArchitectureCandidate,
  landableArchitectureViolation,
  type LandingArchitectureResult,
} from './landing-architecture.ts';
import {
  commitPublishedOn,
  hasOpenArchitectureViolations,
  recordArchitectureViolations,
  settleArchitectureObservations,
  storeArchitectureObservation,
  type ArchitectureViolation,
} from './architecture-repair.ts';
import { regenerateLandingSchema, SCHEMA_MIGRATION_PATHS, type LandingSchemaResult } from './landing-schema.ts';
import {
  importLandingKernelCandidate,
  KERNEL_SRC_PATHS,
  type LandingKernelImportResult,
} from './landing-kernel-import.ts';
import { openDb } from './db.ts';
import { SqliteManagerInbox } from './inbox.ts';
import { SqliteLandingQueue, type LandingEntry } from './land.ts';
import {
  TrainQueue,
  taskIntegrationTarget,
  type BatchLandingResult,
  type DevResolutionHandoff,
  type TrainQueueOptions,
} from './train-queue.ts';
import { acquireDirectoryLease, LeaseHeldError } from './lease.ts';
import type { IntegrationTarget, Task, Tokens } from './types.ts';
import { WorkerStore } from './store.ts';
import { assertManagerLandingEvidence } from './manager-landing.ts';
import {
  WorkspaceController,
  isAncestor as workspaceAncestor,
  taskCommits,
  taskChangedPaths,
  workspaceCommits,
} from './workspace.ts';
import {
  changedFiles,
  diffLineCount,
  firstFailure,
  gateRunner,
  gateEnvironment,
  policyGit,
  gitOutputError,
  processGroupRunner,
  nonGeneratedFiles,
  outsideScope,
  type GateResult,
  type GateRunner,
} from './merge.ts';
import { canonicalConflictPaths, makeRebaseConflictContext } from './conflict-progress.ts';
import { renameSync } from 'node:fs';

import type { AffectedTestCheck, AffectedTestResult } from './types.ts';
import { siblingTestCommand, siblingTestFiles } from './affected-tests.ts';
import { installShared } from './shared-dependencies.ts';
import {
  checkTransportFailed,
  failingTestFiles,
  runAffectedTest,
  runIntegrationChecks,
  settleOwnedCommands,
} from './train-checks.ts';
import {
  classifyCandidateDelta,
  derivedForPath,
  ensureDerivedDependencies,
  planCandidateConflicts,
  resolveCandidateTextConflict,
  type DerivedFile,
} from './candidate.ts';
import {
  assertControlPlaneMember,
  controlPlaneBatchId,
  controlPlaneScopeApproval,
  parseControlPlaneBatchManifest,
  parseControlPlaneBatchRefContinuation,
} from './control-plane-batch.ts';
import { planControlPlaneChecks, type ControlPlaneCheckPlan } from './control-plane-check-plan.ts';
import { openTrainWorkspace, type TrainWorkspace, type TrainWorkspaceProfile } from './train-workspace.ts';

export { captureTrainWorktreeRemoval } from './train-workspace.ts';

export type { DerivedFile } from './candidate.ts';
export { failingTestFiles, runAffectedTest, runIntegrationChecks };
export type IntegrationCheck = { paths: string[]; command: string[] };
const defaultDerivedFiles = defaults.derivedFiles as DerivedFile[];
const defaultJsonMessageConflicts = defaults.jsonMessageConflicts as string[];

/** Select the integration checks that the landing path matcher will run for these changed files. */
export function integrationChecksForFiles(
  changed: readonly string[],
  checks: readonly IntegrationCheck[],
  policy = defaultPolicy.brief,
): IntegrationCheck[] {
  return selectAffectedChecks(changed, checks, policy);
}

export function rootTypecheckCommand(changed: readonly string[]): string[] {
  return ['env', `TYPECHECK_CHANGED=${changed.join('\n')}`, 'bun', 'scripts/typecheck.ts'];
}

function isRootTypecheckCommand(command: readonly string[]): boolean {
  return command.some((part) => part.includes('scripts/typecheck.ts'));
}

/** Select the policy boot command when any changed path matches its trigger patterns. */
export function landingBootCommand(
  changed: readonly string[],
  boot: IntegrationCheck | undefined,
  policy = defaultPolicy.brief,
): string[] | undefined {
  if (!boot?.command.length || !boot.paths.length) return undefined;
  if (!changed.some((path) => matchesPath(path, boot.paths, policy))) return undefined;
  return [...boot.command];
}

function compilerInfrastructureFailure(output: string, timedOut: boolean): boolean {
  return (
    timedOut ||
    checkTransportFailed(output) ||
    /(?:docker|database).*(?:failed|unavailable|timed out)|ETIMEDOUT|out of memory|spawn .*?(?:ENOENT|EACCES)/i.test(
      output,
    )
  );
}

const prelandingTypecheckSkip =
  'Prelanding typecheck skipped (devPrelandingTypecheck off); dev is verified after the merge';
const prelandingTypecheckInfrastructure =
  'Root typecheck classified as infrastructure result; landing proceeds and the independent verifier will check after integration.';

function sqlDeclarationCascadeInfrastructureFailure(output: string, root: string, changed: readonly string[]): boolean {
  const repoPath = (file: string) => relative(root, resolve(root, file)).replace(/\\/g, '/');
  const changedPaths = new Set(changed.map(repoPath));
  const lines = output.split(/\r?\n/);
  const missingSqlDiagnostics: number[] = [];
  const cascades: { line: number; file: string }[] = [];
  for (const [index, line] of lines.entries()) {
    const missingSql = line.match(
      /^(.+?)\(\d+,\d+\): error TS2307: Cannot find module ['"](\.\/[^'"]+\.sql)['"] or its corresponding type declarations\./,
    );
    if (missingSql) {
      const source = repoPath(missingSql[1]!);
      const module = resolve(root, dirname(source), missingSql[2]!);
      if (!changedPaths.has(source) && existsSync(module)) missingSqlDiagnostics.push(index);
    }
    const cascade = line.match(/^(.+?)\(\d+,\d+\): error TS(?:18046|7006):/);
    if (cascade) cascades.push({ line: index, file: repoPath(cascade[1]!) });
  }
  if (!missingSqlDiagnostics.length) return false;
  const firstMissingSql = Math.min(...missingSqlDiagnostics);
  const followingCascades = cascades.filter((cascade) => cascade.line > firstMissingSql);
  const unchangedCascades = followingCascades.filter((cascade) => !changedPaths.has(cascade.file)).length;
  return unchangedCascades >= 2 && unchangedCascades > followingCascades.length / 2;
}

function compilerOutputMatchesPath(output: string, root: string, file: string): boolean {
  if (output.includes(file) || output.includes(join(root, file))) return true;
  const absolute = resolve(root, file);
  let directory = dirname(absolute);
  while (directory.startsWith(`${root}/`) && directory !== root) {
    if (existsSync(join(directory, 'package.json'))) {
      const workspacePath = relative(directory, absolute).replace(/\\/g, '/');
      return output.includes(workspacePath);
    }
    directory = dirname(directory);
  }
  return false;
}

/** Keep control-plane train fixtures hermetic even if package defaults name real workspace checks. */
export function landingAffectedChecks(
  changed: readonly string[],
  _workspace: boolean,
  explicit: readonly AffectedTestCheck[] | undefined,
  policy = defaultPolicy.brief,
): AffectedTestCheck[] {
  const testDefaults = process.env.REZICS_GOAL_TEST_ENVIRONMENT === '1';
  const checks = [...(explicit ?? (testDefaults ? [] : defaults.affectedTests))];
  return selectAffectedChecks(changed, checks, policy);
}
/** A landing may change only files the formatter does not handle, such as SQL; that is not a formatter failure. */
export const FORMAT_FLAGS = ['--no-error-on-unmatched-pattern'];

export type CandidateGitResult = {
  status: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  error?: Error;
};

export type CandidateGitRunner = (cwd: string, args: readonly string[]) => CandidateGitResult | undefined;

function candidateGit(
  cwd: string,
  args: string[],
  run?: CandidateGitRunner,
  policy = defaultPolicy.integration,
): CandidateGitResult {
  try {
    const injected = run?.(cwd, args);
    if (injected) return injected;
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: policy.candidateGitBufferBytes });
    return {
      status: result.status,
      signal: result.signal,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      ...(result.error ? { error: result.error } : {}),
    };
  } catch (error) {
    return {
      status: null,
      signal: null,
      stdout: '',
      stderr: '',
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

function candidateGitDetails(result: CandidateGitResult, policy = defaultPolicy.integration): string {
  const detail = (value: string) =>
    JSON.stringify(value.replace(/[\r\n\t]+/g, ' ').slice(0, policy.candidateDetailCharacters));
  return [
    `exit=${result.status === null ? 'null' : result.status}`,
    `signal=${result.signal ?? 'none'}`,
    ...(result.error ? [`error=${detail(result.error.message)}`] : []),
    ...(result.stdout ? [`stdout=${detail(result.stdout)}`] : []),
    ...(result.stderr ? [`stderr=${detail(result.stderr)}`] : []),
  ].join(' ');
}

function nulPaths(result: CandidateGitResult): string[] {
  return result.stdout.split('\0').filter(Boolean);
}

function boundedPaths(paths: readonly string[], policy = defaultPolicy.integration): string {
  const exact = paths.slice(0, policy.candidatePaths).map((path) => JSON.stringify(path));
  return `[${exact.join(', ')}]${paths.length > exact.length ? ` (${paths.length - exact.length} more omitted)` : ''}`;
}

/** Record a content-safe diff report before refusing and removing a candidate worktree. */
function candidateIntegrityEvidence(
  cwd: string,
  expected: string,
  phase: string,
  logPath: string,
  observedHead: string,
  quiet: CandidateGitResult,
  run?: CandidateGitRunner,
  policy = defaultPolicy.integration,
): void {
  const stagedResult = candidateGit(cwd, ['diff', '--cached', '--name-only', '-z', 'HEAD', '--'], run, policy);
  const unstagedResult = candidateGit(cwd, ['diff', '--name-only', '-z', '--'], run, policy);
  const trackedResult = candidateGit(cwd, ['diff', '--name-only', '-z', expected, '--'], run, policy);
  const headResult =
    observedHead === expected
      ? undefined
      : candidateGit(cwd, ['diff', '--name-only', '-z', expected, observedHead, '--'], run, policy);
  const staged = nulPaths(stagedResult);
  const unstaged = nulPaths(unstagedResult);
  const tracked = nulPaths(trackedResult);
  const committed = headResult ? nulPaths(headResult) : [];
  const report = [
    `Candidate integrity evidence phase=${phase}`,
    `expected HEAD=${expected}`,
    `observed HEAD=${observedHead}`,
    `git diff --quiet HEAD --: ${candidateGitDetails(quiet, policy)}`,
    `tracked paths vs expected HEAD: ${boundedPaths(tracked, policy)}`,
    `staged paths vs observed HEAD: ${boundedPaths(staged, policy)}`,
    `unstaged paths: ${boundedPaths(unstaged, policy)}`,
    `committed paths vs expected HEAD: ${boundedPaths(committed, policy)}`,
    [
      'path-query exits:',
      `tracked=${candidateGitDetails(trackedResult, policy)};`,
      `staged=${candidateGitDetails(stagedResult, policy)};`,
      `unstaged=${candidateGitDetails(unstagedResult, policy)}`,
      ...(headResult ? [`; committed=${candidateGitDetails(headResult, policy)}`] : []),
    ].join(' '),
  ];
  const stat = candidateGit(cwd, ['diff', '--stat', '--no-ext-diff', expected, '--'], run, policy);
  report.push(
    `safe diff stat: ${stat.status === 0 ? stat.stdout.trim().slice(0, policy.candidateStatCharacters) || '(empty)' : candidateGitDetails(stat, policy)}`,
  );
  if (tracked.length <= policy.candidatePaths && tracked.length) {
    const patch = candidateGit(
      cwd,
      ['diff', '--no-ext-diff', '--no-color', '--unified=0', expected, '--', ...tracked],
      run,
      policy,
    );
    if (patch.status === 0) {
      const redacted = patch.stdout
        .split(/\r?\n/)
        .map((line) =>
          (line.startsWith('+') && !line.startsWith('+++ ')) || (line.startsWith('-') && !line.startsWith('--- '))
            ? `${line[0]}[content redacted]`
            : line,
        )
        .slice(0, policy.candidatePatchLines)
        .join('\n')
        .slice(0, policy.candidatePatchCharacters);
      report.push(`safe patch (changed line contents redacted):\n${redacted || '(empty)'}`);
    } else report.push(`safe patch unavailable: ${candidateGitDetails(patch, policy)}`);
  } else
    report.push(
      `safe patch omitted: ${tracked.length > policy.candidatePaths ? 'path bound exceeded' : 'no tracked paths were returned'}`,
    );
  appendFileSync(logPath, `${report.join('\n')}\n`);
}

/** A candidate must still be the checked commit and have no tracked working-tree changes after each check. */
export function assertCandidateIntegrity(
  cwd: string,
  expected: string,
  phase: string,
  logPath: string,
  run?: CandidateGitRunner,
  policy = defaultPolicy.integration,
): void {
  const head = candidateGit(cwd, ['rev-parse', 'HEAD'], run, policy);
  const observedHead = head.status === 0 ? head.stdout.trim() : '(unavailable)';
  const quiet = candidateGit(cwd, ['diff', '--quiet', 'HEAD', '--'], run, policy);
  if (head.status === 0 && observedHead === expected && quiet.status === 0 && !quiet.error && !quiet.signal) {
    appendFileSync(logPath, `Candidate integrity verified phase=${phase} HEAD=${expected}\n`);
    return;
  }

  candidateIntegrityEvidence(cwd, expected, phase, logPath, observedHead, quiet, run, policy);
  if (head.status !== 0 || head.error || head.signal)
    throw new Error(
      `Candidate Git infrastructure failure phase=${phase}: git rev-parse HEAD ${candidateGitDetails(head, policy)}; expected HEAD=${expected}; evidence recorded before candidate cleanup`,
    );
  if (observedHead !== expected)
    throw new Error(
      `Candidate integrity violation phase=${phase}: HEAD changed from ${expected} to ${observedHead}; evidence recorded before candidate cleanup`,
    );
  if (quiet.status === 1 && !quiet.error && !quiet.signal)
    throw new Error(
      `Candidate integrity violation phase=${phase}: tracked working-tree changes detected (git diff --quiet HEAD -- exited 1); evidence recorded before candidate cleanup`,
    );
  throw new Error(
    `Candidate Git infrastructure failure phase=${phase}: git diff --quiet HEAD -- ${candidateGitDetails(quiet, policy)}; expected HEAD=${expected}; evidence recorded before candidate cleanup`,
  );
}

// While dev already fails a check, a branch is still refused for error lines that dev does not have. Source
// positions, durations and TypeScript's elided member counts are dropped so that a moved line, a slower run or a grown
// type compares equal; repeats count.
export function newErrorLines(output: string, baseline: string): string[] {
  const errors = (text: string) =>
    text
      .replace(/\x1b\[[0-9;]*m/g, '')
      .split(/\r?\n/)
      .filter((line) => /\berror\b/i.test(line))
      .map((line) =>
        line
          .replace(/\(\d+,\s*\d+\)|:\d+:\d+\b/g, '')
          .replace(/\b\d+(?:\.\d+)?\s*m?s\b/g, '')
          // TypeScript elides long types as '... N more ...'; a branch that grows the type keeps the same error.
          .replace(/\.\.\. \d+ more \.\.\./g, '... more ...')
          .trim(),
      );
  const remaining = new Map<string, number>();
  for (const line of errors(baseline)) remaining.set(line, (remaining.get(line) ?? 0) + 1);
  const added: string[] = [];
  for (const line of errors(output)) {
    const count = remaining.get(line) ?? 0;
    if (count) remaining.set(line, count - 1);
    else added.push(line);
  }
  return added;
}

function markdownUnionFiles(logPath: string): string[] {
  if (!existsSync(logPath)) return [];
  return [
    ...new Set(
      readFileSync(logPath, 'utf8')
        .split(/\r?\n/)
        .flatMap(
          (line) =>
            line.match(/^Rebase resolved mechanical conflicts: .*; Markdown union: (.+)$/)?.[1]?.split(', ') ?? [],
        ),
    ),
  ];
}

function mergeGit(cwd: string, args: string[], policy = defaultPolicy.merge) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: policy.commandTimeoutMs,
    maxBuffer: policy.gitBufferBytes,
  });
  const overflow = gitOutputError(result, policy.gitBufferBytes);
  if (overflow) throw overflow;
  return result;
}

function changedWorkingFiles(cwd: string, policy = defaultPolicy.merge): string[] {
  const tracked = mergeGit(cwd, ['diff', '--name-only', '-z', 'HEAD', '--'], policy);
  const untracked = mergeGit(cwd, ['ls-files', '--others', '--exclude-standard', '-z'], policy);
  if (tracked.status !== 0 || untracked.status !== 0) throw new Error('Cannot read generated file changes');
  return [...new Set([...tracked.stdout.split('\0'), ...untracked.stdout.split('\0')].filter(Boolean))];
}

function landingWorkingFiles(cwd: string, declaredPaths: readonly string[], policy = defaultPolicy.merge): string[] {
  const changed = changedWorkingFiles(cwd, policy);
  if (!declaredPaths.length) return changed;
  const ignoredDeclared = mergeGit(
    cwd,
    ['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...declaredPaths],
    policy,
  );
  if (ignoredDeclared.error || ignoredDeclared.status !== 0)
    throw new Error(
      ignoredDeclared.stderr?.trim() || ignoredDeclared.error?.message || 'Cannot inspect declared ignored paths',
    );
  return [...new Set([...changed, ...ignoredDeclared.stdout.split('\0').filter(Boolean)])];
}

/** Refresh promotion outputs on a dev landing when its source changes require them. */
function regenerateLandingDerivedFiles(
  cwd: string,
  base: string,
  files: readonly DerivedFile[],
  logPath: string,
  policy = defaultPolicy.brief,
  mergePolicy = defaultPolicy.merge,
): void {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, mergePolicy);
  const changedSources = changedPathsBetween(cwd, base, git(cwd, 'rev-parse', 'HEAD'), mergePolicy);
  const triggered = files.filter(
    (file) =>
      file.stage === 'promotion' &&
      file.inputs?.length &&
      changedSources.some((path) => matchesPath(path, file.inputs!, policy)),
  );
  if (!triggered.length) return;

  const commands = new Map<string, string[]>();
  for (const file of triggered) commands.set(JSON.stringify(file.command), file.command);
  ensureDerivedDependencies(cwd, logPath, commands.values());
  for (const command of commands.values()) {
    const result = spawnSync(command[0]!, command.slice(1), { cwd, encoding: 'utf8' });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    appendFileSync(logPath, `$ ${command.join(' ')} (cwd: ${cwd})\n${output}`);
    if (result.status !== 0)
      throw new Error(`Failed to regenerate derived files: ${output || result.error?.message || 'command failed'}`);
  }

  const changed = changedWorkingFiles(cwd, mergePolicy);
  const outside = changed.filter((path) => !files.some((file) => matchesPath(path, [file.path], policy)));
  if (outside.length) throw new Error(`Derived generator changed non-derived files: ${outside.join(', ')}`);
  if (!changed.length) {
    appendFileSync(logPath, 'Derived outputs already match the dev landing; no regeneration commit added\n');
    return;
  }
  stagePaths(cwd, changed, mergePolicy);
  git(cwd, 'commit', '--amend', '--no-edit');
}

/** A path gone from both the index and the worktree is an already staged deletion, and naming it fails `git add`. */
export function stagePaths(
  cwd: string,
  paths: Iterable<string>,
  policy = defaultPolicy.merge,
  declaredPaths: readonly string[] = [],
  briefPolicy = defaultPolicy.brief,
): string[] {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, policy);
  const all = [...paths];
  if (!all.length) return [];
  const indexed = new Set(git(cwd, 'ls-files', '-z', '--', ...all).split('\0'));
  const trackedAtHead = new Set(git(cwd, 'ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', ...all).split('\0'));
  const present: string[] = [];
  const force: string[] = [];
  const dropped: string[] = [];
  for (const path of all) {
    if (!indexed.has(path) && !existsSync(join(cwd, path))) continue;
    if (!trackedAtHead.has(path)) {
      const ignored = mergeGit(cwd, ['check-ignore', '--no-index', '--quiet', '--', path], policy);
      if (ignored.error || ignored.status === null || ignored.status > 1)
        throw new Error(ignored.stderr?.trim() || ignored.error?.message || `Cannot inspect ignored path ${path}`);
      if (ignored.status === 0) {
        if (matchesPath(path, declaredPaths, briefPolicy)) force.push(path);
        else {
          if (indexed.has(path)) git(cwd, 'reset', '--quiet', 'HEAD', '--', path);
          dropped.push(path);
        }
        continue;
      }
    }
    present.push(path);
  }
  if (present.length) git(cwd, 'add', '-A', '--', ...present);
  if (force.length) git(cwd, 'add', '-f', '-A', '--', ...force);
  return dropped;
}

function unmergedFiles(cwd: string, policy = defaultPolicy.merge): string[] {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, policy);
  return git(cwd, 'diff', '--name-only', '--diff-filter=U', '-z').split('\0').filter(Boolean);
}

type FrozenTaskRecord = { frozenFiles?: { path: string; hash: string }[] };
function frozenFilesForTask(stateDirectory: string, taskId: string): { path: string; hash: string }[] {
  const path = join(stateDirectory, 'goal.sqlite');
  if (!existsSync(path)) return [];
  const db = new Database(path, { readonly: true, strict: true });
  try {
    const row = db.query('SELECT body FROM worker_tasks WHERE id=?').get(taskId) as { body: string } | null;
    return row ? ((JSON.parse(row.body) as FrozenTaskRecord).frozenFiles ?? []) : [];
  } finally {
    db.close();
  }
}

function localBranchSettings(mainCheckout: string): { stabilizeBranch?: string; supermanager?: string } {
  const file = process.env.GOAL_LOCAL_CONFIG
    ? resolve(process.env.GOAL_LOCAL_CONFIG)
    : join(mainCheckout, '.temp/goal/local.json');
  if (!existsSync(file)) return {};
  try {
    const local = JSON.parse(readFileSync(file, 'utf8')) as {
      stabilizeBranch?: unknown;
      integration?: { supermanager?: unknown };
    };
    const stabilizeBranch = typeof local.stabilizeBranch === 'string' ? local.stabilizeBranch.trim() : '';
    const supermanager =
      typeof local.integration?.supermanager === 'string' ? local.integration.supermanager.trim() : '';
    return {
      ...(stabilizeBranch ? { stabilizeBranch } : {}),
      ...(supermanager ? { supermanager } : {}),
    };
  } catch {
    return {};
  }
}

const CONTROL_PLANE_PATH = 'tools/goal/';
// A train worktree lies outside the main checkout with nothing installed: the first control-plane landing on main
// failed its typecheck with exit 127. The root tests' preloads need the root packages, Bun check needs tools/goal's own.
export function controlPlaneChecks(
  policy = defaultPolicy.controlPlane,
  plan?: ControlPlaneCheckPlan,
): readonly (readonly string[])[] {
  const checks: string[][] = [
    ['bun', 'install', '--frozen-lockfile'],
    ['bun', 'install', '--frozen-lockfile', '--cwd', 'tools/goal'],
    ['bun', 'run', '--cwd', 'tools/goal', 'typecheck'],
  ];
  if (!plan || plan.scope === 'all') {
    // Preserve the public synthetic default; live releases pass their captured candidate plan below.
    checks.push([
      'bun',
      'test',
      '--timeout',
      String(policy.testTimeoutMs),
      'tools/goal/src',
      ...(plan?.tests.filter((path) => !path.startsWith('tools/goal/src/')) ?? []),
    ]);
  } else if (plan.scope === 'affected' && plan.tests.length) {
    checks.push(['bun', 'test', '--timeout', String(policy.testTimeoutMs), ...plan.tests]);
  }
  for (const entrypoint of plan?.entrypoints ?? []) checks.push(['bun', entrypoint, '--help']);
  return checks;
}
/** Defaults for synthetic callers; the production train creates commands from its startup policy. */
export const CONTROL_PLANE_CHECKS = controlPlaneChecks();
const LAUNCH_SMOKE_PATHS = defaults.launchSmokePaths as string[];
export function launchSmokeRequired(changed: readonly string[], policy = defaultPolicy.brief): boolean {
  return changed.some((path) => matchesPath(path, LAUNCH_SMOKE_PATHS, policy));
}

type ControlPlaneReleaseSnapshot = {
  mainBranch: string;
  mainHead: string;
  stabilizeBranch: string;
  stabilizeHead?: string;
  devBranch: string;
  devHead: string;
};

type ControlPlaneReleaseRecord = {
  version: 1;
  taskId: string;
  attempt: number;
  mainBranch: string;
  mainCommit: string;
  mainExpected: string;
  source?: { branch: string; commit: string };
  devBranch: string;
  devScriptTree: string;
  devCommit: string;
  stabilizeBranch: string;
  stabilizeExpected?: string;
  stabilizeCommit?: string;
  lifecycleEvidence: string;
  compatibilityCommand: string[];
  recordedAt: string;
  batchId?: string;
  scopeApprovals?: Record<string, string | null>;
  members?: {
    entryId: number;
    request: LandingRequest;
    outcome: GateOutcome;
    disposition: ControlPlaneBatchDisposition;
  }[];
};

type PreparedControlPlaneRelease = {
  snapshot: ControlPlaneReleaseSnapshot;
  record: ControlPlaneReleaseRecord;
};

type ControlPlaneProof = GateResult & {
  failedCommand?: readonly string[];
  moved?: boolean;
  negativeOnly?: boolean;
  lifecycleEvidence?: string;
  compatibilityCommand?: string[];
};
type CompletedControlPlaneProof = {
  candidate: string;
  snapshot: ControlPlaneReleaseSnapshot;
  sources: ControlPlaneBatchManifest['members'];
  result: ControlPlaneProof;
  completedAt: string;
  scopeApprovals?: Record<string, string | null>;
};
type ControlPlaneBatchNode = {
  indices: number[];
  attempts: number;
  logPath: string;
  children?: string[];
  failure?: string;
  prepared?: PreparedControlPlaneRelease;
  completed?: boolean;
  /** Persisted before any native evidence can be produced for these members. */
  nativeMembers?: number[];
  proofs?: CompletedControlPlaneProof[];
  /** A passing probe is never release evidence. Only full proof can prepare a release. */
  negativeProbes?: string[][];
};
type ControlPlaneBatchJournal = {
  version: 1;
  batchId: string;
  manifest: ControlPlaneBatchManifest;
  nodes: Record<string, ControlPlaneBatchNode>;
  results: ControlPlaneBatchDisposition[];
  identities?: Record<string, string>;
  scopeApprovals?: Record<string, ControlPlaneScopeApprovalReceipt | null>;
  controller?: ProcessIdentity;
  superseded?: ControlPlaneBatchSupersessionResult;
  refContinuation?: { receiptId: string; controller: ProcessIdentity };
};

type ControlPlaneRefContinuationReceipt = {
  id: string;
  input: ControlPlaneBatchRefContinuation;
  actor: { managerId: string; sessionId: string };
  previousJournal: string;
  previousController: ProcessIdentity;
  controller: ProcessIdentity;
  receivedAt: string;
};
const refContinuationNode = 'ref-continuation';

/** Same ordinary dev lease, bounded like lifecycle waits, without blocking the current train's event loop. */
function validateDevLaneWait(timeoutMs: number, policy: ControlPolicy['controlPlane']): void {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > policy.devLeaseWaitMs)
    throw new Error(`Control-plane dev lease wait must be within ${policy.devLeaseWaitMs / 1000} seconds`);
}
export async function acquireControlPlaneDevLane(stateDirectory: string, timeoutMs?: number, policy = defaultPolicy) {
  timeoutMs ??= policy.controlPlane.devLeaseWaitMs;
  validateDevLaneWait(timeoutMs, policy.controlPlane);
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    try {
      return acquireDirectoryLease(join(stateDirectory, 'train.lease'), policy.leases);
    } catch (error) {
      if (!(error instanceof LeaseHeldError)) throw error;
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw new LeaseHeldError(`Dev train lease held after waiting ${timeoutMs}ms`);
      await new Promise((resolve) => setTimeout(resolve, Math.min(policy.controlPlane.pollMs, remaining)));
    }
  }
}

function controlPlaneBriefHash(markdown: string): string {
  return createHash('sha256').update(markdown.replace(/\r\n?/g, '\n').trimEnd()).digest('hex');
}

function isAncestor(cwd: string, ancestor: string, descendant: string, policy = defaultPolicy.merge): boolean {
  return workspaceAncestor(cwd, ancestor, descendant, policy);
}

export function changedPathsBetween(cwd: string, base: string, head: string, policy = defaultPolicy.merge): string[] {
  const changed = mergeGit(cwd, ['diff', '--no-renames', '--name-only', '-z', base, head, '--'], policy);
  if (changed.status !== 0)
    throw new Error(changed.stderr?.trim() || changed.error?.message || 'Cannot read task changes');
  return changed.stdout.split('\0').filter(Boolean);
}

function pathsChangedByTaskButUnchangedOnDev(
  cwd: string,
  dev: string,
  candidate: string,
  taskTip: string,
  taskPaths: readonly string[],
  policy = defaultPolicy.merge,
): string[] {
  const compare = (left: string, right: string, path: string): boolean => {
    const result = mergeGit(cwd, ['diff', '--quiet', left, right, '--', path], policy);
    if (result.status === null || result.status > 1)
      throw new Error(result.stderr?.toString().trim() || result.error?.message || `Cannot compare ${path}`);
    return result.status === 1;
  };
  return taskPaths.filter((path) => compare(dev, taskTip, path) && !compare(dev, candidate, path));
}

function refuseNoEffect(
  result: GateOutcome,
  paths: readonly string[],
  logPath: string,
  reason = `Change had no effect on dev: ${paths.join(', ')}`,
): void {
  result.stage = 'merge';
  result.conflictedFiles = [...paths];
  result.refusal = { kind: 'no-effect', paths: canonicalConflictPaths(paths) };
  result.firstFailure = firstFailure(reason);
  appendFileSync(logPath, `${reason}\n`);
}

function refuseRebaseConflict(result: GateOutcome, path: string, reason: string, logPath: string): void {
  const paths = canonicalConflictPaths([path]);
  result.stage = 'rebase';
  result.conflictedFiles = paths;
  result.refusal = { kind: 'rebase-conflict', paths };
  result.firstFailure = firstFailure(reason);
  appendFileSync(logPath, `${reason}\n`);
}

function refuseFrozenAcceptanceChange(result: GateOutcome, paths: readonly string[], logPath: string): void {
  const canonical = canonicalConflictPaths(paths);
  result.stage = 'rebase';
  result.refusal = { kind: 'frozen-acceptance-change', paths: canonical };
  result.firstFailure = firstFailure(`Frozen acceptance file changed: ${canonical.join(', ')}`);
  appendFileSync(logPath, `Frozen acceptance files changed: ${canonical.join(', ')}\n`);
}

function acceptAlreadyPresent(result: GateOutcome, commit: string, paths: readonly string[], logPath: string): void {
  result.passed = true;
  result.stage = 'merge';
  result.mergedCommit = commit;
  delete result.conflictedFiles;
  delete result.firstFailure;
  delete result.refusal;
  appendFileSync(
    logPath,
    `Already present on the integration target: ${canonicalConflictPaths(paths).join(', ') || 'no source changes'}\n`,
  );
}

export function devMayRepairFrozenAcceptance(
  target: IntegrationTarget,
  taskKind?: string,
  controlPlane = false,
): boolean {
  return target === 'integration' && !controlPlane && taskKind !== 'verification';
}

function recordFrozenAcceptanceChange(result: GateOutcome, paths: readonly string[], logPath: string): void {
  const previous = new Set(result.frozenAcceptanceChanges ?? []);
  const added = canonicalConflictPaths(paths).filter((path) => !previous.has(path));
  if (!added.length) return;
  result.frozenAcceptanceChanges = canonicalConflictPaths([...previous, ...added]);
  appendFileSync(logPath, `Frozen acceptance file changed: ${added.join(', ')}\n`);
}

function treeDiffIsEmpty(cwd: string, base: string, candidate: string, policy = defaultPolicy.merge): boolean {
  const result = mergeGit(cwd, ['diff', '--quiet', base, candidate, '--'], policy);
  if (result.status === null || result.status > 1)
    throw new Error(result.stderr?.toString().trim() || result.error?.message || 'Cannot compare landing trees');
  return result.status === 0;
}

function candidateDeltaOnTarget(
  cwd: string,
  target: string,
  taskTip: string,
  candidate: string,
  taskPaths: readonly string[],
  policy = defaultPolicy.merge,
) {
  return classifyCandidateDelta(
    taskPaths,
    changedPathsBetween(cwd, target, taskTip, policy),
    changedPathsBetween(cwd, target, candidate, policy),
  );
}

class WorkerConflictError extends Error {
  constructor(
    readonly path: string,
    readonly detail = '',
  ) {
    super(`Worker change conflicts with dev in ${path}${detail ? `: ${detail}` : ''}`);
  }
}

/** Inspect the actual diff: an unchanged duplicate is not an addition, while a moved line is. */
function assertTaskDeletionsAbsent(
  cwd: string,
  file: string,
  base: string,
  task: string,
  result: string,
  policy = defaultPolicy.merge,
): void {
  mkdirSync(join(cwd, '.temp'), { recursive: true });
  const scratch = mkdtempSync(join(cwd, '.temp', 'union-deletions-'));
  try {
    const basePath = join(scratch, 'base');
    const taskPath = join(scratch, 'task');
    writeFileSync(basePath, base);
    writeFileSync(taskPath, task);
    const diff = mergeGit(
      cwd,
      ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--unified=0', '--', basePath, taskPath],
      policy,
    );
    if (diff.status !== 0 && diff.status !== 1)
      throw new Error(diff.stderr.trim() || `Cannot read task diff for ${file}`);
    const deleted = new Set<string>();
    const added = new Set<string>();
    let inHunk = false;
    for (const line of diff.stdout.split(/\r?\n/)) {
      if (line.startsWith('@@')) inHunk = true;
      else if (inHunk && line.startsWith('-')) deleted.add(line.slice(1));
      else if (inHunk && line.startsWith('+')) added.add(line.slice(1));
    }
    const remaining = new Set(result.split(/\r?\n/));
    const conflicts = [...deleted].filter((line) => !added.has(line) && remaining.has(line));
    if (conflicts.length)
      throw new WorkerConflictError(
        file,
        `task-deleted lines remain: ${conflicts.map((line) => JSON.stringify(line)).join(', ')}`,
      );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const markdownDuplicateDetail = 'union introduced a duplicate heading, table row or paragraph';
const markdownTableSeparator = /^\|[\s:|-]+\|$/;

function markdownLineBlocks(text: string): string[] {
  const atoms: string[] = [];
  const lines = text.split(/\r?\n/);
  let fence: string | undefined;
  let paragraph: string[] = [];
  const flush = () => {
    if (!paragraph.length) return;
    atoms.push(`paragraph:${paragraph.join('\n')}`);
    paragraph = [];
  };
  for (const line of lines) {
    if (fence) {
      paragraph.push(line);
      if (line.startsWith(fence)) {
        fence = undefined;
        flush();
      }
      continue;
    }
    const opener = line.match(/^(`{3,}|~{3,})/);
    if (opener) {
      flush();
      fence = opener[1];
      paragraph.push(line);
      continue;
    }
    if (/^#{1,6} /.test(line)) {
      flush();
      atoms.push(`heading:${line}`);
      continue;
    }
    if (line.startsWith('|')) {
      flush();
      if (!markdownTableSeparator.test(line.trim())) atoms.push(`table-row:${line}`);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return atoms;
}

function markdownBlockCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const atom of markdownLineBlocks(text)) counts.set(atom, (counts.get(atom) ?? 0) + 1);
  return counts;
}

/** A heading, table row or paragraph appears twice in the result when neither side had it twice. */
function markdownIntroducesNewDuplicates(result: string, left: string, right: string): boolean {
  const leftCounts = markdownBlockCounts(left);
  const rightCounts = markdownBlockCounts(right);
  for (const [atom, count] of markdownBlockCounts(result)) {
    if (count < 2) continue;
    if ((leftCounts.get(atom) ?? 0) < 2 && (rightCounts.get(atom) ?? 0) < 2) return true;
  }
  return false;
}

/** Union kept extra copies of a block that is rarer on dev than on the shared base. */
function markdownRestoredCollapsedBlocks(union: string, base: string, dev: string): boolean {
  const baseCounts = markdownBlockCounts(base);
  const devCounts = markdownBlockCounts(dev);
  for (const [atom, count] of markdownBlockCounts(union)) {
    const onDev = devCounts.get(atom) ?? 0;
    if ((baseCounts.get(atom) ?? 0) > onDev && count > onDev) return true;
  }
  return false;
}

function markdownLines(text: string): string[] {
  if (!text) return [];
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

function lineCounts(lines: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

function lastLineIndex(lines: readonly string[], line: string): number {
  for (let index = lines.length - 1; index >= 0; index--) if (lines[index] === line) return index;
  return -1;
}

/**
 * Keep the integration side of a rewritten Markdown block and splice in lines the task added against the base.
 * Blank lines are spacing, not additions: the ordinary formatter restores heading separators.
 */
function applyMarkdownTaskAdditions(dev: string, base: string, task: string): string {
  const devLines = markdownLines(dev);
  const baseLines = markdownLines(base);
  const taskLines = markdownLines(task);
  const baseCounts = lineCounts(baseLines);
  const added: { line: string; taskIndex: number }[] = [];
  const seen = new Map<string, number>();
  for (let taskIndex = 0; taskIndex < taskLines.length; taskIndex++) {
    const line = taskLines[taskIndex]!;
    if (!line) continue;
    const n = (seen.get(line) ?? 0) + 1;
    seen.set(line, n);
    if (n > (baseCounts.get(line) ?? 0)) added.push({ line, taskIndex });
  }
  const devCounts = lineCounts(devLines);
  const needed: { line: string; taskIndex: number }[] = [];
  const placed = new Map<string, number>();
  for (const item of added) {
    const n = (placed.get(item.line) ?? 0) + 1;
    placed.set(item.line, n);
    if (n > (devCounts.get(item.line) ?? 0)) needed.push(item);
  }
  if (!needed.length) return dev;
  const result = [...devLines];
  let lastInsert = -1;
  let lastLine = '';
  for (const { line, taskIndex } of needed) {
    let insertAt = -1;
    let usedAnchor = '';
    for (let index = taskIndex - 1; index >= 0; index--) {
      const anchor = taskLines[index]!;
      if (!anchor) continue;
      const pos = lastLineIndex(result, anchor);
      if (pos !== -1) {
        insertAt = pos + 1;
        usedAnchor = anchor;
        break;
      }
    }
    if (insertAt < 0) {
      for (let index = taskIndex + 1; index < taskLines.length; index++) {
        const anchor = taskLines[index]!;
        if (!anchor) continue;
        const pos = result.indexOf(anchor);
        if (pos !== -1) {
          insertAt = pos;
          usedAnchor = anchor;
          break;
        }
      }
    }
    if (insertAt < 0) insertAt = result.length;
    if (usedAnchor === lastLine && lastInsert >= 0) insertAt = lastInsert + 1;
    result.splice(insertAt, 0, line);
    lastInsert = insertAt;
    lastLine = line;
  }
  const ending = dev.endsWith('\n') || task.endsWith('\n') ? '\n' : '';
  return `${result.join('\n')}${ending}`;
}

function finishMarkdownUnion(text: string): string {
  return text.replace(/([^\n])\n(#{1,6}\s)/g, '$1\n\n$2');
}

function changedFrozenFiles(cwd: string, frozen: readonly { path: string; hash: string }[]): string[] {
  return frozen
    .filter((file) => {
      try {
        return (
          createHash('sha256')
            .update(readFileSync(join(cwd, file.path)))
            .digest('hex') !== file.hash
        );
      } catch {
        return true;
      }
    })
    .map((file) => file.path);
}

function frozenFilesModifiedAtCommit(
  cwd: string,
  commit: string,
  frozen: readonly { path: string; hash: string }[],
  policy = defaultPolicy.merge,
): string[] {
  const verified = spawnSync('git', ['rev-parse', '--verify', `${commit}^{commit}`], {
    cwd,
    encoding: 'utf8',
    timeout: policy.commandTimeoutMs,
    maxBuffer: policy.gitBufferBytes,
  });
  const overflow = gitOutputError(verified, policy.gitBufferBytes);
  if (overflow) throw overflow;
  if (verified.error || verified.status !== 0)
    throw new Error(verified.stderr?.trim() || verified.error?.message || `Cannot read target commit ${commit}`);

  return frozen
    .filter((file) => {
      const exists = mergeGit(cwd, ['cat-file', '-e', `${commit}:${file.path}`], policy);
      if (exists.error) throw new Error(exists.error.message);
      // A missing frozen path is a worker-only addition for legacy diagnostics, not a target edit.
      if (exists.status !== 0) return false;
      const blob = spawnSync('git', ['cat-file', 'blob', `${commit}:${file.path}`], {
        cwd,
        encoding: 'buffer',
        timeout: policy.commandTimeoutMs,
        maxBuffer: policy.gitBufferBytes,
      });
      const overflow = gitOutputError(blob, policy.gitBufferBytes);
      if (overflow) throw overflow;
      if (blob.error || blob.status !== 0)
        throw new Error(
          blob.stderr?.toString().trim() || blob.error?.message || `Cannot read frozen path ${file.path}`,
        );
      return createHash('sha256').update(blob.stdout).digest('hex') !== file.hash;
    })
    .map((file) => file.path);
}

/**
 * Resolve import-only code hunks, flat JSON catalogs and Markdown conflicts after ordinary landing checks.
 * Returns false, leaving every file for a person, when any file holds another kind of conflict.
 */
type MechanicalConflictResult = { ok: true; markdownUnion: string[] } | { ok: false; error?: Error };

function readConflictStages(
  cwd: string,
  file: string,
  missingBase: string,
  mergePolicy = defaultPolicy.merge,
): [string, string, string] {
  return ([1, 2, 3] as const).map((stage) => {
    const result = mergeGit(cwd, ['show', `:${stage}:${file}`], mergePolicy);
    if (stage === 1 && result.status !== 0) return missingBase;
    if (result.status !== 0) throw new Error(`Cannot read conflict stage ${stage} for ${file}`);
    return result.stdout;
  }) as [string, string, string];
}

function resolveMechanicalConflictsDetailed(
  cwd: string,
  paths: readonly string[],
  formatCommand?: readonly string[],
  markdown: 'insertions' | 'union' = 'insertions',
  // Index stage holding the task; callers replaying it during a rebase must select stage 3.
  taskStage: 2 | 3 = 2,
  policy = defaultPolicy.brief,
  mergePolicy = defaultPolicy.merge,
): MechanicalConflictResult {
  const resolved = new Map<string, string>();
  const unionResolved: string[] = [];
  for (const file of paths) {
    const path = join(cwd, file);
    if (!existsSync(path)) return { ok: false };
    let text: string | undefined;
    if (file.endsWith('.md')) {
      const stages = readConflictStages(cwd, file, '', mergePolicy);
      mkdirSync(join(cwd, '.temp'), { recursive: true });
      const scratch = mkdtempSync(join(cwd, '.temp', 'markdown-union-'));
      try {
        const [base, ours, theirs] = stages;
        const basePath = join(scratch, 'base');
        const oursPath = join(scratch, 'ours');
        const theirsPath = join(scratch, 'theirs');
        writeFileSync(basePath, base!);
        writeFileSync(oursPath, ours!);
        writeFileSync(theirsPath, theirs!);
        // Stabilize-to-dev merges retain their existing insertion-only policy. Rebases explicitly request union.
        if (markdown === 'insertions') {
          const analysis = mergeGit(cwd, ['merge-file', '--diff3', '-p', oursPath, basePath, theirsPath], mergePolicy);
          const bases = [...analysis.stdout.matchAll(/^\|{7} [^\n]*\n([\s\S]*?)^=======$/gm)];
          const conflicts = [...analysis.stdout.matchAll(/^<{7} /gm)].length;
          if (
            analysis.status === null ||
            analysis.status < 1 ||
            analysis.status > 127 ||
            !conflicts ||
            bases.length !== conflicts ||
            bases.some((match) => match[1]!.trim().length > 0)
          )
            return { ok: false };
        }
        const merged = mergeGit(cwd, ['merge-file', '--union', '-p', oursPath, basePath, theirsPath], mergePolicy);
        // `--union` writes both sides' conflicting lines but still exits 1 to report that the inputs overlapped.
        // Treat that expected conflict status as a successful resolution; higher statuses indicate a tool error.
        if (merged.status === null || merged.status > 1) return { ok: false };
        // Preserve Markdown heading separators until the landing's ordinary formatter runs.
        text = finishMarkdownUnion(merged.stdout);
        if (markdown === 'union') {
          const task = stages[taskStage - 1]!;
          const dev = stages[taskStage === 2 ? 2 : 1]!;
          // Blind union concatenates rewritten copies. The 2026-11-06 README and importer-table landings
          // reintroduced blocks dev had already collapsed; keep the integration block and the task's added lines.
          if (markdownIntroducesNewDuplicates(text, ours!, theirs!))
            throw new WorkerConflictError(file, markdownDuplicateDetail);
          if (markdownRestoredCollapsedBlocks(text, base!, dev)) {
            text = finishMarkdownUnion(applyMarkdownTaskAdditions(dev, base!, task));
            if (markdownIntroducesNewDuplicates(text, ours!, theirs!))
              throw new WorkerConflictError(file, markdownDuplicateDetail);
          }
          assertTaskDeletionsAbsent(cwd, file, base!, task, text, mergePolicy);
          if (text === ours && theirs !== ours && theirs !== base) throw new WorkerConflictError(file);
        }
        unionResolved.push(file);
      } finally {
        rmSync(scratch, { recursive: true, force: true });
      }
    } else if (matchesPath(file, defaultJsonMessageConflicts, policy)) {
      const stages = readConflictStages(cwd, file, '{}', mergePolicy);
      const result = resolveCandidateTextConflict(file, '', stages, true);
      if (!result || !result.ok) return { ok: false, ...(result?.reason ? { error: new Error(result.reason) } : {}) };
      text = result.text;
      assertTaskDeletionsAbsent(cwd, file, stages[0]!, stages[taskStage - 1]!, text, mergePolicy);
      if (result.taskChangeDropped) throw new WorkerConflictError(file);
    } else {
      const result = resolveCandidateTextConflict(file, readFileSync(path, 'utf8'), undefined, false);
      if (result?.ok) text = result.text;
    }
    if (text === undefined) return { ok: false };
    resolved.set(path, text);
  }
  for (const [path, text] of resolved) writeFileSync(path, text);
  const format = formatCommand ?? [join(cwd, 'node_modules/.bin/oxfmt'), ...FORMAT_FLAGS];
  if (!format[0]!.endsWith('/node_modules/.bin/oxfmt') || existsSync(format[0]!))
    spawnSync(format[0]!, [...format.slice(1), ...paths], { cwd, encoding: 'utf8' });
  return { ok: true, markdownUnion: unionResolved };
}

export function resolveMechanicalConflicts(
  cwd: string,
  paths: readonly string[],
  formatCommand?: readonly string[],
  markdown: 'insertions' | 'union' = 'insertions',
  taskStage: 2 | 3 = 2,
  policy = defaultPolicy.brief,
  mergePolicy = defaultPolicy.merge,
): string[] | false {
  const result = resolveMechanicalConflictsDetailed(
    cwd,
    paths,
    formatCommand,
    markdown,
    taskStage,
    policy,
    mergePolicy,
  );
  return result.ok ? result.markdownUnion : false;
}

type CandidateConflictResolution =
  | { ok: true; mechanicalPaths: string[]; derivedPaths: string[]; markdownUnion: string[] }
  | { ok: false; error?: Error };

function resolveCandidateConflictSet(
  cwd: string,
  paths: readonly string[],
  files: readonly DerivedFile[],
  logPath: string,
  formatCommand?: readonly string[],
  markdown: 'insertions' | 'union' = 'insertions',
  taskStage: 2 | 3 = 2,
  policy = defaultPolicy.brief,
  mergePolicy = defaultPolicy.merge,
): CandidateConflictResolution {
  const plan = planCandidateConflicts(paths, files, policy);
  let markdownUnion: string[] = [];
  if (plan.mechanicalPaths.length) {
    const mechanical = resolveMechanicalConflictsDetailed(
      cwd,
      plan.mechanicalPaths,
      formatCommand,
      markdown,
      taskStage,
      policy,
      mergePolicy,
    );
    if (!mechanical.ok) return mechanical;
    markdownUnion = mechanical.markdownUnion;
  }

  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, mergePolicy);
  for (const path of plan.derivedPaths) git(cwd, 'checkout', '--ours', '--', path);
  if (plan.commands.length) {
    try {
      ensureDerivedDependencies(cwd, logPath, plan.commands);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error : new Error(String(error)) };
    }
    for (const command of plan.commands) {
      const result = spawnSync(command[0]!, command.slice(1), { cwd, encoding: 'utf8' });
      const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
      appendFileSync(logPath, `$ ${command.join(' ')} (cwd: ${cwd})\n${output}`);
      if (result.status !== 0)
        return {
          ok: false,
          error: new Error(
            `Failed to regenerate derived files: ${output || result.error?.message || 'command failed'}`,
          ),
        };
    }
  }

  const regenerated = planCandidateConflicts(changedWorkingFiles(cwd, mergePolicy), files, policy);
  const derivedPaths = [...new Set([...plan.derivedPaths, ...regenerated.derivedPaths])];
  const stageFiles = new Set([...plan.mechanicalPaths, ...derivedPaths]);
  if (stageFiles.size) stagePaths(cwd, stageFiles, mergePolicy);
  return { ok: true, mechanicalPaths: plan.mechanicalPaths, derivedPaths, markdownUnion };
}

function rebaseWithDerivedFiles(
  cwd: string,
  base: string,
  originalBase: string,
  logPath: string,
  files: readonly DerivedFile[],
  policy = defaultPolicy.brief,
  mergePolicy = defaultPolicy.merge,
): unknown | boolean {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, mergePolicy);
  try {
    git(cwd, '-c', 'rebase.updateRefs=false', 'rebase', '--onto', base, originalBase);
    return false;
  } catch (initialError) {
    let rebaseError: unknown = initialError;
    for (;;) {
      const conflicts = unmergedFiles(cwd, mergePolicy);
      if (!conflicts.length) throw rebaseError;
      const resolution = resolveCandidateConflictSet(
        cwd,
        conflicts,
        files,
        logPath,
        undefined,
        'union',
        3,
        policy,
        mergePolicy,
      );
      if (!resolution.ok) return resolution.error ?? rebaseError;
      if (resolution.mechanicalPaths.length) {
        const markdownUnion = resolution.markdownUnion.length
          ? `; Markdown union: ${resolution.markdownUnion.join(', ')}`
          : '';
        appendFileSync(
          logPath,
          `Rebase resolved mechanical conflicts: ${resolution.mechanicalPaths.join(', ')}${markdownUnion}\n`,
        );
      }
      const regeneratedLockfile = resolution.derivedPaths.includes('bun.lock');
      try {
        git(cwd, '-c', 'core.editor=true', 'rebase', '--continue');
        return regeneratedLockfile;
      } catch (continueError) {
        if (!unmergedFiles(cwd, mergePolicy).length) throw continueError;
        rebaseError = continueError;
      }
    }
  }
}

/**
 * The commit the branch's own work starts from. A recorded base the branch has already moved past, or one it does not
 * descend from, would replay or squash other work: a squash from such a base once reverted hundreds of files.
 */
export function rebaseUpstream(cwd: string, base: string, originalBase: string, policy = defaultPolicy.merge): string {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, policy);
  const fork = git(cwd, 'merge-base', 'HEAD', base);
  const ancestor = (older: string, newer: string) => workspaceAncestor(cwd, older, newer, policy);
  return ancestor(originalBase, 'HEAD') && ancestor(fork, originalBase) ? originalBase : fork;
}

export function rebaseOnto(
  cwd: string,
  base: string,
  originalBase: string,
  logPath: string,
  files: readonly DerivedFile[] = defaultDerivedFiles,
  allowedPaths?: readonly string[],
  policy = defaultPolicy.brief,
  mergePolicy = defaultPolicy.merge,
): boolean {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, mergePolicy);
  const upstream = rebaseUpstream(cwd, base, originalBase, mergePolicy);
  const head = git(cwd, 'rev-parse', 'HEAD');
  // Files the worker's own commits touched: a squash may change these outside the allowed paths, never a file only
  // the target's history changed, which a wrong upstream would replay or revert.
  const own = new Set(git(cwd, 'log', '--name-only', '--format=', `${base}..${head}`).split('\n').filter(Boolean));
  const trackedContinuations = [...own].filter(
    (path) => path === CONTINUATION_DIRECTORY || path.startsWith(`${CONTINUATION_DIRECTORY}/`),
  );
  const originalSubjects = git(cwd, 'log', '--format=%s', '--reverse', `${upstream}..HEAD`).split('\n').filter(Boolean);
  if (trackedContinuations.length) {
    // This train tree is disposable. Remove tracked continuation bytes before reparenting product changes so no
    // commit that contains worker-local state enters the published candidate's ancestry.
    git(cwd, 'rm', '-r', '-f', '--ignore-unmatch', '--', CONTINUATION_DIRECTORY);
    appendFileSync(
      logPath,
      `Clean-source squash omitted tracked continuations from published history: ${trackedContinuations.join(', ')}\n`,
    );
  } else {
    const initialConflict = rebaseWithDerivedFiles(cwd, base, upstream, logPath, files, policy, mergePolicy);
    if (typeof initialConflict === 'boolean') return initialConflict;
    git(cwd, 'rebase', '--abort');
  }

  git(cwd, 'reset', '--soft', upstream);
  const message = [
    'Squash worker branch changes',
    '',
    'Original commits:',
    ...originalSubjects.map((subject) => `- ${subject}`),
  ].join('\n');
  git(cwd, 'commit', '--allow-empty', '-m', message);
  if (allowedPaths) {
    const changed = git(cwd, 'diff', '--name-only', upstream, 'HEAD').split('\n').filter(Boolean);
    const outside = outsideScope(
      changed.filter((path) => !derivedForPath(path, files, policy).length && !own.has(path)),
      allowedPaths,
    );
    if (outside.length) {
      git(cwd, 'reset', '--hard', head);
      throw new Error(
        `A squash would change files outside the brief: ${outside.slice(0, mergePolicy.outsideScopePaths).join(', ')}`,
      );
    }
  }

  const squashedConflict = rebaseWithDerivedFiles(cwd, base, upstream, logPath, files, policy, mergePolicy);
  if (squashedConflict !== undefined && typeof squashedConflict !== 'boolean') throw squashedConflict;
  return squashedConflict === true;
}

export type TrainOptions = {
  policy?: ControlPolicy | undefined;
  configurationRevision?: string;
  mainCheckout: string;
  stateDirectory: string;
  worktreeRoot: string;
  formatCommand?: string[];
  riskAreasFile?: string;
  affectedTests?: import('./types.ts').AffectedTestCheck[];
  /** The direct root typecheck used before a dev ref advance when configured. */
  runTypecheck?: GateRunner;
  /** Path-selected start-up guard run after the root typecheck on a combined dev candidate. */
  devLandingBoot?: IntegrationCheck;
  /** Optional injected runner for the landing boot check; production uses a two-minute process group. */
  runBootCheck?: GateRunner;
  /** Checks for landings into dev; a function is called for every landing, so a configuration change applies at once. */
  integrationChecks?: IntegrationCheck[] | (() => IntegrationCheck[]);
  /** Batched dev landings; absent integration settings retain one-at-a-time behavior. */
  integration?: {
    batchSize?: number;
    batchAcceptanceConcurrency?: number;
    devLandingChecks?: boolean;
    devPrelandingTypecheck?: boolean;
    devLandingBootCheck?: boolean;
    devKernelImport?: boolean;
    gateTimeoutMs?: number;
  };
  queue: SqliteLandingQueue;
  fence: AttemptFence;
  sink: GateOutcomeSink;
  derivedFiles?: DerivedFile[];
  runGate?: GateRunner;
  /** Mandatory control-plane proof uses a fresh runner, without reusable-result shortcuts. */
  runControlPlaneGate?: GateRunner;
  /** Candidate Git seam used for integrity checks and prepared control-plane merges. */
  runCandidateGit?: CandidateGitRunner;
  /** The delivered bounded resolver; production supplies the configured task/pool runtime. */
  trainResolver?: TrainResolver;
  /** Real launch smoke seam; production uses the bounded candidate smoke after control-plane checks. */
  runLaunchSmoke?: GateRunner;
  /** Ordinary main releases wait asynchronously for dev, then defer, within the configured lane wait. */
  controlPlaneDevLeaseTimeoutMs?: number;
  gateIdentity?: string;
  mainBranch?: string;
  integrationBranch?: string;
  /** Branch that receives `target: stabilize` tasks. Defaults to `stabilize`. */
  stabilizeBranch?: string;
  supermanager?: string;
  inboxDirectory?: string;
  codeIsCurrent?: () => boolean;
  /** Loaded tools/goal object id captured at process start; written onto the lane lease for status. */
  startedCodeVersion?: string;
  handOff?: () => void | Promise<void>;
  /** Runs after the landing lease is released, in the same process that drained the queue. */
  promote?: () => Promise<void>;
  /** Test seams around the final synchronous Git operation and train shutdown. */
  merge?: (cwd: string, candidate: string) => void;
  beforeRelease?: () => Promise<void>;
  beforeIntegrationAdvance?: () => void;
  beforePromotionAdvance?: () => void;
};

export type TrainConfigurationValues = Pick<
  TrainOptions,
  | 'policy'
  | 'integration'
  | 'formatCommand'
  | 'affectedTests'
  | 'integrationChecks'
  | 'derivedFiles'
  | 'gateIdentity'
  | 'mainBranch'
  | 'integrationBranch'
  | 'stabilizeBranch'
  | 'supermanager'
  | 'inboxDirectory'
>;
export type TrainConfigurationSnapshot = TrainConfigurationValues &
  Pick<TrainOptions, 'runGate' | 'runTypecheck' | 'runControlPlaneGate'> & {
    configurationRevision: string;
  };
export type TrainConfigurationReloader = () => TrainConfigurationSnapshot | Promise<TrainConfigurationSnapshot>;

export function trainConfigurationRevision(configuration: TrainConfigurationValues): string {
  const integrationChecks =
    typeof configuration.integrationChecks === 'function'
      ? configuration.integrationChecks()
      : (configuration.integrationChecks ?? []);
  const content = JSON.stringify({ ...configuration, integrationChecks });
  return `sha256:${createHash('sha256').update(content).digest('hex')}`;
}

type PreparedLanding = {
  entry: LandingEntry;
  result: GateOutcome;
  base: string;
  candidate: string;
  commits: string[];
  started: number;
};

type DevLandingSourceOwner = {
  entry: Pick<LandingEntry, 'id' | 'request'>;
  sourceCommit: string;
  changedFiles: readonly string[];
};

function emptyTokens(): Tokens {
  return { input: 0, cached: 0, output: 0 };
}

function addTokens(left: Tokens, right: Tokens): Tokens {
  return {
    input: left.input + right.input,
    cached: left.cached + right.cached,
    output: left.output + right.output,
  };
}

function isDevResolutionHandoff(
  value: GateOutcome | DevResolutionHandoff | DevLandingTranspileHandoff | undefined,
): value is DevResolutionHandoff {
  return !!value && 'kind' in value && value.kind === 'dev-resolution';
}

function isDevLandingTranspileHandoff(
  value: GateOutcome | DevResolutionHandoff | DevLandingTranspileHandoff | undefined,
): value is DevLandingTranspileHandoff {
  return !!value && 'kind' in value && value.kind === 'dev-landing-transpile';
}

function devTranspileEvidence(result: LandingTranspileResult): NonNullable<GateOutcome['devTranspile']> {
  return {
    base: result.base,
    candidate: result.candidate,
    changedFileCount: result.changedFileCount,
    typescriptFileCount: result.typescriptFileCount,
    elapsedMs: result.elapsedMs,
    outcome: 'passed',
  };
}

function kernelImportEvidence(result: LandingKernelImportResult): NonNullable<GateOutcome['devKernelImport']> {
  return {
    base: result.base,
    candidate: result.candidate,
    changedFileCount: result.changedFileCount,
    kernelFileCount: result.kernelFileCount,
    setupMs: result.setupMs,
    importMs: result.importMs,
    cleanupMs: result.cleanupMs,
    elapsedMs: result.elapsedMs,
    outcome: 'passed',
  };
}

function transpileHandoff(
  entry: Pick<LandingEntry, 'id' | 'request'>,
  sourceCommit: string,
  changedFiles: readonly string[],
  result: LandingTranspileResult,
): DevLandingTranspileHandoff {
  if (result.outcome !== 'diagnostic' || !result.diagnostic || result.elapsedMs === null)
    throw new Error('dev landing compiler handoff requires a measured TypeScript diagnostic');
  const diagnostic = { ...result.diagnostic };
  if (diagnostic.file) {
    const sourcePath = changedFiles.find((path) => diagnostic.file!.endsWith(`/${path}`));
    if (sourcePath) diagnostic.file = resolve(entry.request.worktree, sourcePath);
  }
  return {
    kind: 'dev-landing-transpile',
    guard: 'dev-landing-transpile',
    taskId: entry.request.taskId,
    attempt: entry.request.attempt,
    entryId: entry.id,
    request: entry.request,
    sourceCommit,
    base: result.base,
    candidate: result.candidate,
    changedFiles: [...changedFiles],
    typescriptFiles: [...result.typescriptFiles],
    elapsedMs: result.elapsedMs,
    logPath: result.logPath,
    diagnostic,
  };
}

function architectureHandoff(
  entry: Pick<LandingEntry, 'id' | 'request'>,
  sourceCommit: string,
  changedFiles: readonly string[],
  result: LandingArchitectureResult,
): DevLandingTranspileHandoff {
  if (result.outcome !== 'diagnostic' || result.elapsedMs === null || result.diagnostics.length === 0)
    throw new Error('dev landing architecture handoff requires a measured architecture diagnostic');
  return {
    kind: 'dev-landing-transpile',
    guard: 'dev-landing-architecture',
    taskId: entry.request.taskId,
    attempt: entry.request.attempt,
    entryId: entry.id,
    request: entry.request,
    sourceCommit,
    base: result.base,
    candidate: result.candidate,
    changedFiles: [...changedFiles],
    typescriptFiles: [],
    elapsedMs: result.elapsedMs,
    logPath: result.logPath,
    diagnostic: { file: null, line: null, column: null, message: result.diagnostics.join('\n') },
  };
}

/** A failed Kernel entry import returns through the transpile handback; its diagnostic is the first useful error. */
function kernelImportHandoff(
  entry: Pick<LandingEntry, 'id' | 'request'>,
  sourceCommit: string,
  changedFiles: readonly string[],
  result: LandingKernelImportResult,
): DevLandingTranspileHandoff {
  if (result.outcome !== 'diagnostic' || !result.diagnostic || result.elapsedMs === null)
    throw new Error('dev landing Kernel import handoff requires a measured source diagnostic');
  const diagnostic = { ...result.diagnostic };
  if (diagnostic.file) {
    const sourcePath = changedFiles.find((path) => diagnostic.file!.endsWith(`/${path}`));
    if (sourcePath) diagnostic.file = resolve(entry.request.worktree, sourcePath);
  }
  return {
    kind: 'dev-landing-transpile',
    guard: 'dev-landing-kernel-import',
    taskId: entry.request.taskId,
    attempt: entry.request.attempt,
    entryId: entry.id,
    request: entry.request,
    sourceCommit,
    base: result.base,
    candidate: result.candidate,
    changedFiles: [...changedFiles],
    typescriptFiles: [...result.kernelFiles],
    elapsedMs: result.elapsedMs,
    logPath: result.logPath,
    argv: result.argv,
    entryPoint: result.diagnostic.entry,
    setupMs: result.setupMs,
    importMs: result.importMs,
    cleanupMs: result.cleanupMs,
    diagnostic,
  };
}

function kernelImportOwner<T>(
  members: readonly T[],
  changedFilesOf: (member: T) => readonly string[],
  cwd: string,
  result: LandingKernelImportResult,
): T {
  const location = result.diagnostic?.file;
  return (
    (location
      ? members.find((member) =>
          changedFilesOf(member).some(
            (path) => resolve(cwd, path) === resolve(location) || location.endsWith(`/${path}`),
          ),
        )
      : undefined) ??
    members.find((member) => changedFilesOf(member).some((path) => matchesPath(path, KERNEL_SRC_PATHS))) ??
    members[0]!
  );
}

function architectureOwner<T>(
  members: readonly T[],
  changedFilesOf: (member: T) => readonly string[],
  cwd: string,
  diagnostics: readonly string[],
): T {
  const diagnosticFile = diagnostics.map(architectureDiagnosticFile).find((file): file is string => Boolean(file));
  return (
    (diagnosticFile
      ? members.find((member) =>
          changedFilesOf(member).some(
            (path) => resolve(cwd, path) === resolve(cwd, diagnosticFile) || diagnosticFile.endsWith(`/${path}`),
          ),
        )
      : undefined) ?? members[0]!
  );
}

/** A failed schema regeneration returns through the transpile handback; its diagnostic is the first error line. */
function schemaHandoff(
  entry: Pick<LandingEntry, 'id' | 'request'>,
  sourceCommit: string,
  base: string,
  changedFiles: readonly string[],
  result: Extract<LandingSchemaResult, { outcome: 'diagnostic' }>,
): DevLandingTranspileHandoff {
  return {
    kind: 'dev-landing-transpile',
    guard: 'dev-landing-schema',
    taskId: entry.request.taskId,
    attempt: entry.request.attempt,
    entryId: entry.id,
    request: entry.request,
    sourceCommit,
    base,
    candidate: result.candidate,
    changedFiles: [...changedFiles],
    typescriptFiles: [],
    elapsedMs: result.elapsedMs,
    logPath: result.logPath,
    diagnostic: { file: null, line: null, column: null, message: result.message },
  };
}

/** Recount a candidate once a commit was added to it, so its outcome describes the commit that publishes. */
function recountCandidate(result: GateOutcome, cwd: string, base: string, policy: ControlPolicy['merge'] | undefined) {
  result.changedFiles = changedFiles(cwd, base, policy);
  result.diffLines = diffLineCount(cwd, base, undefined, policy);
  result.nonGeneratedChangedFiles = nonGeneratedFiles(cwd, result.changedFiles, policy);
  result.nonGeneratedDiffLines = diffLineCount(cwd, base, result.nonGeneratedChangedFiles, policy);
}

class ControlPlaneProofInterrupted extends Error {}
class ControlPlaneTranspileHandoffSignal extends Error {
  constructor(
    readonly batchId: string,
    readonly handoff: DevLandingTranspileHandoff,
  ) {
    super('control-plane dev candidate requires an in-place compiler repair');
    this.name = 'ControlPlaneTranspileHandoffSignal';
  }
}
class LandingTranspileUnavailableError extends Error {
  constructor(readonly result: LandingTranspileResult) {
    super(result.infrastructureError ?? 'dev landing transpile command unavailable');
    this.name = 'LandingTranspileUnavailableError';
  }
}
class LandingArchitectureUnavailableError extends Error {
  constructor(readonly result: LandingArchitectureResult) {
    super(result.infrastructureError ?? 'dev landing architecture command unavailable');
    this.name = 'LandingArchitectureUnavailableError';
  }
}
class LandingKernelImportUnavailableError extends Error {
  constructor(readonly result: LandingKernelImportResult) {
    super(result.infrastructureError ?? 'dev landing Kernel import command unavailable');
    this.name = 'LandingKernelImportUnavailableError';
  }
}

type OrdinaryProofAttempt = {
  source: string;
  snapshot: ControlPlaneReleaseSnapshot;
  logPath: string;
  status: 'running' | 'interrupted' | 'finished';
  outcome?: GateOutcome;
  candidate?: string;
  validations?: number;
  reason?: string;
};

type OrdinaryProofCustody = {
  signal: AbortSignal;
  checkpoint(): void;
  run(runner: GateRunner): GateRunner;
  logPath: string;
  capture(candidate: string, snapshot: ControlPlaneReleaseSnapshot): void;
};

type SpawnTextResult = {
  status: number | null;
  stdout: string | null;
  stderr: string | null;
  error?: Error;
};
type SpawnText = (command: string, args: string[], options: { cwd: string; encoding: 'utf8' }) => SpawnTextResult;

type DevResolutionPublication = { ref: string; resolved: string; landed: string };

function devResolutionRef(entryId: number, attempts: number): string {
  return `refs/goal/dev-resolution/${entryId}/${attempts}`;
}

/** A shared lock and timestamp bound origin traffic across train instances, even when a push fails. */
export function devPushScript(stateDirectory: string, branch: string, resolution?: DevResolutionPublication): string {
  const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
  const target = quote(`refs/heads/${branch}`);
  const retire = resolution
    ? `
    if git --no-replace-objects merge-base --is-ancestor ${quote(resolution.landed)} "$published" &&
       git --no-replace-objects merge-base --is-ancestor ${quote(resolution.resolved)} "$published" &&
       git show-ref --verify --quiet ${quote(resolution.ref)}; then
      git update-ref --no-deref -d ${quote(resolution.ref)} ${quote(resolution.resolved)} ||
        echo 'merge-train: exact resolution retirement deferred' >&2
    fi`
    : '';
  return `set -eu
mkdir -p ${quote(stateDirectory)}
(
  flock ${resolution ? '-w 60' : '-n'} 9 || exit 0
  stamp=${quote(join(stateDirectory, 'dev-origin-push.timestamp'))}
  now=$(date +%s)
  last=$(cat "$stamp" 2>/dev/null || echo 0)
  # Hold the shared lock during the cooldown so one trailing push picks up every subsequent landing.
  if [ "$((now - last))" -lt 60 ]; then sleep "$((60 - now + last))"; fi
  now=$(date +%s)
  printf '%s\\n' "$now" > "$stamp"
  if published=$(git rev-parse --verify ${target}) &&
     GIT_TERMINAL_PROMPT=0 git push --no-follow-tags origin "$published":${target}; then
    :${retire}
  else
    echo 'merge-train: background dev push failed; landing continues' >&2
  fi
) 9>${quote(join(stateDirectory, 'dev-origin-push.lock'))}`;
}

function pushDevInBackground(
  checkout: string,
  stateDirectory: string,
  branch: string,
  logPath: string,
  policy = defaultPolicy.merge,
  resolution?: DevResolutionPublication,
): void {
  const git = (cwd: string, ...args: string[]) => policyGit(cwd, args, policy);
  let descriptor: number | undefined;
  try {
    git(checkout, 'remote', 'get-url', '--push', 'origin');
    descriptor = openSync(logPath, 'a');
    const child = spawn('sh', ['-c', devPushScript(stateDirectory, branch, resolution)], {
      cwd: checkout,
      detached: true,
      stdio: ['ignore', descriptor, descriptor],
    });
    child.on('error', (error) => {
      try {
        appendFileSync(logPath, `merge-train: background dev push failed: ${error.message}\n`);
      } catch {}
    });
    child.unref();
  } catch (error) {
    try {
      appendFileSync(logPath, `merge-train: background dev push failed: ${error}\n`);
    } catch {}
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

export class MergeTrain {
  private git(cwd: string, ...args: string[]): string {
    return policyGit(cwd, args, this.options.policy?.merge);
  }

  private trainWorkspace(tree: string, revision: string, profile: TrainWorkspaceProfile): TrainWorkspace {
    return openTrainWorkspace({
      checkout: this.options.mainCheckout,
      worktreeRoot: this.options.worktreeRoot,
      tree,
      revision,
      git: (cwd, ...args) => this.git(cwd, ...args),
      profile,
    });
  }

  private workspaceFailures = new Map<number, GateOutcome[]>();
  constructor(private readonly options: TrainOptions) {}

  private initializeLandingLog(logPath: string): void {
    const revision = this.options.configurationRevision ?? trainConfigurationRevision(this.options);
    writeFileSync(logPath, `Configuration revision: ${revision}\n`);
  }

  private recordUnavailableDevTranspile(request: LandingRequest, result: LandingTranspileResult): void {
    if (!(this.options.fence instanceof WorkerStore)) return;
    recordFlow(this.options.fence.db, {
      ...request,
      stage: 'landing',
      action: 'dev-transpile',
      at: new Date().toISOString(),
      detail: JSON.stringify({
        outcome: 'unavailable',
        base: result.base,
        candidate: result.candidate,
        changedFileCount: result.changedFileCount,
        typescriptFileCount: result.typescriptFileCount,
        elapsedMs: null,
        logPath: result.logPath,
        infrastructureError: result.infrastructureError ?? null,
      }),
    });
  }

  private recordDevArchitectureCheck(
    request: LandingRequest,
    result: LandingArchitectureResult,
    outcome: 'passed' | 'diagnostic' | 'unavailable',
  ): void {
    if (!(this.options.fence instanceof WorkerStore)) return;
    recordFlow(this.options.fence.db, {
      ...request,
      stage: 'landing',
      action: 'dev-architecture',
      at: new Date().toISOString(),
      detail: JSON.stringify({
        outcome,
        base: result.base,
        candidate: result.candidate,
        changedFileCount: result.changedFileCount,
        elapsedMs: result.elapsedMs,
        violations: result.diagnostics.filter(landableArchitectureViolation).length,
        logPath: result.logPath,
        infrastructureError: result.infrastructureError ?? null,
      }),
    });
  }

  /**
   * Records a dev candidate's landable boundary violations against the Goals of the tasks that own them, then lets it
   * land. Earlier open lines are settled first, against the complete audit of this candidate when any are open. Rows
   * are written before publication; the controller only dispatches repairs for lines whose candidate is on dev.
   */
  private async recordDevArchitecture(
    cwd: string,
    candidate: string,
    architecture: LandingArchitectureResult,
    owners: readonly { taskId: string; changedFiles: readonly string[] }[],
    logPath: string,
  ): Promise<void> {
    const fence = this.options.fence;
    if (!(fence instanceof WorkerStore)) return;
    const published = commitPublishedOn(
      this.options.mainCheckout,
      `refs/heads/${this.options.integrationBranch ?? 'dev'}`,
    );
    settleArchitectureObservations(fence.db, published, true);
    if (hasOpenArchitectureViolations(fence.db)) {
      const audit = await auditLandingArchitecture({ cwd, logPath });
      if (audit.outcome === 'unavailable')
        appendFileSync(logPath, `Architecture resolution skipped: ${audit.infrastructureError ?? 'unavailable'}\n`);
      else storeArchitectureObservation(fence.db, candidate, audit.diagnostics);
    }
    const violations: ArchitectureViolation[] = architecture.diagnostics
      .filter(landableArchitectureViolation)
      .map((line) => {
        const owner = architectureOwner(owners, (item) => item.changedFiles, cwd, [line]);
        const brief = fence.task(owner.taskId).brief;
        const file = architectureDiagnosticFile(line);
        const production = owner.changedFiles.filter((path) => /\.(?:ts|tsx|mts|cts)$/.test(path));
        return {
          goal: brief.goal,
          manager: brief.manager,
          line,
          paths: file ? [file] : production.length ? production : [...owner.changedFiles],
        };
      });
    if (!violations.length) return;
    recordArchitectureViolations(fence.db, candidate, violations);
    appendFileSync(
      logPath,
      `Candidate ${candidate} lands with ${violations.length} recorded boundary violation line${violations.length === 1 ? '' : 's'}; the same-day repair brief lists them.\n`,
    );
  }

  private recordUnavailableDevKernelImport(request: LandingRequest, result: LandingKernelImportResult): void {
    if (!(this.options.fence instanceof WorkerStore)) return;
    recordFlow(this.options.fence.db, {
      ...request,
      stage: 'landing',
      action: 'dev-kernel-import',
      at: new Date().toISOString(),
      detail: JSON.stringify({
        outcome: 'unavailable',
        base: result.base,
        candidate: result.candidate,
        changedFileCount: result.changedFileCount,
        kernelFileCount: result.kernelFileCount,
        setupMs: null,
        importMs: null,
        cleanupMs: null,
        elapsedMs: null,
        logPath: result.logPath,
        infrastructureError: result.infrastructureError ?? null,
      }),
    });
  }

  private configuredLandingBoot(): IntegrationCheck | undefined {
    if (this.options.devLandingBoot !== undefined) {
      const boot = this.options.devLandingBoot;
      return boot.paths.length && boot.command.length ? boot : undefined;
    }
    if (process.env.REZICS_GOAL_TEST_ENVIRONMENT === '1') return undefined;
    const boot = defaults.devLandingBoot as IntegrationCheck;
    return boot.paths.length && boot.command.length ? boot : undefined;
  }

  private async checkDevCandidate(
    tree: string,
    base: string,
    candidate: string,
    logPath: string,
  ): Promise<{
    command: string[];
    result: GateResult;
    kind: 'typecheck' | 'boot';
    durationMs?: number;
    triggerPaths?: readonly string[];
    typecheckDisposition?: 'skipped' | 'infrastructure';
  }> {
    const policy = this.options.policy ?? defaultPolicy;
    const changed = changedFiles(tree, base, this.options.policy?.merge);
    const command = rootTypecheckCommand(changed);
    command.splice(
      1,
      0,
      'TYPECHECK_LOCAL=1',
      `TYPECHECK_DEV_COMMIT=${base}`,
      `TYPECHECK_CANDIDATE_COMMIT=${candidate}`,
    );
    const passed = {
      command,
      result: { passed: true, output: '', timedOut: false } as GateResult,
      kind: 'typecheck' as const,
    };
    let typecheckDisposition: 'skipped' | 'infrastructure' | undefined;
    if (this.options.integration?.devPrelandingTypecheck !== true) {
      appendFileSync(logPath, `${prelandingTypecheckSkip}\n`);
      typecheckDisposition = 'skipped';
    } else {
      const run =
        this.options.runTypecheck ??
        this.options.runGate ??
        processGroupRunner(
          this.options.integration?.gateTimeoutMs,
          this.options.stateDirectory,
          process.env,
          undefined,
          this.options.policy?.merge,
        );
      for (let attempt = 0; attempt < policy.integration.typecheckAttempts; attempt++) {
        appendFileSync(logPath, `$ ${command.join(' ')} (required root typecheck on ${candidate}, dev ${base})\n`);
        let result: GateResult;
        try {
          result = await run(command, tree, logPath);
        } catch (error) {
          result = {
            passed: false,
            output: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
            timedOut: false,
          };
        }
        assertCandidateIntegrity(
          tree,
          candidate,
          'dev root typecheck',
          logPath,
          this.options.runCandidateGit,
          this.options.policy?.integration,
        );
        if (!result.passed && sqlDeclarationCascadeInfrastructureFailure(result.output, tree, changed)) {
          appendFileSync(logPath, `${prelandingTypecheckInfrastructure}\n${result.output}\n`);
          typecheckDisposition = 'infrastructure';
          break;
        }
        if (
          !compilerInfrastructureFailure(result.output, result.timedOut) ||
          attempt + 1 >= policy.integration.typecheckAttempts
        ) {
          if (!result.passed) return { command, result, kind: 'typecheck' };
          passed.result = result;
          break;
        }
        appendFileSync(logPath, 'Root typecheck infrastructure failure; retrying once on the same candidate\n');
      }
    }
    if (this.options.integration?.devLandingBootCheck !== true) {
      appendFileSync(logPath, 'Landing boot check is off\n');
      return { ...passed, ...(typecheckDisposition ? { typecheckDisposition } : {}) };
    }
    const boot = this.configuredLandingBoot();
    const bootCommand = landingBootCommand(changed, boot, policy.brief);
    if (!boot || !bootCommand) return { ...passed, ...(typecheckDisposition ? { typecheckDisposition } : {}) };
    const timeout = policy.integration.bootCheckTimeoutMs;
    const runBoot =
      this.options.runBootCheck ??
      (this.options.runTypecheck ? undefined : this.options.runGate) ??
      processGroupRunner(timeout, this.options.stateDirectory, process.env, undefined, this.options.policy?.merge);
    const bootFailureFingerprints = (output: string): string[] => {
      const assertion = firstFailure(output, policy.merge).assertion;
      if (!assertion || assertion === 'Gate exited unsuccessfully') return [];
      return [
        ...new Set(
          assertion
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => firstFailure(line, policy.merge).fingerprint),
        ),
      ];
    };
    const bootBaseline = async (): Promise<GateResult> => {
      const key = `dev-landing-boot:${JSON.stringify({
        command: bootCommand,
        timeout,
        attempts: policy.integration.typecheckAttempts,
      })}`;
      const cached = this.options.queue.baseline(base, key);
      if (cached) {
        appendFileSync(
          logPath,
          `Boot check baseline for dev ${base} reused (${cached.passed ? 'passed' : 'failed'})\n`,
        );
        return cached;
      }
      let baseline: GateResult = { passed: false, output: 'Boot check baseline did not run', timedOut: false };
      const baselineWorkspace = this.trainWorkspace(
        resolve(this.options.worktreeRoot, `boot-baseline-${randomUUID()}`),
        base,
        {
          cleanup: { onError: 'throw' },
        },
      );
      const baselineTree = baselineWorkspace.tree;
      try {
        if (
          !existsSync(join(baselineTree, 'node_modules')) &&
          existsSync(join(baselineTree, 'bun.lock')) &&
          existsSync(join(baselineTree, 'package.json'))
        )
          installShared(baselineTree, undefined, undefined, this.options.policy);
        for (let attempt = 0; attempt < policy.integration.typecheckAttempts; attempt++) {
          appendFileSync(logPath, `$ ${bootCommand.join(' ')} (required boot check baseline on dev ${base})\n`);
          try {
            baseline = await runBoot(bootCommand, baselineTree, logPath);
          } catch (error) {
            baseline = {
              passed: false,
              output: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
              timedOut: false,
            };
          }
          assertCandidateIntegrity(
            baselineTree,
            base,
            'dev boot check baseline',
            logPath,
            this.options.runCandidateGit,
            this.options.policy?.integration,
          );
          if (
            !compilerInfrastructureFailure(baseline.output, baseline.timedOut) ||
            attempt + 1 >= policy.integration.typecheckAttempts
          )
            break;
          appendFileSync(logPath, 'Boot check baseline infrastructure failure; retrying once on the same base\n');
        }
      } finally {
        baselineWorkspace.release();
      }
      if (!compilerInfrastructureFailure(baseline.output, baseline.timedOut))
        this.options.queue.saveBaseline(base, key, baseline);
      appendFileSync(logPath, `Boot check baseline on dev ${base} ${baseline.passed ? 'passed' : 'failed'}\n`);
      return baseline;
    };
    let durationMs = 0;
    for (let attempt = 0; attempt < policy.integration.typecheckAttempts; attempt++) {
      const started = Date.now();
      appendFileSync(logPath, `$ ${bootCommand.join(' ')} (required boot check on ${candidate}, dev ${base})\n`);
      let result: GateResult;
      try {
        result = await runBoot(bootCommand, tree, logPath);
      } catch (error) {
        result = {
          passed: false,
          output: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
          timedOut: false,
        };
      }
      durationMs = Date.now() - started;
      appendFileSync(
        logPath,
        `Boot check ${result.passed ? 'passed' : 'failed'} in ${durationMs}ms${result.timedOut ? ' (timed out)' : ''}\n`,
      );
      assertCandidateIntegrity(
        tree,
        candidate,
        'dev boot check',
        logPath,
        this.options.runCandidateGit,
        this.options.policy?.integration,
      );
      if (
        !compilerInfrastructureFailure(result.output, result.timedOut) ||
        attempt + 1 >= policy.integration.typecheckAttempts
      ) {
        if (!result.passed && !compilerInfrastructureFailure(result.output, result.timedOut)) {
          const baseline = await bootBaseline();
          if (!baseline.passed && !compilerInfrastructureFailure(baseline.output, baseline.timedOut)) {
            const existing = new Set(bootFailureFingerprints(baseline.output));
            const candidate = bootFailureFingerprints(result.output);
            if (candidate.length && candidate.every((fingerprint) => existing.has(fingerprint))) {
              appendFileSync(
                logPath,
                `Candidate boot failures are already present on dev base ${base}; landing allowed\n`,
              );
              return {
                command: bootCommand,
                result: { ...result, passed: true },
                kind: 'boot',
                durationMs,
                triggerPaths: boot.paths,
                ...(typecheckDisposition ? { typecheckDisposition } : {}),
              };
            }
          }
        }
        return {
          command: bootCommand,
          result,
          kind: 'boot',
          durationMs,
          triggerPaths: boot.paths,
          ...(typecheckDisposition ? { typecheckDisposition } : {}),
        };
      }
      appendFileSync(logPath, 'Boot check infrastructure failure; retrying once on the same candidate\n');
    }
    throw new Error('Unreachable boot check retry state');
  }

  async run(): Promise<void> {
    await this.queueOwner().run(true);
  }

  /** A detached train returns on initial lease contention; the current owner or a later pump drains the queue. */
  async runWaiting(refreshConfiguration?: TrainConfigurationReloader): Promise<void> {
    await this.queueOwner().run(false, refreshConfiguration);
  }

  /** Background pumps are best-effort and use the same queue owner as explicit runs. */
  async pump(refreshConfiguration?: TrainConfigurationReloader): Promise<void> {
    await this.queueOwner().run(false, refreshConfiguration);
  }

  private queueOwner(): TrainQueue<TrainConfigurationSnapshot> {
    const o = this.options;
    let queueOptions: TrainQueueOptions<TrainConfigurationSnapshot>;
    queueOptions = {
      mainCheckout: o.mainCheckout,
      stateDirectory: o.stateDirectory,
      integrationBranch: o.integrationBranch,
      storagePolicy: o.policy?.storage,
      mergePolicy: o.policy?.merge,
      leasePolicy: o.policy?.leases,
      inboxDirectory: o.inboxDirectory,
      inboxPolicy: o.policy?.inbox,
      batchSize: o.integration?.batchSize,
      codeIsCurrent: o.codeIsCurrent,
      startedCodeVersion: o.startedCodeVersion,
      queue: o.queue,
      fence: o.fence,
      sink: o.sink,
      workspaceFailures: this.workspaceFailures,
      beforeRelease: o.beforeRelease,
      promote: o.promote,
      handOff: o.handOff,
      applyConfiguration: (configuration) => {
        Object.assign(o, configuration);
        queueOptions.integrationBranch = o.integrationBranch;
        queueOptions.storagePolicy = o.policy?.storage;
        queueOptions.mergePolicy = o.policy?.merge;
        queueOptions.leasePolicy = o.policy?.leases;
        queueOptions.inboxDirectory = o.inboxDirectory;
        queueOptions.inboxPolicy = o.policy?.inbox;
        queueOptions.batchSize = o.integration?.batchSize;
      },
      ensureConfigurationRevision: () => {
        o.configurationRevision ??= trainConfigurationRevision(o);
      },
      cloneForRefresh: () => {
        const train = new MergeTrain({ ...this.options });
        train.workspaceFailures = this.workspaceFailures;
        return train.queueOwner();
      },
      integrateBatch: (entries, lane) => this.integrateBatch(entries, lane),
      integrateOrdinary: (entry, lane, handOff, drainDev) => this.integrateOrdinary(entry, lane, handOff, drainDev),
      resolveDevLanding: (pending) => this.resolveDevLanding(pending),
      onAcknowledged: (entry, lane) => {
        const resolution = entry.request.devResolution;
        if (lane !== 'dev' || !o.integrationBranch || !resolution) return;
        const terminal = o.queue.entry(entry.request);
        const landed = terminal?.outcome?.mergedCommit;
        if (
          terminal?.id !== entry.id ||
          terminal.delivered !== 1 ||
          terminal.outcome?.passed !== true ||
          terminal.outcome.stage !== 'merge' ||
          !landed ||
          terminal.request.devResolution?.attempts !== resolution.attempts ||
          terminal.request.devResolution.commit !== resolution.commit
        )
          return;
        pushDevInBackground(
          o.mainCheckout,
          o.stateDirectory,
          o.integrationBranch,
          terminal.outcome.logPath,
          o.policy?.merge,
          {
            ref: devResolutionRef(entry.id, resolution.attempts),
            resolved: resolution.commit,
            landed,
          },
        );
      },
    };
    return new TrainQueue(queueOptions);
  }

  private async integrateBatch(entries: readonly LandingEntry[], lane: 'main' | 'dev'): Promise<BatchLandingResult> {
    const o = this.options;
    const outcomes = new Map<number, GateOutcome>();
    const deferred = new Set<number>();
    const skipped = new Set<number>();
    let pending = [...entries];
    const mainBranch = o.mainBranch ?? 'main';
    const branch = o.integrationBranch!;
    const targetRef = `refs/heads/${branch}`;
    const target = () => this.git(o.mainCheckout, 'rev-parse', targetRef);
    const planner = o.fence as AttemptFence & {
      planIntegration?: (ref: AttemptRef, base: string, commit: string, commits: readonly string[]) => void;
    };

    const createResult = (entry: LandingEntry, logPath: string): GateOutcome => ({
      taskId: entry.request.taskId,
      attempt: entry.request.attempt,
      passed: false,
      stage: 'setup',
      logPath,
      hostMs: 0,
      changedFiles: [],
      diffLines: 0,
    });
    const resetTo = (tree: string, commit: string) => {
      try {
        this.git(tree, 'rebase', '--abort');
      } catch {}
      this.git(tree, 'reset', '--hard', commit);
      this.git(tree, 'clean', '-fdx');
    };
    const orderedOutcomes = () =>
      entries.flatMap((entry) => {
        const outcome = outcomes.get(entry.id);
        return outcome ? [{ entry, outcome: ensureGateOutcomeRefusal(outcome) }] : [];
      });
    const discardIntegratedMembers = (): boolean => {
      const store = o.fence;
      if (!(store instanceof WorkerStore)) return false;
      const integrated = new Set(
        pending
          .filter((entry) => ['integrated', 'merged'].includes(store.task(entry.request.taskId).state))
          .map((entry) => entry.id),
      );
      if (!integrated.size) return false;
      for (const id of integrated) skipped.add(id);
      pending = pending.filter((entry) => !integrated.has(entry.id));
      return true;
    };

    while (pending.length) {
      discardIntegratedMembers();
      if (!pending.length) break;
      const trainTree = resolve(o.worktreeRoot, `train-batch-${randomUUID()}`);
      const logPaths = new Map<number, string>();
      const memberStarted = new Map<number, number>();
      const prepared: PreparedLanding[] = [];
      const localOutcomes = new Map<number, GateOutcome>();
      let base = '';
      let previous = '';
      let workspace: TrainWorkspace | undefined;
      let retry = false;
      let committed = false;
      let stale: LandingEntry | undefined;
      let transpileEvidence: GateOutcome['devTranspile'];
      let kernelImportPassed: GateOutcome['devKernelImport'];
      try {
        for (const entry of pending) {
          const logPath = join(o.stateDirectory, `landing-${entry.id}.log`);
          logPaths.set(entry.id, logPath);
          memberStarted.set(entry.id, Date.now());
          this.initializeLandingLog(logPath);
        }
        if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${mainBranch}`)
          throw new Error('The main checkout must already have main checked out');
        base = target();
        previous = base;
        workspace = this.trainWorkspace(trainTree, base, {
          abort: ['rebase', 'merge'],
          capture: 'create',
          cleanup: {
            onError: 'report',
            report: (error) => {
              for (const logPath of logPaths.values())
                appendFileSync(logPath, `Train tree cleanup deferred: ${trainTree}: ${error}\n`);
            },
          },
        });

        for (const entry of pending) {
          const request = { ...entry.request };
          const logPath = logPaths.get(entry.id)!;
          const result = createResult(entry, logPath);
          const recorded = taskIntegrationTarget(o.stateDirectory, request.taskId, o.policy?.storage);
          const mayRepairFrozen = devMayRepairFrozenAcceptance(lane === 'dev' ? 'integration' : 'main', recorded.kind);
          try {
            o.fence.assertCurrent(request);
          } catch (error) {
            if (!(error instanceof StaleAttemptError)) throw error;
            stale = entry;
            break;
          }
          let tip = this.git(o.mainCheckout, 'rev-parse', '--verify', `${request.branch}^{commit}`);
          let originalBase = this.git(o.mainCheckout, 'merge-base', tip, base);
          const derivedFiles = o.derivedFiles ?? defaultDerivedFiles;
          const frozenAtStart = frozenFilesForTask(o.stateDirectory, request.taskId);
          const frozenPaths = new Set(frozenAtStart.map((file) => file.path));
          const sourcePaths = changedPathsBetween(o.mainCheckout, originalBase, tip, this.options.policy?.merge);
          const sourceFrozenChanges = sourcePaths.filter((path) => frozenPaths.has(path));
          const frozenNotOnTarget = sourceFrozenChanges.filter((path) => {
            const difference = mergeGit(
              o.mainCheckout,
              ['diff', '--quiet', tip, previous, '--', path],
              this.options.policy?.merge,
            );
            if (difference.error || difference.status === null || difference.status > 1)
              throw new Error(
                difference.stderr?.trim() || difference.error?.message || `Cannot compare frozen path ${path}`,
              );
            return difference.status === 1;
          });
          if (frozenNotOnTarget.length) {
            refuseFrozenAcceptanceChange(result, frozenNotOnTarget, logPath);
            result.conflictedFiles = canonicalConflictPaths(frozenNotOnTarget);
            localOutcomes.set(entry.id, result);
            resetTo(trainTree, previous);
            continue;
          }
          let worked = sourcePaths.some((path) => !frozenPaths.has(path));
          if (!worked) {
            const prepared = this.commitDirtySource(request, tip, frozenAtStart, logPath);
            if (prepared.frozenPaths.length) {
              refuseFrozenAcceptanceChange(result, prepared.frozenPaths, logPath);
              result.conflictedFiles = canonicalConflictPaths(prepared.frozenPaths);
              localOutcomes.set(entry.id, result);
              resetTo(trainTree, previous);
              continue;
            }
            if (prepared.committed) {
              tip = prepared.tip;
              originalBase = this.git(o.mainCheckout, 'merge-base', tip, base);
              worked = changedPathsBetween(o.mainCheckout, originalBase, tip, this.options.policy?.merge).some(
                (path) => !frozenPaths.has(path),
              );
            } else {
              acceptAlreadyPresent(result, previous, [], logPath);
              localOutcomes.set(entry.id, result);
              resetTo(trainTree, previous);
              continue;
            }
          }
          this.git(trainTree, 'reset', '--hard', tip);
          this.git(trainTree, 'clean', '-fdx');
          const changedFrozenAtSource = changedFrozenFiles(trainTree, frozenAtStart);
          if (changedFrozenAtSource.length) {
            if (mayRepairFrozen) recordFrozenAcceptanceChange(result, changedFrozenAtSource, logPath);
            else {
              const changedFrozenOnTarget = new Set(
                frozenFilesModifiedAtCommit(trainTree, previous, frozenAtStart, this.options.policy?.merge),
              );
              refuseFrozenAcceptanceChange(result, changedFrozenAtSource, logPath);
              // Keep the historical path diagnostic for a worker-only frozen-file change. If the target also
              // changed that immutable input, the typed refusal is the complete cause and this is not a Git conflict.
              const workerOnlyFrozenChanges = changedFrozenAtSource.filter((path) => !changedFrozenOnTarget.has(path));
              if (workerOnlyFrozenChanges.length)
                result.conflictedFiles = canonicalConflictPaths(workerOnlyFrozenChanges);
              localOutcomes.set(entry.id, result);
              resetTo(trainTree, previous);
              continue;
            }
          }
          if (!worked) {
            acceptAlreadyPresent(result, previous, [], logPath);
            localOutcomes.set(entry.id, result);
            resetTo(trainTree, previous);
            continue;
          }

          try {
            rebaseOnto(
              trainTree,
              previous,
              originalBase,
              logPath,
              derivedFiles,
              request.declaredPaths,
              (this.options.policy ?? defaultPolicy).brief,
              this.options.policy?.merge,
            );
          } catch (error) {
            const conflicts = unmergedFiles(trainTree, this.options.policy?.merge);
            if (conflicts.length) {
              const context = makeRebaseConflictContext(previous, request.workerCommit ?? tip, conflicts);
              if (context) result.rebaseConflict = context;
            }
            if (error instanceof WorkerConflictError) {
              if (o.trainResolver) {
                result.firstFailure = firstFailure(error.message, this.options.policy?.merge);
                const resolution = this.devResolutionHandoff(entry, result, previous, [error.path]);
                resetTo(trainTree, previous);
                return {
                  outcomes: orderedOutcomes(),
                  deferredIds: [...deferred],
                  skippedIds: [...skipped],
                  resolution,
                };
              }
              if (error.detail || previous !== base) refuseRebaseConflict(result, error.path, error.message, logPath);
              else acceptAlreadyPresent(result, previous, [error.path], logPath);
              result.conflictResolution = {
                method: 'worker',
                tokens: request.devResolution?.tokens ?? emptyTokens(),
                attempts: request.devResolution?.attempts ?? 0,
              };
              appendFileSync(
                logPath,
                `Dev landing conflict method=worker; resolver attempts=${result.conflictResolution.attempts}; tokens=${JSON.stringify(result.conflictResolution.tokens)}\n`,
              );
              localOutcomes.set(entry.id, result);
              try {
                this.git(trainTree, 'rebase', '--abort');
              } catch {}
              resetTo(trainTree, previous);
              continue;
            }
            // Deferral is for a conflict with an earlier member of this batch. First in its batch, the landing
            // conflicts with dev itself and only its worker can resolve that: deferred again every round, a busy
            // queue kept one landing waiting 3 h 41 min with no outcome.
            if (conflicts.length && previous !== base) {
              appendFileSync(
                logPath,
                `Deferred until a later batch round; rebase conflicts: ${conflicts.join(', ')}\n`,
              );
              deferred.add(entry.id);
            } else if (conflicts.length) {
              result.stage = 'rebase';
              result.conflictedFiles = canonicalConflictPaths(conflicts);
              result.firstFailure = firstFailure(String(error), this.options.policy?.merge);
              if (o.trainResolver) {
                const resolution = this.devResolutionHandoff(entry, result, previous, conflicts);
                resetTo(trainTree, previous);
                return {
                  outcomes: orderedOutcomes(),
                  deferredIds: [...deferred],
                  skippedIds: [...skipped],
                  resolution,
                };
              }
              result.conflictResolution = {
                method: 'worker',
                tokens: request.devResolution?.tokens ?? emptyTokens(),
                attempts: request.devResolution?.attempts ?? 0,
              };
              appendFileSync(
                logPath,
                `Dev landing conflict method=worker; resolver attempts=${result.conflictResolution.attempts}; tokens=${JSON.stringify(result.conflictResolution.tokens)}\n`,
              );
              appendFileSync(logPath, `Rebase conflicts with dev: ${conflicts.join(', ')}\n`);
              localOutcomes.set(entry.id, result);
            } else {
              result.stage = 'rebase';
              result.firstFailure = firstFailure(String(error), this.options.policy?.merge);
              appendFileSync(logPath, `${String(error)}\n`);
              localOutcomes.set(entry.id, result);
            }
            resetTo(trainTree, previous);
            continue;
          }

          const frozen = frozenFilesForTask(o.stateDirectory, request.taskId);
          const changedFrozen = changedFrozenFiles(trainTree, frozen);
          if (changedFrozen.length) {
            if (mayRepairFrozen) recordFrozenAcceptanceChange(result, changedFrozen, logPath);
            else {
              refuseFrozenAcceptanceChange(result, changedFrozen, logPath);
              localOutcomes.set(entry.id, result);
              resetTo(trainTree, previous);
              continue;
            }
          }

          result.stage = 'scope';
          result.changedFiles = changedFiles(trainTree, previous, this.options.policy?.merge);
          result.diffLines = diffLineCount(trainTree, previous, undefined, this.options.policy?.merge);
          result.nonGeneratedChangedFiles = nonGeneratedFiles(
            trainTree,
            result.changedFiles,
            this.options.policy?.merge,
          );
          result.nonGeneratedDiffLines = diffLineCount(
            trainTree,
            previous,
            result.nonGeneratedChangedFiles,
            this.options.policy?.merge,
          );
          try {
            this.checkScope(
              result.changedFiles.filter(
                (path) => !derivedForPath(path, derivedFiles, (this.options.policy ?? defaultPolicy).brief).length,
              ),
              request,
              logPath,
            );
          } catch (error) {
            result.firstFailure = firstFailure(String(error), this.options.policy?.merge);
            localOutcomes.set(entry.id, result);
            resetTo(trainTree, previous);
            continue;
          }

          const formatCommand = o.formatCommand ?? [
            resolve(o.mainCheckout, 'node_modules/.bin/oxfmt'),
            ...FORMAT_FLAGS,
          ];
          const formatFiles = result.changedFiles.filter((path) => existsSync(join(trainTree, path)));
          const formatterAvailable =
            !formatCommand[0]!.endsWith('/node_modules/.bin/oxfmt') || existsSync(formatCommand[0]!);
          if (formatFiles.length && formatterAvailable) {
            const formatted = spawnSync(formatCommand[0]!, [...formatCommand.slice(1), ...formatFiles], {
              cwd: trainTree,
              encoding: 'utf8',
            });
            const output = `${formatted.stdout ?? ''}${formatted.stderr ?? ''}`;
            appendFileSync(logPath, `$ ${[...formatCommand, ...formatFiles].join(' ')} (cwd: ${trainTree})\n${output}`);
            if (formatted.status !== 0) {
              result.stage = 'setup';
              result.firstFailure = firstFailure(
                `Formatter failed: ${output || formatted.error?.message || 'command failed'}`,
                this.options.policy?.merge,
              );
              localOutcomes.set(entry.id, result);
              resetTo(trainTree, previous);
              continue;
            }
            if (spawnSync('git', ['diff', '--quiet', 'HEAD', '--'], { cwd: trainTree }).status !== 0) {
              this.git(trainTree, 'add', '--', ...formatFiles);
              this.git(trainTree, 'commit', '-m', `style: format ${request.taskId}`);
            }
            result.changedFiles = changedFiles(trainTree, previous, this.options.policy?.merge);
            result.diffLines = diffLineCount(trainTree, previous, undefined, this.options.policy?.merge);
            result.nonGeneratedChangedFiles = nonGeneratedFiles(
              trainTree,
              result.changedFiles,
              this.options.policy?.merge,
            );
            result.nonGeneratedDiffLines = diffLineCount(
              trainTree,
              previous,
              result.nonGeneratedChangedFiles,
              this.options.policy?.merge,
            );
            try {
              this.checkScope(
                result.changedFiles.filter(
                  (path) => !derivedForPath(path, derivedFiles, (this.options.policy ?? defaultPolicy).brief).length,
                ),
                request,
                logPath,
              );
            } catch (error) {
              result.stage = 'scope';
              result.firstFailure = firstFailure(String(error), this.options.policy?.merge);
              localOutcomes.set(entry.id, result);
              resetTo(trainTree, previous);
              continue;
            }
          }

          const candidate = this.git(trainTree, 'rev-parse', 'HEAD');
          const taskPaths = changedPathsBetween(o.mainCheckout, originalBase, tip, this.options.policy?.merge);
          const delta = candidateDeltaOnTarget(
            trainTree,
            previous,
            tip,
            candidate,
            taskPaths,
            this.options.policy?.merge,
          );
          if (delta.kind === 'already-present' || (lane === 'main' && delta.kind === 'partial-no-effect')) {
            acceptAlreadyPresent(result, previous, delta.paths, logPath);
            localOutcomes.set(entry.id, result);
            resetTo(trainTree, previous);
            continue;
          }
          const commits = this.git(trainTree, 'rev-list', '--reverse', `${previous}..${candidate}`)
            .split('\n')
            .filter(Boolean);
          prepared.push({ entry, result, base: previous, candidate, commits, started: memberStarted.get(entry.id)! });
          previous = candidate;
        }

        if (stale) {
          skipped.add(stale.id);
          pending = pending.filter((entry) => entry.id !== stale!.id);
          retry = true;
          continue;
        }
        if (target() !== base) {
          retry = true;
          continue;
        }
        if (!prepared.length) {
          if (target() !== base) {
            retry = true;
            continue;
          }
          for (const outcome of localOutcomes.values()) {
            try {
              o.fence.assertCurrent(outcome);
            } catch (error) {
              if (!(error instanceof StaleAttemptError)) throw error;
              const staleEntry = pending.find((entry) => entry.request.taskId === error.ref.taskId);
              if (staleEntry) {
                skipped.add(staleEntry.id);
                pending = pending.filter((entry) => entry.id !== staleEntry.id);
                retry = true;
                break;
              }
              throw error;
            }
          }
          if (retry) continue;
          for (const [id, outcome] of localOutcomes) {
            outcome.hostMs = Date.now() - memberStarted.get(id)!;
            outcomes.set(id, outcome);
          }
          for (const id of deferred) outcomes.delete(id);
          return {
            outcomes: orderedOutcomes(),
            deferredIds: [...deferred],
            skippedIds: [...skipped],
          };
        }

        // The final rebased tree includes conflict resolution and formatting. It receives the configured
        // prelanding typecheck, then the policy boot check when changed paths match; other verification
        // runs after integration in the independent verifier.
        let finalCandidate = prepared[prepared.length - 1]!.candidate;
        const batchLog = logPaths.get(prepared[0]!.entry.id)!;
        this.git(trainTree, 'reset', '--hard', prepared[prepared.length - 1]!.candidate);
        const returnRepair = (owner: PreparedLanding, handoff: DevLandingTranspileHandoff) => {
          for (const member of prepared) if (member.entry.id !== owner.entry.id) deferred.add(member.entry.id);
          for (const [id, outcome] of localOutcomes) outcomes.set(id, outcome);
          appendFileSync(
            owner.result.logPath,
            `Candidate ${finalCandidate} was not published; returning its ${handoff.guard} repair to task ${owner.entry.request.taskId} attempt ${owner.entry.request.attempt}.\n`,
          );
          return {
            outcomes: orderedOutcomes(),
            deferredIds: [...deferred],
            skippedIds: [...skipped],
            transpileHandoff: handoff,
          };
        };
        if (lane === 'dev') {
          // Returns a repair to its source owner and defers the other members of the batch.
          let finalChangedFiles = changedPathsBetween(trainTree, base, finalCandidate, this.options.policy?.merge);
          // The dumps are composed into the final candidate before the compiler check, so the check sees what publishes.
          const schemaOwner =
            prepared.find((member) =>
              member.result.changedFiles.some((path) => matchesPath(path, SCHEMA_MIGRATION_PATHS)),
            ) ?? prepared[0]!;
          const schema = await regenerateLandingSchema({
            cwd: trainTree,
            changedFiles: finalChangedFiles,
            taskId: schemaOwner.entry.request.taskId,
            logPath: batchLog,
            policy: this.options.policy?.merge,
          });
          if (schema.outcome === 'committed') {
            finalCandidate = schema.candidate;
            const last = prepared[prepared.length - 1]!;
            last.candidate = finalCandidate;
            last.commits = this.git(trainTree, 'rev-list', '--reverse', `${last.base}..${finalCandidate}`)
              .split('\n')
              .filter(Boolean);
            recountCandidate(last.result, trainTree, last.base, this.options.policy?.merge);
            finalChangedFiles = changedPathsBetween(trainTree, base, finalCandidate, this.options.policy?.merge);
          }
          const transpiled = await transpileLandingCandidate({
            cwd: trainTree,
            base,
            candidate: finalCandidate,
            changedFiles: finalChangedFiles,
            logPath: batchLog,
          });
          let staleDuringTranspile: LandingEntry | undefined;
          for (const member of prepared) {
            try {
              o.fence.assertCurrent(member.entry.request);
            } catch (error) {
              if (!(error instanceof StaleAttemptError)) throw error;
              staleDuringTranspile = member.entry;
              break;
            }
          }
          if (staleDuringTranspile) {
            skipped.add(staleDuringTranspile.id);
            pending = pending.filter((entry) => entry.id !== staleDuringTranspile!.id);
            retry = true;
            continue;
          }
          if (target() !== base) {
            retry = true;
            continue;
          }
          if (schema.outcome === 'diagnostic')
            return returnRepair(
              schemaOwner,
              schemaHandoff(
                schemaOwner.entry,
                schemaOwner.entry.request.workerCommit ?? finalCandidate,
                base,
                finalChangedFiles,
                schema,
              ),
            );
          if (transpiled.outcome === 'diagnostic') {
            const location = transpiled.diagnostic?.file;
            const owner =
              (location
                ? prepared.find((member) =>
                    member.result.changedFiles.some((path) => resolve(trainTree, path) === resolve(location)),
                  )
                : undefined) ?? prepared[0]!;
            return returnRepair(
              owner,
              transpileHandoff(
                owner.entry,
                owner.entry.request.workerCommit ?? finalCandidate,
                finalChangedFiles,
                transpiled,
              ),
            );
          }
          if (transpiled.outcome === 'unavailable') {
            this.recordUnavailableDevTranspile(prepared[0]!.entry.request, transpiled);
            throw new LandingTranspileUnavailableError(transpiled);
          }
          if (transpiled.outcome === 'passed') transpileEvidence = devTranspileEvidence(transpiled);
          const architecture = await checkLandingArchitectureCandidate({
            cwd: trainTree,
            base,
            candidate: finalCandidate,
            changedFiles: finalChangedFiles,
            logPath: batchLog,
          });
          let staleDuringArchitecture: LandingEntry | undefined;
          for (const member of prepared) {
            try {
              o.fence.assertCurrent(member.entry.request);
            } catch (error) {
              if (!(error instanceof StaleAttemptError)) throw error;
              staleDuringArchitecture = member.entry;
              break;
            }
          }
          if (staleDuringArchitecture) {
            skipped.add(staleDuringArchitecture.id);
            pending = pending.filter((entry) => entry.id !== staleDuringArchitecture!.id);
            retry = true;
            continue;
          }
          if (target() !== base) {
            retry = true;
            continue;
          }
          if (architecture.outcome === 'unavailable') {
            this.recordDevArchitectureCheck(prepared[0]!.entry.request, architecture, 'unavailable');
            throw new LandingArchitectureUnavailableError(architecture);
          }
          if (architecture.diagnostics.some((line) => !landableArchitectureViolation(line))) {
            const owner = architectureOwner(
              prepared,
              (member) => member.result.changedFiles,
              trainTree,
              architecture.diagnostics,
            );
            return returnRepair(
              owner,
              architectureHandoff(
                owner.entry,
                owner.entry.request.workerCommit ?? finalCandidate,
                finalChangedFiles,
                architecture,
              ),
            );
          }
          await this.recordDevArchitecture(
            trainTree,
            finalCandidate,
            architecture,
            prepared.map((member) => ({
              taskId: member.entry.request.taskId,
              changedFiles: member.result.changedFiles,
            })),
            batchLog,
          );
          this.recordDevArchitectureCheck(prepared[0]!.entry.request, architecture, architecture.outcome);
        }
        if (
          !existsSync(join(trainTree, 'node_modules')) &&
          existsSync(join(trainTree, 'bun.lock')) &&
          existsSync(join(trainTree, 'package.json'))
        )
          installShared(trainTree, undefined, undefined, this.options.policy);
        // Off by default: a cold throwaway database and SQL analysis took 265-448 s per candidate (2026-11-05) and
        // held every landing behind it. Turn it on once it reuses warm state.
        if (lane === 'dev') {
          const importedFiles = changedPathsBetween(trainTree, base, finalCandidate, this.options.policy?.merge);
          // Off unless integration.devKernelImport: a cold throwaway database and SQL analysis took 265-448 s per
          // candidate on 2026-11-05 and held every landing behind it. Re-enable once it reuses warm state.
          const imported = await importLandingKernelCandidate({
            cwd: trainTree,
            base,
            candidate: finalCandidate,
            changedFiles: this.kernelImportFiles(importedFiles),
            logPath: batchLog,
          });
          let staleDuringImport: LandingEntry | undefined;
          for (const member of prepared) {
            try {
              o.fence.assertCurrent(member.entry.request);
            } catch (error) {
              if (!(error instanceof StaleAttemptError)) throw error;
              staleDuringImport = member.entry;
              break;
            }
          }
          if (staleDuringImport) {
            skipped.add(staleDuringImport.id);
            pending = pending.filter((entry) => entry.id !== staleDuringImport!.id);
            retry = true;
            continue;
          }
          if (target() !== base) {
            retry = true;
            continue;
          }
          if (imported.outcome === 'diagnostic') {
            const owner = kernelImportOwner(prepared, (member) => member.result.changedFiles, trainTree, imported);
            return returnRepair(
              owner,
              kernelImportHandoff(
                owner.entry,
                owner.entry.request.workerCommit ?? finalCandidate,
                importedFiles,
                imported,
              ),
            );
          }
          if (imported.outcome === 'unavailable') {
            this.recordUnavailableDevKernelImport(prepared[0]!.entry.request, imported);
            throw new LandingKernelImportUnavailableError(imported);
          }
          if (imported.outcome === 'passed') kernelImportPassed = kernelImportEvidence(imported);
        }
        const {
          command,
          result: checked,
          kind,
          durationMs,
          triggerPaths,
          typecheckDisposition,
        } = await this.checkDevCandidate(trainTree, base, finalCandidate, batchLog);
        for (const member of prepared) {
          if (member.entry.id !== prepared[0]!.entry.id) {
            if (typecheckDisposition === 'skipped')
              appendFileSync(member.result.logPath, `${prelandingTypecheckSkip}\n`);
            if (typecheckDisposition === 'infrastructure')
              appendFileSync(member.result.logPath, `${prelandingTypecheckInfrastructure}\n`);
          }
          appendFileSync(
            member.result.logPath,
            kind === 'boot'
              ? `Boot check ${checked.passed ? 'passed' : 'failed'} in ${durationMs ?? 0}ms${checked.timedOut ? ' (timed out)' : ''}\n${checked.output}`
              : `Root typecheck ${checked.passed ? 'passed' : 'failed'}${checked.timedOut ? ' (timed out)' : ''}\n${checked.output}`,
          );
        }
        let staleAfterGate: LandingEntry | undefined;
        for (const member of pending) {
          try {
            o.fence.assertCurrent(member.request);
          } catch (error) {
            if (!(error instanceof StaleAttemptError)) throw error;
            staleAfterGate = member;
            break;
          }
        }
        if (staleAfterGate) {
          skipped.add(staleAfterGate.id);
          pending = pending.filter((entry) => entry.id !== staleAfterGate!.id);
          retry = true;
          continue;
        }
        if (target() !== base) {
          retry = true;
          continue;
        }
        if (!checked.passed) {
          const output =
            checked.output ||
            (kind === 'boot' ? 'Boot check failed without output' : 'Root typecheck failed without compiler output');
          const scoped =
            kind === 'boot' && triggerPaths?.length
              ? prepared.filter((member) =>
                  member.result.changedFiles.some((path) =>
                    matchesPath(path, triggerPaths, (this.options.policy ?? defaultPolicy).brief),
                  ),
                )
              : prepared;
          const namedOwners = scoped.filter((member) =>
            member.result.changedFiles.some((path) => compilerOutputMatchesPath(output, trainTree, path)),
          );
          const workspaceOwners = scoped.filter((member) =>
            member.result.changedFiles.some((file) => {
              let directory = join(trainTree, file);
              while (directory.startsWith(`${trainTree}/`) && directory !== trainTree) {
                directory = dirname(directory);
                const manifest = join(directory, 'package.json');
                if (!existsSync(manifest)) continue;
                try {
                  const name = (JSON.parse(readFileSync(manifest, 'utf8')) as { name?: unknown }).name;
                  if (typeof name === 'string' && output.includes(`Workspace ${name} finished`)) return true;
                } catch {
                  return false;
                }
              }
              return false;
            }),
          );
          const owners = namedOwners.length
            ? namedOwners
            : workspaceOwners.length
              ? workspaceOwners
              : scoped.length
                ? scoped
                : prepared;
          const ownerIds = new Set(owners.map((member) => member.entry.id));
          const required = kind === 'boot' ? 'Required boot check failed' : 'Required root typecheck failed';
          for (const member of prepared) {
            if (!ownerIds.has(member.entry.id)) {
              deferred.add(member.entry.id);
              continue;
            }
            member.result.stage = 'gate';
            member.result.firstFailure = firstFailure(output, this.options.policy?.merge);
            member.result.failedCommand = [...command];
            member.result.timedOut = checked.timedOut;
            appendFileSync(member.result.logPath, `\n${required}:\n${output}\n`);
            outcomes.set(member.entry.id, member.result);
          }
          for (const [id, outcome] of localOutcomes) outcomes.set(id, outcome);
          return {
            outcomes: orderedOutcomes(),
            deferredIds: [...deferred],
            skippedIds: [...skipped],
          };
        }
        for (const member of prepared) {
          planner.planIntegration?.(member.entry.request, member.base, member.candidate, member.commits);
          o.queue.candidate(member.entry.id, member.candidate);
        }
        if (target() !== base) {
          retry = true;
          continue;
        }
        if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${mainBranch}`)
          throw new Error('Main checkout HEAD changed while integrating');
        const commitBatchMerge = o.fence.commitBatchMerge;
        if (!commitBatchMerge) throw new Error('Attempt fence does not support atomic batch landing');
        const head = prepared[prepared.length - 1]!.candidate;
        const advanced = commitBatchMerge.call(
          o.fence,
          prepared.map((member) => ({ ...member.entry.request, commit: member.candidate })),
          () => {
            if (target() !== base) return '';
            if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${mainBranch}`)
              throw new Error('Main checkout HEAD changed');
            o.beforeIntegrationAdvance?.();
            assertCandidateIntegrity(
              trainTree,
              head,
              'dev root typecheck before batch ref advance',
              logPaths.get(prepared[0]!.entry.id)!,
              o.runCandidateGit,
              o.policy?.integration,
            );
            try {
              this.git(o.mainCheckout, 'update-ref', targetRef, head, base);
            } catch (error) {
              if (target() !== base) return '';
              throw error;
            }
            return head;
          },
        );
        if (!advanced) {
          retry = true;
          continue;
        }
        committed = true;
        for (const member of prepared) {
          if (member === prepared[0] && transpileEvidence) member.result.devTranspile = transpileEvidence;
          if (member === prepared[0] && kernelImportPassed) member.result.devKernelImport = kernelImportPassed;
          const request = member.entry.request;
          if (request.devResolution && o.trainResolver)
            o.trainResolver.devConflictLanded(
              request,
              request.workerCommit ?? this.git(o.mainCheckout, 'rev-parse', `${request.branch}^{commit}`),
              head,
            );
        }
        pushDevInBackground(
          o.mainCheckout,
          o.stateDirectory,
          branch,
          logPaths.get(prepared[0]!.entry.id)!,
          this.options.policy?.merge,
        );
        for (const [id, outcome] of localOutcomes) {
          outcome.hostMs = Date.now() - memberStarted.get(id)!;
          outcomes.set(id, outcome);
        }
        for (const member of prepared) {
          member.result.passed = true;
          member.result.stage = 'merge';
          member.result.mergedCommit = head;
          member.result.hostMs = Date.now() - member.started;
          this.notifyOwnersOfOutsideChanges(
            member.entry.request,
            outsideScope(
              (member.result.changedFiles ?? []).filter(
                (path) =>
                  !derivedForPath(
                    path,
                    o.derivedFiles ?? defaultDerivedFiles,
                    (this.options.policy ?? defaultPolicy).brief,
                  ).length,
              ),
              member.entry.request.declaredPaths,
            ),
            head,
            branch,
            member.result.logPath,
          );
          outcomes.set(member.entry.id, member.result);
        }
        for (const id of deferred) outcomes.delete(id);
        return {
          outcomes: orderedOutcomes(),
          deferredIds: [...deferred],
          skippedIds: [...skipped],
        };
      } catch (error) {
        if (committed) throw error;
        if (
          error instanceof LandingTranspileUnavailableError ||
          error instanceof LandingArchitectureUnavailableError ||
          error instanceof LandingKernelImportUnavailableError ||
          error instanceof LandingTranspileInterruptedError ||
          error instanceof LandingArchitectureInterruptedError
        )
          throw error;
        if (error instanceof StaleAttemptError) {
          const staleEntry = pending.find(
            (entry) => entry.request.taskId === error.ref.taskId && entry.request.attempt === error.ref.attempt,
          );
          if (!staleEntry) throw error;
          skipped.add(staleEntry.id);
          pending = pending.filter((entry) => entry.id !== staleEntry.id);
          retry = true;
        } else if (String(error).includes('attempt already integrated') && discardIntegratedMembers()) {
          retry = true;
        } else {
          const message = String(error);
          for (const entry of pending) {
            const logPath = logPaths.get(entry.id)!;
            appendFileSync(logPath, `${message}\n`);
            const result = createResult(entry, logPath);
            result.stage = 'setup';
            result.firstFailure = firstFailure(message, this.options.policy?.merge);
            result.hostMs = Date.now() - memberStarted.get(entry.id)!;
            outcomes.set(entry.id, result);
          }
          for (const [id, outcome] of localOutcomes) outcomes.set(id, outcome);
          return { outcomes: orderedOutcomes(), deferredIds: [...deferred], skippedIds: [...skipped] };
        }
      } finally {
        workspace?.release();
      }
      if (retry) continue;
    }
    return { outcomes: orderedOutcomes(), deferredIds: [...deferred], skippedIds: [...skipped] };
  }

  /** Main may borrow idle dev custody, but product work always gets the next turn. */
  private controlPlaneSourceFork(request: LandingRequest, sourceTip: string): string | undefined {
    const o = this.options;
    const mainBranch = o.mainBranch ?? 'main';
    const published = this.readControlPlaneRecord(request);
    const exactPublishedSource =
      published?.mainBranch === mainBranch &&
      published.source?.branch === request.branch &&
      published.source?.commit === sourceTip;
    // Recovery must retain the original fork even after the source is already represented on main.
    const fork = this.git(
      o.mainCheckout,
      'merge-base',
      sourceTip,
      exactPublishedSource ? published.mainExpected : `refs/heads/${mainBranch}`,
    );
    const changes = changedPathsBetween(o.mainCheckout, fork, sourceTip, o.policy?.merge);
    return exactPublishedSource || (changes.length > 0 && changes.every((path) => path.startsWith(CONTROL_PLANE_PATH)))
      ? fork
      : undefined;
  }

  private async integrateOrdinary(
    entry: LandingEntry,
    lane: 'main' | 'dev',
    handOff: () => Promise<void>,
    drainDev: () => Promise<void>,
  ): Promise<GateOutcome | DevResolutionHandoff | DevLandingTranspileHandoff | undefined> {
    const o = this.options;
    if (
      lane !== 'main' ||
      o.integrationBranch === undefined ||
      !controlPlaneReleaseBrief(taskIntegrationTarget(o.stateDirectory, entry.request.taskId, o.policy?.storage))
    )
      return this.integrate(entry);
    const source = this.git(o.mainCheckout, 'rev-parse', `${entry.request.branch}^{commit}`);
    // A release brief may retain an authorized product repair. Its actual source follows the normal dev route,
    // including resolver handoffs, rather than entering custody that only permits a control-plane main release.
    if (this.controlPlaneSourceFork(entry.request, source) === undefined) return this.integrate(entry);

    const devPending = () => o.queue.nextBatch(1, [], 'dev').length > 0;
    const policy = o.policy ?? defaultPolicy;
    const timeoutMs = o.controlPlaneDevLeaseTimeoutMs ?? policy.controlPlane.devLeaseWaitMs;
    validateDevLaneWait(timeoutMs, policy.controlPlane);
    const deadline = performance.now() + timeoutMs;
    for (;;) {
      o.fence.assertCurrent(entry.request);
      if (o.codeIsCurrent && !o.codeIsCurrent()) return;
      if (devPending()) {
        // The initial dev drain may have found another owner. Use the same native lane again, never take its lease
        // ahead of its backlog. A live owner remains responsible for its own shutdown queue recheck.
        await drainDev();
        if (devPending()) {
          const remaining = deadline - performance.now();
          if (remaining <= 0) return;
          await new Promise((resolve) => setTimeout(resolve, Math.min(policy.controlPlane.pollMs, remaining)));
          continue;
        }
      }
      let lease: ReturnType<typeof acquireDirectoryLease>;
      try {
        lease = acquireDirectoryLease(
          join(o.stateDirectory, 'train.lease'),
          this.options.policy?.leases,
          this.options.startedCodeVersion ? { codeVersion: this.options.startedCodeVersion } : undefined,
        );
      } catch (error) {
        if (!(error instanceof LeaseHeldError)) throw error;
        const remaining = deadline - performance.now();
        if (remaining <= 0) {
          appendFileSync(
            join(o.stateDirectory, `landing-${entry.id}.log`),
            `Control-plane release deferred: dev train lease held after waiting ${timeoutMs}ms; request remains pending\n`,
          );
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(policy.controlPlane.pollMs, remaining)));
        continue;
      }
      let yielded = false;
      let devLeaseReleased = false;
      const releaseDevLease = () => {
        if (devLeaseReleased) return;
        devLeaseReleased = true;
        lease.release();
      };
      try {
        o.fence.assertCurrent(entry.request);
        if (o.codeIsCurrent && !o.codeIsCurrent()) return;
        return await this.runOrdinaryProof(
          entry,
          () => {
            yielded = true;
          },
          releaseDevLease,
        );
      } finally {
        releaseDevLease();
        // The initial idle dev drain may have returned before a request arrived. Once proof commands settle, give
        // queued product work its normal native-lane turn even when queue arrival did not interrupt the proof.
        if (yielded || devPending()) await drainDev();
      }
    }
  }

  private async runOrdinaryProof(
    entry: LandingEntry,
    onYield: () => void,
    releaseDevLease: () => void,
  ): Promise<GateOutcome | DevLandingTranspileHandoff | undefined> {
    const o = this.options;
    const path = join(o.stateDirectory, `control-plane-proof-${entry.id}.json`);
    const history = existsSync(path)
      ? (JSON.parse(readFileSync(path, 'utf8')) as { version: number; attempts: OrdinaryProofAttempt[] })
      : { version: 1, attempts: [] as OrdinaryProofAttempt[] };
    if (history.version !== 1 || !Array.isArray(history.attempts))
      throw new Error('Invalid ordinary control-plane proof journal');
    const save = () => {
      const temporary = `${path}.${randomUUID()}.tmp`;
      writeFileSync(temporary, `${JSON.stringify(history, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporary, path);
    };
    const source = this.git(o.mainCheckout, 'rev-parse', `refs/heads/${entry.request.branch}`);
    const snapshot = this.controlPlaneSnapshot(o.mainBranch ?? 'main');
    const previous = history.attempts.at(-1);
    if (previous?.status === 'running') {
      // A new lease owner cannot inherit a partially run proof from a crashed controller.
      previous.status = 'interrupted';
      previous.reason = 'Previous controller exited before proof completion';
      appendFileSync(previous.logPath, `${previous.reason}; proof remains non-green\n`);
      save();
    }
    if (previous?.source === source) {
      // A real assertion failure belongs to its source owner, regardless of unrelated dev progress.
      if (previous.status === 'finished' && previous.outcome && !previous.outcome.passed) return previous.outcome;
      if (previous.status === 'interrupted' && JSON.stringify(previous.snapshot) === JSON.stringify(snapshot)) return;
    }
    const attempts = history.attempts.filter((attempt) => attempt.source === source);
    const logPath = join(o.stateDirectory, `landing-${entry.id}-proof-${history.attempts.length + 1}.log`);
    if (attempts.length >= (o.policy ?? defaultPolicy).controlPlane.proofAttempts) {
      const count = (o.policy ?? defaultPolicy).controlPlane.proofAttempts;
      const output = `Control-plane proof interrupted ${count === 3 ? 'three' : count} times for this source; owning source decision required`;
      appendFileSync(previous!.logPath, `${output}\n`);
      return {
        ...entry.request,
        passed: false,
        stage: 'gate',
        firstFailure: firstFailure(output, this.options.policy?.merge),
        logPath: previous!.logPath,
        hostMs: 0,
        changedFiles: [],
        diffLines: 0,
      };
    }
    const attempt: OrdinaryProofAttempt = { source, snapshot, logPath, status: 'running' };
    history.attempts.push(attempt);
    save();
    // The dev lane protects the captured refs only. Main proof has its own lane and must not hold
    // product landing custody for the duration of a slow native command.
    releaseDevLease();
    const controller = new AbortController();
    let failure: (GateResult & { failedCommand: readonly string[] }) | undefined;
    const observe = () => {
      if (controller.signal.aborted) return;
      try {
        o.fence.assertCurrent(entry.request);
      } catch (error) {
        controller.abort(error);
      }
    };
    const checkpoint = () => {
      observe();
      // Stale code lets the command already running finish; the next boundary hands the request to a current controller.
      if (o.codeIsCurrent && !o.codeIsCurrent())
        controller.abort(
          new ControlPlaneProofInterrupted('Control-plane code changed; current controller must hand off'),
        );
      controller.signal.throwIfAborted();
      if (this.git(o.mainCheckout, 'rev-parse', `refs/heads/${entry.request.branch}`) !== source) {
        const error = new Error(
          'Accepted control-plane source ref changed during proof; owning source decision required',
        );
        controller.abort(error);
        throw error;
      }
    };
    const custody: OrdinaryProofCustody = {
      signal: controller.signal,
      logPath,
      checkpoint,
      capture(candidate, snapshot) {
        const spent = attempts.reduce((total, prior) => total + Math.max(1, prior.validations ?? 0), 0);
        if (spent + (attempt.validations ?? 0) >= (o.policy ?? defaultPolicy).controlPlane.candidateValidations)
          throw new Error(
            `Control-plane source exhausted ${(o.policy ?? defaultPolicy).controlPlane.candidateValidations === 5 ? 'five' : (o.policy ?? defaultPolicy).controlPlane.candidateValidations} candidate validations; owning source decision required`,
          );
        attempt.validations = (attempt.validations ?? 0) + 1;
        attempt.candidate = candidate;
        attempt.snapshot = snapshot;
        save();
      },
      run: (runner) => async (argv, cwd, log) => {
        checkpoint();
        const result = await runner(argv, cwd, log, { signal: controller.signal });
        // Preserve an assertion that completed before cancellation. A runner terminated by the
        // controller's signal is only cancellation evidence and is not retained as a proof failure.
        if (!result.passed && !controller.signal.aborted) failure ??= { ...result, failedCommand: [...argv] };
        checkpoint();
        return result;
      },
    };
    const timer = setInterval(
      () => {
        try {
          observe();
        } catch (error) {
          controller.abort(error);
        }
      },
      (o.policy ?? defaultPolicy).controlPlane.pollMs,
    );
    try {
      const integrated = await this.integrate(entry, custody);
      if (isDevResolutionHandoff(integrated))
        throw new Error('Control-plane proof cannot be handed off to the dev resolver');
      if (isDevLandingTranspileHandoff(integrated)) return integrated;
      const outcome = integrated;
      attempt.status = 'finished';
      attempt.outcome = outcome;
      save();
      return outcome;
    } catch (error) {
      attempt.status = 'interrupted';
      attempt.reason = String(error);
      appendFileSync(logPath, `${error}; proof remains non-green, no publication or reusable proof\n`);
      if (failure) {
        // Do not turn an observed assertion failure into a new proof admission merely because dev also arrived.
        const outcome: GateOutcome = {
          taskId: entry.request.taskId,
          attempt: entry.request.attempt,
          passed: false,
          stage: 'gate',
          logPath,
          hostMs: 0,
          changedFiles: [],
          diffLines: 0,
          firstFailure: firstFailure(failure.output, this.options.policy?.merge),
          failedCommand: failure.failedCommand,
          timedOut: failure.timedOut,
        };
        attempt.status = 'finished';
        attempt.outcome = outcome;
        save();
        if (error instanceof ControlPlaneProofInterrupted) onYield();
        else if (error instanceof StaleAttemptError) throw error;
        return outcome;
      }
      save();
      if (!(error instanceof ControlPlaneProofInterrupted)) {
        if (error instanceof StaleAttemptError) throw error;
        const outcome: GateOutcome = {
          taskId: entry.request.taskId,
          attempt: entry.request.attempt,
          passed: false,
          stage: 'gate',
          logPath,
          hostMs: 0,
          changedFiles: [],
          diffLines: 0,
          firstFailure: firstFailure(String(error), this.options.policy?.merge),
        };
        attempt.status = 'finished';
        attempt.outcome = outcome;
        save();
        return outcome;
      }
      onYield();
      return;
    } finally {
      clearInterval(timer);
    }
  }

  private devResolutionHandoff(
    entry: LandingEntry,
    outcome: GateOutcome,
    targetHead: string,
    paths: readonly string[],
  ): DevResolutionHandoff {
    const canonical = canonicalConflictPaths(paths);
    outcome.stage = 'rebase';
    outcome.conflictedFiles = canonical;
    const conflict = makeRebaseConflictContext(
      targetHead,
      entry.request.workerCommit ??
        this.git(this.options.mainCheckout, 'rev-parse', `${entry.request.branch}^{commit}`),
      canonical,
    );
    this.options.trainResolver?.devConflictStarted(
      entry.request,
      entry.request.workerCommit ??
        this.git(this.options.mainCheckout, 'rev-parse', `${entry.request.branch}^{commit}`),
      targetHead,
      canonical,
    );
    if (conflict) outcome.rebaseConflict = conflict;
    outcome.firstFailure ??= firstFailure(
      `Rebase conflicts with dev: ${canonical.join(', ')}`,
      this.options.policy?.merge,
    );
    appendFileSync(
      outcome.logPath,
      `Dev landing conflict queued for the train resolver: ${canonical.join(', ')}; target=${targetHead}\n`,
    );
    return { kind: 'dev-resolution', entry, outcome, targetHead, paths: canonical };
  }

  private async resolveDevLanding(pending: DevResolutionHandoff): Promise<void> {
    const o = this.options;
    const { entry, outcome } = pending;
    const request = entry.request;
    const targetBranch = o.integrationBranch ?? 'dev';
    const targetRef = `refs/heads/${targetBranch}`;
    const resolver = o.trainResolver;
    const maximum = o.policy?.trainResolver.devAttempts ?? defaultPolicy.trainResolver.devAttempts;
    const sourceCommit = request.workerCommit ?? this.git(o.mainCheckout, 'rev-parse', `${request.branch}^{commit}`);
    let attempts = request.devResolution?.attempts ?? 0;
    let tokens = request.devResolution?.tokens ?? emptyTokens();
    let lastTarget = pending.targetHead;
    let paths = [...pending.paths];
    let failure = '';
    let candidate: string | undefined;
    let method: TrainConflict['method'] = request.devResolution?.method ?? 'mechanical';
    let alreadyRepresented = false;

    while (resolver && attempts < maximum) {
      try {
        o.fence.assertCurrent(request);
      } catch (error) {
        if (error instanceof StaleAttemptError) {
          o.queue.acknowledge(entry.id);
          return;
        }
        failure = String(error);
        break;
      }
      lastTarget = this.git(o.mainCheckout, 'rev-parse', targetRef);
      const tree = resolve(o.worktreeRoot, `train-resolver-dev-${randomUUID()}`);
      const priorCompleted = new Set(
        o.fence instanceof WorkerStore
          ? o.fence
              .events(request.taskId, request.attempt)
              .filter((event) => event.kind === 'train-resolver-completed')
              .map((event) => event.body)
          : [],
      );
      const newResolverTokens = (): Tokens => {
        if (!(o.fence instanceof WorkerStore)) return emptyTokens();
        const event = o.fence
          .events(request.taskId, request.attempt)
          .findLast((item) => item.kind === 'train-resolver-completed' && !priorCompleted.has(item.body));
        if (!event) return emptyTokens();
        try {
          const value = JSON.parse(event.body).tokens as Tokens | undefined;
          return value ?? emptyTokens();
        } catch {
          return emptyTokens();
        }
      };
      let workspace: TrainWorkspace | undefined;
      try {
        workspace = this.trainWorkspace(tree, lastTarget, {
          abort: ['merge'],
          capture: 'release',
          cleanup: {
            onError: 'report',
            report: (error) => appendFileSync(outcome.logPath, `Resolver tree cleanup deferred: ${tree}: ${error}\n`),
          },
        });
        const frozen = frozenFilesForTask(o.stateDirectory, request.taskId).map((file) => file.path);
        let conflict: TrainConflict | undefined;
        try {
          conflict = await resolver.compose(
            request,
            tree,
            lastTarget,
            targetRef,
            sourceCommit,
            frozen,
            outcome.logPath,
            true,
          );
        } catch (error) {
          failure = String(error);
          tokens = addTokens(tokens, newResolverTokens());
          attempts++;
          break;
        }
        attempts++;
        tokens = addTokens(tokens, conflict?.tokens ?? newResolverTokens());
        if (conflict?.conflictFiles.length) paths = canonicalConflictPaths(conflict.conflictFiles);
        if (conflict && !conflict.resolvedCommit) {
          failure = conflict.detail ?? 'Train resolver did not produce a resolved commit';
          break;
        }
        let resolved = conflict?.resolvedCommit ?? this.git(tree, 'rev-parse', 'HEAD');
        const currentTarget = this.git(o.mainCheckout, 'rev-parse', targetRef);
        if (currentTarget !== lastTarget) {
          failure = `dev moved from ${lastTarget} to ${currentTarget} during resolution`;
          if (isAncestor(o.mainCheckout, sourceCommit, currentTarget, o.policy?.merge)) {
            candidate = currentTarget;
            lastTarget = currentTarget;
            alreadyRepresented = true;
            method = conflict?.method ?? method;
            break;
          }
          this.git(tree, 'reset', '--hard', currentTarget);
          const replay = policyOwnerConflictGit(
            tree,
            ['cherry-pick', '--no-commit', '-m', '1', resolved],
            o.policy?.merge,
          );
          if (replay.status !== 0) {
            const replayConflicts = unmergedFiles(tree, o.policy?.merge);
            if (!replayConflicts.length)
              throw new TrainResolverInfrastructureError(
                replay.stderr.trim() || replay.error?.message || 'Cannot reapply train resolution onto moved dev',
              );
            paths = canonicalConflictPaths(replayConflicts);
            failure = `reapplying the resolved commit onto moved dev conflicts in ${paths.join(', ')}`;
            appendFileSync(outcome.logPath, `Train resolution replay conflicts: ${paths.join(', ')}\n`);
            continue;
          }
          const replayTree = this.git(tree, 'write-tree');
          this.git(tree, 'cherry-pick', '--quit');
          const replayTarget = this.git(o.mainCheckout, 'rev-parse', targetRef);
          if (replayTarget !== currentTarget) {
            failure = `dev moved from ${currentTarget} to ${replayTarget} while reapplying the resolved commit`;
            continue;
          }
          resolved = this.git(
            tree,
            'commit-tree',
            replayTree,
            '-p',
            currentTarget,
            '-p',
            sourceCommit,
            '-m',
            'Resolve dev landing conflict',
          );
          lastTarget = currentTarget;
          appendFileSync(
            outcome.logPath,
            `Train resolution replayed cleanly from ${failure.slice('dev moved from '.length)}; commit=${resolved}\n`,
          );
        }
        if (resolved === lastTarget && isAncestor(o.mainCheckout, sourceCommit, lastTarget, o.policy?.merge)) {
          candidate = lastTarget;
          alreadyRepresented = true;
          method = conflict?.method ?? 'mechanical';
          break;
        }
        if (
          this.git(tree, 'rev-parse', `${resolved}^1`) !== lastTarget ||
          this.git(tree, 'rev-parse', `${resolved}^2`) !== sourceCommit
        ) {
          failure = 'Train resolver commit does not preserve the current dev and worker parents';
          break;
        }
        this.git(o.mainCheckout, 'update-ref', devResolutionRef(entry.id, attempts), resolved);
        candidate = resolved;
        method = conflict?.method ?? 'mechanical';
        break;
      } catch (error) {
        if (error instanceof StaleAttemptError) {
          o.queue.acknowledge(entry.id);
          return;
        }
        failure = String(error);
        break;
      } finally {
        workspace?.release();
      }
    }

    if (candidate) {
      const resolution = {
        attempts,
        commit: candidate,
        targetHead: lastTarget,
        method,
        tokens,
        paths: canonicalConflictPaths(paths),
      } as const;
      appendFileSync(
        outcome.logPath,
        `Dev landing conflict method=${method}; resolver attempts=${attempts}; tokens=${JSON.stringify(tokens)}; commit=${candidate}\n`,
      );
      try {
        o.queue.requeueResolved(
          entry.id,
          { ...request, devResolution: resolution },
          alreadyRepresented ? lastTarget : undefined,
        );
      } catch (error) {
        if (!(error instanceof StaleAttemptError)) throw error;
        o.queue.acknowledge(entry.id);
      }
      return;
    }

    if (!failure) failure = `Train resolver attempt bound reached (${maximum})`;
    outcome.stage = 'rebase';
    outcome.passed = false;
    outcome.conflictedFiles = paths;
    const conflict = makeRebaseConflictContext(lastTarget, request.workerCommit ?? sourceCommit, paths);
    if (conflict) outcome.rebaseConflict = conflict;
    outcome.conflictResolution = { method: 'worker', tokens, attempts };
    outcome.firstFailure = firstFailure(
      `${outcome.firstFailure?.assertion ?? `Rebase conflicts with dev: ${paths.join(', ')}`}; train resolver returned the conflict to the worker: ${failure}`,
      o.policy?.merge,
    );
    appendFileSync(
      outcome.logPath,
      `Dev landing conflict method=worker; resolver attempts=${attempts}/${maximum}; tokens=${JSON.stringify(tokens)}; ${failure}\n`,
    );
    try {
      o.fence.assertCurrent(request);
    } catch (error) {
      if (!(error instanceof StaleAttemptError)) throw error;
      o.queue.acknowledge(entry.id);
      return;
    }
    resolver?.devConflictReturned(request, sourceCommit, lastTarget, paths, failure, attempts);
    o.queue.finish(entry.id, outcome);
  }

  private async integrate(
    entry: LandingEntry,
    custody?: OrdinaryProofCustody,
  ): Promise<GateOutcome | DevResolutionHandoff | DevLandingTranspileHandoff> {
    const o = this.options;
    const assertCandidate = (cwd: string, expected: string, phase: string, logPath: string) =>
      assertCandidateIntegrity(cwd, expected, phase, logPath, o.runCandidateGit, o.policy?.integration);
    const request = { ...entry.request };
    const mainBranch = o.mainBranch ?? 'main';
    const recorded = taskIntegrationTarget(o.stateDirectory, request.taskId, o.policy?.storage);
    const sharedStore = recorded.workspace && o.fence instanceof WorkerStore ? o.fence : undefined;
    const workspace = sharedStore
      ? new WorkspaceController(
          {
            mainCheckout: o.mainCheckout,
            stateDirectory: o.stateDirectory,
            worktreeRoot: o.worktreeRoot,
            integrationBranch: o.integrationBranch ?? 'dev',
          },
          sharedStore,
        )
      : undefined;
    let sharedTasks: Task[] = [];
    let sharedSource = '';
    let transpileEvidence: GateOutcome['devTranspile'];
    let kernelImportPassed: GateOutcome['devKernelImport'];

    let integrationTarget: IntegrationTarget =
      recorded.target === 'stabilize' && recorded.goal !== 'control-plane'
        ? 'stabilize'
        : (recorded.target === 'main' && recorded.goal !== 'control-plane') || o.integrationBranch === undefined
          ? 'main'
          : 'integration';
    let targetBranch =
      integrationTarget === 'stabilize'
        ? (o.stabilizeBranch ?? localBranchSettings(o.mainCheckout).stabilizeBranch ?? 'stabilize')
        : integrationTarget === 'integration'
          ? o.integrationBranch!
          : mainBranch;
    let targetRef = `refs/heads/${targetBranch}`;
    let controlPlane = false;
    let stabilize = integrationTarget === 'stabilize';
    // A stabilize task uses the same rebase, check and compare-and-swap path, aimed at the stabilize branch.
    let integratesIntoDev = integrationTarget !== 'main';
    const started = Date.now();
    const logPath = custody?.logPath ?? join(o.stateDirectory, `landing-${entry.id}.log`);
    if (request.devResolution)
      appendFileSync(
        logPath,
        `Resuming dev landing with resolved commit ${request.devResolution.commit} on target ${request.devResolution.targetHead}\n`,
      );
    else this.initializeLandingLog(logPath);
    const result: GateOutcome = {
      taskId: request.taskId,
      attempt: request.attempt,
      passed: false,
      stage: 'setup',
      ...(request.devResolution
        ? {
            conflictedFiles: [...request.devResolution.paths],
            conflictResolution: {
              method: request.devResolution.method,
              tokens: request.devResolution.tokens,
              attempts: request.devResolution.attempts,
            },
          }
        : {}),
      logPath,
      hostMs: 0,
      changedFiles: [],
      diffLines: 0,
    };
    const attributeFailure = (failed: GateOutcome, owners?: Task[]) => {
      if (!workspace || !sharedStore || !sharedTasks.length) return;
      const named = failingTestFiles(failed.firstFailure?.excerpt ?? '');
      const matched = named.length
        ? sharedTasks.filter((task) =>
            taskChangedPaths(task, sharedSource, this.options.policy?.merge).some((path) => named.includes(path)),
          )
        : [];
      const responsible = owners ?? (matched.length ? matched : sharedTasks);
      this.workspaceFailures.set(
        entry.id,
        responsible.map((task) => ({ ...failed, taskId: task.id, attempt: task.currentAttempt })),
      );
    };
    const finish = () => {
      if (transpileEvidence) result.devTranspile = transpileEvidence;
      else delete result.devTranspile;
      if (kernelImportPassed) result.devKernelImport = kernelImportPassed;
      else delete result.devKernelImport;
      ensureGateOutcomeRefusal(result);
      if (!result.passed && !this.workspaceFailures.has(entry.id)) attributeFailure(result);
      return result;
    };
    let stage: GateStage = 'setup';
    const trainTree = resolve(o.worktreeRoot, `train-${randomUUID()}`);
    let candidateWorkspace: TrainWorkspace | undefined;
    const trainCandidateCleanup: TrainWorkspaceProfile = {
      abort: ['rebase', 'merge'],
      capture: 'create',
      cleanup: {
        onError: 'report',
        // Retain the tree and exact cleanup failure without replacing a failed proof or a committed outcome.
        report: (error) => appendFileSync(logPath, `Train tree cleanup deferred: ${trainTree}: ${error}\n`),
      },
    };
    let workerCommit: string | undefined;
    let activeTargetHead: string | undefined;
    let sourceTip = '';
    const runOwnedAffected = (command: readonly string[], cwd: string, log: string, env: NodeJS.ProcessEnv) =>
      runAffectedTest(command, cwd, log, env, custody ? { signal: custody.signal } : undefined, o.policy);
    const runGate = custody
      ? custody.run(
          o.runGate ??
            gateRunner(
              (o.policy ?? defaultPolicy).integration.checkTimeoutMs,
              undefined,
              undefined,
              undefined,
              this.options.policy?.merge,
            ),
        )
      : (o.runGate ??
        gateRunner(
          (o.policy ?? defaultPolicy).integration.checkTimeoutMs,
          undefined,
          undefined,
          undefined,
          this.options.policy?.merge,
        ));
    const target = () => this.git(o.mainCheckout, 'rev-parse', targetRef);
    const refreshManagerLanding = () => {
      if (request.managerLanding) return;
      const row = o.queue.db.query('SELECT request FROM landing_queue WHERE id=?').get(entry.id) as {
        request: string;
      } | null;
      if (!row) return;
      const latest = JSON.parse(row.request) as LandingRequest;
      if (!latest.managerLanding) return;
      if (!(o.fence instanceof WorkerStore)) throw new Error('Manager landing requires the worker outcome store');
      Object.assign(request, latest);
      assertManagerLandingEvidence(request, o.fence);
    };
    let controlPlaneRefChanges = 0;
    const retryMovedControlPlaneRefs = (): void => {
      controlPlaneRefChanges++;
      appendFileSync(
        logPath,
        `Control-plane release refs moved during validation (${controlPlaneRefChanges}/5); rebuilding the candidate checks\n`,
      );
      if (controlPlaneRefChanges >= 5)
        throw new Error('Control-plane release refs kept moving during five validation attempts');
    };
    const recoverAlreadyIntegrated = async (): Promise<boolean> => {
      const release = controlPlane ? this.readControlPlaneRecord(request) : undefined;
      const candidate = entry.candidate ?? release?.mainCommit;
      if (!candidate) return false;
      try {
        this.git(o.mainCheckout, 'merge-base', '--is-ancestor', candidate, targetBranch);
      } catch {
        return false;
      }
      if (controlPlane) {
        if (
          !release ||
          release.mainCommit !== candidate ||
          release.mainBranch !== mainBranch ||
          release.source?.branch !== request.branch ||
          release.source?.commit !== sourceTip ||
          !this.controlPlaneRecordPublished(release)
        ) {
          result.stage = 'merge';
          result.firstFailure = firstFailure(
            `Control-plane candidate ${entry.candidate} is on ${mainBranch} without complete verified propagation; refusing to report the landing complete`,
            this.options.policy?.merge,
          );
          appendFileSync(logPath, `${result.firstFailure.assertion}\n`);
          return true;
        }
        this.syncMainCheckout(mainBranch, [release.mainExpected, release.mainCommit]);
        appendFileSync(
          logPath,
          `Recovered complete control-plane release candidate=${release.mainCommit} dev-script-tree=${release.devScriptTree} dev=${release.devCommit}` +
            `${release.stabilizeCommit ? ` stabilize=${release.stabilizeCommit}` : ''}\n`,
        );
        result.passed = true;
        result.stage = 'merge';
        result.mergedCommit = release.mainCommit;
        return true;
      }
      result.passed = true;
      result.stage = 'merge';
      result.mergedCommit = candidate;
      if (workspace) workspace.integrated(recorded.workspace!.module, target());
      if (controlPlane) await this.propagateControlPlaneCommit(candidate, request.taskId, recorded.manager, logPath);
      else if (stabilize) {
        candidateWorkspace = this.trainWorkspace(trainTree, candidate, trainCandidateCleanup);
        await this.mergeStabilizedCommitIntoDev(candidate, trainTree, request.taskId, recorded.manager, logPath);
      }
      return true;
    };
    try {
      o.fence.assertCurrent(request);
      if (request.managerLanding) {
        if (!(o.fence instanceof WorkerStore)) throw new Error('Manager landing requires the worker outcome store');
        assertManagerLandingEvidence(request, o.fence, { allowIntegrated: true });
      }
      if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${mainBranch}`)
        throw new Error('The main checkout must already have main checked out');
      sourceTip = this.git(o.mainCheckout, 'rev-parse', '--verify', `${request.branch}^{commit}`);
      let tip = request.devResolution?.commit ?? sourceTip;
      workerCommit = request.workerCommit ?? sourceTip;
      if (workspace && sharedStore) {
        sharedSource = sourceTip;
        const task = sharedStore.task(request.taskId);
        const own = taskCommits(task, sourceTip, this.options.policy?.merge);
        if (!own.length)
          throw new Error('No Goal-Task trailer commits for this task: commit your own work before finishing');
        if (own.every((commit) => workspaceAncestor(o.mainCheckout, commit, target()))) {
          workspace.integrated(recorded.workspace!.module, target());
          result.passed = true;
          result.stage = 'merge';
          result.mergedCommit = target();
          await workspace.withLaunch(recorded.workspace!.module, () => workspace.syncIdle(recorded.workspace!.module));
          return finish();
        }
        const attribution = workspaceCommits(
          task.worktree,
          workspace.workspace(recorded.workspace!.module).base,
          sourceTip,
          this.options.policy?.merge,
        );
        sharedTasks = sharedStore
          .tasks()
          .filter(
            (candidate) =>
              candidate.workspace?.module === recorded.workspace!.module &&
              !['cancelled', 'merged'].includes(candidate.state) &&
              attribution.has(candidate.id) &&
              attribution.get(candidate.id)!.some((commit) => !workspaceAncestor(o.mainCheckout, commit, target())),
          );
      }

      // Control-plane branches start on main, so measure their work from their fork from main. The recorded base can
      // lag after retries, and measuring against dev would include unrelated dev-only commits in the control-plane
      // diff. Only the commits after the main fork are considered for the main landing.
      let controlPlaneFork: string | undefined;
      if (!workspace && controlPlaneReleaseBrief(recorded) && o.integrationBranch !== undefined) {
        controlPlaneFork = this.controlPlaneSourceFork(request, sourceTip);
        controlPlane = controlPlaneFork !== undefined;
      }
      if (controlPlane) {
        integrationTarget = 'main';
        targetBranch = mainBranch;
        targetRef = `refs/heads/${targetBranch}`;
        stabilize = false;
        integratesIntoDev = false;
      }
      const mayRepairFrozen = devMayRepairFrozenAcceptance(integrationTarget, recorded.kind, controlPlane);
      const unchangedClaimProblem = (originalBase: string, worked: boolean): string | undefined => {
        const task = o.fence instanceof WorkerStore ? o.fence.task(request.taskId) : undefined;
        if (
          !task ||
          task.currentAttempt !== request.attempt ||
          task.branch !== request.branch ||
          task.worktree !== request.worktree ||
          task.workspace ||
          request.managerLanding
        )
          return 'Unchanged claim no longer matches its task and current attempt';
        if (request.sourceDirtyAtSettlement) return 'Unchanged claim source was dirty at settlement';
        if (!request.workerCommit || workerCommit !== request.workerCommit || tip !== workerCommit || worked)
          return 'Unchanged claim source changed after settlement';
        if (
          !request.contractHash ||
          createHash('sha256').update(task.brief.markdown).digest('hex') !== request.contractHash
        )
          return 'Unchanged claim contract changed after settlement';
        if (
          readFileSync(task.briefPath, 'utf8') !== task.brief.markdown ||
          JSON.stringify(task.brief.acceptance.command) !== JSON.stringify(request.gate)
        )
          return 'Unchanged claim acceptance contract changed after settlement';
        if (
          this.git(request.worktree, 'rev-parse', 'HEAD') !== workerCommit ||
          this.git(request.worktree, 'status', '--porcelain', '--untracked-files=all')
        )
          return 'Unchanged claim source worktree is dirty or changed';
        if (this.git(o.mainCheckout, 'rev-parse', `${request.branch}^{commit}`) !== workerCommit)
          return 'Unchanged claim source ref changed after settlement';
        try {
          this.git(o.mainCheckout, 'merge-base', '--is-ancestor', originalBase, target());
        } catch {
          return 'Unchanged claim source is no longer represented on the landing target';
        }
        return undefined;
      };
      const refuseUnchangedClaim = (message: string): GateOutcome => {
        result.stage = 'rebase';
        result.firstFailure = firstFailure(message, this.options.policy?.merge);
        appendFileSync(logPath, `${message}\n`);
        result.hostMs = Date.now() - started;
        return finish();
      };
      if (!workspace && !request.devResolution && !request.managerLanding) {
        const frozen = frozenFilesForTask(o.stateDirectory, request.taskId);
        const frozenPaths = new Set(frozen.map((file) => file.path));
        const sourceBase = controlPlaneFork ?? this.git(o.mainCheckout, 'merge-base', sourceTip, target());
        const committedPaths = changedPathsBetween(o.mainCheckout, sourceBase, sourceTip, this.options.policy?.merge);
        const frozenNotOnTarget = committedPaths.filter((path) => {
          if (!frozenPaths.has(path)) return false;
          const difference = mergeGit(
            o.mainCheckout,
            ['diff', '--quiet', sourceTip, target(), '--', path],
            this.options.policy?.merge,
          );
          if (difference.error || difference.status === null || difference.status > 1)
            throw new Error(
              difference.stderr?.trim() || difference.error?.message || `Cannot compare frozen path ${path}`,
            );
          return difference.status === 1;
        });
        if (frozenNotOnTarget.length && !mayRepairFrozen) {
          stage = 'rebase';
          refuseFrozenAcceptanceChange(result, frozenNotOnTarget, logPath);
          result.conflictedFiles = canonicalConflictPaths(frozenNotOnTarget);
          return finish();
        }
        const hasCommittedWork = committedPaths.some((path) => !frozenPaths.has(path));
        // Validate a retained claim before auto-commit can convert it into ordinary source. A clean worktree can
        // still hold ignored files explicitly declared by the brief, which ordinary admission must pick up.
        if (request.unchangedClaim && !request.sourceDirtyAtSettlement) {
          const problem = unchangedClaimProblem(sourceBase, hasCommittedWork);
          if (problem) return refuseUnchangedClaim(problem);
        }
        if (!hasCommittedWork) {
          const prepared = this.commitDirtySource(request, sourceTip, frozen, logPath);
          if (prepared.frozenPaths.length) {
            stage = 'rebase';
            refuseFrozenAcceptanceChange(result, prepared.frozenPaths, logPath);
            result.conflictedFiles = canonicalConflictPaths(prepared.frozenPaths);
            return finish();
          }
          if (!prepared.committed) {
            if (!request.unchangedClaim || request.sourceDirtyAtSettlement) {
              delete request.unchangedClaim;
              delete request.contractHash;
              delete request.sourceDirtyAtSettlement;
              acceptAlreadyPresent(result, target(), [], logPath);
              return finish();
            }
          } else {
            delete request.unchangedClaim;
            delete request.contractHash;
            delete request.sourceDirtyAtSettlement;
            sourceTip = tip = prepared.tip;
            workerCommit = prepared.tip;
            request.workerCommit = prepared.tip;
          }
          if (prepared.committed && controlPlaneReleaseBrief(recorded) && o.integrationBranch !== undefined) {
            controlPlaneFork = this.controlPlaneSourceFork(request, sourceTip);
            controlPlane = controlPlaneFork !== undefined;
            if (controlPlane) {
              integrationTarget = 'main';
              targetBranch = mainBranch;
              targetRef = `refs/heads/${targetBranch}`;
              stabilize = false;
              integratesIntoDev = false;
            }
          }
        }
      }
      // Recover an advance that committed before its outcome was saved.
      if (await recoverAlreadyIntegrated()) return finish();
      const originalBase = controlPlaneFork ?? this.git(o.mainCheckout, 'merge-base', sourceTip, target());
      candidateWorkspace = this.trainWorkspace(trainTree, sourceTip, trainCandidateCleanup);
      for (;;) {
        o.fence.assertCurrent(request);
        transpileEvidence = undefined;
        kernelImportPassed = undefined;
        delete result.devTranspile;
        delete result.devKernelImport;
        delete result.firstFailure;
        delete result.failsOnMain;
        delete result.timedOut;
        delete result.failedCommand;
        const base = target();
        activeTargetHead = base;
        const releaseSnapshot = controlPlane ? this.controlPlaneSnapshot(mainBranch) : undefined;
        let lifecycleEvidence: string | undefined;
        let compatibilityCommand: string[] | undefined;
        if (releaseSnapshot && releaseSnapshot.mainHead !== base) {
          retryMovedControlPlaneRefs();
          continue;
        }
        stage = 'rebase';
        this.git(trainTree, 'reset', '--hard', sourceTip);
        this.git(trainTree, 'clean', '-fdx');
        const derivedFiles = o.derivedFiles ?? defaultDerivedFiles;
        // A worker that left its work uncommitted would otherwise integrate nothing and release its dependents. The
        // controller commits the frozen acceptance files itself, so they are not the worker's work.
        const frozenAtStart =
          workspace && sharedStore
            ? sharedStore
                .tasks()
                .filter((task) => task.workspace?.module === recorded.workspace!.module)
                .flatMap((task) => frozenFilesForTask(o.stateDirectory, task.id))
            : frozenFilesForTask(o.stateDirectory, request.taskId);
        const changedFrozenAtSource = changedFrozenFiles(trainTree, frozenAtStart);
        if (changedFrozenAtSource.length) {
          if (mayRepairFrozen) recordFrozenAcceptanceChange(result, changedFrozenAtSource, logPath);
          else {
            const changedFrozenOnTarget = new Set(
              frozenFilesModifiedAtCommit(trainTree, base, frozenAtStart, this.options.policy?.merge),
            );
            refuseFrozenAcceptanceChange(result, changedFrozenAtSource, logPath);
            // Keep the historical path diagnostic for a worker-only frozen-file change. If the target also
            // changed that immutable input, the typed refusal is the complete cause and this is not a Git conflict.
            const workerOnlyFrozenChanges = changedFrozenAtSource.filter((path) => !changedFrozenOnTarget.has(path));
            if (workerOnlyFrozenChanges.length)
              result.conflictedFiles = canonicalConflictPaths(workerOnlyFrozenChanges);
            if (workspace) {
              const owners = sharedTasks.filter((task) =>
                taskChangedPaths(task, tip, this.options.policy?.merge).some((path) =>
                  changedFrozenAtSource.includes(path),
                ),
              );
              attributeFailure(result, owners.length ? owners : undefined);
            }
            return finish();
          }
        }
        const frozenPaths = new Set(frozenAtStart.map((file) => file.path));
        const worked = this.git(trainTree, 'diff', '--name-only', '-z', originalBase, tip)
          .split('\0')
          .some((path) => path && !frozenPaths.has(path));
        if (request.unchangedClaim) {
          const problem = unchangedClaimProblem(originalBase, worked);
          if (problem) return refuseUnchangedClaim(problem);
          const retainedSourceAcceptance: NonNullable<GateOutcome['retainedSourceAcceptance']> = {
            sourceCommit: workerCommit!,
            command: [...request.gate],
            status: 'unavailable',
          };
          result.retainedSourceAcceptance = retainedSourceAcceptance;
          appendFileSync(
            logPath,
            `Retained-source acceptance task=${request.taskId} attempt=${request.attempt} source=${workerCommit}: ${request.gate.join(' ')}\n`,
          );
          try {
            // The source is already represented on the target. A direct dev landing skips its checks, and a
            // worker-owned acceptance has no command, so neither reruns it: run serially in the train, these reruns
            // held every other landing for 10 to 17 minutes each (2026-11-03).
            const rerun = request.gate.length > 0 && !(integratesIntoDev && !stabilize);
            if (
              rerun &&
              !existsSync(join(trainTree, 'node_modules')) &&
              existsSync(join(trainTree, 'bun.lock')) &&
              existsSync(join(trainTree, 'package.json'))
            )
              installShared(trainTree, undefined, undefined, this.options.policy);
            const checked = rerun
              ? await runGate(request.gate, trainTree, logPath)
              : { passed: true, output: '', timedOut: false };
            retainedSourceAcceptance.status = !rerun
              ? 'unavailable'
              : checked.passed
                ? 'passed'
                : checked.timedOut
                  ? 'unavailable'
                  : 'failed';
            assertCandidate(trainTree, workerCommit!, 'retained-source acceptance', logPath);
            if (this.git(trainTree, 'status', '--porcelain', '--untracked-files=all'))
              throw new Error('Retained-source acceptance left a dirty source worktree');
            o.fence.assertCurrent(request);
            const afterProblem = unchangedClaimProblem(originalBase, worked);
            if (afterProblem) return refuseUnchangedClaim(afterProblem);
            if (!checked.passed) {
              result.stage = 'gate';
              result.firstFailure = firstFailure(
                checked.output || 'Retained-source acceptance did not pass',
                this.options.policy?.merge,
              );
              result.failedCommand = [...request.gate];
              result.timedOut = checked.timedOut;
              result.hostMs = Date.now() - started;
              return finish();
            }
            result.passed = true;
            result.stage = 'merge';
            // Historical empty commits and controller-frozen tests need not advance the target. Acceptance still
            // identifies the exact retained head; ordinary completion points at its already represented ancestor.
            result.mergedCommit = originalBase;
            result.hostMs = Date.now() - started;
            return finish();
          } catch (error) {
            if (error instanceof StaleAttemptError) throw error;
            result.stage = 'gate';
            result.firstFailure = firstFailure(String(error), this.options.policy?.merge);
            result.failedCommand = [...request.gate];
            result.hostMs = Date.now() - started;
            return finish();
          }
        }
        if (!worked)
          throw new Error(
            'No committed changes beyond the base and the frozen acceptance files: commit the work before finishing',
          );
        if (request.devResolution) {
          this.git(trainTree, 'reset', '--hard', base);
          if (this.git(trainTree, 'rev-parse', `${tip}^1`) === base)
            this.git(trainTree, 'merge', '--ff-only', '--no-edit', tip);
          else this.git(trainTree, 'merge', '--no-ff', '--no-edit', tip);
        } else if (workspace) {
          this.git(trainTree, 'reset', '--hard', base);
          this.git(trainTree, 'merge', '--no-ff', '--no-edit', tip);
        } else {
          try {
            rebaseOnto(
              trainTree,
              base,
              originalBase,
              logPath,
              derivedFiles,
              request.declaredPaths,
              (this.options.policy ?? defaultPolicy).brief,
              this.options.policy?.merge,
            );
          } catch (error) {
            if (!(error instanceof WorkerConflictError)) throw error;
            if (integratesIntoDev && !stabilize && !controlPlane && o.trainResolver) {
              result.firstFailure = firstFailure(error.message, this.options.policy?.merge);
              return this.devResolutionHandoff(entry, result, base, [error.path]);
            }
            if (error.detail) refuseRebaseConflict(result, error.path, error.message, logPath);
            else if (integratesIntoDev && !stabilize) acceptAlreadyPresent(result, base, [error.path], logPath);
            else refuseNoEffect(result, [error.path], logPath);
            if (integratesIntoDev && !stabilize && !controlPlane) {
              result.conflictResolution = {
                method: 'worker',
                tokens: emptyTokens(),
                attempts: 0,
              };
              appendFileSync(
                logPath,
                `Dev landing conflict method=worker; resolver attempts=${result.conflictResolution.attempts}; tokens=${JSON.stringify(result.conflictResolution.tokens)}\n`,
              );
            }
            return finish();
          }
        }
        if (!stabilize && integratesIntoDev) {
          // Before the derived generators: the contracts run migrates the same throwaway database, so a broken migration
          // returns to the worker here rather than failing the attempt in that run.
          const composed = this.git(trainTree, 'rev-parse', 'HEAD');
          const composedChanges = changedFiles(trainTree, base, this.options.policy?.merge);
          const schema = await regenerateLandingSchema({
            cwd: trainTree,
            changedFiles: composedChanges,
            taskId: request.taskId,
            logPath,
            policy: this.options.policy?.merge,
          });
          if (schema.outcome === 'diagnostic') {
            appendFileSync(
              logPath,
              `Candidate ${composed} was not published; returning its schema regeneration error to task ${request.taskId} attempt ${request.attempt}.\n`,
            );
            return schemaHandoff(
              entry,
              workerCommit ?? request.workerCommit ?? composed,
              base,
              composedChanges,
              schema,
            );
          }
          if (schema.outcome === 'committed') recountCandidate(result, trainTree, base, this.options.policy?.merge);
        }
        if (!stabilize && integratesIntoDev)
          regenerateLandingDerivedFiles(
            trainTree,
            base,
            derivedFiles,
            logPath,
            (this.options.policy ?? defaultPolicy).brief,
            this.options.policy?.merge,
          );
        const frozen = workspace
          ? sharedStore!
              .tasks()
              .filter((task) => task.workspace?.module === recorded.workspace!.module)
              .flatMap((task) => frozenFilesForTask(o.stateDirectory, task.id))
          : frozenFilesForTask(o.stateDirectory, request.taskId);
        const changedFrozen = changedFrozenFiles(trainTree, frozen);
        if (changedFrozen.length) {
          if (mayRepairFrozen) recordFrozenAcceptanceChange(result, changedFrozen, logPath);
          else {
            stage = 'rebase';
            refuseFrozenAcceptanceChange(result, changedFrozen, logPath);
            if (workspace) {
              const owners = sharedTasks.filter((task) =>
                taskChangedPaths(task, tip, this.options.policy?.merge).some((path) => changedFrozen.includes(path)),
              );
              attributeFailure(result, owners.length ? owners : undefined);
            }
            return finish();
          }
        }
        stage = 'scope';
        result.changedFiles = changedFiles(trainTree, base, this.options.policy?.merge);
        result.diffLines = diffLineCount(trainTree, base, undefined, this.options.policy?.merge);
        result.nonGeneratedChangedFiles = nonGeneratedFiles(trainTree, result.changedFiles, this.options.policy?.merge);
        result.nonGeneratedDiffLines = diffLineCount(
          trainTree,
          base,
          result.nonGeneratedChangedFiles,
          this.options.policy?.merge,
        );
        const scopeCheckedFiles = result.changedFiles.filter(
          (path) => !derivedForPath(path, derivedFiles, (this.options.policy ?? defaultPolicy).brief).length,
        );
        if (workspace) {
          const ownership = readRiskOwnership(
            o.riskAreasFile ?? join(import.meta.dir, '../risk-areas.json'),
            o.policy?.brief,
          );
          for (const task of sharedTasks) {
            const protectedRiskAreas = protectedRiskAreasForBrief(ownership, task.brief.riskAreas);
            try {
              this.checkScope(
                taskChangedPaths(task, tip, this.options.policy?.merge).filter(
                  (path) => !derivedForPath(path, derivedFiles, (this.options.policy ?? defaultPolicy).brief).length,
                ),
                {
                  ...request,
                  declaredPaths: task.brief.paths,
                  protectedRiskAreas: [...(request.protectedRiskAreas ?? []), ...protectedRiskAreas],
                },
                logPath,
              );
            } catch (error) {
              result.stage = 'scope';
              result.firstFailure = firstFailure(String(error), this.options.policy?.merge);
              attributeFailure(result, [task]);
              return finish();
            }
          }
        } else this.checkScope(scopeCheckedFiles, request, logPath);
        if (integratesIntoDev || controlPlane) {
          const formatCommand = o.formatCommand ?? [
            resolve(o.mainCheckout, 'node_modules/.bin/oxfmt'),
            ...FORMAT_FLAGS,
          ];
          const formatFiles = result.changedFiles.filter((path) => existsSync(join(trainTree, path)));
          // Small isolated Git fixtures do not carry the repository's installed formatter.
          const formatterAvailable =
            !formatCommand[0]!.endsWith('/node_modules/.bin/oxfmt') || existsSync(formatCommand[0]!);
          if (formatFiles.length && formatterAvailable) {
            stage = 'setup';
            const argv = [...formatCommand, ...formatFiles];
            if (custody) {
              const formatted = await custody.run(
                processGroupRunner(undefined, o.stateDirectory, undefined, undefined, this.options.policy?.merge),
              )(argv, trainTree, logPath);
              appendFileSync(logPath, `$ ${argv.join(' ')} (cwd: ${trainTree})\n`);
              if (!formatted.passed) throw new Error(`Formatter failed: ${formatted.output || 'command failed'}`);
            } else {
              const formatted = spawnSync(argv[0]!, argv.slice(1), { cwd: trainTree, encoding: 'utf8' });
              const output = `${formatted.stdout ?? ''}${formatted.stderr ?? ''}`;
              appendFileSync(logPath, `$ ${argv.join(' ')} (cwd: ${trainTree})\n${output}`);
              if (formatted.status !== 0)
                throw new Error(`Formatter failed: ${output || formatted.error?.message || 'command failed'}`);
            }
            if (spawnSync('git', ['diff', '--quiet', 'HEAD', '--'], { cwd: trainTree }).status !== 0) {
              this.git(trainTree, 'add', '--', ...formatFiles);
              this.git(trainTree, 'commit', '-m', `style: format ${request.taskId}`);
            }
            stage = 'scope';
            result.changedFiles = changedFiles(trainTree, base, this.options.policy?.merge);
            result.diffLines = diffLineCount(trainTree, base, undefined, this.options.policy?.merge);
            result.nonGeneratedChangedFiles = nonGeneratedFiles(
              trainTree,
              result.changedFiles,
              this.options.policy?.merge,
            );
            result.nonGeneratedDiffLines = diffLineCount(
              trainTree,
              base,
              result.nonGeneratedChangedFiles,
              this.options.policy?.merge,
            );
            const formattedScopeCheckedFiles = result.changedFiles.filter(
              (path) => !derivedForPath(path, derivedFiles, (this.options.policy ?? defaultPolicy).brief).length,
            );
            if (!workspace) this.checkScope(formattedScopeCheckedFiles, request, logPath);
          }
        }
        const candidate = this.git(trainTree, 'rev-parse', 'HEAD');
        const taskPaths = workspace
          ? taskChangedPaths(sharedStore!.task(request.taskId), sourceTip, this.options.policy?.merge)
          : changedPathsBetween(o.mainCheckout, originalBase, sourceTip, this.options.policy?.merge);
        const delta = candidateDeltaOnTarget(
          trainTree,
          base,
          sourceTip,
          candidate,
          taskPaths,
          this.options.policy?.merge,
        );
        if (delta.kind !== 'effective' && !(integratesIntoDev && !stabilize && delta.kind === 'partial-no-effect')) {
          if (integratesIntoDev && !stabilize) acceptAlreadyPresent(result, base, delta.paths, logPath);
          else refuseNoEffect(result, delta.paths, logPath);
          return finish();
        }
        const testDefaults = process.env.REZICS_GOAL_TEST_ENVIRONMENT === '1';
        const directDevLanding = integratesIntoDev && !stabilize;
        // Direct dev landings honor the configurable root compiler guard and the policy boot check when paths match.
        const skipDevChecks = directDevLanding;
        if (directDevLanding) {
          const transpiled = await transpileLandingCandidate({
            cwd: trainTree,
            base,
            candidate,
            changedFiles: result.changedFiles,
            logPath,
          });
          o.fence.assertCurrent(request);
          if (target() !== base) continue;
          if (transpiled.outcome === 'diagnostic') {
            appendFileSync(
              logPath,
              `Candidate ${candidate} was not published; returning its Bun diagnostic to task ${request.taskId} attempt ${request.attempt}.\n`,
            );
            return transpileHandoff(
              entry,
              workerCommit ?? request.workerCommit ?? candidate,
              result.changedFiles,
              transpiled,
            );
          }
          if (transpiled.outcome === 'unavailable') {
            this.recordUnavailableDevTranspile(request, transpiled);
            throw new LandingTranspileUnavailableError(transpiled);
          }
          if (transpiled.outcome === 'passed') transpileEvidence = devTranspileEvidence(transpiled);
          const architecture = await checkLandingArchitectureCandidate({
            cwd: trainTree,
            base,
            candidate,
            changedFiles: result.changedFiles,
            logPath,
          });
          o.fence.assertCurrent(request);
          if (target() !== base) continue;
          if (architecture.outcome === 'unavailable') {
            this.recordDevArchitectureCheck(request, architecture, 'unavailable');
            throw new LandingArchitectureUnavailableError(architecture);
          }
          if (architecture.diagnostics.some((line) => !landableArchitectureViolation(line))) {
            appendFileSync(
              logPath,
              `Candidate ${candidate} was not published; returning its architecture check failure to task ${request.taskId} attempt ${request.attempt}.\n`,
            );
            return architectureHandoff(
              entry,
              workerCommit ?? request.workerCommit ?? candidate,
              result.changedFiles,
              architecture,
            );
          }
          await this.recordDevArchitecture(
            trainTree,
            candidate,
            architecture,
            [{ taskId: request.taskId, changedFiles: result.changedFiles }],
            logPath,
          );
          this.recordDevArchitectureCheck(request, architecture, architecture.outcome);
          stage = 'gate';
          if (
            !existsSync(join(trainTree, 'node_modules')) &&
            existsSync(join(trainTree, 'bun.lock')) &&
            existsSync(join(trainTree, 'package.json'))
          )
            installShared(trainTree, undefined, undefined, this.options.policy);
          // Off unless integration.devKernelImport: a cold throwaway database and SQL analysis took 265-448 s per
          // candidate on 2026-11-05 and held every landing behind it. Re-enable once it reuses warm state.
          const imported = await importLandingKernelCandidate({
            cwd: trainTree,
            base,
            candidate,
            changedFiles: this.kernelImportFiles(result.changedFiles),
            logPath,
          });
          o.fence.assertCurrent(request);
          if (target() !== base) continue;
          if (imported.outcome === 'diagnostic') {
            appendFileSync(
              logPath,
              `Candidate ${candidate} was not published; returning its Kernel import diagnostic to task ${request.taskId} attempt ${request.attempt}.\n`,
            );
            return kernelImportHandoff(
              entry,
              workerCommit ?? request.workerCommit ?? candidate,
              result.changedFiles,
              imported,
            );
          }
          if (imported.outcome === 'unavailable') {
            this.recordUnavailableDevKernelImport(request, imported);
            throw new LandingKernelImportUnavailableError(imported);
          }
          if (imported.outcome === 'passed') kernelImportPassed = kernelImportEvidence(imported);
          const { command, result: checked, kind } = await this.checkDevCandidate(trainTree, base, candidate, logPath);
          o.fence.assertCurrent(request);
          if (target() !== base) continue;
          if (!checked.passed) {
            const output =
              checked.output ||
              (kind === 'boot' ? 'Boot check failed without output' : 'Root typecheck failed without compiler output');
            result.stage = 'gate';
            result.timedOut = checked.timedOut;
            result.firstFailure = firstFailure(output, this.options.policy?.merge);
            result.failedCommand = command;
            appendFileSync(
              logPath,
              `\nRequired ${kind === 'boot' ? 'boot check' : 'root typecheck'} failed:\n${output}\n`,
            );
            if (workspace) {
              const owners = sharedTasks.filter((task) =>
                taskChangedPaths(task, tip, this.options.policy?.merge).some((path) =>
                  compilerOutputMatchesPath(output, trainTree, path),
                ),
              );
              attributeFailure(result, owners.length ? owners : undefined);
            }
            return finish();
          }
        }
        const configuredIntegrationChecks =
          typeof o.integrationChecks === 'function' ? o.integrationChecks() : (o.integrationChecks ?? []);
        const matchingIntegrationChecks = integrationChecksForFiles(
          result.changedFiles,
          configuredIntegrationChecks,
          (this.options.policy ?? defaultPolicy).brief,
        );
        // `clean -fdx` above removed node_modules; remote checks resolve the pinned Bun from it, so every stabilize
        // landing's first check failed before running (2026-10-29). Control-plane landings install their own.
        if (
          !skipDevChecks &&
          !controlPlane &&
          !existsSync(join(trainTree, 'node_modules')) &&
          existsSync(join(trainTree, 'bun.lock')) &&
          existsSync(join(trainTree, 'package.json'))
        )
          installShared(trainTree, undefined, undefined, this.options.policy);
        const affectedFailures: string[] = [];
        let baseTreeFiles: Set<string> | undefined;
        const affectedChecks = skipDevChecks
          ? []
          : landingAffectedChecks(
              result.changedFiles,
              Boolean(workspace),
              o.affectedTests,
              (this.options.policy ?? defaultPolicy).brief,
            );
        const siblings = siblingTestCommand(
          siblingTestFiles(result.changedFiles, trainTree),
          testDefaults ? undefined : defaults.siblingTests.command,
        );
        if (siblings && !skipDevChecks) affectedChecks.push({ paths: [], command: siblings });
        const landingAffectedResults: AffectedTestResult[] = [];
        if (
          affectedChecks.length &&
          !matchingIntegrationChecks.some((check) => check.command[0] === 'bun' && check.command[1] === 'install')
        ) {
          // A fresh landing worktree has no postinstall outputs. Prepare it once before affected commands run.
          landingAffectedResults.push(
            await runOwnedAffected(
              ['bun', 'install', '--frozen-lockfile'],
              trainTree,
              logPath,
              gateEnvironment(process.env, o.stateDirectory),
            ),
          );
        }
        if (!landingAffectedResults.some((checked) => checked.status !== 'passed'))
          landingAffectedResults.push(
            ...(await settleOwnedCommands(
              affectedChecks.map((check) =>
                runOwnedAffected(check.command, trainTree, logPath, {
                  ...gateEnvironment(process.env, o.stateDirectory),
                  KERNEL_CHECK_AFFECTED: base,
                }),
              ),
            )),
          );
        const affectedResults = landingAffectedResults;
        for (const checked of affectedResults) {
          if (checked.status === 'unverified') {
            appendFileSync(logPath, `Affected test unverified (landing allowed): ${checked.command.join(' ')}\n`);
            continue;
          }
          if (checked.status === 'passed') continue;
          stage = 'gate';
          // A failure that names no test file (a setup or migration failure) has nothing bounded to compare on the
          // base: comparing it ran the whole kernel suite inside the train. Transport and storage failures are
          // already unverified, so what remains is refused with its output and no base run.
          if (!checked.failingFiles.length) {
            const tail = checked.output
              .split('\n')
              .filter((line) => line.trim())
              .slice(-(this.options.policy ?? defaultPolicy).merge.affectedFailureLines);
            affectedFailures.push(
              `${checked.command.join(' ')} failed without naming a test file:\n${tail.join('\n')}`,
            );
            result.failedCommand ??= [...checked.command];
            continue;
          }
          if (!baseTreeFiles) {
            baseTreeFiles = new Set(
              this.git(o.mainCheckout, 'ls-tree', '-r', '--full-tree', '--name-only', '-z', base)
                .split('\0')
                .filter(Boolean),
            );
          }
          const filesAtBase = baseTreeFiles;
          const baselineFiles = checked.failingFiles.filter((file) => filesAtBase.has(file));
          const introducedFiles = checked.failingFiles.filter((file) => !filesAtBase.has(file));
          if (!baselineFiles.length) {
            affectedFailures.push(...introducedFiles);
            result.failedCommand ??= [...checked.command];
            appendFileSync(
              logPath,
              'All affected-test failures name files absent from the base; no baseline run needed\n',
            );
            continue;
          }
          // A base compared with itself selects no affected tests, so the base runs the files that failed on the
          // branch by name. The whole suite cost a full kernel run inside the serial train on every landing, because
          // dev moves with each landing and a full base result was almost never reused.
          const baselineCommand = [...checked.command, ...baselineFiles];
          const key = `affected-test:${JSON.stringify(baselineCommand)}`;
          let baseline = o.queue.baseline(base, key);
          if (!baseline) {
            const baselineWorkspace = this.trainWorkspace(
              resolve(o.worktreeRoot, `affected-base-${randomUUID()}`),
              base,
              { cleanup: { onError: 'throw' } },
            );
            const baselineTree = baselineWorkspace.tree;
            try {
              appendFileSync(logPath, `Affected test baseline on ${base}: ${baselineCommand.join(' ')}\n`);
              const environment = {
                ...gateEnvironment(process.env, o.stateDirectory),
                KERNEL_CHECK_AFFECTED: '',
                KERNEL_CHECK_SKIP_STALE_CLEANUP: '1',
              };
              // As with promotion's narrowed gates, a fresh local worktree needs its installed tools.
              if (existsSync(join(baselineTree, 'package.json'))) {
                const installed = await runOwnedAffected(
                  ['bun', 'install', '--frozen-lockfile'],
                  baselineTree,
                  logPath,
                  environment,
                );
                if (installed.status !== 'passed')
                  throw new Error(`Affected-test baseline install failed: ${installed.output}`);
              }
              const measured = await runOwnedAffected(baselineCommand, baselineTree, logPath, environment);
              if (measured.status === 'unverified') {
                appendFileSync(logPath, 'Affected test baseline unverified (landing allowed)\n');
                continue;
              }
              baseline = { passed: measured.status === 'passed', output: measured.output, timedOut: false };
              o.queue.saveBaseline(base, key, baseline);
            } finally {
              baselineWorkspace.release();
            }
          }
          o.fence.assertCurrent(request);
          if (target() !== base) break;
          const baseFiles = new Set(failingTestFiles(baseline.output));
          const added = [
            ...introducedFiles,
            ...baselineFiles.filter((file) => baseline.passed || !baseFiles.has(file)),
          ];
          if (added.length) {
            affectedFailures.push(...added);
            result.failedCommand ??= [...checked.command];
          } else appendFileSync(logPath, 'Base already shares the affected-test failures\n');
        }
        o.fence.assertCurrent(request);
        if (target() !== base || (controlPlane && !this.controlPlaneSnapshotMatches(releaseSnapshot!))) {
          if (controlPlane) retryMovedControlPlaneRefs();
          continue;
        }
        if (affectedFailures.length) {
          const report = `Affected tests introduced failures:\n${[...new Set(affectedFailures)].join('\n')}`;
          appendFileSync(logPath, `${report}\n`);
          result.firstFailure = {
            ...firstFailure(report),
            assertion: report,
            fingerprint: createHash('sha256').update(report).digest('hex'),
          };
          result.failsOnMain = false;
          result.stage = 'gate';
          return finish();
        }
        refreshManagerLanding();
        if (controlPlane) {
          stage = 'gate';
          custody?.capture(candidate, releaseSnapshot!);
          const proof = await this.verifyControlPlaneCandidate(
            trainTree,
            candidate,
            releaseSnapshot!,
            logPath,
            undefined,
            undefined,
            [],
            custody,
          );
          o.fence.assertCurrent(request);
          if (!proof.passed) {
            result.timedOut = proof.timedOut;
            result.firstFailure = firstFailure(proof.output, this.options.policy?.merge);
            if (proof.failedCommand) result.failedCommand = [...proof.failedCommand];
            result.stage = 'gate';
            return finish();
          }
          if (proof.moved) {
            retryMovedControlPlaneRefs();
            continue;
          }
          lifecycleEvidence = proof.lifecycleEvidence;
          compatibilityCommand = proof.compatibilityCommand;
        }
        const configuredChecks =
          typeof o.integrationChecks === 'function' ? o.integrationChecks() : (o.integrationChecks ?? []);
        const matchingChecks = integrationChecksForFiles(
          result.changedFiles,
          configuredChecks,
          (this.options.policy ?? defaultPolicy).brief,
        );
        const skipConfiguredRootTypecheck =
          !skipDevChecks &&
          !controlPlane &&
          integratesIntoDev &&
          this.options.integration?.devPrelandingTypecheck !== true;
        if (skipConfiguredRootTypecheck) appendFileSync(logPath, `${prelandingTypecheckSkip}\n`);
        const integrationChecks = skipConfiguredRootTypecheck
          ? matchingChecks.filter((check) => !isRootTypecheckCommand(check.command))
          : matchingChecks;
        if (!skipDevChecks && !controlPlane && integratesIntoDev && integrationChecks.length) {
          stage = 'gate';
          appendFileSync(logPath, `\nIntegration check on ${candidate}, dev ${base}\n`);
          // The workspace typecheck covers only the workspaces this change can affect (scripts/typecheck.ts reads
          // TYPECHECK_CHANGED); a scoped result is a baseline only for the same change, so the key names it.
          const changed = result.changedFiles.join('\n');
          const commands = integrationChecks.map((check) =>
            isRootTypecheckCommand(check.command)
              ? ['env', `TYPECHECK_CHANGED=${changed}`, ...check.command]
              : check.command,
          );
          const integrationResult = await runIntegrationChecks(commands, trainTree, logPath);
          assertCandidate(trainTree, candidate, 'dev integration checks', logPath);
          o.fence.assertCurrent(request);
          if (target() !== base) continue;
          const typecheckInfrastructureFailure =
            !integrationResult.passed &&
            integrationResult.failedCommand !== undefined &&
            isRootTypecheckCommand(integrationResult.failedCommand) &&
            sqlDeclarationCascadeInfrastructureFailure(
              integrationResult.output,
              trainTree,
              changedFiles(trainTree, base, this.options.policy?.merge),
            );
          if (typecheckInfrastructureFailure)
            appendFileSync(logPath, `${prelandingTypecheckInfrastructure}\n${integrationResult.output}\n`);
          const checked = typecheckInfrastructureFailure
            ? { ...integrationResult, passed: true, output: '' }
            : integrationResult;
          const scoped = commands.some((command) => command[0] === 'env');
          const key = `integration-check:${JSON.stringify(integrationChecks)}${scoped ? `:${Bun.hash(changed).toString(16)}` : ''}`;
          // An integrated candidate is dev's next head, so its result is that head's baseline.
          if (!typecheckInfrastructureFailure) o.queue.saveBaseline(candidate, key, checked);
          if (!checked.passed) {
            result.timedOut = checked.timedOut;
            result.firstFailure = firstFailure(checked.output, this.options.policy?.merge);
            if (checked.failedCommand) result.failedCommand = [...checked.failedCommand];
            let baseline = o.queue.baseline(base, key);
            if (!baseline) {
              this.git(trainTree, 'reset', '--hard', base);
              this.git(trainTree, 'clean', '-fdx');
              appendFileSync(logPath, `\nIntegration check baseline on dev ${base}\n`);
              baseline = await runIntegrationChecks(commands, trainTree, logPath);
              assertCandidate(trainTree, base, 'dev integration check baseline', logPath);
              o.queue.saveBaseline(base, key, baseline);
            }
            o.fence.assertCurrent(request);
            if (target() !== base) continue;
            if (baseline.passed) {
              result.failsOnMain = false;
              result.stage = stage;
              return finish();
            }
            const added = newErrorLines(checked.output, baseline.output);
            if (added.length) {
              const report = `Errors that dev ${base} does not have:\n${added.join('\n')}`;
              appendFileSync(logPath, `${report}\n`);
              result.firstFailure = firstFailure(report, this.options.policy?.merge);
              result.failsOnMain = false;
              result.stage = stage;
              return finish();
            }
            appendFileSync(logPath, 'dev already fails the integration check, with the same errors\n');
          }
        }
        // A failed check may leave the train tree on the dev baseline for comparison. Acceptance must always run on
        // the merged candidate, even when dev already has the same integration-check failure.
        if (this.git(trainTree, 'rev-parse', 'HEAD') !== candidate) {
          this.git(trainTree, 'reset', '--hard', candidate);
          this.git(trainTree, 'clean', '-fdx');
        }
        if (workspace && !skipDevChecks) {
          stage = 'gate';
          let failed = false;
          for (const task of sharedTasks) {
            refreshManagerLanding();
            if (request.managerLanding && task.id === request.taskId) {
              appendFileSync(
                logPath,
                `Retained worker acceptance for ${task.id} attempt ${request.attempt} at ${request.managerLanding.acceptedCommit}: ${request.managerLanding.acceptanceCommand.join(' ')}\n`,
              );
              continue;
            }
            appendFileSync(
              logPath,
              `Shared workspace acceptance for ${task.id}: ${task.brief.acceptance.command.join(' ')}\n`,
            );
            const checked = await runGate(task.brief.acceptance.command, trainTree, logPath);
            assertCandidate(trainTree, candidate, `shared workspace acceptance ${task.id}`, logPath);
            o.fence.assertCurrent(request);
            if (target() !== base) break;
            if (!checked.passed) {
              result.stage = 'gate';
              result.firstFailure = firstFailure(checked.output, this.options.policy?.merge);
              result.failedCommand = task.brief.acceptance.command;
              result.timedOut = checked.timedOut;
              attributeFailure(result, [task]);
              failed = true;
              break;
            }
          }
          if (target() !== base) continue;
          if (failed) return finish();
          if (this.git(trainTree, 'rev-parse', 'HEAD') !== candidate)
            throw new Error('Acceptance changed the candidate commit');
        }
        if ((!controlPlane || integratesIntoDev) && !workspace && !skipDevChecks) {
          stage = 'gate';
          refreshManagerLanding();
          if (request.managerLanding) {
            appendFileSync(
              logPath,
              `Retained worker acceptance for ${request.taskId} attempt ${request.attempt} at ${request.managerLanding.acceptedCommit}: ${request.managerLanding.acceptanceCommand.join(' ')}\n`,
            );
          } else {
            appendFileSync(
              logPath,
              `\nAcceptance on ${candidate}, ${integratesIntoDev ? 'dev' : 'main'} ${base}: ${request.gate.join(' ')}\n`,
            );
            const gated = await runGate(request.gate, trainTree, logPath);
            assertCandidate(trainTree, candidate, 'acceptance', logPath);
            // A gate on an old target is never authoritative, including a red gate.
            o.fence.assertCurrent(request);
            if (target() !== base) continue;
            if (!gated.passed) {
              result.timedOut = gated.timedOut;
              result.firstFailure = firstFailure(gated.output, this.options.policy?.merge);
              result.failedCommand = [...request.gate];
              const key = `acceptance:${JSON.stringify([o.gateIdentity ?? '', request.gate])}`;
              let baseline = o.queue.baseline(base, key);
              if (!baseline) {
                this.git(trainTree, 'reset', '--hard', base);
                this.git(trainTree, 'clean', '-fdx');
                baseline = await runGate(request.gate, trainTree, logPath);
                assertCandidate(trainTree, base, 'acceptance baseline', logPath);
                o.queue.saveBaseline(base, key, baseline);
              }
              o.fence.assertCurrent(request);
              if (target() !== base) continue;
              result.failsOnMain =
                !baseline.passed &&
                firstFailure(baseline.output, this.options.policy?.merge).fingerprint ===
                  result.firstFailure.fingerprint;
              if (result.failsOnMain)
                appendFileSync(
                  logPath,
                  `${integratesIntoDev ? 'Acceptance failure is pre-existing on dev' : 'Acceptance failure is pre-existing on main'}\n`,
                );
              result.stage = stage;
              return finish();
            }
          }
        }
        stage = 'merge';
        const integrationCommits = this.git(trainTree, 'rev-list', '--reverse', `${base}..${candidate}`)
          .split('\n')
          .filter(Boolean);
        const planner = o.fence as AttemptFence & {
          planIntegration?: (ref: AttemptRef, base: string, commit: string, commits: readonly string[]) => void;
        };
        planner.planIntegration?.(
          request,
          base,
          candidate,
          workspace
            ? taskCommits(sharedStore!.task(request.taskId), tip, this.options.policy?.merge)
            : integrationCommits,
        );
        o.queue.candidate(entry.id, candidate);
        let preparedControlPlaneRelease: PreparedControlPlaneRelease | undefined;
        if (controlPlane) {
          custody?.checkpoint();
          if (!releaseSnapshot || !lifecycleEvidence || !compatibilityCommand)
            throw new Error('Control-plane candidate reached publication without complete gate evidence');
          if (target() !== base || !this.controlPlaneSnapshotMatches(releaseSnapshot)) {
            retryMovedControlPlaneRefs();
            continue;
          }
          const release = await this.prepareControlPlaneRelease(
            request,
            [
              {
                entry,
                sourceCommit: request.workerCommit ?? candidate,
                changedFiles: result.changedFiles,
              },
            ],
            releaseSnapshot,
            candidate,
            lifecycleEvidence,
            compatibilityCommand,
            logPath,
          );
          if (release.transpileHandoff) {
            o.fence.assertCurrent(request);
            if (target() !== base || !this.controlPlaneSnapshotMatches(releaseSnapshot)) {
              retryMovedControlPlaneRefs();
              continue;
            }
            return release.transpileHandoff;
          }
          if (release.conflicts?.length) {
            const files = [...release.conflicts].sort();
            const sourceBranch = release.sourceBranch ?? mainBranch;
            const targetBranch = release.targetBranch ?? 'unknown';
            const cause = release.cause ?? 'Git reported a merge conflict without a cause';
            const report =
              `Control-plane release conflict from ${sourceBranch} into ${targetBranch}; ` +
              `files=[${files.join(', ')}]; cause=${cause}`;
            appendFileSync(logPath, `Candidate ${candidate} was not published.\n${report}\n`);
            result.stage = 'rebase';
            result.conflictedFiles = files;
            const targetHead =
              targetBranch === releaseSnapshot.stabilizeBranch
                ? releaseSnapshot.stabilizeHead
                : releaseSnapshot.devHead;
            const conflictContext = makeRebaseConflictContext(targetHead, request.workerCommit ?? tip, files);
            if (conflictContext) result.rebaseConflict = conflictContext;
            result.firstFailure = {
              ...firstFailure(report),
              assertion: report,
              fingerprint: createHash('sha256')
                .update(JSON.stringify({ sourceBranch, targetBranch, files, cause }))
                .digest('hex'),
            };
            const repeatedConflict = this.notifyControlPlaneConflict(
              request.taskId,
              recorded.manager,
              sourceBranch,
              candidate,
              targetBranch,
              files,
              cause,
              conflictContext,
            );
            if (repeatedConflict) result.controlPlaneConflictRepeated = true;
            return finish();
          }
          if (!release.prepared) {
            retryMovedControlPlaneRefs();
            continue;
          }
          transpileEvidence = release.devTranspile;
          kernelImportPassed = release.devKernelImport;
          preparedControlPlaneRelease = release.prepared;
          preparedControlPlaneRelease.record.source = { branch: request.branch, commit: tip };
        }
        if (target() !== base || (controlPlane && !this.controlPlaneSnapshotMatches(releaseSnapshot!))) {
          if (controlPlane) retryMovedControlPlaneRefs();
          continue;
        }
        if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${mainBranch}`)
          throw new Error('Main checkout HEAD changed while integrating');
        const advanced = o.fence.commitMerge(request, () => {
          // Retry uses the same BEGIN IMMEDIATE lock through this check, Git and task-state publication.
          if (target() !== base) return '';
          if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${mainBranch}`)
            throw new Error('Main checkout HEAD changed');
          if (controlPlane) {
            o.beforeIntegrationAdvance?.();
            o.beforePromotionAdvance?.();
            custody?.checkpoint();
            if (
              target() !== base ||
              !preparedControlPlaneRelease ||
              !this.controlPlaneSnapshotMatches(preparedControlPlaneRelease.snapshot)
            )
              return '';
            this.writeControlPlaneRecord(request, preparedControlPlaneRelease.record);
            if (!this.publishControlPlaneRelease(preparedControlPlaneRelease)) return '';
            this.syncMainCheckout(mainBranch, [preparedControlPlaneRelease.record.mainExpected, candidate]);
            if (!this.controlPlaneRecordPublished(preparedControlPlaneRelease.record))
              throw new Error('Control-plane release refs changed before the landing outcome was recorded');
          } else if (integratesIntoDev) {
            o.beforeIntegrationAdvance?.();
            assertCandidate(trainTree, candidate, 'dev root typecheck before ref advance', logPath);
            try {
              this.git(o.mainCheckout, 'update-ref', targetRef, candidate, base);
            } catch (error) {
              if (target() !== base) return '';
              throw error;
            }
          } else if (o.merge) o.merge(o.mainCheckout, candidate);
          else this.git(o.mainCheckout, 'merge', '--ff-only', '--no-edit', candidate);
          return candidate;
        });
        if (!advanced) {
          if (controlPlane) retryMovedControlPlaneRefs();
          continue;
        }
        if (integratesIntoDev && request.devResolution && o.trainResolver)
          o.trainResolver.devConflictLanded(request, workerCommit, candidate);
        if (targetBranch === (o.integrationBranch ?? 'dev') && !request.devResolution)
          pushDevInBackground(o.mainCheckout, o.stateDirectory, targetBranch, logPath, this.options.policy?.merge);
        if (workspace) {
          workspace.integrated(recorded.workspace!.module, candidate);
          try {
            await workspace.withLaunch(recorded.workspace!.module, () =>
              workspace.syncIdle(recorded.workspace!.module),
            );
          } catch (error) {
            appendFileSync(logPath, `Idle workspace dev merge deferred: ${error}\n`);
          }
        }
        result.passed = true;
        result.stage = 'merge';
        // Surface the durable release identity recorded for this publication.
        result.mergedCommit = preparedControlPlaneRelease?.record.mainCommit ?? candidate;
        this.notifyOwnersOfOutsideChanges(
          request,
          [
            ...new Set([
              ...outsideScope(
                (workspace
                  ? taskChangedPaths(sharedStore!.task(request.taskId), sourceTip, this.options.policy?.merge)
                  : (result.changedFiles ?? [])
                ).filter(
                  (path) => !derivedForPath(path, derivedFiles, (this.options.policy ?? defaultPolicy).brief).length,
                ),
                request.declaredPaths,
              ),
              ...markdownUnionFiles(logPath),
            ]),
          ],
          candidate,
          targetBranch,
          logPath,
        );
        if (controlPlane) await this.propagateControlPlaneCommit(candidate, request.taskId, recorded.manager, logPath);
        else if (stabilize)
          await this.mergeStabilizedCommitIntoDev(candidate, trainTree, request.taskId, recorded.manager, logPath);
        return finish();
      }
    } catch (error) {
      if (
        custody?.signal.aborted ||
        error instanceof StaleAttemptError ||
        error instanceof LandingTranspileUnavailableError ||
        error instanceof LandingArchitectureUnavailableError ||
        error instanceof LandingKernelImportUnavailableError ||
        error instanceof LandingTranspileInterruptedError ||
        error instanceof LandingArchitectureInterruptedError
      )
        throw error;
      const message = String(error);
      appendFileSync(logPath, `${message}\n`);
      result.stage = stage;
      if (stage === 'rebase' && candidateWorkspace) {
        const conflicts = canonicalConflictPaths(unmergedFiles(trainTree, this.options.policy?.merge));
        if (conflicts.length) {
          result.conflictedFiles = conflicts;
          const context = makeRebaseConflictContext(activeTargetHead, workerCommit, conflicts);
          if (context) result.rebaseConflict = context;
          result.firstFailure = firstFailure(message, this.options.policy?.merge);
          if (integratesIntoDev && !stabilize && !controlPlane) {
            if (o.trainResolver)
              return this.devResolutionHandoff(entry, result, activeTargetHead ?? target(), conflicts);
            result.conflictResolution = {
              method: 'worker',
              tokens: request.devResolution?.tokens ?? emptyTokens(),
              attempts: request.devResolution?.attempts ?? 0,
            };
            appendFileSync(
              logPath,
              `Dev landing conflict method=worker; resolver attempts=${result.conflictResolution.attempts}; tokens=${JSON.stringify(result.conflictResolution.tokens)}\n`,
            );
          }
        }
      }
      result.firstFailure ??= firstFailure(message, this.options.policy?.merge);
      return finish();
    } finally {
      result.hostMs = Date.now() - started;
      candidateWorkspace?.release();
    }
  }

  private notifyDevTypecheckFailure(
    taskId: string,
    managerId: string | undefined,
    command: readonly string[],
    output: string,
    candidate: string,
    logPath: string,
    label = 'root typecheck',
  ): void {
    const summary =
      `Task ${taskId} could not advance dev candidate ${candidate}: ${label} command ${command.join(' ')} failed. ` +
      `Compiler output: ${output.slice(-(this.options.policy ?? defaultPolicy).controlPlane.diagnosticCharacters)}. Full log: ${logPath}`.replace(
        /[\r\n]+/g,
        ' ',
      );
    const supermanager =
      this.options.supermanager ??
      localBranchSettings(this.options.mainCheckout).supermanager ??
      defaults.integration.supermanager;
    const managers = [...new Set([managerId, supermanager].filter((id): id is string => Boolean(id)))];
    const shared = (this.options.fence as AttemptFence & { db?: Database }).db;
    const path = join(this.options.stateDirectory, 'goal.sqlite');
    const owned = shared || !existsSync(path) ? undefined : openDb(path, this.options.policy?.storage);
    const db = shared ?? owned;
    if (!db) return;
    try {
      const inbox = new SqliteManagerInbox(
        db,
        this.options.inboxDirectory ?? join(this.options.stateDirectory, 'inboxes'),
        undefined,
        this.options.policy?.inbox,
      );
      for (const manager of managers)
        inbox.deliver({ managerId: manager, taskId, kind: 'instruction', evidencePath: logPath, summary });
    } finally {
      owned?.close();
    }
  }

  /** Publish a checked control-plane commit through the candidate branches without moving a ref past its current head. */
  private async propagateControlPlaneCommit(
    mainCommit: string,
    taskId: string,
    managerId: string | undefined,
    logPath: string,
  ): Promise<void> {
    const mainBranch = this.options.mainBranch ?? 'main';
    const stabilizeBranch =
      this.options.stabilizeBranch ?? localBranchSettings(this.options.mainCheckout).stabilizeBranch ?? 'stabilize';
    const devBranch = this.options.integrationBranch ?? 'dev';
    if (!this.commitIsAncestor(mainCommit, mainBranch)) {
      appendFileSync(
        logPath,
        `Cannot propagate control-plane commit ${mainCommit}: it is no longer on ${mainBranch}.\n`,
      );
      return;
    }

    const stableRef = `refs/heads/${stabilizeBranch}`;
    const stableHead = spawnSync('git', ['rev-parse', '--verify', stableRef], {
      cwd: this.options.mainCheckout,
      encoding: 'utf8',
    });
    let devSource = mainCommit;
    let sourceBranch = mainBranch;
    if (stableHead.status === 0) {
      const merged = await this.mergeCommitIntoBranch(mainCommit, mainBranch, stabilizeBranch, logPath);
      if (merged.conflicts) {
        this.notifyControlPlaneConflict(taskId, managerId, mainBranch, mainCommit, stabilizeBranch, merged.conflicts);
        return;
      }
      if (merged.error) {
        appendFileSync(logPath, `Cannot merge ${mainBranch} into ${stabilizeBranch}: ${merged.error}\n`);
        return;
      }
      if (!merged.commit) return;
      devSource = merged.commit;
      sourceBranch = stabilizeBranch;
    } else
      appendFileSync(
        logPath,
        `No ${stabilizeBranch} branch exists; merging ${mainBranch} directly into ${devBranch}.\n`,
      );

    const merged = await this.mergeCommitIntoBranch(devSource, sourceBranch, devBranch, logPath, spawnSync, {
      taskId,
      ...(managerId === undefined ? {} : { managerId }),
    });
    if (merged.conflicts) {
      this.notifyControlPlaneConflict(taskId, managerId, sourceBranch, devSource, devBranch, merged.conflicts);
      return;
    }
    if (merged.error) appendFileSync(logPath, `Cannot merge ${sourceBranch} into ${devBranch}: ${merged.error}\n`);
  }

  /** Build a non-fast-forward merge away from the checkout, then compare-and-swap the target ref. */
  private async mergeCommitIntoBranch(
    sourceCommit: string,
    sourceBranch: string,
    targetBranch: string,
    logPath: string,
    runSync: SpawnText = spawnSync,
    owner?: { taskId: string; managerId?: string },
  ): Promise<{ commit?: string; conflicts?: string[]; error?: string }> {
    const checkout = this.options.mainCheckout;
    const targetRef = `refs/heads/${targetBranch}`;
    for (let attempt = 0; attempt < (this.options.policy ?? defaultPolicy).integration.advanceAttempts; attempt++) {
      const targetResult = runSync('git', ['rev-parse', '--verify', targetRef], {
        cwd: checkout,
        encoding: 'utf8',
      });
      if (targetResult.status !== 0) {
        const detail = targetResult.stderr?.trim() || targetResult.error?.message || 'missing ref';
        return {
          error: `branch ${targetBranch} does not exist: ${detail}`,
        };
      }
      const targetHead = targetResult.stdout?.trim() ?? '';
      if (isAncestor(checkout, sourceCommit, targetHead, this.options.policy?.merge)) return { commit: targetHead };

      const tree = resolve(this.options.worktreeRoot, `control-plane-merge-${randomUUID()}`);
      let mergeWorkspace: TrainWorkspace | undefined;
      try {
        mergeWorkspace = this.trainWorkspace(tree, targetHead, { cleanup: { onError: 'ignore' } });
        const merged = runSync(
          'git',
          ['merge', '--no-ff', '--no-edit', '-m', `Merge ${sourceBranch} into ${targetBranch}`, sourceCommit],
          { cwd: tree, encoding: 'utf8' },
        );
        const output = `${merged.stdout ?? ''}${merged.stderr ?? ''}` || merged.error?.message || '';
        if (merged.status !== 0) {
          const conflicts = this.git(tree, 'diff', '--name-only', '--diff-filter=U', '-z').split('\0').filter(Boolean);
          try {
            this.git(tree, 'merge', '--abort');
          } catch {}
          appendFileSync(
            logPath,
            `Merge ${sourceBranch} ${sourceCommit} into ${targetBranch} aborted${conflicts.length ? ` on ${conflicts.join(', ')}` : ''}: ${output}\n`,
          );
          return conflicts.length ? { conflicts } : { error: output.trim() || 'merge failed without conflict paths' };
        }

        const commit = this.git(tree, 'rev-parse', 'HEAD');
        if (targetBranch === (this.options.integrationBranch ?? 'dev')) {
          if (
            !existsSync(join(tree, 'node_modules')) &&
            existsSync(join(tree, 'bun.lock')) &&
            existsSync(join(tree, 'package.json'))
          )
            installShared(tree, undefined, undefined, this.options.policy);
          const { command, result, kind } = await this.checkDevCandidate(tree, targetHead, commit, logPath);
          if (!result.passed) {
            const label = kind === 'boot' ? 'boot check' : 'root typecheck';
            const output =
              result.output ||
              (kind === 'boot' ? 'Boot check failed without output' : 'Root typecheck failed without compiler output');
            appendFileSync(logPath, `Required ${label} failed before advancing ${targetBranch}:\n${output}\n`);
            if (owner)
              this.notifyDevTypecheckFailure(owner.taskId, owner.managerId, command, output, commit, logPath, label);
            return {
              error: `${kind === 'boot' ? 'Boot check' : 'Root typecheck'} failed before advancing ${targetBranch}: ${output}`,
            };
          }
        }
        this.options.beforePromotionAdvance?.();
        try {
          if (targetBranch === (this.options.integrationBranch ?? 'dev'))
            assertCandidateIntegrity(
              tree,
              commit,
              'dev root typecheck before ref advance',
              logPath,
              this.options.runCandidateGit,
              this.options.policy?.integration,
            );
          this.git(checkout, 'update-ref', targetRef, commit, targetHead);
          if (targetBranch === (this.options.integrationBranch ?? 'dev'))
            pushDevInBackground(
              checkout,
              this.options.stateDirectory,
              targetBranch,
              logPath,
              this.options.policy?.merge,
            );
          return { commit };
        } catch (error) {
          const current = spawnSync('git', ['rev-parse', '--verify', targetRef], {
            cwd: checkout,
            encoding: 'utf8',
          });
          if (current.status === 0 && current.stdout.trim() !== targetHead) {
            appendFileSync(logPath, `${targetBranch} moved during merge; retrying against ${current.stdout.trim()}.\n`);
            continue;
          }
          return { error: String(error) };
        }
      } catch (error) {
        return { error: String(error) };
      } finally {
        mergeWorkspace?.release();
      }
    }
    return { error: `${targetBranch} moved during all five merge attempts` };
  }

  private notifyControlPlaneConflict(
    taskId: string,
    managerId: string | undefined,
    sourceBranch: string,
    sourceCommit: string,
    targetBranch: string,
    files: readonly string[],
    cause = 'Git reported a merge conflict',
    conflictContext?: RebaseConflictContext,
  ): boolean {
    const details = {
      sourceBranch,
      targetBranch,
      files: [...files].sort(),
      cause,
      ...(conflictContext
        ? { targetHead: conflictContext.targetHead, workerCommit: conflictContext.workerCommit }
        : {}),
    };
    const fingerprint = createHash('sha256').update(JSON.stringify(details)).digest('hex');
    const taskRecordPath = this.controlPlaneConflictPath(taskId);
    let previousTaskFingerprint: string | undefined;
    try {
      const previous = JSON.parse(readFileSync(taskRecordPath, 'utf8')) as {
        taskId?: string;
        fingerprint?: string;
      };
      if (previous.taskId === taskId) previousTaskFingerprint = previous.fingerprint;
    } catch {
      // A missing or invalid task record permits a new bounded conflict attempt.
    }
    if (previousTaskFingerprint === fingerprint) return true;

    mkdirSync(this.options.stateDirectory, { recursive: true });
    const taskTemporary = `${taskRecordPath}.${randomUUID()}.tmp`;
    writeFileSync(taskTemporary, `${JSON.stringify({ taskId, fingerprint, ...details }, null, 2)}\n`, { mode: 0o600 });
    renameSync(taskTemporary, taskRecordPath);

    const recordPath = join(this.options.stateDirectory, 'control-plane-conflict.json');
    let previousFingerprint: string | undefined;
    try {
      previousFingerprint = (JSON.parse(readFileSync(recordPath, 'utf8')) as { fingerprint?: string }).fingerprint;
    } catch {
      // A missing or invalid record permits one new notice.
    }
    if (previousFingerprint === fingerprint) return false;
    const temporary = `${recordPath}.${randomUUID()}.tmp`;
    writeFileSync(temporary, `${JSON.stringify({ taskId, fingerprint, ...details }, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, recordPath);
    const summary =
      `Task ${taskId} ${sourceBranch} ${sourceCommit} conflicts with ${targetBranch}: ${files.join(', ')}. ` +
      `Cause: ${cause}. ${targetBranch} was left unchanged.`.replace(/[\r\n]+/g, ' ');
    const supermanager =
      this.options.supermanager ??
      localBranchSettings(this.options.mainCheckout).supermanager ??
      defaults.integration.supermanager;
    const managers = [...new Set([managerId, supermanager].filter((id): id is string => Boolean(id)))];
    const shared = (this.options.fence as AttemptFence & { db?: Database }).db;
    const path = join(this.options.stateDirectory, 'goal.sqlite');
    const owned = shared || !existsSync(path) ? undefined : openDb(path, this.options.policy?.storage);
    const db = shared ?? owned;
    if (!db) return false;
    try {
      const inbox = new SqliteManagerInbox(
        db,
        this.options.inboxDirectory ?? join(this.options.stateDirectory, 'inboxes'),
        undefined,
        this.options.policy?.inbox,
      );
      for (const manager of managers) inbox.deliver({ managerId: manager, taskId, kind: 'spec-conflict', summary });
    } finally {
      owned?.close();
    }
    return false;
  }

  /** Merge the new stabilize commit into dev. A conflict leaves stabilize advanced and wakes both managers. */
  private async mergeStabilizedCommitIntoDev(
    candidate: string,
    trainTree: string,
    taskId: string,
    managerId: string | undefined,
    logPath: string,
  ): Promise<void> {
    const devBranch = this.options.integrationBranch ?? 'dev';
    const devRef = `refs/heads/${devBranch}`;
    try {
      if (this.commitIsAncestor(candidate, devBranch)) {
        // Merged, by the train or by hand: a later conflict is news again.
        rmSync(join(this.options.stateDirectory, 'stabilize-conflict.json'), { force: true });
        return;
      }
      for (let attempt = 0; attempt < (this.options.policy ?? defaultPolicy).integration.advanceAttempts; attempt++) {
        const expected = this.ensureBranch(devBranch);
        try {
          this.git(trainTree, 'merge', '--abort');
        } catch {
          /* The worktree is not merging. */
        }
        this.git(trainTree, 'reset', '--hard', expected);
        this.git(trainTree, 'clean', '-fdx');
        try {
          this.git(trainTree, 'merge', '--no-ff', '--no-edit', candidate);
        } catch (error) {
          const files = unmergedFiles(trainTree, this.options.policy?.merge);
          const policy = this.options.policy ?? defaultPolicy;
          const formatCommand = this.options.formatCommand ?? [
            resolve(this.options.mainCheckout, 'node_modules/.bin/oxfmt'),
            ...FORMAT_FLAGS,
          ];
          const resolution = files.length
            ? resolveCandidateConflictSet(
                trainTree,
                files,
                this.options.derivedFiles ?? defaultDerivedFiles,
                logPath,
                formatCommand,
                'insertions',
                3,
                policy.brief,
                this.options.policy?.merge,
              )
            : undefined;
          if (resolution?.ok) {
            const actions = [
              ...(resolution.mechanicalPaths.length
                ? [`resolving mechanical conflicts: ${resolution.mechanicalPaths.join(', ')}`]
                : []),
              ...(resolution.derivedPaths.length
                ? [`regenerating derived conflicts: ${resolution.derivedPaths.join(', ')}`]
                : []),
            ];
            appendFileSync(logPath, `Stabilize ${candidate} merged into ${devBranch} ${actions.join('; ')}\n`);
            this.git(trainTree, '-c', 'core.editor=true', 'commit', '--no-edit');
          } else {
            try {
              this.git(trainTree, 'merge', '--abort');
            } catch {
              /* Already cleared. */
            }
            appendFileSync(
              logPath,
              `Stabilize ${candidate} did not merge into ${devBranch}: ${files.join(', ') || error}\n`,
            );
            this.notifyStabilizeConflict(taskId, managerId, candidate, files);
            return;
          }
        }
        const merged = this.git(trainTree, 'rev-parse', 'HEAD');
        if (merged === expected) return;
        if (
          !existsSync(join(trainTree, 'node_modules')) &&
          existsSync(join(trainTree, 'bun.lock')) &&
          existsSync(join(trainTree, 'package.json'))
        )
          installShared(trainTree, undefined, undefined, this.options.policy);
        try {
          const { command, result, kind } = await this.checkDevCandidate(trainTree, expected, merged, logPath);
          if (!result.passed) {
            const label = kind === 'boot' ? 'boot check' : 'root typecheck';
            const output =
              result.output ||
              (kind === 'boot' ? 'Boot check failed without output' : 'Root typecheck failed without compiler output');
            appendFileSync(logPath, `Required ${label} failed before advancing ${devBranch}:\n${output}\n`);
            this.notifyDevTypecheckFailure(taskId, managerId, command, output, merged, logPath, label);
            return;
          }
        } catch (error) {
          const output = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
          this.notifyDevTypecheckFailure(
            taskId,
            managerId,
            rootTypecheckCommand(changedFiles(trainTree, expected, this.options.policy?.merge)),
            output,
            merged,
            logPath,
          );
          appendFileSync(logPath, `Required root typecheck could not validate ${merged}: ${output}\n`);
          return;
        }
        try {
          this.git(this.options.mainCheckout, 'update-ref', devRef, merged, expected);
          pushDevInBackground(
            this.options.mainCheckout,
            this.options.stateDirectory,
            devBranch,
            logPath,
            this.options.policy?.merge,
          );
          rmSync(join(this.options.stateDirectory, 'stabilize-conflict.json'), { force: true });
          return;
        } catch (error) {
          if (this.git(this.options.mainCheckout, 'rev-parse', devRef) === expected) throw error;
          if (attempt + 1 >= (this.options.policy ?? defaultPolicy).integration.advanceAttempts)
            throw new Error(`dev moved while merging stabilize ${candidate}`);
        }
      }
    } catch (error) {
      appendFileSync(logPath, `${error}\n`);
      this.notifyStabilizeConflict(taskId, managerId, candidate, []);
    }
  }

  private commitIsAncestor(commit: string, branch: string): boolean {
    try {
      this.git(this.options.mainCheckout, 'merge-base', '--is-ancestor', commit, branch);
      return true;
    } catch {
      return false;
    }
  }

  private ensureBranch(branch: string): string {
    const reference = `refs/heads/${branch}`;
    try {
      return this.git(this.options.mainCheckout, 'rev-parse', '--verify', reference);
    } catch {
      const main = this.git(
        this.options.mainCheckout,
        'rev-parse',
        '--verify',
        `refs/heads/${this.options.mainBranch ?? 'main'}`,
      );
      try {
        this.git(this.options.mainCheckout, 'branch', '--', branch, main);
      } catch (error) {
        try {
          return this.git(this.options.mainCheckout, 'rev-parse', '--verify', reference);
        } catch {
          throw error;
        }
      }
      return main;
    }
  }

  /** Combined main cohorts need separate exact-source owner authority for every additional file. */
  private checkControlPlaneScope(files: readonly string[], request: LandingRequest, logPath: string): void {
    const outside = outsideScope(files, request.declaredPaths);
    if (outside.length) throw new Error(`Changed files require an exact native scope approval: ${outside.join(', ')}`);
    this.checkScope(files, request, logPath);
  }

  private commitDirtySource(
    request: LandingRequest,
    tip: string,
    frozen: readonly { path: string; hash: string }[],
    logPath: string,
  ): { tip: string; committed: boolean; frozenPaths: string[] } {
    if (this.git(request.worktree, 'rev-parse', 'HEAD') !== tip)
      throw new Error('Worker worktree HEAD no longer matches its source branch');
    const frozenPaths = changedFrozenFiles(request.worktree, frozen);
    if (frozenPaths.length) return { tip, committed: false, frozenPaths };
    const paths = landingWorkingFiles(request.worktree, request.declaredPaths, this.options.policy?.merge);
    const dropped = stagePaths(
      request.worktree,
      paths,
      this.options.policy?.merge,
      request.declaredPaths,
      (this.options.policy ?? defaultPolicy).brief,
    );
    if (dropped.length)
      appendFileSync(logPath, `Ignored paths not declared by the brief were dropped: ${dropped.join(', ')}\n`);
    const staged = mergeGit(
      request.worktree,
      ['diff', '--cached', '--quiet', 'HEAD', '--'],
      this.options.policy?.merge,
    );
    if (staged.error || staged.status === null || staged.status > 1)
      throw new Error(staged.stderr?.trim() || staged.error?.message || 'Cannot inspect staged worker changes');
    if (staged.status === 0) return { tip, committed: false, frozenPaths: [] };
    this.git(
      request.worktree,
      '-c',
      'user.name=REZICS Goal',
      '-c',
      'user.email=goal@rezics.invalid',
      'commit',
      '-m',
      'goal: commit remaining worker changes',
    );
    const committedTip = this.git(this.options.mainCheckout, 'rev-parse', '--verify', `${request.branch}^{commit}`);
    if (this.git(request.worktree, 'rev-parse', 'HEAD') !== committedTip)
      throw new Error('Worker commit did not update its source branch');
    appendFileSync(logPath, `Committed remaining worker changes before landing: ${paths.join(', ')}\n`);
    return { tip: committedTip, committed: true, frozenPaths: [] };
  }

  /**
   * Declared paths say where the work is expected, not a fence: a worker may change other files its acceptance or a
   * defect blocking it needs, and they are logged. Only risk areas the brief did not declare stay closed.
   */
  private checkScope(files: readonly string[], request: LandingRequest, logPath: string): void {
    const outside = outsideScope(files, request.declaredPaths);
    if (!outside.length) return;
    const refused = outside.filter((path) =>
      isProtectedRiskPath(path, request.protectedPaths, request.protectedRiskAreas, this.options.policy?.brief),
    );
    if (refused.length) throw new Error(`Changes in undeclared risk areas: ${refused.join(', ')}`);
    appendFileSync(logPath, `Changed outside declared paths (allowed): ${outside.join(', ')}\n`);
  }

  /**
   * A worker may change files outside its declared paths, and its landing runs only its own acceptance, so another
   * Goal's tests may break without that Goal knowing why. Each Goal whose tasks declare such a file most specifically
   * is told at once, with the commit. A file the landing task's own Goal declares most specifically is its own.
   */
  private notifyOwnersOfOutsideChanges(
    request: LandingRequest,
    files: readonly string[],
    commit: string,
    branch: string,
    logPath: string,
  ): void {
    const shared = (this.options.fence as AttemptFence & { db?: Database }).db;
    const path = join(this.options.stateDirectory, 'goal.sqlite');
    const owned = shared || !existsSync(path) ? undefined : openDb(path, this.options.policy?.storage);
    const db = shared ?? owned;
    if (!db) return;
    try {
      // A retry may have resolved the Markdown before the train saw it. Carry that evidence into the landing
      // log so batch and single landings send the same notice, including to this task's own Goal.
      const unionFiles = new Set(markdownUnionFiles(logPath));
      for (const row of db
        .query('SELECT body FROM worker_attempts WHERE task_id=? AND attempt<=?')
        .all(request.taskId, request.attempt) as { body: string }[]) {
        const attempt = JSON.parse(row.body) as { logPath: string };
        for (const file of markdownUnionFiles(`${attempt.logPath}.rebase`)) {
          if (unionFiles.has(file)) continue;
          unionFiles.add(file);
          appendFileSync(logPath, `Rebase resolved mechanical conflicts: ${file}; Markdown union: ${file}\n`);
        }
      }
      const noticedFiles = [...new Set([...files, ...unionFiles])];
      if (!noticedFiles.length) return;
      type Row = { id: string; state?: string; brief?: { goal?: string; manager?: string; paths?: string[] } };
      const tasks = (db.query('SELECT body FROM worker_tasks').all() as { body: string }[])
        .map((row) => JSON.parse(row.body) as Row)
        .filter((task) => task.state !== 'cancelled' && task.brief?.goal && task.brief.paths?.length);
      const own = tasks.find((task) => task.id === request.taskId)?.brief?.goal;
      const literal = (pattern: string) => pattern.split(/[*?[{]/, 1)[0]!.length;
      const byManager = new Map<string, string[]>();
      for (const file of noticedFiles) {
        let best = -1;
        let owners = new Set<string>();
        let goals = new Set<string>();
        for (const task of tasks) {
          for (const pattern of task.brief!.paths!) {
            if (!matchesPath(file, [pattern], (this.options.policy ?? defaultPolicy).brief)) continue;
            const specificity = literal(pattern);
            if (specificity > best) {
              best = specificity;
              owners = new Set();
              goals = new Set();
            }
            if (specificity === best) {
              owners.add(task.brief!.manager ?? task.brief!.goal!);
              goals.add(task.brief!.goal!);
            }
          }
        }
        if (own && goals.has(own) && !unionFiles.has(file)) continue;
        for (const manager of owners) byManager.set(manager, [...(byManager.get(manager) ?? []), file]);
      }
      if (!byManager.size) return;
      const inbox = new SqliteManagerInbox(
        db,
        this.options.inboxDirectory ?? join(this.options.stateDirectory, 'inboxes'),
        undefined,
        this.options.policy?.inbox,
      );
      for (const [manager, changed] of byManager) {
        const unions = changed.filter((file) => unionFiles.has(file));
        const outside = changed.filter((file) => !unionFiles.has(file));
        const summary = (
          `Task ${request.taskId}${own ? ` (${own})` : ''} ` +
          (outside.length
            ? `changed files your tasks declare, outside its own paths, now on ${branch} ${commit}: ${outside.join(', ')}. Its landing ran only its own acceptance: check these against your tests.`
            : `landed on ${branch} ${commit}.`) +
          (unions.length ? ` Markdown union: ${unions.join(', ')}. Review section ordering.` : '')
        ).replace(/[\r\n]+/g, ' ');
        inbox.deliver({ managerId: manager, taskId: request.taskId, kind: 'instruction', summary });
        appendFileSync(logPath, `Told ${manager} of changes to its files: ${changed.join(', ')}\n`);
      }
    } finally {
      owned?.close();
    }
  }

  private notifyStabilizeConflict(
    taskId: string,
    managerId: string | undefined,
    commit: string,
    files: readonly string[],
  ): void {
    // The same unresolved conflict comes back with every later integration; one notice per conflict is enough, and the
    // watchdog reports a stabilize branch that stays out of dev.
    const record = join(this.options.stateDirectory, 'stabilize-conflict.json');
    const key = [...files].sort().join('\n');
    try {
      if (existsSync(record) && (JSON.parse(readFileSync(record, 'utf8')) as { key?: string }).key === key) return;
    } catch {
      /* Notify again rather than never. */
    }
    writeFileSync(record, JSON.stringify({ key, taskId, commit }));
    const summary = `Task ${taskId} stabilize ${commit} conflicts with dev: ${files.join(', ')}`.replace(
      /[\r\n]+/g,
      ' ',
    );
    const supermanager =
      this.options.supermanager ??
      localBranchSettings(this.options.mainCheckout).supermanager ??
      defaults.integration.supermanager;
    const managers = [...new Set([managerId, supermanager].filter((id): id is string => Boolean(id)))];
    const shared = (this.options.fence as AttemptFence & { db?: Database }).db;
    const path = join(this.options.stateDirectory, 'goal.sqlite');
    const owned = shared || !existsSync(path) ? undefined : openDb(path, this.options.policy?.storage);
    const db = shared ?? owned;
    if (!db) return;
    try {
      const inbox = new SqliteManagerInbox(
        db,
        this.options.inboxDirectory ?? join(this.options.stateDirectory, 'inboxes'),
        undefined,
        this.options.policy?.inbox,
      );
      for (const manager of managers) inbox.deliver({ managerId: manager, taskId, kind: 'spec-conflict', summary });
    } finally {
      owned?.close();
    }
  }

  private assertLegacyControlPlaneGeneration(
    store: WorkerStore,
    request: LandingRequest,
    acceptedCommit: string,
  ): void {
    const task = store.task(request.taskId);
    // Before identity snapshots existed, native requests and immutable brief files carried this generation.
    const requested = store.events(request.taskId, request.attempt).find((event) => event.kind === 'landing-requested');
    const authorized = store
      .events(request.taskId, request.attempt)
      .findLast((event) => event.kind === 'manager-landing-authorized');
    const { managerLanding: _authorization, ...original } = request;
    const priorRequest = requested ? (JSON.parse(requested.body) as LandingRequest) : undefined;
    if (priorRequest?.managerLanding) delete priorRequest.managerLanding;
    // The original settlement names workerCommit. Older manager authorization rebuilt the request
    // without that optional field. Accept that existing representation only when the original source
    // itself equals the immutable manager-accepted commit; never substitute a guessed identity.
    if (priorRequest?.workerCommit && !original.workerCommit) {
      if (priorRequest.workerCommit !== acceptedCommit)
        throw new Error('Legacy readmission original source differs from accepted source');
      delete priorRequest.workerCommit;
    }
    if (
      !priorRequest ||
      !isDeepStrictEqual(priorRequest, original) ||
      !authorized ||
      !isDeepStrictEqual(JSON.parse(authorized.body), request.managerLanding) ||
      readFileSync(task.briefPath, 'utf8') !== task.brief.markdown
    )
      throw new Error('Legacy readmission contract/request generation is not exact');
  }

  /** Historical generations have immutable objects and receipts, not current branch/attempt fences. */
  private historicalControlPlaneIdentity(
    store: WorkerStore,
    previous: ControlPlaneBatchJournal,
    member: ControlPlaneBatchSource,
  ): string {
    const entry = this.options.queue.entry(member);
    if (
      !entry ||
      entry.batchId !== previous.batchId ||
      entry.outcome ||
      entry.delivered ||
      entry.candidate ||
      entry.request.managerLanding?.managerId !== previous.manifest.managerId ||
      entry.request.managerLanding.acceptedCommit !== member.acceptedCommit ||
      (entry.request.workerCommit && entry.request.workerCommit !== member.acceptedCommit)
    )
      throw new Error('Historical cohort request is processed, published, changed or claimed elsewhere');
    if (this.git(this.options.mainCheckout, 'rev-parse', `${member.acceptedCommit}^{commit}`) !== member.acceptedCommit)
      throw new Error('Historical accepted source object is unavailable');
    const published = this.readControlPlaneRecord(entry.request);
    if (published && this.controlPlaneRecordPublished(published))
      throw new Error('Prior published release record is immutable');
    const saved = previous.identities?.[member.taskId];
    if (saved) {
      const identity = JSON.parse(saved) as { request: LandingRequest; brief: Task['brief'] };
      if (!isDeepStrictEqual(identity.request, entry.request) || identity.brief.manager !== previous.manifest.managerId)
        throw new Error('Historical request/contract generation changed');
      return saved;
    }
    // Public retries retain brief files and hash links. Reconstruct only this exact historical generation.
    let markdown = readFileSync(join(this.options.stateDirectory, 'briefs', `${member.taskId}.md`), 'utf8');
    for (const attempt of store.attempts(member.taskId).filter((value) => value.attempt <= member.attempt)) {
      if (!attempt.newBriefHash) continue;
      if (attempt.previousBriefHash !== controlPlaneBriefHash(markdown))
        throw new Error('Historical brief retry lineage changed');
      markdown = readFileSync(
        join(this.options.stateDirectory, 'briefs', `${member.taskId}-${attempt.attempt}.md`),
        'utf8',
      );
      if (attempt.newBriefHash !== controlPlaneBriefHash(markdown)) throw new Error('Historical brief hash changed');
    }
    const brief = parseBrief(
      markdown,
      readRiskOwnership(
        this.options.riskAreasFile ?? join(import.meta.dir, '../risk-areas.json'),
        this.options.policy?.brief,
      ),
      this.options.policy?.brief,
    );
    const requested = store.events(member.taskId, member.attempt).find((event) => event.kind === 'landing-requested');
    const authorized = store
      .events(member.taskId, member.attempt)
      .findLast((event) => event.kind === 'manager-landing-authorized');
    const { managerLanding: _authorization, ...original } = entry.request;
    const settled = requested ? (JSON.parse(requested.body) as LandingRequest) : undefined;
    if (settled?.managerLanding) delete settled.managerLanding;
    if (settled?.workerCommit && !original.workerCommit && settled.workerCommit === member.acceptedCommit)
      delete settled.workerCommit;
    if (
      brief.manager !== previous.manifest.managerId ||
      brief.goal !== 'control-plane' ||
      !isDeepStrictEqual(brief.paths, entry.request.declaredPaths) ||
      !isDeepStrictEqual(brief.acceptance.command, entry.request.gate) ||
      !isDeepStrictEqual(settled, original) ||
      !authorized ||
      !isDeepStrictEqual(JSON.parse(authorized.body), entry.request.managerLanding)
    )
      throw new Error('Historical accepted request/brief/source lineage is not exact');
    return JSON.stringify({ request: entry.request, brief });
  }

  private assertControlPlaneRetryLineage(
    store: WorkerStore,
    prior: ControlPlaneBatchSource,
    current: ControlPlaneBatchSource,
    historicalIdentity: string,
  ): void {
    if (
      current.taskId !== prior.taskId ||
      current.attempt <= prior.attempt ||
      current.acceptedCommit === prior.acceptedCommit
    )
      throw new Error('Corrected generation must be a newer accepted source of the same task');
    let hash = controlPlaneBriefHash((JSON.parse(historicalIdentity) as { brief: Task['brief'] }).brief.markdown);
    for (let number = prior.attempt; number < current.attempt; number++) {
      const old = store.attempt({ taskId: prior.taskId, attempt: number });
      const next = store.attempt({ taskId: prior.taskId, attempt: number + 1 });
      if (
        old.state !== 'superseded' ||
        !old.supersededFinalized ||
        !store.events(prior.taskId, next.attempt).some((event) => event.kind === 'worker-run-started')
      )
        throw new Error('Corrected generation requires the actual public retry lineage');
      if (next.newBriefHash || next.previousBriefHash) {
        if (next.previousBriefHash !== hash || !next.newBriefHash)
          throw new Error('Corrected brief retry lineage changed');
        hash = next.newBriefHash;
      }
    }
    const task = store.task(current.taskId);
    const requested = store.events(current.taskId, current.attempt).find((event) => event.kind === 'landing-requested');
    const settled = requested ? (JSON.parse(requested.body) as LandingRequest) : undefined;
    if (
      hash !== controlPlaneBriefHash(task.brief.markdown) ||
      readFileSync(task.briefPath, 'utf8') !== task.brief.markdown ||
      settled?.workerCommit !== current.acceptedCommit ||
      settled.branch !== task.branch ||
      settled.worktree !== task.worktree
    )
      throw new Error('Corrected generation lacks its exact public brief/source settlement');
  }

  /** Owner receiving operation: no checks, refs, task transitions or outcome rewriting. */
  async supersedeControlPlaneBatch(
    input: ControlPlaneBatchSupersession,
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<ControlPlaneBatchSupersessionResult> {
    const o = this.options;
    if (!(o.fence instanceof WorkerStore) || o.queue.db !== o.fence.db)
      throw new Error('Supersession requires the native shared worker store');
    const store = o.fence;
    const manifest = parseControlPlaneBatchManifest(input.replacement);
    const actor = authenticatedManager(store.db, env);
    if (env.GOAL_TASK_ID || env.GOAL_ATTEMPT || !actor || actor.id !== manifest.managerId)
      throw new Error('Supersession requires an authenticated owning manager session');
    if (
      input.version !== 1 ||
      !/^[0-9a-f]{64}$/.test(input.previousBatchId) ||
      !input.handoff ||
      !/^[0-9a-f]{64}$/.test(input.handoff.journalHash) ||
      !input.handoff.evidence?.trim() ||
      !Array.isArray(input.handoff.ownedCommands) ||
      (input.handoff.inventory !== undefined &&
        !['complete', 'legacy-inventory-unavailable'].includes(input.handoff.inventory)) ||
      !Array.isArray(input.changedInputs) ||
      !input.changedInputs.length
    )
      throw new Error('Supersession requires exact verified terminal handoff and changed producer inputs');
    const batchId = controlPlaneBatchId(manifest);
    if (batchId === input.previousBatchId) throw new Error('Replacement cohort must genuinely change');
    const lease = acquireDirectoryLease(join(o.stateDirectory, 'train-main.lease'), this.options.policy?.leases);
    try {
      const path = join(o.stateDirectory, `control-plane-batch-${input.previousBatchId}.json`);
      const writeClosure = (previous: ControlPlaneBatchJournal, result: ControlPlaneBatchSupersessionResult) => {
        const temporary = `${path}.${randomUUID()}.tmp`;
        writeFileSync(temporary, JSON.stringify({ ...previous, superseded: result }, null, 2) + '\n', { mode: 0o600 });
        renameSync(temporary, path);
      };
      const saved = o.queue.controlPlaneSupersession(input.previousBatchId);
      if (saved) {
        const receipt = JSON.parse(saved) as {
          input: ControlPlaneBatchSupersession;
          previous: ControlPlaneBatchJournal;
          result: ControlPlaneBatchSupersessionResult;
        };
        if (!isDeepStrictEqual(receipt.input, input))
          throw new Error('Supersession already has a different immutable replacement');
        // The transaction is authoritative if a crash interrupted journal materialization.
        writeClosure(receipt.previous, receipt.result);
        return receipt.result;
      }
      const raw = readFileSync(path, 'utf8');
      const previous = JSON.parse(raw) as ControlPlaneBatchJournal;
      if (
        createHash('sha256').update(raw).digest('hex') !== input.handoff.journalHash ||
        previous.version !== 1 ||
        previous.batchId !== input.previousBatchId ||
        previous.superseded ||
        controlPlaneBatchId(previous.manifest) !== input.previousBatchId ||
        previous.manifest.managerId !== actor.id
      )
        throw new Error('Supersession journal identity, owner or generation changed');
      const dead = (identity: ProcessIdentity) => {
        if (
          !identity ||
          !Number.isSafeInteger(identity.pid) ||
          identity.pid < 1 ||
          !Number.isSafeInteger(identity.group) ||
          identity.group < 1 ||
          !/^\d+$/.test(identity.start) ||
          !identity.boot
        )
          throw new Error('Verified physical process incarnation is required');
        if (
          sameProcess(identity) ||
          groupMembers(identity.group).some(
            (member) => member.boot === identity.boot && BigInt(member.start) >= BigInt(identity.start),
          )
        )
          throw new Error('Prior controller or owned command is still active');
      };
      dead(input.handoff.controller);
      for (const command of input.handoff.ownedCommands) dead(command);
      if (previous.controller && !isDeepStrictEqual(previous.controller, input.handoff.controller))
        throw new Error('Terminal handoff names the wrong controller incarnation');
      // Unknown legacy children are not a physical cleanup receipt. Inspect only positively recorded identities.
      for (const member of previous.manifest.members) {
        for (const event of store
          .events(member.taskId, member.attempt)
          .filter((event) => event.kind === 'train-resolver-process')) {
          const identity = (JSON.parse(event.body) as { process?: ProcessIdentity }).process;
          if (identity) dead(identity);
        }
      }
      const failures: { candidate: string; indices: number[] }[] = [];
      for (const [key, node] of Object.entries(previous.nodes)) {
        if (
          (node.prepared && this.controlPlaneRecordPublished(node.prepared.record)) ||
          previous.results.some((result) => result.disposition !== 'excluded')
        )
          throw new Error('A published prior cohort cannot be superseded');
        for (const proof of node.proofs ?? [])
          if (!proof.result.passed && !proof.result.timedOut) {
            if (!proof.result.failedCommand?.length || !proof.result.output)
              throw new Error('Retained negative proof lacks its actual command or output');
            failures.push({
              candidate: proof.candidate,
              indices: proof.sources.map((source) =>
                previous.manifest.members.findIndex(
                  (member) =>
                    member.taskId === source.taskId &&
                    member.attempt === source.attempt &&
                    member.acceptedCommit === source.acceptedCommit,
                ),
              ),
            });
          }
        if (!node.proofs?.length && node.failure) {
          const supplied = input.handoff.failures?.find((failure) => failure.node === key);
          const log = readFileSync(node.logPath, 'utf8');
          if (
            !supplied ||
            !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(supplied.candidate) ||
            supplied.output !== node.failure ||
            !log.includes(supplied.output) ||
            !log.includes(`Control-plane checks on ${supplied.candidate},`) ||
            !CONTROL_PLANE_CHECKS.some((command) => isDeepStrictEqual(command, supplied.failedCommand)) ||
            !log.includes(`(${supplied.failedCommand.join(' ')}: failed in `)
          )
            throw new Error('Legacy supersession requires exact retained failed candidate, command and output');
          failures.push({ candidate: supplied.candidate, indices: node.nativeMembers ?? node.indices });
        }
      }
      if (!failures.length) throw new Error('Supersession requires a retained completed native failure');
      for (const failure of failures)
        for (const index of failure.indices) {
          const member = previous.manifest.members[index];
          if (
            !member ||
            !isAncestor(o.mainCheckout, member.acceptedCommit, failure.candidate, this.options.policy?.merge)
          )
            throw new Error('Retained failure candidate does not contain its actual accepted sources');
        }
      const priorMembers = previous.manifest.members;
      const added = manifest.members.filter((member) => !priorMembers.some((prior) => prior.taskId === member.taskId));
      const sameSource = (left: ControlPlaneBatchSource, right: ControlPlaneBatchSource) =>
        left.taskId === right.taskId && left.attempt === right.attempt && left.acceptedCommit === right.acceptedCommit;
      const mappings =
        input.memberMapping ??
        priorMembers.map((previous) => ({ previous, disposition: 'replacement' as const, current: previous }));
      if (
        !Array.isArray(mappings) ||
        mappings.length !== priorMembers.length ||
        new Set(mappings.map((mapping) => mapping.previous?.taskId)).size !== priorMembers.length ||
        mappings.some(
          (mapping) =>
            !mapping.previous ||
            !priorMembers.some((prior) => sameSource(prior, mapping.previous)) ||
            (mapping.disposition === 'replacement'
              ? !mapping.current ||
                mapping.current.taskId !== mapping.previous.taskId ||
                !manifest.members.some((member) => sameSource(member, mapping.current))
              : mapping.disposition !== 'deferred-to-dev' ||
                !mapping.cause?.trim() ||
                manifest.members.some((member) => member.taskId === mapping.previous.taskId)),
        ) ||
        manifest.members.some((member) => member.readmitFrom)
      )
        throw new Error(
          'Replacement mapping must cover every exact prior identity once with the same task or an explicit dev deferral',
        );
      const deferred = mappings.filter((mapping) => mapping.disposition === 'deferred-to-dev');
      if (
        deferred.length &&
        (!input.deferralAuthorization?.order?.trim() ||
          !Number.isSafeInteger(input.deferralAuthorization.expectedDeferredCount) ||
          input.deferralAuthorization.expectedDeferredCount !== deferred.length)
      )
        throw new Error('Dev deferral requires the owning manager Root order and exact deferred count');
      if (
        !added.length &&
        !mappings.some(
          (mapping) => mapping.disposition === 'replacement' && !sameSource(mapping.previous, mapping.current),
        )
      )
        throw new Error('Replacement must include genuinely changed accepted producer sources');
      if (existsSync(join(o.stateDirectory, `control-plane-batch-${batchId}.json`)))
        throw new Error('Replacement must be a fresh unpublished cohort');
      const verify = () => {
        if (readFileSync(path, 'utf8') !== raw) throw new Error('Supersession journal changed under its fence');
        for (const mapping of mappings) {
          const prior = mapping.previous;
          const historicalIdentity = this.historicalControlPlaneIdentity(store, previous, prior);
          if (mapping.disposition === 'replacement') {
            if (!sameSource(prior, mapping.current))
              this.assertControlPlaneRetryLineage(store, prior, mapping.current, historicalIdentity);
          } else {
            // Deferral is restricted to members that never reached native validation, even in another node.
            const index = priorMembers.findIndex((member) => sameSource(member, prior));
            const result = previous.results.find((member) => sameSource(member, prior));
            const legacyPreparation =
              result?.phase === undefined &&
              result?.files?.length &&
              result.reason?.startsWith(`Source ${prior.acceptedCommit}: Error: Source merge conflicts:`);
            const native = Object.values(previous.nodes).some(
              (node) =>
                node.nativeMembers?.includes(index) ||
                node.proofs?.some((proof) => proof.sources.some((source) => sameSource(source, prior))) ||
                (node.failure && node.indices.includes(index)) ||
                node.prepared?.record.members?.some((member) => sameSource(member.disposition, prior)),
            );
            if (
              result?.disposition !== 'excluded' ||
              result.mergedCommit ||
              (result.phase !== 'preparation' && !legacyPreparation) ||
              native
            )
              throw new Error('Dev deferral requires an exact preparation exclusion without native evidence');
            assertControlPlaneMember(store, prior.taskId, actor.id);
            store.assertCurrent(prior);
            const task = store.task(prior.taskId);
            const entry = o.queue.entry(prior)!;
            if (
              task.state !== 'landing' ||
              (previous.identities &&
                previous.identities[prior.taskId] !==
                  JSON.stringify({
                    request: entry.request,
                    brief: task.brief,
                    base: task.base,
                    frozen: frozenFilesForTask(o.stateDirectory, task.id),
                  })) ||
              (!previous.identities && JSON.parse(historicalIdentity).brief.markdown !== task.brief.markdown)
            )
              throw new Error('Deferred request/contract generation changed');
            if (!previous.identities)
              this.assertLegacyControlPlaneGeneration(store, entry.request, prior.acceptedCommit);
            assertManagerLandingEvidence(entry.request, store, {
              allowNoDeltaOn: this.git(o.mainCheckout, 'rev-parse', `refs/heads/${o.mainBranch ?? 'main'}^{commit}`),
            });
          }
        }
        for (const member of manifest.members) {
          assertControlPlaneMember(store, member.taskId, actor.id);
          store.assertCurrent(member);
          const task = store.task(member.taskId);
          const entry = o.queue.entry(member);
          const prior = priorMembers.find((item) => sameSource(item, member));
          if (
            !entry ||
            entry.outcome ||
            entry.delivered ||
            entry.candidate ||
            entry.batchId !== (prior ? input.previousBatchId : null) ||
            entry.request.managerLanding?.managerId !== actor.id ||
            entry.request.managerLanding.acceptedCommit !== member.acceptedCommit ||
            task.state !== 'landing' ||
            (entry.request.workerCommit && entry.request.workerCommit !== member.acceptedCommit)
          )
            throw new Error('Supersession source is processed, published, claimed elsewhere or changed');
          const published = this.readControlPlaneRecord(entry.request);
          if (published && this.controlPlaneRecordPublished(published))
            throw new Error('Prior published release record is immutable');
          for (const event of store
            .events(member.taskId, member.attempt)
            .filter((event) => event.kind === 'train-resolver-process')) {
            const resolverProcess = (JSON.parse(event.body) as { process?: ProcessIdentity }).process;
            if (resolverProcess) dead(resolverProcess);
          }
          if (prior) {
            const identity = JSON.stringify({
              request: entry.request,
              brief: task.brief,
              base: task.base,
              frozen: frozenFilesForTask(o.stateDirectory, task.id),
            });
            if (previous.identities) {
              if (previous.identities[task.id] !== identity)
                throw new Error('Supersession request/contract generation changed');
            } else this.assertLegacyControlPlaneGeneration(store, entry.request, member.acceptedCommit);
          }
          assertManagerLandingEvidence(entry.request, store, {
            allowNoDeltaOn: this.git(o.mainCheckout, 'rev-parse', `refs/heads/${o.mainBranch ?? 'main'}^{commit}`),
          });
        }
        for (const changed of input.changedInputs) {
          // Preparation-excluded old members can be the omitted producers: their source never reached
          // the failed candidate, even though the old manifest already named them.
          const member = manifest.members.find((item) => item.taskId === changed.taskId);
          if (
            !member ||
            !changed.reason?.trim() ||
            !/^tools\/goal\/[a-zA-Z0-9_./-]+$/.test(changed.path) ||
            changed.path.split('/').includes('..') ||
            !matchesPath(
              changed.path,
              store.task(member.taskId).brief.paths,
              (this.options.policy ?? defaultPolicy).brief,
            )
          )
            throw new Error(
              'Changed producer input must name an actual omitted or added owner source and relevance reason',
            );
          const fork = this.git(o.mainCheckout, 'merge-base', store.task(member.taskId).base, member.acceptedCommit);
          if (
            failures.some((failure) =>
              isAncestor(o.mainCheckout, member.acceptedCommit, failure.candidate, this.options.policy?.merge),
            ) ||
            !changedPathsBetween(o.mainCheckout, fork, member.acceptedCommit, this.options.policy?.merge).includes(
              changed.path,
            ) ||
            failures.some(
              (failure) =>
                spawnSync('git', ['diff', '--quiet', failure.candidate, member.acceptedCommit, '--', changed.path], {
                  cwd: o.mainCheckout,
                }).status !== 1,
            )
          )
            throw new Error('Replacement producer input is unchanged from a retained failed candidate');
        }
      };
      const failedIndices = new Set(failures.flatMap((failure) => failure.indices));
      const result: ControlPlaneBatchSupersessionResult = {
        previousBatchId: input.previousBatchId,
        replacementBatchId: batchId,
        status: 'superseded/interrupted',
        members: priorMembers.map((member, index) => ({
          taskId: member.taskId,
          attempt: member.attempt,
          acceptedCommit: member.acceptedCommit,
          disposition: failedIndices.has(index) ? 'failed' : 'unknown',
        })),
        physicalInventory: input.handoff.inventory ?? 'complete',
        ...(deferred.length
          ? {
              devHandoff: {
                previousBatchId: input.previousBatchId,
                replacementBatchId: batchId,
                ownerId: actor.id,
                authorization: input.deferralAuthorization!,
                members: deferred.map((mapping) => {
                  const member = mapping.previous;
                  const entry = o.queue.entry(member)!;
                  return {
                    ...member,
                    queueEntryId: entry.id,
                    claimBatchId: input.previousBatchId,
                    request: entry.request,
                    contractIdentity: this.historicalControlPlaneIdentity(store, previous, member),
                    cause: mapping.cause,
                  };
                }),
              },
            }
          : {}),
      };
      o.queue.claimControlPlaneBatch(
        batchId,
        manifest.members,
        priorMembers
          .filter((prior) => manifest.members.some((member) => sameSource(member, prior)))
          .map((member) => ({
            ...member,
            fromBatchId: input.previousBatchId,
            request: o.queue.entry(member)!.request,
          })),
        verify,
        {
          previousBatchId: input.previousBatchId,
          body: JSON.stringify({ input, previous, result, failures }),
          historicalClaims: priorMembers.map((member) => ({ ...member, request: o.queue.entry(member)!.request })),
        },
      );
      writeClosure(previous, result);
      return result;
    } finally {
      lease.release();
    }
  }

  /** Consume retained preparation deferrals only after the complete corrected main cohort was published. */
  async receiveControlPlaneBatchDevHandoff(
    input: ControlPlaneBatchDevHandoffRequest,
    receiveDev: (handoff: ControlPlaneBatchDevHandoff) => void,
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<ControlPlaneBatchDevHandoff> {
    const o = this.options;
    if (!(o.fence instanceof WorkerStore) || o.queue.db !== o.fence.db)
      throw new Error('Dev handoff requires the native shared worker store');
    const store = o.fence;
    const actor = authenticatedManager(store.db, env);
    if (env.GOAL_TASK_ID || env.GOAL_ATTEMPT || !actor)
      throw new Error('Dev handoff requires an authenticated owning manager session');
    const lease = acquireDirectoryLease(join(o.stateDirectory, 'train-main.lease'), this.options.policy?.leases);
    try {
      const raw = o.queue.controlPlaneSupersession(input.previousBatchId);
      const receipt = raw
        ? (JSON.parse(raw) as {
            previous: ControlPlaneBatchJournal;
            input: ControlPlaneBatchSupersession;
            result: ControlPlaneBatchSupersessionResult;
          })
        : undefined;
      const handoff = receipt?.result.devHandoff;
      if (
        !receipt ||
        !handoff ||
        handoff.ownerId !== actor.id ||
        input.replacementBatchId !== handoff.replacementBatchId
      )
        throw new Error('No exact owning manager dev handoff exists for this replacement');
      const verify = () => {
        if (o.queue.controlPlaneSupersession(input.previousBatchId) !== raw)
          throw new Error('Dev handoff changed under its native fence');
        const journal = JSON.parse(
          readFileSync(join(o.stateDirectory, `control-plane-batch-${input.replacementBatchId}.json`), 'utf8'),
        ) as ControlPlaneBatchJournal;
        const root = journal.nodes.root;
        const record = root?.prepared?.record;
        if (
          journal.superseded ||
          !isDeepStrictEqual(journal.manifest, receipt.input.replacement) ||
          !record ||
          !this.controlPlaneRecordPublished(record) ||
          record.members?.length !== receipt.input.replacement.members.length ||
          !receipt.input.replacement.members.every((member) =>
            record.members?.some(
              (item) =>
                item.request.taskId === member.taskId &&
                item.request.attempt === member.attempt &&
                item.disposition.acceptedCommit === member.acceptedCommit,
            ),
          ) ||
          !root?.proofs?.some(
            (proof) => proof.candidate === record.mainCommit && proof.result.passed && !proof.result.negativeOnly,
          )
        )
          throw new Error('Dev handoff requires the complete corrected cohort published with fresh full native proof');
        for (const member of handoff.members) {
          assertControlPlaneMember(store, member.taskId, actor.id);
          store.assertCurrent(member);
          const task = store.task(member.taskId);
          const identity = this.historicalControlPlaneIdentity(store, receipt.previous, member);
          if (
            identity !== member.contractIdentity ||
            o.queue.entry(member)?.id !== member.queueEntryId ||
            (receipt.previous.identities &&
              identity !==
                JSON.stringify({
                  request: member.request,
                  brief: task.brief,
                  base: task.base,
                  frozen: frozenFilesForTask(o.stateDirectory, task.id),
                })) ||
            (!receipt.previous.identities && JSON.parse(identity).brief.markdown !== task.brief.markdown)
          )
            throw new Error('Deferred current request/contract identity changed before migration');
          if (!receipt.previous.identities)
            this.assertLegacyControlPlaneGeneration(store, member.request, member.acceptedCommit);
          assertManagerLandingEvidence(member.request, store, {
            allowNoDeltaOn: this.git(o.mainCheckout, 'rev-parse', `refs/heads/${o.mainBranch ?? 'main'}^{commit}`),
          });
        }
      };
      o.queue.consumeControlPlaneDevHandoff(handoff, verify, receiveDev);
      return handoff;
    } finally {
      lease.release();
    }
  }

  /** Main -> dev is the only nested train order. Dev never takes main while holding its lane. */
  private async withControlPlaneBatchLanes(
    run: () => Promise<ControlPlaneBatchResult>,
  ): Promise<ControlPlaneBatchResult> {
    const main = acquireDirectoryLease(
      join(this.options.stateDirectory, 'train-main.lease'),
      this.options.policy?.leases,
    );
    let handoff: ControlPlaneTranspileHandoffSignal | undefined;
    let result: ControlPlaneBatchResult | undefined;
    try {
      const dev = await acquireControlPlaneDevLane(
        this.options.stateDirectory,
        this.options.controlPlaneDevLeaseTimeoutMs,
        this.options.policy,
      );
      try {
        try {
          result = await run();
        } catch (error) {
          if (!(error instanceof ControlPlaneTranspileHandoffSignal)) throw error;
          handoff = error;
        }
      } finally {
        dev.release();
      }
    } finally {
      main.release();
    }
    if (handoff) {
      if (!this.options.sink.onDevLandingTranspileHandoff)
        throw new Error('dev landing transpile handoff requires the worker continuation sink');
      this.options.sink.onDevLandingTranspileHandoff(handoff.handoff);
      this.options.queue.acknowledge(handoff.handoff.entryId);
      return { batchId: handoff.batchId, members: [], transpileHandoffs: [handoff.handoff] };
    }
    if (!result) throw new Error('control-plane batch ended without a result');
    return result;
  }

  /** Authenticated, append-only receiving operation for the same exact ref-starved source generation. */
  async continueControlPlaneBatchRefs(
    value: ControlPlaneBatchRefContinuation,
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<ControlPlaneBatchResult> {
    const input = parseControlPlaneBatchRefContinuation(value);
    const manifest = input.manifest;
    const batchId = controlPlaneBatchId(manifest);
    const o = this.options;
    if (!(o.fence instanceof WorkerStore) || o.queue.db !== o.fence.db)
      throw new Error('Ref continuation requires the native shared worker store');
    const store = o.fence;
    const actor = authenticatedManager(store.db, env);
    if (env.GOAL_TASK_ID || env.GOAL_ATTEMPT || !actor || actor.id !== manifest.managerId)
      throw new Error('Ref continuation requires an authenticated owning manager session');
    return this.withControlPlaneBatchLanes(async () => {
      const path = join(o.stateDirectory, `control-plane-batch-${batchId}.json`);
      const digest = (value: string) => createHash('sha256').update(value).digest('hex');
      const saved = o.queue.controlPlaneRefContinuation(batchId);
      const raw = readFileSync(path, 'utf8');
      const journal = JSON.parse(raw) as ControlPlaneBatchJournal;
      const member = manifest.members[0]!;
      const identity = () => {
        const task = store.task(member.taskId);
        return JSON.stringify({
          request: o.queue.entry(member)?.request,
          brief: task.brief,
          base: task.base,
          frozen: frozenFilesForTask(o.stateDirectory, member.taskId),
        });
      };
      const assertSource = (recovery = false) => {
        if (!isDeepStrictEqual(authenticatedManager(store.db, env), actor))
          throw new Error('Ref continuation manager session changed while waiting');
        assertControlPlaneMember(store, member.taskId, manifest.managerId);
        store.assertCurrent(member);
        const task = store.task(member.taskId);
        const entry = o.queue.entry(member);
        if (
          !entry ||
          entry.batchId !== batchId ||
          journal.identities?.[member.taskId] !== identity() ||
          readFileSync(task.briefPath, 'utf8') !== task.brief.markdown ||
          entry.request.managerLanding?.managerId !== actor.id ||
          entry.request.managerLanding.acceptedCommit !== member.acceptedCommit ||
          (entry.request.workerCommit && entry.request.workerCommit !== member.acceptedCommit) ||
          this.git(o.mainCheckout, 'rev-parse', `refs/heads/${entry.request.branch}^{commit}`) !==
            member.acceptedCommit ||
          (!recovery &&
            (entry.outcome || entry.delivered || entry.candidate || task.integratedCommit || task.mergedCommit))
        )
          throw new Error('Ref continuation source, contract, request or claim changed or was processed');
        const claim = o.queue.db
          .query('SELECT request FROM landing_batch_claims WHERE batch=? AND task=? AND attempt=?')
          .get(batchId, member.taskId, member.attempt) as { request: string } | null;
        if (!claim || !isDeepStrictEqual(JSON.parse(claim.request), entry.request))
          throw new Error('Ref continuation requires the exact retained native claim');
        assertManagerLandingEvidence(entry.request, store, {
          allowIntegrated: recovery,
          allowNoDeltaOn: this.git(o.mainCheckout, 'rev-parse', `refs/heads/${o.mainBranch ?? 'main'}^{commit}`),
        });
        if (
          !isDeepStrictEqual(
            journal.scopeApprovals?.[member.taskId] ?? null,
            controlPlaneScopeApproval(member, {
              store,
              queue: o.queue,
              ...(o.mainBranch ? { mainBranch: o.mainBranch } : {}),
              ...(o.riskAreasFile ? { riskAreasFile: o.riskAreasFile } : {}),
            }) ?? null,
          )
        )
          throw new Error('Ref continuation native scope approval changed');
      };
      if (
        journal.version !== 1 ||
        journal.batchId !== batchId ||
        !isDeepStrictEqual(journal.manifest, manifest) ||
        journal.superseded ||
        o.queue.controlPlaneSupersession(batchId)
      )
        throw new Error('Ref continuation manifest or journal changed');
      if (saved) {
        const receipt = JSON.parse(saved) as ControlPlaneRefContinuationReceipt;
        const { id, ...body } = receipt;
        const previous = JSON.parse(receipt.previousJournal) as ControlPlaneBatchJournal;
        const node = journal.nodes[refContinuationNode];
        if (
          id !== digest(JSON.stringify(body)) ||
          !isDeepStrictEqual(receipt.input, input) ||
          digest(receipt.previousJournal) !== input.handoff.journalHash ||
          journal.refContinuation?.receiptId !== id ||
          !isDeepStrictEqual(journal.refContinuation.controller, receipt.controller) ||
          digest(readFileSync(previous.nodes.root!.logPath, 'utf8')) !== input.logHash ||
          Object.keys(journal.nodes).length !== 2 ||
          !isDeepStrictEqual(journal.controller, previous.controller) ||
          !isDeepStrictEqual(journal.nodes.root, previous.nodes.root) ||
          !isDeepStrictEqual(journal.identities, previous.identities) ||
          !isDeepStrictEqual(journal.scopeApprovals, previous.scopeApprovals)
        )
          throw new Error('Ref continuation already has different immutable authority or history');
        if (!node || node.attempts !== 1 || node.children)
          throw new Error('Ref continuation is already live, interrupted or spent; no second candidate is allowed');
        const proof = node.proofs?.[0];
        const published = node.prepared && this.controlPlaneRecordPublished(node.prepared.record);
        const exclusion =
          journal.results.length === 1 &&
          journal.results[0]!.disposition === 'excluded' &&
          !journal.results[0]!.mergedCommit &&
          isDeepStrictEqual(
            {
              taskId: journal.results[0]!.taskId,
              attempt: journal.results[0]!.attempt,
              acceptedCommit: journal.results[0]!.acceptedCommit,
            },
            member,
          );
        if (published) {
          if (
            node.proofs?.length !== 1 ||
            proof?.result.passed !== true ||
            proof.result.timedOut !== false ||
            proof.candidate !== node.prepared!.record.mainCommit ||
            !proof.result.lifecycleEvidence ||
            !proof.result.compatibilityCommand ||
            proof.result.lifecycleEvidence !== node.prepared!.record.lifecycleEvidence ||
            !isDeepStrictEqual(proof.result.compatibilityCommand, node.prepared!.record.compatibilityCommand) ||
            !isDeepStrictEqual(proof.snapshot, node.prepared!.snapshot) ||
            !isDeepStrictEqual(proof.sources, manifest.members)
          )
            throw new Error('Ref continuation published proof identity changed');
        } else if (
          !exclusion ||
          node.prepared ||
          !(
            (node.failure &&
              node.proofs?.length === 1 &&
              proof?.result.passed === false &&
              node.failure === proof.result.output) ||
            (node.completed && !node.proofs?.length)
          )
        ) {
          throw new Error('Ref continuation is already live, interrupted or spent; no second candidate is allowed');
        }
        assertSource(true);
        return this.executeControlPlaneBatch(manifest, env, receipt);
      }
      const root = journal.nodes.root;
      if (
        digest(raw) !== input.handoff.journalHash ||
        journal.refContinuation ||
        Object.keys(journal.nodes).length !== 1 ||
        !root ||
        root.attempts !== 3 ||
        !isDeepStrictEqual(root.indices, [0]) ||
        !isDeepStrictEqual(root.nativeMembers, [0]) ||
        root.children ||
        root.failure ||
        root.prepared ||
        root.completed ||
        root.negativeProbes?.length ||
        journal.results.length ||
        root.proofs?.length !== 3 ||
        !journal.controller ||
        !isDeepStrictEqual(journal.controller, input.handoff.controller)
      )
        throw new Error('Ref continuation requires an exact unpublished three-attempt ref-only exhaustion');
      const dead = (identity: ProcessIdentity) => {
        if (
          !identity ||
          !Number.isSafeInteger(identity.pid) ||
          identity.pid < 1 ||
          !Number.isSafeInteger(identity.group) ||
          identity.group < 1 ||
          !/^\d+$/.test(identity.start) ||
          !identity.boot
        )
          throw new Error('Ref continuation requires verified physical process incarnations');
        if (
          sameProcess(identity) ||
          groupMembers(identity.group).some(
            (member) => member.boot === identity.boot && BigInt(member.start) >= BigInt(identity.start),
          )
        )
          throw new Error('Prior controller or positively recorded owned operation is still active');
      };
      dead(input.handoff.controller);
      for (const command of input.handoff.ownedCommands) dead(command);
      for (const event of store
        .events(member.taskId, member.attempt)
        .filter((event) => event.kind === 'train-resolver-process')) {
        const process = (JSON.parse(event.body) as { process?: ProcessIdentity }).process;
        if (process) dead(process);
      }
      const logPath = join(o.stateDirectory, `control-plane-batch-${batchId}-root.log`);
      if (root.logPath !== logPath) throw new Error('Ref continuation root log path changed');
      const log = readFileSync(logPath, 'utf8');
      const segments = log.split(/\nCohort root attempt [1-3]\n/);
      if (digest(log) !== input.logHash || segments.length !== 4)
        throw new Error('Ref continuation requires the exact retained three-attempt log');
      for (const [offset, proof] of root.proofs.entries()) {
        const section = segments[offset + 1]!;
        if (
          proof.result.passed !== true ||
          proof.result.timedOut !== false ||
          proof.result.failedCommand ||
          proof.result.negativeOnly ||
          !proof.completedAt ||
          !isDeepStrictEqual(proof.sources, manifest.members) ||
          !isDeepStrictEqual(
            proof.scopeApprovals ?? {},
            Object.fromEntries(
              manifest.members.map((source) => [source.taskId, journal.scopeApprovals?.[source.taskId]?.id ?? null]),
            ),
          ) ||
          proof.snapshot.mainBranch !== (o.mainBranch ?? 'main') ||
          proof.snapshot.devBranch !== (o.integrationBranch ?? 'dev') ||
          !section.includes(`Control-plane checks on ${proof.candidate}, main ${proof.snapshot.mainHead}\n`) ||
          !section.includes('Captured refs moved; rebuilding bounded cohort\n') ||
          CONTROL_PLANE_CHECKS.some((command) => !section.includes(`(${command.join(' ')}: passed in `)) ||
          /: failed in /.test(section) ||
          this.git(o.mainCheckout, 'rev-parse', `refs/goal/control-plane-proof/${batchId}/root/${offset + 1}`) !==
            proof.candidate
        )
          throw new Error('Ref continuation refuses failed, unknown, timed-out or incomplete retained source proof');
      }
      assertSource();
      if (existsSync(this.controlPlaneRecordPath(o.queue.entry(member)!.request)))
        throw new Error('Ref continuation refuses any existing release/prepared record');
      const controller = processIdentity();
      if (!controller) throw new Error('Cannot identify the native continuation controller');
      const body = {
        input,
        actor: { managerId: actor.id, sessionId: actor.sessionId },
        previousJournal: raw,
        previousController: journal.controller,
        controller,
        receivedAt: new Date().toISOString(),
      };
      const receipt: ControlPlaneRefContinuationReceipt = { id: digest(JSON.stringify(body)), ...body };
      // No changes to prior proofs, logs, controller, attempt counts, claims or source results.
      store.write(member, () => {
        assertSource();
        o.queue.recordControlPlaneRefContinuation(batchId, JSON.stringify(receipt));
      });
      journal.refContinuation = { receiptId: receipt.id, controller };
      journal.nodes[refContinuationNode] = {
        indices: [0],
        attempts: 0,
        logPath: join(o.stateDirectory, `control-plane-batch-${batchId}-${refContinuationNode}.log`),
      };
      const temporary = `${path}.${randomUUID()}.tmp`;
      writeFileSync(temporary, `${JSON.stringify(journal, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporary, path);
      return this.executeControlPlaneBatch(manifest, env, receipt);
    });
  }

  /** Explicit main cohort release; holds both ordinary lanes through capture, proof, propagation and CAS. */
  async releaseControlPlaneBatch(
    input: ControlPlaneBatchManifest,
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<ControlPlaneBatchResult> {
    return this.withControlPlaneBatchLanes(() => this.executeControlPlaneBatch(input, env));
  }

  private async executeControlPlaneBatch(
    input: ControlPlaneBatchManifest,
    env: NodeJS.ProcessEnv,
    continuation?: ControlPlaneRefContinuationReceipt,
  ): Promise<ControlPlaneBatchResult> {
    const manifest = parseControlPlaneBatchManifest(input);
    const batchId = controlPlaneBatchId(manifest);
    const o = this.options;
    if (!(o.fence instanceof WorkerStore) || o.queue.db !== o.fence.db)
      throw new Error('Control-plane batches require the shared worker store and landing queue');
    const store = o.fence;
    const readmitted = manifest.members.filter((member) => member.readmitFrom);
    if (readmitted.length) {
      const actor = authenticatedManager(store.db, env);
      if (env.GOAL_TASK_ID || env.GOAL_ATTEMPT || !actor || actor.id !== manifest.managerId)
        throw new Error('Readmission requires an authenticated owning manager session');
    }
    const resolver = o.trainResolver ?? new TrainResolver(store);
    mkdirSync(o.stateDirectory, { recursive: true });
    {
      if (o.queue.controlPlaneRefContinuation(batchId) && !continuation)
        throw new Error('Ref-exhausted cohort requires its exact authenticated continuation receiver');
      if (o.queue.controlPlaneSupersession(batchId)) throw new Error('This cohort was superseded/interrupted');
      const replacement = o.queue.controlPlaneReplacement(batchId);
      const replacementInputs = replacement
        ? (JSON.parse(replacement) as {
            input: ControlPlaneBatchSupersession;
            previous: ControlPlaneBatchJournal;
            failures: { candidate: string; indices: number[] }[];
          })
        : undefined;
      const path = join(o.stateDirectory, `control-plane-batch-${batchId}.json`);
      let journal: ControlPlaneBatchJournal;
      if (existsSync(path)) {
        journal = JSON.parse(readFileSync(path, 'utf8')) as ControlPlaneBatchJournal;
        if (
          journal.version !== 1 ||
          journal.batchId !== batchId ||
          JSON.stringify(journal.manifest) !== JSON.stringify(manifest)
        )
          throw new Error('Control-plane batch journal does not match its immutable manifest');
      } else {
        journal = {
          version: 1,
          batchId,
          manifest,
          nodes: {
            root: {
              indices: manifest.members.map((_, index) => index),
              attempts: 0,
              logPath: join(o.stateDirectory, `control-plane-batch-${batchId}-root.log`),
            },
          },
          results: [],
        };
      }
      const save = () => {
        const temporary = `${path}.${randomUUID()}.tmp`;
        writeFileSync(temporary, `${JSON.stringify(journal, null, 2)}\n`, { mode: 0o600 });
        renameSync(temporary, path);
      };
      const identity = (taskId: string) => {
        const task = store.task(taskId);
        return JSON.stringify({
          request: o.queue.entry({ taskId, attempt: task.currentAttempt })?.request,
          brief: task.brief,
          base: task.base,
          frozen: frozenFilesForTask(o.stateDirectory, taskId),
        });
      };
      if (journal.superseded) throw new Error('This cohort was superseded/interrupted');
      // Save original generations, including preparation exclusions, before any model or native work.
      journal.identities ??= Object.fromEntries(
        manifest.members.map((member) => [member.taskId, identity(member.taskId)]),
      );
      const scopeRuntime = { store, queue: o.queue, ...(o.riskAreasFile ? { riskAreasFile: o.riskAreasFile } : {}) };
      if (!journal.scopeApprovals) {
        const approvals = Object.fromEntries(
          manifest.members.map((member) => [member.taskId, controlPlaneScopeApproval(member, scopeRuntime) ?? null]),
        );
        if (
          Object.values(approvals).some(Boolean) &&
          Object.values(journal.nodes).some(
            (node) => node.proofs?.length || node.prepared || node.nativeMembers?.length,
          )
        )
          throw new Error('New scope approval requires a fresh cohort, never an inherited native proof');
        journal.scopeApprovals = approvals;
      }
      const scopeEvidence = (indices: readonly number[]) =>
        Object.fromEntries(
          indices.map((index) => {
            const taskId = manifest.members[index]!.taskId;
            return [taskId, journal.scopeApprovals![taskId]?.id ?? null];
          }),
        );
      const transfers = readmitted
        .filter((member) => o.queue.entry(member)?.batchId !== batchId)
        .map((member) => {
          const entry = o.queue.entry(member);
          if (!entry) throw new Error(`Missing exact readmission request for ${member.taskId}`);
          return { ...member, fromBatchId: member.readmitFrom!, request: entry.request };
        });
      for (const member of readmitted) {
        const entry = o.queue.entry(member);
        if (entry?.batchId !== batchId) continue;
        const claim = o.queue.db
          .query('SELECT previous_batch, request FROM landing_batch_claims WHERE batch=? AND task=? AND attempt=?')
          .get(batchId, member.taskId, member.attempt) as { previous_batch: string | null; request: string } | null;
        if (
          !claim ||
          claim.previous_batch !== member.readmitFrom ||
          !isDeepStrictEqual(JSON.parse(claim.request), entry.request)
        )
          throw new Error('Readmission recovery has no exact durable transfer claim');
      }
      const verifyReadmissions = () => {
        for (const member of readmitted) {
          const previousPath = join(o.stateDirectory, `control-plane-batch-${member.readmitFrom}.json`);
          const previous = JSON.parse(readFileSync(previousPath, 'utf8')) as ControlPlaneBatchJournal;
          if (
            previous.version !== 1 ||
            previous.batchId !== member.readmitFrom ||
            controlPlaneBatchId(previous.manifest) !== member.readmitFrom ||
            previous.manifest.managerId !== manifest.managerId
          )
            throw new Error('Readmission journal owner or identity changed');
          const terminal = (key: string): boolean => {
            const node = previous.nodes[key];
            return (
              !!node &&
              (node.children
                ? node.children.every(terminal)
                : !!node.completed || (!!node.failure && node.indices.length === 1))
            );
          };
          if (
            !terminal('root') ||
            previous.results.length !== previous.manifest.members.length ||
            previous.manifest.members.some(
              (item) =>
                previous.results.filter(
                  (result) =>
                    result.taskId === item.taskId &&
                    result.attempt === item.attempt &&
                    result.acceptedCommit === item.acceptedCommit,
                ).length !== 1,
            )
          )
            throw new Error('Readmission requires a terminal prior cohort journal');
          const index = previous.manifest.members.findIndex(
            (item) =>
              item.taskId === member.taskId &&
              item.attempt === member.attempt &&
              item.acceptedCommit === member.acceptedCommit,
          );
          const result = previous.results.find((item) => item.taskId === member.taskId);
          // Legacy journals removed preparation conflicts from node.indices before starting native proof.
          // Any ancestor's native participation disqualifies a member, even if a later child excludes it.
          const hadNativeEvidence = Object.values(previous.nodes).some((node) =>
            (node.nativeMembers ?? node.indices).includes(index),
          );
          const legacyConflict =
            result?.phase === undefined &&
            result?.files?.length &&
            result.reason?.startsWith(`Source ${member.acceptedCommit}: Error: Source merge conflicts:`);
          if (
            index < 0 ||
            result?.disposition !== 'excluded' ||
            result.mergedCommit ||
            (result.phase !== 'preparation' && !legacyConflict) ||
            hadNativeEvidence
          )
            throw new Error('Readmission requires an exact preparation-only exclusion without native evidence');
          assertControlPlaneMember(store, member.taskId, manifest.managerId);
          store.assertCurrent(member);
          const entry = o.queue.entry(member);
          if (
            !entry ||
            (entry.batchId !== member.readmitFrom && entry.batchId !== batchId) ||
            entry.outcome ||
            entry.delivered ||
            entry.candidate ||
            entry.request.managerLanding?.managerId !== manifest.managerId ||
            entry.request.managerLanding.acceptedCommit !== member.acceptedCommit
          )
            throw new Error('Readmission source/request is no longer unprocessed and exact');
          if (previous.identities) {
            if (previous.identities[member.taskId] !== identity(member.taskId))
              throw new Error('Readmission contract/request generation changed');
          } else {
            this.assertLegacyControlPlaneGeneration(store, entry.request, member.acceptedCommit);
          }
          assertManagerLandingEvidence(entry.request, store, {
            allowNoDeltaOn: this.git(o.mainCheckout, 'rev-parse', `refs/heads/${o.mainBranch ?? 'main'}^{commit}`),
          });
        }
      };
      // The main lane excludes every live old controller. The shared SQLite fence covers the entire transfer.
      save();
      o.queue.claimControlPlaneBatch(batchId, manifest.members, transfers, verifyReadmissions);
      const controller = processIdentity();
      if (!controller) throw new Error('Cannot identify the native cohort controller incarnation');
      if (!continuation) journal.controller = controller;
      save();
      const disposition = (value: ControlPlaneBatchDisposition) => {
        journal.results = journal.results.filter((member) => member.taskId !== value.taskId);
        journal.results.push(value);
      };
      const assertMember = (index: number, recovery = false): LandingEntry => {
        const member = manifest.members[index]!;
        assertControlPlaneMember(store, member.taskId, manifest.managerId);
        store.assertCurrent(member);
        const entry = o.queue.entry(member);
        if (journal.identities?.[member.taskId] !== identity(member.taskId))
          throw new Error(`Batch member generation changed for ${member.taskId}`);
        if (
          !isDeepStrictEqual(
            journal.scopeApprovals![member.taskId],
            controlPlaneScopeApproval(member, scopeRuntime) ?? null,
          )
        )
          throw new Error(`Batch member native scope approval changed for ${member.taskId}`);
        if (
          !entry ||
          entry.batchId !== batchId ||
          !entry.request.managerLanding ||
          entry.request.managerLanding.managerId !== manifest.managerId ||
          entry.request.managerLanding.acceptedCommit !== member.acceptedCommit ||
          (entry.request.workerCommit && entry.request.workerCommit !== member.acceptedCommit)
        )
          throw new Error(`Batch source/request identity changed for ${member.taskId}`);
        assertManagerLandingEvidence(entry.request, store, {
          allowIntegrated: recovery,
          allowNoDeltaOn: this.git(o.mainCheckout, 'rev-parse', `refs/heads/${o.mainBranch ?? 'main'}^{commit}`),
        });
        // Even recovery must never attribute an old release to a newer source on the same attempt.
        if (
          this.git(o.mainCheckout, 'rev-parse', `refs/heads/${entry.request.branch}^{commit}`) !== member.acceptedCommit
        )
          throw new Error(`Accepted source moved for ${member.taskId}`);
        if (!recovery && (entry.outcome || entry.delivered))
          throw new Error(`Landing outcome for ${member.taskId} is already immutable`);
        return entry;
      };
      const cleanup = (record: ControlPlaneReleaseRecord, logPath: string) => {
        try {
          this.syncMainCheckout(record.mainBranch, [record.mainExpected, record.mainCommit]);
        } catch (error) {
          // Ref publication and its proof are durable. A checkout cleanup failure cannot turn green into red.
          appendFileSync(
            logPath,
            `Published release ${record.mainCommit}; checkout synchronization deferred: ${error}\n`,
          );
        }
      };
      const complete = (record: ControlPlaneReleaseRecord, node: ControlPlaneBatchNode) => {
        if (record.batchId !== batchId || !record.members?.length || !this.controlPlaneRecordPublished(record))
          throw new Error('Cannot recover batch without its exact verified published release record');
        const members = record.members;
        if (record.scopeApprovals && !isDeepStrictEqual(record.scopeApprovals, scopeEvidence(node.indices)))
          throw new Error('Published batch scope approval evidence changed');
        for (const index of node.indices) assertMember(index, true);
        for (const member of members) {
          if (JSON.stringify(o.queue.entry(member.request)?.request) !== JSON.stringify(member.request))
            throw new Error(`Published batch request identity changed for ${member.request.taskId}`);
        }
        store.commitBatchMerge(
          members.map((member) => ({ ...member.request, commit: record.mainCommit })),
          () => {
            for (const index of node.indices) assertMember(index, true);
            for (const member of members) {
              const entry = o.queue.entry(member.request)!;
              if (entry.outcome && JSON.stringify(entry.outcome) !== JSON.stringify(member.outcome))
                throw new Error(`Immutable landing outcome differs for ${member.request.taskId}`);
              if (!entry.outcome) o.queue.finish(entry.id, member.outcome);
            }
            return record.mainCommit;
          },
        );
        cleanup(record, node.logPath);
        for (const member of members) {
          disposition(member.disposition);
          const resolution = store
            .events(member.request.taskId, member.request.attempt)
            .filter((event) => event.kind === 'train-resolution')
            .map((event) => JSON.parse(event.body) as TrainConflict)
            .findLast(
              (conflict) =>
                conflict.sourceCommit === member.disposition.acceptedCommit &&
                !!conflict.resolvedCommit &&
                isAncestor(o.mainCheckout, conflict.resolvedCommit, record.mainCommit, this.options.policy?.merge),
            );
          if (resolution) resolver.landed(member.request, resolution, record.mainCommit);
          const entry = o.queue.entry(member.request)!;
          if (!entry.delivered) {
            o.sink.onGateOutcome(member.outcome);
            o.queue.acknowledge(entry.id);
          }
          this.notifyOwnersOfOutsideChanges(
            member.request,
            outsideScope(member.outcome.changedFiles, member.request.declaredPaths),
            record.mainCommit,
            record.mainBranch,
            node.logPath,
          );
        }
        node.completed = true;
        save();
      };
      const visit = async (key: string): Promise<void> => {
        const node = journal.nodes[key]!;
        if (node.children) {
          for (const child of node.children) await visit(child);
          return;
        }
        if (node.prepared && this.controlPlaneRecordPublished(node.prepared.record)) {
          complete(node.prepared.record, node);
          return;
        }
        if (node.completed || node.failure) return;
        // Split decisions survive restart. A failed whole cohort is never silently retried or sent to serial drain.
        const split = (reason: string) => {
          node.failure = reason;
          appendFileSync(node.logPath, `\nCohort failed; bisecting ${node.indices.length} source(s): ${reason}\n`);
          if (node.indices.length === 1) {
            const member = manifest.members[node.indices[0]!]!;
            disposition({
              ...member,
              disposition: 'excluded',
              logPath: node.logPath,
              phase: 'native',
              reason: `Owning manager must fix this source; native proof failed: ${reason}`,
            });
          } else {
            const middle = Math.ceil(node.indices.length / 2);
            node.children = [`${key}-left`, `${key}-right`];
            for (const [offset, indices] of [node.indices.slice(0, middle), node.indices.slice(middle)].entries()) {
              const child = node.children[offset]!;
              const failed = node.proofs?.findLast((proof) => !proof.result.passed && !proof.result.timedOut);
              const files =
                failed?.result.failedCommand &&
                JSON.stringify(failed.result.failedCommand) === JSON.stringify(CONTROL_PLANE_CHECKS[3])
                  ? failingTestFiles(failed.result.output)
                      .filter(
                        (file) =>
                          /^tools\/goal\/src\/[a-zA-Z0-9_./-]+\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) &&
                          !file.split('/').includes('..'),
                      )
                      .slice(0, (this.options.policy ?? defaultPolicy).controlPlane.negativeProbeFiles)
                  : [];
              journal.nodes[child] = {
                indices,
                attempts: 0,
                ...(files.length
                  ? {
                      negativeProbes: [
                        [
                          'bun',
                          'test',
                          '--timeout',
                          String((this.options.policy ?? defaultPolicy).controlPlane.testTimeoutMs),
                          ...files,
                        ],
                      ],
                    }
                  : failed?.result.negativeOnly
                    ? { negativeProbes: node.negativeProbes }
                    : {}),
                logPath: join(o.stateDirectory, `control-plane-batch-${batchId}-${child}.log`),
              };
            }
          }
          save();
        };
        const retainedFailure = node.proofs?.findLast((proof) => !proof.result.passed);
        if (retainedFailure) {
          split(retainedFailure.result.output);
          for (const child of node.children ?? []) await visit(child);
          return;
        }
        for (;;) {
          if (node.attempts >= (continuation ? 1 : 3))
            throw new Error(
              continuation
                ? 'Control-plane ref continuation exhausted its single candidate/ref attempt'
                : `Control-plane batch ${key} exhausted three candidate/ref attempts`,
            );
          node.attempts++;
          save();
          appendFileSync(node.logPath, `\nCohort ${key} attempt ${node.attempts}\n`);
          const started = Date.now();
          const entries: LandingEntry[] = [];
          const eligible: number[] = [];
          for (const index of node.indices) {
            const member = manifest.members[index]!;
            try {
              entries.push(assertMember(index));
              eligible.push(index);
            } catch (error) {
              const reason = `Source ${member.acceptedCommit}: ${error}; owning manager must repair or resubmit`;
              appendFileSync(node.logPath, `${member.taskId}: ${reason}\n`);
              disposition({ ...member, disposition: 'excluded', phase: 'preparation', logPath: node.logPath, reason });
            }
          }
          if (eligible.length !== node.indices.length) {
            node.indices = eligible;
            save();
          }
          if (!entries.length) {
            node.completed = true;
            save();
            return;
          }
          const identities = new Map(
            node.indices.map((index) => {
              const member = manifest.members[index]!;
              const task = store.task(member.taskId);
              return [
                index,
                JSON.stringify({
                  request: o.queue.entry(member)!.request,
                  brief: task.brief,
                  base: task.base,
                  frozen: frozenFilesForTask(o.stateDirectory, member.taskId),
                }),
              ];
            }),
          );
          const assertIdentities = () => {
            for (const index of node.indices) {
              const entry = assertMember(index);
              const task = store.task(entry.request.taskId);
              if (
                identities.get(index) !==
                JSON.stringify({
                  request: entry.request,
                  brief: task.brief,
                  base: task.base,
                  frozen: frozenFilesForTask(o.stateDirectory, task.id),
                })
              )
                throw new Error(`Batch member generation changed for ${task.id}`);
            }
          };
          const snapshot = this.controlPlaneSnapshot(o.mainBranch ?? 'main');
          if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${snapshot.mainBranch}`)
            throw new Error('The main checkout must already have main checked out');
          const tree = resolve(o.worktreeRoot, `control-plane-batch-${randomUUID()}`);
          const batchWorkspace = this.trainWorkspace(tree, snapshot.mainHead, {
            cleanup: {
              onError: 'report',
              report: (error) => appendFileSync(node.logPath, `Train tree cleanup deferred: ${tree}: ${error}\n`),
            },
          });
          try {
            const preparedMembers: NonNullable<ControlPlaneReleaseRecord['members']> = [];
            const contributionBases = new Map<string, string>();
            const resolutions: { request: LandingRequest; conflict: TrainConflict }[] = [];
            const cohortFrozen = node.indices.flatMap((index) =>
              frozenFilesForTask(o.stateDirectory, manifest.members[index]!.taskId),
            );
            let excluded = false;
            for (const [offset, entry] of entries.entries()) {
              const index = node.indices[offset]!;
              const member = manifest.members[index]!;
              const task = store.task(member.taskId);
              const tip = member.acceptedCommit;
              const fork = this.git(tree, 'merge-base', snapshot.mainHead, tip);
              const sourcePaths = changedPathsBetween(
                tree,
                fork === tip ? task.base : fork,
                tip,
                this.options.policy?.merge,
              );
              const frozen = frozenFilesForTask(o.stateDirectory, task.id);
              const before = this.git(tree, 'rev-parse', 'HEAD');
              const risk = readRiskOwnership(
                o.riskAreasFile ?? join(import.meta.dir, '../risk-areas.json'),
                o.policy?.brief,
              );
              const guardedRequest = {
                ...entry.request,
                declaredPaths: [
                  ...entry.request.declaredPaths,
                  ...(journal.scopeApprovals![task.id]?.additionalPaths.map((addition) => addition.path) ?? []),
                ],
                protectedRiskAreas: [
                  ...(entry.request.protectedRiskAreas ?? []),
                  ...protectedRiskAreasForBrief(risk, task.brief.riskAreas),
                ],
              };
              let files: string[] = [];
              let resolution: TrainConflict | undefined;
              try {
                if (sourcePaths.some((path) => !path.startsWith(CONTROL_PLANE_PATH)))
                  throw new Error(`Source is outside tools/goal: ${sourcePaths.join(', ')}`);
                this.checkControlPlaneScope(sourcePaths, guardedRequest, node.logPath);
                this.git(tree, 'reset', '--hard', tip);
                files = changedFrozenFiles(tree, frozen);
                if (files.length) throw new Error(`Frozen acceptance files changed: ${files.join(', ')}`);
                this.git(tree, 'reset', '--hard', before);
                if (!isAncestor(tree, tip, before, this.options.policy?.merge)) {
                  const conflict = await resolver.compose(
                    guardedRequest,
                    tree,
                    before,
                    `refs/heads/${snapshot.mainBranch}`,
                    tip,
                    cohortFrozen.map((file) => file.path),
                    node.logPath,
                  );
                  if (conflict) {
                    files = conflict.conflictFiles;
                    if (!conflict.resolvedCommit)
                      throw new Error(
                        `Source merge conflicts: ${files.join(', ')}; ${conflict.detail ?? 'unresolved'}`,
                      );
                    resolution = conflict;
                  }
                }
                let after = this.git(tree, 'rev-parse', 'HEAD');
                if (after !== before && treeDiffIsEmpty(tree, before, after, this.options.policy?.merge)) {
                  // A patch already represented on main needs a disposition, not an empty implementation merge.
                  this.git(tree, 'reset', '--hard', before);
                  after = before;
                }
                files = changedFrozenFiles(tree, frozen);
                if (files.length)
                  throw new Error(`Combined source changed frozen acceptance files: ${files.join(', ')}`);
                for (const earlier of preparedMembers) {
                  const erased = pathsChangedByTaskButUnchangedOnDev(
                    tree,
                    contributionBases.get(earlier.request.taskId)!,
                    after,
                    earlier.disposition.acceptedCommit,
                    earlier.outcome.changedFiles,
                    this.options.policy?.merge,
                  );
                  if (erased.length) {
                    files = erased;
                    throw new Error(
                      `Would erase accepted contribution ${earlier.disposition.acceptedCommit}: ${erased.join(', ')}`,
                    );
                  }
                }
                const changed = changedPathsBetween(tree, before, after, this.options.policy?.merge);
                this.checkControlPlaneScope(changed, guardedRequest, node.logPath);
                const nonGenerated = nonGeneratedFiles(tree, changed, this.options.policy?.merge);
                contributionBases.set(task.id, before);
                preparedMembers.push({
                  entryId: entry.id,
                  request: entry.request,
                  outcome: {
                    taskId: task.id,
                    attempt: member.attempt,
                    passed: true,
                    stage: 'merge',
                    logPath: node.logPath,
                    hostMs: 0,
                    changedFiles: changed,
                    diffLines: diffLineCount(tree, before, undefined, this.options.policy?.merge),
                    nonGeneratedChangedFiles: nonGenerated,
                    nonGeneratedDiffLines: diffLineCount(tree, before, nonGenerated, this.options.policy?.merge),
                  },
                  disposition: {
                    ...member,
                    disposition: treeDiffIsEmpty(tree, before, after, this.options.policy?.merge)
                      ? 'already-represented'
                      : 'released',
                    logPath: node.logPath,
                  },
                });
                if (resolution) resolutions.push({ request: guardedRequest, conflict: resolution });
              } catch (error) {
                if (error instanceof TrainResolverInfrastructureError) throw error;
                try {
                  this.git(tree, 'merge', '--abort');
                } catch {
                  /* No open merge for source/scope refusals. */
                }
                this.git(tree, 'reset', '--hard', before);
                const reason = `Source ${tip}: ${error}; owning manager must fix files [${files.join(', ')}]`;
                appendFileSync(node.logPath, `${task.id}: ${reason}\n`);
                disposition({
                  ...member,
                  disposition: 'excluded',
                  phase: 'preparation',
                  logPath: node.logPath,
                  reason,
                  files,
                });
                excluded = true;
              }
            }
            if (excluded) {
              node.indices = node.indices.filter((index) =>
                preparedMembers.some((member) => member.request.taskId === manifest.members[index]!.taskId),
              );
              save();
            }
            if (!preparedMembers.length) {
              node.completed = true;
              save();
              return;
            }
            const frozen = node.indices.flatMap((index) =>
              frozenFilesForTask(o.stateDirectory, manifest.members[index]!.taskId),
            );
            const preFormatChanged = changedPathsBetween(
              tree,
              snapshot.mainHead,
              this.git(tree, 'rev-parse', 'HEAD'),
              this.options.policy?.merge,
            );
            this.formatControlPlaneCandidate(tree, preFormatChanged, node.logPath);
            const changed = changedPathsBetween(
              tree,
              snapshot.mainHead,
              this.git(tree, 'rev-parse', 'HEAD'),
              this.options.policy?.merge,
            );
            const approvedPaths = new Map<string, string[]>();
            for (const member of preparedMembers) {
              const source = manifest.members.find((candidate) => candidate.taskId === member.request.taskId)!;
              const approval = controlPlaneScopeApproval(source, scopeRuntime) ?? null;
              if (!isDeepStrictEqual(journal.scopeApprovals![member.request.taskId], approval))
                throw new Error(`Batch member native scope approval changed for ${member.request.taskId}`);
              approvedPaths.set(
                member.request.taskId,
                approval?.additionalPaths.map((addition) => addition.path) ?? [],
              );
            }
            const declared = preparedMembers.flatMap((member) => [
              ...member.request.declaredPaths,
              ...(approvedPaths.get(member.request.taskId) ?? []),
            ]);
            const outside = changed.filter((path) => outsideScope([path], declared).length > 0);
            if (outside.length) throw new Error(`Combined candidate changed unapproved files: ${outside.join(', ')}`);
            const frozenChanges = changedFrozenFiles(tree, frozen);
            if (frozenChanges.length)
              throw new Error(`Combined candidate changed frozen acceptance files: ${frozenChanges.join(', ')}`);
            let candidate = this.git(tree, 'rev-parse', 'HEAD');
            if (replacementInputs) {
              const formerlyFailed = replacementInputs.failures.flatMap((failure) =>
                failure.indices.map((index) => replacementInputs.previous.manifest.members[index]!.taskId),
              );
              const needsProducer = node.indices.some((index) =>
                formerlyFailed.includes(manifest.members[index]!.taskId),
              );
              const missingProducer =
                needsProducer &&
                replacementInputs.failures.some(
                  (failure) =>
                    treeDiffIsEmpty(tree, failure.candidate, candidate, this.options.policy?.merge) ||
                    replacementInputs.input.changedInputs.some(
                      (input) =>
                        spawnSync('git', ['diff', '--quiet', failure.candidate, candidate, '--', input.path], {
                          cwd: tree,
                        }).status !== 1,
                    ),
                );
              if (missingProducer) {
                const reason =
                  'Replacement composition omitted its changed producer inputs; retained native failure remains failed';
                if (key === 'root') throw new Error(reason);
                // A split that removed the required producer cannot retest the unchanged failed source.
                // This is an inherited negative, never new native proof or an inferred pass.
                split(reason);
                break;
              }
            }
            node.nativeMembers = [...new Set([...(node.nativeMembers ?? []), ...node.indices])];
            save();
            // Formatting is controller-owned; each affected member still carries its original source and contribution.
            for (const member of preparedMembers) {
              member.outcome.mergedCommit = candidate;
              member.disposition.mergedCommit = candidate;
            }
            const proof = await this.verifyControlPlaneCandidate(
              tree,
              candidate,
              snapshot,
              node.logPath,
              async (output) => {
                // Only actual TypeScript diagnostics in a resolved file can spend the single repair budget.
                const resolved = resolutions.findLast(
                  (item) =>
                    /error TS\d+/.test(output) && item.conflict.conflictFiles.some((file) => output.includes(file)),
                );
                if (
                  !resolved ||
                  !(await resolver.repair(resolved.request, tree, resolved.conflict, output, node.logPath))
                )
                  return;
                const repaired = this.git(tree, 'rev-parse', 'HEAD');
                if (repaired === candidate) return;
                const frozenChanges = changedFrozenFiles(tree, cohortFrozen);
                if (frozenChanges.length)
                  throw new Error(`Typing repair changed frozen inputs: ${frozenChanges.join(', ')}`);
                this.checkControlPlaneScope(
                  changedPathsBetween(tree, candidate, repaired, this.options.policy?.merge),
                  resolved.request,
                  node.logPath,
                );
                for (const member of preparedMembers) {
                  const erased = pathsChangedByTaskButUnchangedOnDev(
                    tree,
                    contributionBases.get(member.request.taskId)!,
                    repaired,
                    member.disposition.acceptedCommit,
                    member.outcome.changedFiles,
                    this.options.policy?.merge,
                  );
                  if (erased.length)
                    throw new Error(`Typing repair erased accepted contribution: ${erased.join(', ')}`);
                }
                assertIdentities();
                return repaired;
              },
              (head, result) => {
                this.git(tree, 'update-ref', `refs/goal/control-plane-proof/${batchId}/${key}/${node.attempts}`, head);
                (node.proofs ??= []).push({
                  candidate: head,
                  snapshot,
                  sources: node.indices.map((index) => manifest.members[index]!),
                  result,
                  completedAt: new Date().toISOString(),
                  scopeApprovals: scopeEvidence(node.indices),
                });
                save();
              },
              node.negativeProbes,
            );
            candidate = this.git(tree, 'rev-parse', 'HEAD');
            for (const member of preparedMembers) {
              member.outcome.mergedCommit = candidate;
              member.disposition.mergedCommit = candidate;
            }
            if (!proof.passed) {
              split(proof.output);
              break;
            }
            if (proof.moved) {
              appendFileSync(node.logPath, 'Captured refs moved; rebuilding bounded cohort\n');
              continue;
            }
            assertIdentities();
            if (!proof.lifecycleEvidence || !proof.compatibilityCommand)
              throw new Error('Control-plane batch has no exact native release evidence');
            const release = await this.prepareControlPlaneRelease(
              preparedMembers[0]!.request,
              preparedMembers.map((member) => ({
                entry: { id: member.entryId, request: member.request },
                sourceCommit: member.disposition.acceptedCommit,
                changedFiles: member.outcome.changedFiles,
              })),
              snapshot,
              candidate,
              proof.lifecycleEvidence,
              proof.compatibilityCommand,
              node.logPath,
            );
            if (release.transpileHandoff) {
              if (!this.controlPlaneSnapshotMatches(snapshot)) continue;
              assertIdentities();
              throw new ControlPlaneTranspileHandoffSignal(batchId, release.transpileHandoff);
            }
            if (!release.prepared) {
              if (!this.controlPlaneSnapshotMatches(snapshot)) continue;
              split(
                `Propagation from ${release.sourceBranch} into ${release.targetBranch}; files=[${release.conflicts?.join(', ') ?? ''}]; ${release.cause}`,
              );
              break;
            }
            const record = release.prepared.record;
            for (const member of preparedMembers)
              member.outcome.hostMs = Math.round((Date.now() - started) / preparedMembers.length);
            record.batchId = batchId;
            record.scopeApprovals = scopeEvidence(node.indices);
            record.members = preparedMembers;
            node.prepared = release.prepared;
            // Record proof and candidate before any externally visible ref update.
            save();
            for (const member of preparedMembers) {
              o.queue.candidate(member.entryId, candidate);
              const source = member.disposition.acceptedCommit;
              const ownBase = this.git(tree, 'merge-base', snapshot.mainHead, source);
              store.planIntegration(
                member.request,
                snapshot.mainHead,
                candidate,
                this.git(tree, 'rev-list', '--reverse', `${ownBase}..${source}`).split('\n').filter(Boolean),
              );
              this.writeControlPlaneRecord(member.request, record);
            }
            const advanced = store.commitBatchMerge(
              preparedMembers.map((member) => ({ ...member.request, commit: candidate })),
              () => {
                o.beforeIntegrationAdvance?.();
                o.beforePromotionAdvance?.();
                assertIdentities();
                if (this.git(o.mainCheckout, 'symbolic-ref', 'HEAD') !== `refs/heads/${snapshot.mainBranch}`)
                  throw new Error('Main checkout HEAD changed');
                if (!this.publishControlPlaneRelease(release.prepared!)) return '';
                for (const member of preparedMembers) o.queue.finish(member.entryId, member.outcome);
                return candidate;
              },
            );
            if (!advanced) {
              delete node.prepared;
              save();
              continue;
            }
            complete(record, node);
            return;
          } finally {
            batchWorkspace.release();
          }
        }
        const children = journal.nodes[key]?.children;
        if (children) for (const child of children) await visit(child);
      };
      await visit(continuation ? refContinuationNode : 'root');
      return {
        batchId,
        members: manifest.members.map((member) => journal.results.find((result) => result.taskId === member.taskId)!),
      };
    }
  }

  private formatControlPlaneCandidate(tree: string, changed: readonly string[], logPath: string): void {
    const command = this.options.formatCommand ?? [
      resolve(this.options.mainCheckout, 'node_modules/.bin/oxfmt'),
      ...FORMAT_FLAGS,
    ];
    const files = changed.filter((path) => existsSync(join(tree, path)));
    if (!files.length || (command[0]!.endsWith('/node_modules/.bin/oxfmt') && !existsSync(command[0]!))) return;
    const formatted = spawnSync(command[0]!, [...command.slice(1), ...files], { cwd: tree, encoding: 'utf8' });
    appendFileSync(logPath, `$ ${command.join(' ')}\n${formatted.stdout ?? ''}${formatted.stderr ?? ''}\n`);
    if (formatted.status !== 0)
      throw new Error(`Formatter failed: ${formatted.stderr || formatted.error || formatted.status}`);
    const altered = changedWorkingFiles(tree, this.options.policy?.merge);
    if (altered.some((path) => !files.includes(path)))
      throw new Error(`Formatter changed unrelated files: ${altered.join(', ')}`);
    if (altered.length) {
      stagePaths(tree, altered, this.options.policy?.merge);
      this.git(tree, 'commit', '-m', 'style: format accepted control-plane cohort');
    }
  }

  /** The single native proof authority for both individual releases and combined final heads. */
  private async verifyControlPlaneCandidate(
    tree: string,
    candidate: string,
    snapshot: ControlPlaneReleaseSnapshot,
    logPath: string,
    repairTyping?: (output: string) => Promise<string | undefined>,
    record?: (candidate: string, result: ControlPlaneProof) => void,
    negativeProbes: readonly string[][] = [],
    custody?: OrdinaryProofCustody,
  ): Promise<ControlPlaneProof> {
    const o = this.options;
    const checks = controlPlaneChecks(o.policy?.controlPlane);
    const runner =
      o.runControlPlaneGate ??
      o.runGate ??
      gateRunner(
        (o.policy ?? defaultPolicy).controlPlane.checkTimeoutMs,
        o.stateDirectory,
        undefined,
        undefined,
        this.options.policy?.merge,
      );
    const run = custody ? custody.run(runner) : runner;
    const integrity = (cwd: string, head: string, phase: string) =>
      assertCandidateIntegrity(cwd, head, phase, logPath, o.runCandidateGit, o.policy?.integration);
    const moved = () => !this.controlPlaneSnapshotMatches(snapshot);
    const finish = (result: ControlPlaneProof): ControlPlaneProof => {
      // Failure evidence is durable before publication-ref movement can request a rebuild.
      record?.(candidate, result);
      return { ...result, ...(moved() ? { moved: true } : {}) };
    };
    const capturePlan = (): ControlPlaneCheckPlan => {
      const plan = planControlPlaneChecks(tree, snapshot.mainHead, candidate);
      appendFileSync(
        logPath,
        `\nControl-plane check plan base=${plan.base} candidate=${plan.candidate} scope=${plan.scope}; ` +
          `${plan.tests.length} Goal test file(s)\n` +
          plan.reasons.map((reason) => `Check plan reason: ${reason}\n`).join(''),
      );
      return plan;
    };
    appendFileSync(logPath, `\nControl-plane checks on ${candidate}, main ${snapshot.mainHead}\n`);
    const installs = await runIntegrationChecks(checks.slice(0, 2), tree, logPath, run);
    integrity(tree, candidate, 'control-plane dependency installs');
    if (!installs.passed) return finish(installs);
    // Operator-bounded file probes inherited from the failed parent's actual selected-test output.
    // A green or inconclusive probe always falls through to every mandatory full-head check.
    for (const command of negativeProbes.slice(0, (o.policy ?? defaultPolicy).controlPlane.negativeProbeCommands)) {
      const files = command.slice(4);
      if (!files.length || files.some((file) => !existsSync(join(tree, file)))) continue;
      const probe = await runIntegrationChecks(
        [command],
        tree,
        logPath,
        o.runControlPlaneGate ??
          o.runGate ??
          gateRunner(
            (o.policy ?? defaultPolicy).controlPlane.negativeProbeTimeoutMs,
            o.stateDirectory,
            undefined,
            undefined,
            this.options.policy?.merge,
          ),
      );
      integrity(tree, candidate, 'negative-only bisection probe');
      if (!probe.passed && !probe.timedOut) return finish({ ...probe, negativeOnly: true });
    }
    let plan = capturePlan();
    let validation: Awaited<ReturnType<typeof runIntegrationChecks>>;
    if (repairTyping) {
      let typing = await runIntegrationChecks([checks[2]!], tree, logPath, run);
      integrity(tree, candidate, 'control-plane typecheck');
      if (installs.passed && !typing.passed && !typing.timedOut && !moved()) {
        const repaired = await repairTyping(typing.output);
        if (repaired) {
          candidate = repaired;
          typing = await runIntegrationChecks([checks[2]!], tree, logPath, run);
          integrity(tree, candidate, 'control-plane repaired typecheck');
          plan = capturePlan();
        }
      }
      if (typing.passed && installs.passed) {
        const selectedTests = await runIntegrationChecks(
          controlPlaneChecks(o.policy?.controlPlane, plan).slice(3),
          tree,
          logPath,
          run,
        );
        validation = {
          passed: typing.passed && selectedTests.passed,
          output: typing.output + selectedTests.output,
          timedOut: typing.timedOut || selectedTests.timedOut,
          ...((typing.failedCommand ?? selectedTests.failedCommand)
            ? { failedCommand: typing.failedCommand ?? selectedTests.failedCommand }
            : {}),
        };
      } else validation = typing;
    } else {
      validation = await runIntegrationChecks(
        [checks[2]!, ...controlPlaneChecks(o.policy?.controlPlane, plan).slice(3)],
        tree,
        logPath,
        run,
      );
    }
    integrity(tree, candidate, 'control-plane typecheck and impact-selected tests');
    const checked = {
      passed: installs.passed && validation.passed,
      output: installs.output + validation.output,
      timedOut: installs.timedOut || validation.timedOut,
      ...((installs.failedCommand ?? validation.failedCommand)
        ? { failedCommand: installs.failedCommand ?? validation.failedCommand }
        : {}),
    };
    if (!checked.passed || moved()) return finish(checked);
    integrity(tree, candidate, 'control-plane verification');
    const devTree = resolve(o.worktreeRoot, `control-plane-dev-${randomUUID()}`);
    const compatibilityCommand = ['bun', 'tools/goal/scripts/check-compatibility.ts', '--scripts-root', devTree];
    const compatibilityWorkspace = this.trainWorkspace(devTree, snapshot.devHead, { cleanup: { onError: 'throw' } });
    try {
      appendFileSync(logPath, `\nMain control-plane compatibility against dev script tree ${snapshot.devHead}\n`);
      const devInstall = await runIntegrationChecks([['bun', 'install', '--frozen-lockfile']], devTree, logPath, run);
      integrity(tree, candidate, 'control-plane dev compatibility install');
      integrity(devTree, snapshot.devHead, 'control-plane dev compatibility install');
      if (!devInstall.passed || moved()) return finish(devInstall);
      const compatibility = await runIntegrationChecks([compatibilityCommand], tree, logPath, run);
      integrity(tree, candidate, 'main-dev compatibility contract');
      integrity(devTree, snapshot.devHead, 'main-dev compatibility contract');
      if (!compatibility.passed || moved()) return finish(compatibility);
    } finally {
      compatibilityWorkspace.release();
    }
    if (plan.lifecycle === 'unchanged') {
      // This describes the coverage actually obtained above; it is not a native lifecycle success or a cache hit.
      const lifecycleEvidence =
        `release boundary evidence: candidate=${candidate} dev-script-tree=${snapshot.devHead} ` +
        `base=${snapshot.mainHead} coverage=impact-selected full-lifecycle=deferred`;
      appendFileSync(logPath, `${lifecycleEvidence}\n`);
      integrity(tree, candidate, 'bounded launch boundary coverage');
      return finish({
        passed: true,
        timedOut: false,
        output: lifecycleEvidence,
        lifecycleEvidence,
        compatibilityCommand,
      });
    }
    appendFileSync(logPath, '\nComplete real-boundary lifecycle suite on control-plane candidate\n');
    const smokeCommand = ['bun', 'tools/goal/scripts/launch-smoke.ts', '--expected-dev-script-tree', snapshot.devHead];
    const smokeRunner =
      o.runLaunchSmoke ??
      gateRunner(
        (o.policy ?? defaultPolicy).controlPlane.launchSmokeTimeoutMs,
        undefined,
        undefined,
        undefined,
        this.options.policy?.merge,
      );
    const smoke = await runIntegrationChecks(
      [smokeCommand],
      tree,
      logPath,
      custody ? custody.run(smokeRunner) : smokeRunner,
    );
    integrity(tree, candidate, 'launch smoke');
    const prefix = `release evidence: candidate=${candidate} dev-script-tree=${snapshot.devHead}`;
    const lifecycleEvidence = smoke.output.split(/\r?\n/).find((line) => line.startsWith(prefix));
    if (!smoke.passed || !lifecycleEvidence) {
      const timedOut =
        smoke.timedOut ||
        (smoke.passed && !lifecycleEvidence) ||
        /infrastructure\/unverified|exceeded the smoke time budget|smoke budget exhausted/i.test(smoke.output);
      if (timedOut) appendFileSync(logPath, 'Lifecycle suite result classified as infrastructure/unverified\n');
      return finish({
        passed: false,
        timedOut,
        failedCommand: smokeCommand,
        output: !smoke.passed ? smoke.output : `Lifecycle smoke omitted exact release evidence: ${prefix}`,
      });
    }
    appendFileSync(
      logPath,
      `Verified ${lifecycleEvidence}; compatibility command passed: ${compatibilityCommand.join(' ')}\n`,
    );
    return finish({ passed: true, timedOut: false, output: smoke.output, lifecycleEvidence, compatibilityCommand });
  }

  private controlPlaneSnapshot(mainBranch: string): ControlPlaneReleaseSnapshot {
    const checkout = this.options.mainCheckout;
    const devBranch = this.options.integrationBranch ?? 'dev';
    const stabilizeBranch =
      this.options.stabilizeBranch ?? localBranchSettings(checkout).stabilizeBranch ?? 'stabilize';
    const mainHead = this.refHead(mainBranch);
    if (!mainHead) throw new Error(`Control-plane release requires ${mainBranch}`);
    const devHead = this.ensureBranch(devBranch);
    const stabilizeHead = this.refHead(stabilizeBranch);
    return {
      mainBranch,
      mainHead,
      stabilizeBranch,
      ...(stabilizeHead ? { stabilizeHead } : {}),
      devBranch,
      devHead,
    };
  }

  private refHead(branch: string): string | undefined {
    const result = spawnSync('git', ['rev-parse', '--verify', `refs/heads/${branch}`], {
      cwd: this.options.mainCheckout,
      encoding: 'utf8',
    });
    if (result.status === 0) return result.stdout.trim();
    if (result.status === 128) return undefined;
    throw new Error(result.stderr?.trim() || result.error?.message || `Cannot read ${branch}`);
  }

  /** The changed files the dev-landing Kernel import sees; none (so it skips) unless integration.devKernelImport is on. */
  private kernelImportFiles(files: readonly string[]): readonly string[] {
    return this.options.integration?.devKernelImport === true ? files : [];
  }

  private controlPlaneSnapshotMatches(snapshot: ControlPlaneReleaseSnapshot): boolean {
    return (
      this.refHead(snapshot.mainBranch) === snapshot.mainHead &&
      this.refHead(snapshot.stabilizeBranch) === snapshot.stabilizeHead &&
      this.refHead(snapshot.devBranch) === snapshot.devHead
    );
  }

  private controlPlaneRecordPath(request: LandingRequest): string {
    const key = createHash('sha256').update(`${request.taskId}\0${request.attempt}`).digest('hex');
    return join(this.options.stateDirectory, `control-plane-release-${key}.json`);
  }

  private controlPlaneConflictPath(taskId: string): string {
    const key = createHash('sha256').update(taskId).digest('hex');
    return join(this.options.stateDirectory, `control-plane-conflict-${key}.json`);
  }

  private readControlPlaneRecord(request: LandingRequest): ControlPlaneReleaseRecord | undefined {
    try {
      const value = JSON.parse(readFileSync(this.controlPlaneRecordPath(request), 'utf8')) as ControlPlaneReleaseRecord;
      if (
        value.version === 1 &&
        value.taskId === request.taskId &&
        value.attempt === request.attempt &&
        typeof value.mainCommit === 'string' &&
        typeof value.devScriptTree === 'string' &&
        typeof value.devCommit === 'string' &&
        typeof value.lifecycleEvidence === 'string' &&
        Array.isArray(value.compatibilityCommand)
      )
        return value;
    } catch {
      // A missing or incomplete record cannot certify recovery.
    }
    return undefined;
  }

  private writeControlPlaneRecord(request: LandingRequest, record: ControlPlaneReleaseRecord): void {
    const path = this.controlPlaneRecordPath(request);
    mkdirSync(this.options.stateDirectory, { recursive: true });
    const temporary = `${path}.${randomUUID()}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, path);
  }

  private controlPlaneRecordPublished(record: ControlPlaneReleaseRecord): boolean {
    if (
      this.refHead(record.mainBranch) === undefined ||
      !this.commitIsAncestor(record.mainCommit, record.mainBranch) ||
      !this.commitIsAncestor(record.devCommit, record.devBranch)
    )
      return false;
    if (record.stabilizeCommit && !this.commitIsAncestor(record.stabilizeCommit, record.stabilizeBranch)) return false;
    if (!record.stabilizeCommit && this.refHead(record.stabilizeBranch) !== undefined) return false;
    return (
      record.lifecycleEvidence.startsWith(
        `release evidence: candidate=${record.mainCommit} dev-script-tree=${record.devScriptTree} `,
      ) ||
      record.lifecycleEvidence ===
        `release boundary evidence: candidate=${record.mainCommit} dev-script-tree=${record.devScriptTree} ` +
          `base=${record.mainExpected} coverage=impact-selected full-lifecycle=deferred`
    );
  }

  private mergeControlPlaneCandidate(
    sourceCommit: string,
    sourceBranch: string,
    targetBranch: string,
    targetHead: string,
    logPath: string,
    devLanding?: { owners: readonly DevLandingSourceOwner[]; snapshot: ControlPlaneReleaseSnapshot },
  ): Promise<{
    commit?: string;
    conflicts?: string[];
    cause?: string;
    moved?: boolean;
    transpileHandoff?: DevLandingTranspileHandoff;
    devTranspile?: GateOutcome['devTranspile'];
    devKernelImport?: GateOutcome['devKernelImport'];
  }> {
    if (isAncestor(this.options.mainCheckout, sourceCommit, targetHead, this.options.policy?.merge))
      return Promise.resolve({ commit: targetHead });
    return this.mergeControlPlaneCandidateTree(
      sourceCommit,
      sourceBranch,
      targetBranch,
      targetHead,
      logPath,
      devLanding,
    );
  }

  private async mergeControlPlaneCandidateTree(
    sourceCommit: string,
    sourceBranch: string,
    targetBranch: string,
    targetHead: string,
    logPath: string,
    devLanding?: { owners: readonly DevLandingSourceOwner[]; snapshot: ControlPlaneReleaseSnapshot },
  ): Promise<{
    commit?: string;
    conflicts?: string[];
    cause?: string;
    moved?: boolean;
    transpileHandoff?: DevLandingTranspileHandoff;
    devTranspile?: GateOutcome['devTranspile'];
    devKernelImport?: GateOutcome['devKernelImport'];
  }> {
    const tree = resolve(this.options.worktreeRoot, `control-plane-merge-${randomUUID()}`);
    const preparedMerge = this.trainWorkspace(tree, targetHead, { cleanup: { onError: 'rm' } });
    try {
      const merged = candidateGit(
        tree,
        ['merge', '--no-ff', '--no-edit', '-m', `Merge ${sourceBranch} into ${targetBranch}`, sourceCommit],
        this.options.runCandidateGit,
        this.options.policy?.integration,
      );
      const cause = `${merged.stdout ?? ''}${merged.stderr ?? ''}`.trim() || merged.error?.message || '';
      if (merged.status !== 0) {
        const conflicts = this.git(tree, 'diff', '--name-only', '--diff-filter=U', '-z').split('\0').filter(Boolean);
        try {
          this.git(tree, 'merge', '--abort');
        } catch {
          // The merge may have failed before Git opened a merge state.
        }
        const message =
          `Prepared control-plane merge ${sourceBranch} ${sourceCommit} into ${targetBranch} failed` +
          `${conflicts.length ? ` on ${conflicts.join(', ')}` : ''}: ${cause || 'merge failed without conflict paths'}`;
        appendFileSync(logPath, `${message}\n`);
        return conflicts.length ? { conflicts, cause: cause || message } : { cause: message };
      }
      let commit = this.git(tree, 'rev-parse', 'HEAD');
      if (devLanding && targetBranch === devLanding.snapshot.devBranch) {
        let changed = changedPathsBetween(tree, targetHead, commit, this.options.policy?.merge);
        const schemaOwner =
          devLanding.owners.find((owner) =>
            owner.changedFiles.some((path) => matchesPath(path, SCHEMA_MIGRATION_PATHS)),
          ) ?? devLanding.owners[0]!;
        const schema = await regenerateLandingSchema({
          cwd: tree,
          changedFiles: changed,
          taskId: schemaOwner.entry.request.taskId,
          logPath,
          policy: this.options.policy?.merge,
        });
        if (schema.outcome === 'committed') {
          commit = schema.candidate;
          changed = changedPathsBetween(tree, targetHead, commit, this.options.policy?.merge);
        }
        const transpiled = await transpileLandingCandidate({
          cwd: tree,
          base: targetHead,
          candidate: commit,
          changedFiles: changed,
          logPath,
        });
        for (const owner of devLanding.owners) this.options.fence.assertCurrent(owner.entry.request);
        if (!this.controlPlaneSnapshotMatches(devLanding.snapshot)) return { moved: true };
        if (schema.outcome === 'diagnostic')
          return {
            transpileHandoff: schemaHandoff(schemaOwner.entry, schemaOwner.sourceCommit, targetHead, changed, schema),
          };
        if (transpiled.outcome === 'diagnostic') {
          const location = transpiled.diagnostic?.file;
          const owner =
            (location
              ? devLanding.owners.find((item) =>
                  item.changedFiles.some((path) => resolve(tree, path) === resolve(location)),
                )
              : undefined) ?? devLanding.owners[0]!;
          return {
            transpileHandoff: transpileHandoff(owner.entry, owner.sourceCommit, changed, transpiled),
          };
        }
        if (transpiled.outcome === 'unavailable') {
          this.recordUnavailableDevTranspile(devLanding.owners[0]!.entry.request, transpiled);
          throw new LandingTranspileUnavailableError(transpiled);
        }
        const architecture = await checkLandingArchitectureCandidate({
          cwd: tree,
          base: targetHead,
          candidate: commit,
          changedFiles: changed,
          logPath,
        });
        for (const owner of devLanding.owners) this.options.fence.assertCurrent(owner.entry.request);
        if (!this.controlPlaneSnapshotMatches(devLanding.snapshot)) return { moved: true };
        if (architecture.outcome === 'unavailable') {
          this.recordDevArchitectureCheck(devLanding.owners[0]!.entry.request, architecture, 'unavailable');
          throw new LandingArchitectureUnavailableError(architecture);
        }
        if (architecture.diagnostics.some((line) => !landableArchitectureViolation(line))) {
          const owner = architectureOwner(
            devLanding.owners,
            (item) => item.changedFiles,
            tree,
            architecture.diagnostics,
          );
          return {
            transpileHandoff: architectureHandoff(owner.entry, owner.sourceCommit, changed, architecture),
          };
        }
        await this.recordDevArchitecture(
          tree,
          commit,
          architecture,
          devLanding.owners.map((item) => ({ taskId: item.entry.request.taskId, changedFiles: item.changedFiles })),
          logPath,
        );
        this.recordDevArchitectureCheck(devLanding.owners[0]!.entry.request, architecture, architecture.outcome);
        const imported = await importLandingKernelCandidate({
          cwd: tree,
          base: targetHead,
          candidate: commit,
          changedFiles: this.kernelImportFiles(changed),
          logPath,
        });
        for (const owner of devLanding.owners) this.options.fence.assertCurrent(owner.entry.request);
        if (!this.controlPlaneSnapshotMatches(devLanding.snapshot)) return { moved: true };
        if (imported.outcome === 'diagnostic') {
          const owner = kernelImportOwner(devLanding.owners, (item) => item.changedFiles, tree, imported);
          return {
            transpileHandoff: kernelImportHandoff(owner.entry, owner.sourceCommit, changed, imported),
          };
        }
        if (imported.outcome === 'unavailable') {
          this.recordUnavailableDevKernelImport(devLanding.owners[0]!.entry.request, imported);
          throw new LandingKernelImportUnavailableError(imported);
        }
        return {
          commit,
          ...(transpiled.outcome === 'passed' ? { devTranspile: devTranspileEvidence(transpiled) } : {}),
          ...(imported.outcome === 'passed' ? { devKernelImport: kernelImportEvidence(imported) } : {}),
        };
      }
      return { commit };
    } finally {
      preparedMerge.release();
    }
  }

  private async prepareControlPlaneRelease(
    request: LandingRequest,
    owners: readonly DevLandingSourceOwner[],
    snapshot: ControlPlaneReleaseSnapshot,
    candidate: string,
    lifecycleEvidence: string,
    compatibilityCommand: string[],
    logPath: string,
  ): Promise<{
    prepared?: PreparedControlPlaneRelease;
    conflicts?: string[];
    sourceBranch?: string;
    targetBranch?: string;
    cause?: string;
    transpileHandoff?: DevLandingTranspileHandoff;
    devTranspile?: GateOutcome['devTranspile'];
    devKernelImport?: GateOutcome['devKernelImport'];
  }> {
    if (!this.controlPlaneSnapshotMatches(snapshot)) return {};
    let stabilizeCommit: string | undefined;
    let devSource = candidate;
    let sourceBranch = snapshot.mainBranch;
    if (snapshot.stabilizeHead) {
      const stable = await this.mergeControlPlaneCandidate(
        candidate,
        snapshot.mainBranch,
        snapshot.stabilizeBranch,
        snapshot.stabilizeHead,
        logPath,
      );
      if (!stable.commit)
        return {
          ...(stable.conflicts ? { conflicts: stable.conflicts } : {}),
          sourceBranch: snapshot.mainBranch,
          targetBranch: snapshot.stabilizeBranch,
          cause: stable.cause ?? 'merge failed without a Git result',
        };
      stabilizeCommit = stable.commit;
      devSource = stable.commit;
      sourceBranch = snapshot.stabilizeBranch;
    } else {
      appendFileSync(
        logPath,
        `No ${snapshot.stabilizeBranch} branch exists; preparing ${snapshot.mainBranch} directly into ${snapshot.devBranch}.\n`,
      );
    }

    const dev = await this.mergeControlPlaneCandidate(
      devSource,
      sourceBranch,
      snapshot.devBranch,
      snapshot.devHead,
      logPath,
      { owners, snapshot },
    );
    if (dev.moved) return {};
    if (dev.transpileHandoff) return { transpileHandoff: dev.transpileHandoff };
    if (!dev.commit)
      return {
        ...(dev.conflicts ? { conflicts: dev.conflicts } : {}),
        sourceBranch,
        targetBranch: snapshot.devBranch,
        cause: dev.cause ?? 'merge failed without a Git result',
      };

    const record: ControlPlaneReleaseRecord = {
      version: 1,
      taskId: request.taskId,
      attempt: request.attempt,
      mainBranch: snapshot.mainBranch,
      mainCommit: candidate,
      mainExpected: snapshot.mainHead,
      devBranch: snapshot.devBranch,
      devScriptTree: snapshot.devHead,
      devCommit: dev.commit,
      stabilizeBranch: snapshot.stabilizeBranch,
      ...(snapshot.stabilizeHead ? { stabilizeExpected: snapshot.stabilizeHead } : {}),
      ...(stabilizeCommit ? { stabilizeCommit } : {}),
      lifecycleEvidence,
      compatibilityCommand,
      recordedAt: new Date().toISOString(),
    };
    appendFileSync(
      logPath,
      `Prepared control-plane release candidate=${candidate} dev-script-tree=${snapshot.devHead}` +
        `${stabilizeCommit ? ` stabilize=${stabilizeCommit}` : ''} dev=${dev.commit}\n`,
    );
    return {
      prepared: { snapshot, record },
      ...(dev.devTranspile ? { devTranspile: dev.devTranspile } : {}),
      ...(dev.devKernelImport ? { devKernelImport: dev.devKernelImport } : {}),
    };
  }

  private publishControlPlaneRelease(prepared: PreparedControlPlaneRelease): boolean {
    const { snapshot, record } = prepared;
    if (!this.controlPlaneSnapshotMatches(snapshot)) return false;
    const updates = [
      { branch: snapshot.mainBranch, old: snapshot.mainHead, next: record.mainCommit },
      ...(snapshot.stabilizeHead
        ? [{ branch: snapshot.stabilizeBranch, old: snapshot.stabilizeHead, next: record.stabilizeCommit! }]
        : []),
      { branch: snapshot.devBranch, old: snapshot.devHead, next: record.devCommit },
    ];
    const references = [
      ...updates.map(({ branch }) => `refs/heads/${branch}`),
      ...(!snapshot.stabilizeHead ? [`refs/heads/${snapshot.stabilizeBranch}`] : []),
    ];
    const lines = ['start'];
    for (const reference of references) {
      const valid = spawnSync('git', ['check-ref-format', reference], {
        cwd: this.options.mainCheckout,
        encoding: 'utf8',
      });
      if (valid.status !== 0) throw new Error(`Invalid control-plane release ref: ${reference}`);
    }
    for (const update of updates) {
      const reference = `refs/heads/${update.branch}`;
      lines.push(
        update.old === update.next
          ? `verify ${reference} ${update.old}`
          : `update ${reference} ${update.next} ${update.old}`,
      );
    }
    if (!snapshot.stabilizeHead)
      lines.push(`verify refs/heads/${snapshot.stabilizeBranch} ${'0'.repeat(snapshot.mainHead.length)}`);
    if (record.source) {
      const branch = `refs/heads/${record.source.branch}`;
      const valid = spawnSync('git', ['check-ref-format', branch], { cwd: this.options.mainCheckout });
      if (valid.status !== 0 || references.includes(branch)) throw new Error(`Invalid release source ref: ${branch}`);
      lines.push(`verify ${branch} ${record.source.commit}`);
    }
    for (const member of record.members ?? []) {
      const branch = `refs/heads/${member.request.branch}`;
      const valid = spawnSync('git', ['check-ref-format', branch], { cwd: this.options.mainCheckout });
      if (valid.status !== 0 || references.includes(branch)) throw new Error(`Invalid batch source ref: ${branch}`);
      lines.push(`verify ${branch} ${member.disposition.acceptedCommit}`);
    }
    lines.push('prepare', 'commit');
    const transaction = spawnSync('git', ['update-ref', '--stdin'], {
      cwd: this.options.mainCheckout,
      encoding: 'utf8',
      input: `${lines.join('\n')}\n`,
    });
    if (transaction.status === 0) {
      if (snapshot.devHead !== record.devCommit)
        pushDevInBackground(
          this.options.mainCheckout,
          this.options.stateDirectory,
          snapshot.devBranch,
          join(this.options.stateDirectory, 'dev-origin-push.log'),
          this.options.policy?.merge,
        );
      rmSync(join(this.options.stateDirectory, 'control-plane-conflict.json'), { force: true });
      rmSync(this.controlPlaneConflictPath(record.taskId), { force: true });
      return true;
    }
    if (!this.controlPlaneSnapshotMatches(snapshot)) return false;
    throw new Error(
      `Atomic control-plane ref transaction failed: ${transaction.stderr?.trim() || transaction.error?.message || transaction.stdout?.trim() || transaction.status}`,
    );
  }

  private syncMainCheckout(branch: string, knownHeads: readonly string[]): void {
    const checkout = this.options.mainCheckout;
    if (this.git(checkout, 'symbolic-ref', 'HEAD') !== `refs/heads/${branch}`)
      throw new Error(`Main checkout HEAD changed; expected refs/heads/${branch}`);
    const currentHead = this.refHead(branch);
    if (!currentHead) throw new Error(`Main checkout branch ${branch} disappeared during control-plane release`);
    const indexTree = this.git(checkout, 'write-tree');
    const allowedTrees = new Set(
      [currentHead, ...knownHeads].map((head) => this.git(checkout, 'rev-parse', `${head}^{tree}`)),
    );
    if (!allowedTrees.has(indexTree))
      throw new Error('Main checkout index changed before control-plane release synchronization');
    const worktreeDiff = spawnSync('git', ['diff', '--quiet'], { cwd: checkout, encoding: 'utf8' });
    if (worktreeDiff.status !== 0)
      throw new Error('Main checkout has tracked worktree changes before control-plane release synchronization');
    this.git(checkout, 'reset', '--hard', `refs/heads/${branch}`);
  }
}
