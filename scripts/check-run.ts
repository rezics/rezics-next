#!/usr/bin/env bun
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  realpathSync,
  readdirSync,
  readFileSync,
  readSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { readWebTestSelectionContext, webTestSelectionContextEnvironment } from '../apps/web/scripts/selection.ts';
import {
  CheckRunUnavailable,
  EMPTY_DIRECTORY_DIGEST,
  assertContainedSymlink,
  buildCandidateSourceManifest,
  candidateIndexTree,
  excludedTransferPath,
  git,
  gitList,
  gitResult,
  hashFile,
  inputFingerprint,
  workspaceFiles,
  type CandidateSnapshot,
  type CandidateSourceManifest,
} from './check-source.ts';
export { CheckRunUnavailable, currentCheckSourceManifest, type CandidateSnapshot } from './check-source.ts';
import {
  Aborted,
  executionCancellation,
  executionCancellationFromEnvironment,
  parseRemotePhysicalRunReceipt,
  readHosts,
  remoteCheck,
  repositoryBun,
  requestExecutionCancellation,
  type ExecutionCancellation,
  type RemoteCheck,
  type Host,
  RemoteTransportError,
  REMOTE_TRANSPORT_FAILURE,
  reconcileRemoteRun,
} from './remote-check.ts';
import type {
  RemoteCheckSettlement,
  RemotePreparedInputsEvidence,
  RemotePhysicalRunReceipt,
  RemoteReturnManifest,
} from './remote-check.ts';
import {
  artifactRelativePath,
  CHECK_ARTIFACTS_MAX_BYTES,
  CHECK_ARTIFACTS_MAX_FILES,
  artifactFileContentSha256,
  captureArtifactPublicationState,
  assertArtifactPublicationState,
  publishArtifactReturns,
  clearDeclaredArtifacts,
  type ArtifactPublicationState,
  validateArtifactDeclarations,
} from './check-artifacts.ts';
import {
  KERNEL_CLIENT_OUTPUT,
  hasOutputTreeReturn,
  outputTreeInputExclusions,
  outputTreeProfile,
  outputTreeTransportCandidates,
  receiveOutputTrees,
  readOutputTreeFile,
  safeOutputTreePath,
  type OutputTreeBinding,
} from './check-output-tree.ts';
import { environmentCommandIsSafe, performanceHosts } from './check-placement.ts';
import {
  abandonUnpublishedCheckGit,
  hasCheckGitPublicationJournals,
  prepareCheckGitCacheForWorktreeRemoval,
} from './check-git.ts';
import {
  checkRunPreparationJournalFile,
  readPreparationJournal,
  withCheckRunPreparationFence,
  writePreparationJournal,
} from './check-run-preparation.ts';
import {
  acceptCheckRunPhysicalCleanup,
  allocateCheckRunPhysical,
  beginCheckRunAllocation,
  bindCheckRunWorkspace,
  cancelCheckRunInvocation,
  claimCheckRunPreparedInvocation,
  checkRunBindingHash,
  checkRunSnapshotReleaseKind,
  checkRunSettlementStateDirectory,
  createCheckRunFinalSettlement,
  createCheckRunNativeTerminalMessage,
  discardCheckRunFailedSnapshot,
  discardCheckRunPreparedExecution,
  discardCheckRunPreparationIntent,
  encodeCheckRunFinalSettlement,
  getCheckRunStatus,
  checkRunNativeReceiptDigest,
  markCheckRunPreparedSnapshotCustody,
  markCheckRunFinalSettlementDelivery,
  markCheckRunNativeTerminal,
  parseUniqueJson,
  persistCheckRunPreparedInvocation,
  readCheckRunPreparedDescriptor,
  readCheckRunPreparedDescriptorReference,
  readCheckRunCancellation,
  readCheckRunPreparationIntentReference,
  reconcileCheckRunInvocation,
  listCheckRunInvocationIds,
  releaseCheckRunSnapshot,
  retireHistoricalCheckRunSnapshot,
  verifyHistoricalSnapshotRetirement,
  registerCheckRunInvocation,
  setCheckRunUnknown,
  checkRunPreparationIntentFile,
  removeCheckRunPreparationIntentFile,
  removePrivateFileReference,
  CHECK_RUN_PREPARED_DESCRIPTOR_MAX_BYTES,
  writeCheckRunPreparationIntent,
  type CheckRunPreparationIntent,
  stageCheckRunFinalSettlement,
  withCheckRunSpawnPermit,
  type CheckRunCleanupDisposition,
  type CheckRunFinalSettlement,
  type CheckRunHistoricalSnapshotRetirement,
  type CheckRunInvocationBinding,
  type CheckRunInvocationRecord,
  type CheckRunPreparedDescriptor,
  type CheckRunPreparedInputs,
  type CheckRunReturnDisposition,
  type CheckRunStateOptions,
  type CheckRunSnapshotReleaseKind,
  type CheckRunTransportChildIdentity,
  type CheckRunTransportIdentityState,
  type CheckRunReconciliation,
} from './check-run-settlement.ts';

export type CheckRunArguments = {
  hosts: string;
  workspace: string;
  cwd: string;
  sourceRevision: string;
  envFile: string;
  returns: string[];
  command: string[];
};

export type { CheckRunPreparedDescriptor } from './check-run-settlement.ts';

export type CheckRunDependencies = {
  transport?: (options: RemoteCheck, signal: AbortSignal) => Promise<number>;
  receiptWriter?: (line: string) => void;
  settlementWriter?: (line: string) => void;
  stateDirectory?: string;
  onDurableCancellationReady?: (cancel: (signal: 1 | 2 | 15) => Promise<void>) => void;
  cleanupWorktree?: (worktree: string, scratch: string) => void;
  onStarted?: (host: string) => void;
  onRetainSnapshot?: (snapshot: CandidateSnapshot) => void;
};

function isAdmittedCheckRunHost(host: string, hosts: readonly Host[]): boolean {
  return hosts.some((configured) => configured.performance === true && configured.name === host);
}

const FORBIDDEN_REMOTE_ENVIRONMENT = new Set([
  'PATH',
  'HOME',
  'USERPROFILE',
  'USER',
  'LOGNAME',
  'TMPDIR',
  'TMP',
  'TEMP',
  'SSH_AUTH_SOCK',
  'DISPLAY',
  'XAUTHORITY',
  'WAYLAND_DISPLAY',
  'DBUS_SESSION_BUS_ADDRESS',
  'DEBUGINFOD_IMA_CERT_PATH',
  'MOZ_GMP_PATH',
  'XDG_CACHE_HOME',
  'BUN_INSTALL_CACHE_DIR',
  'BUN_RUNTIME_TRANSPILER_CACHE_PATH',
  'PLAYWRIGHT_BROWSERS_PATH',
  'KERNEL_CHECK_REMOTE',
  'KERNEL_CHECK_ON_REMOTE',
  'REMOTE_CHECK_HOST',
  'REMOTE_CHECK_RECEIPT_FD',
  'REMOTE_CHECK_RECEIPT_NONCE',
  'REMOTE_CHECK_INVOCATION_ID',
  'REMOTE_CHECK_CANCELLATION_FILE',
  'REMOTE_CHECK_CANCELLATION_ID',
  'REMOTE_CHECK_PRIORITY',
  'REMOTE_CHECK_POLL_MS',
  'REMOTE_CHECK_GATE',
  'REMOTE_CHECK_WAIT_REPEAT_MS',
  'REMOTE_CHECK_PREPARATION_TIMEOUT_MS',
  'REMOTE_CHECK_TRANSFER_TIMEOUT_MS',
  'REMOTE_CHECK_CONTROL_PROBE_TIMEOUT_MS',
  'REMOTE_CHECK_LIVENESS_INTERVAL_MS',
  'REMOTE_CHECK_PROGRESS_INTERVAL_MS',
  'REZICS_CHECK_LOCAL_ONLY',
  'REZICS_CHECK_MEMORY',
  'REZICS_CHECK_MEMORY_LEASE',
  'REZICS_CHECK_ID',
  'REZICS_CHECK_PHYSICAL_RUN_ID',
  'REZICS_CHECK_CANCEL_FILE',
  'REZICS_CHECK_STOP_FILE',
  'REZICS_CHECK_REMOTE_CUSTODY_FILE',
  'REZICS_CHECK_ARTIFACTS_DIR',
  'REZICS_CHECK_ARTIFACTS_PHYSICAL_RUN_ID',
  'REZICS_CHECK_MEMORY_DIR',
  'REZICS_CHECK_LEDGER_DIR',
  'REZICS_CHECK_PHASES',
  'REZICS_CHECK_ROOT',
  'REZICS_STACK_REMOTE',
  'REZICS_STACK_SLOT',
  'REZICS_STACK_LEASE',
  'LD_PRELOAD',
  'DYLD_INSERT_LIBRARIES',
  'NODE',
  'NODE_OPTIONS',
  'NODE_PATH',
  'GOAL_TASK_ID',
  'GOAL_ATTEMPT',
]);

function absoluteDirectory(value: string, flag: string): string {
  if (!isAbsolute(value)) throw new Error(`${flag} must be an absolute path`);
  const resolved = resolve(value);
  if (!existsSync(resolved) || !lstatSync(resolved).isDirectory())
    throw new Error(`${flag} is not a directory: ${value}`);
  return resolved;
}

function workspaceRelative(root: string, value: string, name: string): string {
  if (!value || isAbsolute(value)) throw new Error(`${name} must be a non-empty workspace-relative path`);
  const absolute = resolve(root, value);
  const fromRoot = relative(root, absolute);
  if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot))
    throw new Error(`${name} escapes the candidate workspace: ${value}`);
  return fromRoot || '.';
}

function candidateDirectory(root: string, value: string, name: string): string {
  const path = workspaceRelative(root, value, name);
  if (path === '.') return path;
  let current = root;
  for (const component of path.split(sep)) {
    current = join(current, component);
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      throw new CheckRunUnavailable(`${name} does not exist in the candidate workspace: ${value}`);
    }
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw new CheckRunUnavailable(`${name} must be a real candidate directory: ${value}`);
  }
  return path;
}

function sensitivePath(file: string): boolean {
  return file.split('/').some((part) => {
    const name = part.toLowerCase();
    return (
      name === '.env' ||
      (name.startsWith('.env.') && name !== '.env.example') ||
      ['.ssh', '.credentials', '.secrets', '.netrc', '.npmrc'].includes(name) ||
      /^id_(?:rsa|ed25519|ecdsa|dsa)$/.test(name) ||
      /\.(?:key|p12|pfx|jks|keystore)$/.test(name)
    );
  });
}

function hasPrivateKeyMaterial(file: string): boolean {
  const descriptor = openSync(file, 'r');
  const bytes = Buffer.alloc(16 * 1024);
  let length: number;
  try {
    length = readSync(descriptor, bytes, 0, bytes.length, 0);
  } finally {
    closeSync(descriptor);
  }
  return /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/.test(bytes.subarray(0, length).toString('utf8'));
}

function assertCandidateInputs(root: string, excludedPaths: readonly string[]): void {
  const listed = gitList(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  for (const file of listed) {
    if (excludedTransferPath(file) || excludedPaths.some((path) => file === path || file.startsWith(`${path}/`)))
      continue;
    const absolute = resolve(root, file);
    let stats;
    try {
      stats = lstatSync(absolute);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    if (!stats.isFile() && !stats.isSymbolicLink())
      throw new CheckRunUnavailable(`check-run: unsupported candidate input type: ${file}`);
    if (sensitivePath(file))
      throw new CheckRunUnavailable(`check-run: candidate contains protected credential or host-local input: ${file}`);
    if (stats.isSymbolicLink()) {
      assertContainedSymlink(root, absolute, readlinkSync(absolute));
    } else if (
      // That test writes a fake key fixture; branches cut before its literal was split still carry it.
      file !== 'scripts/check-run.test.ts' &&
      hasPrivateKeyMaterial(absolute)
    ) {
      throw new CheckRunUnavailable(`check-run: candidate contains private key material: ${file}`);
    }
  }
}

/** Published kernel-client files are compiler outputs after restore; freeze still hashes them as inputs. */
function postRestoreSourceExclusions(returns: readonly string[]): readonly string[] {
  return hasOutputTreeReturn(returns) ? [...returns, KERNEL_CLIENT_OUTPUT.root] : returns;
}

function currentCandidateFingerprint(
  candidate: string,
  frozen: string,
  exclusions: readonly string[],
): Promise<string> {
  if (
    realpathSync(candidate) !== candidate ||
    git(candidate, ['rev-parse', '--show-toplevel']) !== candidate ||
    git(candidate, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !==
      git(frozen, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  )
    throw new CheckRunUnavailable('check-run: current candidate Git identity differs from the frozen workspace');
  return inputFingerprint(candidate, workspaceFiles(candidate), exclusions);
}

function directoryIsAbsent(path: string): boolean {
  try {
    lstatSync(path);
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw error;
  }
}

async function settlementSourceMatches(
  candidate: string,
  snapshot: { workspace: string; sourceHash: string },
  returns: readonly string[],
  committed: boolean,
): Promise<boolean> {
  const exclusions = postRestoreSourceExclusions(returns);
  const frozen = await inputFingerprint(snapshot.workspace, workspaceFiles(snapshot.workspace), exclusions);
  if (!hasOutputTreeReturn(returns) && frozen !== snapshot.sourceHash) return false;
  let current: string;
  try {
    current = await currentCandidateFingerprint(candidate, snapshot.workspace, exclusions);
  } catch (error) {
    if (returns.length === 0 && directoryIsAbsent(candidate)) {
      process.stderr.write('check-run: frozen source verified; current candidate is unavailable.\n');
      return true;
    }
    throw error;
  }
  if (current === frozen) return true;
  if (returns.length || !committed) return false;
  process.stderr.write('check-run: frozen source verified; current candidate differs from the captured source.\n');
  return true;
}

function ensureSafeParent(root: string, relativePath: string): string {
  const parts = relativePath.split(/[\\/]/);
  let current = root;
  for (const part of parts.slice(0, -1)) {
    current = join(current, part);
    try {
      const stat = lstatSync(current);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        rmSync(current, { recursive: true, force: true });
        mkdirSync(current, { recursive: true, mode: 0o700 });
      }
    } catch {
      mkdirSync(current, { recursive: true, mode: 0o700 });
    }
  }
  return join(root, ...parts);
}

function removeCandidateFile(root: string, path: string): void {
  const target = ensureSafeParent(root, path);
  rmSync(target, { recursive: true, force: true });
}

function validateNonOverlappingReturns(paths: readonly string[]): string[] {
  const declarations = validateArtifactDeclarations(paths);
  for (const path of declarations) {
    if (sensitivePath(path))
      throw new CheckRunUnavailable(
        `check-run: declared return path is protected credential or host-local data: ${path}`,
      );
  }
  for (let index = 0; index < declarations.length; index += 1) {
    for (let other = index + 1; other < declarations.length; other += 1) {
      const left = declarations[index]!;
      const right = declarations[other]!;
      if (left.startsWith(`${right}/`) || right.startsWith(`${left}/`))
        throw new Error(`check-run: declared return paths overlap: ${left} and ${right}`);
    }
  }
  return declarations;
}

async function copyFrozenInput(sourceRoot: string, targetRoot: string, file: string): Promise<void> {
  const source = resolve(sourceRoot, file);
  const target = ensureSafeParent(targetRoot, file);
  let stat;
  try {
    stat = lstatSync(source);
  } catch {
    removeCandidateFile(targetRoot, file);
    return;
  }
  rmSync(target, { recursive: true, force: true });
  if (stat.isSymbolicLink()) {
    const beforeTarget = readlinkSync(source);
    assertContainedSymlink(sourceRoot, source, beforeTarget);
    symlinkSync(beforeTarget, target);
    if (beforeTarget !== readlinkSync(source))
      throw new CheckRunUnavailable(`check-run: candidate symlink changed while preparing: ${file}`);
    return;
  }
  if (!stat.isFile()) throw new CheckRunUnavailable(`check-run: unsupported source input type: ${file}`);
  const before = await hashFile(source);
  copyFileSync(source, target);
  chmodSync(target, stat.mode & 0o777);
  const after = await hashFile(source);
  const frozen = await hashFile(target);
  if (before !== after || before !== frozen)
    throw new CheckRunUnavailable(`check-run: candidate input changed while preparing: ${file}`);
}

type SnapshotAllocation = { workspace: string; scratch: string; lockFd?: number };

/** Freeze the exact tracked/untracked source bytes in an isolated native worktree before remote transfer. */
export async function prepareCandidateSnapshot(
  workspace: string,
  sourceRevision: string,
  scratchParent?: string,
  excludedInputs: readonly string[] = [],
  allocation?: SnapshotAllocation,
  signal?: AbortSignal,
): Promise<CandidateSnapshot> {
  signal?.throwIfAborted();
  const declarations = [...excludedInputs];
  excludedInputs = outputTreeInputExclusions(excludedInputs);
  const root = resolve(workspace);
  const repositoryRoot = resolve(git(root, ['rev-parse', '--show-toplevel']));
  if (repositoryRoot !== root)
    throw new CheckRunUnavailable(`check-run: --workspace must be the candidate Git root (received ${root})`);
  const head = git(root, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sourceRevision) || head !== sourceRevision)
    throw new CheckRunUnavailable(
      `check-run: source revision mismatch (requested ${sourceRevision}, candidate ${head})`,
    );
  assertCandidateInputs(root, excludedInputs);
  const files = workspaceFiles(root);
  const preservesSource = (path: string) =>
    !path.startsWith('.temp/') &&
    path !== '.temp' &&
    (path === KERNEL_CLIENT_OUTPUT.root || files.some((file) => file === path || file.startsWith(`${path}/`)));
  const priorOutputs = captureArtifactPublicationState(root, declarations);
  assertArtifactPublicationState(root, priorOutputs);
  // Transient proof must disappear before an accepted attempt can fail setup or transport.
  clearDeclaredArtifacts(
    root,
    declarations.filter((path) => !preservesSource(path)),
  );
  const callerOutputs = captureArtifactPublicationState(root, declarations).map((entry) => ({
    ...entry,
    source: preservesSource(entry.path),
  }));
  const beforeFingerprint = await inputFingerprint(root, files, excludedInputs, signal);
  signal?.throwIfAborted();
  const indexTree = candidateIndexTree(root, head);
  const baseFiles = gitList(root, ['ls-tree', '-rz', '--name-only', sourceRevision]);
  const scratchBase = scratchParent ?? join(root, '.temp');
  mkdirSync(scratchBase, { recursive: true, mode: 0o700 });
  const scratch = allocation
    ? resolve(allocation.scratch)
    : mkdtempSync(join(scratchBase, `check-run-${randomUUID()}-`));
  if (allocation) {
    if (
      scratch !== allocation.scratch ||
      resolve(dirname(scratch)) !== resolve(scratchBase) ||
      allocation.workspace !== join(scratch, 'workspace')
    )
      throw new CheckRunUnavailable('check-run: prepared snapshot allocation is invalid');
    mkdirSync(scratch, { mode: 0o700 });
  }
  chmodSync(scratch, 0o700);
  const frozen = allocation?.workspace ?? join(scratch, 'workspace');
  let worktreeRegistered = false;
  try {
    const add = Bun.spawnSync(
      ['git', '-c', 'core.hooksPath=/dev/null', '-C', root, 'worktree', 'add', '--detach', frozen, sourceRevision],
      { cwd: root, stdin: allocation?.lockFd ?? 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: 60_000 },
    );
    if (add.exitCode !== 0)
      throw new CheckRunUnavailable(
        `check-run: candidate worktree preparation failed: ${add.stderr.toString().trim()}`,
      );
    worktreeRegistered = true;
    signal?.throwIfAborted();
    const selected = new Set(files);
    for (const tracked of baseFiles) if (!selected.has(tracked)) removeCandidateFile(frozen, tracked);
    for (const excluded of excludedInputs) removeCandidateFile(frozen, excluded);
    // Small cached file reads can resolve entirely in microtasks, starving the CLI's signal handler.
    for (const [index, file] of files.entries()) {
      if (signal && index % 128 === 0) await Bun.sleep(0);
      signal?.throwIfAborted();
      if (excludedInputs.some((excluded) => file === excluded || file.startsWith(`${excluded}/`))) continue;
      await copyFrozenInput(root, frozen, file);
    }
    signal?.throwIfAborted();
    const frozenIndex = git(frozen, ['rev-parse', '--path-format=absolute', '--git-path', 'index']);
    const readTree = Bun.spawnSync(['git', '-c', 'core.hooksPath=/dev/null', '-C', frozen, 'read-tree', indexTree], {
      cwd: frozen,
      stdin: allocation?.lockFd ?? 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 30_000,
    });
    if (readTree.exitCode !== 0)
      throw new CheckRunUnavailable(
        `check-run: candidate index snapshot could not be prepared: ${readTree.stderr.toString().trim()}`,
      );
    if (!existsSync(frozenIndex)) throw new CheckRunUnavailable('check-run: frozen native index is missing');
    assertCandidateInputs(frozen, excludedInputs);
    const afterFingerprint = await inputFingerprint(root, files, excludedInputs, signal);
    const frozenFingerprint = await inputFingerprint(frozen, workspaceFiles(frozen), excludedInputs, signal);
    signal?.throwIfAborted();
    if (beforeFingerprint !== afterFingerprint || beforeFingerprint !== frozenFingerprint)
      throw new CheckRunUnavailable('check-run: candidate source changed while preparing its frozen snapshot');
    assertArtifactPublicationState(root, callerOutputs);
    writeFileSync(
      join(scratch, 'caller-return-state.json'),
      JSON.stringify({
        version: 1,
        root,
        sourceHash: frozenFingerprint,
        declarations,
        outputs: callerOutputs,
      }),
      { mode: 0o600, flag: 'wx' },
    );
    return { workspace: frozen, sourceHash: frozenFingerprint, inputFiles: files, indexTree, scratch };
  } catch (error) {
    if (worktreeRegistered) {
      try {
        cleanupWorktree(frozen, scratch, allocation?.lockFd);
      } catch (cleanupError) {
        process.stderr.write(`check-run: retaining incomplete snapshot ${frozen}: ${String(cleanupError)}\n`);
      }
    } else {
      rmSync(scratch, { recursive: true, force: true });
    }
    throw error;
  }
}

export function readEnvironmentFile(file: string, workspace: string): Record<string, string> {
  if (!isAbsolute(file)) throw new Error('--env-file must be an absolute path');
  const absolute = resolve(file);
  const inside = relative(workspace, absolute);
  if (inside === '' || (!inside.startsWith(`..${sep}`) && inside !== '..' && !isAbsolute(inside)))
    throw new Error('--env-file must be outside the candidate workspace');
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new Error('--env-file must be a private regular file with mode 0600 or stricter');
  if (stat.size > 1024 * 1024) throw new Error('--env-file exceeds the 1 MiB environment bound');
  const value: unknown = JSON.parse(readFileSync(absolute, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('--env-file must contain a JSON object');
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 256) throw new Error('--env-file contains too many environment values');
  const output: Record<string, string> = {};
  for (const [name, item] of entries) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || typeof item !== 'string' || item.includes('\0'))
      throw new Error(`--env-file has an invalid string value for ${name}`);
    if (name.startsWith('REZICS_NATIVE_UNIT_'))
      throw new CheckRunUnavailable('check-run: unsupported native unit context');
    // Host-local, placement and session values never travel to the check host; they are dropped, not refused, so an
    // inherited login environment cannot make a check unavailable. Explicit --env-file may keep KERNEL_CHECK_AFFECTED;
    // Web ambient routing omits every KERNEL_CHECK_ name and does not write this exception.
    if (
      FORBIDDEN_REMOTE_ENVIRONMENT.has(name) ||
      (name.startsWith('KERNEL_CHECK_') && name !== 'KERNEL_CHECK_AFFECTED') ||
      name.startsWith('NVM_') ||
      /^npm_/i.test(name) ||
      name.startsWith('REMOTE_CHECK_') ||
      name.startsWith('REZICS_CHECK_') ||
      name.startsWith('REZICS_STACK_') ||
      name.startsWith('BUN_') ||
      name.startsWith('GOAL_') ||
      name.startsWith('CODEX_')
    )
      continue;
    output[name] = item;
  }
  return output;
}

function relocateEnvironment(
  values: Record<string, string>,
  sourceWorkspace: string,
  targetWorkspace: string,
  cwd: string,
): Record<string, string> {
  const relocated = { ...values };
  for (const [name, value] of Object.entries(relocated)) {
    if (!isAbsolute(value)) continue;
    const inside = relative(sourceWorkspace, resolve(value));
    const pathLike = name === 'GROWTH_PROFILE' || /(?:_FILE|_PATH|_DIR|_ROOT)$/.test(name);
    // A host path outside the workspace (EDITOR, nvm, debuginfod) means nothing on the check host: drop it.
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside) || !pathLike) {
      delete relocated[name];
      continue;
    }
    relocated[name] = relative(resolve(targetWorkspace, cwd), resolve(targetWorkspace, inside)) || '.';
  }
  return relocated;
}

// Routed Web commands replace their selectors with one marker. Inspect the same
// frozen selection as the placed runner, never a later glob or the driver's environment.
function webPreparationInputs(argv: readonly string[], overlay: Readonly<Record<string, string>>) {
  if (argv.at(-1) !== '--routed-selection') return argv;
  const name = webTestSelectionContextEnvironment;
  let encoded = overlay[name];
  // The isolated runner puts its selection before the command in an env invocation.
  if (argv[0] === 'env') {
    for (const argument of argv.slice(1)) {
      if (!/^[A-Za-z_][A-Za-z_0-9]*=/u.test(argument)) break;
      if (argument.startsWith(name + '=')) encoded = argument.slice(name.length + 1);
    }
  }
  try {
    const selection = readWebTestSelectionContext({ [name]: encoded });
    if (selection) {
      if (selection.selectedFiles.length) return selection.selectedFiles;
      return selection.normalizedArgv[0] === '--host' ? ['--host'] : [];
    }
  } catch {
    // The parser error can include portions of the private selection.
  }
  throw new CheckRunUnavailable('check-run: routed Web preparation requires a valid frozen selection');
}

export function preparationCommands(
  workspace: string,
  cwd: string,
  argv: readonly string[],
  overlay: Readonly<Record<string, string>> = {},
): NonNullable<RemoteCheck['prepare']> {
  const referencedDirectories = new Set<string>([cwd]);
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    const pathArgument = argument.replaceAll('\\', '/').replace(/^\.\//u, '');
    if (argument === '--cwd' && argv[index + 1]) referencedDirectories.add(argv[index + 1]!);
    else if (argument.startsWith('--cwd=')) referencedDirectories.add(argument.slice('--cwd='.length));
    if (pathArgument === 'apps/web' || pathArgument.startsWith('apps/web/')) referencedDirectories.add('apps/web');
    if (pathArgument === 'apps/auth' || pathArgument.startsWith('apps/auth/')) referencedDirectories.add('apps/auth');
  }
  const directories = [...referencedDirectories].map((directory) =>
    directory.replaceAll('\\', '/').replace(/^\.\//u, ''),
  );
  const packages = ['apps/web', 'apps/auth'].filter((path) =>
    directories.some((directory) => directory === path || directory.startsWith(`${path}/`)),
  );
  const commands: NonNullable<RemoteCheck['prepare']> = [];
  const webInputs = packages.includes('apps/web') ? webPreparationInputs(argv, overlay) : [];
  const hostFiles = webInputs.filter((argument) => /\.host\.test\.[cm]?[jt]sx?$/u.test(argument));
  const nativeWebHost =
    packages.includes('apps/web') &&
    ([cwd, ...webInputs].some((argument) => /(?:^|\/)tests\/native(?:\/|$)/u.test(argument.replaceAll('\\', '/'))) ||
      (webInputs.includes('--host') && hostFiles.length === 0));
  for (const path of nativeWebHost ? ['services/kernel', ...packages] : packages) {
    const manifestPath = join(workspace, path, 'package.json');
    let stat;
    try {
      stat = lstatSync(manifestPath);
    } catch (error) {
      if (path === 'services/kernel' && (error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw new CheckRunUnavailable(`check-run: required generated-input package is missing: ${path}`);
    }
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 1024 * 1024)
      throw new CheckRunUnavailable(
        `check-run: generated-input package manifest is not a bounded regular file: ${path}`,
      );
    let parsed: { scripts?: Record<string, unknown> };
    try {
      parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as { scripts?: Record<string, unknown> };
    } catch (error) {
      throw new CheckRunUnavailable(
        `check-run: generated-input package manifest is invalid for ${path}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    for (const script of path === 'services/kernel' ? ['prepare:analysis'] : ['generate', 'generate:routes']) {
      // Older frozen candidates retain their original preparation contract.
      if (path === 'services/kernel' && parsed.scripts?.[script] === undefined) continue;
      if (typeof parsed.scripts?.[script] !== 'string')
        throw new CheckRunUnavailable(`check-run: ${path} does not declare ${script} preparation`);
      commands.push({ cwd: '.', command: ['bun', 'run', '--cwd', path, script] });
    }
  }
  return commands;
}

function parseReceiptChannel(
  env: NodeJS.ProcessEnv,
): { invocationId?: string; nonce: string; write: (line: string) => void } | undefined {
  const fd = env.REMOTE_CHECK_RECEIPT_FD;
  const nonce = env.REMOTE_CHECK_RECEIPT_NONCE;
  const invocationId = env.REMOTE_CHECK_INVOCATION_ID;
  if (fd === undefined && nonce === undefined && invocationId === undefined) return undefined;
  if (
    fd !== '3' ||
    !nonce ||
    nonce.length > 256 ||
    (invocationId !== undefined && !/^[a-f0-9]{64}$/.test(nonce)) ||
    (invocationId !== undefined &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invocationId))
  )
    throw new Error('check-run: authenticated settlement needs FD 3, a 64-character nonce, and a UUID invocation id');
  return {
    ...(invocationId === undefined ? {} : { invocationId }),
    nonce,
    write: (line) => {
      const bytes = Buffer.from(line);
      let offset = 0;
      while (offset < bytes.byteLength) {
        const written = writeSync(3, bytes, offset, bytes.byteLength - offset);
        if (written <= 0) throw new Error('check-run: FD 3 settlement write made no progress');
        offset += written;
      }
    },
  };
}

export function parseCheckRunArguments(argv: readonly string[]): CheckRunArguments {
  const args = [...argv];
  const result: Partial<CheckRunArguments> = { returns: [] };
  while (args[0]?.startsWith('--') && args[0] !== '--') {
    const flag = args.shift()!;
    if (flag === '--output-tree') {
      result.returns!.push(outputTreeProfile(args.shift() ?? '').transport);
      continue;
    }
    if (flag === '--returns') {
      const value = args.shift();
      if (!value) throw new Error('--returns requires a workspace-relative path');
      result.returns!.push(value);
      continue;
    }
    const value = args.shift();
    if (!value) throw new Error(`${flag} requires a value`);
    if (flag === '--hosts') result.hosts = value;
    else if (flag === '--workspace') result.workspace = value;
    else if (flag === '--cwd') result.cwd = value;
    else if (flag === '--source-revision') result.sourceRevision = value;
    else if (flag === '--env-file') result.envFile = value;
    else throw new Error(`Unknown option: ${flag}`);
  }
  if (args.shift() !== '--' || args.length === 0) throw new Error('check-run requires -- <original-argv...>');
  result.command = args;
  for (const name of ['hosts', 'workspace', 'cwd', 'sourceRevision', 'envFile'] as const) {
    if (typeof result[name] !== 'string' || !result[name])
      throw new Error(`check-run requires --${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
  }
  return result as CheckRunArguments;
}

const CHECK_RUN_SCRATCH_NAME = /^check-run-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:-[A-Za-z0-9]{6})?$/i;

function removeRegisteredWorktree(worktree: string, scratch: string, lockFd?: number): void {
  const stats = lstatSync(scratch);
  if (
    worktree !== join(scratch, 'workspace') ||
    !CHECK_RUN_SCRATCH_NAME.test(basename(scratch)) ||
    !stats.isDirectory() ||
    (stats.mode & 0o077) !== 0 ||
    (typeof process.getuid === 'function' && stats.uid !== process.getuid()) ||
    realpathSync(scratch) !== scratch ||
    realpathSync(worktree) !== worktree ||
    !lstatSync(join(worktree, '.git')).isFile() ||
    git(worktree, ['rev-parse', '--show-toplevel']) !== worktree
  )
    throw new CheckRunUnavailable('check-run: frozen workspace is not the exact owned scratch worktree');
  const gitDir = git(worktree, ['rev-parse', '--absolute-git-dir']);
  const common = git(worktree, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (
    dirname(gitDir) !== join(common, 'worktrees') ||
    resolve(gitDir, readFileSync(join(gitDir, 'gitdir'), 'utf8').trimEnd()) !== join(worktree, '.git')
  )
    throw new CheckRunUnavailable('check-run: frozen worktree registration differs from its scratch path');
  if (hasCheckGitPublicationJournals(worktree))
    throw new CheckRunUnavailable('check-run: frozen workspace still owns Git publication journals');
  prepareCheckGitCacheForWorktreeRemoval(worktree);
  const result = gitResult(worktree, ['worktree', 'remove', '--force', worktree], {}, lockFd);
  if (result.exitCode !== 0)
    throw new CheckRunUnavailable(`check-run: frozen worktree cleanup failed: ${result.stderr.toString().trim()}`);
}

function cleanupWorktree(worktree: string, scratch: string, lockFd?: number): void {
  removeRegisteredWorktree(worktree, scratch, lockFd);
  rmSync(scratch, { recursive: true, force: true });
}

export const CHECK_RUN_MAINTENANCE_IO_PRESSURE_LIMIT = 20;
export const CHECK_RUN_MAINTENANCE_MAX_REMOVALS = 2;
const CHECK_RUN_SOURCE_REPLAY_MAX_COMMITS = 16;
const CHECK_RUN_SOURCE_REPLAY_MAX_PATHS = 128;
const gitObjectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

export type CheckRunSnapshotMaintenanceItem = {
  invocationId: string;
  phase?: string;
  snapshotWorkspace?: string;
  disposition: 'ready' | 'removed' | 'retained' | 'already-released' | 'missing';
  releaseKind?: CheckRunSnapshotReleaseKind;
  reason: string;
  nextObservation: string;
};

export type CheckRunSnapshotMaintenanceReport = {
  schema: 1;
  apply: boolean;
  cursor: { input: string | null; output: string | null; hasMore: boolean | null };
  accounting: {
    directoryEntriesListed: number;
    recordsSelected: number;
    recordsChecked: number;
    ready: number;
    removed: number;
  };
  ioPressure: { avg10: number | null; limit: number; paused: boolean };
  items: CheckRunSnapshotMaintenanceItem[];
};

type CheckRunSnapshotMaintenanceOptions = CheckRunStateOptions & {
  cursor?: string | null;
  limit?: number;
  apply?: boolean;
  maxRemovals?: number;
  publishedReplayBase?: string;
  /** Injectable only for focused tests; production reads the host's PSI sample. */
  readIoPressure?: () => number | null;
};

function readCheckRunIoPressure(): number | null {
  try {
    const line = readFileSync('/proc/pressure/io', 'utf8')
      .split('\n')
      .find((row) => row.startsWith('some '));
    const value = /(?:^| )avg10=([\d.]+)/.exec(line ?? '')?.[1];
    if (value === undefined) return null;
    const pressure = Number(value);
    return Number.isFinite(pressure) && pressure >= 0 ? pressure : null;
  } catch {
    return null;
  }
}

function snapshotRemovalHold(record: CheckRunInvocationRecord): { reason: string; nextObservation: string } {
  if (record.snapshotCustody === 'removed')
    return { reason: 'record already marks the frozen snapshot removed', nextObservation: 'none' };
  if (!record.snapshot || !record.candidateWorkspace)
    return {
      reason: 'snapshot or candidate identity is missing',
      nextObservation: 'recover the exact snapshot and candidate paths from the preparation record',
    };
  if (record.snapshotCustody !== 'owned')
    return {
      reason: `snapshot custody is ${record.snapshotCustody ?? 'unknown'}`,
      nextObservation: 'reconcile the exact invocation and snapshot custody',
    };
  if (
    record.phase === 'running' ||
    record.phase === 'uploading' ||
    record.phase === 'queued' ||
    record.phase === 'claimed' ||
    record.phase === 'prepared' ||
    record.phase === 'cancel-requested'
  )
    return {
      reason: `invocation is still ${record.phase} or has no terminal start fence`,
      nextObservation: 'observe the original invocation through its durable cancellation or terminal receipt',
    };
  if (record.final?.returns.status !== undefined && record.final.returns.status !== 'empty')
    return {
      reason: 'the final settlement still references returned artifacts',
      nextObservation:
        record.final.returns.status === 'failed' && record.final.returns.entries.length
          ? 'repair delivery or, after the caller retires, review the result files with retire-local-copy'
          : 'complete artifact delivery or repair before releasing the frozen source',
    };
  if (record.physical && !record.final)
    return {
      reason: record.physicalCleanup
        ? 'physical cleanup is recorded but the command result remains unresolved'
        : 'the original physical result or cleanup is unresolved',
      nextObservation: record.physicalCleanup
        ? 'recover the original result or review an inactive copy with retire-local-copy after the caller retires'
        : `reconcile exact host ${record.physical.host} run ${record.physical.run} and local transport identity`,
    };
  if (record.final && record.final.native?.exitCode !== 0)
    return {
      reason: 'the original command did not complete successfully',
      nextObservation: 'retain the frozen source until the original failure is no longer needed for repair',
    };
  if (
    record.final &&
    (record.final.cleanup.remote !== 'verified' ||
      record.final.cleanup.transportChild !== 'reaped' ||
      record.final.cleanup.source !== 'verified')
  )
    return {
      reason: 'remote, transport, or frozen-source cleanup is not positively verified',
      nextObservation: 'reconcile the exact original physical host/run and transport identity',
    };
  if (record.phase === 'unknown')
    return {
      reason: 'invocation custody is unknown',
      nextObservation: record.physical
        ? `reconcile exact host ${record.physical.host} run ${record.physical.run}`
        : 'establish the original invocation start fence and source custody',
    };
  return {
    reason: 'no durable release evidence matches this invocation',
    nextObservation: 'retain the snapshot until the original invocation reaches a provable terminal state',
  };
}

function assertExactSnapshotWorktree(record: CheckRunInvocationRecord, { allowMissingCandidate = false } = {}): void {
  const candidate = record.candidateWorkspace;
  const snapshot = record.snapshot;
  if (!candidate || !snapshot || resolve(candidate) !== candidate)
    throw new CheckRunUnavailable('check-run: retained candidate identity is not canonical');
  const scratch = resolve(snapshot.scratch);
  const worktree = resolve(snapshot.workspace);
  const tempRoot = dirname(scratch);
  const snapshotRepository = dirname(tempRoot);
  if (
    scratch !== snapshot.scratch ||
    worktree !== snapshot.workspace ||
    basename(tempRoot) !== '.temp' ||
    worktree !== join(scratch, 'workspace') ||
    !CHECK_RUN_SCRATCH_NAME.test(basename(scratch))
  )
    throw new CheckRunUnavailable('check-run: retained snapshot path does not match an exact check-run worktree');
  if (realpathSync(snapshotRepository) !== snapshotRepository || realpathSync(tempRoot) !== tempRoot)
    throw new CheckRunUnavailable('check-run: retained candidate or snapshot parent is not canonical');
  const tempStats = lstatSync(tempRoot);
  if (!tempStats.isDirectory() || tempStats.isSymbolicLink())
    throw new CheckRunUnavailable('check-run: snapshot parent is not a real .temp directory');
  for (const [path, label, privateDirectory] of [
    [scratch, 'snapshot scratch', true],
    [worktree, 'snapshot worktree', false],
  ] as const) {
    const stats = lstatSync(path);
    if (!stats.isDirectory() || stats.isSymbolicLink() || (privateDirectory && (stats.mode & 0o077) !== 0))
      throw new CheckRunUnavailable(`check-run: ${label} is not the recorded real directory`);
    if (typeof process.getuid === 'function' && stats.uid !== process.getuid())
      throw new CheckRunUnavailable(`check-run: ${label} is owned by another user`);
    if (realpathSync(path) !== path) throw new CheckRunUnavailable(`check-run: ${label} path changed`);
  }
  const candidateRequired = (record.returns.length > 0 && !allowMissingCandidate) || !directoryIsAbsent(candidate);
  if (
    candidateRequired &&
    (realpathSync(candidate) !== candidate || git(candidate, ['rev-parse', '--show-toplevel']) !== candidate)
  )
    throw new CheckRunUnavailable('check-run: retained candidate is no longer the recorded Git root');
  const common = git(snapshotRepository, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (
    resolve(git(snapshotRepository, ['rev-parse', '--show-toplevel'])) !== snapshotRepository ||
    git(worktree, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !== common ||
    (candidateRequired && git(candidate, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !== common)
  )
    throw new CheckRunUnavailable('check-run: snapshot directory is outside the recorded candidate Git repository');
  if (
    resolve(git(worktree, ['rev-parse', '--show-toplevel'])) !== worktree ||
    git(worktree, ['rev-parse', '--verify', 'HEAD^{commit}']) !== record.binding.sourceRevision ||
    snapshot.sourceSha256 !== record.binding.sourceSha256
  )
    throw new CheckRunUnavailable(
      'check-run: exact frozen worktree revision or source identity differs from its record',
    );
}

const sourceReplayGitEnv = { GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0' };
const sourceReplayDiffOptions = ['--ignore-submodules=none'];

function singleParent(workspace: string, commit: string, environment?: NodeJS.ProcessEnv): string | undefined {
  const parent = git(workspace, ['show', '-s', '--format=%P', commit], environment);
  return gitObjectId.test(parent) ? parent : undefined;
}

const webLocaleCatalogue = /^apps\/web\/messages\/(?:de|en|es|fr|ja|ko|zh-Hans|zh-Hant)\.json$/;
const localeBlobChange = /^:100644 100644 ([a-f0-9]+) ([a-f0-9]+) M$/;

function readWebLocaleBlob(workspace: string, object: string): Map<string, string> | undefined {
  if (!gitObjectId.test(object)) return undefined;
  const blob = gitResult(workspace, ['cat-file', 'blob', object], sourceReplayGitEnv);
  const decoded = blob.stdout.toString('utf8');
  if (blob.exitCode !== 0 || !Buffer.from(decoded).equals(blob.stdout)) return undefined;
  try {
    const value = parseUniqueJson(decoded);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const entries = Object.entries(value);
    return entries.every((entry): entry is [string, string] => typeof entry[1] === 'string')
      ? new Map(entries)
      : undefined;
  } catch {
    return undefined;
  }
}

function webLocaleTransitions(workspace: string, header: string) {
  const ids = localeBlobChange.exec(header);
  if (!ids) return undefined;
  const before = readWebLocaleBlob(workspace, ids[1]!);
  const after = readWebLocaleBlob(workspace, ids[2]!);
  if (!before || !after) return undefined;
  const changes = new Map<string, [string | undefined, string | undefined]>();
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(key);
    const next = after.get(key);
    if (previous !== next) changes.set(key, [previous, next]);
  }
  return changes;
}

function sameWebLocaleCommitDiff(workspace: string, source: Buffer, replay: Buffer): boolean {
  const fields = (raw: Buffer) => {
    const decoded = raw.toString('utf8');
    return decoded.endsWith('\0') && Buffer.from(decoded).equals(raw) ? decoded.slice(0, -1).split('\0') : [];
  };
  const original = fields(source);
  const published = fields(replay);
  if (original.length === 0 || original.length % 2 !== 0 || original.length !== published.length) return false;
  for (let index = 0; index < original.length; index += 2) {
    const path = original[index + 1]!;
    if (path !== published[index + 1]) return false;
    if (original[index] === published[index]) continue;
    if (!webLocaleCatalogue.test(path)) return false;
    const originalChanges = webLocaleTransitions(workspace, original[index]!);
    const replayedChanges = webLocaleTransitions(workspace, published[index]!);
    if (
      !originalChanges ||
      !replayedChanges ||
      originalChanges.size === 0 ||
      originalChanges.size !== replayedChanges.size
    )
      return false;
    for (const [key, [old, next]] of originalChanges) {
      const replayed = replayedChanges.get(key);
      if (!replayed || old !== replayed[0] || next !== replayed[1]) return false;
    }
  }
  return true;
}

function sameCommitDiff(
  workspace: string,
  sourceRange: [base: string, tip: string],
  replayRange: [base: string, tip: string],
  sourceReplay = false,
  paths: string[] = [],
): boolean {
  // Raw records bind every old/new mode, object and path, including deletions. Compare the full NUL stream.
  const args = [
    '--literal-pathspecs',
    'diff-tree',
    '--no-commit-id',
    '--no-abbrev',
    '--no-renames',
    ...(sourceReplay ? sourceReplayDiffOptions : []),
    '--raw',
    '-r',
    '-z',
  ];
  const source = gitResult(workspace, [...args, ...sourceRange, '--', ...paths], sourceReplayGitEnv);
  const replay = gitResult(workspace, [...args, ...replayRange, '--', ...paths], sourceReplayGitEnv);
  return (
    source.exitCode === 0 &&
    replay.exitCode === 0 &&
    source.stdout.length > 0 &&
    (source.stdout.equals(replay.stdout) ||
      (sourceReplay && sameWebLocaleCommitDiff(workspace, source.stdout, replay.stdout)))
  );
}

function isExactPublishedCherryPick(workspace: string, original: string, covering: string, published: string): boolean {
  const originalBase = singleParent(workspace, original, sourceReplayGitEnv);
  const coveringBase = singleParent(workspace, covering, sourceReplayGitEnv);
  return (
    originalBase !== undefined &&
    coveringBase !== undefined &&
    gitResult(workspace, ['merge-base', '--is-ancestor', originalBase, published], sourceReplayGitEnv).exitCode === 0 &&
    sameCommitDiff(workspace, [originalBase, original], [coveringBase, covering])
  );
}

type FrozenInputs = Pick<CandidateSnapshot, 'workspace' | 'inputFiles'>;

// Freeze restores the full index after omitting excluded inputs, including tracked coverage guides.
// A captured path, a staged change or a file subsequently written there still needs its own proof.
function omittedAtCapture(snapshot: FrozenInputs, path: string): boolean {
  return (
    excludedTransferPath(path) &&
    !snapshot.inputFiles.includes(path) &&
    lstatSync(resolve(snapshot.workspace, path), { throwIfNoEntry: false }) === undefined
  );
}

function hasExactPublishedReplay(workspace: string, original: string, replay: string, published: string): boolean {
  const base = git(workspace, ['--no-replace-objects', 'merge-base', '--all', original, published]);
  if (!gitObjectId.test(base)) return false;
  if (original === base) return replay === original;
  for (let count = 0; original !== base; count++) {
    if (count === CHECK_RUN_SOURCE_REPLAY_MAX_COMMITS) return false;
    const originalParent = singleParent(workspace, original, sourceReplayGitEnv);
    const replayParent = singleParent(workspace, replay, sourceReplayGitEnv);
    if (
      originalParent === undefined ||
      replayParent === undefined ||
      !sameCommitDiff(workspace, [originalParent, original], [replayParent, replay], true)
    )
      return false;
    original = originalParent;
    replay = replayParent;
  }
  return gitResult(workspace, ['--no-replace-objects', 'merge-base', '--is-ancestor', base, replay]).exitCode === 0;
}

function sourceReplayPaths(workspace: string, args: string[]): string[] {
  const result = gitResult(workspace, args, sourceReplayGitEnv);
  const decoded = result.stdout.toString('utf8');
  if (result.exitCode !== 0 || (decoded && !decoded.endsWith('\0')) || !Buffer.from(decoded).equals(result.stdout))
    throw new CheckRunUnavailable('check-run: cannot read exact frozen source paths for published replay');
  return decoded ? decoded.slice(0, -1).split('\0') : [];
}

function matchesFrozenIndex(workspace: string, indexTree: string, allowUntracked = false): boolean {
  const index = gitResult(
    workspace,
    [
      'diff',
      '--cached',
      '--quiet',
      '--no-ext-diff',
      '--ita-visible-in-index',
      ...sourceReplayDiffOptions,
      indexTree,
      '--',
    ],
    sourceReplayGitEnv,
  );
  return (
    index.exitCode === 0 &&
    (allowUntracked ||
      sourceReplayPaths(workspace, ['ls-files', '--others', '--exclude-standard', '-z']).length === 0) &&
    sourceReplayPaths(workspace, ['ls-files', '-v', '-z']).every((entry) => entry.startsWith('H '))
  );
}

function hasExactFrozenSource(snapshot: FrozenInputs, indexTree: string): boolean {
  const { workspace } = snapshot;
  if (!matchesFrozenIndex(workspace, indexTree)) return false;
  const changed = sourceReplayPaths(workspace, [
    'diff',
    '--no-ext-diff',
    '--no-renames',
    ...sourceReplayDiffOptions,
    '--name-only',
    '-z',
    '--',
  ]);
  return changed.every((path) => omittedAtCapture(snapshot, path));
}

function frozenWorkingSourcePaths(snapshot: FrozenInputs, indexTree: string, allowUntracked = false): string[] {
  const { workspace } = snapshot;
  if (!matchesFrozenIndex(workspace, indexTree, allowUntracked))
    throw new CheckRunUnavailable('check-run: frozen index differs from its record or has hidden or untracked source');

  // Working-mode capture restores the caller's index after copying the caller's actual working bytes.
  const candidates = sourceReplayPaths(workspace, [
    '-c',
    'core.fsmonitor=false',
    '-c',
    'core.fileMode=true',
    '-c',
    'core.trustctime=true',
    '-c',
    'core.checkStat=default',
    'diff-files',
    '--no-renames',
    ...sourceReplayDiffOptions,
    '--name-only',
    '-z',
    '--',
  ]).filter((path) => !omittedAtCapture(snapshot, path));
  return candidates.length ? differingIndexPaths(workspace, candidates) : [];
}

const sourceReplayTree = ['--literal-pathspecs', 'ls-tree', '-r', '-z', '--full-tree'];

function changedSourcePaths(workspace: string, base: string, tree: string): string[] {
  return sourceReplayPaths(workspace, [
    'diff-tree',
    '--no-commit-id',
    '--no-renames',
    ...sourceReplayDiffOptions,
    '--name-only',
    '-r',
    '-z',
    base,
    tree,
  ]);
}

function hasPublishedStagedPaths(workspace: string, indexTree: string, published: string, paths: string[]): boolean {
  if (paths.length === 0) return true;
  const staged = gitResult(workspace, [...sourceReplayTree, indexTree, '--', ...paths], sourceReplayGitEnv);
  const live = gitResult(workspace, [...sourceReplayTree, published, '--', ...paths], sourceReplayGitEnv);
  return staged.exitCode === 0 && live.exitCode === 0 && staged.stdout.equals(live.stdout);
}

function hasPublishedWorkingPaths(workspace: string, published: string, paths: string[]): boolean {
  return paths.every((path) => {
    const live = gitResult(workspace, [...sourceReplayTree, published, '--', path], sourceReplayGitEnv);
    if (live.exitCode !== 0) return false;
    const absolute = resolve(workspace, path);
    const stat = lstatSync(absolute, { throwIfNoEntry: false });
    if (stat === undefined) return live.stdout.length === 0;
    if (!stat.isFile() || realpathSync(absolute) !== absolute) return false;
    const mode = (stat.mode & 0o100) === 0 ? '100644' : '100755';
    const blob = git(workspace, ['hash-object', '--no-filters', '--', path], sourceReplayGitEnv);
    return live.stdout.equals(Buffer.from(`${mode} blob ${blob}\t${path}\0`));
  });
}

// read-tree can leave every stat uncached. Compare raw blobs in one batch so even a single real
// edit among thousands of unchanged candidates has exact coverage without refreshing the index.
function differingIndexPaths(workspace: string, paths: string[]): string[] {
  const remaining = new Set(paths);
  const matches = new Set<string>();
  const files: { path: string; object: string }[] = [];
  for (const entry of sourceReplayPaths(workspace, ['ls-files', '--stage', '-z'])) {
    const tab = entry.indexOf('\t');
    const path = entry.slice(tab + 1);
    if (!remaining.delete(path)) continue;
    const [mode, object, stage] = entry.slice(0, tab).split(' ');
    if (stage !== '0' || !gitObjectId.test(object ?? '')) continue;
    const absolute = resolve(workspace, path);
    const stat = lstatSync(absolute, { throwIfNoEntry: false });
    if (!stat || realpathSync(dirname(absolute)) !== dirname(absolute)) continue;
    if (mode === '120000' && stat.isSymbolicLink()) {
      const target = readlinkSync(absolute, { encoding: 'buffer' });
      const algorithm = object!.length === 40 ? 'sha1' : 'sha256';
      const hash = createHash(algorithm).update(`blob ${target.length}\0`).update(target).digest('hex');
      if (hash === object) matches.add(path);
      continue;
    }
    const fileMode = (stat.mode & 0o100) === 0 ? '100644' : '100755';
    if (!stat.isFile() || mode !== fileMode || /[\r\n]/.test(path) || path.startsWith('"')) continue;
    files.push({ path, object: object! });
  }
  if (files.length === 0) return paths.filter((path) => !matches.has(path));
  const hashed = Bun.spawnSync(['git', '-C', workspace, 'hash-object', '--no-filters', '--stdin-paths'], {
    cwd: workspace,
    env: { ...process.env, ...sourceReplayGitEnv },
    stdin: Buffer.from(files.map((file) => `${file.path}\n`).join('')),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30_000,
  });
  const objects = hashed.stdout.toString().trimEnd().split('\n');
  if (hashed.exitCode !== 0 || objects.length !== files.length)
    throw new CheckRunUnavailable('check-run: could not compare frozen working bytes with the index');
  for (const [index, file] of files.entries()) if (objects[index] === file.object) matches.add(file.path);
  return paths.filter((path) => !matches.has(path));
}

async function assertPublishedSourceReplay(record: CheckRunInvocationRecord, replay: string): Promise<void> {
  const workspace = record.snapshot!.workspace;
  const { sourceRevision, indexTree, sourceSha256 } = record.binding;
  const dev = ['--no-replace-objects', 'rev-parse', '--verify', 'refs/remotes/origin/dev^{commit}'];
  const published = git(workspace, dev);
  const working = frozenWorkingSourcePaths(record.snapshot!, indexTree);
  if (
    git(workspace, ['--no-replace-objects', 'rev-parse', '--verify', `${replay}^{commit}`]) !== replay ||
    gitResult(workspace, ['--no-replace-objects', 'merge-base', '--is-ancestor', replay, published]).exitCode !== 0 ||
    !hasExactPublishedReplay(workspace, sourceRevision, replay, published)
  )
    throw new CheckRunUnavailable('check-run: published replay does not match the exact frozen commit sequence');
  const staged = changedSourcePaths(workspace, sourceRevision, indexTree);
  if ((await inputFingerprint(workspace, workspaceFiles(workspace))) !== sourceSha256)
    throw new CheckRunUnavailable('check-run: frozen source identity or published dev changed during replay proof');
  const changes = new Set([...staged, ...working]).size;
  if ((changes === 0 && replay === sourceRevision) || changes > CHECK_RUN_SOURCE_REPLAY_MAX_PATHS)
    throw new CheckRunUnavailable('check-run: frozen source path count is outside the published replay bound');
  if (!hasPublishedStagedPaths(workspace, indexTree, published, staged))
    throw new CheckRunUnavailable('check-run: staged source paths differ from the published dev tree');
  if (!hasPublishedWorkingPaths(workspace, published, working))
    throw new CheckRunUnavailable('check-run: working source paths differ from the published dev tree');
  const currentWorking = frozenWorkingSourcePaths(record.snapshot!, indexTree);
  if (
    currentWorking.length !== working.length ||
    currentWorking.some((path, index) => path !== working[index]) ||
    git(workspace, dev) !== published
  )
    throw new CheckRunUnavailable('check-run: frozen source identity or published dev changed during replay proof');
}

type ReviewedWorkingCoverage = Extract<
  CheckRunHistoricalSnapshotRetirement['sourceCoverage'],
  { kind: 'reviewed-working' }
>;

function sameSourcePaths(actual: string[], reviewed: string[]): boolean {
  const expected = new Set(reviewed);
  return new Set(actual).size === expected.size && actual.every((path) => expected.has(path));
}

function stableSourcePatchId(workspace: string, base: string, tip: string): string | undefined {
  const diff = gitResult(
    workspace,
    [
      '-c',
      'diff.algorithm=myers',
      'diff-tree',
      '--no-commit-id',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      ...sourceReplayDiffOptions,
      '--binary',
      '-p',
      '-r',
      base,
      tip,
    ],
    sourceReplayGitEnv,
  );
  if (diff.exitCode !== 0 || diff.stdout.length === 0) return undefined;
  const patch = Bun.spawnSync(['git', '-C', workspace, 'patch-id', '--stable'], {
    cwd: workspace,
    env: { ...process.env, ...sourceReplayGitEnv },
    stdin: diff.stdout,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30_000,
  });
  const [id] = patch.stdout.toString().trim().split(' ');
  return patch.exitCode === 0 && gitObjectId.test(id ?? '') ? id : undefined;
}

async function assertReviewedWorkingSnapshot(
  record: CheckRunInvocationRecord,
  coverage: ReviewedWorkingCoverage,
): Promise<void> {
  const snapshot = record.snapshot!;
  const { workspace } = snapshot;
  const { sourceRevision, indexTree, sourceSha256 } = record.binding;
  const dev = ['rev-parse', '--verify', 'refs/remotes/origin/dev^{commit}'];
  const published = git(workspace, dev, sourceReplayGitEnv);
  const ancestor = (base: string, tip: string) =>
    gitResult(workspace, ['merge-base', '--is-ancestor', base, tip], sourceReplayGitEnv).exitCode === 0;
  const publishedParent = (commit: string) =>
    git(workspace, ['rev-parse', '--verify', `${commit}^{commit}`], sourceReplayGitEnv) === commit &&
    ancestor(commit, published)
      ? singleParent(workspace, commit, sourceReplayGitEnv)
      : undefined;
  const exactPublished = coverage.commit === sourceRevision && ancestor(sourceRevision, published);
  if (!exactPublished) {
    const base = singleParent(workspace, sourceRevision, sourceReplayGitEnv);
    const reviewedBase = publishedParent(coverage.commit);
    const originalPatch = base && stableSourcePatchId(workspace, base, sourceRevision);
    if (
      !base ||
      !reviewedBase ||
      !originalPatch ||
      originalPatch !== stableSourcePatchId(workspace, reviewedBase, coverage.commit) ||
      !ancestor(base, reviewedBase) ||
      !sameSourcePaths(
        changedSourcePaths(workspace, base, sourceRevision),
        changedSourcePaths(workspace, reviewedBase, coverage.commit),
      )
    )
      throw new CheckRunUnavailable('check-run: reviewed published commit does not match the authored patch and paths');
  }
  if (
    record.binding.sourceMode === 'committed' ||
    git(workspace, ['rev-parse', `${sourceRevision}^{tree}`], sourceReplayGitEnv) !== indexTree
  )
    throw new CheckRunUnavailable('check-run: reviewed working source requires the original unstaged index');

  const captured = new Set(snapshot.inputFiles);
  const workingPaths = () => {
    const tracked = frozenWorkingSourcePaths(snapshot, indexTree, true);
    const untracked = sourceReplayPaths(workspace, ['ls-files', '--others', '--exclude-standard', '-z']);
    if (untracked.some((path) => !captured.has(path)))
      throw new CheckRunUnavailable('check-run: untracked working source is absent from the registered snapshot');
    return [...tracked, ...untracked];
  };
  const reviewedPaths = coverage.working.flatMap((group) => group.paths);
  if (!sameSourcePaths(workingPaths(), reviewedPaths))
    throw new CheckRunUnavailable('check-run: frozen working paths do not match the exact reviewed coverage');
  for (const { commit, paths } of coverage.working) {
    const parent = publishedParent(commit);
    if (!parent)
      throw new CheckRunUnavailable('check-run: reviewed working coverage commit is outside published dev history');
    const changed = new Set(changedSourcePaths(workspace, parent, commit));
    if (paths.some((path) => !changed.has(path)))
      throw new CheckRunUnavailable('check-run: published commit does not cover its reviewed working paths');
  }
  if (
    (await inputFingerprint(workspace, workspaceFiles(workspace))) !== sourceSha256 ||
    !sameSourcePaths(workingPaths(), reviewedPaths) ||
    git(workspace, dev, sourceReplayGitEnv) !== published
  )
    throw new CheckRunUnavailable('check-run: reviewed working source or published dev changed during proof');
}

async function assertReviewedEquivalentSnapshot(
  record: CheckRunInvocationRecord,
  coverage: Extract<CheckRunHistoricalSnapshotRetirement['sourceCoverage'], { kind: 'reviewed-equivalent' }>,
): Promise<void> {
  const { workspace } = record.snapshot!;
  const { sourceRevision, indexTree, sourceSha256 } = record.binding;
  const dev = ['rev-parse', '--verify', 'refs/remotes/origin/dev^{commit}'];
  const published = git(workspace, dev, sourceReplayGitEnv);
  const ancestor = (base: string, tip: string) =>
    gitResult(workspace, ['merge-base', '--is-ancestor', base, tip], sourceReplayGitEnv).exitCode === 0;
  const base = singleParent(workspace, sourceRevision, sourceReplayGitEnv);
  const clean = () => hasExactFrozenSource(record.snapshot!, indexTree);
  if (
    !base ||
    git(workspace, ['rev-parse', `${coverage.commit}^{commit}`], sourceReplayGitEnv) !== coverage.commit ||
    !ancestor(base, coverage.commit) ||
    !ancestor(coverage.commit, published) ||
    git(workspace, ['rev-parse', `${sourceRevision}^{tree}`], sourceReplayGitEnv) !== indexTree ||
    !clean() ||
    !sameSourcePaths(
      changedSourcePaths(workspace, base, sourceRevision),
      coverage.paths.map(({ original }) => original),
    )
  )
    throw new CheckRunUnavailable('check-run: reviewed equivalent source needs a clean authored stage and every path');

  const replacements = coverage.paths.flatMap(({ replacements }) => replacements);
  const touched = new Map<string, Set<string>>();
  for (const { commit, path } of replacements) {
    let paths = touched.get(commit);
    if (!paths) {
      const parent = singleParent(workspace, commit, sourceReplayGitEnv);
      if (
        !parent ||
        git(workspace, ['rev-parse', `${commit}^{commit}`], sourceReplayGitEnv) !== commit ||
        !ancestor(commit, coverage.commit)
      )
        throw new CheckRunUnavailable('check-run: reviewed replacement commit is outside the pinned published history');
      paths = new Set(changedSourcePaths(workspace, parent, commit));
      touched.set(commit, paths);
    }
    if (!paths.has(path))
      throw new CheckRunUnavailable('check-run: reviewed replacement commit did not change its path');
  }

  const destinationPaths = [...new Set(replacements.map(({ path }) => path))];
  const entries = gitResult(
    workspace,
    [...sourceReplayTree, coverage.commit, '--', ...destinationPaths],
    sourceReplayGitEnv,
  );
  if (
    entries.exitCode !== 0 ||
    entries.stdout.toString('utf8').split('\0').filter(Boolean).length !== destinationPaths.length ||
    !hasPublishedStagedPaths(workspace, coverage.commit, published, destinationPaths)
  )
    throw new CheckRunUnavailable('check-run: reviewed replacement paths differ from the pinned published tree');
  if (
    (await inputFingerprint(workspace, workspaceFiles(workspace))) !== sourceSha256 ||
    !clean() ||
    git(workspace, dev, sourceReplayGitEnv) !== published
  )
    throw new CheckRunUnavailable('check-run: reviewed equivalent source or published dev changed during proof');
}

async function assertPublishedSnapshot(
  record: CheckRunInvocationRecord,
  coverage?: CheckRunHistoricalSnapshotRetirement['sourceCoverage'] | { kind: 'exact-publication'; commit: string },
): Promise<void> {
  if (coverage?.kind === 'reviewed-working') return assertReviewedWorkingSnapshot(record, coverage);
  if (coverage?.kind === 'reviewed-equivalent') return assertReviewedEquivalentSnapshot(record, coverage);
  const snapshot = record.snapshot!;
  const workspace = snapshot.workspace;
  const revision = record.binding.sourceRevision;
  const indexTree = record.binding.indexTree;
  const dev = ['rev-parse', '--verify', 'refs/remotes/origin/dev^{commit}'];
  const published = git(workspace, dev, sourceReplayGitEnv);
  const covering = coverage?.commit ?? published;
  const ancestor = (base: string, tip: string) =>
    gitResult(workspace, ['merge-base', '--is-ancestor', base, tip], sourceReplayGitEnv).exitCode === 0;
  const exactIndex =
    (coverage?.kind === 'reviewed-staged' ||
      git(workspace, ['rev-parse', `${revision}^{tree}`], sourceReplayGitEnv) === indexTree) &&
    hasExactFrozenSource(snapshot, indexTree);
  const exactHistory = coverage?.kind !== 'exact-cherry-pick' && ancestor(revision, covering);
  const exactReplay =
    !exactHistory &&
    (coverage?.kind === 'exact-cherry-pick' || coverage?.kind === 'exact-publication') &&
    isExactPublishedCherryPick(workspace, revision, covering, published);
  if (
    !exactIndex ||
    (coverage && git(workspace, ['rev-parse', `${covering}^{commit}`], sourceReplayGitEnv) !== covering) ||
    !ancestor(covering, published) ||
    (!exactHistory && !exactReplay) ||
    (await inputFingerprint(workspace, workspaceFiles(workspace))) !== record.binding.sourceSha256 ||
    git(workspace, dev, sourceReplayGitEnv) !== published
  )
    throw new CheckRunUnavailable('check-run: frozen snapshot is not exact source retained in origin/dev history');
}

async function assertRetainedOwnerSnapshot(
  record: CheckRunInvocationRecord,
  { ref, commit }: Extract<CheckRunHistoricalSnapshotRetirement['sourceCoverage'], { kind: 'retained-owner-history' }>,
): Promise<void> {
  const { workspace, scratch } = record.snapshot!;
  const { sourceRevision, indexTree, sourceSha256 } = record.binding;
  const owner = dirname(dirname(scratch));
  const branchMatches = () =>
    gitResult(owner, ['check-ref-format', ref], sourceReplayGitEnv).exitCode === 0 &&
    gitResult(owner, ['symbolic-ref', '--quiet', 'HEAD'], sourceReplayGitEnv).stdout.toString().trim() === ref &&
    git(owner, ['rev-parse', '--verify', `${ref}^{commit}`], sourceReplayGitEnv) === commit;
  if (
    !branchMatches() ||
    gitResult(workspace, ['merge-base', '--is-ancestor', sourceRevision, commit], sourceReplayGitEnv).exitCode !== 0 ||
    git(workspace, ['rev-parse', `${sourceRevision}^{tree}`], sourceReplayGitEnv) !== indexTree ||
    !hasExactFrozenSource(record.snapshot!, indexTree) ||
    (await inputFingerprint(workspace, workspaceFiles(workspace))) !== sourceSha256 ||
    !branchMatches()
  )
    throw new CheckRunUnavailable('check-run: frozen source is not exact history in the retained owner checkout');
}

const historicalOpenApi = 'contracts/openapi.json';

function schemaTransition(workspace: string, base: string, tip: string, path: string): string | undefined {
  const result = gitResult(
    workspace,
    [
      '--literal-pathspecs',
      '-c',
      'diff.algorithm=myers',
      'diff',
      '--text',
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '--full-index',
      '--unified=3',
      base,
      tip,
      '--',
      path,
    ],
    sourceReplayGitEnv,
  );
  const patch = result.stdout.toString('utf8');
  if (result.exitCode !== 0 || patch.includes('\0') || !Buffer.from(patch).equals(result.stdout)) return undefined;
  // Preserve context, modes, line counts and every changed byte. Only Git object IDs and offsets can move.
  return patch
    .replace(/^index [a-f0-9]+\.\.[a-f0-9]+ (\d{6})$/gm, 'index $1')
    .replace(/^@@ -\d+(,\d+)? \+\d+(,\d+)? @@/gm, '@@ -$1 +$2 @@');
}

function matchesInheritedSchema(
  workspace: string,
  path: string,
  authored: [base: string, tip: string][],
  receivingTip: string,
): boolean {
  let receivingBase = receivingTip;
  for (const [base, tip] of authored) {
    const parent = singleParent(workspace, receivingBase, sourceReplayGitEnv);
    const original = schemaTransition(workspace, base, tip, path);
    if (!parent || original === undefined || original !== schemaTransition(workspace, parent, receivingBase, path))
      return false;
    receivingBase = parent;
  }
  const originalBase = authored.at(-1)![0];
  const inherited = schemaTransition(workspace, originalBase, receivingBase, path);
  return (
    Boolean(inherited) &&
    gitResult(workspace, ['merge-base', '--is-ancestor', originalBase, receivingBase], sourceReplayGitEnv).exitCode ===
      0 &&
    inherited === schemaTransition(workspace, authored[0]![1], receivingTip, path)
  );
}

async function assertUnproducedReturnSnapshot(
  record: CheckRunInvocationRecord,
  decision: CheckRunHistoricalSnapshotRetirement,
): Promise<void> {
  const proof = decision.unproducedReturns!;
  const snapshot = record.snapshot!;
  const { workspace } = snapshot;
  const { sourceRevision, indexTree, sourceSha256 } = record.binding;
  const declarations = record.returns.filter((path) => path !== KERNEL_CLIENT_OUTPUT.transport);
  const schemas = declarations.filter((path) => path !== historicalOpenApi);
  if (
    !hasOutputTreeReturn(record.returns) ||
    !declarations.includes(historicalOpenApi) ||
    schemas.some((path) => !/^services\/kernel\/db\/[a-z-]+\/schema\.sql$/.test(path))
  )
    throw new CheckRunUnavailable('check-run: unproduced return proof requires the known Kernel contract output paths');

  const original = callerReturnState(
    { scratch: snapshot.scratch, sourceHash: sourceSha256 },
    record.candidateWorkspace!,
    record.returns,
    decision.physical.run,
    proof.callerState,
  );
  const retained = captureArtifactPublicationState(workspace, record.returns);
  if (
    original.some((entry, index) =>
      entry.path === KERNEL_CLIENT_OUTPUT.transport
        ? entry.source || entry.fingerprint !== null || entry.content !== null || retained[index]?.content !== null
        : !entry.source ||
          entry.fingerprint === null ||
          entry.content === null ||
          retained[index]?.content !== (entry.path === KERNEL_CLIENT_OUTPUT.root ? entry.content : null),
    ) ||
    readdirSync(snapshot.scratch).some((path) => path !== 'workspace' && path !== 'caller-return-state.json') ||
    outputTreeInputExclusions(record.returns).some((path) => existsSync(safeOutputTreePath(workspace, path)))
  )
    throw new CheckRunUnavailable('check-run: declared returns were produced or original input custody differs');
  for (const path of schemas) {
    const prior = original.find((entry) => entry.path === path);
    const blob = gitResult(workspace, ['cat-file', 'blob', `${sourceRevision}:${path}`], sourceReplayGitEnv);
    if (blob.exitCode !== 0 || prior?.content !== artifactFileContentSha256(blob.stdout))
      throw new CheckRunUnavailable('check-run: original caller schema differs from its captured Git object');
  }

  const dev = ['rev-parse', '--verify', 'refs/remotes/origin/dev^{commit}'];
  const published = git(workspace, dev, sourceReplayGitEnv);
  const history = (base: string, tip: string) =>
    gitResult(workspace, ['merge-base', '--is-ancestor', base, tip], sourceReplayGitEnv).exitCode === 0;
  const source = decision.sourceCoverage.commit;
  if (
    git(workspace, ['rev-parse', '--verify', `${proof.generatedCommit}^{commit}`], sourceReplayGitEnv) !==
      proof.generatedCommit ||
    !history(source, proof.generatedCommit) ||
    !history(proof.generatedCommit, published)
  )
    throw new CheckRunUnavailable('check-run: authored and generated coverage must precede pinned published dev');

  if (decision.cancelledRunTranscriptSha256) {
    if (source !== sourceRevision)
      throw new CheckRunUnavailable('check-run: interrupted return source must match the original published revision');
  } else {
    const sourceParent = singleParent(workspace, source, sourceReplayGitEnv);
    const base = git(workspace, ['merge-base', '--all', sourceRevision, published], sourceReplayGitEnv);
    if (!gitObjectId.test(base) || base === sourceRevision || !sourceParent || !history(base, sourceParent))
      throw new CheckRunUnavailable('check-run: reviewed return source must cover the original authored history');
    const paths = changedSourcePaths(workspace, base, sourceRevision);
    const locales = paths.filter((path) => webLocaleCatalogue.test(path));
    const nonLocales = paths.filter((path) => !webLocaleCatalogue.test(path));
    if (paths.length === 0 || paths.length > CHECK_RUN_SOURCE_REPLAY_MAX_PATHS)
      throw new CheckRunUnavailable('check-run: authored return source path bound exceeded');
    const authored: [base: string, tip: string][] = [];
    for (let revision = sourceRevision, count = 0; revision !== base; count++) {
      const parent = singleParent(workspace, revision, sourceReplayGitEnv);
      if (
        !parent ||
        count === CHECK_RUN_SOURCE_REPLAY_MAX_COMMITS ||
        changedSourcePaths(workspace, parent, revision).some((path) => !paths.includes(path))
      )
        throw new CheckRunUnavailable('check-run: reviewed coverage omits part of the authored source history');
      authored.push([parent, revision]);
      revision = parent;
    }

    const successor = proof.sourceSuccessor;
    if (successor) {
      const predecessor = singleParent(workspace, successor, sourceReplayGitEnv);
      const predecessorBase = predecessor && singleParent(workspace, predecessor, sourceReplayGitEnv);
      if (
        !predecessor ||
        !predecessorBase ||
        singleParent(workspace, sourceRevision, sourceReplayGitEnv) !== base ||
        !history(predecessorBase, published) ||
        !sameCommitDiff(workspace, [base, sourceRevision], [predecessorBase, predecessor], true) ||
        changedSourcePaths(workspace, predecessor, successor).some((path) => !nonLocales.includes(path))
      )
        throw new CheckRunUnavailable(
          'check-run: selected source successor does not preserve the original authored paths',
        );
    }
    const changedLocales = locales.filter(
      (path) => !hasPublishedStagedPaths(workspace, sourceRevision, source, [path]),
    );
    const inheritedSchemas = schemas.filter(
      (path) => nonLocales.includes(path) && !hasPublishedStagedPaths(workspace, sourceRevision, source, [path]),
    );
    if (
      !hasPublishedStagedPaths(
        workspace,
        successor ?? sourceRevision,
        source,
        nonLocales.filter((path) => !inheritedSchemas.includes(path)),
      ) ||
      inheritedSchemas.some((path) => !matchesInheritedSchema(workspace, path, authored, source)) ||
      (changedLocales.length > 0 &&
        !sameCommitDiff(workspace, [base, sourceRevision], [sourceParent, source], true, changedLocales))
    )
      throw new CheckRunUnavailable('check-run: authored source differs from the reviewed published paths');
  }

  const generated = changedSourcePaths(workspace, source, proof.generatedCommit);
  const files = gitResult(
    workspace,
    [...sourceReplayTree, proof.generatedCommit, '--', ...declarations],
    sourceReplayGitEnv,
  );
  if (
    !generated.includes(historicalOpenApi) ||
    !generated.some((path) => path.startsWith(`${KERNEL_CLIENT_OUTPUT.root}/`)) ||
    (!decision.cancelledRunTranscriptSha256 &&
      !hasPublishedStagedPaths(workspace, source, proof.generatedCommit, schemas)) ||
    files.exitCode !== 0 ||
    files.stdout.toString('utf8').split('\0').filter(Boolean).length !== declarations.length
  )
    throw new CheckRunUnavailable('check-run: published generated coverage is missing its separately reviewed outputs');

  const assertFrozenIndex = () => {
    const working = frozenWorkingSourcePaths(snapshot, indexTree).filter((path) => !declarations.includes(path));
    if (working.length > 0)
      throw new CheckRunUnavailable('check-run: frozen workspace has changes outside its declared absent outputs');
  };
  if (git(workspace, ['rev-parse', `${sourceRevision}^{tree}`], sourceReplayGitEnv) !== indexTree)
    throw new CheckRunUnavailable('check-run: retired return source has a noncommitted registered index');
  if ((await inputFingerprint(workspace, workspaceFiles(workspace), record.returns)) !== sourceSha256)
    throw new CheckRunUnavailable(
      'check-run: frozen return source fingerprint differs from its declaration-bound record',
    );
  assertFrozenIndex();
  if (git(workspace, dev, sourceReplayGitEnv) !== published)
    throw new CheckRunUnavailable('check-run: origin/dev changed during the unproduced return proof');
}

async function assertHistoricalSnapshotSource(
  record: CheckRunInvocationRecord,
  decision: CheckRunHistoricalSnapshotRetirement,
) {
  const snapshot = record.snapshot!;
  const options = { allowMissingCandidate: decision.unproducedReturns !== undefined };
  assertExactSnapshotWorktree(record, options);
  const coverage = decision.sourceCoverage;
  if (
    coverage.kind === 'retained-owner-history' ||
    (coverage.kind === 'reviewed-equivalent' && decision.uploadTranscriptSha256 !== undefined)
  ) {
    const caller = readOutputTreeFile(snapshot.scratch, 'caller-return-state.json', 64 * 1024);
    const expected = {
      version: 1,
      root: record.candidateWorkspace,
      sourceHash: record.binding.sourceSha256,
      declarations: [],
      outputs: [],
    };
    if (
      !caller.equals(Buffer.from(JSON.stringify(expected))) ||
      readdirSync(snapshot.scratch).some((path) => path !== 'workspace' && path !== 'caller-return-state.json')
    )
      throw new CheckRunUnavailable(
        'check-run: original artifact-free caller state differs from the retained snapshot',
      );
    const working = frozenWorkingSourcePaths(snapshot, record.binding.indexTree);
    if (working.length > 0)
      throw new CheckRunUnavailable('check-run: reviewed legacy snapshot has changes outside its recorded index');
  }
  if (decision.unproducedReturns) await assertUnproducedReturnSnapshot(record, decision);
  else if (coverage.kind === 'retained-owner-history') await assertRetainedOwnerSnapshot(record, coverage);
  else await assertPublishedSnapshot(record, coverage);
  assertExactSnapshotWorktree(record, options);
  if (!decision.unpublishedGit && hasCheckGitPublicationJournals(snapshot.workspace))
    throw new CheckRunUnavailable('check-run: frozen workspace still owns Git publication journals');
}

/** Verify the same retirement predicates without writing invocation state or removing a snapshot. */
export async function verifyRegisteredHistoricalCheckRunSnapshot(
  decision: CheckRunHistoricalSnapshotRetirement,
  stateOptions: CheckRunStateOptions & { uploadTranscript?: Buffer; cancelledRunTranscript?: Buffer } = {},
): Promise<void> {
  const record = await getCheckRunStatus(decision.invocationId, stateOptions);
  const approved = verifyHistoricalSnapshotRetirement(record, decision, stateOptions);
  await assertHistoricalSnapshotSource(record, approved);
}

/** Apply one externally reviewed historical retirement through the original invocation fence. */
export async function retireRegisteredHistoricalCheckRunSnapshot(
  decision: CheckRunHistoricalSnapshotRetirement,
  stateOptions: CheckRunStateOptions & { uploadTranscript?: Buffer; cancelledRunTranscript?: Buffer } = {},
): Promise<CheckRunInvocationRecord> {
  return retireHistoricalCheckRunSnapshot(
    decision,
    async (record, approved, pin) => {
      const snapshot = record.snapshot!;
      if (record.historicalSnapshotRetirement && directoryIsAbsent(snapshot.scratch)) {
        const worktrees = git(dirname(dirname(snapshot.scratch)), ['worktree', 'list', '--porcelain', '-z']);
        if (worktrees.split('\0').includes(`worktree ${snapshot.workspace}`))
          throw new CheckRunUnavailable('check-run: retired snapshot still has a Git worktree registration');
        return;
      }
      await assertHistoricalSnapshotSource(record, approved);
      if (approved.unpublishedGit)
        await abandonUnpublishedCheckGit(
          snapshot.workspace,
          { ...approved.unpublishedGit, head: record.binding.sourceRevision, indexTree: record.binding.indexTree },
          pin,
        );
      await pin();
      cleanupWorktree(snapshot.workspace, snapshot.scratch);
      if (existsSync(snapshot.workspace) || existsSync(snapshot.scratch))
        throw new CheckRunUnavailable('check-run: historical snapshot removal was not verified');
    },
    stateOptions,
  );
}

function assertMissingWorkdirReturns(record: CheckRunInvocationRecord, retiredCaller = false): void {
  const { scratch, sourceSha256, workspace } = record.snapshot!;
  const callerState = readOutputTreeFile(scratch, 'caller-return-state.json', 64 * 1024).toString('utf8');
  const outputs = callerReturnState(
    { scratch, sourceHash: sourceSha256 },
    record.candidateWorkspace!,
    record.returns,
    record.physical!.run,
    callerState,
  );
  const staged = readdirSync(scratch).filter((path) => path !== 'workspace' && path !== 'caller-return-state.json');
  if (
    outputs.some(
      (entry) => entry.source || (!retiredCaller && (entry.fingerprint !== null || entry.content !== null)),
    ) ||
    record.returns.some((path) => existsSync(safeOutputTreePath(workspace, path))) ||
    staged.some(
      (path) =>
        !['returns', 'reconciled-returns'].includes(path) || readdirSync(safeOutputTreePath(scratch, path)).length > 0,
    )
  )
    throw new CheckRunUnavailable('check-run: original missing workdir returns have source or retained output custody');
}

/** Called under the original invocation fence after verifying terminal evidence. */
export async function retireReviewedSnapshot(record: CheckRunInvocationRecord, commits: string[], apply: boolean) {
  const { workspace, scratch } = record.snapshot!;
  const { sourceRevision, indexTree, sourceSha256 } = record.binding;
  const assertInactive = () => {
    assertExactSnapshotWorktree(record, { allowMissingCandidate: true });
    if (
      !directoryIsAbsent(record.candidateWorkspace!) ||
      gitResult(workspace, ['symbolic-ref', '-q', 'HEAD']).exitCode !== 1 ||
      hasCheckGitPublicationJournals(workspace)
    )
      throw new CheckRunUnavailable('check-run: expected a detached snapshot with a retired caller and no publication');
    assertMissingWorkdirReturns(record, true);
    if (!record.returns.length) {
      const receipt = readOutputTreeFile(scratch, 'caller-return-state.json', 64 * 1024);
      const expected = {
        version: 1,
        root: record.candidateWorkspace,
        sourceHash: sourceSha256,
        declarations: [],
        outputs: [],
      };
      if (!receipt.equals(Buffer.from(JSON.stringify(expected))))
        throw new CheckRunUnavailable('check-run: retired caller receipt differs from its original binding');
    }
    const ignored = sourceReplayPaths(workspace, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z']);
    if (ignored.some((path) => path !== `.temp/remote-check/receipts/${record.physical!.run}/physical-resources.json`))
      throw new CheckRunUnavailable('check-run: unreviewed ignored files remain in the snapshot');
  };
  assertInactive();
  const dev = ['rev-parse', '--verify', 'refs/remotes/origin/dev^{commit}'];
  const published = git(workspace, dev, sourceReplayGitEnv);
  if (
    git(workspace, ['rev-parse', `${sourceRevision}^{tree}`], sourceReplayGitEnv) !== indexTree ||
    [sourceRevision, ...commits].some(
      (commit) =>
        gitResult(workspace, ['merge-base', '--is-ancestor', commit, published], sourceReplayGitEnv).exitCode !== 0,
    )
  )
    throw new CheckRunUnavailable('check-run: source and coverage must be published with an unchanged index');
  const paths = () => [
    ...frozenWorkingSourcePaths(record.snapshot!, indexTree, true),
    ...sourceReplayPaths(workspace, ['ls-files', '--others', '--exclude-standard', '-z']),
  ];
  const working = paths();
  if (
    working.length > CHECK_RUN_SOURCE_REPLAY_MAX_PATHS ||
    working.some((path) => !commits.some((commit) => hasPublishedWorkingPaths(workspace, commit, [path])))
  )
    throw new CheckRunUnavailable('check-run: every working file needs exact published coverage');
  if (
    (await inputFingerprint(workspace, workspaceFiles(workspace), outputTreeInputExclusions(record.returns))) !==
      sourceSha256 ||
    !sameSourcePaths(paths(), working) ||
    git(workspace, dev, sourceReplayGitEnv) !== published
  )
    throw new CheckRunUnavailable('check-run: frozen inputs or publication changed during review');
  assertInactive();
  if (!apply) return;
  cleanupWorktree(workspace, scratch);
  if (existsSync(workspace) || existsSync(scratch))
    throw new CheckRunUnavailable('check-run: reviewed snapshot removal was not verified');
}

/** Inspect the local copy under its preparation and registration locks. Never infer a command outcome here. */
export async function reviewLocalSnapshotSource(
  repository: string,
  invocationId: string,
  record: CheckRunInvocationRecord | null,
) {
  const scratch = join(repository, '.temp', `check-run-${invocationId}`);
  const workspace = join(scratch, 'workspace');
  const snapshot = record?.snapshot;
  const head = git(workspace, ['rev-parse', '--verify', 'HEAD^{commit}'], sourceReplayGitEnv);
  const tree = git(workspace, ['rev-parse', `${head}^{tree}`], sourceReplayGitEnv);
  const dev = 'refs/remotes/origin/dev';
  const proveLocation = () => {
    if (record) {
      assertExactSnapshotWorktree(record, { allowMissingCandidate: true });
      if (
        !directoryIsAbsent(record.candidateWorkspace!) ||
        snapshot?.workspace !== workspace ||
        snapshot.scratch !== scratch ||
        record.binding.indexTree !== tree
      )
        throw new CheckRunUnavailable('check-run: local retirement requires the exact copy and a retired caller');
    }
    if (
      realpathSync(workspace) !== workspace ||
      git(repository, ['rev-parse', '--show-toplevel']) !== repository ||
      git(workspace, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !==
        git(repository, ['rev-parse', '--path-format=absolute', '--git-common-dir']) ||
      git(workspace, ['rev-parse', '--verify', 'HEAD^{commit}'], sourceReplayGitEnv) !== head ||
      gitResult(workspace, ['symbolic-ref', '-q', 'HEAD']).exitCode !== 1 ||
      gitResult(workspace, ['merge-base', '--is-ancestor', head, dev], sourceReplayGitEnv).exitCode !== 0 ||
      hasCheckGitPublicationJournals(workspace)
    )
      throw new CheckRunUnavailable('check-run: local copy must be detached, published and free of publication holds');
  };
  proveLocation();
  const originals = snapshot ?? { workspace, inputFiles: [] };
  if (
    !record &&
    gitResult(workspace, ['diff', '--quiet', '--no-ext-diff', '--no-textconv', '--'], sourceReplayGitEnv).exitCode !== 0
  )
    throw new CheckRunUnavailable(
      'check-run: an unregistered copy must have no working inputs beyond its published revision',
    );
  const changes = () =>
    [
      ...frozenWorkingSourcePaths(originals, tree, true),
      ...sourceReplayPaths(workspace, ['ls-files', '--others', '--exclude-standard', '-z']),
    ].sort();
  const working = changes();
  if (working.length > CHECK_RUN_SOURCE_REPLAY_MAX_PATHS || (!record && working.length))
    throw new CheckRunUnavailable('check-run: interrupted or oversized copy has unpublished working inputs');
  if (record && snapshot) {
    const receipt = readOutputTreeFile(scratch, 'caller-return-state.json', 64 * 1024).toString('utf8');
    const outputs = callerReturnState(
      { scratch, sourceHash: snapshot.sourceSha256 },
      record.candidateWorkspace!,
      record.returns,
      record.physical!.run,
      receipt,
    );
    if (
      (outputs.length === 0 &&
        receipt !==
          JSON.stringify({
            version: 1,
            root: record.candidateWorkspace,
            sourceHash: snapshot.sourceSha256,
            declarations: [],
            outputs: [],
          })) ||
      outputs.some((entry) => entry.source) ||
      working.some((path) => !snapshot.inputFiles.includes(path) || sensitivePath(path)) ||
      (await inputFingerprint(workspace, workspaceFiles(workspace), record.returns)) !== snapshot.sourceSha256
    )
      throw new CheckRunUnavailable('check-run: original caller, working inputs or frozen fingerprint changed');
  }
  const ignored = () =>
    sourceReplayPaths(workspace, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z']).sort();
  const transient = ignored();
  const assertCurrent = () => {
    proveLocation();
    if (!sameSourcePaths(changes(), working) || !sameSourcePaths(ignored(), transient))
      throw new CheckRunUnavailable('check-run: local files changed during retirement');
  };
  return {
    head,
    working,
    transient,
    assertCurrent,
    remove(lockFd: number) {
      proveLocation();
      removeRegisteredWorktree(workspace, scratch, lockFd);
    },
  };
}

/** Retire only the failed original snapshot after the caller explicitly abandons return recovery. */
export async function discardRegisteredCheckRunFailedSnapshot(
  invocationId: string,
  nonce: string,
  abandonReturns: boolean,
  stateOptions: CheckRunStateOptions & { publishedSource?: string } = {},
): Promise<CheckRunInvocationRecord> {
  const { publishedSource } = stateOptions;
  const initial = await getCheckRunStatus(invocationId, stateOptions);
  if (!initial.physical || !initial.native || !initial.finalCustody)
    throw new CheckRunUnavailable('check-run: failed snapshot has no original physical/native/final identity');
  return discardCheckRunFailedSnapshot(
    invocationId,
    nonce,
    {
      abandonReturns,
      bindingSha256: checkRunBindingHash(initial.binding),
      physical: initial.physical,
      native: initial.native,
      finalSha256: initial.finalCustody.originalFinalSha256,
      ...(publishedSource === undefined ? {} : { publishedSource }),
    },
    async (record) => {
      const snapshot = record.snapshot!;
      // Explicit abandonment removes the need for a return destination, while any existing candidate still has to match.
      assertExactSnapshotWorktree(record, { allowMissingCandidate: true });
      const before = [lstatSync(snapshot.scratch), lstatSync(snapshot.workspace)];
      if (publishedSource !== undefined) {
        assertMissingWorkdirReturns(record);
        await assertPublishedSnapshot(record, { kind: 'exact-publication', commit: publishedSource });
        assertMissingWorkdirReturns(record);
      } else if (
        (await inputFingerprint(
          snapshot.workspace,
          workspaceFiles(snapshot.workspace),
          outputTreeInputExclusions(record.returns),
        )) !== record.binding.sourceSha256
      )
        throw new CheckRunUnavailable('check-run: retained failed snapshot source identity changed');
      assertExactSnapshotWorktree(record, { allowMissingCandidate: true });
      const current = [lstatSync(snapshot.scratch), lstatSync(snapshot.workspace)];
      if (current.some((info, index) => info.dev !== before[index]!.dev || info.ino !== before[index]!.ino))
        throw new CheckRunUnavailable('check-run: retained failed snapshot directory ownership changed');
      cleanupWorktree(snapshot.workspace, snapshot.scratch);
      if (existsSync(snapshot.workspace) || existsSync(snapshot.scratch))
        throw new CheckRunUnavailable('check-run: failed snapshot removal was not verified');
    },
    stateOptions,
  );
}

/** Bounded, resumable inventory and release pass for check-run snapshots. */
export async function maintainCheckRunSnapshots(
  options: CheckRunSnapshotMaintenanceOptions = {},
): Promise<CheckRunSnapshotMaintenanceReport> {
  const apply = options.apply ?? false;
  const limit = options.limit ?? 32;
  const maxRemovals = options.maxRemovals ?? CHECK_RUN_MAINTENANCE_MAX_REMOVALS;
  const publishedReplayBase = options.publishedReplayBase;
  if (publishedReplayBase !== undefined && (limit !== 1 || !gitObjectId.test(publishedReplayBase)))
    throw new Error('check-run: --published-replay-base requires --limit 1 and a full commit ID');
  if (!Number.isSafeInteger(maxRemovals) || maxRemovals < 0 || maxRemovals > CHECK_RUN_MAINTENANCE_MAX_REMOVALS)
    throw new Error(`check-run: maintenance removals must be between 0 and ${CHECK_RUN_MAINTENANCE_MAX_REMOVALS}`);
  const pressureSource = options.readIoPressure ?? readCheckRunIoPressure;
  const initialPressure = pressureSource();
  const pressurePaused = initialPressure !== null && initialPressure > CHECK_RUN_MAINTENANCE_IO_PRESSURE_LIMIT;
  const page = listCheckRunInvocationIds({
    ...(options.stateDirectory ? { stateDirectory: options.stateDirectory } : {}),
    after: options.cursor ?? null,
    limit,
  });
  const report: CheckRunSnapshotMaintenanceReport = {
    schema: 1,
    apply,
    cursor: {
      input: page.after,
      output: pressurePaused ? page.after : page.nextCursor,
      hasMore: pressurePaused ? null : page.hasMore,
    },
    accounting: {
      directoryEntriesListed: page.directoryEntriesListed,
      recordsSelected: pressurePaused ? 0 : page.ids.length,
      recordsChecked: 0,
      ready: 0,
      removed: 0,
    },
    ioPressure: { avg10: initialPressure, limit: CHECK_RUN_MAINTENANCE_IO_PRESSURE_LIMIT, paused: pressurePaused },
    items: [],
  };
  if (pressurePaused) return report;

  let removalsPaused = false;
  let resumeBefore: string | null | undefined;
  for (const [pageIndex, invocationId] of page.ids.entries()) {
    let record: CheckRunInvocationRecord;
    try {
      record = await getCheckRunStatus(invocationId, options);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && !(error instanceof Error && error.message.startsWith('check-run-settlement:')))
        throw error;
      report.accounting.recordsChecked++;
      report.items.push({
        invocationId,
        disposition: code === 'ENOENT' ? 'missing' : 'retained',
        reason:
          code === 'ENOENT' ? 'invocation record disappeared during this page' : (error as Error).message.slice(0, 512),
        nextObservation: 'restore or validate this exact invocation record before any cleanup',
      });
      continue;
    }
    report.accounting.recordsChecked++;
    if (record.invocationId !== invocationId) {
      report.items.push({
        invocationId,
        phase: record.phase,
        disposition: 'retained',
        reason: 'record contents identify a different invocation than its filename',
        nextObservation: 'repair the record identity under its original check-custody lock',
      });
      continue;
    }
    const common = {
      invocationId,
      phase: record.phase,
      ...(record.snapshot ? { snapshotWorkspace: record.snapshot.workspace } : {}),
    };
    const releaseKind = checkRunSnapshotReleaseKind(record);
    if (!releaseKind) {
      if (record.snapshotCustody === 'removed') {
        report.items.push({
          ...common,
          disposition: 'already-released',
          reason: 'durable record already marks this snapshot removed',
          nextObservation: 'none',
        });
      } else {
        const hold = snapshotRemovalHold(record);
        report.items.push({ ...common, disposition: 'retained', ...hold });
      }
      continue;
    }
    if (publishedReplayBase !== undefined && releaseKind !== 'cancelled-before-command') {
      report.items.push({
        ...common,
        disposition: 'retained',
        releaseKind,
        reason: 'published source replay requires a verified cancelled-before-command record',
        nextObservation: 'inspect this record without the published replay option',
      });
      continue;
    }
    if (!apply) {
      if (publishedReplayBase !== undefined) {
        try {
          assertExactSnapshotWorktree(record);
          await assertPublishedSourceReplay(record, publishedReplayBase);
        } catch (error) {
          report.items.push({
            ...common,
            disposition: 'retained',
            releaseKind,
            reason: error instanceof Error ? error.message.slice(0, 512) : String(error).slice(0, 512),
            nextObservation: 'recheck the supplied published replay and frozen source',
          });
          continue;
        }
      }
      report.accounting.ready++;
      report.items.push({
        ...common,
        disposition: 'ready',
        releaseKind,
        reason: {
          'cancelled-before-start':
            'durable cancellation phase and absent physical identity prove the command never launched',
          'cancelled-before-command':
            'the original controller reported cancellation before command launch and verified remote cleanup is recorded',
          'successful-delivered-no-artifacts':
            'successful final delivery, empty returns, verified remote cleanup, reaped transport, and verified source permit release',
        }[releaseKind],
        nextObservation: 'apply this exact snapshot through the bounded Git worktree cleanup pass',
      });
      continue;
    }
    if (report.accounting.removed >= maxRemovals || removalsPaused) {
      resumeBefore ??= pageIndex === 0 ? page.after : page.ids[pageIndex - 1]!;
      report.accounting.ready++;
      report.items.push({
        ...common,
        disposition: 'ready',
        releaseKind,
        reason: removalsPaused
          ? 'measured I/O pressure rose above the maintenance threshold'
          : 'per-pass removal bound reached',
        nextObservation: 'resume with this page cursor when cleanup capacity is available',
      });
      continue;
    }
    const currentPressure = pressureSource();
    report.ioPressure.avg10 = currentPressure;
    if (currentPressure !== null && currentPressure > CHECK_RUN_MAINTENANCE_IO_PRESSURE_LIMIT) {
      report.ioPressure.paused = true;
      removalsPaused = true;
      resumeBefore ??= pageIndex === 0 ? page.after : page.ids[pageIndex - 1]!;
      report.accounting.ready++;
      report.items.push({
        ...common,
        disposition: 'ready',
        releaseKind,
        reason: 'measured I/O pressure rose above the maintenance threshold',
        nextObservation: 'resume this page after measured I/O pressure falls to the threshold or below',
      });
      continue;
    }
    try {
      await releaseCheckRunSnapshot(
        invocationId,
        record.nonce,
        releaseKind,
        async (current) => {
          const snapshot = current.snapshot;
          const candidateWorkspace = current.candidateWorkspace;
          if (!snapshot || !candidateWorkspace)
            throw new CheckRunUnavailable('check-run: releasable snapshot identity disappeared');
          assertExactSnapshotWorktree(current);
          if (releaseKind === 'cancelled-before-command') {
            if (publishedReplayBase === undefined) await assertPublishedSnapshot(current);
            else await assertPublishedSourceReplay(current, publishedReplayBase);
            assertExactSnapshotWorktree(current);
          }
          cleanupWorktree(snapshot.workspace, snapshot.scratch);
          if (existsSync(snapshot.workspace) || existsSync(snapshot.scratch))
            throw new CheckRunUnavailable('check-run: maintenance worktree removal was not verified');
        },
        options,
      );
      report.accounting.removed++;
      report.items.push({
        ...common,
        disposition: 'removed',
        releaseKind,
        reason: 'exact Git worktree cleanup completed and durable snapshot custody was updated',
        nextObservation: 'none',
      });
    } catch (error) {
      report.items.push({
        ...common,
        disposition: 'retained',
        releaseKind,
        reason: error instanceof Error ? error.message.slice(0, 512) : String(error).slice(0, 512),
        nextObservation: 'recheck this exact worktree and record after the reported cleanup condition is repaired',
      });
    }
  }
  if (resumeBefore !== undefined) report.cursor = { input: page.after, output: resumeBefore, hasMore: true };
  return report;
}

type ReturnedOutputResult = {
  missing: string[];
  rejected: string[];
  entries: Array<{ path: string; size: number; sha256: string; kind: 'file' | 'directory' }>;
};

function callerReturnState(
  snapshot: Pick<CandidateSnapshot, 'scratch' | 'sourceHash'>,
  root: string,
  declarations: readonly string[],
  physicalRunId: string,
  unpublishedState?: string,
): ArtifactPublicationState[] {
  if (!declarations.length) return [];
  const bytes = readOutputTreeFile(snapshot.scratch, 'caller-return-state.json', 64 * 1024);
  const value = JSON.parse(bytes.toString('utf8'));
  const paths = hasOutputTreeReturn(declarations)
    ? [...new Set([...declarations, KERNEL_CLIENT_OUTPUT.root])]
    : [...declarations];
  const outputs = value.published?.physicalRunId === physicalRunId ? value.published.outputs : value.outputs;
  if (
    value.version !== 1 ||
    (unpublishedState !== undefined &&
      (!bytes.equals(Buffer.from(unpublishedState)) || value.published !== undefined)) ||
    value.root !== root ||
    value.sourceHash !== snapshot.sourceHash ||
    JSON.stringify(value.declarations) !== JSON.stringify(declarations) ||
    !Array.isArray(value.outputs) ||
    !Array.isArray(outputs) ||
    JSON.stringify(outputs.map((entry: ArtifactPublicationState) => entry.path)) !== JSON.stringify(paths) ||
    outputs.some(
      (entry: ArtifactPublicationState) =>
        typeof entry.source !== 'boolean' ||
        ![entry.fingerprint, entry.content].every(
          (digest) => digest === null || (typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest)),
        ),
    )
  )
    throw new CheckRunUnavailable('check-run: caller return custody is missing or mismatched');
  return outputs;
}

function checkpointCallerReturns(
  snapshot: Pick<CandidateSnapshot, 'scratch' | 'sourceHash'>,
  root: string,
  declarations: readonly string[],
  physicalRunId: string,
  outputs: readonly ArtifactPublicationState[],
): void {
  if (!declarations.length) return;
  callerReturnState(snapshot, root, declarations, physicalRunId);
  const file = join(snapshot.scratch, 'caller-return-state.json');
  const value = JSON.parse(
    readOutputTreeFile(snapshot.scratch, 'caller-return-state.json', 64 * 1024).toString('utf8'),
  );
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ ...value, published: { physicalRunId, outputs } }), {
      mode: 0o600,
      flag: 'wx',
    });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

async function copyReturnedOutputs(
  sourceRoot: string,
  destinationRoot: string,
  stageRoot: string,
  physicalRunId: string,
  returns: readonly string[],
  publication: {
    expected: readonly ArtifactPublicationState[];
    validateSource: () => Promise<void>;
    checkpoint: (outputs: readonly ArtifactPublicationState[]) => void;
  },
  authenticated?: {
    manifest: RemoteReturnManifest;
    terminal: OutputTreeBinding & { exitCode: number };
  },
): Promise<ReturnedOutputResult> {
  const result: ReturnedOutputResult = { missing: [], rejected: [], entries: [] };
  if (returns.length === 0) return result;
  if (authenticated && authenticated.manifest.status !== 'complete')
    throw new CheckRunUnavailable(`check-run: remote return catalogue is ${authenticated.manifest.status}`);
  mkdirSync(stageRoot, { recursive: true, mode: 0o700 });
  let totalFiles = 0;
  let totalBytes = 0;
  let examinedEntries = 0;
  const staged: string[] = [];
  const stagedEntries: ReturnedOutputResult['entries'] = [];

  const copyTree = async (source: string, stagePath: string): Promise<void> => {
    artifactRelativePath(stagePath);
    examinedEntries += 1;
    if (examinedEntries > CHECK_ARTIFACTS_MAX_FILES * 1024)
      throw new Error('returned output exceeds the traversal bound');
    safeOutputTreePath(sourceRoot, stagePath);
    const stats = lstatSync(source);
    if (sensitivePath(stagePath)) throw new Error('credential or host-local data in returned output');
    if (stats.isSymbolicLink()) throw new Error('symlink in returned output');
    const destination = ensureSafeParent(stageRoot, stagePath);
    if (stats.isDirectory()) {
      mkdirSync(destination, { recursive: true, mode: stats.mode & 0o777 });
      const children = readdirSync(source).sort();
      if (children.length === 0) {
        stagedEntries.push({
          path: stagePath,
          size: 0,
          sha256: EMPTY_DIRECTORY_DIGEST,
          kind: 'directory',
        });
      }
      for (const child of children) await copyTree(join(source, child), `${stagePath}/${child}`);
      return;
    }
    if (!stats.isFile() || stats.nlink !== 1) throw new Error('special or hard-linked file in returned output');
    if (hasPrivateKeyMaterial(source)) throw new Error('private key material in returned output');
    totalFiles += 1;
    totalBytes += stats.size;
    if (totalFiles > CHECK_ARTIFACTS_MAX_FILES || totalBytes > CHECK_ARTIFACTS_MAX_BYTES)
      throw new Error('returned output exceeds the file-count or byte bound');
    const before = await hashFile(source);
    copyFileSync(source, destination);
    chmodSync(destination, stats.mode & 0o777);
    if (before !== (await hashFile(source)) || before !== (await hashFile(destination)))
      throw new Error(`returned output changed while copying: ${stagePath}`);
    stagedEntries.push({ path: stagePath, size: stats.size, sha256: before, kind: 'file' });
  };

  for (const path of returns) {
    const source = resolve(sourceRoot, path);
    try {
      lstatSync(source);
      await copyTree(source, path);
      staged.push(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') result.missing.push(path);
      else result.rejected.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (result.missing.length || result.rejected.length) {
    for (const path of result.missing) process.stderr.write(`check-run: declared output missing: ${path}\n`);
    for (const path of result.rejected) process.stderr.write(`check-run: declared output rejected: ${path}\n`);
    return result;
  }
  const hasTree =
    returns.includes(KERNEL_CLIENT_OUTPUT.transport) ||
    outputTreeTransportCandidates(stageRoot, { status: 'complete', entries: stagedEntries }, returns).length > 0;
  if (hasTree && !authenticated)
    throw new CheckRunUnavailable('check-run: tree receiving requires authenticated terminal custody');
  await publication.validateSource();
  if (authenticated) {
    const order = (items: RemoteReturnManifest['entries']) =>
      items
        .map(({ path, size, sha256, kind }) => ({ path, size, sha256, kind }))
        .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
    if (JSON.stringify(order(authenticated.manifest.entries)) !== JSON.stringify(order(stagedEntries)))
      throw new CheckRunUnavailable('check-run: entire returned catalogue differs from physical custody');
  }
  publishArtifactReturns(
    destinationRoot,
    stageRoot,
    staged,
    publication.expected,
    () => {
      if (hasTree && authenticated) {
        assertArtifactPublicationState(
          destinationRoot,
          publication.expected.filter(({ path }) => !returns.includes(path)),
        );
        receiveOutputTrees(stageRoot, destinationRoot, authenticated.manifest, authenticated.terminal, returns);
        return captureArtifactPublicationState(destinationRoot, returns).filter(({ path }) => !returns.includes(path));
      }
    },
    publication.checkpoint,
  );
  result.entries = stagedEntries;
  for (const path of staged) {
    process.stderr.write(`check-run: returned physical=${physicalRunId} path=${JSON.stringify(path)}\n`);
  }
  for (const path of result.missing) process.stderr.write(`check-run: declared output missing: ${path}\n`);
  for (const path of result.rejected) process.stderr.write(`check-run: declared output rejected: ${path}\n`);
  return result;
}

function resolveEnvironmentFileSettings(
  values: Record<string, string>,
  sourceWorkspace: string,
  targetWorkspace: string,
  cwd: string,
): Record<string, string> {
  return relocateEnvironment(values, sourceWorkspace, targetWorkspace, cwd);
}

function identifyTransportChild(pid: number): CheckRunTransportChildIdentity | null {
  if (process.platform !== 'linux' || !Number.isSafeInteger(pid) || pid < 1 || pid === process.pid) return null;
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = stat
      .slice(stat.lastIndexOf(')') + 1)
      .trim()
      .split(/\s+/);
    const bootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    const start = fields[19];
    if (!start || !/^\d+$/.test(start)) return null;
    return { pid, bootId, start };
  } catch {
    return null;
  }
}

function waitForTransportChildExit(child: ReturnType<typeof Bun.spawn>, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(false), timeoutMs);
    void child.exited.then(
      () => {
        clearTimeout(timeout);
        resolve(true);
      },
      () => {
        clearTimeout(timeout);
        resolve(false);
      },
    );
  });
}

async function stopUnretainedTransportChild(child: ReturnType<typeof Bun.spawn>): Promise<void> {
  try {
    child.kill('SIGTERM');
  } catch {
    // It may have exited while its identity was being persisted.
  }
  if (await waitForTransportChildExit(child, 15_000)) return;
  try {
    child.kill('SIGKILL');
  } catch {
    // Preserve the original custody error; the invocation remains unknown.
  }
  await waitForTransportChildExit(child, 5_000);
}

async function trustedProducerClosureHash(trustedRoot: string): Promise<string> {
  const pending = [
    resolve(import.meta.path),
    join(trustedRoot, 'scripts/check-run-settlement.ts'),
    join(trustedRoot, 'scripts/remote-check.ts'),
  ];
  const files = new Map<string, Buffer>();
  const importPattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g;
  while (pending.length) {
    const absolute = resolve(pending.pop()!);
    if (files.has(absolute)) continue;
    const rel = relative(trustedRoot, absolute);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
      throw new CheckRunUnavailable('check-run: trusted producer closure escapes its root');
    const stats = lstatSync(absolute);
    if (!stats.isFile() || stats.isSymbolicLink() || stats.size > 2 * 1024 * 1024)
      throw new CheckRunUnavailable(`check-run: trusted producer source is not a bounded regular file: ${rel}`);
    const bytes = readFileSync(absolute);
    files.set(absolute, bytes);
    if (files.size > 64) throw new CheckRunUnavailable('check-run: trusted producer closure exceeds its module bound');
    const source = bytes.toString('utf8');
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[2]!;
      if (!specifier.startsWith('.')) continue;
      const target = resolve(dirname(absolute), specifier);
      const candidates = /\.[cm]?[jt]sx?$/.test(target)
        ? [target]
        : [target, ...['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].map((extension) => `${target}${extension}`)];
      const selected = candidates.find((candidate) => {
        try {
          const candidateStat = lstatSync(candidate);
          return candidateStat.isFile() && !candidateStat.isSymbolicLink();
        } catch {
          return false;
        }
      });
      if (!selected) throw new CheckRunUnavailable(`check-run: trusted producer import is unavailable: ${specifier}`);
      pending.push(selected);
    }
  }
  let totalBytes = 0;
  const hash = createHash('sha256');
  for (const [absolute, bytes] of [...files.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    totalBytes += bytes.byteLength;
    if (totalBytes > 16 * 1024 * 1024)
      throw new CheckRunUnavailable('check-run: trusted producer closure exceeds its byte bound');
    hash.update(relative(trustedRoot, absolute).split(sep).join('/'));
    hash.update('\0');
    hash.update(createHash('sha256').update(bytes).digest('hex'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function finalPreparedInputs(evidence: RemotePreparedInputsEvidence | null): CheckRunPreparedInputs {
  if (!evidence)
    return { status: 'unavailable', sourceSha256: null, manifestSha256: null, fileCount: 0, totalBytes: 0 };
  return {
    status: 'verified',
    sourceSha256: evidence.sourceSha256,
    manifestSha256: evidence.manifestSha256,
    fileCount: evidence.fileCount,
    totalBytes: evidence.totalBytes,
  };
}

function finalReturns(
  manifest: RemoteReturnManifest | undefined,
  declarationsSha256: string,
  local: ReturnedOutputResult | undefined,
  declarations: readonly string[],
): CheckRunReturnDisposition {
  if (declarations.length === 0) return { status: 'empty', declarationsSha256, entries: [], missing: [], failures: [] };
  if (!manifest || manifest.status === 'unknown')
    return {
      status: 'unknown',
      declarationsSha256,
      entries: [],
      missing: [],
      failures: manifest?.failures ?? ['remote return manifest is unavailable'],
    };
  const entries = manifest.entries.map(({ path, size, sha256 }) => ({ path, size, sha256 }));
  const missing = [...new Set([...(manifest.missing ?? []), ...(local?.missing ?? [])])].sort();
  const failures = [...manifest.failures, ...(local?.rejected ?? [])];
  const expected = [...manifest.entries]
    .map(({ path, size, sha256, kind }) => ({ path, size, sha256, kind }))
    .sort((left, right) => left.path.localeCompare(right.path));
  const restored = [...(local?.entries ?? [])].sort((left, right) => left.path.localeCompare(right.path));
  if (manifest.status === 'failed') failures.push('remote return inventory or copy failed');
  if (manifest.status === 'missing' && missing.length === 0) missing.push(...declarations);
  if (manifest.status !== 'complete' || !local || JSON.stringify(expected) !== JSON.stringify(restored)) {
    if (manifest.status === 'complete' && !missing.length && !failures.length)
      failures.push(
        local
          ? 'locally restored returns differ from the authenticated remote manifest'
          : 'local return publication did not complete',
      );
    return {
      status: missing.length ? 'missing' : failures.length ? 'failed' : 'unknown',
      declarationsSha256,
      entries,
      missing,
      failures,
    };
  }
  return { status: 'restored', declarationsSha256, entries, missing, failures };
}

function finalCleanup(
  remote: RemoteCheckSettlement | undefined,
  source: CheckRunCleanupDisposition['source'],
  localWorktree: CheckRunCleanupDisposition['localWorktree'],
  failures: string[],
  prepared: CheckRunPreparedInputs,
  returns: CheckRunReturnDisposition,
): CheckRunCleanupDisposition {
  const remoteStatus: CheckRunCleanupDisposition['remote'] = remoteCleanupIsVerified(remote)
    ? 'verified'
    : remote?.cleanup.status === 'verified' && remote.cleanup.failures.length > 0
      ? 'failed'
      : 'unknown';
  const child = remote?.transportChildReaped ? 'reaped' : 'unknown';
  const complete =
    remoteStatus === 'verified' &&
    child === 'reaped' &&
    source === 'verified' &&
    localWorktree === 'removed' &&
    prepared.status === 'verified' &&
    (returns.status === 'empty' || returns.status === 'restored') &&
    failures.length === 0;
  return {
    disposition: complete ? 'settled' : 'unknown',
    remote: remoteStatus,
    transportChild: child,
    source,
    localWorktree,
    failures: [...new Set([...failures, ...(remote?.cleanup.failures ?? [])])].slice(0, 64),
  };
}

function remoteCleanupIsVerified(remote: RemoteCheckSettlement | undefined): boolean {
  return Boolean(
    remote &&
    remote.cleanup.schema === 1 &&
    remote.cleanup.status === 'verified' &&
    remote.cleanup.host === remote.host &&
    remote.cleanup.run === remote.run &&
    remote.cleanup.supervisorStopped === true &&
    remote.cleanup.commandGroupTerminal === true &&
    remote.cleanup.containersRemoved === true &&
    remote.cleanup.runDirectoryRemoved === true &&
    remote.cleanup.failures.length === 0,
  );
}

/** Preserve a bound remote cleanup result even when pre-command failure left no native receipt. */
export function reconcileCheckRunPhysicalCleanup(
  physical: { host: string; run: string },
  record: CheckRunInvocationRecord,
  remote: RemoteCheckSettlement,
  transportIdentity: CheckRunTransportIdentityState,
): CheckRunReconciliation {
  if (remote.host !== physical.host || remote.run !== physical.run || !remoteCleanupIsVerified(remote))
    return {
      disposition: 'unknown',
      reason: 'original physical cleanup is incomplete or mismatched; no replacement was started',
      transportIdentity,
    };
  return {
    disposition: 'physical-cleanup',
    observation: {
      schema: 1,
      invocationId: record.invocationId,
      nonce: record.nonce,
      binding: record.binding,
      physical,
      remote: remote.cleanup,
      reconciliationTransportChildReaped: remote.transportChildReaped,
      transportIdentity,
      transportChildReaped: remote.transportChildReaped && transportIdentity === 'gone-or-replaced',
    },
  };
}

type PreparedCheckRunState = {
  schema: 1;
  args: CheckRunArguments;
  candidateRoot: string;
  hostsFile: string;
  hosts: Host[];
  cwd: string;
  returns: string[];
  sourceRevision: string;
  originalEnvironment: Record<string, string>;
  overlay: Record<string, string>;
  requestedPriority: 'landing' | 'critical' | null;
  frozenArgs: string[];
  preparation: NonNullable<RemoteCheck['prepare']>;
  sourceManifest: CandidateSourceManifest;
  snapshot: CandidateSnapshot;
  binding: CheckRunInvocationBinding;
};

type PreparedFinalRun = PreparedCheckRunState & {
  receiptChannel?: ReturnType<typeof parseReceiptChannel>;
};

async function prepareFinalRun(
  args: CheckRunArguments,
  processEnvironment: NodeJS.ProcessEnv,
  trustedRoot: string,
  includeReceiptChannel: boolean,
  signal: AbortSignal | undefined,
  snapshotAllocation?: SnapshotAllocation,
): Promise<PreparedFinalRun> {
  const candidateRoot = absoluteDirectory(args.workspace, '--workspace');
  if (realpathSync(candidateRoot) === realpathSync(trustedRoot))
    throw new CheckRunUnavailable('check-run: trusted driver root and candidate workspace must be separate');
  if (!isAbsolute(args.hosts)) throw new Error('--hosts must name an absolute JSON file');
  const hostsFile = resolve(args.hosts);
  const hostsStats = lstatSync(hostsFile);
  if (!hostsStats.isFile() || hostsStats.isSymbolicLink())
    throw new Error('--hosts must name an existing absolute regular file');
  const hostsInside = relative(candidateRoot, hostsFile);
  if (hostsInside === '' || (!hostsInside.startsWith(`..${sep}`) && hostsInside !== '..' && !isAbsolute(hostsInside)))
    throw new CheckRunUnavailable('--hosts must be outside the candidate workspace');
  const hosts: Host[] = performanceHosts(readHosts(hostsFile));
  if (hosts.length === 0) throw new CheckRunUnavailable('--hosts contains no performance-approved host');
  const cwd = candidateDirectory(candidateRoot, args.cwd, '--cwd');
  const returns = validateNonOverlappingReturns(
    args.returns.map((path) => workspaceRelative(candidateRoot, path, '--returns')),
  );
  if (
    args.command.length === 0 ||
    args.command.length > 1024 ||
    args.command.some((argument) => argument.length > 4096) ||
    Buffer.byteLength(JSON.stringify(args.command)) > 16 * 1024
  )
    throw new Error('check-run: original argv exceeds its argument bounds');
  if (!environmentCommandIsSafe(args.command))
    throw new CheckRunUnavailable('check-run: original env prefix changes remote runtime or placement authority');
  const sourceRevision = args.sourceRevision;
  const originalEnvironment = readEnvironmentFile(args.envFile, candidateRoot);
  const frozenArgs = [...args.command];
  const receiptChannel = includeReceiptChannel ? parseReceiptChannel(processEnvironment) : undefined;
  if (receiptChannel && !receiptChannel.invocationId)
    throw new Error('check-run: final settlement channel requires a caller-established invocation id');
  const requestedPriority = processEnvironment.REMOTE_CHECK_PRIORITY;
  if (requestedPriority !== undefined && requestedPriority !== 'landing' && requestedPriority !== 'critical')
    throw new CheckRunUnavailable('check-run: invalid REMOTE_CHECK_PRIORITY');
  const snapshot = await prepareCandidateSnapshot(
    candidateRoot,
    sourceRevision,
    join(trustedRoot, '.temp'),
    returns,
    snapshotAllocation,
    signal,
  );
  try {
    const overlay = resolveEnvironmentFileSettings(originalEnvironment, candidateRoot, snapshot.workspace, cwd);
    const preparation = preparationCommands(snapshot.workspace, cwd, frozenArgs, overlay);
    repositoryBun(snapshot.workspace, candidateRoot);
    const sourceManifest = await buildCandidateSourceManifest(snapshot, returns, signal);
    const hostConfigurationHash = await hashFile(hostsFile);
    const producerClosureSha256 = await trustedProducerClosureHash(trustedRoot);
    const semanticEnvironmentSha256 = createHash('sha256')
      .update(
        JSON.stringify({
          values: Object.entries(originalEnvironment).sort(([left], [right]) => left.localeCompare(right)),
          priority: requestedPriority ?? null,
        }),
      )
      .digest('hex');
    const relocatedEnvironmentSha256 = createHash('sha256')
      .update(
        JSON.stringify({
          values: Object.entries(overlay).sort(([left], [right]) => left.localeCompare(right)),
          priority: requestedPriority ?? null,
        }),
      )
      .digest('hex');
    const binding: CheckRunInvocationBinding = {
      sourceRevision,
      indexTree: snapshot.indexTree,
      sourceSha256: snapshot.sourceHash,
      argvSha256: createHash('sha256').update(JSON.stringify(frozenArgs)).digest('hex'),
      cwd,
      semanticEnvironmentSha256,
      relocatedEnvironmentSha256,
      producerClosureSha256,
      hostsSha256: hostConfigurationHash,
      preparationCommandsSha256: createHash('sha256').update(JSON.stringify(preparation)).digest('hex'),
      returnsSha256: createHash('sha256').update(JSON.stringify(returns)).digest('hex'),
    };
    return {
      schema: 1,
      args: { ...args, hosts: hostsFile, workspace: candidateRoot, returns: [...args.returns], command: frozenArgs },
      candidateRoot,
      hostsFile,
      hosts,
      cwd,
      returns,
      sourceRevision,
      originalEnvironment,
      overlay,
      requestedPriority: requestedPriority ?? null,
      frozenArgs,
      preparation,
      sourceManifest,
      snapshot,
      binding,
      ...(receiptChannel === undefined ? {} : { receiptChannel }),
    };
  } catch (error) {
    try {
      cleanupWorktree(snapshot.workspace, snapshot.scratch, snapshotAllocation?.lockFd);
    } catch (cleanupError) {
      process.stderr.write(
        `check-run: prepared snapshot cleanup failed; retaining workspace=${snapshot.workspace} source-sha256=${snapshot.sourceHash}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}\n`,
      );
    }
    throw error;
  }
}

async function runCheckLegacy(
  args: CheckRunArguments,
  dependencies: CheckRunDependencies = {},
  signal = new AbortController().signal,
  processEnvironment: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const trustedRoot = resolve(import.meta.dir, '..');
  const candidateRoot = absoluteDirectory(args.workspace, '--workspace');
  if (realpathSync(candidateRoot) === realpathSync(trustedRoot))
    throw new CheckRunUnavailable('check-run: trusted driver root and candidate workspace must be separate');
  if (!isAbsolute(args.hosts)) throw new Error('--hosts must name an absolute JSON file');
  const hostsFile = resolve(args.hosts);
  if (!existsSync(hostsFile) || !lstatSync(hostsFile).isFile())
    throw new Error('--hosts must name an existing absolute JSON file');
  const hostsInside = relative(candidateRoot, hostsFile);
  if (hostsInside === '' || (!hostsInside.startsWith(`..${sep}`) && hostsInside !== '..' && !isAbsolute(hostsInside)))
    throw new CheckRunUnavailable('--hosts must be outside the candidate workspace');
  const hosts: Host[] = performanceHosts(readHosts(hostsFile));
  if (hosts.length === 0) throw new CheckRunUnavailable('--hosts contains no performance-approved host');
  const cwd = candidateDirectory(candidateRoot, args.cwd, '--cwd');
  const returns = validateNonOverlappingReturns(
    args.returns.map((path) => workspaceRelative(candidateRoot, path, '--returns')),
  );
  if (
    args.command.length === 0 ||
    args.command.length > 1024 ||
    args.command.some((argument) => argument.length > 4096)
  )
    throw new Error('check-run: original argv exceeds its argument bounds');
  if (new TextEncoder().encode(JSON.stringify(args.command)).byteLength > 16 * 1024)
    throw new Error('check-run: original argv exceeds its encoded size bound');
  if (!environmentCommandIsSafe(args.command))
    throw new CheckRunUnavailable('check-run: original env prefix changes remote runtime or placement authority');
  const sourceRevision = args.sourceRevision;
  const originalEnvironment = readEnvironmentFile(args.envFile, candidateRoot);
  const frozenArgs = [...args.command];
  const cancellation: ExecutionCancellation | undefined = executionCancellationFromEnvironment(processEnvironment);
  const receiptChannel = parseReceiptChannel(processEnvironment);
  const requestedPriority = processEnvironment.REMOTE_CHECK_PRIORITY;
  if (requestedPriority !== undefined && requestedPriority !== 'landing' && requestedPriority !== 'critical')
    throw new CheckRunUnavailable('check-run: invalid REMOTE_CHECK_PRIORITY');
  if (signal.aborted) return 130;
  const snapshot = await prepareCandidateSnapshot(
    candidateRoot,
    sourceRevision,
    join(trustedRoot, '.temp'),
    returns,
    undefined,
    signal,
  );
  const receiptNonce = receiptChannel?.nonce;
  const writeReceipt = dependencies.receiptWriter ?? receiptChannel?.write;
  let receivedReceipt: RemotePhysicalRunReceipt | undefined;
  let legacySettlement: RemoteCheckSettlement | undefined;
  let receiptForwardFailure: unknown;
  let outcome = REMOTE_TRANSPORT_FAILURE;
  let runFailure: unknown;
  let cleanupFailure: unknown;
  let returnFailure: unknown;
  let transportStarted = false;
  let terminalConfirmed = false;
  try {
    const overlay = resolveEnvironmentFileSettings(originalEnvironment, candidateRoot, snapshot.workspace, cwd);
    const preparation = preparationCommands(snapshot.workspace, cwd, frozenArgs, overlay);
    const runtime = repositoryBun(snapshot.workspace, candidateRoot);
    const producerSourceHash = await hashFile(resolve(import.meta.path));
    const hostConfigurationHash = await hashFile(hostsFile);
    const preparationHash = createHash('sha256')
      .update(JSON.stringify(preparation ?? []))
      .digest('hex');
    const sourceEnvironmentHash = createHash('sha256')
      .update(JSON.stringify(Object.entries(originalEnvironment).sort(([left], [right]) => left.localeCompare(right))))
      .digest('hex');
    const environmentIdentity = {
      values: Object.entries(overlay).sort(([left], [right]) => left.localeCompare(right)),
      priority: requestedPriority ?? null,
    };
    const environmentHash = createHash('sha256').update(JSON.stringify(environmentIdentity)).digest('hex');
    const commandHash = createHash('sha256').update(JSON.stringify(frozenArgs)).digest('hex');
    process.stderr.write(
      `check-run: placement identity ${JSON.stringify({
        producerSha256: producerSourceHash,
        sourceRevision,
        sourceSha256: snapshot.sourceHash,
        cwd,
        hostsSha256: hostConfigurationHash,
        preparationSha256: preparationHash,
        sourceEnvironmentSha256: sourceEnvironmentHash,
        environmentSha256: environmentHash,
        commandSha256: commandHash,
        priority: requestedPriority ?? null,
      })}\n`,
    );
    const remoteOptions: RemoteCheck = {
      hosts,
      allowedHosts: hosts.map(({ name }) => name),
      hostsFile,
      workspace: snapshot.workspace,
      cwd,
      command: ['env', ...Object.entries(overlay).map(([name, value]) => `${name}=${value}`), ...frozenArgs],
      returns,
      runtimeProducer: candidateRoot,
      runtime,
      reuseGitSnapshotCache: false,
      publishGitSnapshot: false,
      ...(preparation.length === 0 ? {} : { prepare: preparation }),
      expectedSourceSha256: snapshot.sourceHash,
      expectedSourceManifest: await buildCandidateSourceManifest(snapshot, returns, signal),
      settled: (settlement) => {
        legacySettlement = settlement;
      },
      ...(cancellation === undefined ? {} : { cancellation }),
      ...(requestedPriority === undefined ? {} : { priority: requestedPriority }),
      started: (host) => {
        if (signal.aborted || executionCancellation(cancellation))
          throw new Aborted('check-run: cancelled command cannot start');
        if (!isAdmittedCheckRunHost(host, hosts))
          throw new CheckRunUnavailable(`check-run: remote transport selected forbidden host ${host}`);
        dependencies.onStarted?.(host);
      },
      completed: (receipt) => {
        const parsed = parseRemotePhysicalRunReceipt(receipt);
        if (!parsed || !isAdmittedCheckRunHost(parsed.host, hosts))
          throw new CheckRunUnavailable('check-run: remote terminal receipt is invalid or names a forbidden host');
        receivedReceipt = parsed;
        if (writeReceipt && receiptNonce) {
          try {
            writeReceipt(`${JSON.stringify({ nonce: receiptNonce, receipt: parsed })}\n`);
          } catch (error) {
            receiptForwardFailure = error;
          }
        }
      },
    };
    const transport = dependencies.transport ?? remoteCheck;
    transportStarted = true;
    outcome = await transport(remoteOptions, signal);
    if (!receivedReceipt && (signal.aborted || executionCancellation(cancellation))) {
      outcome = 128 + (executionCancellation(cancellation)?.signal ?? 2);
    } else {
      if (!receivedReceipt) throw new CheckRunUnavailable('check-run: remote terminal receipt is missing');
      if (receivedReceipt.exitCode !== outcome)
        throw new CheckRunUnavailable('check-run: remote terminal receipt does not match the native command status');
      terminalConfirmed = true;
      try {
        const returned = await copyReturnedOutputs(
          snapshot.workspace,
          candidateRoot,
          join(snapshot.scratch, 'returns'),
          receivedReceipt.run,
          returns,
          {
            expected: callerReturnState(snapshot, candidateRoot, returns, receivedReceipt.run),
            checkpoint: (outputs) =>
              checkpointCallerReturns(snapshot, candidateRoot, returns, receivedReceipt!.run, outputs),
            validateSource: async () => {
              if (!(await settlementSourceMatches(candidateRoot, snapshot, returns, false)))
                throw new CheckRunUnavailable('check-run: source changed before return publication');
            },
          },
          legacySettlement?.native?.run === receivedReceipt.run &&
            legacySettlement.native.host === receivedReceipt.host &&
            legacySettlement.native.exitCode === receivedReceipt.exitCode &&
            legacySettlement.preparedInputs?.sourceSha256 === snapshot.sourceHash
            ? {
                manifest: legacySettlement.returns,
                terminal: {
                  host: receivedReceipt.host,
                  run: receivedReceipt.run,
                  sourceSha256: snapshot.sourceHash,
                  exitCode: receivedReceipt.exitCode,
                },
              }
            : undefined,
        );
        if (returned.missing.length || returned.rejected.length) {
          returnFailure = new CheckRunUnavailable('check-run: one or more declared outputs were not restored');
          if (outcome === 0) outcome = 1;
        }
      } catch (error) {
        returnFailure = error;
        if (outcome === 0) outcome = 1;
      }
      if (receiptForwardFailure) {
        runFailure = new CheckRunUnavailable(
          `check-run: authenticated receipt could not be forwarded: ${receiptForwardFailure instanceof Error ? receiptForwardFailure.message : String(receiptForwardFailure)}`,
        );
        if (outcome === 0) outcome = REMOTE_TRANSPORT_FAILURE;
      }
    }
  } catch (error) {
    runFailure = error;
    if (error instanceof Aborted) outcome = 128 + (executionCancellation(cancellation)?.signal ?? 2);
    else if (receivedReceipt && receivedReceipt.exitCode !== 0) outcome = receivedReceipt.exitCode;
    else if (
      error instanceof RemoteTransportError ||
      (error instanceof Error && error.message === 'remote-check: no check host answered')
    )
      outcome = REMOTE_TRANSPORT_FAILURE;
    else if (error instanceof CheckRunUnavailable) outcome = error.exitCode;
    else outcome = 1;
  } finally {
    try {
      if (!(await settlementSourceMatches(candidateRoot, snapshot, returns, false)))
        throw new CheckRunUnavailable('check-run: candidate or frozen source changed while the remote run was active');
    } catch (error) {
      runFailure ??= error;
      if (outcome === 0) outcome = error instanceof CheckRunUnavailable ? error.exitCode : 1;
    }
    if (!transportStarted || terminalConfirmed) {
      try {
        (dependencies.cleanupWorktree ?? cleanupWorktree)(snapshot.workspace, snapshot.scratch);
      } catch (error) {
        cleanupFailure = error;
        process.stderr.write(
          `check-run: frozen source cleanup failed: ${error instanceof Error ? error.message : String(error)}\n`,
        );
        if (outcome === 0) outcome = 1;
      }
    } else {
      process.stderr.write(
        `check-run: remote physical terminality is unknown; retaining frozen workspace=${snapshot.workspace} source-sha256=${snapshot.sourceHash}\n`,
      );
      try {
        dependencies.onRetainSnapshot?.(snapshot);
      } catch (error) {
        process.stderr.write(
          `check-run: retained snapshot observer failed: ${error instanceof Error ? error.message : String(error)}\n`,
        );
      }
    }
  }
  if (runFailure) {
    const detail = runFailure instanceof Error ? runFailure.message : String(runFailure);
    if (cleanupFailure) process.stderr.write(`check-run: command failure: ${detail}\n`);
    else process.stderr.write(`${detail}\n`);
  }
  if (returnFailure) {
    const detail = returnFailure instanceof Error ? returnFailure.message : String(returnFailure);
    if (runFailure) process.stderr.write(`check-run: return failure: ${detail}\n`);
    else process.stderr.write(`${detail}\n`);
  }
  return outcome;
}

export async function runCheck(
  args: CheckRunArguments,
  dependencies: CheckRunDependencies = {},
  signal = new AbortController().signal,
  processEnvironment: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const needsFinalProtocol =
    dependencies.transport === undefined ||
    dependencies.settlementWriter !== undefined ||
    processEnvironment.REMOTE_CHECK_INVOCATION_ID !== undefined;
  try {
    return await (needsFinalProtocol
      ? runCheckWithFinalSettlement(args, dependencies, signal, processEnvironment)
      : runCheckLegacy(args, dependencies, signal, processEnvironment));
  } catch (error) {
    if (signal.aborted && error === signal.reason) return 130;
    throw error;
  }
}

async function runCheckWithFinalSettlement(
  args: CheckRunArguments,
  dependencies: CheckRunDependencies,
  signal: AbortSignal,
  processEnvironment: NodeJS.ProcessEnv,
  claimedPrepared?: { context: PreparedFinalRun; record: CheckRunInvocationRecord },
): Promise<number> {
  const trustedRoot = resolve(import.meta.dir, '..');
  if (signal.aborted && !claimedPrepared) return 130;
  const prepared =
    claimedPrepared?.context ?? (await prepareFinalRun(args, processEnvironment, trustedRoot, true, signal));
  const {
    candidateRoot,
    hostsFile,
    hosts,
    cwd,
    returns,
    overlay,
    requestedPriority,
    frozenArgs,
    preparation,
    sourceManifest,
    snapshot,
    binding,
  } = prepared;
  const receiptChannel = prepared.receiptChannel;
  const stateOptions: CheckRunStateOptions = dependencies.stateDirectory
    ? { stateDirectory: dependencies.stateDirectory }
    : {};
  let registration: Awaited<ReturnType<typeof registerCheckRunInvocation>> | undefined = claimedPrepared
    ? {
        invocationId: claimedPrepared.record.invocationId,
        nonce: claimedPrepared.record.nonce,
        binding: claimedPrepared.record.binding,
        cancellation: readCheckRunCancellation(claimedPrepared.record.invocationId, stateOptions),
      }
    : undefined;
  let snapshotBound = false;
  let receivedReceipt: RemotePhysicalRunReceipt | undefined;
  let allocatedPhysical: { host: string; run: string } | undefined;
  let notStarted: CheckRunInvocationRecord['notStarted'];
  let commandTransportSpawned = false;
  let receivedPhysical: { host: string; run: string } | undefined;
  let remoteSettlement: RemoteCheckSettlement | undefined;
  let nativeReceiptPromise: Promise<void> | undefined;
  let remoteSettlementPromise: Promise<void> | undefined;
  let runFailure: unknown;
  let returnFailure: unknown;
  let cleanupFailure: unknown;
  let receiptForwardFailure: unknown;
  let localReturns: ReturnedOutputResult | undefined;
  let sourceState: CheckRunCleanupDisposition['source'] = 'unknown';
  let localWorktree: CheckRunCleanupDisposition['localWorktree'] = 'retained';
  let outcome = REMOTE_TRANSPORT_FAILURE;
  let transportStarted = false;
  let finalRecord: CheckRunInvocationRecord | undefined;
  let cancellationPromise: Promise<void> | undefined;

  const onAbort = () => {
    if (!registration) return;
    cancellationPromise = cancelCheckRunInvocation(registration.invocationId, registration.nonce, 15, stateOptions)
      .then(() => undefined)
      .catch((error) => {
        runFailure ??= error;
      });
  };

  try {
    const callerInvocationId = receiptChannel?.invocationId;
    if (claimedPrepared) {
      if (
        claimedPrepared.record.phase !== 'claimed' ||
        !receiptChannel?.invocationId ||
        receiptChannel.invocationId !== claimedPrepared.record.invocationId ||
        receiptChannel.nonce !== claimedPrepared.record.nonce ||
        checkRunBindingHash(claimedPrepared.record.binding) !== checkRunBindingHash(binding)
      )
        throw new CheckRunUnavailable(
          'check-run: prepared descriptor differs from the caller-established FD3 identity',
        );
    } else if (callerInvocationId) {
      const record = await getCheckRunStatus(callerInvocationId, stateOptions);
      if (record.nonce !== receiptChannel?.nonce)
        throw new CheckRunUnavailable('check-run: caller invocation nonce does not match private producer state');
      registration = {
        invocationId: record.invocationId,
        nonce: record.nonce,
        binding: record.binding,
        cancellation: readCheckRunCancellation(record.invocationId, stateOptions),
      };
      if (record.final) {
        cleanupWorktree(snapshot.workspace, snapshot.scratch);
        snapshotBound = true;
        const nativeExitCode = record.final.native?.exitCode;
        if (nativeExitCode !== undefined && nativeExitCode !== 0) return nativeExitCode;
        return record.finalCustody?.aggregate === 'settled' ? 0 : REMOTE_TRANSPORT_FAILURE;
      }
      if (checkRunBindingHash(record.binding) !== checkRunBindingHash(binding))
        throw new CheckRunUnavailable('check-run: caller invocation binding does not match this candidate and command');
      if (record.phase !== 'registered') {
        cleanupWorktree(snapshot.workspace, snapshot.scratch);
        snapshotBound = true;
        return record.native?.exitCode && record.native.exitCode !== 0
          ? record.native.exitCode
          : REMOTE_TRANSPORT_FAILURE;
      }
    } else {
      registration = await registerCheckRunInvocation(binding, {
        ...stateOptions,
        candidateWorkspace: candidateRoot,
      });
    }
    const establishedRegistration = registration;
    if (!establishedRegistration)
      throw new CheckRunUnavailable('check-run: invocation could not be registered before workspace admission');
    const cancellationIsRequested = () =>
      signal.aborted || readCheckRunCancellation(establishedRegistration.invocationId, stateOptions).requested;
    const cancellationWon = () => {
      try {
        return cancellationIsRequested();
      } catch {
        return signal.aborted;
      }
    };
    dependencies.onDurableCancellationReady?.((cancellationSignal) =>
      cancelCheckRunInvocation(
        establishedRegistration.invocationId,
        establishedRegistration.nonce,
        cancellationSignal,
        stateOptions,
      ).then(() => undefined),
    );
    if (signal.aborted) {
      await cancelCheckRunInvocation(
        establishedRegistration.invocationId,
        establishedRegistration.nonce,
        15,
        stateOptions,
      );
      if (claimedPrepared) {
        await reconcileCheckRunInvocation(establishedRegistration.invocationId, { ...stateOptions, force: true });
        cleanupWorktree(snapshot.workspace, snapshot.scratch);
        await markCheckRunPreparedSnapshotCustody(
          establishedRegistration.invocationId,
          establishedRegistration.nonce,
          'removed',
          stateOptions,
        );
      } else {
        cleanupWorktree(snapshot.workspace, snapshot.scratch);
      }
      snapshotBound = true;
      return 130;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      await bindCheckRunWorkspace(
        establishedRegistration.invocationId,
        establishedRegistration.nonce,
        candidateRoot,
        {
          workspace: snapshot.workspace,
          scratch: snapshot.scratch,
          sourceSha256: snapshot.sourceHash,
          inputFiles: snapshot.inputFiles,
        },
        returns,
        stateOptions,
      );
    } catch (error) {
      if (cancellationWon()) throw new Aborted('check-run: cancelled invocation cannot bind its workspace');
      throw error;
    }
    snapshotBound = true;
    const runtime = repositoryBun(snapshot.workspace, candidateRoot);
    // This fsynced transition is the admission linearization point. A cancellation that wins
    // while the record is queued prevents host probing and any later run identity allocation.
    try {
      await beginCheckRunAllocation(establishedRegistration.invocationId, establishedRegistration.nonce, stateOptions);
    } catch (error) {
      if (cancellationWon()) throw new Aborted('check-run: cancelled invocation cannot enter remote admission');
      throw error;
    }
    if (cancellationIsRequested()) throw new Aborted('check-run: cancelled invocation cannot enter remote admission');

    const remoteOptions: RemoteCheck = {
      hosts,
      allowedHosts: hosts.map(({ name }) => name),
      hostsFile,
      workspace: snapshot.workspace,
      cwd,
      command: ['env', ...Object.entries(overlay).map(([name, value]) => `${name}=${value}`), ...frozenArgs],
      returns,
      runtimeProducer: candidateRoot,
      runtime,
      reuseGitSnapshotCache: false,
      publishGitSnapshot: false,
      ...(preparation.length === 0 ? {} : { prepare: preparation }),
      cancellation: establishedRegistration.cancellation,
      ...(requestedPriority == null ? {} : { priority: requestedPriority }),
      expectedSourceSha256: snapshot.sourceHash,
      expectedSourceManifest: sourceManifest,
      maxTransportAttempts: 1,
      allocated: async ({ host, run }) => {
        if (!isAdmittedCheckRunHost(host, hosts))
          throw new CheckRunUnavailable(`check-run: remote transport selected forbidden host ${host}`);
        const admitted = { host, run };
        await allocateCheckRunPhysical(
          establishedRegistration.invocationId,
          establishedRegistration.nonce,
          host,
          run,
          stateOptions,
        );
        allocatedPhysical = admitted;
        notStarted = undefined;
      },
      notStarted: (physical, cleanup) => {
        // The transport can continue placement before the controller records its failure.
        notStarted = structuredClone({ physical, cleanup });
      },
      spawnWithCustody: async (physical, spawn) => {
        let child: ReturnType<typeof Bun.spawn> | undefined;
        try {
          return await withCheckRunSpawnPermit(
            establishedRegistration.invocationId,
            establishedRegistration.nonce,
            physical.host,
            physical.run,
            () => {
              const spawned = spawn();
              commandTransportSpawned = true;
              child = spawned;
              return spawned;
            },
            stateOptions,
            (spawned) => identifyTransportChild(spawned.pid),
          );
        } catch (error) {
          if (child) await stopUnretainedTransportChild(child);
          throw error;
        }
      },
      started: (host) => {
        if (signal.aborted) throw new Aborted('check-run: cancelled command cannot start');
        if (!isAdmittedCheckRunHost(host, hosts))
          throw new CheckRunUnavailable(`check-run: remote transport selected forbidden host ${host}`);
        dependencies.onStarted?.(host);
      },
      completed: (receipt) => {
        nativeReceiptPromise = (async () => {
          const parsed = parseRemotePhysicalRunReceipt(receipt);
          if (!parsed || !isAdmittedCheckRunHost(parsed.host, hosts))
            throw new CheckRunUnavailable(
              'check-run: remote native terminal receipt is invalid or names a forbidden host',
            );
          const admitted = allocatedPhysical;
          if (!admitted)
            throw new CheckRunUnavailable('check-run: native terminal receipt has no admitted physical identity');
          if (admitted.host !== parsed.host || admitted.run !== parsed.run)
            throw new CheckRunUnavailable('check-run: native receipt does not match the admitted physical identity');
          receivedPhysical = admitted;
          receivedReceipt = parsed;
          const digest = checkRunNativeReceiptDigest(parsed);
          await markCheckRunNativeTerminal(
            establishedRegistration.invocationId,
            establishedRegistration.nonce,
            {
              host: parsed.host,
              run: parsed.run,
              exitCode: parsed.exitCode,
              lifetimeFailure: parsed.lifetimeFailure !== null,
              receiptSha256: digest,
            },
            stateOptions,
          );
          const nativeWriter =
            dependencies.receiptWriter ?? (receiptChannel?.invocationId ? receiptChannel.write : undefined);
          if (nativeWriter) {
            const message = createCheckRunNativeTerminalMessage({
              invocationId: establishedRegistration.invocationId,
              nonce: establishedRegistration.nonce,
              binding,
              physical: { host: parsed.host, run: parsed.run },
              receipt: parsed,
            });
            try {
              nativeWriter(`${JSON.stringify(message)}\n`);
            } catch (error) {
              receiptForwardFailure = error;
            }
          }
        })().catch((error) => {
          runFailure ??= error;
        });
        return nativeReceiptPromise;
      },
      settled: (settlement) => {
        remoteSettlementPromise = Promise.resolve()
          .then(() => {
            const admitted = allocatedPhysical;
            if (!admitted || settlement.host !== admitted.host || settlement.run !== admitted.run)
              throw new CheckRunUnavailable(
                'check-run: remote final evidence does not match the admitted physical identity',
              );
            remoteSettlement = settlement;
          })
          .catch((error) => {
            runFailure ??= error;
          });
        return remoteSettlementPromise;
      },
    };

    const transport = dependencies.transport ?? remoteCheck;
    transportStarted = true;
    try {
      outcome = await transport(remoteOptions, signal);
    } catch (error) {
      runFailure = error;
    }
    await nativeReceiptPromise;
    await remoteSettlementPromise;
    if (receivedReceipt) outcome = receivedReceipt.exitCode;
    else if (signal.aborted) outcome = 128 + 2;
  } catch (error) {
    runFailure ??= error;
    if (error instanceof Aborted) outcome = 128 + 2;
    else if (error instanceof CheckRunUnavailable) outcome = error.exitCode;
    else outcome = REMOTE_TRANSPORT_FAILURE;
  } finally {
    signal.removeEventListener('abort', onAbort);
    await cancellationPromise;
  }

  if (!registration) {
    if (!snapshotBound) {
      try {
        cleanupWorktree(snapshot.workspace, snapshot.scratch);
      } catch (error) {
        cleanupFailure = error;
        dependencies.onRetainSnapshot?.(snapshot);
      }
    }
    throw runFailure ?? new CheckRunUnavailable('check-run: invocation could not be registered');
  }

  if (!receivedReceipt || !receivedPhysical) {
    if (receivedReceipt && !receivedPhysical) {
      runFailure ??= new CheckRunUnavailable('check-run: native terminal receipt lost its admitted physical identity');
      outcome = REMOTE_TRANSPORT_FAILURE;
    } else if (outcome === 0) {
      outcome = REMOTE_TRANSPORT_FAILURE;
    }
    const reason = runFailure instanceof Error ? runFailure.message : 'native terminal receipt is unavailable';
    try {
      await setCheckRunUnknown(registration.invocationId, registration.nonce, reason, {
        ...stateOptions,
        ...(!commandTransportSpawned && notStarted
          ? { preCommandPhysical: notStarted.physical, preCommandCleanup: notStarted.cleanup }
          : {}),
      });
    } catch (error) {
      runFailure ??= error;
    }
    if (transportStarted) {
      process.stderr.write(
        `check-run: physical terminality or cleanup is unknown; retaining frozen workspace=${snapshot.workspace} source-sha256=${snapshot.sourceHash}\n`,
      );
      try {
        dependencies.onRetainSnapshot?.(snapshot);
      } catch (error) {
        process.stderr.write(
          `check-run: retained snapshot observer failed: ${error instanceof Error ? error.message : error}\n`,
        );
      }
    } else {
      try {
        if (
          claimedPrepared &&
          (signal.aborted || readCheckRunCancellation(registration.invocationId, stateOptions).requested)
        )
          await reconcileCheckRunInvocation(registration.invocationId, {
            ...stateOptions,
            force: true,
          });
        cleanupWorktree(snapshot.workspace, snapshot.scratch);
        if (claimedPrepared)
          await markCheckRunPreparedSnapshotCustody(
            registration.invocationId,
            registration.nonce,
            'removed',
            stateOptions,
          );
      } catch (error) {
        cleanupFailure = error;
        dependencies.onRetainSnapshot?.(snapshot);
        if (claimedPrepared)
          await markCheckRunPreparedSnapshotCustody(
            registration.invocationId,
            registration.nonce,
            'unknown',
            stateOptions,
          ).catch(() => undefined);
      }
    }
    if (runFailure) process.stderr.write(`${runFailure instanceof Error ? runFailure.message : String(runFailure)}\n`);
    return outcome;
  }

  if (!remoteSettlement) {
    remoteSettlement = {
      schema: 1,
      host: receivedReceipt.host,
      run: receivedReceipt.run,
      native: receivedReceipt,
      preparedInputs: null,
      returns: {
        schema: 1,
        status: 'unknown',
        entries: [],
        missing: [],
        failures: ['remote return and cleanup settlement is unavailable'],
      },
      cleanup: {
        schema: 1,
        host: receivedReceipt.host,
        run: receivedReceipt.run,
        status: 'unknown',
        supervisorStopped: false,
        commandGroupTerminal: false,
        containersRemoved: false,
        runDirectoryRemoved: false,
        failures: ['remote cleanup settlement is unavailable'],
      },
      transportChildReaped: false,
    };
  }

  const physical = receivedPhysical;
  if (
    remoteSettlement.host !== physical.host ||
    remoteSettlement.run !== physical.run ||
    remoteSettlement.native?.host !== physical.host ||
    remoteSettlement.native?.run !== physical.run ||
    remoteSettlement.native.exitCode !== receivedReceipt.exitCode
  ) {
    runFailure ??= new CheckRunUnavailable('check-run: remote settlement and native terminal identity differ');
    remoteSettlement = {
      ...remoteSettlement,
      cleanup: {
        ...remoteSettlement.cleanup,
        status: 'unknown',
        failures: [...remoteSettlement.cleanup.failures, 'native settlement identity mismatch'],
      },
    };
  }

  const preparedInputs = finalPreparedInputs(remoteSettlement.preparedInputs);
  if (preparedInputs.status !== 'verified' || preparedInputs.sourceSha256 !== snapshot.sourceHash) {
    runFailure ??= new CheckRunUnavailable(
      'check-run: remote prepared source/generated input evidence is unavailable or mismatched',
    );
  }
  try {
    localReturns = await copyReturnedOutputs(
      snapshot.workspace,
      candidateRoot,
      join(snapshot.scratch, 'returns'),
      receivedReceipt.run,
      returns,
      {
        expected: callerReturnState(snapshot, candidateRoot, returns, receivedReceipt.run),
        checkpoint: (outputs) =>
          checkpointCallerReturns(snapshot, candidateRoot, returns, receivedReceipt!.run, outputs),
        validateSource: async () => {
          if (runFailure !== undefined)
            throw new CheckRunUnavailable('check-run: publication withheld after a producer or transport failure');
          if (
            preparedInputs.status !== 'verified' ||
            preparedInputs.sourceSha256 !== snapshot.sourceHash ||
            !(await settlementSourceMatches(candidateRoot, snapshot, returns, Boolean(binding.sourceMode)))
          )
            throw new CheckRunUnavailable('check-run: source or physical custody changed before publication');
        },
      },
      {
        manifest: remoteSettlement.returns,
        terminal: {
          host: receivedReceipt.host,
          run: receivedReceipt.run,
          sourceSha256: snapshot.sourceHash,
          exitCode: receivedReceipt.exitCode,
        },
      },
    );
  } catch (error) {
    returnFailure = error;
  }
  const returnDisposition = finalReturns(
    remoteSettlement.returns,
    registration.binding.returnsSha256,
    localReturns,
    returns,
  );
  if (returnDisposition.status !== 'empty' && returnDisposition.status !== 'restored') {
    returnFailure ??= new CheckRunUnavailable('check-run: declared output return or restoration is incomplete');
  }
  if (receiptForwardFailure) {
    runFailure ??= new CheckRunUnavailable(
      `check-run: authenticated native receipt could not be forwarded: ${receiptForwardFailure instanceof Error ? receiptForwardFailure.message : String(receiptForwardFailure)}`,
    );
  }

  try {
    if (!(await settlementSourceMatches(candidateRoot, snapshot, returns, Boolean(binding.sourceMode)))) {
      sourceState = 'changed';
      runFailure ??= new CheckRunUnavailable(
        'check-run: candidate or frozen source changed while the remote run was active',
      );
    } else {
      sourceState = 'verified';
    }
  } catch (error) {
    sourceState = 'unknown';
    runFailure ??= error;
  }

  const remoteCleanupComplete =
    remoteCleanupIsVerified(remoteSettlement) && remoteSettlement.transportChildReaped === true;
  const returnComplete = returnDisposition.status === 'empty' || returnDisposition.status === 'restored';
  const localCleanupAllowed =
    remoteCleanupComplete &&
    preparedInputs.status === 'verified' &&
    sourceState === 'verified' &&
    returnComplete &&
    runFailure === undefined &&
    returnFailure === undefined &&
    receiptForwardFailure === undefined;
  if (localCleanupAllowed) {
    try {
      (dependencies.cleanupWorktree ?? cleanupWorktree)(snapshot.workspace, snapshot.scratch);
      if (existsSync(snapshot.workspace) || existsSync(snapshot.scratch))
        throw new CheckRunUnavailable('check-run: frozen worktree cleanup returned before removal was verified');
      localWorktree = 'removed';
    } catch (error) {
      cleanupFailure = error;
      localWorktree = existsSync(snapshot.workspace) ? 'retained' : 'unknown';
      process.stderr.write(
        `check-run: frozen source cleanup failed: ${error instanceof Error ? error.message : error}\n`,
      );
    }
  }
  if (localWorktree !== 'removed') {
    try {
      dependencies.onRetainSnapshot?.(snapshot);
    } catch (error) {
      process.stderr.write(
        `check-run: retained snapshot observer failed: ${error instanceof Error ? error.message : error}\n`,
      );
    }
  }

  const cleanupFailures = [
    ...(cleanupFailure ? [cleanupFailure instanceof Error ? cleanupFailure.message : String(cleanupFailure)] : []),
    ...(receiptForwardFailure
      ? [
          `native terminal FD 3 write failed: ${receiptForwardFailure instanceof Error ? receiptForwardFailure.message : String(receiptForwardFailure)}`,
        ]
      : []),
    ...(remoteSettlement.cleanup.failures ?? []),
  ].map((failure) => failure.slice(0, 512));
  if (!remoteCleanupComplete && cleanupFailures.length === 0)
    cleanupFailures.push('remote cleanup or transport child terminality is unknown');
  const cleanupDisposition = finalCleanup(
    remoteSettlement,
    sourceState,
    localWorktree,
    cleanupFailures,
    preparedInputs,
    returnDisposition,
  );
  const primaryFailures = [
    ...(runFailure ? [runFailure instanceof Error ? runFailure.message : String(runFailure)] : []),
    ...(returnFailure ? [returnFailure instanceof Error ? returnFailure.message : String(returnFailure)] : []),
  ].map((failure) => failure.slice(0, 512));
  let finalMessage: CheckRunFinalSettlement | undefined;
  try {
    finalMessage = createCheckRunFinalSettlement({
      invocationId: registration.invocationId,
      nonce: registration.nonce,
      binding: registration.binding,
      physical,
      native: {
        exitCode: receivedReceipt.exitCode,
        lifetimeFailure: receivedReceipt.lifetimeFailure !== null,
        receiptSha256: checkRunNativeReceiptDigest(receivedReceipt),
      },
      preparedInputs,
      returns: returnDisposition,
      cleanup: cleanupDisposition,
      failures: { primary: primaryFailures.slice(0, 64), cleanup: cleanupFailures.slice(0, 64) },
    });
  } catch (error) {
    runFailure ??= error;
  }
  if (finalMessage) {
    const encoded = `${encodeCheckRunFinalSettlement(finalMessage)}\n`;
    const writer = dependencies.settlementWriter ?? (receiptChannel?.invocationId ? receiptChannel.write : undefined);
    try {
      finalRecord = await stageCheckRunFinalSettlement(encoded, stateOptions);
      const deliverySha256 = finalRecord.finalCustody!.deliverySha256;
      writer?.(encoded);
      finalRecord = await markCheckRunFinalSettlementDelivery(
        registration.invocationId,
        deliverySha256,
        writer ? 'delivered' : 'not-required',
        stateOptions,
      );
    } catch (error) {
      runFailure ??= error;
      if (finalRecord?.final && finalRecord.finalCustody?.delivery === 'pending') {
        try {
          finalRecord = await markCheckRunFinalSettlementDelivery(
            registration.invocationId,
            finalRecord.finalCustody.deliverySha256,
            'unknown',
            stateOptions,
          );
        } catch {
          // The durable pending record pins the exact original final and prevents a contradictory replay.
        }
      } else {
        try {
          await setCheckRunUnknown(
            registration.invocationId,
            registration.nonce,
            `final settlement could not be accepted or forwarded: ${error instanceof Error ? error.message.slice(0, 400) : 'unknown error'}`,
            stateOptions,
          );
        } catch {
          // The retained phase remains conservative if even the private state update fails.
        }
      }
    }
  } else {
    try {
      await setCheckRunUnknown(
        registration.invocationId,
        registration.nonce,
        `final settlement could not be constructed: ${runFailure instanceof Error ? runFailure.message.slice(0, 400) : 'unknown failure'}`,
        stateOptions,
      );
    } catch {
      // Preserve the exact earlier failure; the consumer must keep custody.
    }
  }

  if (runFailure) process.stderr.write(`${runFailure instanceof Error ? runFailure.message : String(runFailure)}\n`);
  if (returnFailure)
    process.stderr.write(`${returnFailure instanceof Error ? returnFailure.message : String(returnFailure)}\n`);
  if (finalRecord?.final?.native && finalRecord.final.native.exitCode !== 0) return finalRecord.final.native.exitCode;
  if (receivedReceipt.exitCode !== 0) return receivedReceipt.exitCode;
  if (
    !finalRecord?.final ||
    finalRecord.final.cleanup.disposition !== 'settled' ||
    !finalRecord.finalCustody ||
    finalRecord.finalCustody.aggregate !== 'settled'
  )
    return REMOTE_TRANSPORT_FAILURE;
  return 0;
}

function preparedStateFromUnknown(value: unknown, record: CheckRunInvocationRecord): PreparedCheckRunState {
  const keys = [
    'schema',
    'args',
    'candidateRoot',
    'hostsFile',
    'hosts',
    'cwd',
    'returns',
    'sourceRevision',
    'originalEnvironment',
    'overlay',
    'requestedPriority',
    'frozenArgs',
    'preparation',
    'sourceManifest',
    'snapshot',
    'binding',
  ];
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Reflect.ownKeys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  )
    throw new CheckRunUnavailable('check-run: durable prepared execution has an invalid shape');
  const state = value as PreparedCheckRunState;
  const hashJson = (value: unknown) => {
    const encoded = JSON.stringify(value);
    if (encoded === undefined)
      throw new CheckRunUnavailable('check-run: durable prepared execution is not serializable');
    return createHash('sha256').update(encoded).digest('hex');
  };
  const hashEnvironment = (values: Record<string, string>) =>
    hashJson({
      values: Object.entries(values).sort(([left], [right]) => left.localeCompare(right)),
      priority: state.requestedPriority,
    });
  const isStringRecord = (item: unknown): item is Record<string, string> =>
    Boolean(
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      Object.values(item).every((entry) => typeof entry === 'string'),
    );
  if (
    state.schema !== 1 ||
    !record.snapshot ||
    !record.candidateWorkspace ||
    !record.descriptor ||
    !record.preparedExecution ||
    resolve(state.candidateRoot) !== record.candidateWorkspace ||
    resolve(state.snapshot.workspace) !== record.snapshot.workspace ||
    resolve(state.snapshot.scratch) !== record.snapshot.scratch ||
    state.snapshot.sourceHash !== record.snapshot.sourceSha256 ||
    JSON.stringify([...state.snapshot.inputFiles].sort()) !== JSON.stringify([...record.snapshot.inputFiles].sort()) ||
    checkRunBindingHash(state.binding) !== checkRunBindingHash(record.binding) ||
    state.sourceManifest.sourceSha256 !== record.binding.sourceSha256 ||
    state.sourceManifest.head !== record.binding.sourceRevision ||
    state.sourceManifest.indexTree !== record.binding.indexTree ||
    state.snapshot.indexTree !== record.binding.indexTree ||
    state.sourceRevision !== record.binding.sourceRevision ||
    state.cwd !== record.binding.cwd ||
    !Array.isArray(state.frozenArgs) ||
    !Array.isArray(state.returns) ||
    !Array.isArray(state.hosts) ||
    !Array.isArray(state.preparation) ||
    !isStringRecord(state.originalEnvironment) ||
    !isStringRecord(state.overlay) ||
    hashJson(state.frozenArgs) !== record.binding.argvSha256 ||
    hashJson(state.preparation) !== record.binding.preparationCommandsSha256 ||
    hashJson(state.returns) !== record.binding.returnsSha256 ||
    hashEnvironment(state.originalEnvironment) !== record.binding.semanticEnvironmentSha256 ||
    hashEnvironment(state.overlay) !== record.binding.relocatedEnvironmentSha256
  )
    throw new CheckRunUnavailable('check-run: durable prepared execution differs from its registered binding');
  if (
    state.requestedPriority !== null &&
    state.requestedPriority !== 'landing' &&
    state.requestedPriority !== 'critical'
  )
    throw new CheckRunUnavailable('check-run: durable prepared priority is invalid');
  if (
    !state.args ||
    state.args.workspace !== state.candidateRoot ||
    state.args.hosts !== state.hostsFile ||
    state.args.sourceRevision !== state.sourceRevision ||
    JSON.stringify(state.args.command) !== JSON.stringify(state.frozenArgs) ||
    JSON.stringify(state.returns) !==
      JSON.stringify(state.args.returns.map((path) => workspaceRelative(state.candidateRoot, path, '--returns')))
  )
    throw new CheckRunUnavailable('check-run: durable prepared arguments differ from their binding');
  return state;
}

async function validatePreparedAuthorities(
  state: PreparedCheckRunState,
  record: CheckRunInvocationRecord,
  processEnvironment: NodeJS.ProcessEnv,
): Promise<PreparedFinalRun> {
  const trustedRoot = resolve(import.meta.dir, '..');
  const currentPriority = processEnvironment.REMOTE_CHECK_PRIORITY ?? null;
  if (currentPriority !== state.requestedPriority)
    throw new CheckRunUnavailable('check-run: remote priority changed after preparation');
  if (
    !isAbsolute(state.hostsFile) ||
    !isAbsolute(state.args.envFile) ||
    realpathSync(state.candidateRoot) === realpathSync(trustedRoot) ||
    record.binding.sourceMode !== undefined ||
    !record.snapshot ||
    !record.candidateWorkspace
  )
    throw new CheckRunUnavailable('check-run: prepared execution authority is incomplete');
  const hostsStats = lstatSync(state.hostsFile);
  if (!hostsStats.isFile() || hostsStats.isSymbolicLink())
    throw new CheckRunUnavailable('check-run: prepared host configuration is no longer a regular file');
  const hostsInside = relative(state.candidateRoot, state.hostsFile);
  if (hostsInside === '' || (!hostsInside.startsWith(`..${sep}`) && hostsInside !== '..' && !isAbsolute(hostsInside)))
    throw new CheckRunUnavailable('check-run: prepared hosts file moved inside the candidate workspace');
  const currentHosts = performanceHosts(readHosts(state.hostsFile));
  if (currentHosts.length === 0) throw new CheckRunUnavailable('check-run: prepared host pool is no longer available');
  const [hostsHash, closureHash, currentFingerprint, frozenFingerprint] = await Promise.all([
    hashFile(state.hostsFile),
    trustedProducerClosureHash(trustedRoot),
    inputFingerprint(state.candidateRoot, workspaceFiles(state.candidateRoot), state.returns),
    inputFingerprint(state.snapshot.workspace, state.snapshot.inputFiles, state.returns),
  ]);
  if (hostsHash !== record.binding.hostsSha256)
    throw new CheckRunUnavailable('check-run: host configuration changed after preparation');
  if (closureHash !== record.binding.producerClosureSha256)
    throw new CheckRunUnavailable('check-run: trusted producer closure changed after preparation');
  if (currentFingerprint !== record.binding.sourceSha256 || frozenFingerprint !== record.binding.sourceSha256)
    throw new CheckRunUnavailable('check-run: candidate or frozen input changed after preparation');
  const currentEnvironment = readEnvironmentFile(state.args.envFile, state.candidateRoot);
  const semanticEnvironmentSha256 = createHash('sha256')
    .update(
      JSON.stringify({
        values: Object.entries(currentEnvironment).sort(([left], [right]) => left.localeCompare(right)),
        priority: currentPriority,
      }),
    )
    .digest('hex');
  if (semanticEnvironmentSha256 !== record.binding.semanticEnvironmentSha256)
    throw new CheckRunUnavailable('check-run: private environment input changed after preparation');
  const cwd = candidateDirectory(state.candidateRoot, state.cwd, '--cwd');
  if (cwd !== state.cwd) throw new CheckRunUnavailable('check-run: prepared working directory changed');
  return {
    ...state,
    hosts: currentHosts,
    receiptChannel: parseReceiptChannel(processEnvironment),
  };
}

async function abandonClaimedPreparedInvocation(
  record: CheckRunInvocationRecord,
  stateOptions: CheckRunStateOptions,
  lockFd?: number,
): Promise<void> {
  try {
    await cancelCheckRunInvocation(record.invocationId, record.nonce, 15, stateOptions);
    const reconciled = await reconcileCheckRunInvocation(record.invocationId, { ...stateOptions, force: true });
    if (
      !reconciled.physical &&
      reconciled.phase === 'cancelled' &&
      reconciled.snapshot &&
      reconciled.candidateWorkspace
    ) {
      cleanupWorktree(reconciled.snapshot.workspace, reconciled.snapshot.scratch, lockFd);
      if (existsSync(reconciled.snapshot.workspace) || existsSync(reconciled.snapshot.scratch))
        throw new CheckRunUnavailable('check-run: abandoned prepared snapshot removal was not verified');
      await markCheckRunPreparedSnapshotCustody(record.invocationId, record.nonce, 'removed', stateOptions);
      return;
    }
    if (!reconciled.physical && !reconciled.final)
      await markCheckRunPreparedSnapshotCustody(record.invocationId, record.nonce, 'unknown', stateOptions);
  } catch {
    try {
      const current = await getCheckRunStatus(record.invocationId, stateOptions);
      if (!current.physical && !current.final)
        await markCheckRunPreparedSnapshotCustody(record.invocationId, record.nonce, 'unknown', stateOptions);
    } catch {
      // Preserve the stored snapshot paths and conservative state for later reconciliation.
    }
  }
}

/** Prepare once, persist the complete binding and private execution state, then expose its owner-only descriptor. */
export async function prepareCheckRunInvocation(
  args: CheckRunArguments,
  descriptorFile: string,
  dependencies: CheckRunDependencies = {},
  processEnvironment: NodeJS.ProcessEnv = process.env,
  signal?: AbortSignal,
): Promise<CheckRunPreparedDescriptor> {
  signal?.throwIfAborted();
  if (!isAbsolute(descriptorFile)) throw new Error('--descriptor must be an absolute private JSON path');
  const stateOptions: CheckRunStateOptions = dependencies.stateDirectory
    ? { stateDirectory: dependencies.stateDirectory }
    : {};
  const stateDirectory = checkRunSettlementStateDirectory(stateOptions);
  const absoluteDescriptor = resolve(descriptorFile);
  const descriptorDirectory = resolve(dirname(absoluteDescriptor));
  if (realpathSync(descriptorDirectory) !== descriptorDirectory)
    throw new Error('--descriptor path cannot use a symlinked parent directory');
  const directoryStats = lstatSync(descriptorDirectory);
  if (
    !directoryStats.isDirectory() ||
    directoryStats.isSymbolicLink() ||
    (directoryStats.mode & 0o077) !== 0 ||
    (typeof process.getuid === 'function' && directoryStats.uid !== process.getuid())
  )
    throw new Error('--descriptor parent must be an owner-private real directory');
  const candidateRoot = absoluteDirectory(args.workspace, '--workspace');
  const descriptorInside = relative(realpathSync(candidateRoot), realpathSync(descriptorDirectory));
  if (
    descriptorInside === '' ||
    (!descriptorInside.startsWith(`..${sep}`) && descriptorInside !== '..' && !isAbsolute(descriptorInside))
  )
    throw new CheckRunUnavailable('--descriptor must be outside the candidate workspace');
  try {
    lstatSync(absoluteDescriptor);
    throw new Error('--descriptor path already exists');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const stateInside = relative(candidateRoot, stateDirectory);
  if (stateInside === '' || (!stateInside.startsWith(`..${sep}`) && stateInside !== '..' && !isAbsolute(stateInside)))
    throw new CheckRunUnavailable('check-run: private invocation state must be outside the candidate workspace');
  const trustedRoot = resolve(import.meta.dir, '..');
  const invocationId = randomUUID();
  const snapshotScratch = join(trustedRoot, '.temp', `check-run-${invocationId}`);
  const snapshotAllocation = { scratch: snapshotScratch, workspace: join(snapshotScratch, 'workspace') };
  const preparationIntent: CheckRunPreparationIntent = {
    schema: 1,
    type: 'check-run-preparation-intent',
    invocationId,
    descriptor: absoluteDescriptor,
    candidateWorkspace: candidateRoot,
    snapshot: { ...snapshotAllocation, sourceSha256: null, inputFiles: [] },
  };
  return withCheckRunPreparationFence(invocationId, async (lockFd) => {
    if (!directoryIsAbsent(snapshotScratch) || !directoryIsAbsent(join(stateDirectory, `${invocationId}.json`)))
      throw new CheckRunUnavailable('check-run: preparation id is already in use');
    const intentReference = writeCheckRunPreparationIntent(
      checkRunPreparationIntentFile(absoluteDescriptor),
      preparationIntent,
    );
    let state: PreparedFinalRun | undefined;
    let journal: ReturnType<typeof readPreparationJournal> | undefined;
    let registration: Awaited<ReturnType<typeof registerCheckRunInvocation>> | undefined;
    try {
      writePreparationJournal(preparationIntent, stateDirectory, args.sourceRevision);
      journal = readPreparationJournal(invocationId, stateDirectory);
      state = await prepareFinalRun(args, processEnvironment, trustedRoot, false, signal, {
        ...snapshotAllocation,
        lockFd,
      });
      signal?.throwIfAborted();
      const custody = {
        ...stateOptions,
        candidateWorkspace: state.candidateRoot,
        snapshot: {
          workspace: state.snapshot.workspace,
          scratch: state.snapshot.scratch,
          sourceSha256: state.snapshot.sourceHash,
          inputFiles: state.snapshot.inputFiles,
        },
        returns: state.returns,
        descriptorFile: absoluteDescriptor,
      };
      registration = await registerCheckRunInvocation(state.binding, {
        ...custody,
        invocationId,
        preparationIntent: intentReference,
      });
      signal?.throwIfAborted();
      const descriptor = await persistCheckRunPreparedInvocation(registration, { ...custody, execution: state });
      await discardCheckRunPreparationIntent(invocationId, registration.nonce, stateOptions);
      signal?.throwIfAborted();
      journal.discard(stateOptions);
      return descriptor;
    } catch (error) {
      try {
        if (registration) {
          const current = await getCheckRunStatus(invocationId, stateOptions);
          await abandonClaimedPreparedInvocation(current, stateOptions, lockFd);
          journal?.discard(stateOptions);
        } else if (journal) {
          removeUnregisteredPreparation(journal, stateDirectory, stateOptions, lockFd);
        } else {
          removeCheckRunPreparationIntentFile(intentReference, candidateRoot, stateOptions);
        }
      } catch (cleanupError) {
        if (state) dependencies.onRetainSnapshot?.(state.snapshot);
        process.stderr.write(
          `check-run: prepared snapshot cleanup failed; retaining workspace=${snapshotAllocation.workspace}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}\n`,
        );
      }
      throw error;
    }
  });
}

/** Claim and execute the exact durable preparation named by a matching caller-established FD 3 identity. */
export async function runPreparedCheckRunInvocation(
  descriptorFile: string,
  dependencies: CheckRunDependencies = {},
  signal = new AbortController().signal,
  processEnvironment: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  if (!isAbsolute(descriptorFile)) throw new Error('--descriptor must be an absolute private JSON path');
  const descriptor = readCheckRunPreparedDescriptor(descriptorFile);
  const receiptChannel = parseReceiptChannel(processEnvironment);
  if (
    !receiptChannel?.invocationId ||
    receiptChannel.invocationId !== descriptor.invocationId ||
    receiptChannel.nonce !== descriptor.nonce
  )
    throw new CheckRunUnavailable('check-run: run-prepared requires the matching caller-established FD 3 identity');
  const stateOptions: CheckRunStateOptions = dependencies.stateDirectory
    ? { stateDirectory: dependencies.stateDirectory }
    : {};
  const claimed = await claimCheckRunPreparedInvocation(descriptorFile, stateOptions);
  let state: PreparedCheckRunState;
  let context: PreparedFinalRun;
  try {
    if (
      claimed.descriptor.invocationId !== receiptChannel.invocationId ||
      claimed.descriptor.nonce !== receiptChannel.nonce ||
      checkRunBindingHash(claimed.descriptor.binding) !== checkRunBindingHash(descriptor.binding)
    )
      throw new CheckRunUnavailable('check-run: descriptor changed during its authenticated claim');
    state = preparedStateFromUnknown(claimed.execution, claimed.record);
    const descriptorDirectory = resolve(dirname(resolve(descriptorFile)));
    if (realpathSync(descriptorDirectory) !== descriptorDirectory)
      throw new CheckRunUnavailable('check-run: prepared descriptor parent became a symlinked directory');
    const descriptorInside = relative(realpathSync(state.candidateRoot), realpathSync(descriptorDirectory));
    if (
      descriptorInside === '' ||
      (!descriptorInside.startsWith(`..${sep}`) && descriptorInside !== '..' && !isAbsolute(descriptorInside))
    )
      throw new CheckRunUnavailable('check-run: prepared descriptor is inside the candidate workspace');
    context = await validatePreparedAuthorities(state, claimed.record, processEnvironment);
  } catch (error) {
    await abandonClaimedPreparedInvocation(claimed.record, stateOptions);
    await discardCheckRunPreparedExecution(claimed.record.invocationId, claimed.record.nonce, stateOptions).catch(
      () => undefined,
    );
    throw error;
  }
  try {
    return await runCheckWithFinalSettlement(state.args, dependencies, signal, processEnvironment, {
      context,
      record: claimed.record,
    });
  } finally {
    await discardCheckRunPreparedExecution(claimed.record.invocationId, claimed.record.nonce, stateOptions).catch(
      () => undefined,
    );
  }
}

export type CheckRunPhysicalCleanupDependencies = {
  reconcileRemote?: typeof reconcileRemoteRun;
  reapTransport?: typeof reapRetainedTransportChild;
};

/** Cleanup authority is the retained invocation and host configuration, never a mutable candidate or producer tree. */
async function reconcileRegisteredPhysicalCleanup(
  initial: CheckRunInvocationRecord,
  hostsFile: string | undefined,
  stateOptions: CheckRunStateOptions,
  dependencies: CheckRunPhysicalCleanupDependencies,
): Promise<CheckRunInvocationRecord> {
  if (!initial.physical) throw new Error('cleanup-only reconciliation needs an original physical host and run');
  if (!hostsFile || !isAbsolute(hostsFile)) throw new Error('cleanup-only reconciliation needs an absolute hosts file');
  const stats = lstatSync(hostsFile);
  if (!stats.isFile() || stats.isSymbolicLink() || (await hashFile(hostsFile)) !== initial.binding.hostsSha256)
    throw new Error('cleanup-only host configuration differs from the retained invocation binding');
  const hosts = performanceHosts(readHosts(hostsFile));
  if (!hosts.some(({ name }) => name === initial.physical!.host))
    throw new Error('cleanup-only original host is absent from the bound performance host set');
  const remote = await (dependencies.reconcileRemote ?? reconcileRemoteRun)({
    hosts,
    physical: initial.physical,
    workspace: checkRunSettlementStateDirectory(stateOptions),
    returns: [], // The existing transport returns immediately without any artifact probe or restoration.
    expectedSourceSha256: initial.binding.sourceSha256,
    allowedHosts: [initial.physical.host],
    cleanupOnly: true,
  });
  const identity = initial.transportChild
    ? await (dependencies.reapTransport ?? reapRetainedTransportChild)(initial.transportChild)
    : 'unknown';
  const observed = reconcileCheckRunPhysicalCleanup(initial.physical, initial, remote, identity);
  if (observed.disposition !== 'physical-cleanup') return getCheckRunStatus(initial.invocationId, stateOptions);
  return acceptCheckRunPhysicalCleanup(initial.invocationId, observed.observation, stateOptions);
}

/** Reconcile one retained invocation by host/run identity; this path never allocates another run. */
export async function reconcileRegisteredCheckRun(
  invocationId: string,
  hostsFile?: string,
  stateOptions: CheckRunStateOptions & { cleanupOnly?: boolean } = {},
  dependencies: CheckRunPhysicalCleanupDependencies = {},
): Promise<CheckRunInvocationRecord> {
  let initial = await getCheckRunStatus(invocationId, stateOptions);
  if (initial.localRetirementSha256) return initial;
  if (initial.physicalCleanup && (stateOptions.cleanupOnly || (!initial.native && !initial.final))) return initial;
  if (stateOptions.cleanupOnly) {
    if (initial.final?.cleanup.disposition === 'settled' || initial.finalCustody?.reconciliation === 'settled')
      return initial;
    return reconcileRegisteredPhysicalCleanup(initial, hostsFile, stateOptions, dependencies);
  }
  if (
    initial.final &&
    (initial.final.cleanup.disposition === 'settled' || initial.finalCustody?.reconciliation === 'settled')
  )
    return reconcileCheckRunInvocation(invocationId, { ...stateOptions, force: true });
  if (initial.final && !initial.physical)
    return reconcileCheckRunInvocation(invocationId, { ...stateOptions, force: true });
  if (!initial.physical && initial.phase === 'cancelled' && initial.snapshotCustody === 'removed') return initial;
  if (!initial.final && !initial.physical) {
    await cancelCheckRunInvocation(initial.invocationId, initial.nonce, 15, stateOptions);
    initial = await getCheckRunStatus(invocationId, stateOptions);
    if (!initial.physical) {
      const cancelled = await reconcileCheckRunInvocation(invocationId, { ...stateOptions, force: true });
      if (!cancelled.snapshot || !cancelled.candidateWorkspace)
        return await getCheckRunStatus(invocationId, stateOptions);
      try {
        cleanupWorktree(cancelled.snapshot.workspace, cancelled.snapshot.scratch);
        if (existsSync(cancelled.snapshot.workspace) || existsSync(cancelled.snapshot.scratch))
          throw new CheckRunUnavailable('check-run: abandoned frozen workspace removal was not verified');
        return await markCheckRunPreparedSnapshotCustody(invocationId, cancelled.nonce, 'removed', stateOptions);
      } catch (error) {
        await setCheckRunUnknown(
          invocationId,
          cancelled.nonce,
          error instanceof Error ? error.message.slice(0, 512) : 'prepared snapshot cleanup failed',
          stateOptions,
        ).catch(() => undefined);
        await markCheckRunPreparedSnapshotCustody(invocationId, cancelled.nonce, 'unknown', stateOptions).catch(
          () => undefined,
        );
        return await getCheckRunStatus(invocationId, stateOptions);
      }
    }
  }
  if (!hostsFile || !isAbsolute(hostsFile))
    throw new Error('check-run reconciliation of a physical invocation needs an absolute hosts file');
  const selectedHostsFile = resolve(hostsFile);
  return reconcileCheckRunInvocation(invocationId, {
    ...stateOptions,
    force: true,
    reconcilePhysical: async (physical, record) => {
      const unknown = (reason: string) => ({ disposition: 'unknown' as const, reason });
      if (!record.snapshot || !record.candidateWorkspace)
        return unknown('frozen workspace or candidate identity is unavailable; original custody is retained');
      const hostsStats = lstatSync(selectedHostsFile);
      if (!hostsStats.isFile() || hostsStats.isSymbolicLink())
        return unknown('selected host configuration is not a regular trusted file');
      const [hostConfigurationHash, closureHash] = await Promise.all([
        hashFile(selectedHostsFile),
        trustedProducerClosureHash(resolve(import.meta.dir, '..')),
      ]);
      if (hostConfigurationHash !== record.binding.hostsSha256)
        return unknown('selected host configuration differs from the retained invocation binding');
      if (closureHash !== record.binding.producerClosureSha256)
        return unknown('trusted producer closure differs from the retained invocation binding');
      const approvedHosts = performanceHosts(readHosts(selectedHostsFile));
      if (!approvedHosts.some(({ name }) => name === physical.host))
        return unknown('original physical host is absent from the bound performance host set');
      if (!existsSync(record.snapshot.workspace) || (record.returns.length && !existsSync(record.candidateWorkspace)))
        return unknown('original frozen workspace or candidate workspace is unavailable');
      const candidateRoot = record.candidateWorkspace;
      if (record.returns.length === 0 && directoryIsAbsent(candidateRoot)) assertExactSnapshotWorktree(record);
      const snapshot = { workspace: record.snapshot.workspace, sourceHash: record.binding.sourceSha256 };
      const artifactSourceMatches = async () =>
        (await inputFingerprint(snapshot.workspace, workspaceFiles(snapshot.workspace), record.returns)) ===
          snapshot.sourceHash &&
        (await currentCandidateFingerprint(candidateRoot, snapshot.workspace, record.returns)) === snapshot.sourceHash;
      const canRestoreOutputs = record.returns.length > 0 && (await artifactSourceMatches().catch(() => false));

      const remote = await reconcileRemoteRun({
        hosts: approvedHosts,
        physical,
        workspace: record.snapshot.workspace,
        returns: record.returns,
        expectedSourceSha256: record.binding.sourceSha256,
        allowedHosts: approvedHosts.map(({ name }) => name),
      });
      const originalTransportIdentity = record.transportChild
        ? await reapRetainedTransportChild(record.transportChild)
        : 'unknown';
      const originalTransportReaped = originalTransportIdentity === 'gone-or-replaced';
      const reconciledRemote = {
        ...remote,
        transportChildReaped: remote.transportChildReaped && originalTransportReaped,
      };
      if (!remote.native) return reconcileCheckRunPhysicalCleanup(physical, record, remote, originalTransportIdentity);
      const remoteNativeDigest = checkRunNativeReceiptDigest(remote.native);
      if (
        record.native &&
        (record.native.exitCode !== remote.native.exitCode ||
          record.native.lifetimeFailure !== (remote.native.lifetimeFailure !== null) ||
          record.native.receiptSha256 !== remoteNativeDigest)
      )
        return {
          ...unknown('original host native outcome differs from the retained terminal event'),
          transportIdentity: originalTransportIdentity,
        };
      const prepared = finalPreparedInputs(remote.preparedInputs);
      if (
        record.final?.preparedInputs.status === 'verified' &&
        JSON.stringify(record.final.preparedInputs) !== JSON.stringify(prepared)
      )
        return unknown('physical reconciliation differs from the original verified prepared inputs');

      let local: ReturnedOutputResult | undefined;
      let returnFailure: unknown;
      if (canRestoreOutputs) {
        try {
          const stage = join(record.snapshot.scratch, 'reconciled-returns');
          rmSync(stage, { recursive: true, force: true });
          local = await copyReturnedOutputs(
            record.snapshot.workspace,
            candidateRoot,
            stage,
            physical.run,
            record.returns,
            {
              expected: callerReturnState(
                {
                  ...record.snapshot,
                  sourceHash: record.snapshot.sourceSha256,
                },
                candidateRoot,
                record.returns,
                physical.run,
              ),
              checkpoint: (outputs) =>
                checkpointCallerReturns(
                  {
                    scratch: record.snapshot!.scratch,
                    sourceHash: record.snapshot!.sourceSha256,
                  },
                  candidateRoot,
                  record.returns,
                  physical.run,
                  outputs,
                ),
              validateSource: async () => {
                if (
                  remote.preparedInputs?.sourceSha256 !== record.binding.sourceSha256 ||
                  !(await settlementSourceMatches(
                    candidateRoot,
                    snapshot,
                    record.returns,
                    Boolean(record.binding.sourceMode),
                  ))
                )
                  throw new CheckRunUnavailable('check-run: reconciled tree lacks matching physical prepared custody');
              },
            },
            {
              manifest: remote.returns,
              terminal: {
                host: physical.host,
                run: physical.run,
                sourceSha256: record.binding.sourceSha256,
                exitCode: remote.native.exitCode,
              },
            },
          );
        } catch (error) {
          returnFailure = error;
        }
      } else if (record.returns.length) {
        returnFailure = new CheckRunUnavailable(
          'check-run: retained source changed before reconciliation output restoration',
        );
      }
      const returnDisposition = finalReturns(remote.returns, record.binding.returnsSha256, local, record.returns);
      let source: CheckRunCleanupDisposition['source'] = 'unknown';
      try {
        source = (await settlementSourceMatches(
          candidateRoot,
          snapshot,
          record.returns,
          Boolean(record.binding.sourceMode),
        ))
          ? 'verified'
          : 'changed';
      } catch {
        source = 'unknown';
      }
      if (prepared.status !== 'verified' || prepared.sourceSha256 !== record.binding.sourceSha256)
        returnFailure ??= new CheckRunUnavailable(
          'check-run: retained prepared-input evidence is unavailable or mismatched',
        );
      const prior = record.final;
      if (
        prior &&
        ['empty', 'restored'].includes(prior.returns.status) &&
        JSON.stringify(prior.returns) !== JSON.stringify(returnDisposition)
      )
        return unknown('physical reconciliation differs from the original verified returned artifacts');
      const returnComplete = returnDisposition.status === 'empty' || returnDisposition.status === 'restored';
      let localWorktree: CheckRunCleanupDisposition['localWorktree'] = 'retained';
      if (
        remoteCleanupIsVerified(remote) &&
        reconciledRemote.transportChildReaped &&
        source === 'verified' &&
        prepared.status === 'verified' &&
        returnComplete &&
        !returnFailure
      ) {
        try {
          cleanupWorktree(record.snapshot.workspace, record.snapshot.scratch);
          localWorktree =
            !existsSync(record.snapshot.workspace) && !existsSync(record.snapshot.scratch) ? 'removed' : 'unknown';
        } catch {
          localWorktree = existsSync(record.snapshot.workspace) ? 'retained' : 'unknown';
        }
      }
      const cleanupFailures = [
        ...remote.cleanup.failures,
        ...(!remoteCleanupIsVerified(remote) ? ['remote cleanup is unverified'] : []),
        ...(reconciledRemote.transportChildReaped ? [] : ['original transport child is unverified']),
      ].slice(0, 64);
      const cleanup = finalCleanup(
        reconciledRemote,
        source,
        localWorktree,
        cleanupFailures,
        prepared,
        returnDisposition,
      );
      const primaryFailures = returnFailure
        ? [returnFailure instanceof Error ? returnFailure.message.slice(0, 512) : 'returns restoration failed']
        : [];
      const final = createCheckRunFinalSettlement({
        invocationId: record.invocationId,
        nonce: record.nonce,
        binding: record.binding,
        physical,
        native: {
          exitCode: remote.native.exitCode,
          lifetimeFailure: remote.native.lifetimeFailure !== null,
          receiptSha256: remoteNativeDigest,
        },
        preparedInputs: prepared,
        returns: returnDisposition,
        cleanup,
        failures: { primary: primaryFailures, cleanup: cleanupFailures },
      });
      return { disposition: 'settled', final, transportIdentity: originalTransportIdentity };
    },
  });
}

type PreparationJournal = ReturnType<typeof readPreparationJournal>;
type PreparationIntent = ReturnType<typeof readCheckRunPreparationIntentReference>;

function preparationRoot(scratch: string): string {
  const parent = dirname(scratch);
  return basename(parent) === '.temp' ? dirname(parent) : resolve(import.meta.dir, '..');
}

/** Called only while the producer's allocation fence is held. Re-read custody before deleting anything. */
function removeUnregisteredPreparation(
  preparation: PreparationJournal | PreparationIntent,
  stateDirectory: string,
  stateOptions: CheckRunStateOptions,
  lockFd: number,
) {
  const { intent, reference } = preparation;
  const { scratch, workspace } = intent.snapshot;
  const journal = 'discard' in preparation ? preparation : undefined;
  if (
    !directoryIsAbsent(intent.descriptor) ||
    ['.json', '.prepared.json', '.cancel.json'].some(
      (suffix) => !directoryIsAbsent(join(stateDirectory, `${intent.invocationId}${suffix}`)),
    )
  )
    throw new CheckRunUnavailable('check-run: registered or exposed preparation needs invocation reconciliation');
  const hasIntent = !directoryIsAbsent(reference.file);
  if (hasIntent) {
    if (
      !lstatSync(reference.file).isFile() ||
      readCheckRunPreparationIntentReference(reference.file).reference.sha256 !== reference.sha256
    )
      throw new CheckRunUnavailable('check-run: preparation intent changed before cleanup');
  } else if (!journal) throw new CheckRunUnavailable('check-run: preparation intent is unavailable');

  const candidate = intent.candidateWorkspace;
  if (!journal || !directoryIsAbsent(candidate)) {
    absoluteDirectory(candidate, '--workspace');
    if (
      journal &&
      (realpathSync(candidate) !== candidate ||
        git(candidate, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !== journal.common)
    )
      throw new CheckRunUnavailable('check-run: preparation candidate changed Git repository');
  }
  const inside = relative(candidate, scratch);
  if (inside === '' || (!inside.startsWith(`..${sep}`) && inside !== '..' && !isAbsolute(inside)))
    throw new CheckRunUnavailable('check-run: snapshot intent is inside its candidate workspace');
  if (basename(scratch) !== `check-run-${intent.invocationId}` || resolve(scratch) !== scratch)
    throw new CheckRunUnavailable('check-run: snapshot allocation differs from its preparation id');
  const parent = dirname(scratch);
  if (!directoryIsAbsent(parent) && (realpathSync(parent) !== parent || !lstatSync(parent).isDirectory()))
    throw new CheckRunUnavailable('check-run: snapshot intent parent is not canonical');
  if (!directoryIsAbsent(scratch)) {
    const stats = lstatSync(scratch);
    if (
      !stats.isDirectory() ||
      (stats.mode & 0o077) !== 0 ||
      (typeof process.getuid === 'function' && stats.uid !== process.getuid()) ||
      readdirSync(scratch).some((name) => name !== 'workspace' && name !== 'caller-return-state.json')
    )
      throw new CheckRunUnavailable('check-run: snapshot intent scratch directory is not the private allocation');
    const marker = lstatSync(join(scratch, 'caller-return-state.json'), { throwIfNoEntry: false });
    if (marker && (!marker.isFile() || marker.nlink !== 1 || marker.uid !== stats.uid || (marker.mode & 0o077) !== 0))
      throw new CheckRunUnavailable('check-run: caller return marker is not an owner-private file');
    if (!directoryIsAbsent(workspace)) {
      if (
        journal &&
        (realpathSync(workspace) !== workspace ||
          git(workspace, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !== journal.common ||
          git(workspace, ['rev-parse', '--verify', 'HEAD^{commit}']) !== journal.sourceRevision ||
          gitResult(workspace, ['symbolic-ref', '--quiet', 'HEAD']).exitCode !== 1)
      )
        throw new CheckRunUnavailable('check-run: incomplete worktree differs from its preparation journal');
      cleanupWorktree(workspace, scratch, lockFd);
    } else {
      rmSync(scratch, { recursive: true });
    }
  }
  if (
    !directoryIsAbsent(workspace) ||
    !directoryIsAbsent(scratch) ||
    (journal && gitList(journal.common, ['worktree', 'list', '--porcelain', '-z']).includes(`worktree ${workspace}`))
  )
    throw new CheckRunUnavailable('check-run: pre-exposure snapshot removal was not verified');
  if (hasIntent) {
    if (journal)
      removePrivateFileReference(
        reference,
        CHECK_RUN_PREPARED_DESCRIPTOR_MAX_BYTES,
        'preparation intent',
        stateOptions,
      );
    else removeCheckRunPreparationIntentFile(reference, candidate, stateOptions);
  }
  journal?.discard(stateOptions);
  return {
    schema: 1,
    type: 'check-run-preparation-reconciliation',
    invocationId: intent.invocationId,
    snapshotCustody: 'removed',
    preparationIntent: 'removed',
  } as const;
}

/** An interrupted registration can leave a second preparation reference. Only the record owns that snapshot. */
function releaseRegisteredPreparation(
  record: CheckRunInvocationRecord,
  stateOptions: CheckRunStateOptions,
  trustedRoot: string,
): void {
  if (directoryIsAbsent(checkRunPreparationJournalFile(record.invocationId, trustedRoot))) return;
  const journal = readPreparationJournal(
    record.invocationId,
    checkRunSettlementStateDirectory(stateOptions),
    trustedRoot,
  );
  if (
    record.candidateWorkspace !== journal.intent.candidateWorkspace ||
    record.snapshot?.scratch !== journal.intent.snapshot.scratch ||
    record.snapshot.workspace !== journal.intent.snapshot.workspace ||
    record.binding.sourceRevision !== journal.sourceRevision ||
    (record.descriptor && record.descriptor.file !== journal.intent.descriptor) ||
    (record.preparationIntent &&
      (record.preparationIntent.file !== journal.reference.file ||
        record.preparationIntent.sha256 !== journal.reference.sha256))
  )
    throw new CheckRunUnavailable('check-run: preparation journal differs from registered snapshot custody');
  journal.discard(stateOptions);
}

/** The trusted driver's journal survives removal of the caller and its private descriptor directory. */
export async function reconcileUnregisteredCheckRunPreparation(
  invocationId: string,
  stateOptions: CheckRunStateOptions = {},
) {
  const id = invocationId.toLowerCase();
  return withCheckRunPreparationFence(id, async (lockFd) => {
    const directory = checkRunSettlementStateDirectory(stateOptions);
    if (!directoryIsAbsent(join(directory, `${id}.json`))) {
      releaseRegisteredPreparation(
        await getCheckRunStatus(id, stateOptions),
        stateOptions,
        resolve(import.meta.dir, '..'),
      );
      throw new CheckRunUnavailable(`check-run: preparation is registered; use reconcile ${id}`);
    }
    const journal = readPreparationJournal(id, directory);
    return removeUnregisteredPreparation(journal, directory, stateOptions, lockFd);
  });
}

/** Recover a pre-exposure snapshot intent, or route an exposed descriptor to its original invocation. */
export async function reconcileCheckRunPreparationIntent(
  descriptorFile: string,
  hostsFile?: string,
  stateOptions: CheckRunStateOptions = {},
): Promise<CheckRunInvocationRecord | ReturnType<typeof removeUnregisteredPreparation>> {
  if (!isAbsolute(descriptorFile)) throw new Error('--descriptor must be an absolute private JSON path');
  const absoluteDescriptor = resolve(descriptorFile);
  if (!directoryIsAbsent(absoluteDescriptor)) {
    if (!lstatSync(absoluteDescriptor).isFile())
      throw new CheckRunUnavailable('check-run: prepared descriptor is not a regular file');
    const { descriptor, reference } = readCheckRunPreparedDescriptorReference(absoluteDescriptor);
    const record = await getCheckRunStatus(descriptor.invocationId, stateOptions);
    if (
      record.nonce !== descriptor.nonce ||
      checkRunBindingHash(record.binding) !== checkRunBindingHash(descriptor.binding) ||
      !record.descriptor ||
      record.descriptor.file !== reference.file ||
      record.descriptor.sha256 !== reference.sha256 ||
      !record.snapshot
    )
      throw new CheckRunUnavailable('check-run: exposed descriptor differs from the retained invocation');
    const trustedRoot = preparationRoot(record.snapshot.scratch);
    await withCheckRunPreparationFence(
      record.invocationId,
      () => {
        if (readCheckRunPreparedDescriptorReference(absoluteDescriptor).reference.sha256 !== reference.sha256)
          throw new CheckRunUnavailable('check-run: exposed descriptor changed before reconciliation');
        releaseRegisteredPreparation(record, stateOptions, trustedRoot);
      },
      trustedRoot,
    );
    return reconcileRegisteredCheckRun(descriptor.invocationId, hostsFile, stateOptions);
  }

  const intentFile = checkRunPreparationIntentFile(absoluteDescriptor);
  if (!lstatSync(intentFile).isFile()) throw new CheckRunUnavailable('check-run: invalid preparation intent file');
  const original = readCheckRunPreparationIntentReference(intentFile);
  const { intent, reference } = original;
  const trustedRoot = preparationRoot(intent.snapshot.scratch);
  const removed = await withCheckRunPreparationFence(
    intent.invocationId,
    async (lockFd) => {
      if (readCheckRunPreparationIntentReference(intentFile).reference.sha256 !== reference.sha256)
        throw new CheckRunUnavailable('check-run: preparation intent changed before reconciliation');
      const directory = checkRunSettlementStateDirectory(stateOptions);
      if (!directoryIsAbsent(join(directory, `${intent.invocationId}.json`))) {
        const record = await getCheckRunStatus(intent.invocationId, stateOptions);
        if (
          record.candidateWorkspace !== intent.candidateWorkspace ||
          !record.preparationIntent ||
          record.preparationIntent.file !== reference.file ||
          record.preparationIntent.sha256 !== reference.sha256 ||
          !record.snapshot ||
          record.snapshot.workspace !== intent.snapshot.workspace ||
          record.snapshot.scratch !== intent.snapshot.scratch ||
          (intent.snapshot.sourceSha256 !== null && record.snapshot.sourceSha256 !== intent.snapshot.sourceSha256)
        )
          throw new CheckRunUnavailable('check-run: preparation intent differs from the durable snapshot custody');
        releaseRegisteredPreparation(record, stateOptions, trustedRoot);
        return null;
      }
      const preparation = directoryIsAbsent(checkRunPreparationJournalFile(intent.invocationId, trustedRoot))
        ? original
        : readPreparationJournal(intent.invocationId, directory, trustedRoot);
      if (preparation.reference.file !== reference.file || preparation.reference.sha256 !== reference.sha256)
        throw new CheckRunUnavailable('check-run: preparation intent differs from the trusted driver journal');
      return removeUnregisteredPreparation(preparation, directory, stateOptions, lockFd);
    },
    trustedRoot,
  );
  return removed ?? reconcileRegisteredCheckRun(intent.invocationId, hostsFile, stateOptions);
}

export type CheckRunTransportIdentityDependencies = {
  platform?: string;
  readBootId?: () => string;
  readProcStat?: (pid: number) => string;
  sendSignal?: (pid: number, signal: NodeJS.Signals) => void;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  pollIntervalMs?: number;
  termTimeoutMs?: number;
  killTimeoutMs?: number;
};

/** Reap only a positively identified Linux child; identity uncertainty never grants signal authority. */
export async function reapRetainedTransportChild(
  identity: CheckRunTransportChildIdentity,
  dependencies: CheckRunTransportIdentityDependencies = {},
): Promise<'live-same' | 'gone-or-replaced' | 'unknown'> {
  const platform = dependencies.platform ?? process.platform;
  if (platform !== 'linux') return 'unknown';
  const readBootId = dependencies.readBootId ?? (() => readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim());
  const readProcStat = dependencies.readProcStat ?? ((pid: number) => readFileSync(`/proc/${pid}/stat`, 'utf8'));
  const sendSignal = dependencies.sendSignal ?? ((pid, selectedSignal) => process.kill(pid, selectedSignal));
  const now = dependencies.now ?? Date.now;
  const pollIntervalMs = Math.max(1, Math.min(dependencies.pollIntervalMs ?? 50, 1000));
  const termTimeoutMs = Math.max(0, Math.min(dependencies.termTimeoutMs ?? 10_000, 10_000));
  const killTimeoutMs = Math.max(0, Math.min(dependencies.killTimeoutMs ?? 10_000, 10_000));
  const sleep =
    dependencies.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));

  const observe = (): 'live-same' | 'gone-or-replaced' | 'unknown' => {
    let bootId: string | null = null;
    try {
      const selected = readBootId().trim();
      if (/^[0-9a-f-]{36}$/i.test(selected)) bootId = selected;
    } catch {
      // A boot-ID read failure is uncertainty, not evidence of process absence.
    }
    if (bootId !== null && bootId !== identity.bootId) return 'gone-or-replaced';

    let stat: string;
    try {
      stat = readProcStat(identity.pid);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'gone-or-replaced';
      return 'unknown';
    }
    const commandEnd = stat.lastIndexOf(')');
    const prefix = stat.slice(0, commandEnd + 1);
    const fields =
      commandEnd >= 0
        ? stat
            .slice(commandEnd + 1)
            .trim()
            .split(/\s+/)
        : [];
    if (
      !new RegExp(`^${identity.pid} \\(.+\\)$`).test(prefix) ||
      fields.length < 20 ||
      !/^[A-Za-z]$/.test(fields[0] ?? '') ||
      !/^\d+$/.test(fields[19] ?? '')
    )
      return 'unknown';
    if (fields[19] !== identity.start) return 'gone-or-replaced';
    if (bootId === null) return 'unknown';
    return 'live-same';
  };

  const signalExact = (signal: NodeJS.Signals): 'live-same' | 'gone-or-replaced' | 'unknown' => {
    const state = observe();
    if (state !== 'live-same') return state;
    try {
      sendSignal(identity.pid, signal);
      return 'live-same';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return 'gone-or-replaced';
      return 'unknown';
    }
  };

  const waitForExit = async (milliseconds: number): Promise<'live-same' | 'gone-or-replaced' | 'unknown'> => {
    const deadline = now() + milliseconds;
    const maxPolls = Math.ceil(milliseconds / pollIntervalMs) + 1;
    for (let poll = 0; poll < maxPolls; poll += 1) {
      const state = observe();
      if (state !== 'live-same') return state;
      if (now() >= deadline) return 'live-same';
      try {
        await sleep(Math.min(pollIntervalMs, Math.max(0, deadline - now())));
      } catch {
        return 'unknown';
      }
    }
    return observe();
  };

  try {
    const term = signalExact('SIGTERM');
    if (term !== 'live-same') return term;
    const afterTerm = await waitForExit(termTimeoutMs);
    if (afterTerm !== 'live-same') return afterTerm;
    const kill = signalExact('SIGKILL');
    if (kill !== 'live-same') return kill;
    return await waitForExit(killTimeoutMs);
  } catch {
    return 'unknown';
  }
}

function usage(): string {
  return [
    'Usage:',
    '  bun scripts/check-run.ts --hosts <absolute-hosts-json> --workspace <absolute-candidate-root> --cwd <workspace-relative-directory> --source-revision <full-candidate-commit> --env-file <absolute-environment-json> [--returns <workspace-relative-path>]... -- <original-argv...>',
    '  bun scripts/check-run.ts prepare --descriptor <absolute-private-json> <existing-check-arguments...>',
    '  bun scripts/check-run.ts run-prepared --descriptor <absolute-private-json>',
  ].join('\n');
}

export async function runCheckRunCli(
  argv: readonly string[],
  dependencies: CheckRunDependencies = {},
  processEnvironment: NodeJS.ProcessEnv = process.env,
  signal = new AbortController().signal,
): Promise<number> {
  try {
    const [operation, ...remaining] = argv;
    if (operation === 'prepare') {
      const separator = remaining.indexOf('--');
      const optionsEnd = separator < 0 ? remaining.length : separator;
      const descriptorAt = remaining.slice(0, optionsEnd).indexOf('--descriptor');
      if (descriptorAt < 0 || descriptorAt + 1 >= optionsEnd)
        throw new Error('prepare requires --descriptor <absolute-private-json>');
      const descriptorFile = remaining[descriptorAt + 1]!;
      const checkArgs = [...remaining.slice(0, descriptorAt), ...remaining.slice(descriptorAt + 2)];
      const descriptor = await prepareCheckRunInvocation(
        parseCheckRunArguments(checkArgs),
        descriptorFile,
        dependencies,
        processEnvironment,
        signal,
      );
      process.stdout.write(`${JSON.stringify(descriptor)}\n`);
      return 0;
    }
    if (operation === 'run-prepared') {
      if (remaining.length !== 2 || remaining[0] !== '--descriptor')
        throw new Error('run-prepared requires exactly --descriptor <absolute-private-json>');
      return await runPreparedCheckRunInvocation(remaining[1]!, dependencies, signal, processEnvironment);
    }
    return await runCheck(parseCheckRunArguments(argv), dependencies, signal, processEnvironment);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.error(usage());
    return error instanceof CheckRunUnavailable ? error.exitCode : 2;
  }
}

if (import.meta.main) {
  const controller = new AbortController();
  const cancellation = executionCancellationFromEnvironment();
  let durableCancel: ((signal: 1 | 2 | 15) => Promise<void>) | undefined;
  let received: 1 | 2 | 15 | undefined;
  for (const [name, number] of [
    ['SIGHUP', 1],
    ['SIGINT', 2],
    ['SIGTERM', 15],
  ] as const) {
    process.on(name, () => {
      received ??= number;
      if (durableCancel) {
        void durableCancel(number).finally(() => controller.abort());
      } else {
        if (cancellation) requestExecutionCancellation(cancellation, number);
        controller.abort();
      }
    });
  }
  process.exitCode = await runCheckRunCli(
    process.argv.slice(2),
    { onDurableCancellationReady: (cancel) => (durableCancel = cancel) },
    process.env,
    controller.signal,
  );
  if (received !== undefined) process.exitCode = 128 + received;
}
