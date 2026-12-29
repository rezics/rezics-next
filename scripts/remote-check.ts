#!/usr/bin/env bun
import { checkHostPressureProgram } from './check-host-pressure.ts';
// Runs a command against a copy of a workspace on a development check host, so the check's containers and test lanes
// run inside an admitted, resource-bounded check run, including loopback placement.
// Runs share the host package cache through hardlinks. An in-place write into an installed package fails the run and
// removes its cache entry; patch dependencies through patchedDependencies in package.json, never at run time.
//
// A short run (one slot, estimated at no more than 120,000 ms, and not a gate) waits at most one short run per host.
// Each host keeps one slot as express capacity, so its ordinary capacity is one slot lower.
// Gates retain their reserved capacity. A fitting landing waiter gets its requested slots first for one configured
// poll; ordinary work can use the remaining capacity, and a stale or ineligible landing waiter cannot hold it back.
// Multi-slot waiters reserve their requested capacity after landing's opportunity. Short runs may still use express.

// Waiter order is gate, landing, multi-slot, ordinary. While a gate waits, non-gate runs leave its reserved slots
// free; a landing waiter gets one admission poll of first opportunity, then eligible work can backfill. Short runs may
// still use the express slot. A waiter starts once the runs holding its slots when it began waiting have ended.
// A non-gate run requesting more than one slot reserves its slot count on the host where it can start soonest: among
// hosts with enough ordinary capacity and measured resource headroom to reach its request, it chooses the one with
// the fewest busy ordinary slots; if none can reach it yet, it chooses the least busy eligible host. Other non-gate
// runs leave those slots free, except that short runs may still use express. Multi-slot waiters on one host start in
// order. A waiting multi-slot run starts once the runs that held its slots when it began waiting have ended and the
// waiters ahead of it have started, when no gate is waiting there.
//
//   KERNEL_CHECK_REMOTE=<hosts file> bun scripts/remote-check.ts [--cwd <directory>] [--slots <n>] [--estimate-ms <n>] [--max-ms <n>] [--gate] <workspace> -- <command...>
//
// The hosts file is local configuration: { "hosts": [{ name, address, identity, memoryMaxGiB, memoryPerRunGiB, cpuQuotaPercent, slots, processorsPerSlot, performance: true, dependencyArtifactBudgetBytes, freeDiskFloorBytes }] }.
// The command runs in <directory> (relative to the workspace root, default the root) after `bun install`, inside the
// host's capped systemd slice, and its exit code is this script's exit code. The workspace uploads before a run takes
// <n> slots (default 1) on that host; those slots cover only the remote command, not upload, output retrieval or cleanup.
// Admission depends on free slots, held memory reservations, per-run MemoryMax packing, slice headroom that counts
// inactive file cache, and free disk. Each run has a nested slice shared with its containers, MemoryMax (default 6 GiB,
// host memoryPerRunGiB) and MemorySwapMax 0; its cpu.stat and memory.peak report CPU seconds, average cores and peak
// memory. A host with memoryMaxGiB 28 and 6 GiB per run therefore takes at most 4 concurrent runs.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import {
  acquireHostControl,
  captureSshReply,
  clearPlacementProbeTimeout,
  collectSshStderr,
  scrubSshDiagnostic,
  SSH_DIAGNOSTIC_TAIL_BYTES,
  DEFAULT_CONTROL_PROBE_TIMEOUT_MS,
  notePlacementProbeTimeout,
  recoverHungHostMaster,
  reapOwnedSshTransport,
  releaseHostControl,
  rsyncRemoteShell,
  spawnOwnedSshTransport,
  sshControlDirectory,
  sshControlOptions,
  sshExecutable,
  type HostControlLease,
  type OwnedSshTransport,
} from './check-ssh.ts';

export { controlSocketDirectoryPath, sshControlDirectory, unixListenerFits } from './check-ssh.ts';
export { DEFAULT_CONTROL_PROBE_TIMEOUT_MS };
import {
  appendFileSync,
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  currentCheckSourceManifest,
  workspaceFiles,
  EMPTY_DIRECTORY_DIGEST,
  REMOTE_TRANSPORT_FAILURE,
} from './check-source.ts';
export { workspaceFiles, EMPTY_DIRECTORY_DIGEST, REMOTE_TRANSPORT_FAILURE } from './check-source.ts';
import type { CheckGitPublication } from './check-git.ts';
import { PREPARED_INPUT_MAX_BYTES, PREPARED_INPUT_MAX_FILES } from './check-prepared-input-bounds.ts';
import {
  CHECK_ARTIFACTS_MAX_BYTES,
  CHECK_ARTIFACTS_MAX_FILES,
  validateArtifactDeclarations,
} from './check-artifacts.ts';
import {
  KERNEL_CLIENT_OUTPUT,
  OUTPUT_TREE_TRANSPORT_BYTES,
  hasOutputTreeReturn,
  outputTreeInputExclusions,
  outputTreeProfile,
  outputTreeTransportCandidates,
  receiveOutputTrees,
  readOutputTreeFile,
  safeOutputTreePath,
  type OutputTreeBinding,
} from './check-output-tree.ts';
import {
  CHECK_HOST_SUPERVISOR_MARKER_SCHEMA,
  checkHostRunSliceUnitName,
  checkHostScopeUnitStem,
  CHECK_HOST_NAME_PATTERN,
  performanceHosts,
} from './check-placement.ts';
import {
  CHECK_HOST_DUMP_CACHE,
  CROSS_MEDIA_DUMP_CACHE_ENV,
  assertPinnedCrossMediaDumpCache,
  commandNeedsCrossMediaDumpCache,
  crossMediaDumpCacheRoot,
  dumpCacheRsyncArgs,
  hostDumpExtractScript,
} from './cross-media-dump-cache.ts';
import {
  publishRemoteRunEvidence,
  readRemoteRunEvidence,
  remoteRunCustodyUpdateLimit,
  readJsonFile,
  writeAtomicJson,
  type CheckRemoteAttempt,
  type CheckRemotePhysicalCleanup,
  type CheckRemoteRunCustody,
} from './check-custody.ts';

/** Exact root-relative files owned by the remote-check producer lifecycle. */
export const REMOTE_CHECK_PRODUCER_CONTROL_FILES = [
  '.alive',
  '.bun-install-complete',
  '.command-result',
  '.command-result.pending',
  '.preparation-started',
  '.owned-cleanup-incomplete.json',
  '.owned-cleanup-incomplete.json.pending',
  '.owned-resources-incomplete.json',
  '.owned-resources-incomplete.json.pending',
  '.remote-check-slot-count',
  '.remote-check-supervisor',
  '.remote-check-supervisor.pending',
  '.resource-terminal-ready',
  '.resource-terminal-sampled',
  'command-phases.tsv',
  'command-started',
  'exit-status',
  'exit-status.pending',
  'physical-resources.json',
  'physical-resources.json.pending',
  'preparation-install.json',
  'preparation-status.json',
  'run-lifetime-status.json',
  'run-lifetime-status.json.pending',
] as const;

/** Exact root-relative mutable runtime cache owned by the pinned Bun producer. */
export const REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES = ['bun-runtime-transpiler-cache'] as const;

/** Run-local scratch paths are excluded separately from the root control namespace. */
const REMOTE_CHECK_RUN_SCRATCH_PATHS = ['.temp/check-host', '.temp/node-compile-cache'] as const;

/** One v1 producer receipt contract is embedded in both install and prepared-source verification. */
export const installReceiptContractPython = String.raw`import math,re
INSTALL_RECEIPT_REQUIRED_FIELDS=('schema','host','run','cache','nativeCache','key','packages','nativeChecks')
INSTALL_RECEIPT_OPTIONAL_FIELDS=('installerSeconds','phaseSeconds')
INSTALL_RECEIPT_FIELDS=INSTALL_RECEIPT_REQUIRED_FIELDS+INSTALL_RECEIPT_OPTIONAL_FIELDS
INSTALL_RECEIPT_ABSENT=object()

def make_install_receipt(host,run,cache,native_cache,key,packages,native_checks,installer_seconds=INSTALL_RECEIPT_ABSENT,phase_seconds=INSTALL_RECEIPT_ABSENT):
    installed=dict(zip(INSTALL_RECEIPT_REQUIRED_FIELDS,(1,host,run,cache,native_cache,key,packages,native_checks)))
    if installer_seconds is not INSTALL_RECEIPT_ABSENT: installed['installerSeconds']=installer_seconds
    if phase_seconds is not INSTALL_RECEIPT_ABSENT: installed['phaseSeconds']=phase_seconds
    return installed

def valid_install_shape(installed):
    return (isinstance(installed,dict) and set(INSTALL_RECEIPT_REQUIRED_FIELDS)<=set(installed) and
        set(installed)<=set(INSTALL_RECEIPT_FIELDS))

def valid_install_timing(installed,maximum_seconds):
    def duration(value):
        return type(value) in (int,float) and 0<=value<=maximum_seconds and math.isfinite(value)
    if 'installerSeconds' in installed and installed['installerSeconds'] is not None and not duration(installed['installerSeconds']):
        return False
    if 'phaseSeconds' not in installed: return True
    phases=installed['phaseSeconds']
    return (isinstance(phases,dict) and len(phases)<=64 and all(
        isinstance(name,str) and re.fullmatch(r'[a-z-]{1,64}',name) and duration(elapsed)
        for name,elapsed in phases.items()))
`;

const REMOTE_CHECK_PRODUCER_CONTROL_FILES_JSON = JSON.stringify(REMOTE_CHECK_PRODUCER_CONTROL_FILES);
const REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES_JSON = JSON.stringify(REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES);
const REMOTE_CHECK_RUN_SCRATCH_PATHS_JSON = JSON.stringify(REMOTE_CHECK_RUN_SCRATCH_PATHS);
const REMOTE_CHECK_SUPERVISOR_MARKER_SCHEMA_JSON = JSON.stringify(CHECK_HOST_SUPERVISOR_MARKER_SCHEMA);

type ExpectedSourceManifest = NonNullable<RemoteCheck['expectedSourceManifest']>;

function isSafeSourcePath(path: unknown): path is string {
  if (
    typeof path !== 'string' ||
    path.length === 0 ||
    Buffer.byteLength(path) > 1024 ||
    path.startsWith('/') ||
    /^[A-Za-z]:/.test(path) ||
    /[\\\\\0\r\n]/.test(path) ||
    path.split('/').some((part) => part === '' || part === '.' || part === '..')
  )
    return false;
  return true;
}

function collidesWithProducerControl(path: string): boolean {
  const namespaces = [
    ...REMOTE_CHECK_PRODUCER_CONTROL_FILES,
    ...REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES,
    ...REMOTE_CHECK_RUN_SCRATCH_PATHS,
  ];
  return namespaces.some(
    (reserved) => path === reserved || path.startsWith(`${reserved}/`) || reserved.startsWith(`${path}/`),
  );
}

/** Reject candidate upload names before any run control can overwrite a same-name candidate path. */
export function validateCandidateUploadPaths(paths: readonly string[]): void {
  for (const path of paths) {
    if (!isSafeSourcePath(path) || collidesWithProducerControl(path))
      throw new Error(`remote-check: candidate upload path is invalid or reserved: ${String(path)}`);
  }
}

/** Validate generic source evidence before a manifest is staged or any candidate bytes are uploaded. */
export function validateExpectedSourceManifest(manifest: ExpectedSourceManifest, expectedSourceSha256?: string): void {
  if (
    !manifest ||
    Object.keys(manifest).sort().join(',') !== 'deleted,entries,head,indexTree,sourceSha256' ||
    !/^[a-f0-9]{64}$/.test(manifest.sourceSha256) ||
    (expectedSourceSha256 !== undefined && expectedSourceSha256 !== manifest.sourceSha256) ||
    !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(manifest.head) ||
    !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(manifest.indexTree) ||
    !Array.isArray(manifest.entries) ||
    manifest.entries.length > 50_000 ||
    !Array.isArray(manifest.deleted) ||
    manifest.deleted.length > 50_000
  ) {
    throw new Error('remote-check: expected source manifest identity or bounds are invalid');
  }

  const entries = new Map<string, ExpectedSourceManifest['entries'][number]>();
  for (const entry of manifest.entries) {
    if (
      !entry ||
      Object.keys(entry).sort().join(',') !== 'kind,mode,path,sha256,target' ||
      !isSafeSourcePath(entry.path) ||
      collidesWithProducerControl(entry.path) ||
      !Number.isInteger(entry.mode) ||
      entry.mode < 0 ||
      entry.mode > 0o7777 ||
      (entry.kind !== 'file' && entry.kind !== 'link' && entry.kind !== 'directory') ||
      !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      (entry.kind === 'file' && entry.target !== null) ||
      (entry.kind === 'directory' && (entry.target !== null || entry.sha256 !== EMPTY_DIRECTORY_DIGEST)) ||
      (entry.kind === 'link' &&
        (typeof entry.target !== 'string' ||
          Buffer.byteLength(entry.target) > 4096 ||
          entry.target.includes('\0') ||
          createHash('sha256').update(entry.target).digest('hex') !== entry.sha256))
    ) {
      throw new Error(
        `remote-check: expected source manifest contains an invalid or reserved entry: ${String(entry?.path)}`,
      );
    }
    if (entries.has(entry.path))
      throw new Error(`remote-check: expected source manifest has a duplicate path: ${entry.path}`);
    entries.set(entry.path, entry);
  }

  const deleted = new Set<string>();
  for (const path of manifest.deleted) {
    if (!isSafeSourcePath(path) || collidesWithProducerControl(path))
      throw new Error(
        `remote-check: expected source manifest contains an invalid or reserved deleted path: ${String(path)}`,
      );
    if (deleted.has(path) || entries.has(path))
      throw new Error(`remote-check: expected source manifest has a duplicate or present deleted path: ${path}`);
    deleted.add(path);
  }

  const bytes = Buffer.byteLength(JSON.stringify(manifest)) + 1;
  if (bytes > 8 * 1024 * 1024) throw new Error('remote-check: expected source manifest exceeds its transport bound');

  const digest = createHash('sha256');
  const sortedEntries = [...entries.values()].sort((left, right) =>
    Buffer.compare(Buffer.from(left.path), Buffer.from(right.path)),
  );
  for (const entry of sortedEntries) {
    digest.update(`${entry.path}\0${entry.mode}\0`);
    digest.update(`${entry.kind}\0${entry.kind === 'link' ? entry.target : entry.sha256}\0`);
  }
  for (const path of [...deleted].sort((left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right))))
    digest.update(`deleted\0${path}\0`);
  digest.update(`HEAD\0${manifest.head}\0index\0${manifest.indexTree}\0`);
  if (digest.digest('hex') !== manifest.sourceSha256)
    throw new Error('remote-check: expected source manifest does not match its fingerprint');
}

export type Host = {
  name: string;
  address: string;
  identity: string;
  memoryMaxGiB: number;
  /** Hard per-run MemoryMax in GiB. Omitted: CHECK_RUN_MEMORY_GIB. */
  memoryPerRunGiB?: number;
  cpuQuotaPercent: number;
  slots: number;
  fallback?: boolean;
  performance?: boolean;
  processorsPerSlot: number;
  /** Max allocated bytes for source and native dependency artifacts. Omitted: 20% of the filesystem. */
  dependencyArtifactBudgetBytes?: number;
  /** Skip the host when free bytes on /srv/rezics-check are below this after eviction. Omitted: 32 GiB. */
  freeDiskFloorBytes?: number;
};

export type PinnedBun = { binary: string; version: string; revision: string };

export type RemoteCheck = {
  hosts: Host[];
  /** An optional narrowing of the configured performance pool. */
  allowedHosts?: string[];
  /** Hosts skipped for this invocation; they remain in the configured pool for other callers. */
  excludedHosts?: string[];
  workspace: string;
  /** Disable reusable immutable Git packs in a disposable workspace owned by the caller. */
  reuseGitSnapshotCache?: boolean;
  /** Explicit compatibility opt-in for callers that own a durable Origin publisher journal. */
  publishGitSnapshot?: boolean;
  cwd?: string;
  command: string[];
  /** Repository-declared workspace preparation, run after frozen install and before the command. */
  prepare?: { cwd: string; command: string[] }[];
  /** An owner-published durable intent, independent of transport availability or a runner incarnation. */
  cancellation?: ExecutionCancellation;
  /** Trusted outer execution boundary; command stdout never supplies this value. */
  completed?: (receipt: RemotePhysicalRunReceipt) => void | Promise<void>;
  /** Durable producer identity is recorded before transfer, admission, or an execution spawn. */
  allocated?: (physical: { host: string; run: string }) => void | Promise<void>;
  /** Runs the actual transport spawn while the caller holds its durable cancellation/start fence. */
  spawnWithCustody?: (
    physical: { host: string; run: string },
    spawn: () => ReturnType<typeof Bun.spawn>,
  ) => ReturnType<typeof Bun.spawn> | Promise<ReturnType<typeof Bun.spawn>>;
  /** Final remote evidence is emitted only after remote cleanup and transport-child reaping. */
  settled?: (settlement: RemoteCheckSettlement) => void | Promise<void>;
  /** Opt-in phase events; the live start event is emitted only after the remote command-start marker is observed. */
  phaseEvent?: (event: RemoteCheckPhaseEvent) => void;
  /** A reservation that failed before runLeased may be retired without implying command success. */
  notStarted?: (
    physical: { host: string; run: string },
    cleanup: RemoteCleanupReceipt | null,
    reason?: string,
  ) => void | Promise<void>;
  /** Expected frozen candidate fingerprint; remote upload bytes are checked against this before preparation. */
  expectedSourceSha256?: string;
  /** Trusted per-file input inventory used to reject an incomplete or mixed upload before host preparation. */
  expectedSourceManifest?: {
    sourceSha256: string;
    head: string;
    indexTree: string;
    entries: Array<{
      path: string;
      mode: number;
      kind: 'file' | 'link' | 'directory';
      sha256: string;
      target: string | null;
    }>;
    deleted: string[];
  };
  /** Direct CLI source binding has no controller that can release the Git publication later. */
  releaseSourcePublication?: boolean;
  /** Bounded retry count. Check-run invocations use one physical run and reconcile that identity after loss. */
  maxTransportAttempts?: number;
  slots?: number;
  /** Memory reservation in GiB; callers without a class weight retain the 2.5 GiB legacy reservation. */
  memoryGiB?: number;
  estimateMs?: number;
  maxMs?: number;
  /** Test seam for the client heartbeat cadence. */
  livenessIntervalMs?: number;
  /** Test seam for CPU progress reporting while the remote command is quiet. */
  progressIntervalMs?: number;
  /** Allows the promotion gate to use all but one slot of its host. */
  gate?: boolean;
  /** Admission class selected by REMOTE_CHECK_PRIORITY. */
  priority?: 'landing' | 'critical';
  pollMs?: number;
  /** Test seam for retry backoff; defaults to 100 ms. */
  retryBackoffMs?: number;
  /** Maximum time without transferred bytes before an upload or return copy is stopped. */
  transferTimeoutMs?: number;
  /** Bound for the selected host's control-connection probe. */
  controlProbeTimeoutMs?: number;
  /** Absolute bound for runtime selection, cache wait and dependency lifecycle work. */
  preparationTimeoutMs?: number;
  /** Hosts file to re-read on each admission wait round. */
  hostsFile?: string;
  /** Test seam for the queued slot status heartbeat. */
  waitRepeatMs?: number;
  /** Called for each probe round that finds at least one responding host. */
  answered?: () => void;
  /** Called with the host's name once its slot is held and the command is about to start. */
  started?: (host: string) => void;
  /**
   * Workspace-relative files or directories copied back after the command ends, whatever its exit code, and before
   * the run directory is removed. A path that is not on the host is skipped.
   */
  returns?: string[];
  /**
   * Installed bun artifact root when `workspace` is a frozen snapshot without `node_modules`.
   * Pin identity still comes from the candidate workspace package.json.
   */
  runtimeProducer?: string;
  /** Admitted candidate runtime; when set, it must match the candidate pin and producer artifact. */
  runtime?: PinnedBun;
};

export type RemotePreparedInputsEvidence = {
  schema: 1;
  sourceSha256: string;
  manifestSha256: string;
  fileCount: number;
  totalBytes: number;
};

export type RemoteReturnedArtifact = { path: string; size: number; sha256: string; kind: 'file' | 'directory' };

export type RemoteReturnManifest = {
  schema: 1;
  status: 'empty' | 'complete' | 'missing' | 'failed' | 'unknown';
  entries: RemoteReturnedArtifact[];
  missing?: string[];
  failures: string[];
};

export type RemoteCleanupReceipt = CheckRemotePhysicalCleanup;

export type RemoteCheckSettlement = {
  schema: 1;
  host: string;
  run: string;
  native: RemotePhysicalRunReceipt | null;
  /** Separate terminal proof for a preparation abort that never started the requested command. */
  preparationAbort?: RemotePreparationAbortEvidence;
  /** Bounded explanation when retained host evidence cannot prove a pre-command abort. */
  preparationAbortUnavailable?: string;
  preparedInputs: RemotePreparedInputsEvidence | null;
  returns: RemoteReturnManifest;
  cleanup: RemoteCleanupReceipt;
  transportChildReaped: boolean;
};

export type RemotePreparationAbortEvidence = {
  schema: 1;
  host: string;
  run: string;
  status: 'infrastructure-failure';
  phase: 'abort';
  diagnostics?: {
    signal: 1 | 2 | 15;
    stalledPhase: string;
    phaseElapsedMs: number | null;
    ownedProcesses: Array<{ pid: number; state: string; wait: string }>;
    logTail: string;
  };
  preparationReceiptSha256: string;
  resourcesReceiptSha256: string;
  resources: {
    schema: 1;
    host: string;
    run: string;
    boot: string;
    supervisor: { pid: number; start: string; group: number };
    startedMonoMs: number;
    commandStartedMonoMs: null;
    terminalMonoMs: number;
    terminalSampleMonoMs: number;
    sampleCount: number;
    commandSampleCount: 0;
  };
};

export const REMOTE_CHECK_PHASE_NAMES = ['queue', 'preparation', 'execution', 'settlement'] as const;
export type RemoteCheckPhaseName = (typeof REMOTE_CHECK_PHASE_NAMES)[number];

export type RemoteCheckPhaseObservation =
  | { status: 'unknown'; reason: string }
  | { status: 'unreached'; reason: string }
  | { status: 'measured'; clockId: string; startedMs: number; completedMs: number };

/** Unbound producer evidence; the caller binds it to its logical command and execution ID. */
export type RemoteCheckPhaseReceipt = {
  schema: 1;
  runner: { kind: 'check-host'; id: string; host: string };
  /** `queue` is the check-host slot wait; the caller still owns its outer verifier queue. */
  phases: Record<RemoteCheckPhaseName, RemoteCheckPhaseObservation>;
  liveExecutionStart:
    | { status: 'observed'; authority: 'remote-command-started-marker' }
    | { status: 'unavailable'; reason: string };
};

export type RemoteCheckPhaseEvent =
  | {
      schema: 1;
      kind: 'execution-started';
      runner: RemoteCheckPhaseReceipt['runner'];
      authority: 'remote-command-started-marker';
    }
  | { schema: 1; kind: 'phase-receipt'; receipt: RemoteCheckPhaseReceipt };

/** Bind phase events to the caller's inherited receipt channel. No channel means no watcher and no output. */
export function remoteCheckPhaseReporter(
  env: Record<string, string | undefined> = process.env,
  write: (line: string) => void = (line) => writeSync(3, line),
): ((event: RemoteCheckPhaseEvent) => void) | undefined {
  const fd = env.REMOTE_CHECK_RECEIPT_FD;
  const nonce = env.REMOTE_CHECK_RECEIPT_NONCE;
  if (fd === undefined && nonce === undefined) return undefined;
  if (fd !== '3' || !nonce) throw new Error('Invalid remote-check receipt channel');
  return (event) => write(`${JSON.stringify({ nonce, phaseEvent: event })}\n`);
}

export function remoteCheckPhaseReceipt(input: {
  host: string;
  run: string;
  resources: PhysicalResourceReceipt | null;
  slotWait?: { clockId: string; startedMs: number; completedMs: number };
  settlement?: { clockId: string; startedMs: number; completedMs: number };
  liveExecutionStartObserved: boolean;
  liveExecutionStartUnavailableReason?: string;
  executionNotStartedConfirmed?: boolean;
  settlementUnavailableReason?: string;
}): RemoteCheckPhaseReceipt {
  const unknown = (reason: string): RemoteCheckPhaseObservation => ({ status: 'unknown', reason });
  const measured = (clockId: string, startedMs: number, completedMs: number): RemoteCheckPhaseObservation => ({
    status: 'measured',
    clockId,
    startedMs,
    completedMs,
  });
  const resourceIdentityMatches =
    input.resources === null || (input.resources.host === input.host && input.resources.run === input.run);
  const resources = resourceIdentityMatches ? input.resources : null;
  const resourceUnavailableReason = resourceIdentityMatches
    ? 'The remote physical receipt has no host-monotonic preparation boundary.'
    : 'The remote resource receipt belongs to another host/run; its phase boundaries are unavailable.';
  const clockId = resources ? `check-host:${resources.host}:${resources.boot}` : undefined;
  const commandStarted = resources?.commandStartedMonoMs ?? null;
  const phases: Record<RemoteCheckPhaseName, RemoteCheckPhaseObservation> = {
    queue: input.slotWait
      ? measured(input.slotWait.clockId, input.slotWait.startedMs, input.slotWait.completedMs)
      : unknown('Remote host slot wait was not observed.'),
    preparation: resources
      ? measured(clockId!, resources.startedMonoMs, commandStarted ?? resources.terminalMonoMs)
      : unknown(resourceUnavailableReason),
    execution:
      resources && commandStarted !== null
        ? measured(clockId!, commandStarted, resources.terminalMonoMs)
        : input.executionNotStartedConfirmed || resources
          ? { status: 'unreached', reason: 'The remote command-start marker was not recorded.' }
          : unknown(
              input.resources !== null && !resourceIdentityMatches
                ? resourceUnavailableReason
                : 'The remote command start or terminal boundary is unavailable.',
            ),
    settlement: input.settlement
      ? measured(input.settlement.clockId, input.settlement.startedMs, input.settlement.completedMs)
      : unknown(input.settlementUnavailableReason ?? 'Remote settlement did not produce a complete boundary.'),
  };
  return {
    schema: 1,
    runner: { kind: 'check-host', id: input.run, host: input.host },
    phases,
    liveExecutionStart: input.liveExecutionStartObserved
      ? { status: 'observed', authority: 'remote-command-started-marker' }
      : {
          status: 'unavailable',
          reason:
            input.liveExecutionStartUnavailableReason ??
            'The command-start marker was not observed live; retain the existing deadline.',
        },
  };
}

/** What a try-once run reports: no host had a free slot, or the command ran there and exited with this code. */
export type TryOnce = { status: 'no-slot' } | { status: 'ran'; host: string; code: number };

export type ExecutionCancellation = { file: string; id: string };
export type CancellationIntent = { schema: 1; id: string; signal: 1 | 2 | 15 };

/** Publish cancellation before signalling the owner. The first intent is immutable and survives detached waiters. */
export function requestExecutionCancellation(cancellation: ExecutionCancellation, signal: 1 | 2 | 15 = 15): void {
  const { file, id } = cancellation;
  if (!id || ![1, 2, 15].includes(signal)) throw new Error('Invalid execution cancellation');
  mkdirSync(dirname(file), { recursive: true });
  const pending = `${file}.${randomUUID()}.pending`;
  const descriptor = openSync(pending, 'wx', 0o600);
  try {
    writeSync(descriptor, JSON.stringify({ schema: 1, id, signal }));
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
  try {
    try {
      linkSync(pending, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const directory = openSync(dirname(file), 'r');
    try {
      fsyncSync(directory);
    } finally {
      closeSync(directory);
    }
  } finally {
    unlinkSync(pending);
  }
}

export function executionCancellation(cancellation?: ExecutionCancellation): CancellationIntent | null {
  if (!cancellation) return null;
  try {
    const value = JSON.parse(readFileSync(cancellation.file, 'utf8'));
    if (value.schema !== 1 || value.id !== cancellation.id || ![1, 2, 15].includes(value.signal))
      throw new Error('Invalid execution cancellation intent');
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error; // Fail closed on a corrupt intent; it cannot authorize fallback or a replacement command.
  }
}

export function executionCancellationFromEnvironment(
  env: Record<string, string | undefined> = process.env,
): ExecutionCancellation | undefined {
  const file = env.REMOTE_CHECK_CANCELLATION_FILE;
  const id = env.REMOTE_CHECK_CANCELLATION_ID;
  if (file === undefined && id === undefined) return undefined;
  if (!file || !id) throw new Error('Both remote execution cancellation file and id are required');
  return { file, id };
}

/** Monitor only this execution's durable intent. Every command boundary also checks synchronously. */
export function observeExecutionCancellation(cancellation: ExecutionCancellation | undefined, parent?: AbortSignal) {
  const controller = new AbortController();
  const alreadyCancelled = executionCancellation(cancellation);
  const check = () => {
    if (parent?.aborted || executionCancellation(cancellation)) controller.abort();
    if (controller.signal.aborted) throw new Aborted();
  };
  const abort = () => controller.abort();
  parent?.addEventListener('abort', abort, { once: true });
  const timer = cancellation
    ? setInterval(() => {
        try {
          check();
        } catch {
          controller.abort();
        }
      }, 25)
    : undefined;
  if (parent?.aborted || alreadyCancelled) controller.abort();
  return {
    signal: controller.signal,
    check,
    close() {
      clearInterval(timer);
      parent?.removeEventListener('abort', abort);
    },
  };
}

export type RemotePhysicalRunReceipt = {
  schema: 1;
  host: string;
  run: string;
  exitCode: number;
  lifetimeFailure: RunLifetimeFailure | null;
  resources: PhysicalResourceReceipt | null;
};

export type PhysicalResourceReceipt = {
  schema: 1;
  host: string;
  run: string;
  boot: string;
  supervisor: { pid: number; start: string; group: number };
  cgroup: { path: string; device: number; inode: number; invocation: string } | null;
  cadenceMs: 5000;
  startedMonoMs: number;
  commandStartedMonoMs: number | null;
  terminalMonoMs: number;
  samples: {
    monoMs: number;
    phase: 'preparation' | 'command' | 'terminal';
    usageUsec: number | null;
    memoryPeakBytes: number | null;
    intervalMs: number | null;
    cores: number | null;
    unavailable: string | null;
  }[];
  sampledMaxCores: number | null;
};

/** Structural validation is separate from provenance: only the owning SSH/IPC boundary may supply this receipt. */
export function parseRemotePhysicalRunReceipt(value: unknown): RemotePhysicalRunReceipt | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as RemotePhysicalRunReceipt;
  if (
    v.schema !== 1 ||
    typeof v.host !== 'string' ||
    !v.host ||
    typeof v.run !== 'string' ||
    !/^[a-zA-Z0-9-]+$/.test(v.run) ||
    !Number.isInteger(v.exitCode) ||
    v.exitCode < 0 ||
    v.exitCode > 255
  )
    return null;
  if (v.lifetimeFailure !== null) {
    const failure = parseRunLifetimeFailure(RUN_LIFETIME_FAILURE_MARKER + JSON.stringify(v.lifetimeFailure));
    if (!failure || failure.host !== v.host || failure.run !== v.run || v.exitCode !== 124) return null;
  }
  if (v.resources !== null) {
    const r = v.resources;
    const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
    if (
      !r ||
      r.schema !== 1 ||
      r.host !== v.host ||
      r.run !== v.run ||
      typeof r.boot !== 'string' ||
      !r.supervisor ||
      !Number.isSafeInteger(r.supervisor.pid) ||
      typeof r.supervisor.start !== 'string' ||
      !Number.isSafeInteger(r.supervisor.group) ||
      r.cadenceMs !== 5000 ||
      !finite(r.startedMonoMs) ||
      !finite(r.terminalMonoMs) ||
      r.terminalMonoMs < r.startedMonoMs ||
      (r.commandStartedMonoMs !== null &&
        (!finite(r.commandStartedMonoMs) ||
          r.commandStartedMonoMs < r.startedMonoMs ||
          r.commandStartedMonoMs > r.terminalMonoMs)) ||
      !Array.isArray(r.samples) ||
      r.samples.length > 1444 ||
      (r.sampledMaxCores !== null && !finite(r.sampledMaxCores))
    )
      return null;
    if (
      r.cgroup !== null &&
      (!r.cgroup ||
        typeof r.cgroup.path !== 'string' ||
        !r.cgroup.path.startsWith('/') ||
        !Number.isSafeInteger(r.cgroup.device) ||
        !Number.isSafeInteger(r.cgroup.inode) ||
        !r.cgroup.invocation)
    )
      return null;
    let previous = r.startedMonoMs;
    for (const s of r.samples) {
      if (
        !finite(s.monoMs) ||
        s.monoMs < previous ||
        s.monoMs > r.terminalMonoMs ||
        !['preparation', 'command', 'terminal'].includes(s.phase) ||
        [s.usageUsec, s.memoryPeakBytes, s.intervalMs, s.cores].some((n) => n !== null && !finite(n)) ||
        (s.unavailable !== null && typeof s.unavailable !== 'string')
      )
        return null;
      previous = s.monoMs;
    }
  }
  return v;
}

/** Validate the compact host census before it can become no-command settlement authority. */
export function parseRemotePreparationAbortEvidence(
  value: unknown,
  expected: { host: string; run: string },
): RemotePreparationAbortEvidence | null {
  const exactKeys = (candidate: unknown, keys: readonly string[]): candidate is Record<string, unknown> =>
    Boolean(
      candidate &&
      typeof candidate === 'object' &&
      !Array.isArray(candidate) &&
      Object.keys(candidate).sort().join(',') === [...keys].sort().join(','),
    );
  if (
    !exactKeys(value, [
      'schema',
      'host',
      'run',
      'status',
      'phase',
      'preparationReceiptSha256',
      'resourcesReceiptSha256',
      'resources',
      ...(value && typeof value === 'object' && 'diagnostics' in value ? ['diagnostics'] : []),
    ])
  )
    return null;
  const item = value;
  if (
    item.schema !== 1 ||
    item.host !== expected.host ||
    item.run !== expected.run ||
    item.status !== 'infrastructure-failure' ||
    item.phase !== 'abort' ||
    typeof item.preparationReceiptSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(item.preparationReceiptSha256) ||
    typeof item.resourcesReceiptSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(item.resourcesReceiptSha256) ||
    !exactKeys(item.resources, [
      'schema',
      'host',
      'run',
      'boot',
      'supervisor',
      'startedMonoMs',
      'commandStartedMonoMs',
      'terminalMonoMs',
      'terminalSampleMonoMs',
      'sampleCount',
      'commandSampleCount',
    ])
  )
    return null;
  if (item.diagnostics !== undefined) {
    const detail = item.diagnostics;
    if (
      !exactKeys(detail, ['signal', 'stalledPhase', 'phaseElapsedMs', 'ownedProcesses', 'logTail']) ||
      ![1, 2, 15].includes(Number(detail.signal)) ||
      typeof detail.signal !== 'number' ||
      typeof detail.stalledPhase !== 'string' ||
      !/^[a-z-]{1,64}$/.test(detail.stalledPhase) ||
      !(
        detail.phaseElapsedMs === null ||
        (Number.isSafeInteger(detail.phaseElapsedMs) && Number(detail.phaseElapsedMs) >= 0)
      ) ||
      typeof detail.logTail !== 'string' ||
      Buffer.byteLength(detail.logTail) > 8192 ||
      !Array.isArray(detail.ownedProcesses) ||
      detail.ownedProcesses.length > 16 ||
      !detail.ownedProcesses.every(
        (entry) =>
          exactKeys(entry, ['pid', 'state', 'wait']) &&
          Number.isSafeInteger(entry.pid) &&
          Number(entry.pid) > 0 &&
          typeof entry.state === 'string' &&
          /^[A-Za-z]$/.test(entry.state) &&
          typeof entry.wait === 'string' &&
          entry.wait.length <= 128,
      )
    )
      return null;
  }
  const resources = item.resources;
  const supervisor = resources.supervisor;
  const finite = (number: unknown): number is number => typeof number === 'number' && Number.isFinite(number);
  if (
    resources.schema !== 1 ||
    resources.host !== expected.host ||
    resources.run !== expected.run ||
    typeof resources.boot !== 'string' ||
    resources.boot.length === 0 ||
    resources.boot.length > 256 ||
    !exactKeys(supervisor, ['pid', 'start', 'group']) ||
    !Number.isSafeInteger(supervisor.pid) ||
    Number(supervisor.pid) < 1 ||
    typeof supervisor.start !== 'string' ||
    supervisor.start.length === 0 ||
    supervisor.start.length > 128 ||
    !Number.isSafeInteger(supervisor.group) ||
    Number(supervisor.group) < 1 ||
    !finite(resources.startedMonoMs) ||
    resources.startedMonoMs < 0 ||
    resources.commandStartedMonoMs !== null ||
    !finite(resources.terminalMonoMs) ||
    resources.terminalMonoMs < resources.startedMonoMs ||
    !finite(resources.terminalSampleMonoMs) ||
    resources.terminalSampleMonoMs < resources.startedMonoMs ||
    resources.terminalSampleMonoMs > resources.terminalMonoMs ||
    !Number.isSafeInteger(resources.sampleCount) ||
    Number(resources.sampleCount) < 1 ||
    Number(resources.sampleCount) > 1444 ||
    resources.commandSampleCount !== 0
  )
    return null;
  return value as RemotePreparationAbortEvidence;
}

/** No-command evidence is authoritative only after both the wrapper and host transport are terminal. */
export function remotePreparationAbortSettlementReady(
  value: unknown,
  expected: { host: string; run: string },
): value is RemoteCheckSettlement & { preparationAbort: RemotePreparationAbortEvidence } {
  const exactKeys = (candidate: unknown, keys: readonly string[]): candidate is Record<string, unknown> =>
    Boolean(
      candidate &&
      typeof candidate === 'object' &&
      !Array.isArray(candidate) &&
      Object.keys(candidate).sort().join(',') === [...keys].sort().join(','),
    );
  if (
    !exactKeys(value, [
      'cleanup',
      'host',
      'native',
      'preparationAbort',
      'preparedInputs',
      'returns',
      'run',
      'schema',
      'transportChildReaped',
    ])
  )
    return false;
  const settlement = value;
  const returns = settlement.returns;
  const cleanup = settlement.cleanup;
  if (
    !exactKeys(returns, ['entries', 'failures', 'missing', 'schema', 'status']) ||
    !exactKeys(cleanup, [
      'commandGroupTerminal',
      'containersRemoved',
      'failures',
      'host',
      'run',
      'runDirectoryRemoved',
      'schema',
      'status',
      'supervisorStopped',
    ])
  )
    return false;
  const entries = returns.entries;
  const missing = returns.missing;
  const returnFailures = returns.failures;
  const cleanupFailures = cleanup.failures;
  return Boolean(
    settlement.schema === 1 &&
    settlement.host === expected.host &&
    settlement.run === expected.run &&
    settlement.native === null &&
    settlement.transportChildReaped === true &&
    parseRemotePreparationAbortEvidence(settlement.preparationAbort, expected) &&
    returns.schema === 1 &&
    returns.status === 'empty' &&
    Array.isArray(entries) &&
    entries.length === 0 &&
    Array.isArray(missing) &&
    missing.length === 0 &&
    Array.isArray(returnFailures) &&
    returnFailures.length === 0 &&
    cleanup.schema === 1 &&
    cleanup.host === expected.host &&
    cleanup.run === expected.run &&
    cleanup.status === 'verified' &&
    cleanup.supervisorStopped === true &&
    cleanup.commandGroupTerminal === true &&
    cleanup.containersRemoved === true &&
    cleanup.runDirectoryRemoved === true &&
    Array.isArray(cleanupFailures) &&
    cleanupFailures.length === 0,
  );
}

export const ROOT = '/srv/rezics-check';
export function parseCommandPhases(contents: string): { durations: Record<string, number>; problems: string[] } {
  const open = new Map<string, number>();
  const durations: Record<string, number> = {};
  const problems: string[] = [];
  for (const [index, line] of contents.split(/\r?\n/).entries()) {
    if (!line) continue;
    const match = line.match(/^([^\t\r\n]+)\t(start|end)\t(\d+)$/);
    if (!match) {
      problems.push(`line ${index + 1}: malformed`);
      continue;
    }
    const [, phase, edge, raw] = match;
    const value = Number(raw);
    if (!Number.isSafeInteger(value)) {
      problems.push(`line ${index + 1}: malformed timestamp`);
      continue;
    }
    if (edge === 'start') {
      if (open.has(phase!)) problems.push(`line ${index + 1}: duplicate start for ${phase}`);
      else open.set(phase!, value);
    } else if (!open.has(phase!)) problems.push(`line ${index + 1}: unmatched end for ${phase}`);
    else {
      const started = open.get(phase!)!;
      open.delete(phase!);
      if (value < started) problems.push(`line ${index + 1}: end precedes start for ${phase}`);
      else durations[phase!] = (durations[phase!] ?? 0) + (value - started) / 1e9;
    }
  }
  for (const phase of open.keys()) problems.push(`unmatched start for ${phase}`);
  return { durations, problems };
}
// A dated canary can embed a different runtime version from the npm package label.
const verifiedBunRuntimes: Record<string, { runtimeVersion: string; runtimeRevision: string }> = {
  'bun@1.4.4-canary.20261027.1': {
    runtimeVersion: '1.4.4',
    runtimeRevision: 'a0cc096ce8ceed48cfefbdd2d97aa3f905b8be6b',
  },
  'bun@1.4.4-canary.20261031.1': {
    runtimeVersion: '1.4.4',
    runtimeRevision: 'da867c60bf0bcbf9d6d36994f8ca0efa42075115',
  },
  'bun@1.4.5-canary.20261201.1': {
    runtimeVersion: '1.4.6',
    runtimeRevision: 'eb0ed8adb7b21d3cdfc5a2953d229d78990519d2',
  },
  'bun@1.4.5-canary.20261216.1': {
    runtimeVersion: '1.5.0',
    runtimeRevision: '20acd7811e188bf5ce7e920410a5e76b9d298722',
  },
  'bun@1.5.0': { runtimeVersion: '1.5.0', runtimeRevision: '9749a871ac9f4fec0bc51eea60116890314e5e37' },
};

const pinnedBunByIdentity = new Map<string, PinnedBun>();

function candidateBunPin(manifest: string): string {
  const pin = JSON.parse(readFileSync(manifest, 'utf8')).packageManager as unknown;
  if (typeof pin !== 'string' || !/^bun@\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(pin))
    throw new Error(`pinned Bun: ${manifest} packageManager must pin an exact Bun version`);
  return pin;
}

/** Resolve an installed pinned package from the candidate or an explicit producer, without ancestor lookup. */
export function repositoryBun(pinRoot: string, artifactRoot = pinRoot): PinnedBun {
  const manifest = join(resolve(pinRoot), 'package.json');
  const pin = candidateBunPin(manifest);
  const version = pin.slice(4);
  const producer = resolve(artifactRoot);
  const packagePath = join(producer, 'node_modules/bun/package.json');
  const key = `${pin}\0${packagePath}`;
  const cached = pinnedBunByIdentity.get(key);
  if (cached) return cached;
  if (!existsSync(packagePath))
    throw new Error(
      `pinned Bun: absent installed package for ${pin}; producer=${producer}; install dependencies in the candidate or its producer, not the frozen source`,
    );
  const installed = JSON.parse(readFileSync(packagePath, 'utf8')) as { version?: string };
  // npm adds build metadata to canary package versions; packageManager may omit that metadata.
  if (installed.version !== version && !(!version.includes('+') && installed.version?.split('+')[0] === version))
    throw new Error(
      `pinned Bun: package identity mismatch for ${pin}; package=${packagePath}; installed=${installed.version}`,
    );
  const binary = join(dirname(packagePath), 'bin/bun.exe');
  if (!existsSync(binary))
    throw new Error(`pinned Bun: absent binary for ${pin}; binary=${binary}; producer=${producer}`);
  let output: string;
  try {
    const result = Bun.spawnSync(
      [binary, '--eval', 'console.log(JSON.stringify({version:Bun.version,revision:Bun.revision}))'],
      {
        timeout: 5_000,
        env: {},
      },
    );
    if (result.exitCode !== 0)
      throw new Error(
        `exit=${result.exitCode}; signal=${result.signalCode}; stderr=${result.stderr.toString().trim().slice(0, 1024)}`,
      );
    output = result.stdout.toString().trim();
  } catch (error) {
    throw new Error(
      `pinned Bun: execution failed for ${pin}; binary=${binary}; producer=${producer}; ${error instanceof Error ? error.message : error}`,
    );
  }
  let identity: { version?: unknown; revision?: unknown };
  try {
    identity = JSON.parse(output);
    if (
      !identity ||
      typeof identity !== 'object' ||
      typeof identity.version !== 'string' ||
      typeof identity.revision !== 'string' ||
      !/^[a-f0-9]{40}$/.test(identity.revision)
    )
      throw new Error();
  } catch {
    throw new Error(
      `pinned Bun: malformed runtime identity for ${pin}; binary=${binary}; output=${JSON.stringify(output.slice(0, 1024))}`,
    );
  }
  const artifact = verifiedBunRuntimes[pin];
  const matchesRuntime = artifact
    ? identity.version === artifact.runtimeVersion && identity.revision === artifact.runtimeRevision
    : identity.version === version || identity.version === version.split(/[+-]/)[0];
  if (!matchesRuntime)
    throw new Error(
      `pinned Bun: runtime identity mismatch for ${pin}; binary=${binary}; version=${identity.version}; revision=${identity.revision}`,
    );
  const resolved = { binary, version, revision: identity.revision as string };
  pinnedBunByIdentity.set(key, resolved);
  return resolved;
}

/** Candidate pin and producer artifact, before placement, upload, or a held host slot. */
function admitRemoteRuntime(options: Pick<RemoteCheck, 'workspace' | 'runtimeProducer' | 'runtime'>): PinnedBun {
  const admitted = repositoryBun(options.workspace, options.runtimeProducer ?? options.workspace);
  if (
    options.runtime &&
    (options.runtime.version !== admitted.version || options.runtime.revision !== admitted.revision)
  )
    throw new Error(
      `pinned Bun: supplied runtime does not match the candidate pin; supplied=${options.runtime.version}/${options.runtime.revision}; admitted=${admitted.version}/${admitted.revision}`,
    );
  return admitted;
}

const SLICE = 'rezics-check.slice';
const SLOT_BUSY = 75;
export const REMOTE_DEADLINE_EXIT = 124;
export const HARD_RUN_LIFETIME_MS = 2 * 60 * 60 * 1000;
// Admission's estimate saturation is separate from execution's effective deadline. Keep the generated shell and
// client ranking on the same finite bound when a landing marker has no usable estimate.
const DEFAULT_MAX_MS = HARD_RUN_LIFETIME_MS;
const FALLBACK_ESTIMATE_MS = 40 * 60 * 1000;
export const RUN_LIFETIME_FAILURE_MARKER = 'remote-check: infrastructure failure: remote run timed out ';
export const RUN_PRESSURE_FAILURE_MARKER = 'remote-check: infrastructure failure: host pressure interrupted owned run ';
export function runLifetimeFailureMarker(receipt: RunLifetimeFailure): string {
  return receipt.phase === 'host-pressure' ? RUN_PRESSURE_FAILURE_MARKER : RUN_LIFETIME_FAILURE_MARKER;
}
export type RunLifetimeFailure = {
  schema: 1;
  status: 'infrastructure-failure';
  phase: 'run-lifetime' | 'host-pressure';
  pressure?: { memoryFull: number; ioFull: number; sustainedMs: number };
  host: string;
  run: string;
  limitMs: number;
  elapsedMs: number;
  command: string;
};

export function parseRunLifetimeFailure(output: string): RunLifetimeFailure | null {
  for (const line of output.split(/\r?\n/).reverse()) {
    const marker = line.includes(RUN_PRESSURE_FAILURE_MARKER)
      ? RUN_PRESSURE_FAILURE_MARKER
      : RUN_LIFETIME_FAILURE_MARKER;
    const start = line.indexOf(marker);
    if (start < 0) continue;
    try {
      const value = JSON.parse(line.slice(start + marker.length));
      if (
        value.schema === 1 &&
        value.status === 'infrastructure-failure' &&
        (value.phase === 'run-lifetime' ||
          (value.phase === 'host-pressure' &&
            value.limitMs === 15_000 &&
            Number.isFinite(value.pressure?.memoryFull) &&
            value.pressure.memoryFull >= 0 &&
            Number.isFinite(value.pressure?.ioFull) &&
            value.pressure.ioFull >= 0 &&
            (value.pressure.memoryFull >= 5 || value.pressure.ioFull >= 25) &&
            Number.isSafeInteger(value.pressure?.sustainedMs) &&
            value.pressure.sustainedMs >= value.limitMs)) &&
        typeof value.host === 'string' &&
        typeof value.run === 'string' &&
        typeof value.command === 'string' &&
        value.command.length <= 256 &&
        /^[a-zA-Z0-9-]+$/.test(value.run) &&
        Number.isSafeInteger(value.limitMs) &&
        value.limitMs > 0 &&
        value.limitMs <= HARD_RUN_LIFETIME_MS &&
        Number.isSafeInteger(value.elapsedMs) &&
        value.elapsedMs >= (value.phase === 'host-pressure' ? 0 : value.limitMs)
      )
        return value;
    } catch {
      /* A native command's output is not an infrastructure receipt. */
    }
  }
  return null;
}
const DEFAULT_LIVENESS_INTERVAL_MS = 60_000;
export const DEFAULT_TRANSFER_TIMEOUT_MS = 120_000;
// Base refresh and installs for dozens of concurrent checks exceeded three minutes on 2026-11-02.
export const DEFAULT_PREPARATION_TIMEOUT_MS = 900_000;
// Shared DEFAULT_CONTROL_PROBE_TIMEOUT_MS is check-ssh.ts. A 5 s probe failed 109 checks with exit 75 before any
// command ran; a 20 s probe still lost a 57 s cold master whose ConnectTimeout had already succeeded.
/** Placement probes wait this long through the host ControlMaster before checking and recovering it. */
export const DEFAULT_PLACEMENT_PROBE_TIMEOUT_MS = 16_000;
const SLOT_REQUEST_TOO_LARGE = 64;
const EXPRESS_SLOT_ESTIMATE_LIMIT_MS = 120_000;
export const CHECK_SLOT_MEMORY_BYTES = 2.5 * 2 ** 30;
/** Hard per-run MemoryMax and MemorySwapMax=0 when a host omits memoryPerRunGiB. */
export const CHECK_RUN_MEMORY_GIB = 6;
export const CHECK_SLOT_PROCESSORS = 2;

export function hostMemoryPerRunGiB(host: Pick<Host, 'memoryPerRunGiB'>): number {
  return host.memoryPerRunGiB ?? CHECK_RUN_MEMORY_GIB;
}

/** Concurrent slot units a host can admit: slots, processors, and floor(memoryMaxGiB / memoryPerRunGiB). */
export function hostAdmittedRunCapacity(host: Host, sliceProcessors: number): number {
  const processorSlots = Math.floor(Math.min(sliceProcessors, host.cpuQuotaPercent / 100) / host.processorsPerSlot);
  const memoryRuns = Math.max(1, Math.floor(host.memoryMaxGiB / hostMemoryPerRunGiB(host)));
  return Math.min(host.slots, processorSlots, memoryRuns);
}
export const CHECK_HOST_MIN_AVAILABLE_BYTES = 4 * 2 ** 30;
export const CHECK_HOST_MIN_TMP_BYTES = 4 * 2 ** 30;
export const CHECK_HOST_MIN_TMP_INODES = 65_536;
export const CHECK_HOST_MAX_LOAD_PER_PROCESSOR = 1.5;
export const CHECK_HOST_DEFAULT_FREE_DISK_FLOOR_BYTES = 32 * 2 ** 30;
export const CHECK_HOST_DEFAULT_ARTIFACT_BUDGET_FRACTION = 0.2;
const MAX_WAIT_RECORD_MS = 60_000;
export const BASE_REFRESH_INTERVAL_SECONDS = 30 * 60;
export const BASE_RETENTION_SECONDS = 2 * 60 * 60;
const RSYNC_COMPRESS_LEVEL = 3;

function configuredTimeout(value: number | undefined, envName: string, fallback: number): number {
  const fromEnvironment = process.env[envName];
  const timeout = value ?? (fromEnvironment === undefined ? fallback : Number(fromEnvironment));
  if (!Number.isSafeInteger(timeout) || timeout < 1) throw new Error(`${envName} must be a positive safe integer`);
  return timeout;
}

function transferTimeout(options: Pick<RemoteCheck, 'transferTimeoutMs'>): number {
  return configuredTimeout(options.transferTimeoutMs, 'REMOTE_CHECK_TRANSFER_TIMEOUT_MS', DEFAULT_TRANSFER_TIMEOUT_MS);
}

/** SSH command steps use ConnectTimeout, not the rsync no-progress watchdog. */
const SSH_COMMAND_TIMEOUT_FLOOR_MS = 15_000;

function sshCommandTimeout(options: Pick<RemoteCheck, 'transferTimeoutMs'>): number {
  return Math.max(transferTimeout(options), SSH_COMMAND_TIMEOUT_FLOOR_MS);
}

function controlProbeTimeout(options: RemoteCheck): number {
  return configuredTimeout(
    options.controlProbeTimeoutMs,
    'REMOTE_CHECK_CONTROL_PROBE_TIMEOUT_MS',
    DEFAULT_CONTROL_PROBE_TIMEOUT_MS,
  );
}

function placementProbeTimeoutMs(): number {
  return configuredTimeout(undefined, 'REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS', DEFAULT_PLACEMENT_PROBE_TIMEOUT_MS);
}

/** Shell guard for installed package files changed in place after installation. */
export function installedPackageCacheCheck(
  directory: string,
  hostName: string,
  cacheRoot = `${ROOT}/bun-cache`,
): string {
  const marker = `${directory}/.bun-install-complete`;
  const packageTree = `${directory}/node_modules/.bun`;
  return `
    modified_files=$(find ${quote(packageTree)} -type f -links +1 -newer ${quote(marker)} -print 2>/dev/null)
    if [ -n "$modified_files" ]; then
      modified_count=$(printf '%s\n' "$modified_files" | wc -l | tr -d ' ')
      printf 'remote-check: the run modified %s installed package files shared with the host package cache on %s:\n' "$modified_count" ${quote(hostName)} >&2
      run_root=${quote(directory)}
      cache_root=${quote(cacheRoot)}
      inode_file="$run_root/.modified-package-inodes.$$"
      cache_matches_file="$run_root/.modified-package-cache-matches.$$"
      : > "$inode_file"
      shown=0
      printf '%s\n' "$modified_files" | while IFS= read -r file; do
        [ -n "$file" ] || continue
        if [ "$shown" -lt 10 ]; then
          printf '  %s\n' "\${file#"$run_root"/}" >&2
          shown=$((shown + 1))
        fi
        inode=$(stat -c '%i' -- "$file")
        printf '%s\n' "$inode" >> "$inode_file"
      done
      find "$cache_root" -type f -printf '%i %p\n' 2>/dev/null | awk '
        NR == FNR { changed[$1] = 1; next }
        $1 in changed { print substr($0, index($0, " ") + 1) }
      ' "$inode_file" - > "$cache_matches_file"
      while IFS= read -r cache_file; do
        if [ -n "$cache_file" ]; then
          relative=\${cache_file#"$cache_root"/}
          first=\${relative%%/*}
          if [ "\${first#@}" != "$first" ]; then
            rest=\${relative#*/}
            entry="$cache_root/$first/\${rest%%/*}"
          else
            entry="$cache_root/$first"
          fi
          rm -rf -- "$entry"
        fi
      done < "$cache_matches_file"
      rm -f -- "$inode_file" "$cache_matches_file"
      if [ "$code" -eq 0 ]; then code=1; fi
    fi`;
}

export class Aborted extends Error {}

export class SlotRequestTooLarge extends Error {
  constructor(
    readonly cap: number,
    readonly requested: number,
  ) {
    super(`remote-check: requested ${requested} slots exceeds the cap of ${cap}; lower the run's concurrency to match`);
    this.name = 'SlotRequestTooLarge';
  }
}

export class RemoteTransportError extends Error {
  constructor(
    readonly host: string,
    readonly step: string,
    readonly code: number,
    readonly retryable = true,
    detail?: string,
  ) {
    super(
      `remote-check: connection to ${host} failed during ${step} before a result${detail === undefined ? '' : `; ${detail}`}`,
    );
    this.name = 'RemoteTransportError';
  }
}

export function validateEstimateMs(estimateMs: number | undefined): void {
  if (estimateMs !== undefined && (!Number.isSafeInteger(estimateMs) || estimateMs < 0)) {
    throw new Error(`--estimate-ms must be a non-negative safe integer, received ${estimateMs}`);
  }
}

function validateMaxMs(maxMs: number | undefined): void {
  if (maxMs !== undefined && (!Number.isSafeInteger(maxMs) || maxMs < 1)) {
    throw new Error(`--max-ms must be a positive safe integer, received ${maxMs}`);
  }
}

/** Saturate before multiplying: every accepted safe estimate, including MAX_SAFE_INTEGER, stays finite. */
export function effectiveRunLifetimeMs(estimateMs?: number, maxMs?: number): number {
  validateEstimateMs(estimateMs);
  validateMaxMs(maxMs);
  const estimate = estimateMs || FALLBACK_ESTIMATE_MS;
  const derived = estimate >= HARD_RUN_LIFETIME_MS / 3 ? HARD_RUN_LIFETIME_MS : Math.max(1_000, estimate * 3);
  return Math.min(HARD_RUN_LIFETIME_MS, maxMs ?? HARD_RUN_LIFETIME_MS, derived);
}

function validateMemoryGiB(memoryGiB: number | undefined): void {
  if (memoryGiB !== undefined && (!Number.isSafeInteger(memoryGiB) || memoryGiB < 1)) {
    throw new Error(`--memory-gib must be a positive integer, received ${memoryGiB}`);
  }
}

function isShortRun(slots: number, estimateMs: number | undefined, gate: boolean): boolean {
  return !gate && slots === 1 && estimateMs !== undefined && estimateMs <= EXPRESS_SLOT_ESTIMATE_LIMIT_MS;
}

function landingOpportunityMs(estimateMs: number | null, pollMs: number): number {
  const finiteEstimate = Math.min(estimateMs ?? DEFAULT_MAX_MS, DEFAULT_MAX_MS);
  return Math.max(1, Math.min(Math.max(1, pollMs), Math.max(1, finiteEstimate)));
}

export function readHosts(file: string): Host[] {
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { hosts?: unknown };
  if (!Array.isArray(parsed.hosts) || parsed.hosts.length === 0) throw new Error(`${file} lists no hosts`);
  return parsed.hosts.map((entry: Record<string, unknown>, index) => {
    const { name, address, identity, memoryMaxGiB, cpuQuotaPercent, slots, fallback, performance } = entry;
    const processorsPerSlot = entry.processorsPerSlot === undefined ? CHECK_SLOT_PROCESSORS : entry.processorsPerSlot;
    const memoryPerRunGiB = entry.memoryPerRunGiB === undefined ? CHECK_RUN_MEMORY_GIB : entry.memoryPerRunGiB;
    const dependencyArtifactBudgetBytes = entry.dependencyArtifactBudgetBytes;
    const freeDiskFloorBytes = entry.freeDiskFloorBytes;
    // An address starting with a dash would be read as an ssh option.
    if (typeof address !== 'string' || !/^[\w.-]+@[\w.:-]+$/.test(address))
      throw new Error(`host ${index}: bad address`);
    if (typeof name !== 'string' || !new RegExp(CHECK_HOST_NAME_PATTERN).test(name))
      throw new Error(`host ${index}: name is required`);
    if (typeof identity !== 'string' || !identity) throw new Error(`host ${name}: identity is required`);
    if (typeof memoryMaxGiB !== 'number' || !(memoryMaxGiB > 0)) throw new Error(`host ${name}: bad memoryMaxGiB`);
    if (typeof memoryPerRunGiB !== 'number' || !(memoryPerRunGiB > 0))
      throw new Error(`host ${name}: bad memoryPerRunGiB`);
    if (memoryPerRunGiB > memoryMaxGiB) throw new Error(`host ${name}: memoryPerRunGiB exceeds memoryMaxGiB`);
    if (typeof cpuQuotaPercent !== 'number' || !(cpuQuotaPercent > 0))
      throw new Error(`host ${name}: bad cpuQuotaPercent`);
    if (!Number.isInteger(slots) || (slots as number) < 1) throw new Error(`host ${name}: bad slots`);
    if (performance !== undefined && typeof performance !== 'boolean') throw new Error(`host ${name}: bad performance`);
    if (fallback !== undefined && typeof fallback !== 'boolean') throw new Error(`host ${name}: bad fallback`);
    if (typeof processorsPerSlot !== 'number' || !Number.isFinite(processorsPerSlot) || processorsPerSlot <= 0)
      throw new Error(`host ${name}: bad processorsPerSlot`);
    if (
      dependencyArtifactBudgetBytes !== undefined &&
      (typeof dependencyArtifactBudgetBytes !== 'number' ||
        !Number.isSafeInteger(dependencyArtifactBudgetBytes) ||
        dependencyArtifactBudgetBytes < 1)
    )
      throw new Error(`host ${name}: bad dependencyArtifactBudgetBytes`);
    if (
      freeDiskFloorBytes !== undefined &&
      (typeof freeDiskFloorBytes !== 'number' || !Number.isSafeInteger(freeDiskFloorBytes) || freeDiskFloorBytes < 1)
    )
      throw new Error(`host ${name}: bad freeDiskFloorBytes`);
    return {
      name,
      address,
      identity,
      memoryMaxGiB,
      memoryPerRunGiB,
      cpuQuotaPercent,
      slots: slots as number,
      ...(fallback ? { fallback: true } : {}),
      ...(performance === undefined ? {} : { performance }),
      processorsPerSlot,
      ...(dependencyArtifactBudgetBytes === undefined ? {} : { dependencyArtifactBudgetBytes }),
      ...(freeDiskFloorBytes === undefined ? {} : { freeDiskFloorBytes }),
    };
  });
}

function quote(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

const sshControlContext = new AsyncLocalStorage<{ directory: string; leases: HostControlLease[]; run?: string }>();

function boundSshDirectory(workspace = process.cwd()): string {
  return sshControlContext.getStore()?.directory ?? sshControlDirectory(workspace);
}

/** Every SSH and rsync path uses the host ControlMaster; connectionId/standalone arguments are ignored. */
const sshOptions = (host: Host, _connectionId?: string, _standalone = false): string[] =>
  sshControlOptions(host, boundSshDirectory());

function rshOptions(host: Host, connectionId?: string): string {
  return rsyncRemoteShell(host, boundSshDirectory());
}

async function withSshControl<T>(workspace: string, work: () => Promise<T>): Promise<T> {
  const directory = sshControlDirectory(workspace);
  const store = { directory, leases: [] as HostControlLease[] };
  try {
    return await sshControlContext.run(store, work);
  } finally {
    for (const lease of store.leases.splice(0)) await releaseHostControl(lease);
  }
}

/** Reports the resources the next check would share with, falling back to host memory when the slice is unreadable. */
function probeScript(host: Host): string {
  const pressureProbe = `${checkHostPressureProgram}\nimport sys\nprint(update_host_pressure(sys.argv[1])[0])`;
  return `set -eu
mkdir -p ${ROOT}/slots
marker_open_live() {
  marker_file=$1
  marker_attempt=0
  while [ "$marker_attempt" -lt 3 ]; do
    exec 7>&-
    { exec 7<>"$marker_file"; } 2>/dev/null || return 1
    if flock -n 7; then
      marker_fd_identity=$(stat -Lc '%d:%i' "/proc/$$/fd/7" 2>/dev/null || true)
      marker_path_identity=$(stat -Lc '%d:%i' -- "$marker_file" 2>/dev/null || true)
      if [ -n "$marker_fd_identity" ] && [ "$marker_fd_identity" = "$marker_path_identity" ]; then
        rm -f -- "$marker_file"
        flock -u 7
        exec 7>&-
        return 1
      fi
      flock -u 7
    else
      marker_fd_identity=$(stat -Lc '%d:%i' "/proc/$$/fd/7" 2>/dev/null || true)
      marker_path_identity=$(stat -Lc '%d:%i' -- "$marker_file" 2>/dev/null || true)
      if [ -n "$marker_fd_identity" ] && [ "$marker_fd_identity" = "$marker_path_identity" ]; then return 0; fi
    fi
    exec 7>&-
    marker_attempt=$((marker_attempt + 1))
  done
  return 1
}
processors=$(nproc)
load=$(awk 'NR == 1 { print $1; exit }' /proc/loadavg)
available=$(awk 'BEGIN { while ((getline line < "/proc/meminfo") > 0) if (line ~ /^MemAvailable:/) { split(line, field, " "); printf "%.0f\\n", field[2] * 1024; exit } }' 2>/dev/null || true)
case "$available" in ''|*[!0-9]*) available= ;; esac
tmp_bytes=$(df -P -B1 /tmp 2>/dev/null | awk 'NR == 2 { print $4; exit }' || true)
case "$tmp_bytes" in ''|*[!0-9]*) tmp_bytes= ;; esac
tmp_inodes=$(df -P -i /tmp 2>/dev/null | awk 'NR == 2 { print $4; exit }' || true)
case "$tmp_inodes" in ''|*[!0-9]*) tmp_inodes= ;; esac
if [ -f ${ROOT}/cache-maintenance.py ]; then
  python3 ${ROOT}/cache-maintenance.py admit ${ROOT}/dependency-artifacts${host.dependencyArtifactBudgetBytes === undefined ? '' : ` ${host.dependencyArtifactBudgetBytes}`} || true
fi
disk_bytes=$(df -P -B1 ${ROOT} 2>/dev/null | awk 'NR == 2 { print $4; exit }' || true)
case "$disk_bytes" in ''|*[!0-9]*) disk_bytes= ;; esac
slice_cgroup=$(systemctl show --property=ControlGroup --value ${SLICE} 2>/dev/null || true)
case "$slice_cgroup" in /*) ;; *) slice_cgroup= ;; esac
current=
maximum=
cpu_max=
inactive_file=0
if [ -n "$slice_cgroup" ]; then
  current=$(cat "/sys/fs/cgroup$slice_cgroup/memory.current" 2>/dev/null || true)
  maximum=$(cat "/sys/fs/cgroup$slice_cgroup/memory.max" 2>/dev/null || true)
  cpu_max=$(cat "/sys/fs/cgroup$slice_cgroup/cpu.max" 2>/dev/null || true)
  inactive_file=$(awk '/^inactive_file / { print $2; exit }' "/sys/fs/cgroup$slice_cgroup/memory.stat" 2>/dev/null || true)
fi
case "$current" in ''|*[!0-9]*) current= ;; esac
case "$maximum" in ''|*[!0-9]*) maximum= ;; esac
case "$inactive_file" in ''|*[!0-9]*) inactive_file=0 ;; esac
if [ -n "$current" ] && [ "$inactive_file" -gt "$current" ]; then inactive_file=$current; fi
if [ -n "$current" ] && [ -n "$maximum" ]; then
  headroom=$((maximum - current + inactive_file))
  [ "$headroom" -ge 0 ] || headroom=0
  printf 'MEMORY_CURRENT %s\\nMEMORY_MAX %s\\nMEMORY_HEADROOM %s\\nMEMORY_RECLAIMABLE %s\\n' "$current" "$maximum" "$headroom" "$inactive_file"
else
  [ -n "$available" ] || exit 1
  printf 'MEMORY_CURRENT -\\nMEMORY_MAX -\\nMEMORY_HEADROOM %s\\nMEMORY_RECLAIMABLE 0\\n' "$available"
fi
host_pressure=$(python3 -c ${quote(pressureProbe)} ${ROOT}/slots) || exit 1
printf 'HOST_PRESSURE %s\\n' "$host_pressure"
printf 'AVAILABLE %s\\nTMP_BYTES %s\\nTMP_INODES %s\\nDISK_FREE %s\\n' "\${available:--}" "\${tmp_bytes:--}" "\${tmp_inodes:--}" "\${disk_bytes:--}"
slice_processors=
set -- $cpu_max
if [ "$#" -eq 2 ]; then
  case "$1:$2" in *[!0-9:]*|:*|*:) ;; *)
    if [ "$2" -gt 0 ]; then slice_processors=$(awk -v quota="$1" -v period="$2" 'BEGIN { printf "%.6f\\n", quota / period }'); fi
    ;;
  esac
fi
if [ -z "$slice_processors" ]; then
  slice_processors=$(awk -v quota="${host.cpuQuotaPercent}" 'BEGIN { printf "%.6f\\n", quota / 100 }')
fi
ordinary_slots_used=0
memory_reserved=0
i=0
while [ "$i" -lt ${Math.max(0, host.slots - 1)} ]; do
  lock=${ROOT}/slots/$i.lock
  if [ -e "$lock" ]; then
    exec 9<"$lock"
    if flock -n 9; then flock -u 9; else
      ordinary_slots_used=$((ordinary_slots_used + 1))
      reservation=${ROOT}/slots/$i.memory
      if [ -r "$reservation" ]; then read -r amount < "$reservation" || amount=0; case "$amount" in ''|*[!0-9]*) amount=0 ;; esac; memory_reserved=$((memory_reserved + amount)); fi
    fi
    exec 9<&-
  fi
  i=$((i + 1))
done
express_slot_used=0
express_name=express
express_lock=${ROOT}/slots/$express_name.lock
if [ -e "$express_lock" ]; then
  exec 9<"$express_lock"
  if flock -n 9; then flock -u 9; else
    express_slot_used=1
    reservation=${ROOT}/slots/express.memory
    if [ -r "$reservation" ]; then read -r amount < "$reservation" || amount=0; case "$amount" in ''|*[!0-9]*) amount=0 ;; esac; memory_reserved=$((memory_reserved + amount)); fi
  fi
  exec 9<&-
fi
gate_waiting=0
gate_marker=${ROOT}/slots/gate-wait.lock
exec 6>"${ROOT}/slots/gate-queue.lock"
flock -x 6
if [ -e "$gate_marker" ]; then
  if marker_open_live "$gate_marker"; then gate_waiting=1; exec 7>&-; fi
fi
flock -u 6
exec 6>&-
multi_waiting_slots=0
multi_waiting_id=-
multi_waiting_sequence=
exec 6>"${ROOT}/slots/multi-queue.lock"
flock -x 6
for multi_marker in ${ROOT}/slots/multi-wait-*.lock; do
  [ -e "$multi_marker" ] || continue
  if marker_open_live "$multi_marker"; then
    marker_slots=
    marker_started=
    marker_sequence=
    read -r marker_slots marker_started marker_sequence <&7 || true
    case "$marker_slots:$marker_started:$marker_sequence" in *[!0-9:]*|:*|*:) marker_slots=; marker_sequence= ;; esac
    if [ -n "$marker_slots" ]; then
      marker_id=\${multi_marker##*/multi-wait-}
      marker_id=\${marker_id%.lock}
      if [ -z "$multi_waiting_sequence" ] || [ "$marker_sequence" -lt "$multi_waiting_sequence" ]; then
        multi_waiting_slots=$marker_slots
        multi_waiting_id=$marker_id
        multi_waiting_sequence=$marker_sequence
      fi
    fi
  fi
  exec 7>&-
done
flock -u 6
exec 6>&-
landing_waiting_slots=0
landing_waiting_id=-
landing_waiting_started=
landing_waiting_estimate_ms=-1
landing_waiting_memory_bytes=${CHECK_SLOT_MEMORY_BYTES}
landing_waiting_sequence=
landing_opportunity_deadline=0
exec 6>"${ROOT}/slots/landing-queue.lock"
flock -x 6
for landing_marker in ${ROOT}/slots/landing-wait-*.lock; do
  [ -e "$landing_marker" ] || continue
  if marker_open_live "$landing_marker"; then
    marker_slots=
    marker_started=
    marker_sequence=
    marker_estimate_ms=
    marker_memory_bytes=
    read -r marker_slots marker_started marker_sequence marker_estimate_ms marker_memory_bytes <&7 || true
    case "$marker_slots:$marker_started:$marker_sequence" in *[!0-9:]*|:*|*:) marker_slots=; marker_sequence= ;; esac
    if [ -n "$marker_slots" ] && [ "\${#marker_started}" -gt 13 ]; then marker_started=$((marker_started / 1000)); fi
    case "$marker_estimate_ms" in ''|none|*[!0-9]*) marker_estimate_ms=-1 ;; esac
    case "$marker_memory_bytes" in ''|*[!0-9]*) marker_memory_bytes=${CHECK_SLOT_MEMORY_BYTES} ;; esac
    if [ -n "$marker_slots" ] && { [ -z "$landing_waiting_sequence" ] || [ "$marker_sequence" -lt "$landing_waiting_sequence" ]; }; then
      landing_waiting_slots=$marker_slots
      landing_marker_id=\${landing_marker##*/landing-wait-}
      landing_waiting_id=\${landing_marker_id%.lock}
      landing_waiting_started=$marker_started
      landing_waiting_estimate_ms=$marker_estimate_ms
      landing_waiting_memory_bytes=$marker_memory_bytes
      landing_waiting_sequence=$marker_sequence
    fi
  fi
  exec 7>&-
done
flock -u 6
exec 6>&-
printf 'PROCESSORS %s\\nSLICE_PROCESSORS %s\\nLOAD %s\\nMEMORY_RESERVED %s\\nORDINARY_SLOTS_USED %s\\nEXPRESS_SLOT_USED %s\\nGATE_WAITING %s\\nMULTI_SLOT_WAITING_SLOTS %s\\nMULTI_SLOT_WAITING_ID %s\\nLANDING_WAITING_SLOTS %s\\nLANDING_WAITING_ID %s\\nLANDING_WAITING_STARTED %s\\nLANDING_WAITING_ESTIMATE_MS %s\\nLANDING_WAITING_MEMORY_BYTES %s\\n' "$processors" "$slice_processors" "$load" "$memory_reserved" "$ordinary_slots_used" "$express_slot_used" "$gate_waiting" "$multi_waiting_slots" "$multi_waiting_id" "$landing_waiting_slots" "$landing_waiting_id" "\${landing_waiting_started:--}" "$landing_waiting_estimate_ms" "$landing_waiting_memory_bytes"`;
}

/** Asks the kernel to reclaim inactive file pages; missing or unwritable memory.reclaim is ignored. */
function reclaimScript(bytes: number): string {
  return `# REMOTE_CHECK_MEMORY_RECLAIM ${bytes}
set +e
slice_cgroup=$(systemctl show --property=ControlGroup --value ${SLICE} 2>/dev/null || true)
case "$slice_cgroup" in /*) ;; *) exit 0 ;; esac
reclaim="/sys/fs/cgroup$slice_cgroup/memory.reclaim"
if [ -e "$reclaim" ] && [ -w "$reclaim" ]; then
  printf '%s\\n' ${bytes} > "$reclaim"
fi
exit 0`;
}

async function reclaimSliceMemory(host: Host, bytes: number): Promise<void> {
  if (!Number.isSafeInteger(bytes) || bytes < 1) return;
  try {
    const child = Bun.spawn([sshExecutable(), ...sshOptions(host), host.address, reclaimScript(bytes)], {
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'ignore',
    });
    await child.exited;
  } catch {
    /* A missing or unwritable memory.reclaim must not fail the run. */
  }
}

function reclaimBytes(needed: number, headroom: number, reclaimable: number): number {
  const unreclaimed = Math.max(0, headroom - reclaimable);
  const shortfall = Math.max(0, needed - unreclaimed);
  return Math.min(shortfall, reclaimable);
}

/** Holds a marker while a gate waits, so single-slot checks can prefer unmarked hosts. */
function gateMarkerScript(): string {
  return `# REMOTE_CHECK_GATE_MARKER
mkdir -p ${ROOT}/slots
exec 6>"${ROOT}/slots/gate-queue.lock"
flock -x 6
exec 8>>"${ROOT}/slots/gate-wait.lock"
flock -n 8 || { flock -u 6; exit ${SLOT_BUSY}; }
: > "${ROOT}/slots/gate-wait.lock"
flock -u 6
exec 6>&-
echo GATE_MARKER
exec cat >/dev/null`;
}

/** Holds a wait marker until a multi-slot run starts, gives up or is aborted. */
function multiSlotMarkerScript(id: string, slots: number): string {
  const marker = `${ROOT}/slots/multi-wait-${id}.lock`;
  return `# REMOTE_CHECK_MULTI_SLOT_MARKER
# REMOTE_CHECK_MULTI_SLOT_COUNT ${slots}
# REMOTE_CHECK_MULTI_SLOT_ID ${id}
set -eu
mkdir -p ${ROOT}/slots
exec 6>"${ROOT}/slots/multi-queue.lock"
flock -x 6
exec 8>>${quote(marker)}
flock -n 8 || { flock -u 6; exit ${SLOT_BUSY}; }
: > ${quote(marker)}
trap 'exit 0' HUP INT TERM
sequence_file=${ROOT}/slots/multi-wait-sequence
sequence=0
if [ -e "$sequence_file" ]; then read -r sequence < "$sequence_file" || sequence=0; fi
case "$sequence" in ''|*[!0-9]*) sequence=0 ;; esac
sequence=$((sequence + 1))
printf '%s\\n' "$sequence" > "$sequence_file"
printf '%s %s %s\\n' ${slots} "$(date +%s%N)" "$sequence" >&8
flock -u 6
exec 6>&-
echo MULTI_SLOT_MARKER
cat >/dev/null
`;
}

/** Holds a priority marker until a landing run starts, gives up or is aborted. */
export function landingMarkerScript(
  id: string,
  slots: number,
  arrivalOrder: string,
  estimateMs: number | undefined,
  memoryReservationBytes: number,
): string {
  const marker = `${ROOT}/slots/landing-wait-${id}.lock`;
  return `# REMOTE_CHECK_LANDING_MARKER\n# REMOTE_CHECK_LANDING_COUNT ${slots}\n# REMOTE_CHECK_LANDING_ID ${id}\n# REMOTE_CHECK_LANDING_ARRIVAL ${arrivalOrder}\n# REMOTE_CHECK_LANDING_ESTIMATE_MS ${estimateMs ?? 'none'}\n# REMOTE_CHECK_LANDING_MEMORY_BYTES ${memoryReservationBytes}\nset -eu\nmkdir -p ${ROOT}/slots\nexec 6>"${ROOT}/slots/landing-queue.lock"\nflock -x 6\nexec 8>>${quote(marker)}\nflock -n 8 || { flock -u 6; exit ${SLOT_BUSY}; }\n: > ${quote(marker)}\ntrap 'exit 0' HUP INT TERM\nsequence_file=${ROOT}/slots/landing-wait-sequence\nsequence=0\nif [ -e "$sequence_file" ]; then read -r sequence < "$sequence_file" || sequence=0; fi\ncase "$sequence" in ''|*[!0-9]*) sequence=0 ;; esac\nsequence=$((sequence + 1))\nprintf '%s\\n' "$sequence" > "$sequence_file"\nprintf '%s %s %s %s %s\\n' ${slots} ${arrivalOrder} "$sequence" ${estimateMs ?? 'none'} ${memoryReservationBytes} >&8\nflock -u 6\nexec 6>&-\necho LANDING_MARKER\ncat >/dev/null\n`;
}

/** Observational record plus kernel verification; JSON never establishes reservation authority by itself. */
export const leaseCustodyProgram = String.raw`import fcntl,json,os,re,select,signal,subprocess,sys,time
from pathlib import Path
LEASE_ROOT=Path('${ROOT}')
LEASE_CGROUP_ROOT=Path('/sys/fs/cgroup')

def lease_json(path,limit=65536):
    if path.is_symlink() or not path.is_file() or path.stat().st_size>limit:
        raise ValueError('lease evidence unavailable')
    with path.open() as source: return json.loads(source.read(limit+1))

def lease_fields(pid):
    return (Path('/proc')/str(pid)/'stat').read_text().rsplit(')',1)[1].split()

def lease_note(message):
    try: os.write(2,('remote-check: '+message+'\n').encode())
    except OSError: pass

def lease_record_path(root):
    return root.parent.parent/'receipts'/root.name/'lease-custody.json'

def lease_record(root,value=None):
    if root.parent.parent!=LEASE_ROOT or root.parent.name!='runs': raise ValueError('foreign lease root')
    record=value if value is not None else lease_json(lease_record_path(root))
    if (set(record)!={'schema','host','run','boot','holder','slots'} or record['schema']!=1 or
            record['run']!=root.name or not re.fullmatch('[a-zA-Z0-9-]{1,96}',record['run']) or
            not re.fullmatch('[a-z][a-z0-9-]{0,62}',record['host']) or
            record['boot']!=Path('/proc/sys/kernel/random/boot_id').read_text().strip()):
        raise ValueError('foreign lease identity')
    holder=record['holder']; pid=holder['pid']
    if (type(pid) is not int or pid<=1 or not re.fullmatch('[0-9]+',holder['start']) or
            holder['uid']!=os.getuid()): raise ValueError('invalid lease holder')
    slots=record['slots']
    if not isinstance(slots,list) or not 1<=len(slots)<=256: raise ValueError('invalid lease slot count')
    names=set();fds=set()
    for item in slots:
        name=item['name'];fd=item['fd']
        if (not re.fullmatch('(?:express|[0-9]{1,5})',name) or name in names or type(fd) is not int or
                fd<10 or fd in fds or type(item['bytes']) is not int or item['bytes']<=0):
            raise ValueError('invalid lease slot')
        if any(type(item[key]) is not int or item[key]<0 for key in ['device','inode','memoryDevice','memoryInode']):
            raise ValueError('invalid lease path identity')
        names.add(name);fds.add(fd)
    return record

def verified_lease(root,value=None):
    record=lease_record(root,value)
    holder=record['holder']; pid=holder['pid']; fields=lease_fields(pid)
    if (fields[19]!=holder['start'] or fields[0] in ['Z','X'] or int(fields[2])!=holder['group'] or
            (Path('/proc')/str(pid)).stat().st_uid!=holder['uid']): raise ValueError('lease holder changed')
    for item in record['slots']:
        name=item['name']; fd=item['fd']
        path=LEASE_ROOT/'slots'/(name+'.lock'); held=Path('/proc')/str(pid)/'fd'/str(fd)
        expected=(item['device'],item['inode'])
        if path.is_symlink() or (path.stat().st_dev,path.stat().st_ino)!=expected or (held.stat().st_dev,held.stat().st_ino)!=expected:
            raise ValueError('lease lock path or descriptor changed')
        info=(Path('/proc')/str(pid)/'fdinfo'/str(fd)).read_text()
        if not any(line.startswith('lock:') and re.search(r'FLOCK\s+ADVISORY\s+WRITE\s',line) for line in info.splitlines()):
            raise ValueError('lease descriptor does not hold its lock')
        memory=LEASE_ROOT/'slots'/(name+'.memory')
        if (memory.is_symlink() or (memory.stat().st_dev,memory.stat().st_ino)!=(item['memoryDevice'],item['memoryInode']) or
                memory.stat().st_size>32 or memory.read_text().strip()!=str(item['bytes'])):
            raise ValueError('lease byte reservation changed')
    return record

def lease_supervisor(root,host,require_live=True):
    marker=lease_json(root/'.remote-check-supervisor',8192)
    if (marker.get('schema')!=1 or marker.get('host')!=host or marker.get('run')!=root.name or
            type(marker.get('pid')) is not int or marker['pid']<=1 or marker.get('group')!=marker['pid'] or
            marker.get('uid')!=os.getuid()): raise ValueError('foreign supervisor marker')
    resource=lease_json(root.parent.parent/'receipts'/root.name/'physical-resources.json',500000)
    if (resource.get('host')!=host or resource.get('run')!=root.name or
            resource.get('boot')!=Path('/proc/sys/kernel/random/boot_id').read_text().strip() or
            resource.get('supervisor')!={'pid':marker['pid'],'start':marker['started'],'group':marker['group']}):
        raise ValueError('foreign supervisor resource identity')
    cgroup=resource['cgroup']; expected='/rezics.slice/rezics-check.slice/rezics-check-'+root.name.replace('-','_')+'.slice'
    if cgroup['path']!=expected: raise ValueError('foreign run cgroup')
    group=LEASE_CGROUP_ROOT/expected.lstrip('/')
    live=False
    try:
        fields=lease_fields(marker['pid'])
        live=(fields[19]==marker['started'] and fields[0] not in ['Z','X'] and
              int(fields[2])==marker['group'] and (Path('/proc')/str(marker['pid'])).stat().st_uid==marker['uid'])
    except FileNotFoundError: pass
    if group.exists():
        info=group.stat()
        if (info.st_dev,info.st_ino)!=(cgroup['device'],cgroup['inode']): raise ValueError('run cgroup replaced')
    if require_live and (not live or not group.exists()): raise ValueError('supervisor is not live')
    deadline=None
    if live:
        arguments=(Path('/proc')/str(marker['pid'])/'cmdline').read_bytes()
        if len(arguments)>65536: raise ValueError('supervisor arguments exceed bound')
        argv=arguments.decode().split('\0')
        if (len(argv)<9 or argv[1]!=str(root/'.temp/check-host/prepare.py') or argv[2]!='lifetime' or
                argv[4:7]!=[host,root.name,str(root)]): raise ValueError('supervisor lifetime authority differs')
        bound=int(argv[3])
        if not 0<bound<=7200000: raise ValueError('invalid original lifetime')
        deadline=resource['startedMonoMs']/1000+bound/1000
    return {'marker':marker,'group':group,'cgroup':cgroup,'live':live,'deadline':deadline}

def lease_group_empty(owner):
    group=owner['group']
    if not group.exists(): return True
    info=group.stat()
    if (info.st_dev,info.st_ino)!=(owner['cgroup']['device'],owner['cgroup']['inode']):
        raise ValueError('run cgroup replaced')
    events=dict(line.split() for line in (group/'cgroup.events').read_text().splitlines())
    if events.get('populated') not in ['0','1']: raise ValueError('run group state unavailable')
    return events['populated']=='0'
`;

export function leaseCustodyCheckScript(directory: string): string {
  return `python3 -c ${quote(leaseCustodyProgram + String.raw`
try: verified_lease(Path(sys.argv[1]))
except (OSError,ValueError,KeyError,TypeError,AttributeError,IndexError): sys.exit(1)
`)} ${directory}`;
}

function releasedLeaseCheckScript(directory: string, host: string, terminalExit?: number): string {
  return `python3 -c ${quote(leaseCustodyProgram + String.raw`
root,host,terminal=Path(sys.argv[1]),sys.argv[2],sys.argv[3]
def present(pid,start):
    try: fields=lease_fields(pid)
    except FileNotFoundError: return False
    return fields[19]==start and fields[0] not in ['Z','X']

reason='original lease identity unavailable'
try:
    record=lease_record(root)
    if record['host']!=host: raise ValueError()
    holder=record['holder']
    pid=holder['pid']
    # The server end of a lost SSH channel may still be holding the lease input open.
    if terminal!='-' and present(pid,holder['start']):
        reason='original terminal evidence unavailable'
        native=lease_json(lease_record_path(root).with_name('physical-run-status.json'),8192)
        status=lease_json(root/'exit-status',16)
        if (type(native.get('schema')) is not int or type(native.get('exitCode')) is not int or
                type(status) is not int or not 0<=status<=255 or str(status)!=terminal or
                native!={'schema':1,'host':host,'run':root.name,'exitCode':status}): raise ValueError()
        owner=lease_supervisor(root,host,False)
        marker=owner['marker']
        if (not re.fullmatch('[0-9]+',marker['started']) or present(marker['pid'],marker['started']) or
                not lease_group_empty(owner)):
            raise ValueError()
        reason='original lease holder identity unavailable'
        descriptor=os.pidfd_open(pid)
        try:
            # Bind the live interpreter to this run independently of the retained slot record.
            with (Path('/proc')/str(pid)/'cmdline').open('rb') as source: args=source.read(131073)
            argv=args.split(b'\0')
            if (len(args)>131072 or len(argv)!=9 or argv[1]!=b'-c' or
                    not argv[2].endswith(b'sys.exit(hold_lease())\n') or
                    argv[3:5]!=[os.fsencode(root),os.fsencode(host)] or
                    argv[5].split()!=[os.fsencode(slot['name']) for slot in record['slots']]):
                raise ValueError()
            if verified_lease(root)!=record: raise ValueError()
            signal.pidfd_send_signal(descriptor,signal.SIGTERM)
            poll=select.poll();poll.register(descriptor,select.POLLIN)
            poll.poll(1000)
        finally: os.close(descriptor)
        if lease_record(root)!=record: raise ValueError()
    # A stop request is never evidence of release.
    reason='original lease holder remains live'
    if present(pid,holder['start']): raise ValueError()
    reason='original byte reservation remains unverified'
    for slot in record['slots']:
        memory=LEASE_ROOT/'slots'/(slot['name']+'.memory')
        try: info=memory.lstat()
        except FileNotFoundError: continue
        if (info.st_dev,info.st_ino)==(slot['memoryDevice'],slot['memoryInode']):
            raise ValueError('original byte reservation remains')
except (OSError,ValueError,KeyError,TypeError,AttributeError,IndexError):
    lease_note(reason)
    sys.exit(1)
`)} ${directory} ${quote(host)} ${quote(String(terminalExit ?? '-'))}`;
}

/** Replaces the existing holder in place; inherited flock open descriptions never move or close. */
export const leaseHolderProgram = leaseCustodyProgram + String.raw`
class LeaseStop(Exception):
    def __init__(self,number): self.number=number

def lease_stop(number,frame): raise LeaseStop(number)

def hold_lease():
    root=Path(sys.argv[1]);host=sys.argv[2];names=sys.argv[3].split();express_fd=int(sys.argv[4]);cleanup=sys.argv[5]
    captured=[];record=None;owner=None;code=0;quarantined=False
    for number in [signal.SIGTERM,signal.SIGINT,signal.SIGHUP]: signal.signal(number,lease_stop)
    try:
        fields=lease_fields(os.getpid())
        for name in names:
            fd=express_fd if name=='express' else 10+int(name)
            os.set_inheritable(fd,True)
            lock=os.fstat(fd);memory=LEASE_ROOT/'slots'/(name+'.memory');info=memory.stat()
            captured.append({'name':name,'fd':fd,'device':lock.st_dev,'inode':lock.st_ino,
                             'bytes':int(memory.read_text().strip()),'memoryDevice':info.st_dev,'memoryInode':info.st_ino})
        record={'schema':1,'host':host,'run':root.name,'boot':Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
                'holder':{'pid':os.getpid(),'start':fields[19],'group':int(fields[2]),'uid':os.getuid()},'slots':captured}
        verified_lease(root,record)
        try:
            path=lease_record_path(root);path.parent.mkdir(parents=True,exist_ok=True)
            data=json.dumps(record,sort_keys=True).encode()
            if len(data)>65536: raise ValueError('lease observation exceeds bound')
            temporary=path.with_name(path.name+'.'+str(os.getpid())+'.pending')
            descriptor=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
            try: os.write(descriptor,data);os.fsync(descriptor)
            finally: os.close(descriptor)
            os.replace(temporary,path)
        except Exception: lease_note('lease custody observation unavailable')
        # EOF is transport/release, not an authenticated cancellation. Explicit signals retain stop semantics.
        while os.read(0,65536): pass
        if not (root/'exit-status').exists():
            owner=lease_supervisor(root,host)
            verified_lease(root,record)
            descriptor=os.pidfd_open(owner['marker']['pid'])
            try:
                if lease_fields(owner['marker']['pid'])[19]!=owner['marker']['started']:
                    raise ValueError('supervisor changed before wait')
                poll=select.poll();poll.register(descriptor,select.POLLIN)
                # Reuse the existing controller's one-second rescue grace after the ORIGINAL host deadline.
                remaining=max(0,owner['deadline']+1-time.monotonic())
                poll.poll(int(remaining*1000))
            finally: os.close(descriptor)
        if (root/'exit-status').exists():
            owner=lease_supervisor(root,host,False)
            if owner['live'] or not lease_group_empty(owner): raise ValueError('terminal ownership remains live')
        else:
            raise LeaseStop(signal.SIGTERM)
    except LeaseStop as stopped:
        code=128+stopped.number
        try:
            if record is not None: verified_lease(root,record)
            if (root/'.remote-check-supervisor').exists():
                marker=lease_json(root/'.remote-check-supervisor',8192)
                if marker.get('host')!=host or marker.get('run')!=root.name or marker.get('uid')!=os.getuid():
                    raise ValueError('refusing foreign supervisor cleanup')
            result=subprocess.run(['bash','-c',cleanup],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL)
            if result.returncode: raise RuntimeError('owned lease cleanup is unverified')
        except Exception:
            quarantined=True
    except Exception:
        # No live preparation is preserved on absent/foreign authority. Attempt only exact existing cleanup.
        code=75
        try:
            if record is not None: verified_lease(root,record)
            if (root/'.remote-check-supervisor').exists():
                marker=lease_json(root/'.remote-check-supervisor',8192)
                if marker.get('host')!=host or marker.get('run')!=root.name or marker.get('uid')!=os.getuid():
                    raise ValueError('refusing foreign supervisor cleanup')
            result=subprocess.run(['bash','-c',cleanup],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL)
            if result.returncode: raise RuntimeError('owned lease cleanup is unverified')
            code=0
        except Exception: quarantined=True
    while quarantined:
        lease_note('owned lease cleanup unknown; original reservations remain held')
        try:
            verified_lease(root,record)
            if owner is None: owner=lease_supervisor(root,host,False)
            # Kernel absence can prove the reserved processes ended even when ancillary cleanup failed.
            try:
                fields=lease_fields(owner['marker']['pid'])
                owner['live']=fields[19]==owner['marker']['started'] and fields[0] not in ['Z','X']
            except FileNotFoundError: owner['live']=False
            if not owner['live'] and lease_group_empty(owner): break
            poll=select.poll();descriptors=[]
            if owner['live']:
                fd=os.pidfd_open(owner['marker']['pid']);descriptors.append(fd);poll.register(fd,select.POLLIN)
            if owner['group'].exists():
                fd=os.open(owner['group']/'cgroup.events',os.O_RDONLY);descriptors.append(fd)
                os.read(fd,4096);poll.register(fd,select.POLLPRI|select.POLLERR)
            if not descriptors: raise ValueError('unknown owned kernel custody')
            try: poll.poll()
            finally:
                for fd in descriptors: os.close(fd)
        except LeaseStop:
            try:
                verified_lease(root,record)
                result=subprocess.run(['bash','-c',cleanup],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL)
                if result.returncode==0: break
            except Exception: pass
        except Exception:
            # Do not reinterpret an unavailable or replaced path as proof, and do not auto-retry cleanup.
            try: signal.pause()
            except LeaseStop:
                try:
                    verified_lease(root,record)
                    result=subprocess.run(['bash','-c',cleanup],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL)
                    if result.returncode==0: break
                except Exception: pass
    for item in captured:
        try:
            path=LEASE_ROOT/'slots'/(item['name']+'.memory');info=path.lstat()
            lock=LEASE_ROOT/'slots'/(item['name']+'.lock');lock_info=lock.lstat();held=os.fstat(item['fd'])
            if (path.is_symlink() or lock.is_symlink() or
                    (lock_info.st_dev,lock_info.st_ino)!=(item['device'],item['inode']) or
                    (held.st_dev,held.st_ino)!=(item['device'],item['inode']) or
                    (info.st_dev,info.st_ino)!=(item['memoryDevice'],item['memoryInode'])):
                lease_note('reservation path replaced; foreign memory record retained');code=75;continue
            path.unlink()
        except FileNotFoundError: pass
        except OSError: code=75
    return code

sys.exit(hold_lease())
`;


/** Takes all requested slots together, or none. The host reservation protects only this short take. */
export function slotScript(
  host: Host,
  count: number,
  slotLimit: number,
  ordinaryCapacity: number,
  ordinaryAdmissionLimit: number,
  shortRun: boolean,
  estimateMs: number | undefined,
  gate: boolean,
  priority: 'landing' | 'critical' | undefined = undefined,
  multiWaiterId?: string,
  memoryReservationBytes = CHECK_SLOT_MEMORY_BYTES,
  landingWaiterId?: string,
  pollMs = 5000,
): string {
  const slotFdStart = 10;
  const ordinaryLocks = (start: number, end: number, action: 'count' | 'take' | 'skip'): string =>
    Array.from({ length: Math.max(0, end - start) }, (_, offset) => {
      const slot = start + offset;
      const fd = slotFdStart + slot;
      const lockPath = `${ROOT}/slots/${slot}.lock`;
      return `exec ${fd}>"${lockPath}"
if flock -n ${fd}; then
  ${
    action === 'take'
      ? `if [ "$acquired" -lt ${count} ] && [ "$((ordinary_used + acquired))" -lt "$ordinary_admission_limit" ]; then
    acquired=$((acquired + 1))
    printf '%s\\n' ${memoryReservationBytes} > "${ROOT}/slots/${slot}.memory"
    reserved_slots="$reserved_slots ${slot}"
  else
    flock -u ${fd}
    exec ${fd}>&-
  fi`
      : `flock -u ${fd}
  exec ${fd}>&-`
  }
else
  ${action === 'count' ? 'occupied=$((occupied + 1))\n  ordinary_used=$((ordinary_used + 1))' : action === 'skip' ? 'occupied=$((occupied + 1))' : ':'}
  exec ${fd}>&-
fi`;
    }).join('\n');
  const countBusyOrdinary = ordinaryLocks(0, ordinaryCapacity, 'count');
  const takeOrdinary = ordinaryLocks(0, ordinaryCapacity, 'take');
  const countOtherOrdinary = ordinaryLocks(ordinaryCapacity, host.slots - 1, 'skip');
  const expressFd = slotFdStart + host.slots - 1;
  const expressTake = shortRun
    ? `if [ "$acquired" -lt ${count} ]; then
  exec ${expressFd}>"${ROOT}/slots/express.lock"
  if flock -n ${expressFd}; then
    if [ "$acquired" -lt ${count} ]; then
      acquired=$((acquired + 1))
      printf '%s\\n' ${memoryReservationBytes} > "${ROOT}/slots/express.memory"
      reserved_slots="$reserved_slots express"
    else
      flock -u ${expressFd}
      exec ${expressFd}>&-
    fi
  else
    occupied=$((occupied + 1))
    exec ${expressFd}>&-
  fi
fi`
    : '';
  const gateRemainder = ordinaryCapacity - Math.max(0, ordinaryCapacity - 1);
  const markerPolicy = `gate_waiting=0
gate_marker=${ROOT}/slots/gate-wait.lock
marker_open_live() {
  marker_file=$1
  marker_attempt=0
  while [ "$marker_attempt" -lt 3 ]; do
    exec 7>&-
    { exec 7<>"$marker_file"; } 2>/dev/null || return 1
    if flock -n 7; then
      marker_fd_identity=$(stat -Lc '%d:%i' "/proc/$$/fd/7" 2>/dev/null || true)
      marker_path_identity=$(stat -Lc '%d:%i' -- "$marker_file" 2>/dev/null || true)
      if [ -n "$marker_fd_identity" ] && [ "$marker_fd_identity" = "$marker_path_identity" ]; then
        rm -f -- "$marker_file"
        flock -u 7
        exec 7>&-
        return 1
      fi
      flock -u 7
    else
      marker_fd_identity=$(stat -Lc '%d:%i' "/proc/$$/fd/7" 2>/dev/null || true)
      marker_path_identity=$(stat -Lc '%d:%i' -- "$marker_file" 2>/dev/null || true)
      if [ -n "$marker_fd_identity" ] && [ "$marker_fd_identity" = "$marker_path_identity" ]; then return 0; fi
    fi
    exec 7>&-
    marker_attempt=$((marker_attempt + 1))
  done
  return 1
}
exec 6>"${ROOT}/slots/gate-queue.lock"
flock -x 6
if [ -e "$gate_marker" ]; then
  if marker_open_live "$gate_marker"; then gate_waiting=1; exec 7>&-; fi
fi
flock -u 6
exec 6>&-
landing_waiting_slots=0
landing_waiting_id=-
landing_waiting_started=
landing_waiting_estimate_ms=-1
landing_waiting_memory_bytes=${CHECK_SLOT_MEMORY_BYTES}
landing_waiting_sequence=
exec 6>"${ROOT}/slots/landing-queue.lock"
flock -x 6
for landing_marker in ${ROOT}/slots/landing-wait-*.lock; do
  [ -e "$landing_marker" ] || continue
  if marker_open_live "$landing_marker"; then
    marker_slots=; marker_started=; marker_sequence=; marker_estimate_ms=; marker_memory_bytes=
    read -r marker_slots marker_started marker_sequence marker_estimate_ms marker_memory_bytes <&7 || true
    case "$marker_slots:$marker_started:$marker_sequence" in *[!0-9:]*|:*|*:) marker_slots=; marker_sequence= ;; esac
    if [ -n "$marker_slots" ] && [ "\${#marker_started}" -gt 13 ]; then marker_started=$((marker_started / 1000)); fi
    case "$marker_estimate_ms" in ''|none|*[!0-9]*) marker_estimate_ms=-1 ;; esac
    case "$marker_memory_bytes" in ''|*[!0-9]*) marker_memory_bytes=${CHECK_SLOT_MEMORY_BYTES} ;; esac
    if [ -n "$marker_slots" ] && { [ -z "$landing_waiting_sequence" ] || [ "$marker_sequence" -lt "$landing_waiting_sequence" ]; }; then
      landing_waiting_slots=$marker_slots
      landing_marker_id=\${landing_marker##*/landing-wait-}; landing_waiting_id=\${landing_marker_id%.lock}
      landing_waiting_started=$marker_started
      landing_waiting_estimate_ms=$marker_estimate_ms
      landing_waiting_memory_bytes=$marker_memory_bytes
      landing_waiting_sequence=$marker_sequence
    fi
  fi
  exec 7>&-
done
flock -u 6
exec 6>&-
multi_waiting_slots=0
multi_waiting_id=-
multi_waiting_sequence=
exec 6>"${ROOT}/slots/multi-queue.lock"
flock -x 6
for multi_marker in ${ROOT}/slots/multi-wait-*.lock; do
  [ -e "$multi_marker" ] || continue
  if marker_open_live "$multi_marker"; then
    marker_slots=
    marker_started=
    marker_sequence=
    read -r marker_slots marker_started marker_sequence <&7 || true
    case "$marker_slots:$marker_started:$marker_sequence" in *[!0-9:]*|:*|*:) marker_slots=; marker_sequence= ;; esac
    if [ -n "$marker_slots" ]; then
      marker_id=\${multi_marker##*/multi-wait-}
      marker_id=\${marker_id%.lock}
      if [ -z "$multi_waiting_sequence" ] || [ "$marker_sequence" -lt "$multi_waiting_sequence" ]; then
        multi_waiting_slots=$marker_slots
        multi_waiting_id=$marker_id
        multi_waiting_sequence=$marker_sequence
      fi
    fi
  fi
  exec 7>&-
done
`;
  // Recompute reservations from live marker locks under reserve.lock; the probe's limit may already be stale.
  const admissionPolicy = `ordinary_admission_limit=${ordinaryCapacity}
wait_behind_older_multi=0
wait_behind_older_landing=0
landing_priority_active=0
if [ "$gate_waiting" -eq 1 ]; then
  if [ ${gate ? 1 : 0} -eq 1 ]; then
    ordinary_admission_limit=${ordinaryCapacity}
  else
    ordinary_admission_limit=${gateRemainder}
  fi
elif [ ${gate ? 0 : 1} -eq 1 ] && [ "$landing_waiting_slots" -gt 0 ]; then
  if [ ${landingWaiterId ? quote(landingWaiterId) : "''"} = "$landing_waiting_id" ]; then
    ordinary_admission_limit=${ordinaryCapacity}
    landing_priority_active=1
  else
    if [ ${priority !== undefined ? 1 : 0} -eq 1 ]; then wait_behind_older_landing=1; fi
    landing_estimate_ms=$landing_waiting_estimate_ms
    case "$landing_estimate_ms" in ''|*[!0-9]*) landing_estimate_ms=${DEFAULT_MAX_MS} ;; esac
    [ "$landing_estimate_ms" -le ${DEFAULT_MAX_MS} ] || landing_estimate_ms=${DEFAULT_MAX_MS}
    landing_opportunity_ms=$landing_estimate_ms
    [ "$landing_opportunity_ms" -le ${pollMs} ] || landing_opportunity_ms=${pollMs}
    [ "$landing_opportunity_ms" -gt 0 ] || landing_opportunity_ms=1
    landing_now_ms=$(date +%s%3N)
    landing_age_ms=$((landing_now_ms - landing_waiting_started))
    [ "$landing_age_ms" -ge 0 ] || landing_age_ms=0
    landing_free_slots=$((${ordinaryCapacity} - ordinary_used))
    if [ "$landing_age_ms" -lt "$landing_opportunity_ms" ] && [ "$landing_free_slots" -ge "$landing_waiting_slots" ] && [ "$((memory_reserved + landing_waiting_slots * landing_waiting_memory_bytes))" -le "$memory_max_bytes" ]; then
      ordinary_admission_limit=$((${ordinaryCapacity} - landing_waiting_slots))
      landing_priority_active=1
    fi
  fi
fi
if [ ${gate ? 0 : 1} -eq 1 ] && [ "$gate_waiting" -eq 0 ] && [ "$landing_priority_active" -eq 0 ] && [ "$multi_waiting_slots" -gt 0 ]; then
  if [ ${multiWaiterId ? quote(multiWaiterId) : "''"} = "$multi_waiting_id" ]; then
    ordinary_admission_limit=${ordinaryCapacity}
  else
    ordinary_admission_limit=$(( ${ordinaryCapacity} - multi_waiting_slots ))
    if [ ${count > 1 && multiWaiterId ? 1 : 0} -eq 1 ]; then wait_behind_older_multi=1; fi
  fi
fi`;
  const body = `mkdir -p ${ROOT}/slots ${ROOT}/runs
# Stop runs abandoned by a dead client before taking any slot.
now=$(date +%s)
for run in ${ROOT}/runs/*; do
  [ -d "$run" ] || continue
  if ${leaseCustodyCheckScript('"$run"')}; then continue; fi
  if [ -e "$run/command-started" ] && [ ! -f "$run/.remote-check-supervisor" ]; then
    echo "remote-check: retaining started run \${run##*/}: supervisor custody unavailable" >&2
    continue
  fi
  alive="$run/.alive"
  age=
  if [ -f "$alive" ]; then
    touched=$(stat -c %Y "$alive" 2>/dev/null || echo "$now")
    age="$((now - touched))"
    if [ "$age" -gt 600 ]; then
      run_id=\${run##*/}
      run_slice=rezics-check-$(printf '%s' "$run_id" | tr '-' '_').slice
      if [ -e "$run/command-started" ] && python3 -c ${quote(supervisorActiveProgram)} "$run"; then
        continue
      fi
      run_directory=$run
      ${cleanupCommands(false, 'stale-run')}
      echo "remote-check: stopped stale run $run_id (alive file age $age s)" >&2
    else
      continue
    fi
  fi
  # Older clients have no liveness file: retain their existing inactive-directory cleanup rule.
  if [ -n "$(find "$run" -maxdepth 0 -mmin +60)" ] && ! systemctl is-active --quiet "rezics-check-\${run##*/}.scope"; then
    run_id=\${run##*/}
    run_slice=rezics-check-$(printf '%s' "$run_id" | tr '-' '_').slice
    run_directory=$run
    ${cleanupCommands(true, 'stale-run')}
  fi
done
for unit in $(systemctl list-units --all --type=slice --plain --no-legend 'rezics-check-*.slice' 2>/dev/null | awk '{print $1}'); do
  tasks=$(systemctl show --property=TasksCurrent --value "$unit" 2>/dev/null || echo 1)
  if [ "$tasks" = 0 ]; then systemctl stop "$unit" >/dev/null 2>&1 || true; fi
done
REMOTE_CHECK_SLOT_TAKE=1
# REMOTE_CHECK_SLOT_COUNT ${count}
# REMOTE_CHECK_MEMORY_RESERVATION_BYTES ${memoryReservationBytes}
# REMOTE_CHECK_ORDINARY_COUNT ${ordinaryCapacity}
# REMOTE_CHECK_SLOT_CLASS ${shortRun ? 'short' : 'ordinary'}
# REMOTE_CHECK_ESTIMATE_MS ${estimateMs ?? 'none'}
# REMOTE_CHECK_SLOT_LIMIT ${slotLimit}
# REMOTE_CHECK_ORDINARY_ADMISSION_LIMIT ${ordinaryAdmissionLimit}
# REMOTE_CHECK_GATE_REQUEST ${gate ? 1 : 0}
# REMOTE_CHECK_PRIORITY ${priority ?? 'ordinary'}
# REMOTE_CHECK_MULTI_SLOT_WAITER_ID ${multiWaiterId ?? '-'}
# REMOTE_CHECK_LANDING_WAITER_ID ${landingWaiterId ?? '-'}
exec 8>"${ROOT}/slots/reserve.lock"
flock -x -n 8 || exit ${SLOT_BUSY}
${markerPolicy}
memory_reserved=0
slot=0
while [ "$slot" -lt ${Math.max(0, host.slots - 1)} ]; do
  lock=${ROOT}/slots/$slot.lock
  if [ ! -e "$lock" ]; then slot=$((slot + 1)); continue; fi
  exec 9<"$lock"
  if flock -n 9; then flock -u 9; else
    read -r amount < "${ROOT}/slots/$slot.memory" 2>/dev/null || amount=0
    case "$amount" in ''|*[!0-9]*) amount=0 ;; esac
    memory_reserved=$((memory_reserved + amount))
  fi
  exec 9<&-
  slot=$((slot + 1))
done
express_name=express
express_lock=${ROOT}/slots/$express_name.lock
if [ -e "$express_lock" ]; then
  exec 9<"$express_lock"
  if flock -n 9; then flock -u 9; else
    read -r amount < "${ROOT}/slots/express.memory" 2>/dev/null || amount=0
    case "$amount" in ''|*[!0-9]*) amount=0 ;; esac
    memory_reserved=$((memory_reserved + amount))
  fi
  exec 9<&-
fi
memory_max_bytes=$(awk -v memory_gib="${host.memoryMaxGiB}" 'BEGIN { printf "%.0f", memory_gib * 1073741824 }')
# Operator limits can be lower than retained host configuration. Reservations use the effective slice maximum.
slice_cgroup=$(systemctl show --property=ControlGroup --value rezics-check.slice 2>/dev/null || true)
case "$slice_cgroup" in
  /*)
    effective_max=$(cat "/sys/fs/cgroup$slice_cgroup/memory.max" 2>/dev/null || true)
    case "$effective_max" in ''|*[!0-9]*) ;; *)
      if [ "$effective_max" -gt 0 ] && [ "$effective_max" -lt "$memory_max_bytes" ]; then memory_max_bytes=$effective_max; fi ;;
    esac ;;
esac
if ! python3 -c ${quote(checkHostPressureProgram + '\nimport sys\nraise SystemExit(0 if update_host_pressure(sys.argv[1])[0] == "clear" else 75)')} ${ROOT}/slots; then exit ${SLOT_BUSY}; fi
if [ "$((memory_reserved + ${count} * ${memoryReservationBytes}))" -gt "$memory_max_bytes" ]; then exit ${SLOT_BUSY}; fi
live_run_slots=0
for run in ${ROOT}/runs/*; do
  [ -d "$run" ] || continue
  [ -f "$run/.remote-check-slot-count" ] || continue
  [ ! -e "$run/exit-status" ] || continue
  run_slots=$(cat "$run/.remote-check-slot-count" 2>/dev/null || echo 0)
  case "$run_slots" in ''|*[!0-9]*) continue ;; esac
  run_id=\${run##*/}
  run_slice=rezics-check-$(printf '%s' "$run_id" | tr '-' '_').slice
  tasks=$(systemctl show --property=TasksCurrent --value "$run_slice" 2>/dev/null || echo 0)
  case "$tasks" in ''|*[!0-9]*) tasks=0 ;; esac
  if systemctl is-active --quiet "$run_slice" && [ "$tasks" -gt 0 ]; then live_run_slots=$((live_run_slots + run_slots)); fi
done
if [ "$((live_run_slots + ${count}))" -gt ${slotLimit} ]; then exit ${SLOT_BUSY}; fi
occupied=0
acquired=0
reserved_slots=
ordinary_used=0
# REMOTE_CHECK_ORDINARY_BUSY_COUNT_PASS
${countBusyOrdinary}
${admissionPolicy}
if [ "$wait_behind_older_multi" -eq 1 ] || [ "$wait_behind_older_landing" -eq 1 ] || { [ ${priority !== undefined ? 1 : 0} -eq 1 ] && [ "$gate_waiting" -eq 1 ]; }; then exit ${SLOT_BUSY}; fi
${takeOrdinary}
${expressTake}
${countOtherOrdinary}
if [ "$acquired" -ne ${count} ] || [ "$((occupied + acquired))" -gt ${slotLimit} ]; then
  for slot in $reserved_slots; do rm -f -- "${ROOT}/slots/$slot.memory"; done
  exit ${SLOT_BUSY}
fi
flock -u 8
exec 8>&-
flock -u 6
exec 6>&-
echo "SLOTS ${count}"
run_id=
run_directory=
run_slice=
while IFS= read -r run_id; do
  [ -n "$run_id" ] && break
done
if [ -n "$run_id" ]; then
  case "$run_id" in ''|*[!a-zA-Z0-9-]*) run_id= ;; esac
  if [ -n "$run_id" ]; then
    run_directory=${ROOT}/runs/$run_id
    run_slice=rezics-check-$(printf '%s' "$run_id" | tr '-' '_').slice
    mkdir -p "$run_directory"
    printf '%s\\n' ${count} > "$run_directory/.remote-check-slot-count"
  fi
fi
if [ -z "$run_id" ]; then
  for slot in $reserved_slots; do rm -f -- "${ROOT}/slots/$slot.memory"; done
  exit 0
fi
cleanup_source=${quote(cleanupCommands(true, 'lease-orphan', true))}
cleanup_script="run_id=$run_id
run_directory=$run_directory
run_slice=$run_slice
$cleanup_source"
unset cleanup_source
# Same-process exec retains original flock open descriptions and unchanged byte records.
exec python3 -c ${quote(leaseHolderProgram)} "$run_directory" ${quote(host.name)} "$reserved_slots" ${expressFd} "$cleanup_script"`;
  // dash treats exec 10>file as a command named "10"; Bash is provisioned on every supported check host and
  // preserves the inherited stdin, signals, exit code and multi-digit lock descriptors here.
  return `exec bash -c ${quote(body)}`;
}

const dockerWrapper = readFileSync(join(import.meta.dir, 'check-host/docker'), 'utf8');

function runSlice(id: string): string {
  return checkHostRunSliceUnitName(id);
}

// A run can still be refreshing its base before entering systemd. Stop its identity-recorded host monitor first;
// that monitor reaps its tree before any lease/orphan cleanup advertises free capacity.
export const supervisorStopProgram = String.raw`import fcntl,json,os,signal,sys,time
from pathlib import Path
try:
    record=json.loads((Path(sys.argv[1])/'.remote-check-supervisor').read_text())
except FileNotFoundError:
    sys.exit(0)
def current(pid,started):
    try:
        fields=Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split()
        return fields[19]==started and fields[0] not in ['Z','X']
    except FileNotFoundError:
        return False
def retain_stop_intent(action):
    # Observational only: bounded/nonblocking telemetry must never prevent the already-owned stop.
    descriptor=None
    try:
        root=Path(sys.argv[1])
        reason=sys.argv[2]
        if reason not in ['lease-orphan','stale-run','controller-cleanup','controller-stop']:
            raise ValueError('unknown stop reason')
        if root.parent.name!='runs' or root.parent.parent!=Path('${ROOT}') or root.name!=record['run']:
            raise ValueError('stop telemetry path identity differs')
        fields=Path('/proc/'+str(record['pid'])+'/stat').read_text().rsplit(')',1)[1].split()
        if (fields[19]!=record['started'] or int(fields[2])!=record['group'] or
                Path('/proc/'+str(record['pid'])).stat().st_uid!=record['uid']):
            raise ValueError('stop telemetry supervisor identity differs')
        actor=Path('/proc/self/stat').read_text().rsplit(')',1)[1].split()
        phase='unknown'
        if (root/'command-started').exists(): phase='command'
        else:
            try:
                with (root/'.temp/check-host/preparation-progress.json').open() as source:
                    progress=json.loads(source.read(1025))
                value=progress.get('phase')
                if isinstance(value,str) and 1<=len(value)<=64 and all(c in 'abcdefghijklmnopqrstuvwxyz-' for c in value):
                    phase=value
            except (OSError,ValueError,AttributeError): pass
        value={'schema':1,'host':record['host'],'run':record['run'],
               'boot':Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
               'supervisor':{'pid':record['pid'],'start':record['started'],'group':record['group']},
               'actor':{'pid':os.getpid(),'start':actor[19]},'signal':15,'reason':reason,'action':action,
               'monoNs':time.monotonic_ns(),'phase':phase}
        line=(json.dumps(value,sort_keys=True,separators=(',',':'))+'\n').encode()
        if len(line)>2048: raise ValueError('stop telemetry entry exceeds bound')
        retained=root.parent.parent/'receipts'/record['run']
        retained.mkdir(parents=True,exist_ok=True)
        descriptor=os.open(retained/'supervisor-stop-intents.jsonl',os.O_RDWR|os.O_CREAT|os.O_APPEND|os.O_NOFOLLOW,0o600)
        fcntl.flock(descriptor,fcntl.LOCK_EX|fcntl.LOCK_NB)
        info=os.fstat(descriptor)
        if info.st_uid!=os.getuid() or info.st_size+len(line)>16384:
            raise ValueError('stop telemetry file exceeds bound or has foreign ownership')
        existing=os.pread(descriptor,16384,0)
        if len(existing.splitlines())>=16: raise ValueError('stop telemetry record bound reached')
        os.write(descriptor,line)
    except Exception:
        try: os.write(2,b'remote-check: stop-intent telemetry unavailable\n')
        except OSError: pass
    finally:
        if descriptor is not None:
            try: os.close(descriptor)
            except OSError: pass

pid=record['pid']; started=record['started']
if not current(pid,started): sys.exit(0)
if len(sys.argv)>3 and sys.argv[3]=='record-only':
    retain_stop_intent('systemctl-stop')
    sys.exit(0)
try:
    descriptor=os.pidfd_open(pid)
    if current(pid,started):
        retain_stop_intent('supervisor-term')
        signal.pidfd_send_signal(descriptor,signal.SIGTERM)
    os.close(descriptor)
except ProcessLookupError:
    sys.exit(0)
end=time.monotonic()+12
while current(pid,started):
    if time.monotonic()>=end:
        raise RuntimeError('owned host supervisor did not stop and reap its run')
    time.sleep(.02)
`;

function stopSupervisor(directory: string, reason: 'lease-orphan' | 'stale-run' | 'controller-cleanup' | 'controller-stop', recordOnly = false): string {
  return `python3 -c ${quote(supervisorStopProgram)} ${directory} ${quote(reason)}${recordOnly ? ' record-only' : ''}`;
}

const supervisorActiveProgram = String.raw`import json,sys
from pathlib import Path
try:
    record=json.loads((Path(sys.argv[1])/'.remote-check-supervisor').read_text())
    pid=int(record['pid']); started=str(record['started'])
    fields=Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split()
except (OSError,ValueError,KeyError,IndexError,TypeError):
    sys.exit(1)
sys.exit(0 if fields[19]==started and fields[0] not in ['Z','X'] else 1)
`;

/** Shared exact-path and owner validation used at both source and prepared-input lifecycle boundaries. */
const producerControlValidationPython = String.raw`import math,re
${installReceiptContractPython}
SUPERVISOR_SCHEMA=${REMOTE_CHECK_SUPERVISOR_MARKER_SCHEMA_JSON}
CONTROL_ROOT_FILES=set(${REMOTE_CHECK_PRODUCER_CONTROL_FILES_JSON})
CONTROL_ROOT_DIRECTORIES=set(${REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES_JSON})
RUN_SCRATCH_PATHS=set(${REMOTE_CHECK_RUN_SCRATCH_PATHS_JSON})
CONTROL_MAX_JSON_BYTES=262144
CONTROL_MAX_FILES=50000
CONTROL_MAX_BYTES=1024*1024*1024

def control_info(root,name,maximum,required=False,empty=False):
    path=root/name
    if not os.path.lexists(path):
        if required: raise SystemExit('producer control is missing: '+name)
        return None
    try: info=os.lstat(path)
    except OSError: raise SystemExit('producer control cannot be inspected: '+name)
    if (not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or info.st_nlink!=1 or
            info.st_mode & 0o022 or info.st_size<0 or info.st_size>maximum or (empty and info.st_size!=0)):
        raise SystemExit('producer control has an invalid file identity: '+name)
    return info

def read_control_bytes(root,name,maximum,required=True):
    info=control_info(root,name,maximum,required)
    if info is None: return None
    path=root/name
    try:
        descriptor=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
        with os.fdopen(descriptor,'rb') as source:
            opened=os.fstat(source.fileno())
            if (opened.st_dev,opened.st_ino,opened.st_uid,opened.st_size)!=(info.st_dev,info.st_ino,info.st_uid,info.st_size):
                raise SystemExit('producer control changed while it was read: '+name)
            raw=source.read(maximum+1)
    except OSError: raise SystemExit('producer control cannot be read: '+name)
    if len(raw)>maximum: raise SystemExit('producer control exceeds its bound: '+name)
    return raw

def read_control_json(root,name,required=True,maximum=CONTROL_MAX_JSON_BYTES):
    raw=read_control_bytes(root,name,maximum,required)
    if raw is None: return None
    try: value=json.loads(raw)
    except (UnicodeDecodeError,ValueError): raise SystemExit('producer control is malformed: '+name)
    if not isinstance(value,dict): raise SystemExit('producer control identity is malformed: '+name)
    return value

def validate_cache_tree(root,name):
    path=root/name
    if not os.path.lexists(path): return False
    try: info=os.lstat(path)
    except OSError: raise SystemExit('producer control cache cannot be inspected: '+name)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid!=os.getuid() or info.st_mode & 0o022:
        raise SystemExit('producer control cache has an invalid directory identity: '+name)
    pending=[path]
    count=0
    total=0
    while pending:
        parent=pending.pop()
        try:
            with os.scandir(parent) as children: names=[item.name for item in children]
        except OSError: raise SystemExit('producer control cache cannot be read: '+name)
        for child in names:
            full=parent/child
            try: item=os.lstat(full)
            except OSError: raise SystemExit('producer control cache changed while it was inspected: '+name)
            if item.st_uid!=os.getuid() or item.st_mode & 0o022:
                raise SystemExit('producer control cache has a foreign or writable entry: '+name)
            count+=1
            if count>CONTROL_MAX_FILES: raise SystemExit('producer control cache exceeds its file bound: '+name)
            if stat.S_ISDIR(item.st_mode): pending.append(full)
            elif stat.S_ISREG(item.st_mode):
                total+=item.st_size
                if total>CONTROL_MAX_BYTES: raise SystemExit('producer control cache exceeds its byte bound: '+name)
            else: raise SystemExit('producer control cache contains a link or special file: '+name)
    return True

def validate_producer_controls(root,run,host,stage):
    if not re.fullmatch(SUPERVISOR_SCHEMA['runIdPattern'],run) or not isinstance(host,str) or not re.fullmatch(SUPERVISOR_SCHEMA['hostNamePattern'],host):
        raise SystemExit('producer control run identity is invalid')
    try: root_info=os.lstat(root)
    except OSError: raise SystemExit('producer control workspace is unavailable')
    if (not stat.S_ISDIR(root_info.st_mode) or root_info.st_uid!=os.getuid() or root_info.st_mode & 0o022):
        raise SystemExit('producer control workspace has an invalid owner or type')

    marker=read_control_json(root,'.remote-check-supervisor',maximum=SUPERVISOR_SCHEMA['maxBytes'])
    if set(marker)!=set(SUPERVISOR_SCHEMA['fields']):
        raise SystemExit('producer supervisor identity has an invalid shape')
    if (type(marker.get('schema')) is not int or marker['schema']!=SUPERVISOR_SCHEMA['version'] or
            marker.get('host')!=host or marker.get('run')!=run or
            type(marker.get('pid')) is not int or marker['pid']<2 or marker['pid']>SUPERVISOR_SCHEMA['maxPid'] or
            not isinstance(marker.get('started'),str) or
            not re.fullmatch(r'[0-9]{1,'+str(SUPERVISOR_SCHEMA['maxStartDigits'])+r'}',marker['started']) or
            type(marker.get('group')) is not int or marker['group']!=marker['pid'] or
            type(marker.get('uid')) is not int or marker['uid']<0 or marker['uid']>SUPERVISOR_SCHEMA['maxPid'] or
            marker['uid']!=os.getuid()):
        raise SystemExit('producer supervisor identity is foreign or malformed')
    if control_info(root,'.alive',0,required=True,empty=True) is None:
        raise SystemExit('producer liveness marker is missing')
    control_info(root,'.remote-check-slot-count',16,required=True)
    try:
        slot_text=read_control_bytes(root,'.remote-check-slot-count',16).decode('ascii')
        slot_value=int(slot_text.strip())
    except (OSError,UnicodeDecodeError,ValueError):
        raise SystemExit('producer slot identity is malformed')
    if slot_value<1 or slot_value>50000 or not re.fullmatch(r'[1-9][0-9]{0,4}\n?',slot_text):
        raise SystemExit('producer slot identity is malformed')

    if stage=='prepared' or os.path.lexists(root/'.preparation-started'):
        preparation=read_control_json(root,'.preparation-started')
        if set(preparation)!={'schema','host','run','deadline','limitMs'}:
            raise SystemExit('producer preparation identity has an invalid shape')
        if (preparation.get('schema')!=1 or preparation.get('host')!=host or preparation.get('run')!=run or
                type(preparation.get('deadline')) not in (int,float) or not math.isfinite(preparation['deadline']) or
                type(preparation.get('limitMs')) is not int or not 1<=preparation['limitMs']<=7200000):
            raise SystemExit('producer preparation identity is foreign or malformed')

    if stage=='source':
        allowed={'.alive','.remote-check-slot-count','.remote-check-supervisor',
                 '.preparation-started','bun-runtime-transpiler-cache'}
    elif stage=='prepared':
        allowed={'.alive','.remote-check-slot-count','.remote-check-supervisor',
                 '.bun-install-complete','.preparation-started','preparation-install.json',
                 'bun-runtime-transpiler-cache'}
        if control_info(root,'.bun-install-complete',0,required=True,empty=True) is None:
            raise SystemExit('producer install completion is missing')
        installed=read_control_json(root,'preparation-install.json')
        if not valid_install_shape(installed):
            raise SystemExit('producer install receipt has an invalid shape')
        if not valid_install_timing(installed,preparation['limitMs']/1000):
            raise SystemExit('producer install receipt timing is malformed')
        if (installed.get('schema')!=1 or installed.get('host')!=host or installed.get('run')!=run or
                installed.get('cache') not in ('hit','miss') or
                installed.get('nativeCache') not in (None,'hit','miss') or
                not isinstance(installed.get('key'),str) or not re.fullmatch(r'[a-f0-9]{64}',installed['key']) or
                not isinstance(installed.get('packages'),list) or len(installed['packages'])>CONTROL_MAX_FILES or
                not isinstance(installed.get('nativeChecks'),list) or len(installed['nativeChecks'])>CONTROL_MAX_FILES):
            raise SystemExit('producer install receipt identity is foreign or malformed')
    else:
        raise SystemExit('producer control lifecycle stage is invalid')

    for name in CONTROL_ROOT_FILES:
        if name in allowed: continue
        if os.path.lexists(root/name): raise SystemExit('producer control appeared at the wrong lifecycle stage: '+name)
    for name in CONTROL_ROOT_DIRECTORIES:
        if name in allowed and validate_cache_tree(root,name): continue
        if os.path.lexists(root/name): raise SystemExit('producer control directory appeared at the wrong lifecycle stage: '+name)
    return True
`;

/** Stop only owned units; an unloaded unit is already absent, while query/stop failures retain custody. */
function stopOwnedCheckUnitShell(): string {
  return `stop_owned_check_unit() {
  cleanup_unit=$1
  case "$cleanup_unit" in rezics-check-*.scope|rezics-check-*.slice) ;; *) echo 'cleanup: refusing foreign unit' >&2; return 1 ;; esac
  cleanup_state=$(systemctl show --property=LoadState --property=ActiveState "$cleanup_unit" 2>&1) || {
    printf 'cleanup: unit observation failed for %s: %s\\n' "$cleanup_unit" "$cleanup_state" >&2; return 1;
  }
  cleanup_load=$(printf '%s\\n' "$cleanup_state" | sed -n 's/^LoadState=//p')
  cleanup_active=$(printf '%s\\n' "$cleanup_state" | sed -n 's/^ActiveState=//p')
  if [ "$cleanup_load" = not-found ] && [ "$cleanup_active" = inactive ]; then return 0; fi
  case "$cleanup_load" in loaded|masked) ;; *) printf 'cleanup: unknown owned unit state for %s: %s\\n' "$cleanup_unit" "$cleanup_state" >&2; return 1 ;; esac
  cleanup_stop_code=0
  cleanup_stop_error=$(systemctl stop "$cleanup_unit" 2>&1) || cleanup_stop_code=$?
  cleanup_state=$(systemctl show --property=LoadState --property=ActiveState "$cleanup_unit" 2>&1) || {
    printf 'cleanup: unit verification failed for %s (stop exit %s): %s\\n' "$cleanup_unit" "$cleanup_stop_code" "$cleanup_state" >&2; return 1;
  }
  cleanup_load=$(printf '%s\\n' "$cleanup_state" | sed -n 's/^LoadState=//p')
  cleanup_active=$(printf '%s\\n' "$cleanup_state" | sed -n 's/^ActiveState=//p')
  case "$cleanup_load:$cleanup_active" in loaded:inactive|not-found:inactive|masked:inactive) return 0 ;; esac
  printf 'cleanup: owned unit %s remains unverified (load=%s active=%s stop exit=%s): %s\\n' "$cleanup_unit" "$cleanup_load" "$cleanup_active" "$cleanup_stop_code" "$cleanup_stop_error" >&2
  if [ "$cleanup_stop_code" -ne 0 ]; then return "$cleanup_stop_code"; fi
  return 1
}`;
}

/** Both normal cleanup and the stale-directory sweep reconcile only Docker resources labelled for this run. */
function cleanupCommands(
  removeDirectory = true,
  reason: 'lease-orphan' | 'stale-run' | 'controller-cleanup' = 'controller-cleanup',
  ownedHolder = false,
  unacknowledgedLeaseHost?: string,
  terminalExit?: number,
): string {
  let reservationGuard = '';
  if (unacknowledgedLeaseHost !== undefined) {
    const check = releasedLeaseCheckScript('"$run_directory"', unacknowledgedLeaseHost, terminalExit);
    reservationGuard = `${check} || { echo 'cleanup: original lease release remains unverified' >&2; exit 75; }`;
  } else if (!ownedHolder) {
    reservationGuard = `if ${leaseCustodyCheckScript('"$run_directory"')}; then echo 'cleanup: live reservation remains owned by its lease holder' >&2; exit 75; fi`;
  }
  const settleResources = `settle_owned_docker_resources() {
  attempt=0
  while [ "$attempt" -lt 3 ]; do
    containers=$(docker ps -aq --filter "label=rezics.check.run=$run_id") || { echo 'cleanup: could not inspect owned containers' >&2; return 1; }
    for container in $containers; do
      case "$container" in *[!a-f0-9]*|'') echo 'cleanup: invalid owned container identity' >&2; return 1 ;; esac
      if ! removal_error=$(timeout --kill-after=5s 120s docker rm -f -v "$container" 2>&1 >/dev/null); then
        printf 'cleanup: container %s removal request failed: %s\\n' "$container" "$removal_error" >&2
      fi
    done
    containers=$(docker ps -aq --filter "label=rezics.check.run=$run_id") || { echo 'cleanup: could not verify owned containers' >&2; return 1; }
    if [ -z "$containers" ]; then
      volumes=$(docker volume ls -q --filter "label=rezics.check.run=$run_id") || { echo 'cleanup: could not inspect owned volumes' >&2; return 1; }
      for volume in $volumes; do
        case "$volume" in ''|*[!A-Za-z0-9_.-]*) echo 'cleanup: invalid owned volume identity' >&2; return 1 ;; esac
        if ! removal_error=$(timeout --kill-after=5s 120s docker volume rm -f "$volume" 2>&1 >/dev/null); then
          printf 'cleanup: volume %s removal request failed: %s\\n' "$volume" "$removal_error" >&2
        fi
      done
      volumes=$(docker volume ls -q --filter "label=rezics.check.run=$run_id") || { echo 'cleanup: could not verify owned volumes' >&2; return 1; }
      if [ -z "$volumes" ]; then return 0; fi
    fi
    attempt=$((attempt + 1))
  done
  echo 'cleanup: owned Docker resources remain after 3 settlement attempts' >&2
  return 1
}`;
  if (removeDirectory) {
    return `set -eu
${stopOwnedCheckUnitShell()}
[ "$run_directory" = ${quote(`${ROOT}/runs/`)}"$run_id" ] || exit 1
${reservationGuard}
if [ -e "$run_directory/command-started" ] && [ ! -f "$run_directory/.remote-check-supervisor" ]; then echo 'cleanup: started run supervisor custody unavailable' >&2; exit 1; fi
${stopSupervisor('"$run_directory"', reason)} || exit 1
stop_owned_check_unit "rezics-check-$run_id.scope" || exit $?
command -v docker >/dev/null 2>&1 || { echo 'cleanup: Docker control is unavailable' >&2; exit 1; }
${settleResources}
settle_owned_docker_resources || exit 1
stop_owned_check_unit "$run_slice" || exit $?
mkdir -p ${quote(`${ROOT}/receipts`)}
if [ -e "$run_directory" ]; then rm -rf -- "$run_directory" || { echo 'cleanup: run directory removal failed' >&2; exit 1; }; fi
[ ! -e "$run_directory" ] || { echo 'cleanup: run directory remains' >&2; exit 1; }
printf 'CLEANED %s\\n' "$run_id"`;
  }
  return `set -eu
${stopOwnedCheckUnitShell()}
${reservationGuard}
if [ -e "$run_directory/command-started" ] && [ ! -f "$run_directory/.remote-check-supervisor" ]; then echo 'cleanup: started run supervisor custody unavailable' >&2; exit 1; fi
${settleResources}
${stopSupervisor('"$run_directory"', reason)} || exit 1
stop_owned_check_unit "rezics-check-$run_id.scope" || exit $?
command -v docker >/dev/null 2>&1 || { echo 'cleanup: Docker control is unavailable' >&2; exit 1; }
settle_owned_docker_resources || exit 1
stop_owned_check_unit "$run_slice" || exit $?
`;
}

/** Executed by the host Python 3 prerequisite, before selecting or downloading pinned Bun. */
export const dependencyPreparationProgram = String.raw`# Linux check-host dependency preparation. The supervising process is a subreaper in the run's systemd scope.
SUPERVISOR_SCHEMA = ${REMOTE_CHECK_SUPERVISOR_MARKER_SCHEMA_JSON}
${checkHostPressureProgram}
${installReceiptContractPython}
import contextlib
import ctypes
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import resource
import selectors
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
import uuid
${installReceiptContractPython}

CONTROL_ROOT_FILES=set(${REMOTE_CHECK_PRODUCER_CONTROL_FILES_JSON})
CONTROL_ROOT_DIRECTORIES=set(${REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES_JSON})
RUN_SCRATCH_PATHS=set(${REMOTE_CHECK_RUN_SCRATCH_PATHS_JSON})

PREPARATION_IO_ROOT = None
PREPARATION_IO_NEXT = 0
PREPARATION_IO_PHASE = None
PREPARATION_PHASE_AT = None
PREPARATION_PHASE_SECONDS = {}
PREPARATION_PRESSURE_SECONDS = {}


def record_preparation_pressure_wait(admission, evidence, elapsed):
    # Account each interval once, separating pressure in the recovery band from healthy dwell.
    reason = pressure_band(evidence['memoryFull'], evidence['ioFull']) if admission == 'paused' else admission
    phase = 'host-pressure-wait-' + reason
    PREPARATION_PRESSURE_SECONDS[phase] = PREPARATION_PRESSURE_SECONDS.get(phase, 0) + elapsed


def preparation_io_gate():
    global PREPARATION_IO_NEXT
    if PREPARATION_IO_ROOT is None:
        return
    now = time.monotonic()
    if now < PREPARATION_IO_NEXT:
        return
    deadline = float(os.environ['REMOTE_CHECK_PREPARATION_DEADLINE'])
    phase = PREPARATION_IO_PHASE
    waited = False
    slots = Path(os.environ['REMOTE_CHECK_PREPARATION_CACHE']).parent / 'slots'
    try:
        admission, _, evidence = update_host_pressure(slots)
        while admission != 'clear':
            if not waited:
                preparation_progress(PREPARATION_IO_ROOT, 'host-pressure-wait')
                waited = True
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise RuntimeError('absolute preparation deadline exceeded during host pressure wait')
            interval_started = time.monotonic()
            time.sleep(min(0.5, remaining))
            previous_admission, previous_evidence = admission, evidence
            admission, _, evidence = update_host_pressure(slots)
            record_preparation_pressure_wait(previous_admission, previous_evidence, time.monotonic() - interval_started)
        PREPARATION_IO_NEXT = time.monotonic() + 0.25
        if waited and phase is not None:
            preparation_progress(PREPARATION_IO_ROOT, phase)
    except OSError as error:
        # verified() treats artifact read errors as misses. A failed pressure check or progress write
        # must stop the lookup, even after the marker changed the active phase to host-pressure-wait.
        if phase in ('source-cache-verification', 'native-cache-verification'):
            raise RuntimeError('host pressure control failed during ' + phase) from error
        raise


def serialize_preparation_io(install):
    def owned_install():
        global PREPARATION_IO_ROOT, PREPARATION_IO_NEXT
        root = Path.cwd()
        cache = Path(os.environ['REMOTE_CHECK_PREPARATION_CACHE'])
        cache.mkdir(parents=True, exist_ok=True)
        deadline = float(os.environ['REMOTE_CHECK_PREPARATION_DEADLINE'])
        preparation_progress(root, 'preparation-io-lock')
        with (cache / '.preparation-io.lock').open('a') as owner:
            contended = False
            while True:
                try:
                    fcntl.flock(owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        raise RuntimeError('absolute preparation deadline exceeded waiting for cache I/O')
                    if not contended:
                        contended = True
                        # Mark the first refusal once. Keep the entire interval in the existing lock total.
                        with contextlib.suppress(OSError):
                            preparation_progress(root, 'preparation-io-lock', marker='preparation-io-wait')
                    time.sleep(0.05)
            PREPARATION_IO_ROOT, PREPARATION_IO_NEXT = root, 0
            try:
                return install()
            finally:
                PREPARATION_IO_ROOT = None
    return owned_install


def stream_file(path, target=None, checksum=None):
    with open(path, 'rb') as source, (target.open('wb') if target is not None else contextlib.nullcontext()) as outgoing:
        while True:
            preparation_io_gate()
            block = source.read(1024 * 1024)
            if not block:
                break
            if checksum is not None:
                checksum.update(block)
            if outgoing is not None:
                outgoing.write(block)
    if target is not None:
        shutil.copystat(path, target)


def digest(path, target=None):
    value = hashlib.sha256()
    stream_file(path, target, value)
    return value.hexdigest()


def inventory(root, allocated=None, digest_cache=None, staging=None):
    result = {}
    # These belong to the transport/supervisor, or are disposable runtime caches, never lifecycle outputs.
    excluded = {'.git'} | CONTROL_ROOT_FILES | CONTROL_ROOT_DIRECTORIES | RUN_SCRATCH_PATHS
    for parent, directories, files in os.walk(root, followlinks=False):
        for name in sorted(directories + files):
            path = Path(parent) / name
            relative = path.relative_to(root).as_posix()
            if relative in excluded:
                if name in directories:
                    directories.remove(name)
                continue
            info = path.lstat()
            if allocated is not None:
                allocated[0] += info.st_blocks * 512
            mode = stat.S_IMODE(info.st_mode)
            if path.is_symlink():
                target = os.readlink(path)
                if os.path.isabs(target) and target.startswith(str(root) + '/'):
                    target = os.path.relpath(target, path.parent)
                result[relative] = ['link', target]
                if name in directories:
                    directories.remove(name)
            elif path.is_dir():
                result[relative] = ['directory', mode]
                if staging is not None:
                    preparation_io_gate()
                    (staging / relative).mkdir()
            elif path.is_file():
                identity = (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns, mode)
                prior = digest_cache.get(relative) if digest_cache is not None else None
                if staging is not None:
                    value = digest(path, staging / relative)
                else:
                    value = prior[-1] if prior is not None and prior[:-1] == identity else digest(path)
                if digest_cache is not None:
                    digest_cache[relative] = (*identity, value)
                result[relative] = ['file', mode, value]
            else:
                raise RuntimeError('unsupported preparation output: ' + relative)
    return result


def dependency_inputs(entries):
    names = {'package.json', 'bun.lock', 'bun.lockb', 'bunfig.toml'}
    return {name: value for name, value in entries.items()
            if Path(name).name in names or name.startswith('patches/')}


def remove(path):
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path)


def copy_entries(source, destination, entries, move_files=False):
    for name, entry in sorted(entries.items(), key=lambda pair: (pair[0].count('/'), pair[0])):
        preparation_io_gate()
        target = destination / name
        kind = entry[0]
        if kind == 'directory':
            if target.is_symlink() or (target.exists() and not target.is_dir()):
                remove(target)
            target.mkdir(parents=True, exist_ok=True)
            target.chmod(entry[1])
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            remove(target)
            if kind == 'link':
                target.symlink_to(entry[1])
            elif move_files:
                (source / name).replace(target)
                target.chmod(entry[1])
            else:
                # Never share mutable package inodes between runs, the artifact cache or Bun's tarball cache.
                stream_file(source / name, target)


def verified(entry, key, allocated=None, staging=None):
    try:
        if retirement_marker(entry).exists():
            return None
        manifest = json.loads((entry / 'manifest.json').read_text())
        if manifest['key'] != key or manifest['schema'] != 2:
            return None
        if not isinstance(manifest['entries'], dict) or not isinstance(manifest['removed'], list) or not isinstance(manifest['nativeChecks'], list):
            return None
        if any(Path(name).is_absolute() or '..' in Path(name).parts
               for name in [*manifest['entries'], *manifest['removed']]):
            return None
        if inventory(entry / 'payload', allocated, staging=staging) != manifest['entries']:
            return None
        return manifest
    except (OSError, ValueError, KeyError, TypeError):
        return None


def restore_source_artifacts(root, entry, key):
    if not entry.exists():
        return None
    # Keep the streamed files private until the complete payload matches the manifest.
    with tempfile.TemporaryDirectory(prefix='restore-', dir=root / '.temp/check-host') as stage:
        staging = Path(stage)
        manifest = verified(entry, key, staging=staging)
        if manifest is None:
            return None
        touch_artifacts(entry)
        preparation_progress(root, 'artifact-restore')
        for name in manifest['removed']:
            preparation_io_gate()
            remove(root / name)
        copy_entries(staging, root, manifest['entries'], move_files=True)
        return manifest


# First page-in of the ~50MiB statically linked Task binary after frozen install exceeds the 5s Docker probe window
# on a busy check host. This bound is identity verification, not inspect/exec.
NATIVE_BINARY_VERSION_TIMEOUT = 30


def verify_native_packages(root, entries):
    checks = []
    seen = set()
    for name in entries:
        parts = Path(name).parts
        if not name.endswith('/package.json') or 'node_modules' not in parts:
            continue
        # Bun's content-addressed store is a second copy of the same identity; verify the public package only.
        if '.bun' in parts:
            continue
        # Package fixtures and example manifests are not installed package identities.
        last_node_modules = len(parts) - 1 - tuple(reversed(parts)).index('node_modules')
        package_parts = parts[last_node_modules + 1:]
        if not (len(package_parts) == 2 or (len(package_parts) == 3 and package_parts[0].startswith('@'))):
            continue
        package = json.loads((root / name).read_text())
        identity = (package.get('name'), package.get('version', ''))
        if identity in seen:
            continue
        package_root = (root / name).parent
        version = identity[1]
        if package.get('name') == 'workerd':
            match = re.fullmatch(r'1\.(\d{4})(\d{2})(\d{2})\.\d+', version)
            if match is None:
                raise RuntimeError('unrecognized workerd version: ' + version)
            expected = 'workerd ' + '-'.join(match.groups())
            # workerd's own installer catches execution failures and can still exit successfully.
            actual = subprocess.check_output([str(package_root / 'bin/workerd'), '--version'], text=True, cwd=package_root).strip()
            if actual != expected:
                raise RuntimeError('workerd@' + version + ' binary version mismatch: ' + actual)
            seen.add(identity)
            checks.append({'name': 'workerd', 'version': version, 'binaryVersion': actual})
        elif package.get('name') == 'bun':
            if version.split('+')[0] != os.environ['REMOTE_CHECK_PREPARATION_VERSION']:
                raise RuntimeError('bun@' + version + ' does not match the pinned runtime')
            binary = package_root / package['bin']['bun']
            subprocess.run([str(binary), '--eval',
                            'process.exit(Bun.revision === process.argv[1] ? 0 : 1)',
                            os.environ['REMOTE_CHECK_PREPARATION_REVISION']], check=True, cwd=package_root)
            seen.add(identity)
            checks.append({'name': 'bun', 'version': version,
                           'revision': os.environ['REMOTE_CHECK_PREPARATION_REVISION']})
        elif package.get('name') == '@go-task/cli':
            # The JS launcher can download on demand. Require the installed binary before cache publication;
            # native startup must never download into a cache-shared package during an admitted command.
            actual = subprocess.check_output([str(package_root / 'bin/task'), '--version'],
                                             text=True, cwd=package_root,
                                             timeout=NATIVE_BINARY_VERSION_TIMEOUT).strip()
            if re.search(r'(?:^|\s)v?' + re.escape(version) + r'(?:\s|$)', actual) is None:
                raise RuntimeError('@go-task/cli@' + version + ' binary version mismatch: ' + actual)
            seen.add(identity)
            checks.append({'name': '@go-task/cli', 'version': version, 'binaryVersion': actual})
    return sorted(checks, key=lambda item: (item['name'], item['version']))


def native_entries(root, entries):
    # Only immutable registry native packages are reusable independently of checkout source. Workspace lifecycle
    # outputs remain in the source-keyed cache and are regenerated by frozen installation after any source edit.
    packages = []
    for name in entries:
        if not name.endswith('/package.json') or 'node_modules' not in Path(name).parts:
            continue
        try:
            package = json.loads((root / name).read_text())
            identity = package.get('name', '')
            if identity in ['workerd', 'bun', '@go-task/cli'] or identity.startswith(('@cloudflare/workerd-', '@oven/bun-')):
                packages.append((root / name).parent)
        except (OSError, ValueError):
            pass
    selected = {}
    for name, value in entries.items():
        path = root / name
        if any(path == package or package in path.parents for package in packages):
            selected[name] = value
        elif value[0] == 'link':
            target = path.resolve()
            if any(target == package or package in target.parents for package in packages):
                selected[name] = value
    for name in list(selected):
        for parent in Path(name).parents:
            if parent.as_posix() != '.':
                selected[parent.as_posix()] = entries[parent.as_posix()]
    return selected


def touch_artifacts(entry):
    os.utime(entry, None)


# Credit belongs to one maintenance ownership interval. A new process always starts at zero.
# Foreground publishers have no credit; they evict from .cache-bytes under per-key locks only.
RECLAIM_CREDIT = 0
RECLAIM_LIMIT = 64 * 1024 * 1024
MAINTENANCE_STOP = False
MAINTENANCE_STATUS = {}
LAST_REPORT = 0


def detach_artifacts(cache, entry, measured=None):
    global RECLAIM_CREDIT
    # Caller holds the stable per-key lock and has revalidated the measured inode/mtime.
    # Debit before rename: interruption can lose credit, never invent it. Only the singleton owns credit.
    if measured is None or measured > RECLAIM_CREDIT:
        return False
    RECLAIM_CREDIT -= measured
    garbage = cache / '.garbage'
    garbage.mkdir(exist_ok=True)
    entry.rename(garbage / uuid.uuid4().hex)
    MAINTENANCE_STATUS['admittedBytes'] = MAINTENANCE_STATUS.get('admittedBytes', 0) + measured
    return True


# Maintenance state is a bounded checkpoint, not an index of artifact contents.
MAINTENANCE_WORK_BUDGET = 8192
MAINTENANCE_SAFE_RSS_BYTES = 224 * 1024 * 1024
MAINTENANCE_STATE_LIMIT = 512 * 1024
MAINTENANCE_STATUS_LIMIT = 64 * 1024
MAINTENANCE_MARKER_LIMIT = 512
MAINTENANCE_WORK = None
MAINTENANCE_WORK_REMAINING = 0


class DirectoryCursorLost(Exception):
    pass


def bounded_json(path, limit):
    with path.open('rb') as source:
        raw = source.read(limit + 1)
    if len(raw) > limit:
        raise ValueError('bounded JSON file exceeds ' + str(limit) + ' bytes')
    return json.loads(raw)


def atomic_json(path, value, limit):
    encoded = json.dumps(value, sort_keys=True, separators=(',', ':')).encode('utf-8')
    if len(encoded) > limit:
        raise ValueError('bounded JSON state exceeds ' + str(limit) + ' bytes')
    temporary = path.with_name(path.name + '.pending')
    with temporary.open('wb') as target:
        target.write(encoded)
        target.flush()
        os.fsync(target.fileno())
    temporary.replace(path)
    fsync_parent(path.parent)


def diagnostic(error):
    return str(error).replace('\x00', '?')[:512]


def valid_status_shape(value):
    if type(value) is not dict or len(value) > 40:
        return False
    text_limits = {'host': 255, 'cache': 4096, 'accountingWindow': 128, 'state': 64,
                   'phase': 64, 'yieldReason': 64, 'error': 512}
    optional_paths = {'retiringEntry'}
    boolean_fields = {'measurementValid', 'alarm'}
    numeric_fields = {'updatedAt', 'creditBytes', 'admittedBytes', 'deletedBytes', 'deletedNodes',
                      'garbageBytes', 'totalBytes', 'thresholdBytes', 'garbageFraction', 'observedAt',
                      'attachedBytes', 'attachedObservedAt', 'totalMeasuredCacheBytes', 'boundBytes',
                      'windowStartedAt', 'pid', 'memoryHighWaterBytes', 'workNodes', 'workBudget'}
    allowed = set(text_limits) | optional_paths | boolean_fields | numeric_fields | {'schema'}
    for key, item in value.items():
        if key not in allowed:
            return False
        if key in text_limits and key == 'error' and item is None:
            continue
        if key in text_limits and (type(item) is not str or len(item) > text_limits[key]):
            return False
        if key in optional_paths and item is not None and (type(item) is not str or len(item) > 4096):
            return False
        if key in boolean_fields and type(item) is not bool:
            return False
        if key in numeric_fields and (type(item) not in (int, float) or item < 0 or item > 2**63 - 1):
            return False
        if key in numeric_fields and type(item) is float and (item != item or item in (float('inf'), float('-inf'))):
            return False
        if key == 'schema' and (type(item) is not int or item not in (1, 2)):
            return False
    return True


def valid_relative_path(value):
    if type(value) is not str or not value or len(value) > 4096 or value.startswith('/'):
        return False
    parts = value.split('/')
    return all(part not in ('', '.', '..') and len(part) <= 255 and chr(0) not in part for part in parts)


def valid_name_cursor(value):
    return value is None or (type(value) is str and len(value) <= 255 and value not in ('', '.', '..')
                             and '/' not in value and chr(0) not in value)


def valid_identity(value):
    return (type(value) is list and len(value) == 3 and
            all(type(item) is int and 0 <= item <= 2**63 - 1 for item in value))


def fresh_eviction_state():
    return {'namespace': 0, 'cursor': None, 'bytes': 0, 'known': [], 'pending': None, 'plan': None,
            'batchCount': 0}


def fresh_retirement_state():
    return {'namespace': 0, 'cursor': None, 'pending': None}


def fresh_observation_state():
    return {'stage': 'garbage', 'namespace': 0, 'cursor': None, 'bytes': 0, 'pending': None}


def fresh_work_state():
    return {'schema': 4, 'phase': 'initial-observation', 'observation': None,
            'eviction': fresh_eviction_state(), 'retirement': fresh_retirement_state(),
            'tree': None, 'observedGarbage': None}


def valid_observation(value):
    return (type(value) is dict and set(value) == {'stage', 'namespace', 'cursor', 'bytes', 'pending'} and
            value['stage'] in ('garbage', 'namespaces') and type(value['namespace']) is int and
            0 <= value['namespace'] <= 2 and valid_name_cursor(value['cursor']) and
            type(value['bytes']) is int and 0 <= value['bytes'] <= 2**63 - 1 and
            (value['pending'] is None or valid_relative_path(value['pending'])))


def valid_tree_state(value):
    if value is None:
        return True
    if type(value) is not dict or set(value) != {'root', 'identity', 'bytes', 'stack'}:
        return False
    if (not valid_relative_path(value['root']) or not valid_identity(value['identity']) or
            type(value['bytes']) is not int or not 0 <= value['bytes'] <= 2**63 - 1 or
            type(value['stack']) is not list or not value['stack'] or len(value['stack']) > 4096):
        return False
    path_bytes = 0
    for index, frame in enumerate(value['stack']):
        if type(frame) is not dict or set(frame) != {'name', 'cursor', 'identity'}:
            return False
        if (type(frame['name']) is not str or (index == 0 and frame['name'] != '') or
                (index > 0 and not valid_name_cursor(frame['name'])) or not valid_name_cursor(frame['cursor'])):
            return False
        if not valid_identity(frame['identity']):
            return False
        if index > 0 and value['stack'][index - 1]['cursor'] != frame['name']:
            return False
        path_bytes += len(frame['name'].encode('utf-8', errors='surrogatepass'))
    return path_bytes <= 128 * 1024


def valid_eviction_state(value):
    if type(value) is not dict or set(value) != {'namespace', 'cursor', 'bytes', 'known', 'pending', 'plan', 'batchCount'}:
        return False
    if (type(value['namespace']) is not int or not 0 <= value['namespace'] <= 2 or
            not valid_name_cursor(value['cursor']) or type(value['bytes']) is not int or
            not 0 <= value['bytes'] <= 2**63 - 1 or type(value['known']) is not list or len(value['known']) > 32 or
            type(value['batchCount']) is not int or not 0 <= value['batchCount'] <= 128):
        return False
    for item in value['known']:
        if (type(item) is not list or len(item) != 6 or type(item[0]) is not int or not 0 <= item[0] <= 2**63 - 1 or
                type(item[1]) is not int or not 0 <= item[1] <= 2**63 - 1 or
                type(item[2]) is not int or not 0 <= item[2] <= 2**63 - 1 or
                not valid_relative_path(item[3]) or type(item[4]) is not int or not 0 <= item[4] <= 2**63 - 1 or
                type(item[5]) is not bool):
            return False
    pending = value['pending']
    if pending is not None and (type(pending) is not dict or
            set(pending) not in ({'name', 'identity', 'oldSize', 'invalid'},
                                 {'name', 'identity', 'oldSize', 'invalid', 'size'}) or
            not valid_relative_path(pending['name']) or not valid_identity(pending['identity']) or
            type(pending['oldSize']) is not int or not 0 <= pending['oldSize'] <= 2**63 - 1 or
            type(pending['invalid']) is not bool):
        return False
    if pending is not None and 'size' in pending and (
            type(pending['size']) is not int or not 0 <= pending['size'] <= 2**63 - 1):
        return False
    plan = value['plan']
    if plan is not None and (type(plan) is not dict or set(plan) != {'index', 'garbage', 'bound', 'stage'} or
            type(plan['index']) is not int or not 0 <= plan['index'] <= len(value['known']) or
            type(plan['garbage']) is not int or not 0 <= plan['garbage'] <= 2**63 - 1 or
            type(plan['bound']) is not int or not 0 <= plan['bound'] <= 2**63 - 1 or
            plan['stage'] not in ('select', 'measure', 'apply', 'clean', 'reobserve', 'retire')):
        return False
    if plan is not None and plan['stage'] in ('apply', 'clean', 'reobserve', 'retire') and (
            pending is None or 'size' not in pending):
        return False
    return True


def valid_retirement_state(value):
    if type(value) is not dict or set(value) != {'namespace', 'cursor', 'pending'}:
        return False
    if type(value['namespace']) is not int or not 0 <= value['namespace'] <= 2 or not valid_name_cursor(value['cursor']):
        return False
    pending = value['pending']
    if pending is None:
        return True
    return (type(pending) is dict and set(pending) == {'kind', 'path', 'identity', 'stage', 'oldSize'} and
            pending['kind'] in ('resume', 'in-place') and valid_relative_path(pending['path']) and
            valid_identity(pending['identity']) and pending['stage'] in ('observe', 'delete', 'finish', 'final-observation') and
            type(pending['oldSize']) is int and 0 <= pending['oldSize'] <= 2**63 - 1)


def valid_work_state(value):
    if type(value) is not dict or set(value) != {'schema', 'phase', 'observation', 'eviction', 'retirement', 'tree', 'observedGarbage'}:
        return False
    if value['schema'] != 4 or value['phase'] not in ('initial-observation', 'clean-garbage', 'retirements',
            'pre-eviction-observation', 'eviction', 'final-observation', 'idle'):
        return False
    if value['observation'] is not None and not valid_observation(value['observation']):
        return False
    if not valid_eviction_state(value['eviction']) or not valid_retirement_state(value['retirement']) or not valid_tree_state(value['tree']):
        return False
    return value['observedGarbage'] is None or (type(value['observedGarbage']) is int and 0 <= value['observedGarbage'] <= 2**63 - 1)


def memory_high_water_bytes():
    return int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024)


def work_available():
    return (MAINTENANCE_WORK_REMAINING > 0 and not MAINTENANCE_STOP and
            memory_high_water_bytes() < MAINTENANCE_SAFE_RSS_BYTES)


def spend_work():
    global MAINTENANCE_WORK_REMAINING
    if not work_available():
        return False
    MAINTENANCE_WORK_REMAINING -= 1
    return True


def save_work_state(cache):
    atomic_json(cache / '.sweep-state.json', MAINTENANCE_WORK, MAINTENANCE_STATE_LIMIT)


def owner_relative(cache, path):
    return path.relative_to(cache).as_posix()


def owner_path(cache, relative):
    if not valid_relative_path(relative):
        raise ValueError('invalid owner-relative maintenance path')
    return cache.joinpath(*relative.split('/'))


def directory_identity(info):
    return [info.st_dev, info.st_ino, info.st_mtime_ns]


def open_directory(path, expected=None):
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | getattr(os, 'O_CLOEXEC', 0)
    descriptor = os.open(path, flags)
    info = os.fstat(descriptor)
    if expected is not None and directory_identity(info) != expected:
        os.close(descriptor)
        raise DirectoryCursorLost(str(path))
    return descriptor, info


def directory_entries_after(path, cursor, expected=None):
    descriptor, _ = open_directory(path, expected)
    try:
        with os.scandir(descriptor) as stream:
            found = cursor is None
            for item in stream:
                name = item.name
                if not found:
                    if name == cursor:
                        found = True
                    continue
                if cursor is not None and name == cursor:
                    continue
                yield name, None
            if not found:
                raise DirectoryCursorLost(str(path))
    finally:
        os.close(descriptor)


def maintenance_temporary_name(name):
    return name in ('.sweep-state.json.pending', '.maintenance-status.json.pending')


def valid_status_record(value):
    return valid_status_shape(value)


def maintenance_report(cache, force=False, **values):
    global LAST_REPORT
    if 'error' in values and values['error'] is not None:
        values['error'] = diagnostic(values['error'])
    if 'retiringEntry' in values and values['retiringEntry'] is not None:
        values['retiringEntry'] = str(values['retiringEntry'])[:4096]
    MAINTENANCE_STATUS.update(values)
    now = time.monotonic()
    if not force and now - LAST_REPORT < 5:
        return
    LAST_REPORT = now
    MAINTENANCE_STATUS.update(schema=2, host=platform.node()[:255], cache=str(cache)[:4096], updatedAt=time.time(),
                              creditBytes=RECLAIM_CREDIT, accountingWindow='current singleton process',
                              memoryHighWaterBytes=memory_high_water_bytes(),
                              workBudget=MAINTENANCE_WORK_BUDGET,
                              workNodes=MAINTENANCE_WORK_BUDGET - MAINTENANCE_WORK_REMAINING)
    snapshot = dict(MAINTENANCE_STATUS)
    try:
        atomic_json(cache / '.maintenance-status.json', snapshot, MAINTENANCE_STATUS_LIMIT)
    except OSError as error:
        print('remote-check: cache diagnostics write failed: ' + diagnostic(error), file=sys.stderr, flush=True)
    print('remote-check: cache maintenance ' + json.dumps(snapshot, sort_keys=True), file=sys.stderr, flush=True)


def load_work_state(cache):
    path = cache / '.sweep-state.json'
    try:
        value = bounded_json(path, MAINTENANCE_STATE_LIMIT)
    except FileNotFoundError:
        return fresh_work_state(), None
    except (OSError, ValueError, TypeError, RecursionError) as error:
        return fresh_work_state(), diagnostic(error)
    if not valid_work_state(value):
        return fresh_work_state(), 'invalid fixed-shape maintenance state'
    return value, None


def measure_tree(cache, entry):
    # One directory stream is open at a time. Name cursors are searched in a fresh stream and are never
    # interpreted as kernel cookies. A changed path or cursor discards the partial sum and starts over.
    global MAINTENANCE_WORK
    if MAINTENANCE_WORK is None:
        MAINTENANCE_WORK = fresh_work_state()
    try:
        info = entry.lstat()
    except FileNotFoundError:
        MAINTENANCE_WORK['tree'] = None
        return 0
    if not stat.S_ISDIR(info.st_mode) or stat.S_ISLNK(info.st_mode):
        if not spend_work():
            return None
        MAINTENANCE_WORK['tree'] = None
        return info.st_blocks * 512
    relative = owner_relative(cache, entry)
    identity = directory_identity(info)
    tree = MAINTENANCE_WORK.get('tree')
    if tree is None or tree['root'] != relative or tree['identity'] != identity:
        tree = {'root': relative, 'identity': identity, 'bytes': info.st_blocks * 512,
                'stack': [{'name': '', 'cursor': None, 'identity': identity}]}
        MAINTENANCE_WORK['tree'] = tree
    processed = 0
    while tree['stack'] and not MAINTENANCE_STOP:
        frame = tree['stack'][-1]
        directory = entry.joinpath(*[item['name'] for item in tree['stack'][1:]])
        try:
            descriptor, opened = open_directory(directory, frame['identity'])
        except DirectoryCursorLost:
            MAINTENANCE_WORK['tree'] = None
            save_work_state(cache)
            return None
        except FileNotFoundError:
            MAINTENANCE_WORK['tree'] = None
            return None
        descended = False
        cursor_found = frame['cursor'] is None
        partial = False
        try:
            with os.scandir(descriptor) as stream:
                for child in stream:
                    name = child.name
                    if not cursor_found:
                        if name == frame['cursor']:
                            cursor_found = True
                        continue
                    if frame['cursor'] is not None and name == frame['cursor']:
                        continue
                    if not work_available():
                        partial = True
                        break
                    try:
                        child_info = child.stat(follow_symlinks=False)
                    except FileNotFoundError:
                        partial = True
                        break
                    if not spend_work():
                        partial = True
                        break
                    frame['cursor'] = name
                    tree['bytes'] += child_info.st_blocks * 512
                    processed += 1
                    if stat.S_ISDIR(child_info.st_mode) and not stat.S_ISLNK(child_info.st_mode):
                        tree['stack'].append({'name': name, 'cursor': None,
                                              'identity': directory_identity(child_info)})
                        descended = True
                        break
                    if processed % 64 == 0:
                        save_work_state(cache)
                if not cursor_found:
                    raise DirectoryCursorLost(str(directory))
                if not partial and not descended:
                    tree['stack'].pop()
        except DirectoryCursorLost:
            MAINTENANCE_WORK['tree'] = None
            save_work_state(cache)
            return None
        finally:
            os.close(descriptor)
        if partial:
            save_work_state(cache)
            maintenance_report(cache, state='measuring', phase='tree-measurement', measurementValid=False)
            return None
    if MAINTENANCE_STOP:
        save_work_state(cache)
        return None
    result = tree['bytes']
    MAINTENANCE_WORK['tree'] = None
    save_work_state(cache)
    return result


def complete_observation(cache, observation):
    size = observation['bytes']
    total = shutil.disk_usage(cache).total
    if total <= 0:
        raise OSError('filesystem capacity unavailable')
    alarm = size > total * .05 or (size == total * .05 and MAINTENANCE_STATUS.get('alarm', False))
    MAINTENANCE_WORK['observedGarbage'] = size
    MAINTENANCE_WORK['observation'] = None
    save_work_state(cache)
    maintenance_report(cache, force=True, state='observed', phase='complete-measurement', measurementValid=True,
        garbageBytes=size, totalBytes=total, thresholdBytes=total * .05, garbageFraction=size / total,
        alarm=alarm, observedAt=time.time())
    if alarm:
        print('remote-check: ALARM garbage exceeds 5% host=' + platform.node() + ' cache=' + str(cache) +
              ' measuredBytes=' + str(size) + ' totalBytes=' + str(total) + ' thresholdBytes=' +
              str(total * .05), file=sys.stderr, flush=True)


def observe_garbage(cache):
    # A partial observation persists its phase and sum; it never changes the last complete alarm.
    observation = MAINTENANCE_WORK.get('observation')
    if observation is None:
        observation = fresh_observation_state()
        MAINTENANCE_WORK['observation'] = observation
    maintenance_report(cache, force=True, state='measuring', phase='garbage-measurement', measurementValid=False)
    if observation['stage'] == 'garbage':
        garbage = cache / '.garbage'
        if garbage.exists():
            measured = measure_tree(cache, garbage)
            if measured is None:
                save_work_state(cache)
                return False
            observation['bytes'] += max(0, measured - garbage.lstat().st_blocks * 512)
        observation['stage'] = 'namespaces'
        save_work_state(cache)
    if observation['pending'] is not None:
        entry = owner_path(cache, observation['pending'])
        measured = measure_tree(cache, entry)
        if measured is None:
            save_work_state(cache)
            return False
        observation['bytes'] += measured
        observation['pending'] = None
        save_work_state(cache)
    while observation['namespace'] < 2 and not MAINTENANCE_STOP:
        namespace = cache if observation['namespace'] == 0 else cache / 'native'
        if not namespace.exists():
            observation['namespace'] += 1
            observation['cursor'] = None
            continue
        try:
            with contextlib.closing(directory_entries_after(namespace, observation['cursor'])) as stream:
                for name, _ in stream:
                    if maintenance_temporary_name(name):
                        continue
                    if not spend_work():
                        save_work_state(cache)
                        return False
                    if re.fullmatch(r'[a-f0-9]{64}\.retiring', name):
                        marker_entry = namespace / name
                        observation['pending'] = owner_relative(cache, namespace / name[:-9])
                        observation['cursor'] = name
                        save_work_state(cache)
                        entry = owner_path(cache, observation['pending'])
                        if entry.exists():
                            measured = measure_tree(cache, entry)
                            if measured is None:
                                return False
                            observation['bytes'] += measured
                        observation['pending'] = None
                    else:
                        observation['cursor'] = name
                    if MAINTENANCE_WORK_REMAINING <= 0:
                        save_work_state(cache)
                        return False
                    if MAINTENANCE_WORK_REMAINING % 64 == 0:
                        save_work_state(cache)
        except DirectoryCursorLost:
            MAINTENANCE_WORK['tree'] = None
            MAINTENANCE_WORK['observation'] = fresh_observation_state()
            save_work_state(cache)
            return False
        observation['namespace'] += 1
        observation['cursor'] = None
        save_work_state(cache)
    if MAINTENANCE_STOP:
        save_work_state(cache)
        return False
    complete_observation(cache, observation)
    return True


def first_removal_node(root):
    # Rewalk from the root after each unlink. Deleted entries are the durable cursor, so a restart cannot
    # lose position. Only one path and one directory stream are retained.
    path = root
    while True:
        try:
            info = path.lstat()
        except FileNotFoundError:
            return None
        if stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode):
            try:
                descriptor, opened = open_directory(path, directory_identity(info))
            except DirectoryCursorLost:
                continue
            except FileNotFoundError:
                continue
            child_name = None
            try:
                with os.scandir(descriptor) as stream:
                    for child in stream:
                        child_name = child.name
                        break
            finally:
                os.close(descriptor)
            if child_name is not None:
                path = path / child_name
                continue
        return path, info


def fsync_parent(path):
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | getattr(os, 'O_CLOEXEC', 0)
    descriptor = os.open(path, flags)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def delete_tree(cache, root, keep_root=False):
    global RECLAIM_CREDIT
    while not MAINTENANCE_STOP:
        if not work_available():
            return False
        found = first_removal_node(root)
        if found is None:
            return True
        path, observed = found
        if keep_root and path == root:
            return True
        try:
            current = path.lstat()
        except FileNotFoundError:
            continue
        if (current.st_dev, current.st_ino) != (observed.st_dev, observed.st_ino):
            continue
        if stat.S_ISDIR(current.st_mode) and not stat.S_ISLNK(current.st_mode):
            path.rmdir()
        else:
            os.unlink(path)
        fsync_parent(path.parent)
        # Hardlinked legacy files earn nothing until their final link is removed.
        freed = current.st_blocks * 512 if stat.S_ISDIR(current.st_mode) or current.st_nlink == 1 else 0
        RECLAIM_CREDIT = min(RECLAIM_LIMIT, RECLAIM_CREDIT + freed)
        MAINTENANCE_STATUS['deletedBytes'] = MAINTENANCE_STATUS.get('deletedBytes', 0) + freed
        MAINTENANCE_STATUS['deletedNodes'] = MAINTENANCE_STATUS.get('deletedNodes', 0) + 1
        spend_work()
        maintenance_report(cache, state='deleting', phase='tree-deletion', measurementValid=False)
    return False


def clean_garbage(cache):
    garbage = cache / '.garbage'
    return True if not garbage.exists() else delete_tree(cache, garbage, keep_root=True)


def retirement_marker(entry):
    return entry.parent / (entry.name + '.retiring')


def read_retirement_identity(marker):
    identity = bounded_json(marker, MAINTENANCE_MARKER_LIMIT)
    if not valid_identity(identity):
        raise ValueError('invalid retirement identity')
    return identity


def finish_retirement(entry):
    with (entry.parent / (entry.name + '.lock')).open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return False
        (entry.parent / (entry.name + '.invalid')).unlink(missing_ok=True)
        retirement_marker(entry).unlink(missing_ok=True)
    fsync_parent(entry.parent)
    return True


def persist_retirement_marker(marker, identity):
    with marker.open('wb') as record:
        record.write(json.dumps(identity, separators=(',', ':')).encode('ascii'))
        record.flush()
        os.fsync(record.fileno())
    fsync_parent(marker.parent)


def continue_retirement(cache):
    retirement = MAINTENANCE_WORK['retirement']
    pending = retirement['pending']
    if pending is None:
        return True
    entry = owner_path(cache, pending['path'])
    if pending['stage'] == 'observe':
        if not observe_garbage(cache):
            return False
        pending['stage'] = 'delete'
        save_work_state(cache)
    if pending['stage'] == 'delete':
        if not delete_tree(cache, entry):
            return False
        pending['stage'] = 'finish'
        save_work_state(cache)
    if pending['stage'] == 'finish':
        if not finish_retirement(entry):
            return False
        pending['stage'] = 'final-observation' if pending['kind'] == 'in-place' else 'done'
        maintenance_report(cache, force=True, retiringEntry=None, state='deleting',
                           phase='retirement-finished', measurementValid=False)
    if pending['stage'] == 'final-observation':
        if not observe_garbage(cache):
            return False
        eviction = MAINTENANCE_WORK['eviction']
        eviction['bytes'] = max(0, eviction['bytes'] - pending['oldSize'])
        if eviction['plan'] is not None:
            eviction['plan']['garbage'] = MAINTENANCE_WORK['observedGarbage']
            eviction['plan']['index'] += 1
            eviction['plan']['stage'] = 'select'
    retirement['pending'] = None
    save_work_state(cache)
    return True


def retire_in_place(cache, entry, identity, old_size=0):
    # A durable tombstone makes the selected entry unavailable before bounded deletion starts.
    current_pending = MAINTENANCE_WORK['retirement']['pending']
    if current_pending is not None and current_pending['kind'] == 'in-place' and current_pending['path'] == owner_relative(cache, entry):
        return continue_retirement(cache)
    marker = retirement_marker(entry)
    with (entry.parent / (entry.name + '.lock')).open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
        if entry.exists():
            info = entry.lstat()
            if [info.st_mtime_ns, info.st_dev, info.st_ino] != identity:
                return True
            if marker.exists():
                if read_retirement_identity(marker) != identity:
                    raise RuntimeError('retirement identity changed: ' + str(entry))
            else:
                persist_retirement_marker(marker, identity)
    MAINTENANCE_WORK['retirement']['pending'] = {
        'kind': 'in-place', 'path': owner_relative(cache, entry),
        'identity': [identity[1], identity[2], identity[0]], 'stage': 'observe', 'oldSize': old_size}
    maintenance_report(cache, force=True, retiringEntry=str(entry), state='measuring',
                       phase='retirement-observation', measurementValid=False)
    save_work_state(cache)
    return continue_retirement(cache)


def resume_retirements(cache):
    retirement = MAINTENANCE_WORK['retirement']
    if retirement['pending'] is not None:
        return continue_retirement(cache)
    while retirement['namespace'] < 2 and not MAINTENANCE_STOP:
        namespace = cache if retirement['namespace'] == 0 else cache / 'native'
        if not namespace.exists():
            retirement['namespace'] += 1
            retirement['cursor'] = None
            continue
        try:
            with contextlib.closing(directory_entries_after(namespace, retirement['cursor'])) as stream:
                for name, _ in stream:
                    if maintenance_temporary_name(name):
                        continue
                    if not spend_work():
                        save_work_state(cache)
                        return False
                    if not re.fullmatch(r'[a-f0-9]{64}\.retiring', name):
                        retirement['cursor'] = name
                        continue
                    entry = namespace / name[:-9]
                    marker = namespace / name
                    identity = read_retirement_identity(marker)
                    if entry.exists():
                        with (namespace / (entry.name + '.lock')).open('a') as lock:
                            try:
                                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                            except BlockingIOError:
                                retirement['cursor'] = name
                                continue
                            info = entry.lstat()
                            if [info.st_dev, info.st_ino] != identity[1:]:
                                raise RuntimeError('retirement inode changed: ' + str(entry))
                        retirement['pending'] = {'kind': 'resume', 'path': owner_relative(cache, entry),
                            'identity': [identity[1], identity[2], identity[0]], 'stage': 'delete', 'oldSize': 0}
                        maintenance_report(cache, force=True, retiringEntry=str(entry), state='deleting',
                                           phase='retirement-resume', measurementValid=False)
                        if not continue_retirement(cache):
                            return False
                    else:
                        (entry.parent / (entry.name + '.invalid')).unlink(missing_ok=True)
                        marker.unlink(missing_ok=True)
                        fsync_parent(namespace)
                    # Keep the preceding surviving entry as the name cursor while this marker disappears.
                    if MAINTENANCE_WORK_REMAINING <= 0:
                        save_work_state(cache)
                        return False
        except DirectoryCursorLost:
            retirement['cursor'] = None
            save_work_state(cache)
            return False
        retirement['namespace'] += 1
        retirement['cursor'] = None
        save_work_state(cache)
    return retirement['namespace'] == 2


def eviction_candidate(cache, eviction):
    pending = eviction['pending']
    if pending is None:
        return True
    entry = owner_path(cache, pending['name'])
    try:
        size = measure_tree(cache, entry)
    except FileNotFoundError:
        eviction['pending'] = None
        return True
    if size is None:
        return False
    try:
        current = entry.lstat()
    except FileNotFoundError:
        eviction['pending'] = None
        return True
    if directory_identity(current) != pending['identity']:
        eviction['pending'] = None
        return True
    eviction['bytes'] += size
    eviction['known'].append([pending['identity'][2], pending['identity'][0], pending['identity'][1],
                              pending['name'], size, pending['invalid']])
    eviction['known'].sort(key=lambda item: (not item[5], item[0]))
    del eviction['known'][32:]
    eviction['pending'] = None
    save_work_state(cache)
    return True


def process_eviction_plan(cache, eviction):
    plan = eviction['plan']
    while plan is not None and not MAINTENANCE_STOP:
        if plan['stage'] == 'select':
            if plan['index'] >= len(eviction['known']):
                break
            if eviction['bytes'] + plan['garbage'] <= plan['bound'] and not eviction['known'][plan['index']][5]:
                break
            item = eviction['known'][plan['index']]
            eviction['pending'] = {'name': item[3], 'identity': [item[1], item[2], item[0]],
                                   'oldSize': item[4], 'invalid': item[5]}
            plan['stage'] = 'measure'
        pending = eviction['pending']
        entry = owner_path(cache, pending['name'])
        if plan['stage'] == 'measure':
            try:
                size = measure_tree(cache, entry)
            except FileNotFoundError:
                size = None
                eviction['pending'] = None
                plan['index'] += 1
                plan['stage'] = 'select'
                continue
            if size is None:
                maintenance_report(cache, state='measuring', phase='eviction-measurement', measurementValid=False)
                save_work_state(cache)
                return False
            eviction['pending']['size'] = size
            plan['stage'] = 'apply'
            save_work_state(cache)
        if plan['stage'] == 'apply':
            pending = eviction['pending']
            entry = owner_path(cache, pending['name'])
            size = pending['size']
            try:
                with (entry.parent / (entry.name + '.lock')).open('a') as lock:
                    try:
                        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    except BlockingIOError:
                        eviction['pending'] = None
                        plan['index'] += 1
                        plan['stage'] = 'select'
                        continue
                    info = entry.lstat()
                    identity = [info.st_mtime_ns, info.st_dev, info.st_ino]
                    if identity != [pending['identity'][2], pending['identity'][0], pending['identity'][1]]:
                        eviction['pending'] = None
                        plan['index'] += 1
                        plan['stage'] = 'select'
                        continue
                    detached = detach_artifacts(cache, entry, size)
            except FileNotFoundError:
                eviction['pending'] = None
                plan['index'] += 1
                plan['stage'] = 'select'
                continue
            if detached:
                (entry.parent / (entry.name + '.invalid')).unlink(missing_ok=True)
                eviction['bytes'] = max(0, eviction['bytes'] - pending['oldSize'])
                plan['garbage'] += size
                plan['stage'] = 'clean'
            elif plan['garbage'] == 0:
                plan['stage'] = 'retire'
            else:
                eviction['pending'] = None
                plan['index'] += 1
                plan['stage'] = 'select'
            save_work_state(cache)
        if plan['stage'] == 'clean':
            if not clean_garbage(cache):
                maintenance_report(cache, state='deleting', phase='garbage-drain', measurementValid=False)
                save_work_state(cache)
                return False
            plan['stage'] = 'reobserve'
        if plan['stage'] == 'reobserve':
            if not observe_garbage(cache):
                return False
            plan['garbage'] = MAINTENANCE_WORK['observedGarbage']
            eviction['pending'] = None
            plan['index'] += 1
            plan['stage'] = 'select'
        if plan['stage'] == 'retire':
            pending = eviction['pending']
            identity = [pending['identity'][2], pending['identity'][0], pending['identity'][1]]
            if not retire_in_place(cache, entry, identity, pending['oldSize']):
                return False
            if MAINTENANCE_WORK['retirement']['pending'] is None and plan['index'] < len(eviction['known']) and plan['stage'] == 'retire':
                eviction['pending'] = None
                plan['index'] += 1
                plan['stage'] = 'select'
            # continue_retirement accounts for the removed bytes and advances the plan.
            plan = eviction['plan']
            continue
    if MAINTENANCE_STOP:
        save_work_state(cache)
        return False
    if plan is not None:
        MAINTENANCE_STATUS.update(attachedBytes=eviction['bytes'], attachedObservedAt=time.time(),
                                  totalMeasuredCacheBytes=eviction['bytes'] + plan['garbage'],
                                  boundBytes=plan['bound'])
    eviction['plan'] = None
    eviction['pending'] = None
    eviction['namespace'] = 0
    eviction['cursor'] = None
    eviction['bytes'] = 0
    eviction['known'] = []
    eviction['batchCount'] = 0
    save_work_state(cache)
    return True


def evict_artifacts(cache):
    # Namespace pages and per-tree measurements share one finite work budget.
    eviction = MAINTENANCE_WORK['eviction']
    if eviction['plan'] is not None:
        return process_eviction_plan(cache, eviction)
    if eviction['pending'] is not None and not eviction_candidate(cache, eviction):
        return False
    while eviction['namespace'] < 2 and eviction['batchCount'] < 128 and not MAINTENANCE_STOP:
        namespace = cache if eviction['namespace'] == 0 else cache / 'native'
        if not namespace.exists():
            eviction['namespace'] += 1
            eviction['cursor'] = None
            continue
        try:
            with contextlib.closing(directory_entries_after(namespace, eviction['cursor'])) as stream:
                for name, _ in stream:
                    if maintenance_temporary_name(name):
                        continue
                    if not spend_work():
                        save_work_state(cache)
                        return False
                    eviction['cursor'] = name
                    eviction['batchCount'] += 1
                    if re.fullmatch(r'[a-f0-9]{64}', name):
                        entry = namespace / name
                        try:
                            info = entry.lstat()
                            if stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode) and not retirement_marker(entry).exists():
                                eviction['pending'] = {'name': owner_relative(cache, entry),
                                    'identity': directory_identity(info), 'oldSize': 0,
                                    'invalid': (entry.parent / (entry.name + '.invalid')).exists()}
                                if not eviction_candidate(cache, eviction):
                                    return False
                        except FileNotFoundError:
                            pass
                    if eviction['batchCount'] >= 128 or MAINTENANCE_WORK_REMAINING <= 0:
                        save_work_state(cache)
                        if MAINTENANCE_WORK_REMAINING <= 0:
                            return False
                        break
        except DirectoryCursorLost:
            MAINTENANCE_WORK['tree'] = None
            MAINTENANCE_WORK['eviction'] = fresh_eviction_state()
            save_work_state(cache)
            return False
        if eviction['batchCount'] >= 128:
            eviction['batchCount'] = 0
            save_work_state(cache)
            return True
        eviction['namespace'] += 1
        eviction['cursor'] = None
        save_work_state(cache)
    if MAINTENANCE_STOP:
        return False
    if eviction['namespace'] < 2:
        return True
    disk = shutil.disk_usage(cache)
    garbage = MAINTENANCE_WORK['observedGarbage'] or 0
    bound = max(0, min(disk.total // 10, eviction['bytes'] + garbage + disk.free - disk.total // 10))
    eviction['known'].sort(key=lambda item: (not item[5], item[0]))
    eviction['plan'] = {'index': 0, 'garbage': garbage, 'bound': bound, 'stage': 'select'}
    save_work_state(cache)
    return process_eviction_plan(cache, eviction)


def maintain(cache, service=False):
    global RECLAIM_CREDIT, MAINTENANCE_STOP, MAINTENANCE_WORK, MAINTENANCE_WORK_REMAINING
    cache.mkdir(parents=True, exist_ok=True)
    # Stable across service replacement and independent of run scopes. A competing registration exits harmlessly.
    with (cache / '.maintenance.lock').open('a') as owner:
        try:
            fcntl.flock(owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        RECLAIM_CREDIT = 0
        MAINTENANCE_STOP = False
        MAINTENANCE_WORK_REMAINING = MAINTENANCE_WORK_BUDGET
        try:
            previous = bounded_json(cache / '.maintenance-status.json', MAINTENANCE_STATUS_LIMIT)
            if valid_status_record(previous) and previous.get('cache') == str(cache):
                MAINTENANCE_STATUS.update(previous)
            elif not valid_status_record(previous):
                maintenance_report(cache, force=True, state='error', phase='status-read',
                                   measurementValid=False, error='invalid fixed-shape maintenance status')
        except FileNotFoundError:
            pass
        except (OSError, ValueError, TypeError, RecursionError) as error:
            maintenance_report(cache, force=True, state='error', phase='status-read',
                               measurementValid=False, error=error)
        MAINTENANCE_WORK, state_error = load_work_state(cache)
        if state_error:
            maintenance_report(cache, force=True, state='error', phase='sweep-state-read',
                               measurementValid=False, error=state_error)
        MAINTENANCE_STATUS.pop('yieldReason', None)
        MAINTENANCE_STATUS.update(windowStartedAt=time.time(), pid=os.getpid(),
                                  deletedBytes=0, deletedNodes=0, admittedBytes=0,
                                  measurementValid=False, memoryHighWaterBytes=memory_high_water_bytes())
        if service and update_host_pressure(cache.parent / 'slots')[0] != 'clear':
            maintenance_report(cache, force=True, state='deferred', phase=MAINTENANCE_WORK['phase'],
                               error=None, measurementValid=False)
            save_work_state(cache)
            return 0
        for number in [signal.SIGTERM, signal.SIGINT, signal.SIGHUP]:
            signal.signal(number, lambda *_: globals().__setitem__('MAINTENANCE_STOP', True))
        if MAINTENANCE_WORK['phase'] == 'idle':
            MAINTENANCE_WORK['phase'] = 'initial-observation'
            MAINTENANCE_WORK['observation'] = None
            MAINTENANCE_WORK['retirement'] = fresh_retirement_state()
        try:
            while work_available():
                phase = MAINTENANCE_WORK['phase']
                if phase == 'initial-observation':
                    if not observe_garbage(cache):
                        break
                    MAINTENANCE_WORK['phase'] = 'clean-garbage'
                elif phase == 'clean-garbage':
                    if not clean_garbage(cache):
                        break
                    MAINTENANCE_WORK['phase'] = 'retirements'
                elif phase == 'retirements':
                    if not resume_retirements(cache):
                        break
                    MAINTENANCE_WORK['phase'] = 'pre-eviction-observation'
                elif phase == 'pre-eviction-observation':
                    if not observe_garbage(cache):
                        break
                    MAINTENANCE_WORK['phase'] = 'eviction'
                elif phase == 'eviction':
                    if not evict_artifacts(cache):
                        break
                    MAINTENANCE_WORK['phase'] = 'final-observation'
                elif phase == 'final-observation':
                    if not observe_garbage(cache):
                        break
                    MAINTENANCE_WORK['phase'] = 'idle'
                    MAINTENANCE_STATUS.pop('yieldReason', None)
                    maintenance_report(cache, force=True, state='idle', phase='complete',
                                       measurementValid=True, error=None)
                    save_work_state(cache)
                elif phase == 'idle':
                    break
                save_work_state(cache)
            if MAINTENANCE_STOP:
                maintenance_report(cache, force=True, state='stopped', phase=MAINTENANCE_WORK['phase'],
                                   measurementValid=False)
            elif MAINTENANCE_WORK['phase'] != 'idle':
                reason = 'memory-high-water' if memory_high_water_bytes() >= MAINTENANCE_SAFE_RSS_BYTES else 'work-budget'
                maintenance_report(cache, force=True, state='yielded', phase=MAINTENANCE_WORK['phase'],
                                   measurementValid=False, yieldReason=reason)
            save_work_state(cache)
        except Exception as error:
            maintenance_report(cache, force=True, state='error', phase=MAINTENANCE_WORK['phase'],
                               measurementValid=False, error=error)
            save_work_state(cache)
            raise
    return 0


def captured_maintenance(source):
    import base64, zlib
    encoded = base64.b64encode(zlib.compress(source)).decode('ascii')
    # ExecStart expands dollars and percent specifiers; transfer only inert compressed source.
    return 'import base64,zlib;MAINTENANCE_SOURCE=zlib.decompress(base64.b64decode(' + repr(encoded) + '));exec(MAINTENANCE_SOURCE)'


def register_maintenance(cache):
    # Reconciliation itself is systemd-owned: no check waits for stop/restart or a stale captured program.
    # A stable file lock also protects simultaneous registrations from different completed checks.
    cache.mkdir(parents=True, exist_ok=True)
    with (cache / '.maintenance-registration.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        unit = 'rezics-check-cache-maintenance'
        source = globals().get('MAINTENANCE_SOURCE')
        if source is None:
            source = Path(__file__).read_bytes()
        generation = hashlib.sha256(source).hexdigest()
        def control(*args):
            return subprocess.run(['systemctl', *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                  text=True, timeout=30)
        # The previous timer can otherwise continue running its old three-second program.
        stopped = control('stop', unit + '.timer')
        if stopped.returncode and 'not loaded' not in stopped.stderr and 'not found' not in stopped.stderr:
            raise RuntimeError(stopped.stderr.strip() or 'cannot stop legacy maintenance timer')
        current = control('show', unit + '.service', '--property=ExecStart', '--value')
        if current.returncode == 0 and generation in current.stdout:
            started = control('start', unit + '.service')
            if started.returncode:
                raise RuntimeError(started.stderr.strip() or 'cannot start cache maintenance')
            return 0
        stopped = control('stop', unit + '.service')
        if stopped.returncode and 'not loaded' not in stopped.stderr and 'not found' not in stopped.stderr:
            raise RuntimeError(stopped.stderr.strip() or 'cannot stop stale cache maintenance')
        control('reset-failed', unit + '.service')
        result = subprocess.run(['systemd-run', '--unit=' + unit, '--collect', '--no-block',
            '-p', 'Restart=no',
            '-p', 'TimeoutStopSec=15s', '-p', 'KillMode=control-group',
            '-p', 'MemoryMax=256M', '-p', 'CPUQuota=20%', '-p', 'IOSchedulingClass=idle',
            '-p', 'IOWeight=1', '-p', 'Nice=19',
            'python3', '-c', captured_maintenance(source), 'maintain', str(cache), generation],
            timeout=30)
        if result.returncode:
            raise RuntimeError('maintenance service registration failed: ' + str(result.returncode))
    return 0


def schedule_maintenance(root, source):
    # --no-block only registers a reconciler outside the run. Its retries and replacement cannot delay the result.
    try:
        result = subprocess.run(['systemd-run', '--unit=rezics-check-cache-registration', '--collect', '--no-block',
            '-p', 'Restart=on-failure', '-p', 'RestartSec=5s', '-p', 'TimeoutStopSec=15s',
            '-p', 'MemoryMax=256M', '-p', 'CPUQuota=20%', '-p', 'IOSchedulingClass=idle',
            'python3', '-c', captured_maintenance(source), 'register', str(root.parent.parent / 'dependency-artifacts')],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=1, cwd=root)
        if result.returncode:
            # An existing registration owns reconciliation. Other errors remain in the host diagnostics.
            print('remote-check: cache registration: ' + result.stderr.decode(errors='replace').strip(),
                  file=sys.stderr, flush=True)
    except (OSError, subprocess.TimeoutExpired) as error:
        print('remote-check: cache registration unavailable: ' + str(error), file=sys.stderr, flush=True)


def artifact_budget_bytes(cache):
    configured = os.environ.get('REMOTE_CHECK_ARTIFACT_BUDGET_BYTES', '').strip()
    if configured:
        value = int(configured)
        if value < 1:
            raise RuntimeError('artifact budget must be a positive integer')
        return value
    return max(1, int(shutil.disk_usage(cache).total * ${CHECK_HOST_DEFAULT_ARTIFACT_BUDGET_FRACTION}))


def cache_entry_size(entry):
    try:
        size = int((entry / '.cache-bytes').read_text().strip())
        return size if size >= 0 else None
    except (OSError, ValueError):
        return None


def listed_budget_entries(cache):
    known = []
    for namespace in [cache, cache / 'native']:
        try:
            names = os.listdir(namespace)
        except FileNotFoundError:
            continue
        for name in names:
            if not re.fullmatch(r'[a-f0-9]{64}', name):
                continue
            entry = namespace / name
            try:
                info = entry.lstat()
                if not stat.S_ISDIR(info.st_mode) or retirement_marker(entry).exists():
                    continue
                size = cache_entry_size(entry)
                if size is None:
                    continue
                known.append((info.st_mtime_ns, info.st_dev, info.st_ino, entry, size))
            except FileNotFoundError:
                continue
    known.sort(key=lambda item: item[0])
    return known


def evict_for_budget(cache, needed):
    # Foreground LRU uses .cache-bytes and per-key locks. It never waits on a held lock or walks payloads.
    cache.mkdir(parents=True, exist_ok=True)
    budget = artifact_budget_bytes(cache)
    known = listed_budget_entries(cache)
    used = sum(item[4] for item in known)
    for last_use, device, inode, entry, size in known:
        if used + needed <= budget:
            return True
        lock_path = entry.parent / (entry.name + '.lock')
        try:
            with lock_path.open('a') as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    continue
                if retirement_marker(entry).exists() or not entry.exists():
                    continue
                info = entry.lstat()
                if [info.st_mtime_ns, info.st_dev, info.st_ino] != [last_use, device, inode]:
                    continue
                if cache_entry_size(entry) != size:
                    continue
                remove(entry)
                (entry.parent / (entry.name + '.invalid')).unlink(missing_ok=True)
                used -= size
        except FileNotFoundError:
            continue
    return used + needed <= budget


def admit_cache(cache):
    if len(sys.argv) > 3 and sys.argv[3].isdigit():
        os.environ['REMOTE_CHECK_ARTIFACT_BUDGET_BYTES'] = sys.argv[3]
    needed = int(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4].isdigit() else 0
    return 0 if evict_for_budget(cache, needed) else 1


def publish_artifacts(root, entry, manifest):
    cache = Path(os.environ['REMOTE_CHECK_PREPARATION_CACHE'])
    stage = None
    try:
        if entry.exists() or retirement_marker(entry).exists():
            (entry.parent / (entry.name + '.invalid')).touch()
            print('remote-check: dependency artifacts replacement publication skipped: awaiting background reclamation',
                  file=sys.stderr, flush=True)
            return
        stage = Path(tempfile.mkdtemp(prefix='artifacts-', dir=root / '.temp/check-host'))
        (stage / 'payload').mkdir()
        copy_entries(root, stage / 'payload', manifest['entries'])
        (stage / 'manifest.json').write_text(json.dumps(manifest, sort_keys=True))
        (stage / '.cache-bytes').write_text('pending')
        allocated = [0]
        if verified(stage, manifest['key'], allocated) is None:
            raise RuntimeError('prepared artifact verification failed')
        # Reuse the verification traversal; no additional walk, especially no traversal of legacy entries.
        size = allocated[0] + sum(path.lstat().st_blocks * 512 for path in
            [stage, stage / 'payload', stage / 'manifest.json', stage / '.cache-bytes'])
        (stage / '.cache-bytes').write_text(str(size))
        if not evict_for_budget(cache, size):
            print('remote-check: dependency artifacts publication skipped: cache budget', file=sys.stderr, flush=True)
            return
        stage.rename(entry)
        touch_artifacts(entry)
    except OSError as error:
        reason = 'ENOSPC' if error.errno == errno.ENOSPC else str(error)
        print('remote-check: dependency artifacts publication skipped after ' + reason, file=sys.stderr, flush=True)
    # Partial staging stays private inside the owned run for normal post-command cleanup.


@serialize_preparation_io
def install():
    root = Path.cwd()
    if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
        raise RuntimeError('installer subreaper unavailable')
    deadline = float(os.environ['REMOTE_CHECK_PREPARATION_DEADLINE'])
    if time.monotonic() >= deadline:
        raise RuntimeError('absolute preparation deadline exceeded')
    preparation_progress(root, 'source-inventory')
    before = inventory(root)
    identity = {'schema': 2, 'inputs': dependency_inputs(before),
                'platform': [sys.platform, platform.machine(), platform.libc_ver()],
                'revision': os.environ['REMOTE_CHECK_PREPARATION_REVISION'],
                'build': os.environ['REMOTE_CHECK_PREPARATION_BUILD']}
    key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
    cache = Path(os.environ['REMOTE_CHECK_PREPARATION_CACHE'])
    cache.mkdir(parents=True, exist_ok=True)
    entry = cache / key
    # The parent supervisor's absolute deadline includes lock wait, hashing, restore and publication.
    preparation_progress(root, 'source-cache-lock')
    with open(cache / (key + '.lock'), 'a') as lock:
        while True:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                time.sleep(0.02)
        preparation_progress(root, 'source-cache-verification')
        manifest = restore_source_artifacts(root, entry, key)
        hit = manifest is not None
        native_hit = None
        installer_seconds = None
        if not hit:
            native_key = key
            native_cache = cache / 'native'
            native_cache.mkdir(exist_ok=True)
            native_entry = native_cache / native_key
            preparation_progress(root, 'native-cache-lock')
            with open(native_cache / (native_key + '.lock'), 'a') as native_lock:
                while True:
                    try:
                        fcntl.flock(native_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                        break
                    except BlockingIOError:
                        time.sleep(0.02)
                preparation_progress(root, 'native-cache-verification')
                native_manifest = verified(native_entry, native_key)
                native_hit = native_manifest is not None
                if native_hit:
                    touch_artifacts(native_entry)
                    copy_entries(native_entry / 'payload', root, native_manifest['entries'])
                    if verify_native_packages(root, native_manifest['entries']) != sorted(native_manifest['nativeChecks'], key=lambda item: (item['name'], item['version'])):
                        raise RuntimeError('restored native package identity mismatch')
                # No ignore-scripts: workspace/source lifecycle outputs are always rebuilt on a source-key miss.
                preparation_progress(root, 'frozen-install')
                installer_started = time.monotonic()
                completed = subprocess.run([os.environ['REMOTE_CHECK_REAL_BUN'], *sys.argv[2:]])
                installer_seconds = time.monotonic() - installer_started
                if completed.returncode:
                    return completed.returncode if completed.returncode > 0 else 128 - completed.returncode
                preparation_progress(root, 'postinstall-inventory')
                postinstall_digests = {}
                after = inventory(root, digest_cache=postinstall_digests)
                native_outputs = native_entries(root, after)
                native_checks = verify_native_packages(root, native_outputs)
                preparation_progress(root, 'native-artifact-publication')
                if not native_hit:
                    publish_artifacts(root, native_entry, {'schema': 2, 'key': native_key,
                        'entries': native_outputs, 'removed': [], 'nativeChecks': native_checks})
            if owned_processes():
                raise RuntimeError('installer left owned descendants')
            preparation_progress(root, 'source-artifact-publication')
            # Native publication only writes excluded control staging. Reuse the immutable postinstall hashes;
            # re-stat the tree so additions, links, modes or changed inode/ctime/mtime/size invalidate that reuse.
            after = inventory(root, digest_cache=postinstall_digests)
            native_checks = verify_native_packages(root, after)
            outputs = {name: value for name, value in after.items() if before.get(name) != value}
            # Include parent directories so the payload has a complete independently verifiable inventory.
            for name in list(outputs):
                for parent in Path(name).parents:
                    if parent.as_posix() != '.':
                        outputs[parent.as_posix()] = after[parent.as_posix()]
            removed = sorted(set(before) - set(after), key=lambda name: -name.count('/'))
            manifest = {'schema': 2, 'key': key, 'entries': outputs, 'removed': removed, 'nativeChecks': native_checks}
            publish_artifacts(root, entry, manifest)
        packages = []
        for name in manifest['entries']:
            if name.endswith('/package.json'):
                try:
                    package = json.loads((root / name).read_text())
                    if package.get('name') and package.get('version'):
                        packages.append({'name': package['name'], 'version': package['version']})
                except (OSError, ValueError):
                    pass
        receipt = make_install_receipt(os.environ['REMOTE_CHECK_HOST'], os.environ['REZICS_CHECK_RUN'],
                   'hit' if hit else 'miss', None if hit else ('hit' if native_hit else 'miss'),
                   key, packages, manifest['nativeChecks'],
                   None if installer_seconds is None else round(installer_seconds, 3), preparation_phase_seconds())
        (root / 'preparation-install.json').write_text(json.dumps(receipt, sort_keys=True))
        if time.monotonic() >= deadline:
            raise RuntimeError('absolute preparation deadline exceeded')
        (root / '.bun-install-complete').touch()
        print('remote-check: dependency artifacts ' + receipt['cache'] + ' ' + key, file=sys.stderr, flush=True)
        print('remote-check: dependency preparation timing ' + json.dumps(
            {'installerSeconds': receipt['installerSeconds'], 'phaseSeconds': receipt['phaseSeconds']}, sort_keys=True),
            file=sys.stderr, flush=True)
        print(dependency_phase_summary(receipt), file=sys.stderr, flush=True)
        return 0


def dependency_phase_summary(receipt):
    pressure = locks = processing = 0.0
    for phase, elapsed in receipt['phaseSeconds'].items():
        if phase.startswith('host-pressure-wait-'):
            pressure += elapsed
        elif phase in ('preparation-io-lock', 'source-cache-lock', 'native-cache-lock'):
            locks += elapsed
        else:
            processing += elapsed
    # The installer runs inside the frozen-install phase, already counted in processing.
    installer = receipt['installerSeconds']
    detail = 'Bun install skipped' if installer is None else f'includes Bun install {installer:.3f} s'
    return (f"remote-check: dependency phases on {receipt['host']} (cache {receipt['cache']}) "
            f"pressure {pressure:.3f} s, locks {locks:.3f} s, processing {processing:.3f} s ({detail})")


def owned_processes():
    # Walk only this physical run's children/threads, independent of other hosts' run history or process count.
    pending = [os.getpid()]
    seen = set()
    owned = {}
    while pending:
        pid = pending.pop()
        if pid in seen:
            continue
        seen.add(pid)
        try:
            path = Path('/proc/' + str(pid))
            fields = (path / 'stat').read_text().rsplit(')', 1)[1].split()
            if pid != os.getpid():
                owned[pid] = fields[19]
            for task in (path / 'task').iterdir():
                try:
                    pending.extend(int(value) for value in (task / 'children').read_text().split())
                except (FileNotFoundError, ProcessLookupError):
                    pass
        except (FileNotFoundError, ProcessLookupError):
            pass
    return owned


def stop_owned(number):
    # pidfds plus a start-identity recheck prevent a PID reuse from signalling an unrelated process.
    for pid, started in owned_processes().items():
        descriptor = None
        try:
            descriptor = os.pidfd_open(pid)
            fields = Path('/proc/' + str(pid) + '/stat').read_text().rsplit(')', 1)[1].split()
            if fields[19] == started:
                signal.pidfd_send_signal(descriptor, number)
        except (ProcessLookupError, FileNotFoundError):
            pass
        finally:
            if descriptor is not None:
                os.close(descriptor)


def active_packages(root):
    packages = {}
    for pid in owned_processes():
        try:
            cwd = Path(os.readlink('/proc/' + str(pid) + '/cwd'))
            cwd.relative_to(root)
            for path in [cwd, *cwd.parents]:
                if path == root:
                    break
                metadata = path / 'package.json'
                if metadata.is_file():
                    package = json.loads(metadata.read_text())
                    if package.get('name') and package.get('version'):
                        packages[(package['name'], package['version'])] = {
                            'name': package['name'], 'version': package['version']}
                    break
        except (OSError, ValueError):
            pass
    return list(packages.values())


def preparation_progress(root, phase, *, marker=None):
    global PREPARATION_IO_PHASE, PREPARATION_PHASE_AT
    now = time.monotonic()
    if PREPARATION_IO_PHASE is not None and PREPARATION_PHASE_AT is not None:
        PREPARATION_PHASE_SECONDS[PREPARATION_IO_PHASE] = PREPARATION_PHASE_SECONDS.get(PREPARATION_IO_PHASE, 0) + now - PREPARATION_PHASE_AT
    PREPARATION_PHASE_AT = now
    PREPARATION_IO_PHASE = phase
    path = root / '.temp/check-host/preparation-progress.json'
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_name(path.name + '.pending')
    pending.write_text(json.dumps({'phase': marker or phase, 'at': now}))
    pending.replace(path)


def preparation_phase_seconds():
    result = dict(PREPARATION_PHASE_SECONDS)
    if PREPARATION_IO_PHASE is not None and PREPARATION_PHASE_AT is not None:
        result[PREPARATION_IO_PHASE] = result.get(PREPARATION_IO_PHASE, 0) + time.monotonic() - PREPARATION_PHASE_AT
    # Replace the aggregate phase with its mutually exclusive sampled-reason partition, so consumers may
    # sum phaseSeconds without counting the same wait twice. Progress markers retain the aggregate name.
    result.pop('host-pressure-wait', None)
    result.update(PREPARATION_PRESSURE_SECONDS)
    return {phase: round(elapsed, 3) for phase, elapsed in result.items()}


def preparation_diagnostics(root):
    phase = 'host-launch'
    age = None
    try:
        raw = (root / '.temp/check-host/preparation-progress.json').read_bytes()[:1024]
        value = json.loads(raw)
        if re.fullmatch('[a-z-]{1,64}', value['phase']):
            phase = value['phase']
            age = max(0, round((time.monotonic() - value['at']) * 1000))
    except (OSError, ValueError, KeyError, TypeError):
        pass
    processes = []
    for pid in list(owned_processes())[:16]:
        try:
            path = Path('/proc/' + str(pid))
            state = (path / 'stat').read_text().rsplit(')', 1)[1].split()[0]
            wait = (path / 'wchan').read_text()[:128].strip()
            processes.append({'pid': pid, 'state': state, 'wait': wait})
        except OSError:
            pass
    return {'stalledPhase': phase, 'phaseElapsedMs': age, 'ownedProcesses': processes}


def preparation_log_tail(root):
    try:
        raw = (root / '.temp/check-host/preparation-output').read_bytes()
    except FileNotFoundError:
        return ''
    # Replacement characters can expand invalid UTF-8; bound the encoded receipt field as well as the raw tail.
    return raw.decode(errors='replace').encode()[-8192:].decode(errors='ignore')


TEST_FILE = re.compile(b'(?:^|[\\n\\r])((?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_.-]+[.](?:test|spec)[.][cm]?[jt]sx?):')


def remember_test_file(root, block, last):
    found = last
    for match in TEST_FILE.finditer(block):
        found = match.group(1).decode('ascii', 'ignore')
    if found and found != last:
        try:
            durable(root / '.last-test-file', found[:512])
        except OSError:
            pass
    return found


def oom_kill_count(path):
    try:
        for line in (path / 'memory.events').read_text().splitlines():
            if line.startswith('oom_kill '):
                value = int(line.split()[1])
                if value > 0:
                    return value
    except (OSError, ValueError, IndexError):
        pass
    return 0


def memory_limit_message(root):
    limit = os.environ.get('REZICS_CHECK_MEMORY_PER_RUN_GIB') or '6'
    running = ''
    try:
        running = (root / '.last-test-file').read_text().strip()[:512]
    except OSError:
        pass
    message = 'remote-check: check exceeded its memory limit (' + limit + ' GiB)'
    if running:
        message += ' while running ' + running
    else:
        message += ' while running the check command'
    return message


def supervise():
    limit_ms, host, run, directory = sys.argv[2:6]
    root = Path(directory)
    started = time.monotonic()
    deadline = min(started + int(limit_ms) / 1000, float(os.environ.get('REMOTE_CHECK_HOST_PREPARATION_DEADLINE', 'inf')))
    (root / '.preparation-started').write_text(json.dumps(
        {'schema': 1, 'host': host, 'run': run, 'deadline': deadline, 'limitMs': int(limit_ms)}, sort_keys=True))
    wall_started_ns = time.time_ns()
    # Without adoption and waitpid, double-forked installer children can survive their launcher or become zombies.
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(36, 1, 0, 0, 0) != 0:  # PR_SET_CHILD_SUBREAPER, supported Linux check-host prerequisite.
        raise OSError(ctypes.get_errno(), 'PR_SET_CHILD_SUBREAPER')
    shim = root / '.temp/check-host/bun-prepare'
    shim.write_text('#!/bin/sh\nexec python3 ' + "'" + __file__.replace("'", "'\\''") + "' install \"$@\"\n")
    shim.chmod(0o755)
    env = dict(os.environ, REMOTE_CHECK_PREPARER_BIN=str(shim),
               REMOTE_CHECK_PREPARATION_CACHE=str(root.parent.parent / 'dependency-artifacts'),
               REMOTE_CHECK_PREPARATION_DEADLINE=str(deadline))
    child = subprocess.Popen(sys.argv[6:], env=env, start_new_session=True,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    selected = selectors.DefaultSelector()
    for stream, output in [(child.stdout, sys.stdout.buffer), (child.stderr, sys.stderr.buffer)]:
        selected.register(stream, selectors.EVENT_READ, output)
    interrupted = []
    for sig in [signal.SIGHUP, signal.SIGINT, signal.SIGTERM]:
        signal.signal(sig, lambda number, frame: interrupted.append(number))
    tail = bytearray()
    command_tail = bytearray()
    disconnected_streams = set()
    last_test = None
    packages = []
    observed = []
    failure = None
    diagnostics = None
    preparation_done = False
    code = None
    stopped_at = None
    while True:
        if not preparation_done and stopped_at is None:
            marker = root / '.bun-install-complete'
            preparation_done = marker.exists() and marker.stat().st_mtime_ns <= wall_started_ns + int(limit_ms) * 1000000
            packages = active_packages(root)
            if packages:
                observed = packages
            if not preparation_done and time.monotonic() >= deadline:
                failure = 'absolute preparation deadline exceeded'
        if interrupted:
            failure = 'signal ' + str(interrupted[0])
        if failure and stopped_at is None:
            diagnostics = preparation_diagnostics(root)
            stopped_at = time.monotonic()
            stop_owned(signal.SIGTERM)
        if stopped_at is not None and time.monotonic() - stopped_at >= 0.2:
            stop_owned(signal.SIGKILL)
        for event, unused in selected.select(0.02):
            block = os.read(event.fileobj.fileno(), 65536)
            if block:
                last_test = remember_test_file(root, block, last_test)
                if not (root / 'command-started').exists():
                    tail.extend(block)
                    del tail[:-8192]
                    # The independent host deadline can reap this supervisor, including while SSH output blocks.
                    # Publish a bounded atomic snapshot before forwarding so that monitor retains actual output.
                    output = root / '.temp/check-host/preparation-output'
                    pending = output.with_name(output.name + '.pending')
                    pending.write_bytes(tail)
                    pending.replace(output)
                # Persist the exact run's bounded command output before forwarding it. A lost SSH reader may
                # disappear without making the next small write fail, so BrokenPipe cannot define the tail.
                if (root / 'command-started').exists():
                    command_tail.extend(block)
                    del command_tail[:-65536]
                    try:
                        output = root / '.temp/check-host/disconnected-output'
                        output.parent.mkdir(parents=True, exist_ok=True)
                        pending = output.with_name(output.name + '.pending')
                        pending.write_bytes(command_tail)
                        pending.replace(output)
                    except OSError:
                        pass  # Supplemental output custody must not replace the root command result.
                fd = event.data.fileno()
                if fd not in disconnected_streams:
                    try:
                        event.data.write(block)
                        event.data.flush()
                    except BrokenPipeError:
                        # SSH output custody does not own the check. Also make Python's final flush harmless.
                        disconnected_streams.add(fd)
                        with open(os.devnull, 'wb') as sink:
                            os.dup2(sink.fileno(), fd)
            else:
                selected.unregister(event.fileobj)
                event.fileobj.close()
        code = child.poll()
        # Reap descendants adopted after their parents exit. Do not reap Popen's direct child before poll().
        if code is not None:
            while True:
                try:
                    adopted, status = os.waitpid(-1, os.WNOHANG)
                    if adopted == 0:
                        break
                except ChildProcessError:
                    break
            remaining = owned_processes()
            if remaining and stopped_at is None:
                if not preparation_done:
                    failure = failure or 'installer left owned descendants'
                stopped_at = time.monotonic()
                stop_owned(signal.SIGTERM)
            if not remaining and not selected.get_map():
                if stopped_at is None:
                    marker = root / '.bun-install-complete'
                    preparation_done = marker.exists() and marker.stat().st_mtime_ns <= wall_started_ns + int(limit_ms) * 1000000
                break
    if not preparation_done or failure:
        code = 128 + interrupted[0] if interrupted else 70
        receipt = {'status': 'infrastructure-failure', 'host': host, 'run': run, 'phase': 'command' if preparation_done else 'install/preparation',
                   'elapsedMs': round((time.monotonic() - started) * 1000),
                   'reason': failure or 'preparation exited ' + str(child.returncode),
                   'activePackages': packages, 'lastObservedPackages': observed,
                   'packageClassification': 'active' if packages else 'unknown',
                   'logTail': preparation_log_tail(root),
                   **(diagnostics or preparation_diagnostics(root))}
        (root / 'preparation-status.json').write_text(json.dumps(receipt, sort_keys=True))
        terminal_status(root).write_text(str(code) + '\n')
        print('remote-check: infrastructure failure ' + json.dumps(receipt, sort_keys=True), file=sys.stderr, flush=True)
    else:
        code = code if code >= 0 else 128 - code
    if os.environ.get('REMOTE_CHECK_HOST_LIFETIME') == '1':
        (root / '.resource-terminal-ready').touch()
        end = time.monotonic() + .15
        while not (root / '.resource-terminal-sampled').exists() and time.monotonic() < end:
            time.sleep(.005)
    return code


def terminal_status(root):
    return root / ('.command-result' if os.environ.get('REMOTE_CHECK_HOST_LIFETIME') == '1' else 'exit-status')


def durable(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.pending')
    with open(temporary, 'w') as output:
        output.write(value)
        output.flush()
        os.fsync(output.fileno())
    temporary.replace(path)
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def emit_nonblocking(message):
    # Receipt delivery must never prevent killing/reaping a run with an unread SSH pipe.
    try:
        os.set_blocking(2, False)
        os.write(2, (message + '\n').encode()[:4096])
    except (BlockingIOError, BrokenPipeError, OSError):
        pass


# Auth DEFAULT_RUN_TIMEOUT: busy-host docker rm exceeds a 3s probe (host-b SIGTERM cleanup).
DOCKER_RM_TIMEOUT = 120
DOCKER_PROBE_TIMEOUT = 5
DOCKER_SETTLEMENT_ATTEMPTS = 3

def clean_run_resources(run):
    scope = 'rezics-check-' + run + '.scope'
    slice_name = 'rezics-check-' + run.replace('-', '_') + '.slice'
    def call(arguments, timeout=DOCKER_PROBE_TIMEOUT):
        return subprocess.run(arguments, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout, text=True)
    diagnostics = []
    def docker_list(kind):
        if kind == 'container':
            arguments = ['docker', 'ps', '-aq', '--filter', 'label=rezics.check.run=' + run]
        else:
            arguments = ['docker', 'volume', 'ls', '-q', '--filter', 'label=rezics.check.run=' + run]
        try:
            result = call(arguments)
        except subprocess.TimeoutExpired as error:
            raise RuntimeError('Docker ' + kind + ' listing timed out after ' + str(DOCKER_PROBE_TIMEOUT) + 's') from error
        if result.returncode:
            detail = (result.stderr or '').strip()
            raise RuntimeError('Docker ' + kind + ' listing failed with status ' + str(result.returncode) +
                (': ' + detail if detail else ''))
        identities = result.stdout.split()
        for identity in identities:
            pattern = r'[a-f0-9]{12,64}' if kind == 'container' else r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}'
            if not re.fullmatch(pattern, identity):
                raise RuntimeError('invalid owned ' + kind + ' identity')
        return identities
    def request_remove(kind, identity):
        arguments = ['docker', 'rm', '-f', '-v', identity] if kind == 'container' else ['docker', 'volume', 'rm', '-f', identity]
        try:
            result = call(arguments, DOCKER_RM_TIMEOUT)
        except subprocess.TimeoutExpired:
            return 'Docker ' + kind + ' ' + identity + ' removal request timed out after ' + str(DOCKER_RM_TIMEOUT) + 's'
        if result.returncode:
            detail = (result.stderr or '').strip()
            return 'Docker ' + kind + ' ' + identity + ' removal request failed with status ' + str(result.returncode) + (
                ': ' + detail if detail else '')
        return None
    def report_settlement(kind, diagnostic_start):
        if len(diagnostics) <= diagnostic_start:
            return
        detail = '; '.join(diagnostics[diagnostic_start:])[:2048]
        print('remote-check: ' + kind + ' settlement observed after Docker request failures: ' + detail,
            file=sys.stderr, flush=True)
    def settle(kind):
        remaining = []
        diagnostic_start = len(diagnostics)
        for attempt in range(1, DOCKER_SETTLEMENT_ATTEMPTS + 1):
            try:
                identities = docker_list(kind)
            except RuntimeError as error:
                diagnostics.append(str(error))
                continue
            if not identities:
                report_settlement(kind, diagnostic_start)
                return
            for identity in identities:
                failure = request_remove(kind, identity)
                if failure:
                    diagnostics.append(failure)
            try:
                remaining = docker_list(kind)
            except RuntimeError as error:
                diagnostics.append(str(error))
                continue
            if not remaining:
                report_settlement(kind, diagnostic_start)
                return
        raise RuntimeError('owned Docker ' + kind + ' resources were not observed absent after ' +
            str(DOCKER_SETTLEMENT_ATTEMPTS) + ' attempts; remaining=' + ','.join(remaining) +
            (('; evidence=' + '; '.join(diagnostics)) if diagnostics else ''))
    call(['systemctl', 'stop', scope])
    settle('container')
    settle('volume')
    call(['systemctl', 'stop', slice_name])
    group_result = call(['systemctl', 'show', '--property=ControlGroup', '--value', slice_name])
    if group_result.returncode:
        detail = (group_result.stderr or '').strip()
        raise RuntimeError('could not inspect owned run cgroup with status ' + str(group_result.returncode) +
            (': ' + detail if detail else ''))
    group = group_result.stdout.strip()
    if group:
        path = Path('/sys/fs/cgroup') / group.lstrip('/') / 'cgroup.events'
        try:
            events = path.read_text().splitlines()
            populated = [line.split() for line in events if line.startswith('populated ')]
            if len(populated) != 1 or len(populated[0]) != 2 or populated[0][1] not in ('0', '1'):
                raise RuntimeError('owned run cgroup has no valid populated state')
            if populated[0][1] != '0':
                raise RuntimeError('owned run cgroup is still populated')
        except FileNotFoundError:
            pass  # systemd removed the empty cgroup.
    for diagnostic in diagnostics:
        emit_nonblocking('remote-check: Docker cleanup request reconciled: ' + diagnostic[:512])


def try_clean_run_resources(run):
    try:
        clean_run_resources(run)
        return None
    except Exception as error:
        emit_nonblocking('remote-check: owned-container cleanup: ' + str(error)[:512])
        return str(error)


RESOURCE_CGROUP_ROOT = '/sys/fs/cgroup'
RESOURCE_CGROUP_OVERRIDE = None  # Native fixtures replace source constants, never production environment policy.
RESOURCE_BOOT_FILE = '/proc/sys/kernel/random/boot_id'


class Resources:
    def __init__(self, host, run, root, started):
        self.root = root
        self.path = None
        self.identity = None
        self.previous = None
        self.next = started
        self.invalid = None
        fields = Path('/proc/self/stat').read_text().rsplit(')', 1)[1].split()
        self.receipt = {'schema': 1, 'host': host, 'run': run,
            'boot': Path(RESOURCE_BOOT_FILE).read_text().strip(),
            'supervisor': {'pid': os.getpid(), 'start': fields[19], 'group': os.getpgrp()},
            'cgroup': None, 'cadenceMs': 5000, 'startedMonoMs': started * 1000,
            'commandStartedMonoMs': None, 'terminalMonoMs': started * 1000,
            'samples': [], 'sampledMaxCores': None}

    def bind(self):
        # Find the actual scope member among OUR descendants. No guessed unit/cwd/PID absence establishes custody.
        for pid, started in owned_processes().items():
            try:
                group = next(line[3:] for line in Path('/proc/'+str(pid)+'/cgroup').read_text().splitlines() if line.startswith('0::'))
                scope = 'rezics-check-' + self.receipt['run'] + '.scope'
                if RESOURCE_CGROUP_OVERRIDE is None and scope not in group.split('/'):
                    continue
                if RESOURCE_CGROUP_OVERRIDE is None:
                    # The observed run slice includes this scope and its labelled containers.
                    slice_name = 'rezics-check-' + self.receipt['run'].replace('-', '_') + '.slice'
                    components = group.split('/')
                    if slice_name not in components:
                        continue
                    group = '/'.join(components[:components.index(slice_name) + 1])
                path = Path(RESOURCE_CGROUP_OVERRIDE) if RESOURCE_CGROUP_OVERRIDE else Path(RESOURCE_CGROUP_ROOT) / group.lstrip('/')
                stat = path.stat()
                if RESOURCE_CGROUP_OVERRIDE:
                    invocation = (path / 'invocation').read_text().strip()
                else:
                    invocation = subprocess.run(['systemctl', 'show', '--property=InvocationID', '--value', scope],
                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=0.1).stdout.strip()
                if not invocation:
                    return
                fields = Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split()
                if fields[19] != started:
                    continue
                self.path = path
                self.identity = (stat.st_dev, stat.st_ino)
                self.receipt['cgroup'] = {'path': group if not RESOURCE_CGROUP_OVERRIDE else str(path),
                    'device': stat.st_dev, 'inode': stat.st_ino, 'invocation': invocation}
                durable(self.root.parent.parent / 'receipts' / self.receipt['run'] / 'physical-resources.json',
                        json.dumps(self.receipt, sort_keys=True))
                return
            except (OSError, ValueError, StopIteration, subprocess.TimeoutExpired):
                return

    def sample(self, phase, force=False):
        now = time.monotonic()
        if not force and now < self.next:
            return
        self.next = now + 5
        if len(self.receipt['samples']) >= 1444:
            return
        if self.path is None:
            self.bind()
        row = {'monoMs': now * 1000, 'phase': phase, 'usageUsec': None, 'memoryPeakBytes': None,
               'intervalMs': None, 'cores': None, 'unavailable': None}
        try:
            if self.invalid:
                raise ValueError(self.invalid)
            if self.path is None:
                raise ValueError('owned cgroup not yet available')
            if Path(RESOURCE_BOOT_FILE).read_text().strip() != self.receipt['boot']:
                self.invalid = 'host boot changed'
                raise ValueError(self.invalid)
            stat = self.path.stat()
            if (stat.st_dev, stat.st_ino) != self.identity:
                self.invalid = 'cgroup generation changed'
                raise ValueError(self.invalid)
            if RESOURCE_CGROUP_OVERRIDE:
                invocation = (self.path / 'invocation').read_text().strip()
            else:
                invocation = subprocess.run(['systemctl', 'show', '--property=InvocationID', '--value',
                    'rezics-check-' + self.receipt['run'] + '.scope'], stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL, text=True, timeout=.1).stdout.strip()
            if invocation != self.receipt['cgroup']['invocation']:
                self.invalid = 'cgroup invocation changed'
                raise ValueError(self.invalid)
            # cgroup pseudo-files are tiny; bound reads explicitly. Missing/invalid counters are unavailable, never zero.
            with open(self.path / 'cpu.stat') as source:
                usage = int(next(line.split()[1] for line in source.read(4096).splitlines() if line.startswith('usage_usec ')))
            with open(self.path / 'memory.peak') as source:
                peak = int(source.read(128))
            if usage < 0 or peak < 0 or usage > 9007199254740991 or peak > 9007199254740991:
                raise ValueError('invalid counters')
            if self.previous:
                then, old_usage, old_peak = self.previous
                if usage < old_usage or peak < old_peak:
                    self.invalid = 'counter regression'
                    raise ValueError(self.invalid)
                row['intervalMs'] = (now - then) * 1000
                row['cores'] = (usage - old_usage) / 1000000 / (now - then)
                old_max = self.receipt['sampledMaxCores']
                self.receipt['sampledMaxCores'] = max(old_max or 0, row['cores'])
            row.update(usageUsec=usage, memoryPeakBytes=peak)
            self.previous = (now, usage, peak)
        except (OSError, ValueError, StopIteration, subprocess.TimeoutExpired) as error:
            row['unavailable'] = str(error)[:160]
            self.previous = None
        self.receipt['samples'].append(row)

    def finish(self):
        self.sample('terminal', True)
        self.receipt['terminalMonoMs'] = time.monotonic() * 1000
        contents = json.dumps(self.receipt, sort_keys=True)
        durable(self.root / 'physical-resources.json', contents)
        durable(self.root.parent.parent / 'receipts' / self.receipt['run'] / 'physical-resources.json', contents)


def lifetime():
    # This independent host monitor does no stream forwarding. Child stdout/stderr can block indefinitely without
    # blocking this monotonic deadline. Its detached session survives a caller/session group disappearing;
    # directly addressed abort signals still stop and reap the owned run.
    started = time.monotonic()
    limit_ms, host, run, directory, command, preparation_ms = sys.argv[2:8]
    limit_ms = int(limit_ms)
    if not 0 < limit_ms <= 7200000:
        raise RuntimeError('invalid host lifetime')
    if not re.fullmatch(SUPERVISOR_SCHEMA['hostNamePattern'],host) or not re.fullmatch(SUPERVISOR_SCHEMA['runIdPattern'], run):
        raise RuntimeError('invalid host lifetime identity')
    root = Path(directory)
    # Capture producer code before the command can modify its private wrapper files.
    maintenance_source = Path(__file__).read_bytes()
    preparation_deadline = started + int(preparation_ms) / 1000
    if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
        raise RuntimeError('host lifetime subreaper unavailable')
    try:
        os.setsid()
    except PermissionError:
        if os.getsid(0) != os.getpid():
            raise
    interrupted = []
    for sig in [signal.SIGHUP, signal.SIGTERM, signal.SIGINT]:
        signal.signal(sig, lambda number, frame: interrupted.append(number))
    fields = Path('/proc/' + str(os.getpid()) + '/stat').read_text().rsplit(')', 1)[1].split()
    supervisor_values = [SUPERVISOR_SCHEMA['version'], host, run, os.getpid(), fields[19], os.getpgrp(), os.getuid()]
    supervisor = dict(zip(SUPERVISOR_SCHEMA['fields'], supervisor_values))
    supervisor_bytes = json.dumps(supervisor, sort_keys=True).encode()
    if len(supervisor_bytes)>SUPERVISOR_SCHEMA['maxBytes']:
        raise RuntimeError('host lifetime marker exceeds its bound')
    durable(root / '.remote-check-supervisor', supervisor_bytes.decode())
    with os.fdopen(3) as source:
        script = source.read()
    launch = root / '.temp/check-host/lifetime.sh'
    launch.parent.mkdir(parents=True, exist_ok=True)
    launch.write_text(script)
    preparation_progress(root, 'scope-start')
    child = subprocess.Popen(['sh', str(launch)], env=dict(os.environ, REMOTE_CHECK_HOST_LIFETIME='1',
        REMOTE_CHECK_HOST_PREPARATION_DEADLINE=str(preparation_deadline)), start_new_session=True)
    resources = None
    try:
        resources = Resources(host, run, root, started)
        resources.sample('preparation', True)
    except Exception:
        pass
    ordinary_pressure = len(sys.argv) > 8 and sys.argv[8] in ['ordinary', 'multi-slot']
    next_pressure = 0
    pressure_evidence = None
    reason = None
    stopped_at = None
    root_code = None
    root_exited_at = None
    cleanup_term_at = None
    cleanup_kill_at = None
    cleanup_deadline = None
    cleanup_incomplete = False
    remaining_processes = {}
    packages = []
    observed = []
    diagnostics = None
    while True:
        now = time.monotonic()
        try:
            command_started = root / 'command-started'
            if command_started.exists() and resources.receipt['commandStartedMonoMs'] is None:
                resources.receipt['commandStartedMonoMs'] = now * 1000
                resources.sample('command', True)
            resources.sample('command' if resources.receipt['commandStartedMonoMs'] is not None else 'preparation')
            if (root / '.resource-terminal-ready').exists() and not (root / '.resource-terminal-sampled').exists():
                resources.sample('terminal', True)
                (root / '.resource-terminal-sampled').touch()
        except Exception:
            pass  # Observation cannot change a command's verdict, custody or lifetime.
        code = child.poll()
        if reason is None:
            if resources is not None and resources.path is not None and oom_kill_count(resources.path) > 0:
                reason = 'memory-limit'
            elif code is None and (now - started) * 1000 >= limit_ms:
                code = child.poll()
                if code is None:
                    reason = 'run-lifetime'
            elif code is None and interrupted:
                code = child.poll()
                if code is None:
                    reason = 'abort'
            elif code is None and not (root / '.bun-install-complete').exists():
                packages = active_packages(root)
                if packages:
                    observed = packages
                if now >= preparation_deadline:
                    reason = 'install/preparation'
        if code is None and reason is None and not (root / '.command-result').exists() and now >= next_pressure:
            next_pressure = now + 2
            try:
                _, shed, pressure_evidence = update_host_pressure(root.parent.parent / 'slots', ordinary_pressure)
                if shed and child.poll() is None and not (root / '.command-result').exists():
                    reason = 'host-pressure'
            except (OSError, ValueError, TypeError):
                pass  # A failed observation never signals another run or invents a product result.
        if reason is not None and stopped_at is None:
            diagnostics = preparation_diagnostics(root)
            stopped_at = now
            cleanup_deadline = now + 8
            if reason in ['run-lifetime', 'host-pressure']:
                receipt = {'schema': 1, 'status': 'infrastructure-failure', 'phase': reason, 'host': host,
                           'run': run, 'limitMs': 15000 if reason == 'host-pressure' else limit_ms,
                           'elapsedMs': round((now - started) * 1000), 'command': command[:256]}
                if reason == 'host-pressure': receipt['pressure'] = pressure_evidence
                contents = json.dumps(receipt, sort_keys=True)
                # Let a reconnected caller recover the deadline cause even while this supervisor reaps the run.
                durable(root / 'run-lifetime-status.json', contents)
                durable(root.parent.parent / 'receipts' / run / 'run-lifetime-status.json', contents)
            try: resources.sample('terminal', True)
            except Exception: pass
            stop_owned(signal.SIGTERM)
        if stopped_at is not None and now - stopped_at >= 0.2:
            stop_owned(signal.SIGKILL)
        if code is not None and root_code is None:
            root_code = code if code >= 0 else 128 - code
            root_exited_at = now
            if cleanup_deadline is None:
                cleanup_deadline = now + 8
        if code is not None:
            while True:
                try:
                    if os.waitpid(-1, os.WNOHANG)[0] == 0:
                        break
                except ChildProcessError:
                    break
            remaining_processes = owned_processes()
            if not remaining_processes:
                break
            if reason is None:
                if cleanup_term_at is None and now - root_exited_at >= 0.25:
                    cleanup_term_at = now
                    stop_owned(signal.SIGTERM)
                elif cleanup_term_at is not None and cleanup_kill_at is None and now - cleanup_term_at >= 0.2:
                    cleanup_kill_at = now
                    stop_owned(signal.SIGKILL)
        if cleanup_deadline is not None and now >= cleanup_deadline:
            cleanup_incomplete = True
            remaining_processes = owned_processes()
            break
        time.sleep(0.01)
    try: resources.finish()
    except Exception: pass
    if cleanup_incomplete:
        cleanup = {'schema': 1, 'status': 'incomplete', 'host': host, 'run': run,
                   'rootExitCode': root_code, 'remainingProcessCount': len(remaining_processes),
                   'elapsedMs': round((time.monotonic() - started) * 1000)}
        contents = json.dumps(cleanup, sort_keys=True)
        durable(root / '.owned-cleanup-incomplete.json', contents)
        durable(root.parent.parent / 'receipts' / run / '.owned-cleanup-incomplete.json', contents)
    if reason == 'memory-limit':
        if not (root / '.memory-limit-reported').exists():
            emit_nonblocking(memory_limit_message(root))
            try:
                (root / '.memory-limit-reported').write_text('')
            except OSError:
                pass
        result_code = 137
    elif reason:
        elapsed = round((time.monotonic() - started) * 1000)
        receipt = {'schema': 1, 'status': 'infrastructure-failure', 'phase': reason, 'host': host, 'run': run,
                   'limitMs': 15000 if reason == 'host-pressure' else limit_ms, 'elapsedMs': elapsed, 'command': command[:256]}
        if reason == 'host-pressure': receipt['pressure'] = pressure_evidence
        if reason == 'abort':
            receipt['diagnostics'] = {'signal': interrupted[0], 'logTail': preparation_log_tail(root),
                                      **(diagnostics or preparation_diagnostics(root))}
        result_code = 124 if reason in ['run-lifetime', 'host-pressure'] else 128 + interrupted[0] if interrupted else 70
        if reason == 'install/preparation':
            receipt['limitMs'] = int(preparation_ms)
            receipt.update({'reason': 'absolute preparation deadline exceeded', 'activePackages': packages,
                            'lastObservedPackages': observed,
                            'packageClassification': 'active' if packages else 'unknown',
                            'logTail': preparation_log_tail(root),
                            **(diagnostics or preparation_diagnostics(root))})
        name = 'run-lifetime-status.json' if reason in ['run-lifetime', 'host-pressure'] else 'preparation-status.json'
        contents = json.dumps(receipt, sort_keys=True)
        durable(root / name, contents)
        durable(root.parent.parent / 'receipts' / run / name, contents)
        emit_nonblocking(('remote-check: infrastructure failure: remote run timed out ' if reason == 'run-lifetime'
                          else 'remote-check: infrastructure failure: host pressure interrupted owned run ' if reason == 'host-pressure'
                          else 'remote-check: infrastructure failure ') + contents)
    else:
        result_code = root_code
    # The supervisor owns the verdict even if the command shell never reached its result write.
    if (root_code is not None and (root / 'command-started').exists()) or reason in ['run-lifetime','host-pressure']:
        durable(root.parent.parent / 'receipts' / run / 'physical-run-status.json',
                json.dumps({'schema': 1, 'host': host, 'run': run, 'exitCode': result_code}) + '\n')
    if cleanup_incomplete:
        # Keep the native/root result and its evidence, but leave admission terminal state absent while owned work
        # remains. The next admission still sees the live cgroup and stale-run cleanup retains this run directory.
        return result_code
    cleanup_error = try_clean_run_resources(run)
    if cleanup_error is not None:
        cleanup = {'schema': 1, 'status': 'incomplete', 'host': host, 'run': run,
                   'rootExitCode': result_code, 'error': cleanup_error[:2048],
                   'elapsedMs': round((time.monotonic() - started) * 1000)}
        contents = json.dumps(cleanup, sort_keys=True)
        durable(root / '.owned-resources-incomplete.json', contents)
        durable(root.parent.parent / 'receipts' / run / '.owned-resources-incomplete.json', contents)
        return result_code
    # Terminal admission state is published only after the entire owned tree is reaped and timeout cgroups are empty.
    schedule_maintenance(root, maintenance_source)
    durable(root / 'exit-status', str(result_code) + '\n')
    return result_code


def local_command():
    # The same subreaper/pidfd custody protects an authorized local fallback from detached grandchildren.
    if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
        raise RuntimeError('local command subreaper unavailable')
    interrupted = []
    for sig in [signal.SIGHUP, signal.SIGINT, signal.SIGTERM]:
        signal.signal(sig, lambda number, frame: interrupted.append(number))
    parent = os.getppid()
    if ctypes.CDLL(None).prctl(1, signal.SIGTERM, 0, 0, 0) != 0:
        raise RuntimeError('local command parent-death custody unavailable')
    if os.getppid() != parent or parent == 1:
        return 143
    child = subprocess.Popen(sys.argv[2:], start_new_session=True)
    stopped_at = None
    while True:
        code = child.poll()
        if (interrupted or code is not None) and stopped_at is None:
            stopped_at = time.monotonic()
            stop_owned(signal.SIGTERM)
        if stopped_at is not None and time.monotonic() - stopped_at >= .2:
            stop_owned(signal.SIGKILL)
        if code is not None:
            while True:
                try:
                    if os.waitpid(-1, os.WNOHANG)[0] == 0: break
                except ChildProcessError: break
            if not owned_processes():
                return 128 + interrupted[0] if interrupted else code if code >= 0 else 128 - code
        time.sleep(.01)


attempt_started = time.monotonic()
if sys.argv[1] == 'phase':
    preparation_progress(Path(sys.argv[2]), sys.argv[3])
    sys.exit(0)
try:
    sys.exit(maintain(Path(sys.argv[2]), sys.argv[1] == 'maintain') if sys.argv[1] in ['sweep', 'maintain'] else register_maintenance(Path(sys.argv[2])) if sys.argv[1] == 'register' else install() if sys.argv[1] == 'install' else lifetime() if sys.argv[1] == 'lifetime' else local_command() if sys.argv[1] == 'local' else admit_cache(Path(sys.argv[2])) if sys.argv[1] == 'admit' else supervise())
except Exception as error:
    stop_owned(signal.SIGKILL)
    while True:
        try:
            os.waitpid(-1, 0)
        except ChildProcessError:
            break
    if sys.argv[1] == 'supervise':
        root = Path(sys.argv[5])
        receipt = {'status': 'infrastructure-failure', 'host': sys.argv[3], 'run': sys.argv[4],
                   'phase': 'install/preparation', 'reason': str(error), 'activePackages': [],
                   'elapsedMs': round((time.monotonic() - attempt_started) * 1000),
                   'packageClassification': 'unknown'}
        (root / 'preparation-status.json').write_text(json.dumps(receipt))
        terminal_status(root).write_text('70\n')
    phase = 'install/preparation' if sys.argv[1] in ['supervise', 'install'] else sys.argv[1]
    print('remote-check: infrastructure failure ' + phase + ': ' + str(error), file=sys.stderr, flush=True)
    sys.exit(70)
`;

/** Linux local commands use the host lifecycle's existing identity-safe subreaper, without remote placement or install. */
export function ownedLocalCommand(command: readonly string[]): string[] {
  return process.platform === 'linux'
    ? ['python3', '-c', dependencyPreparationProgram, 'local', ...command]
    : [...command];
}

export const sourceInputVerificationProgram = String.raw`import hashlib,json,os,stat,sys
from pathlib import Path
${producerControlValidationPython}
root=Path(sys.argv[1])
manifest_path=root/'.temp/check-host'/('source-manifest-'+sys.argv[3]+'.json')
expected=sys.argv[2]
run=sys.argv[3]
host=sys.argv[4]
try: manifest_info=os.lstat(manifest_path)
except OSError: raise SystemExit('source manifest is missing or cannot be inspected')
if (not stat.S_ISREG(manifest_info.st_mode) or manifest_info.st_uid!=os.getuid() or
        stat.S_IMODE(manifest_info.st_mode)!=0o600 or manifest_info.st_nlink!=1 or
        manifest_info.st_size<1 or manifest_info.st_size>8*1024*1024):
    raise SystemExit('source manifest is missing or oversized')
try:
    descriptor=os.open(manifest_path,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(descriptor,'rb') as source:
        opened=os.fstat(source.fileno())
        if (opened.st_dev,opened.st_ino,opened.st_uid,opened.st_size)!=(manifest_info.st_dev,manifest_info.st_ino,manifest_info.st_uid,manifest_info.st_size):
            raise SystemExit('source manifest changed while it was read')
        manifest=json.loads(source.read(8*1024*1024+1))
except (OSError,UnicodeDecodeError,ValueError):
    raise SystemExit('source manifest is malformed or unsafe')
if (not isinstance(manifest,dict) or set(manifest)!={'sourceSha256','head','indexTree','entries','deleted'} or
        manifest.get('sourceSha256') != expected or not isinstance(manifest.get('entries'),list) or
        not isinstance(manifest.get('deleted'),list) or len(manifest['entries']) > 50000 or len(manifest['deleted']) > 50000 or
        not re.fullmatch(r'[a-f0-9]{64}',str(expected)) or
        not re.fullmatch(r'[a-f0-9]{40}(?:[a-f0-9]{24})?',str(manifest.get('head'))) or
        not re.fullmatch(r'[a-f0-9]{40}(?:[a-f0-9]{24})?',str(manifest.get('indexTree')))):
    raise SystemExit('source manifest identity or bounds are invalid')
entries=manifest['entries']
for entry in entries:
    if not isinstance(entry,dict) or set(entry)!={'path','mode','kind','sha256','target'}:
        raise SystemExit('source manifest entry shape is invalid')
    if not isinstance(entry.get('path'),str):
        raise SystemExit('source manifest contains an unsafe path')
digest=hashlib.sha256()
expected_paths=set()
deleted_paths=set()
control_names=CONTROL_ROOT_FILES|CONTROL_ROOT_DIRECTORIES|RUN_SCRATCH_PATHS
def safe_source_path(path):
    return (isinstance(path,str) and bool(path) and not path.startswith('/') and
            not re.match(r'^[A-Za-z]:',path) and
            not any(character in path for character in ('\\','\x00','\r','\n')) and
            len(path.encode())<=1024 and all(part not in ('','.','..') for part in path.split('/')))
def reserved_source_path(path):
    return any(path==name or path.startswith(name+'/') or name.startswith(path+'/') for name in control_names)
empty_directory_digest=hashlib.sha256(b'directory\x00').hexdigest()
for entry in sorted(entries,key=lambda item:item['path']):
    path=entry['path']
    if not safe_source_path(path): raise SystemExit('source manifest contains an unsafe path')
    if reserved_source_path(path): raise SystemExit('source manifest collides with a reserved producer control: '+path)
    if type(entry['mode']) is not int or entry['mode']<0 or entry['mode']>0o7777 or entry['kind'] not in ('file','link','directory') or not re.fullmatch(r'[a-f0-9]{64}',str(entry['sha256'])):
        raise SystemExit('source manifest entry identity is invalid: '+path)
    if (entry['kind']=='file' and entry['target'] is not None) or (entry['kind']=='directory' and (entry['target'] is not None or entry['sha256']!=empty_directory_digest)) or (entry['kind']=='link' and
            (not isinstance(entry['target'],str) or len(entry['target'].encode())>4096 or '\x00' in entry['target'] or
             hashlib.sha256(entry['target'].encode()).hexdigest()!=entry['sha256'])):
        raise SystemExit('source manifest link or file identity is invalid: '+path)
    if path in expected_paths: raise SystemExit('source manifest contains a duplicate path')
    expected_paths.add(path)
    absolute=root
    for part in path.split('/')[:-1]:
        absolute=absolute/part
        parent_info=os.lstat(absolute)
        if not stat.S_ISDIR(parent_info.st_mode): raise SystemExit('source path traverses a non-directory: '+path)
    absolute=absolute/path.split('/')[-1]
    info=os.lstat(absolute)
    mode=stat.S_IMODE(info.st_mode)
    if mode != entry['mode']: raise SystemExit('source mode mismatch: '+path)
    digest.update((path+'\x00'+str(mode)+'\x00').encode())
    if stat.S_ISREG(info.st_mode):
        if entry['kind']!='file': raise SystemExit('source type mismatch: '+path)
        value=hashlib.sha256()
        try:
            descriptor=os.open(absolute,os.O_RDONLY|os.O_NOFOLLOW)
            with os.fdopen(descriptor,'rb') as source:
                opened=os.fstat(source.fileno())
                if (opened.st_dev,opened.st_ino,opened.st_mode,opened.st_size)!=(info.st_dev,info.st_ino,info.st_mode,info.st_size):
                    raise SystemExit('source changed while it was read: '+path)
                for block in iter(lambda:source.read(1024*1024),b''): value.update(block)
        except OSError: raise SystemExit('source file cannot be read safely: '+path)
        actual=value.hexdigest()
        if entry['sha256']!=actual: raise SystemExit('source bytes mismatch: '+path)
        digest.update(('file\x00'+actual+'\x00').encode())
    elif stat.S_ISLNK(info.st_mode):
        target=os.readlink(absolute)
        if entry['kind']!='link' or entry['target']!=target or hashlib.sha256(target.encode()).hexdigest()!=entry['sha256']:
            raise SystemExit('source link mismatch: '+path)
        digest.update(('link\x00'+target+'\x00').encode())
    elif stat.S_ISDIR(info.st_mode):
        if entry['kind']!='directory' or os.listdir(absolute) or entry['sha256']!=empty_directory_digest:
            raise SystemExit('source empty directory mismatch: '+path)
        digest.update(('directory\x00'+empty_directory_digest+'\x00').encode())
    else:
        raise SystemExit('unsupported source input: '+path)
for path in manifest['deleted']:
    if not safe_source_path(path) or reserved_source_path(path): raise SystemExit('source manifest contains an unsafe deleted path')
    if path in deleted_paths or path in expected_paths: raise SystemExit('source manifest deleted paths overlap')
    deleted_paths.add(path)
for path in sorted(deleted_paths): digest.update(('deleted\x00'+path+'\x00').encode())
digest.update(('HEAD\x00'+manifest['head']+'\x00index\x00'+manifest['indexTree']+'\x00').encode())
if digest.hexdigest()!=expected:
    raise SystemExit('source manifest fingerprint does not match the frozen candidate')
validate_producer_controls(root,run,host,'source')
skip={'build','dist','out','coverage','.next','.turbo','playwright-report','test-results','node_modules','.git','.temp'}
actual_paths=set()
def add_actual_path(path):
    actual_paths.add(path)
    if len(actual_paths)>50000:
        raise SystemExit('uploaded source file count exceeds its bound')
for current,dirs,files in os.walk(root,followlinks=False):
    dirs[:]=[name for name in dirs if name not in skip]
    for name in list(dirs):
        full=Path(current)/name
        relative_path=full.relative_to(root).as_posix()
        if relative_path in CONTROL_ROOT_DIRECTORIES:
            dirs.remove(name)
            continue
        if full.is_symlink():
            add_actual_path(relative_path)
            dirs.remove(name)
        elif not os.listdir(full) and relative_path in expected_paths:
            add_actual_path(relative_path)
    for name in files:
        full=Path(current)/name
        rel=full.relative_to(root).as_posix()
        if any(part in skip for part in rel.split('/')): continue
        if rel in CONTROL_ROOT_FILES: continue
        add_actual_path(rel)
if actual_paths!=expected_paths:
    raise SystemExit('uploaded source file set does not match the frozen candidate\nmissing: '+
                     repr(sorted(expected_paths-actual_paths)[:10])+'\nunexpected: '+
                     repr(sorted(actual_paths-expected_paths)[:10]))
`;

export const preparedInputEvidenceProgram = String.raw`import hashlib,json,os,stat,sys
from pathlib import Path
${producerControlValidationPython}
root=Path(sys.argv[1])
run=sys.argv[2]
host=sys.argv[3]
source=sys.argv[4]
receipt_root=Path(sys.argv[5])
if not re.fullmatch(r'[a-f0-9]{64}',source): raise SystemExit('prepared source identity is invalid')
validate_producer_controls(root,run,host,'prepared')
max_files=${PREPARED_INPUT_MAX_FILES}
max_bytes=${PREPARED_INPUT_MAX_BYTES}
skip={'.git','.temp','node_modules'}
control_files=CONTROL_ROOT_FILES
control_directories=CONTROL_ROOT_DIRECTORIES
entries=[]
total=0
def add(path,full,info):
    global total
    if (not path or len(path.encode())>1024 or path.startswith('/') or re.match(r'^[A-Za-z]:',path) or
            any(character in path for character in ('\\','\x00','\r','\n')) or
            any(part in ('','.','..') for part in path.split('/'))):
        raise ValueError('prepared input path is unsafe')
    if len(entries)>=max_files: raise ValueError('prepared input file count exceeds its bound')
    mode=stat.S_IMODE(info.st_mode)
    if stat.S_ISREG(info.st_mode):
        size=info.st_size
        if size<0 or total+size>max_bytes: raise ValueError('prepared input bytes exceed their bound')
        value=hashlib.sha256()
        try:
            descriptor=os.open(full,os.O_RDONLY|os.O_NOFOLLOW)
            with os.fdopen(descriptor,'rb') as source_file:
                opened=os.fstat(source_file.fileno())
                if (opened.st_dev,opened.st_ino,opened.st_mode,opened.st_size)!=(info.st_dev,info.st_ino,info.st_mode,info.st_size):
                    raise ValueError('prepared input changed while it was read')
                read=0
                for block in iter(lambda:source_file.read(1024*1024),b''):
                    read+=len(block)
                    if total+read>max_bytes: raise ValueError('prepared input bytes exceed their bound')
                    value.update(block)
                if read!=size: raise ValueError('prepared input size changed while it was read')
        except OSError as error: raise ValueError('prepared input cannot be read safely') from error
        kind='file'; digest=value.hexdigest()
    elif stat.S_ISLNK(info.st_mode):
        target=os.readlink(full).encode()
        size=len(target)
        if total+size>max_bytes: raise ValueError('prepared input bytes exceed their bound')
        kind='link'; digest=hashlib.sha256(target).hexdigest()
    else: raise ValueError('unsupported prepared input type')
    total+=size
    if total>max_bytes: raise ValueError('prepared input bytes exceed their bound')
    entries.append({'path':path,'mode':mode,'kind':kind,'size':size,'sha256':digest})
for current,dirs,files in os.walk(root,followlinks=False):
    dirs[:]=[name for name in dirs if name not in skip]
    for name in list(dirs):
        full=Path(current)/name
        rel=full.relative_to(root).as_posix()
        if rel in control_directories:
            dirs.remove(name)
            continue
        if full.is_symlink():
            add(rel,full,os.lstat(full)); dirs.remove(name)
    for name in files:
        full=Path(current)/name
        rel=full.relative_to(root).as_posix()
        if any(part in skip for part in rel.split('/')): continue
        if rel in control_files: continue
        add(rel,full,os.lstat(full))
entries.sort(key=lambda item:item['path'])
manifest=json.dumps(entries,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
result={'schema':1,'host':host,'run':run,'sourceSha256':source,'manifestSha256':hashlib.sha256(manifest).hexdigest(),'fileCount':len(entries),'totalBytes':total}
if not receipt_root.is_absolute() or os.path.realpath(receipt_root)!=str(receipt_root):
    raise SystemExit('prepared receipt root is unsafe')
receipt_root.mkdir(parents=True,exist_ok=True)
receipt_info=os.lstat(receipt_root)
if not stat.S_ISDIR(receipt_info.st_mode) or receipt_info.st_uid!=os.getuid() or receipt_info.st_mode & 0o022:
    raise SystemExit('prepared receipt root has an invalid owner or type')
target=receipt_root/run/'prepared-inputs.json'
target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
parent_info=os.lstat(target.parent)
if not stat.S_ISDIR(parent_info.st_mode) or parent_info.st_uid!=os.getuid() or parent_info.st_mode & 0o022:
    raise SystemExit('prepared receipt directory has an invalid owner or type')
if os.path.lexists(target): raise SystemExit('prepared receipt already exists')
temporary=target.with_name(target.name+'.'+str(os.getpid())+'.pending')
with temporary.open('x') as output:
    output.write(json.dumps(result,separators=(',',':'))+'\n'); output.flush(); os.fsync(output.fileno())
os.replace(temporary,target)
descriptor=os.open(target.parent,os.O_RDONLY|os.O_DIRECTORY)
try: os.fsync(descriptor)
finally: os.close(descriptor)
`;

/**
 * The docker wrapper is written beside the run's files and comes first on the path, so every `docker` a workspace
 * starts is the one that adds the slice, whatever the workspace is.
 */
function runMemoryLimitShell(directory: string, memoryPerRunGiB: number): string {
  const lastTestFile = quote(`${directory}/.last-test-file`);
  const reported = quote(`${directory}/.memory-limit-reported`);
  const bytes = Math.round(memoryPerRunGiB * 2 ** 30);
  return `resolve_run_slice_cgroup() {
  slice_cgroup=$(systemctl show --property=ControlGroup --value "$REZICS_CHECK_SLICE" 2>/dev/null || true)
  case "$slice_cgroup" in /*/"$REZICS_CHECK_SLICE") return 0 ;; esac
  # When systemd omits ControlGroup, use the current cgroup. The scope is a child of the same run slice.
  slice_cgroup=$(awk -F: '$1 == "0" { print $3; exit }' /proc/self/cgroup 2>/dev/null || true)
  case "$slice_cgroup" in
    /*/"$REZICS_CHECK_SLICE"/*) slice_cgroup="\${slice_cgroup%%/"$REZICS_CHECK_SLICE"/*}/$REZICS_CHECK_SLICE" ;;
    *) slice_cgroup=; return 1 ;;
  esac
}
verify_run_memory_limit() {
  resolve_run_slice_cgroup || return 1
  # Docker starts sibling scopes through systemd, which reapplies its configured slice limits.
  [ "$(systemctl show --property=MemoryMax --value "$REZICS_CHECK_SLICE")" = "${bytes}" ] || return 1
  [ "$(systemctl show --property=MemorySwapMax --value "$REZICS_CHECK_SLICE")" = 0 ] || return 1
  page_bytes=$(getconf PAGESIZE) || return 1
  for control in memory.max memory.swap.max; do
    expected=$((${bytes} / page_bytes * page_bytes))
    if [ "$control" = memory.swap.max ]; then expected=0; fi
    file="/sys/fs/cgroup$slice_cgroup/$control"
    actual=$(cat "$file") || return 1
    [ "$actual" = "$expected" ] || return 1
  done
}
run_memory_killed() {
  case "$slice_cgroup" in /*)
    oom_kill=$(awk '$1 == "oom_kill" { print $2 }' "/sys/fs/cgroup$slice_cgroup/memory.events" 2>/dev/null || true)
    case "$oom_kill" in ''|*[!0-9]*) return 1 ;; esac
    [ "$oom_kill" -gt 0 ]
    ;;
  *) return 1 ;;
  esac
}
report_run_memory_kill() {
  running_file=
  if [ -r ${lastTestFile} ]; then running_file=$(tr -d '\\n' < ${lastTestFile}); fi
  if [ -z "$running_file" ]; then
    for arg in "$@"; do
      case "$arg" in *.test.ts|*.test.tsx|*.test.js|*.test.mjs|*.test.cjs|*.test.jsx|*.spec.ts|*.spec.tsx|*.spec.js|*.spec.mjs|*.spec.cjs|*.spec.jsx)
        running_file=$arg
        ;;
      esac
    done
  fi
  if [ -n "$running_file" ]; then
    printf 'remote-check: check exceeded its memory limit (${memoryPerRunGiB} GiB) while running %s\\n' "$running_file" >&2
  else
    printf 'remote-check: check exceeded its memory limit (${memoryPerRunGiB} GiB) while running the check command\\n' >&2
  fi
  : > ${reported}
}
reclaim_run_file_cache() {
  case "$slice_cgroup" in /*)
    reclaim="/sys/fs/cgroup$slice_cgroup/memory.reclaim"
    if [ -e "$reclaim" ] && [ -w "$reclaim" ]; then
      inactive=$(awk '/^inactive_file / { print $2; exit }' "/sys/fs/cgroup$slice_cgroup/memory.stat" 2>/dev/null || true)
      case "$inactive" in ''|*[!0-9]*|0) ;; *)
        printf '%s\\n' "$inactive" > "$reclaim" 2>/dev/null || true
        printf 'remote-check: reclaimed %s inactive file bytes in the run slice\\n' "$inactive" >&2
      ;;
      esac
    fi
    ;;
  esac
}
reclaim_run_inactive_file() {
  inactive=$(awk '$1 == "inactive_file" { print $2 }' "/sys/fs/cgroup$slice_cgroup/memory.stat" 2>/dev/null || true)
  case "$inactive" in ''|0|*[!0-9]*) ;; *)
    printf '%s\\n' "$inactive" > "/sys/fs/cgroup$slice_cgroup/memory.reclaim" 2>/dev/null || true
  ;;
  esac
}
verify_run_memory_limit || {
  echo "remote-check: could not enforce the run slice memory limit on $REZICS_CHECK_SLICE" >&2
  exit 70
}`;
}

export function runScript(
  id: string,
  directory: string,
  cwd: string,
  command: string[],
  hostName: string,
  runtime: Pick<PinnedBun, 'version' | 'revision'>,
  progressIntervalMs = DEFAULT_LIVENESS_INTERVAL_MS,
  priorityClass = 'ordinary',
  preparationTimeoutMs = configuredTimeout(
    undefined,
    'REMOTE_CHECK_PREPARATION_TIMEOUT_MS',
    DEFAULT_PREPARATION_TIMEOUT_MS,
  ),
  estimateMs?: number,
  maxMs?: number,
  gitManifestRelativePath?: string,
  gitManifestSha256?: string,
  prepare: { cwd: string; command: string[] }[] = [],
  expectedSourceSha256?: string,
  artifactBudgetBytes?: number,
  memoryPerRunGiB = CHECK_RUN_MEMORY_GIB,
): string {
  if (commandRequestsKernelClientOutput(command) && expectedSourceSha256 === undefined)
    throw new Error('remote-check: client output requires source-fingerprinted prepared inputs');
  const lifetimeMs = effectiveRunLifetimeMs(estimateMs, maxMs);
  const { version: pinnedBunVersion, revision: pinnedBunRevision } = runtime;
  const wrapperDirectory = `${directory}/.temp/check-host`;
  // Prepared-input attestation reserves root command controls for execution.
  const preparationPhases = `${wrapperDirectory}/preparation-phases.tsv`;
  const commandPhases = `${directory}/command-phases.tsv`;
  const statusFile = `${directory}/exit-status`;
  const gitManifestPath =
    gitManifestRelativePath === undefined ? undefined : resolve(directory, gitManifestRelativePath);
  const gitArtifactDirectory = gitManifestPath === undefined ? undefined : dirname(gitManifestPath);
  const gitArtifactRelativePath =
    gitArtifactDirectory === undefined ? undefined : relative(resolve(directory), gitArtifactDirectory);
  if (
    gitManifestRelativePath !== undefined &&
    (gitManifestRelativePath.startsWith('/') ||
      relative(resolve(directory), gitManifestPath!).startsWith('..') ||
      relative(resolve(directory), gitManifestPath!) === '' ||
      !gitArtifactRelativePath?.startsWith('.temp/remote-check-git-'))
  ) {
    throw new Error('remote-check: Git snapshot artifacts must be inside the run scratch directory');
  }
  if (
    (gitManifestRelativePath === undefined) !== (gitManifestSha256 === undefined) ||
    (gitManifestSha256 !== undefined && !/^[a-f0-9]{64}$/.test(gitManifestSha256))
  ) {
    throw new Error('remote-check: Git snapshot manifest identity is invalid');
  }
  const gitRestore =
    gitManifestPath === undefined || gitArtifactDirectory === undefined
      ? ''
      : `if ! "$bun" ${quote(`${directory}/scripts/check-git.ts`)} restore ${quote(gitManifestPath)} ${quote(directory)} ${quote(gitManifestSha256!)}; then
      echo "remote-check: native Git snapshot preparation failed" >&2
      rm -rf -- ${quote(gitArtifactDirectory)}
      exit 1
    fi
    rm -rf -- ${quote(gitArtifactDirectory)}`;
  const preparationScript = prepare
    .map(({ cwd: prepareCwd, command: prepareCommand }) => {
      const absolute = resolve(directory, prepareCwd);
      const inside = relative(resolve(directory), absolute);
      if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside) || prepareCommand.length === 0)
        throw new Error('remote-check: preparation command is outside the prepared workspace or empty');
      return `if [ "$code" -eq 0 ]; then
        cd ${quote(absolute)} || code=$?
        if [ "$code" -eq 0 ]; then
          REZICS_CHECK_PHASES=${quote(preparationPhases)} ${prepareCommand.map(quote).join(' ')}
          code=$?
        fi
      fi`;
    })
    .join('\n');
  const sourceVerification = expectedSourceSha256
    ? `if ! python3 -c ${quote(sourceInputVerificationProgram)} ${quote(directory)} ${quote(expectedSourceSha256)} ${quote(id)} ${quote(hostName)}; then
      echo "remote-check: frozen source upload verification failed" >&2
      exit 70
    fi`
    : '';
  const preparedInputsEvidence = expectedSourceSha256
    ? `if [ "$code" -eq 0 ]; then
      if ! python3 -c ${quote(preparedInputEvidenceProgram)} ${quote(directory)} ${quote(id)} ${quote(hostName)} ${quote(expectedSourceSha256)} ${quote(`${ROOT}/receipts`)}; then
        echo "remote-check: prepared input evidence unavailable" >&2
        code=70
      fi
    fi`
    : '';
  const systemdScript = `mkdir -p ${quote(`${directory}/.temp/tmp`)}
export TMPDIR=${quote(`${directory}/.temp/tmp`)} TMP=${quote(`${directory}/.temp/tmp`)} TEMP=${quote(`${directory}/.temp/tmp`)}
export NODE_DISABLE_COMPILE_CACHE=1
unset NODE_COMPILE_CACHE
export REZICS_CHECK_MEMORY_PER_RUN_GIB=${quote(String(memoryPerRunGiB))}
${runMemoryLimitShell(directory, memoryPerRunGiB)}
${artifactBudgetBytes === undefined ? '' : `export REMOTE_CHECK_ARTIFACT_BUDGET_BYTES=${quote(String(artifactBudgetBytes))}\n`}
preparation_phase() {
  python3 ${quote(`${wrapperDirectory}/prepare.py`)} phase ${quote(directory)} "$1"
}
report_phase_timings() {
  [ -f "$2" ] && [ -r "$2" ] || return 0
  awk -F '\t' -v stage="$1" 'NF != 3 || $1 == "" || ($2 != "start" && $2 != "end") || $3 !~ /^[0-9]+$/ { printf "remote-check: malformed %s phase line %d\\n", stage, NR > "/dev/stderr"; next }
    $2 == "start" { if ($1 in started) printf "remote-check: malformed %s phase duplicate start %s\\n", stage, $1 > "/dev/stderr"; else started[$1]=$3; next }
    !($1 in started) { printf "remote-check: malformed %s phase unmatched end %s\\n", stage, $1 > "/dev/stderr"; next }
    { printf "remote-check: %s phase %s %.9f s\\n", stage, $1, ($3-started[$1])/1000000000; delete started[$1] }
    END { for (phase in started) printf "remote-check: malformed %s phase unmatched start %s\\n", stage, phase > "/dev/stderr" }' "$2"
}
preparation_phase base-refresh
${refreshBaseScript(id, directory, gitArtifactRelativePath)}
set +e
host=$REMOTE_CHECK_HOST
    install_started=$(date +%s%N)
    preparation_phase runtime-verification
    expected_bun=${quote(pinnedBunVersion)}
    expected_revision=${quote(pinnedBunRevision)}
    case "$(uname -m)" in
      x86_64) build=x64; grep -q avx2 /proc/cpuinfo || build=x64-baseline ;;
      aarch64) build=aarch64 ;;
      *) echo "remote-check: unsupported check-host architecture $(uname -m)" >&2; exit 1 ;;
    esac
    # Cache the verified pinned runtime per host, version and build. Keep registry retries for transient TLS errors.
    pinned_cache=${ROOT}/pinned-bun/$expected_bun-$build
    cache_matches() { [ -x "$pinned_cache/package/bin/bun" ] && "$pinned_cache/package/bin/bun" --eval 'process.exit(Bun["revision"] === process.argv[1] ? 0 : 1)' "$expected_revision"; }
    if [ -n "\${REMOTE_CHECK_PINNED_BUN_PATH:-}" ]; then
      bun="$REMOTE_CHECK_PINNED_BUN_PATH"
      if ! "$bun" --eval 'process.exit(Bun["revision"] === process.argv[1] ? 0 : 1)' "$expected_revision"; then
        echo "remote-check: pinned Bun does not match packageManager $expected_bun" >&2
        exit 1
      fi
    else
      if ! cache_matches; then
        mkdir -p ${ROOT}/pinned-bun
        preparation_phase runtime-download
        pinned_download=$(mktemp -d ${ROOT}/pinned-bun/.download.XXXXXX)
        if ! curl -fsSL --retry 5 --retry-all-errors --retry-delay 2 "https://registry.npmjs.org/@oven/bun-linux-$build/-/bun-linux-$build-$expected_bun.tgz" | tar -xz -C "$pinned_download"; then
          rm -rf -- "$pinned_download"
          exit 1
        fi
        if ! "$pinned_download/package/bin/bun" --eval 'process.exit(Bun.revision === process.argv[1] ? 0 : 1)' "$expected_revision"; then
          echo "remote-check: downloaded Bun does not match packageManager $expected_bun" >&2
          rm -rf -- "$pinned_download"
          exit 1
        fi
        if ! mv -T "$pinned_download" "$pinned_cache" 2>/dev/null; then
          # A concurrent miss may have published first. Repair an invalid existing binary by atomic file rename;
          # moving a directory cannot replace a populated cache entry atomically.
          if ! cache_matches; then
            if ! mv -T "$pinned_download/package/bin/bun" "$pinned_cache/package/bin/bun"; then
              rm -rf -- "$pinned_download"
              exit 1
            fi
          fi
          rm -rf -- "$pinned_download"
        fi
        if ! cache_matches; then echo "remote-check: cached Bun does not match packageManager $expected_bun" >&2; exit 1; fi
      fi
      bun="$pinned_cache/package/bin/bun"
    fi
    preparation_phase git-restore
    ${gitRestore}
    preparation_phase source-verification
    ${sourceVerification}
    real_bun=$bun
    if [ -n "\${REMOTE_CHECK_PREPARER_BIN:-}" ]; then
      export REMOTE_CHECK_REAL_BUN="$bun" REMOTE_CHECK_PREPARATION_REVISION="$expected_revision" REMOTE_CHECK_PREPARATION_BUILD="$build" REMOTE_CHECK_PREPARATION_VERSION="$expected_bun"
      bun=$REMOTE_CHECK_PREPARER_BIN
    fi
    preparation_phase frozen-install
    "$bun" install --frozen-lockfile
    code=$?
    bun=$real_bun
    unset REMOTE_CHECK_PREPARER_BIN REMOTE_CHECK_REAL_BUN REMOTE_CHECK_PREPARATION_REVISION REMOTE_CHECK_PREPARATION_BUILD REMOTE_CHECK_PREPARATION_VERSION REMOTE_CHECK_PREPARATION_CACHE REMOTE_CHECK_PREPARATION_DEADLINE REMOTE_CHECK_ARTIFACT_BUDGET_BYTES
    if [ "$code" -eq 0 ]; then [ -f ${quote(`${directory}/.bun-install-complete`)} ] || touch ${quote(`${directory}/.bun-install-complete`)}; fi
    install_finished=$(date +%s%N)
    awk -v elapsed="$((install_finished - install_started))" -v host="$host" 'BEGIN { printf "remote-check: runtime and dependency setup %.3f s on %s\\n", elapsed / 1000000000, host }' >&2
    if [ "$code" -eq 0 ]; then reclaim_run_file_cache; fi
    reclaim_run_inactive_file
    if [ "$code" -eq 0 ]; then
      export PATH="$(dirname "$bun"):$PWD/node_modules/.bin:$PATH"
      python3 ${quote(`${wrapperDirectory}/prepare.py`)} phase ${quote(directory)} generation
      ${preparationScript}
      report_phase_timings preparation ${quote(preparationPhases)}
    fi
    ${preparedInputsEvidence}
    if [ "$code" -eq 0 ]; then
      cd "$1"
      code=$?
      shift${process.env.KERNEL_CHECK_CONCURRENCY === undefined ? '' : `; export KERNEL_CHECK_CONCURRENCY=${quote(process.env.KERNEL_CHECK_CONCURRENCY)}`}
      if [ "$code" -eq 0 ]; then
        command_started=$(date +%s%N)
        touch ${quote(`${directory}/command-started`)}
        progress_pid=
        command_pid=
        oom_watch_pid=
        stop_progress() {
          [ -z "$progress_pid" ] || kill "$progress_pid" 2>/dev/null || true
          [ -z "$progress_pid" ] || wait "$progress_pid" 2>/dev/null || true
          progress_pid=
          [ -z "$oom_watch_pid" ] || kill "$oom_watch_pid" 2>/dev/null || true
          [ -z "$oom_watch_pid" ] || wait "$oom_watch_pid" 2>/dev/null || true
          oom_watch_pid=
        }
        trap 'stop_progress' EXIT
        trap 'stop_progress; if [ -n "$command_pid" ]; then kill "$command_pid" 2>/dev/null || true; wait "$command_pid" 2>/dev/null || true; fi' HUP INT TERM
        case "$slice_cgroup" in
          /*)
            cpu_stat="/sys/fs/cgroup$slice_cgroup/cpu.stat"
            progress_interval=${progressIntervalMs}
            progress_seconds=$(awk -v ms="$progress_interval" 'BEGIN { printf "%.3f", ms / 1000 }')
            (
              sleep_pid=
              stop_sleep() {
                [ -z "$sleep_pid" ] || kill "$sleep_pid" 2>/dev/null || true
                [ -z "$sleep_pid" ] || wait "$sleep_pid" 2>/dev/null || true
              }
              trap 'stop_sleep; exit 0' HUP INT TERM
              usage=$(awk '$1 == "usage_usec" { print $2 }' "$cpu_stat" 2>/dev/null)
              last_usage=\${usage:-0}
              while :; do
                sleep "$progress_seconds" &
                sleep_pid=$!
                wait "$sleep_pid" || break
                sleep_pid=
                usage=$(awk '$1 == "usage_usec" { print $2 }' "$cpu_stat" 2>/dev/null)
                case "$usage" in ''|*[!0-9]*) continue ;; esac
                if [ "$((usage - last_usage))" -ge 1000000 ]; then
                  cpu_seconds=$((usage / 1000000))
                  printf 'remote-check: running on %s, %s CPU seconds\\n' "$host" "$cpu_seconds" >&2
                  last_usage=$usage
                fi
              done
            ) &
            progress_pid=$!
            ;;
        esac
        reclaim_run_file_cache
        REZICS_CHECK_PHASES=${quote(commandPhases)} "$@" &
        command_pid=$!
        (
          while kill -0 "$command_pid" 2>/dev/null; do
            if run_memory_killed; then
              kill "$command_pid" 2>/dev/null || true
              break
            fi
            /bin/sleep 0.2
          done
        ) &
        oom_watch_pid=$!
        wait "$command_pid"
        code=$?
        command_pid=
        stop_progress
        if run_memory_killed || [ -e ${quote(`${directory}/.memory-limit-reported`)} ]; then
          if [ ! -e ${quote(`${directory}/.memory-limit-reported`)} ]; then
            report_run_memory_kill "$@"
          fi
          code=137
        fi
        trap - EXIT HUP INT TERM
        command_finished=$(date +%s%N)
        awk -v elapsed="$((command_finished - command_started))" -v host="$host" 'BEGIN { printf "remote-check: command %.3f s on %s\\n", elapsed / 1000000000, host }' >&2
        ${installedPackageCacheCheck(directory, hostName)}
        report_phase_timings command ${quote(commandPhases)}
      fi
    fi
    run_finished=$(date +%s%N)
    case "$slice_cgroup" in /*)
      usage=$(awk '$1 == "usage_usec" { print $2 }' "/sys/fs/cgroup$slice_cgroup/cpu.stat" 2>/dev/null)
      peak=$(cat "/sys/fs/cgroup$slice_cgroup/memory.peak" 2>/dev/null)
      if [ -n "$usage" ] && [ -n "$peak" ]; then
        awk -v usage="$usage" -v elapsed="$((run_finished - install_started))" -v peak="$peak" -v host="$host" 'BEGIN { seconds = elapsed / 1000000000; printf "remote-check: run used %.3f CPU seconds over %.3f s (%.2f cores), peak memory %d MiB on %s\\n", usage / 1000000, seconds, (seconds > 0 ? usage / 1000000 / seconds : 0), peak / 1048576, host }' >&2
      fi
      ;;
    esac
    terminal_status=${quote(statusFile)}
    if [ "\${REMOTE_CHECK_HOST_LIFETIME:-}" = 1 ]; then terminal_status=${quote(`${directory}/.command-result`)}; fi
    printf '%s\\n' "$code" > "$terminal_status"
    exit $code`;
  const script = `mkdir -p ${wrapperDirectory} && cat > ${wrapperDirectory}/docker <<'WRAPPER' && chmod +x ${wrapperDirectory}/docker || exit 1
${dockerWrapper}WRAPPER
export PATH=${wrapperDirectory}:/usr/local/bin:$PATH BUN_INSTALL_CACHE_DIR=${ROOT}/bun-cache BUN_RUNTIME_TRANSPILER_CACHE_PATH=${directory}/bun-runtime-transpiler-cache PLAYWRIGHT_BROWSERS_PATH=${ROOT}/browsers KERNEL_CHECK_TIMINGS=${quote(`${directory}/.temp/kernel-check/timings`)} AUTH_CHECK_TIMINGS=${quote(`${directory}/.temp/auth-check/timings`)} KERNEL_CHECK_ON_REMOTE=1 ${CROSS_MEDIA_DUMP_CACHE_ENV}=${quote(CHECK_HOST_DUMP_CACHE)} REZICS_STACK_LEASE=off REMOTE_CHECK_HOST=${quote(hostName)} REZICS_CHECK_SLICE=${runSlice(id)} REZICS_CHECK_RUN=${id} REZICS_CHECK_MEMORY_PER_RUN_GIB=${quote(String(memoryPerRunGiB))}
unset REZICS_CHECK_PHASES
printf 'remote-check: run priority %s on %s\n' ${quote(priorityClass)} ${quote(hostName)} >&2
cd ${directory} || exit 1
touch ${quote(`${directory}/.alive`)}
systemd_script=${quote(systemdScript)}
# systemd 259 expands \${NAME} in --scope arguments by default, which broke the script's parameter expansions on c
# (842 failed runs from 10-28 18:36 UTC); older systemd has no such flag and does not expand.
printf '%s' "$systemd_script" > ${quote(`${wrapperDirectory}/command.sh`)} || exit 70
unset systemd_script
expand_environment=
slice_properties=
if systemd-run --help 2>/dev/null | grep -q -- '--expand-environment'; then expand_environment=--expand-environment=no; fi
if systemd-run --help 2>/dev/null | grep -q -- '--slice-property'; then
  slice_properties='--slice-property=MemoryMax=${memoryPerRunGiB}G --slice-property=MemorySwapMax=0'
else
  # Older systemd-run cannot submit slice properties alongside the scope. Create the same transient unit
  # through the manager before starting the scope. Normal run cleanup stops and releases it.
  busctl --system call org.freedesktop.systemd1 /org/freedesktop/systemd1 org.freedesktop.systemd1.Manager StartTransientUnit \\
    'ssa(sv)a(sa(sv))' "$REZICS_CHECK_SLICE" fail 2 MemoryMax t ${Math.round(memoryPerRunGiB * 2 ** 30)} MemorySwapMax t 0 0 >/dev/null || exit 70
fi
exec systemd-run --scope --quiet --collect $expand_environment $slice_properties --slice=${runSlice(id)} --unit=${checkHostScopeUnitStem(id)} \\
  -p MemoryMax=${memoryPerRunGiB}G -p MemorySwapMax=0 \\
  python3 ${quote(`${wrapperDirectory}/prepare.py`)} supervise ${preparationTimeoutMs} ${quote(hostName)} ${quote(id)} ${quote(directory)} \\
  sh ${quote(`${wrapperDirectory}/command.sh`)} ${[cwd, ...command].map(quote).join(' ')}`;
  const executable = (command[0]?.split('/').at(-1) ?? 'unknown').replace(/[^a-zA-Z0-9_.-]/g, '?').slice(0, 64);
  const subcommand = ['test', 'run', 'check', 'build', 'typecheck', 'verify', 'lint'].includes(command[1] ?? '')
    ? ` ${command[1]}`
    : '';
  const identity = `${executable}${subcommand} [${Math.max(0, command.length - 1)} arguments]`;
  // fd 3 carries the literal original script independently of command stdin. No second shell quoting pass touches argv.
  const delimiter = `REMOTE_CHECK_HOST_${id.replace(/[^a-zA-Z0-9]/g, '_')}`;
  return `# REMOTE_CHECK_RUN_LIFETIME_MS ${lifetimeMs}
mkdir -p ${quote(wrapperDirectory)} || exit 70
printf '%s' ${quote(Buffer.from(dependencyPreparationProgram).toString('base64'))} | base64 -d > ${quote(`${wrapperDirectory}/prepare.py`)} || exit 70
export REZICS_CHECK_MEMORY_PER_RUN_GIB=${quote(String(memoryPerRunGiB))}
exec python3 ${quote(`${wrapperDirectory}/prepare.py`)} lifetime ${lifetimeMs} ${quote(hostName)} ${quote(id)} ${quote(directory)} ${quote(identity)} ${preparationTimeoutMs} ${quote(priorityClass)} 3<<'${delimiter}'
${script}
${delimiter}`;
}

function commandRequestsKernelClientOutput(command: readonly string[]): boolean {
  return command.some(
    (argument) => argument === '--emit-client' || /(?:^|\s)--emit-client(?=\s|[;&|]|$)/.test(argument),
  );
}

// Only this fixed receiver and a length/digest cross argv. The authenticated script stays on stdin and an
// anonymous file; command stdin remains /dev/null, as before. exec preserves SSH cancellation/terminal ownership.
export const MAX_REMOTE_LAUNCH_BYTES = 1024 * 1024;
const launchReceiver = String.raw`import hashlib,os,sys,tempfile
size=int(sys.argv[1])
if not 0<size<=${MAX_REMOTE_LAUNCH_BYTES}:
    raise SystemExit('remote-check: invalid launch size')
with tempfile.TemporaryFile() as script:
    remaining=size
    digest=hashlib.sha256()
    while remaining:
        block=sys.stdin.buffer.read(min(65536,remaining))
        if not block:
            raise SystemExit('remote-check: truncated launch')
        script.write(block)
        digest.update(block)
        remaining-=len(block)
    if sys.stdin.buffer.read(1) or digest.hexdigest()!=sys.argv[2]:
        raise SystemExit('remote-check: launch digest/length mismatch')
    script.flush()
    script.seek(0)
    descriptor=script.fileno()
    os.set_inheritable(descriptor,True)
    with open('/dev/null','rb') as empty:
        os.dup2(empty.fileno(),0)
    os.execv('/bin/sh',['sh','/proc/self/fd/'+str(descriptor)])
`;

export function remoteLaunch(script: string): { command: string; stdin: Blob } {
  const bytes = Buffer.from(script);
  if (bytes.length === 0 || bytes.length > MAX_REMOTE_LAUNCH_BYTES)
    throw new Error('remote-check: launch exceeds its finite byte bound');
  const digest = createHash('sha256').update(bytes).digest('hex');
  return {
    command: `python3 -c ${quote(launchReceiver)} ${bytes.length} ${digest}`,
    stdin: new Blob([bytes]),
  };
}

export function cleanupScript(
  id: string,
  directory: string,
  unacknowledgedLeaseHost?: string,
  terminalExit?: number,
): string {
  return `run_id=${quote(id)}
run_slice=${runSlice(id)}
run_directory=${quote(directory)}
${cleanupCommands(true, 'controller-cleanup', false, unacknowledgedLeaseHost, terminalExit)}
if [ -d ${quote(`${ROOT}/bases`)} ]; then
  ${retireExpiredBasesShell()} </dev/null >/dev/null 2>&1 || true
fi`;
}

export function stopRunScript(id: string, retainLeaseForReturns = false): string {
  const slice = quote(runSlice(id));
  const stopLease = retainLeaseForReturns
    ? ''
    : `python3 -c ${quote(
        leaseCustodyProgram +
          String.raw`
root=Path(sys.argv[1])
try:
    value=verified_lease(root);owner=value['holder'];descriptor=os.pidfd_open(owner['pid'])
    try:
        if lease_fields(owner['pid'])[19]==owner['start']: signal.pidfd_send_signal(descriptor,signal.SIGTERM)
    finally: os.close(descriptor)
except (OSError,ValueError,KeyError,TypeError,AttributeError,IndexError): pass
`,
      )} ${quote(`${ROOT}/runs/${id}`)}`;
  return `${stopSupervisor(quote(`${ROOT}/runs/${id}`), 'controller-stop', true)} || true
systemctl stop ${slice} >/dev/null 2>&1 || true
${stopSupervisor(quote(`${ROOT}/runs/${id}`), 'controller-stop')} || exit 1
${stopLease}
if systemctl is-active --quiet ${slice}; then exit 1; fi
printf 'STOPPED\\n'`;
}

/**
 * Moves expired immutable bases aside during run cleanup, once the exclusive lock is available without waiting.
 * Deletes run after releasing the lock. Both the current pointer and its target are kept.
 */
export function retireExpiredBasesShell(root: string = ROOT): string {
  const bases = `${root}/bases`;
  return `(
  exec 9>>${quote(`${bases}/.lock`)}
  flock -n -x 9 || exit 0
  current=$(readlink -f ${quote(`${bases}/current`)} 2>/dev/null || true)
  retired=$(mktemp -d ${quote(`${bases}/.retired-XXXXXX`)}) || exit 1
  for base in ${quote(bases)}/*; do
    [ -d "$base" ] && [ ! -L "$base" ] || continue
    [ "$base" = "$current" ] && continue
    if [ -n "$(find "$base" -maxdepth 0 -mmin +${BASE_RETENTION_SECONDS / 60})" ]; then mv -- "$base" "$retired/" || true; fi
  done
  flock -u 9
  exec 9>&-
  (rm -rf -- "$retired" </dev/null >/dev/null 2>&1 &)
)`;
}

function baseStateScript(): string {
  return `# REMOTE_CHECK_BASE_STATE
set -eu
mkdir -p ${ROOT}/bases
current=$(readlink -f ${ROOT}/bases/current 2>/dev/null || true)
if [ -n "$current" ] && [ -d "$current" ] && modified=$(stat -c %Y "$current" 2>/dev/null); then
  age=$(( $(date +%s) - modified ))
  printf 'BASE %s\\nAGE %s\\n' "$current" "$age"
else
  printf 'BASE -\\nAGE -\\n'
fi
if rsync --version 2>/dev/null | grep -qi zstd; then echo ZSTD 1; else echo ZSTD 0; fi`;
}

/** Refreshes an old base when active uploads leave the lock available; replacing current is atomic. */
export function refreshBaseScript(id: string, directory: string, gitArtifactRelativePath?: string, root = ROOT): string {
  const bases = `${root}/bases`;
  const staging = `${bases}/.new-${id}`;
  const removeGitArtifacts =
    gitArtifactRelativePath === undefined
      ? ''
      : `rm -rf -- ${quote(`${staging}/${gitArtifactRelativePath}`)}`;
  const removeProducerControls = [
    ...REMOTE_CHECK_PRODUCER_CONTROL_FILES,
    ...REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES,
    ...REMOTE_CHECK_RUN_SCRATCH_PATHS,
  ]
    .map((path) => `rm -rf -- ${quote(`${staging}/${path}`)}`)
    .join('\n  ');
  return `# REMOTE_CHECK_BASE_REFRESH
set -eu
if [ -d ${quote(directory)} ]; then
mkdir -p ${quote(bases)}
(
exec 9>>${quote(`${bases}/.lock`)}
flock -n -x 9 || exit 0
current=$(readlink -f ${quote(`${bases}/current`)} 2>/dev/null || true)
refresh=0
if [ -z "$current" ] || [ ! -d "$current" ]; then refresh=1
else age=$(( $(date +%s) - $(stat -c %Y "$current") )); [ "$age" -ge ${BASE_REFRESH_INTERVAL_SECONDS} ] && refresh=1 || true
fi
if [ "$refresh" -eq 1 ]; then
  name="$(date +%s)-${id}"
  staging=${quote(staging)}
  target=${quote(bases)}/$name
  rm -rf -- "$staging"
  mkdir -p "$staging"
  cp -a ${quote(directory)}/. "$staging"/
  ${removeProducerControls}
  ${removeGitArtifacts}
  mv -- "$staging" "$target"
  ln -s "$target" ${quote(`${bases}/.current-${id}`)}
  mv -Tf ${quote(`${bases}/.current-${id}`)} ${quote(`${bases}/current`)}
fi
)
fi`;
}

/** Negotiate the same lossless compression for uploads and returned outputs. Legacy peers use rsync's default. */
export function rsyncCompressionArguments(remoteZstd: boolean, localZstd: boolean): string[] {
  return remoteZstd && localZstd
    ? ['--compress', '--compress-choice=zstd', `--compress-level=${RSYNC_COMPRESS_LEVEL}`]
    : ['--compress'];
}

function localRsyncSupportsZstd(): boolean {
  const result = Bun.spawnSync(['rsync', '--version'], { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  return result.exitCode === 0 && /zstd/i.test(result.stdout.toString());
}

const recoveredOutputHeader = 'remote-check: recovered command output after disconnect run=';
const recoveredOutputFooter = 'remote-check: end recovered command output run=';

/** A retained abort may outlive both its run directory and a stuck SSH output channel. */
export function retainedPreparationAbortScript(directory: string, host: string, run: string): string {
  const reader = String.raw`import json,sys
from pathlib import Path
root=Path(${JSON.stringify(directory)}).parent.parent
host=${JSON.stringify(host)}
run=${JSON.stringify(run)}
def read(name,limit):
    p=root/'receipts'/run/name
    if p.is_symlink() or not p.is_file() or p.stat().st_size>limit: raise ValueError('receipt unavailable')
    return json.loads(p.read_bytes())
try:
    abort=read('preparation-status.json',65536)
    resources=read('physical-resources.json',500000)
    if (abort.get('schema')!=1 or abort.get('host')!=host or abort.get('run')!=run or
            abort.get('status')!='infrastructure-failure' or abort.get('phase')!='abort' or
            resources.get('schema')!=1 or resources.get('host')!=host or resources.get('run')!=run or
            resources.get('boot')!=Path('/proc/sys/kernel/random/boot_id').read_text().strip() or
            resources.get('commandStartedMonoMs') is not None): raise ValueError('not this pre-command abort')
    samples=resources['samples']
    if (not 1<=len(samples)<=1444 or samples[-1].get('phase')!='terminal' or
            any(sample.get('phase')=='command' for sample in samples) or
            not isinstance(resources.get('terminalMonoMs'),(int,float))): raise ValueError('not terminal')
    owner=resources['supervisor']
    if type(owner['pid']) is not int or owner['pid']<=0: raise ValueError('invalid supervisor')
    process=Path('/proc')/str(owner['pid'])
    if process.exists():
        fields=(process/'stat').read_text().rsplit(')',1)[1].split()
        if fields[19]==owner['start']: raise ValueError('supervisor still present')
    cgroup=resources['cgroup']
    expected='/rezics.slice/rezics-check.slice/rezics-check-'+run.replace('-','_')+'.slice'
    if cgroup['path']!=expected: raise ValueError('foreign cgroup')
    group=Path('/sys/fs/cgroup'+expected)
    if group.exists():
        events=dict(line.split() for line in (group/'cgroup.events').read_text().splitlines())
        if events.get('populated')!='0': raise ValueError('owned processes remain')
    print('PREPARATION_ABORTED')
except (OSError,ValueError,TypeError,KeyError,AttributeError,IndexError):
    sys.exit(1)
`;
  return `# REMOTE_CHECK_RETAINED_ABORT\npython3 -c ${quote(reader)}`;
}

/** Classify pre-command ownership without confusing live generation with a command that never started. */
export function preparationStatusScript(directory: string, host: string, run: string): string {
  const reader = String.raw`import json,os,sys
from pathlib import Path
root=Path(${JSON.stringify(directory)})
try:
    marker=json.loads((root/'.remote-check-supervisor').read_text())
    if marker.get('schema')!=1 or marker.get('host')!=${JSON.stringify(host)} or marker.get('run')!=${JSON.stringify(run)}:
        raise ValueError('foreign supervisor')
    if type(marker.get('pid')) is not int or marker['pid']<=0 or type(marker.get('started')) is not str:
        raise ValueError('invalid supervisor')
    group=Path('/sys/fs/cgroup/rezics.slice/rezics-check.slice/rezics-check-'+${JSON.stringify(run)}.replace('-','_')+'.slice')
    process=Path('/proc')/str(marker['pid'])
    live=False
    if process.exists():
        fields=(process/'stat').read_text().rsplit(')',1)[1].split()
        live=(fields[19]==marker['started'] and fields[0] not in ['Z','X'] and
              int(fields[2])==marker.get('group') and process.stat().st_uid==marker.get('uid'))
    if live:
        resource=json.loads((root.parent.parent/'receipts'/${JSON.stringify(run)}/'physical-resources.json').read_text())
        cgroup=resource['cgroup']; info=group.stat()
        if (resource.get('schema')!=1 or resource.get('host')!=${JSON.stringify(host)} or resource.get('run')!=${JSON.stringify(run)} or
                resource.get('boot')!=Path('/proc/sys/kernel/random/boot_id').read_text().strip() or
                resource['supervisor']!={'pid':marker['pid'],'start':marker['started'],'group':marker['group']} or
                cgroup['path']!=str(group).removeprefix('/sys/fs/cgroup') or
                (info.st_dev,info.st_ino)!=(cgroup['device'],cgroup['inode'])): raise ValueError('unverified resource identity')
        events=dict(line.split() for line in (group/'cgroup.events').read_text().splitlines())
        if events.get('populated')!='1': raise ValueError('unverified cgroup state')
        print('PREPARING')
    elif not (root/'.preparation-started').exists():
        # Missing command markers alone are insufficient: retain exact boot/owner evidence and reject results.
        resource=json.loads((root.parent.parent/'receipts'/${JSON.stringify(run)}/'physical-resources.json').read_text())
        if (resource.get('schema')!=1 or resource.get('host')!=${JSON.stringify(host)} or resource.get('run')!=${JSON.stringify(run)} or
                resource.get('boot')!=Path('/proc/sys/kernel/random/boot_id').read_text().strip() or
                resource['supervisor']!={'pid':marker['pid'],'start':marker['started'],'group':marker['group']} or
                resource.get('commandStartedMonoMs') is not None or
                any((root/name).exists() for name in ['command-started','.command-result','exit-status']) or
                any((root.parent.parent/'receipts'/${JSON.stringify(run)}/name).exists()
                    for name in ['physical-run-status.json','prepared-inputs.json'])):
            raise ValueError('no-start is unproved')
        if group.exists():
            events=dict(line.split() for line in (group/'cgroup.events').read_text().splitlines())
            if events.get('populated')!='0': raise ValueError('owned processes remain')
        print('NOT_STARTED')
    else:
        print('UNKNOWN')
except (OSError,ValueError,TypeError,KeyError,IndexError,AttributeError):
    print('UNKNOWN')
`;
  return `python3 -c ${quote(reader)}`;
}

/** Reads status only from the exact host/run supervisor and optionally returns its bounded command output tail. */
export function statusScript(directory: string, host: string, run: string, recoverOutput = true): string {
  const marker = quote(`${directory}/.remote-check-supervisor`);
  const disconnectedOutput = quote(`${directory}/.temp/check-host/disconnected-output`);
  const identityCheck = String.raw`import json,sys
try:
    with open(sys.argv[1], encoding='utf-8') as source: marker=json.load(source)
except (OSError,UnicodeError,ValueError):
    raise SystemExit(1)
if (type(marker) is not dict or type(marker.get('schema')) is not int or marker.get('schema') != 1 or
        marker.get('host') != sys.argv[2] or marker.get('run') != sys.argv[3]):
    raise SystemExit(1)`;
  // The supervisor publishes both copies only on paths that return without exit-status.
  // This can end a disconnected wait, never admission custody or a command verdict.
  const incomplete = String.raw`import json,sys
from pathlib import Path
root,host,run=Path(sys.argv[1]),sys.argv[2],sys.argv[3]
def read(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size>8192: raise ValueError()
    with path.open('rb') as source: raw=source.read(8193)
    if len(raw)>8192: raise ValueError()
    return raw
if root.name==run:
    for name in ['.owned-cleanup-incomplete.json','.owned-resources-incomplete.json']:
        try:
            raw=read(root/name)
            if raw!=read(root.parent.parent/'receipts'/run/name): continue
            item=json.loads(raw)
            if (type(item) is dict and type(item.get('schema')) is int and item.get('schema')==1 and
                    item.get('status')=='incomplete' and item.get('host')==host and item.get('run')==run):
                sys.exit(0)
        except (OSError,ValueError,RecursionError):
            pass
sys.exit(1)`;
  const recoveredOutput = recoverOutput
    ? `  if [ -f ${disconnectedOutput} ]; then
    printf '%s%s\\n' ${quote(recoveredOutputHeader)} ${quote(run)} >&2
    cat -- ${disconnectedOutput} >&2 || :
    printf '\\n%s%s\\n' ${quote(recoveredOutputFooter)} ${quote(run)} >&2
  fi\n`
    : '';
  return `# REMOTE_CHECK_STATUS
if ! python3 -c ${quote(identityCheck)} ${marker} ${quote(host)} ${quote(run)}; then
  printf 'remote-check: run identity unavailable for status\\n' >&2
  exit 75
fi
if [ -d ${quote(directory)} ]; then touch ${quote(`${directory}/.alive`)} || exit 75; fi
if [ -e ${quote(`${directory}/exit-status`)} ]; then
  cat -- ${quote(`${directory}/exit-status`)} || exit 75
${recoveredOutput}
elif [ -e ${quote(`${directory}/.owned-cleanup-incomplete.json`)} ] || [ -e ${quote(`${directory}/.owned-resources-incomplete.json`)} ]; then
  if python3 -c ${quote(incomplete)} ${quote(directory)} ${quote(host)} ${quote(run)}; then printf 'CLEANUP_INCOMPLETE\\n'
  else printf 'CLEANING\\n'; fi
elif [ -e ${quote(`${directory}/run-lifetime-status.json`)} ] || [ -e ${quote(`${directory}/.command-result`)} ]; then printf 'CLEANING\\n'
elif [ -e ${quote(`${directory}/command-started`)} ]; then printf 'STARTED\\n'
else ${preparationStatusScript(directory, host, run)}; fi`;
}

type RemoteCommandStatus =
  | { kind: 'preparing' }
  | { kind: 'unknown' }
  | { kind: 'not-started' }
  | { kind: 'started' }
  | { kind: 'cleaning' }
  | { kind: 'cleanup-incomplete' }
  | { kind: 'preparation-aborted' }
  | { kind: 'completed'; code: number };

export function parseRemoteCommandStatus(
  host: Pick<Host, 'name'>,
  status: { code: number; output: string; stdout: string },
): RemoteCommandStatus {
  const recorded = status.stdout.trim();
  const parsed = /^(?:0|[1-9]\d{0,2})$/.test(recorded) ? Number(recorded) : Number.NaN;
  const invalid =
    status.code !== 0 ||
    (!Number.isInteger(parsed) &&
      recorded !== 'NOT_STARTED' &&
      recorded !== 'STARTED' &&
      recorded !== 'CLEANING' &&
      recorded !== 'CLEANUP_INCOMPLETE' &&
      recorded !== 'PREPARATION_ABORTED' &&
      recorded !== 'PREPARING' &&
      recorded !== 'UNKNOWN') ||
    parsed > 255;
  if (invalid)
    throw new RemoteTransportError(host.name, 'remote command', status.code || REMOTE_TRANSPORT_FAILURE, false);
  if (recorded === 'PREPARING') return { kind: 'preparing' };
  if (recorded === 'UNKNOWN') return { kind: 'unknown' };
  if (recorded === 'PREPARATION_ABORTED') return { kind: 'preparation-aborted' };
  if (recorded === 'NOT_STARTED') return { kind: 'not-started' };
  if (recorded === 'STARTED') return { kind: 'started' };
  if (recorded === 'CLEANING') return { kind: 'cleaning' };
  if (recorded === 'CLEANUP_INCOMPLETE') return { kind: 'cleanup-incomplete' };
  return { kind: 'completed', code: parsed };
}

/** Reconnects with bounded status probes and waits for this run's host-owned terminal result. */
async function waitForRemoteCommandStatus(
  host: Host,
  run: string,
  connectionId: string,
  directory: string,
  deadlineAt: number,
  options: RemoteCheck,
  signal: AbortSignal,
): Promise<RemoteCommandStatus | { kind: 'unreachable' }> {
  let reconnectStartedAt = performance.now();
  let reconnectPending = true;
  let consecutiveDrops = 0;
  const pollMs = Math.max(1, Math.min(options.pollMs ?? 1_000, 1_000));
  const retryBaseMs = options.retryBackoffMs ?? 1_000;
  const probe = async (timeoutMs: number): Promise<RemoteCommandStatus | null> => {
    let response: { code: number; output: string; stdout: string; stderr: string };
    try {
      response = await boundedSsh(
        host,
        connectionId,
        `${retainedPreparationAbortScript(directory, host.name, run)} || { ${statusScript(directory, host.name, run)}; }`,
        'remote command status',
        timeoutMs,
      );
    } catch (error) {
      if (!(error instanceof RemoteTransportError)) throw error;
      if (!reconnectPending) reconnectStartedAt = performance.now();
      reconnectPending = true;
      consecutiveDrops += 1;
      return null;
    }
    if (response.code !== 0) {
      if (!reconnectPending) reconnectStartedAt = performance.now();
      reconnectPending = true;
      consecutiveDrops += 1;
      return null;
    }
    if (reconnectPending) {
      const elapsed = ((performance.now() - reconnectStartedAt) / 1_000).toFixed(3);
      console.error(`remote-check: reconnected to ${host.name} in ${elapsed} s`);
      reconnectPending = false;
    }
    consecutiveDrops = 0;
    const status = parseRemoteCommandStatus(host, response);
    const recovered = response.stderr.indexOf(`${recoveredOutputHeader}${run}`);
    if (status.kind === 'completed' && recovered >= 0) process.stderr.write(response.stderr.slice(recovered));
    return status;
  };

  while (Date.now() < deadlineAt) {
    assertExecutionAllowed(options, signal);
    const remainingMs = deadlineAt - Date.now();
    const status = await probe(Math.max(1, Math.min(5_000, remainingMs)));
    if (status && ['completed', 'not-started', 'preparation-aborted', 'cleanup-incomplete'].includes(status.kind))
      return status;
    const delay = status ? pollMs : Math.min(30_000, retryBaseMs * 2 ** Math.min(consecutiveDrops - 1, 5));
    await sleep(Math.max(1, Math.min(delay, deadlineAt - Date.now())), signal);
  }

  // The remote lifetime supervisor publishes the deadline result itself. Give it one final short probe after its
  // deadline; only a reachable host that still reports STARTED is stopped by the controller's existing rescue path.
  assertExecutionAllowed(options, signal);
  return (await probe(1_000)) ?? { kind: 'unreachable' };
}

function commandUsesBun(command: string[]): boolean {
  return command.some((part) => part === 'bun' || basename(part) === 'bun');
}

type Lease = { host: Host; release: () => Promise<void>; registerRun?: (id: string) => Promise<void> };
type SessionLease = Lease & { exited: Promise<number>; isActive: () => boolean };

/** The promise's value, or null once the time is up; the timer never outlives the wait. */
async function within<T>(ms: number, promise: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<null>((done) => (timer = setTimeout(() => done(null), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new Aborted();
  await new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    const onAbort = () => {
      clearTimeout(timer);
      done();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
  if (signal.aborted) throw new Aborted();
}

export type CheckWaitRecorder = { begin(): void; record(): void; stop(): void };

/** Records elapsed wait time in full-line appends, without allowing a reporting error to fail the check. */
export function checkWaitRecorder(file = process.env.GOAL_CHECK_WAIT_FILE): CheckWaitRecorder {
  if (!file) return { begin() {}, record() {}, stop() {} };
  let started: number | undefined;
  let recordedThrough = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    if (started === undefined) return;
    const elapsed = Math.max(0, Math.floor(performance.now() - started) - recordedThrough);
    let remaining = elapsed;
    while (remaining > 0) {
      const increment = Math.min(remaining, MAX_WAIT_RECORD_MS);
      try {
        appendFileSync(file, `${increment}\n`);
      } catch {
        // A wait hint is best-effort and must never fail a check.
      }
      recordedThrough += increment;
      remaining -= increment;
    }
  };
  const schedule = (delay = MAX_WAIT_RECORD_MS) => {
    timer = setTimeout(() => {
      flush();
      schedule();
    }, delay);
    timer.unref?.();
  };
  return {
    begin() {
      if (started !== undefined) return;
      started = performance.now();
      recordedThrough = 0;
      schedule(100);
    },
    record: flush,
    stop() {
      if (started === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      flush();
      started = undefined;
    },
  };
}

const pressureBlocks = {
  paused: 'host pressure paused',
  'state-lock': 'host pressure state lock busy',
  unavailable: 'host pressure observation unavailable',
} as const;

type HostSkip = { reason: string; pressure?: keyof typeof pressureBlocks };

function isHostPressure(value: string | null): value is HostProbe['pressure'] {
  return value === 'clear' || (value !== null && Object.hasOwn(pressureBlocks, value));
}

type HostProbe = {
  processors: number;
  sliceProcessors: number;
  load: number;
  pressure: 'clear' | keyof typeof pressureBlocks;
  availableMemory: number;
  tmpBytes: number;
  tmpInodes: number;
  diskFree: number;
  memoryHeadroom: number;
  memoryReclaimable: number;
  memoryReserved: number;
  memoryMaximum: number | null;
  ordinarySlotsUsed: number;
  expressSlotUsed: boolean;
  gateWaiting: boolean;
  multiWaitingSlots: number;
  multiWaitingId: string | null;
  landingWaitingSlots: number;
  landingWaitingId: string | null;
  landingWaitingStarted: number | null;
  landingWaitingEstimateMs: number | null;
  landingWaitingMemoryBytes: number;
};
type RankedHost = {
  host: Host;
  capacity: number;
  ordinaryCapacity: number;
  ordinaryAdmissionLimit: number;
  gateCapacity: number;
  resourceSlots: number;
  freeSlots: number;
  slotLimit: number;
  memoryHeadroom: number;
  memoryMaximum: number;
  memoryReclaimable: number;
  memoryReserved: number;
  gateWaiting: boolean;
  ordinarySlotsUsed: number;
  expressSlotUsed: boolean;
  landingWaitingSlots: number;
  diskFree: number;
};

function hostCapacity(host: Host, probe: HostProbe): number {
  return hostAdmittedRunCapacity(host, probe.sliceProcessors);
}

function probeCapacity(capacity: number): number {
  return capacity;
}

function rankHost(
  host: Host,
  probe: HostProbe,
  slots: number,
  estimateMs: number | undefined,
  gate: boolean,
  priority: 'landing' | 'critical' | undefined = undefined,
  multiWaiterId?: string,
  memoryReservationBytes = CHECK_SLOT_MEMORY_BYTES,
  landingWaiterId?: string,
  pollMs = 5000,
): RankedHost {
  const capacity = hostCapacity(host, probe);
  const ordinaryCapacity = Math.max(0, capacity - 1);
  const gateCapacity = Math.max(0, ordinaryCapacity - 1);
  const hasMultiWaiter = !probe.gateWaiting && probe.multiWaitingSlots > 0;
  const isOldestMultiWaiter = hasMultiWaiter && multiWaiterId !== undefined && probe.multiWaitingId === multiWaiterId;
  const hasLandingWaiter = probe.landingWaitingSlots > 0;
  const isOldestLandingWaiter =
    hasLandingWaiter && landingWaiterId !== undefined && probe.landingWaitingId === landingWaiterId;
  const resourceSlots = probeCapacity(capacity);
  const memoryMaximum = Math.min(host.memoryMaxGiB * 2 ** 30, probe.memoryMaximum ?? Infinity);
  const landingAgeMs =
    probe.landingWaitingStarted === null
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Date.now() - probe.landingWaitingStarted);
  const landingOpportunityActive =
    !gate &&
    !probe.gateWaiting &&
    hasLandingWaiter &&
    landingAgeMs < landingOpportunityMs(probe.landingWaitingEstimateMs, pollMs) &&
    probe.ordinarySlotsUsed <= ordinaryCapacity &&
    ordinaryCapacity - probe.ordinarySlotsUsed >= probe.landingWaitingSlots &&
    probe.memoryReserved + probe.landingWaitingSlots * probe.landingWaitingMemoryBytes <= memoryMaximum;
  const waitsBehindOlderMulti =
    !probe.gateWaiting &&
    !isOldestLandingWaiter &&
    !landingOpportunityActive &&
    hasMultiWaiter &&
    slots > 1 &&
    multiWaiterId !== undefined &&
    !isOldestMultiWaiter;
  const ordinaryAdmissionLimit = gate
    ? ordinaryCapacity
    : probe.gateWaiting
      ? ordinaryCapacity - gateCapacity
      : isOldestLandingWaiter
        ? ordinaryCapacity
        : landingOpportunityActive
          ? Math.max(0, ordinaryCapacity - probe.landingWaitingSlots)
          : hasMultiWaiter
            ? isOldestMultiWaiter
              ? ordinaryCapacity
              : ordinaryCapacity - probe.multiWaitingSlots
            : ordinaryCapacity;
  const shortRun = priority === undefined && isShortRun(slots, estimateMs, gate);
  let freeSlots: number;
  let slotLimit: number;
  if (shortRun) {
    const ordinaryFreeSlots = Math.min(resourceSlots, Math.max(0, ordinaryAdmissionLimit - probe.ordinarySlotsUsed));
    const expressFree = !probe.expressSlotUsed && resourceSlots > 0;
    const selected = selectSlotClass(ordinaryFreeSlots, expressFree, slots, estimateMs, gate);
    const occupied = probe.ordinarySlotsUsed + Number(probe.expressSlotUsed);
    freeSlots = selected === null ? 0 : Math.min(resourceSlots, Math.max(0, capacity - occupied));
    slotLimit = Math.min(capacity, occupied + resourceSlots);
  } else {
    const admissionLimit = gate ? (probe.gateWaiting ? ordinaryCapacity : gateCapacity) : ordinaryAdmissionLimit;
    freeSlots = Math.min(resourceSlots, Math.max(0, admissionLimit - probe.ordinarySlotsUsed));
    slotLimit = Math.min(admissionLimit, probe.ordinarySlotsUsed + resourceSlots);
  }
  if (probe.memoryReserved + slots * memoryReservationBytes > memoryMaximum) freeSlots = 0;
  if (slots * memoryReservationBytes > probe.memoryHeadroom) freeSlots = 0;
  if (waitsBehindOlderMulti) freeSlots = 0;
  // Expiry permits ordinary backfill; it does not reorder the priority queue itself.
  if (!gate && priority !== undefined && hasLandingWaiter && !isOldestLandingWaiter) freeSlots = 0;
  if (priority !== undefined && probe.gateWaiting) freeSlots = 0;
  return {
    host,
    capacity,
    ordinaryCapacity,
    ordinaryAdmissionLimit,
    gateCapacity,
    resourceSlots,
    freeSlots,
    slotLimit,
    memoryHeadroom: probe.memoryHeadroom,
    memoryMaximum,
    memoryReclaimable: probe.memoryReclaimable,
    memoryReserved: probe.memoryReserved,
    gateWaiting: probe.gateWaiting,
    ordinarySlotsUsed: probe.ordinarySlotsUsed,
    expressSlotUsed: probe.expressSlotUsed,
    landingWaitingSlots: probe.landingWaitingSlots,
    diskFree: probe.diskFree,
  };
}

function hostFreeDiskFloor(host: Host): number {
  return host.freeDiskFloorBytes ?? CHECK_HOST_DEFAULT_FREE_DISK_FLOOR_BYTES;
}

function requestedSlotCap(ranked: RankedHost[], shortRun: boolean, requestedSlots: number): number {
  const eligible = ranked.filter(({ capacity, ordinaryCapacity }) => (shortRun ? capacity : ordinaryCapacity) > 0);
  const capacities = eligible.length > 0 ? eligible : ranked;
  const physicalCap = Math.max(1, Math.floor(Math.min(...capacities.map(({ capacity }) => capacity)) / 2));
  if (shortRun) return physicalCap;
  if (eligible.length === 0) return requestedSlots === 1 ? 0 : physicalCap;
  const ordinaryCap = Math.min(...eligible.map(({ ordinaryCapacity }) => ordinaryCapacity));
  return Math.min(physicalCap, ordinaryCap);
}

type SlotClass = 'ordinary' | 'express';

/** Selects a slot class, preferring ordinary capacity and reserving express for eligible short runs. */
export function selectSlotClass(
  ordinaryFreeSlots: number,
  expressFree: boolean,
  slots: number,
  estimateMs: number | undefined,
  gate = false,
): SlotClass | null {
  if (isShortRun(slots, estimateMs, gate)) {
    if (ordinaryFreeSlots > 0) return 'ordinary';
    return expressFree ? 'express' : null;
  }
  return ordinaryFreeSlots >= slots ? 'ordinary' : null;
}

function parseProbe(output: string): HostProbe | null {
  const value = (name: string): string | null => output.match(new RegExp(`^${name} ([^\\r\\n]+)$`, 'm'))?.[1] ?? null;
  const processorValue = value('PROCESSORS');
  const sliceProcessorValue = value('SLICE_PROCESSORS');
  const loadValue = value('LOAD');
  const pressure = value('HOST_PRESSURE');
  const availableValue = value('AVAILABLE');
  const tmpBytesValue = value('TMP_BYTES');
  const tmpInodesValue = value('TMP_INODES');
  const diskFreeValue = value('DISK_FREE');
  const headroomValue = value('MEMORY_HEADROOM');
  const reclaimableValue = value('MEMORY_RECLAIMABLE');
  const reservedValue = value('MEMORY_RESERVED');
  const processors = Number(processorValue);
  const sliceProcessors = Number(sliceProcessorValue);
  const load = Number(loadValue);
  const availableMemory = Number(availableValue);
  const tmpBytes = Number(tmpBytesValue);
  const tmpInodes = Number(tmpInodesValue);
  const diskFree = Number(diskFreeValue);
  const memoryHeadroom = Number(headroomValue);
  const memoryReclaimable = Number(reclaimableValue);
  const memoryReserved = Number(reservedValue);
  const ordinarySlotsUsedValue = value('ORDINARY_SLOTS_USED') ?? value('SLOTS_USED');
  const ordinarySlotsUsed = Number(ordinarySlotsUsedValue);
  const expressSlotUsedValue = value('EXPRESS_SLOT_USED') ?? '0';
  const expressSlotUsed = expressSlotUsedValue === '1';
  const current = value('MEMORY_CURRENT');
  const maximum = value('MEMORY_MAX');
  const sliceMemory = current !== null && maximum !== null && /^\d+$/.test(current) && /^\d+$/.test(maximum);
  const memoryFallback = current === '-' && maximum === '-';
  const gateWaitingValue = value('GATE_WAITING');
  const gateWaiting = gateWaitingValue === '1';
  const multiWaitingSlotsValue = value('MULTI_SLOT_WAITING_SLOTS');
  const multiWaitingSlots = Number(multiWaitingSlotsValue);
  const multiWaitingIdValue = value('MULTI_SLOT_WAITING_ID');
  const multiWaitingId = multiWaitingIdValue === '-' ? null : multiWaitingIdValue;
  const landingWaitingSlotsValue = value('LANDING_WAITING_SLOTS');
  const landingWaitingSlots = Number(landingWaitingSlotsValue);
  const landingWaitingIdValue = value('LANDING_WAITING_ID');
  const landingWaitingId = landingWaitingIdValue === '-' ? null : landingWaitingIdValue;
  const landingWaitingStartedValue = value('LANDING_WAITING_STARTED');
  const landingWaitingStarted = landingWaitingStartedValue === '-' ? null : Number(landingWaitingStartedValue);
  const landingWaitingEstimateValue = value('LANDING_WAITING_ESTIMATE_MS');
  const landingWaitingEstimateMs = landingWaitingEstimateValue === '-1' ? null : Number(landingWaitingEstimateValue);
  const landingWaitingMemoryValue = value('LANDING_WAITING_MEMORY_BYTES');
  const landingWaitingMemoryBytes = Number(landingWaitingMemoryValue);
  if (
    processorValue === null ||
    sliceProcessorValue === null ||
    loadValue === null ||
    output.match(/^HOST_PRESSURE\b/gm)?.length !== 1 ||
    !isHostPressure(pressure) ||
    availableValue === null ||
    tmpBytesValue === null ||
    tmpInodesValue === null ||
    diskFreeValue === null ||
    headroomValue === null ||
    reclaimableValue === null ||
    reservedValue === null ||
    !Number.isSafeInteger(processors) ||
    processors < 1 ||
    !Number.isFinite(sliceProcessors) ||
    sliceProcessors < 0 ||
    !Number.isFinite(load) ||
    load < 0 ||
    !Number.isSafeInteger(availableMemory) ||
    availableMemory < 0 ||
    !Number.isSafeInteger(tmpBytes) ||
    tmpBytes < 0 ||
    !Number.isSafeInteger(tmpInodes) ||
    tmpInodes < 0 ||
    !Number.isSafeInteger(diskFree) ||
    diskFree < 0 ||
    !Number.isSafeInteger(memoryHeadroom) ||
    memoryHeadroom < 0 ||
    !Number.isSafeInteger(memoryReclaimable) ||
    memoryReclaimable < 0 ||
    !Number.isSafeInteger(memoryReserved) ||
    memoryReserved < 0 ||
    ordinarySlotsUsedValue === null ||
    !Number.isSafeInteger(ordinarySlotsUsed) ||
    ordinarySlotsUsed < 0 ||
    ordinarySlotsUsed > 1_000_000 ||
    (expressSlotUsedValue !== '0' && expressSlotUsedValue !== '1') ||
    (gateWaitingValue !== '0' && gateWaitingValue !== '1') ||
    multiWaitingSlotsValue === null ||
    !Number.isSafeInteger(multiWaitingSlots) ||
    multiWaitingSlots < 0 ||
    multiWaitingSlots > 1_000_000 ||
    multiWaitingIdValue === null ||
    (multiWaitingId !== null && !/^[a-zA-Z0-9-]+$/.test(multiWaitingId)) ||
    (multiWaitingSlots === 0) !== (multiWaitingId === null) ||
    landingWaitingSlotsValue === null ||
    !Number.isSafeInteger(landingWaitingSlots) ||
    landingWaitingSlots < 0 ||
    landingWaitingSlots > 1_000_000 ||
    landingWaitingIdValue === null ||
    (landingWaitingId !== null && !/^[a-zA-Z0-9-]+$/.test(landingWaitingId)) ||
    (landingWaitingSlots === 0) !== (landingWaitingId === null) ||
    landingWaitingStartedValue === null ||
    (landingWaitingStarted !== null && (!Number.isSafeInteger(landingWaitingStarted) || landingWaitingStarted < 0)) ||
    (landingWaitingSlots === 0) !== (landingWaitingStarted === null) ||
    landingWaitingEstimateValue === null ||
    (landingWaitingEstimateMs !== null &&
      (!Number.isSafeInteger(landingWaitingEstimateMs) || landingWaitingEstimateMs < 0)) ||
    landingWaitingMemoryValue === null ||
    !Number.isSafeInteger(landingWaitingMemoryBytes) ||
    landingWaitingMemoryBytes < 1 ||
    (!sliceMemory && !memoryFallback)
  )
    return null;
  return {
    processors,
    sliceProcessors,
    load,
    pressure,
    availableMemory,
    tmpBytes,
    tmpInodes,
    diskFree,
    memoryHeadroom,
    memoryReclaimable,
    memoryReserved,
    memoryMaximum: sliceMemory ? Number(maximum) : null,
    ordinarySlotsUsed,
    expressSlotUsed,
    gateWaiting,
    multiWaitingSlots,
    multiWaitingId,
    landingWaitingSlots,
    landingWaitingId,
    landingWaitingStarted,
    landingWaitingEstimateMs,
    landingWaitingMemoryBytes,
  };
}

type HostProbeAttempt = { probe: HostProbe | null; error?: string };

function probeErrorLine(stdout: string, stderr: string, code: number | null): string {
  const line = `${stderr}\n${stdout}`
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find(Boolean);
  if (line) return line;
  if (code === null) return 'probe timed out';
  return `exit ${code}`;
}

async function runPlacementProbe(host: Host, uploadedDirectory: string | undefined): Promise<HostProbeAttempt> {
  const placementHeartbeat = uploadedDirectory
    ? `# Keep this uploaded placement alive while admission waits; a missing workspace must be uploaded again.
[ -d ${quote(uploadedDirectory)} ] || exit 75
touch ${quote(`${uploadedDirectory}/.alive`)} || exit 75
`
    : '';
  const { code, cleanup, reply, readError } = await captureSshReply(
    [sshExecutable(), ...sshOptions(host), host.address, placementHeartbeat + probeScript(host)],
    placementProbeTimeoutMs(),
  );
  if (!cleanup.terminal) {
    throw new RemoteTransportError(
      host.name,
      'placement probe cleanup',
      REMOTE_TRANSPORT_FAILURE,
      false,
      cleanup.reason,
    );
  }
  if (!reply) return { probe: null, error: readError ?? 'probe timed out' };
  const { stdout, stderr } = reply;
  if (code !== 0) return { probe: null, error: probeErrorLine(stdout, stderr, code) };
  const probe = parseProbe(stdout);
  return probe ? { probe } : { probe: null, error: probeErrorLine(stdout, stderr, code) };
}

async function probeHost(host: Host, uploadedDirectory?: string): Promise<HostProbeAttempt> {
  const directory = boundSshDirectory();
  let result = await runPlacementProbe(host, uploadedDirectory);
  if (result.probe) {
    await clearPlacementProbeTimeout(directory, host.name);
    return result;
  }
  if (result.error === 'probe timed out') {
    if (await recoverHungHostMaster(host, directory)) {
      console.error(`remote-check: recovered dead ControlMaster on ${host.name}`);
      result = await runPlacementProbe(host, uploadedDirectory);
      if (result.probe) {
        await clearPlacementProbeTimeout(directory, host.name);
        return result;
      }
    }
    const event = await notePlacementProbeTimeout(directory, host.name, result.error ?? 'probe timed out');
    if (event) console.error(event);
    return result;
  }
  await clearPlacementProbeTimeout(directory, host.name);
  return result;
}

function sshExitDetail(host: Host, code: number, diagnostic: string): string {
  const tail = scrubSshDiagnostic(host, diagnostic).trim().slice(-384);
  return tail ? `exit ${code}, diagnostic ${JSON.stringify(tail)}` : `exit ${code}`;
}

function sessionLease(
  host: Host,
  holder: Bun.Subprocess<'pipe', 'pipe', 'pipe'>,
  stderr: ReturnType<typeof collectSshStderr>,
): SessionLease {
  let ended = false;
  let released = false;
  const exited = Promise.all([holder.exited, stderr.drained]).then(([code]) => {
    ended = true;
    return code;
  });
  return {
    host,
    exited,
    isActive: () => !ended,
    registerRun: async (id: string) => {
      holder.stdin.write(`${id}\n`);
      await holder.stdin.flush();
    },
    release: async () => {
      if (released) return;
      released = true;
      // Closing stdin ends the remote `cat`, which releases the lock; the kill only covers a stuck connection.
      try {
        const stdin = holder.stdin;
        if (stdin && typeof stdin === 'object' && 'end' in stdin && typeof stdin.end === 'function') {
          await stdin.end();
        }
      } catch {
        // The connection may already be gone.
      }
      const result = await within(10_000, exited);
      if (result === null) {
        try { holder.kill(); } catch { /* The exact local transport may already be gone. */ }
        await within(1_000, holder.exited);
        throw new RemoteTransportError(host.name, 'slot lease release', REMOTE_TRANSPORT_FAILURE, false,
          'remote lease custody remains unknown; retained reservations are not a successful release');
      }
      if (result !== 0)
        throw new RemoteTransportError(
          host.name,
          'slot lease cleanup',
          result,
          false,
          sshExitDetail(host, result, stderr.snapshot().stderrTail),
        );
    },
  };
}

async function takeSession(
  host: Host,
  script: string,
  token: RegExp,
  signal: AbortSignal,
  connectionId?: string,
  noProgressTimeoutMs?: number,
  step = 'slot take',
): Promise<SessionLease | null> {
  if (signal.aborted) throw new Aborted();
  const holder = Bun.spawn([sshExecutable(), ...sshOptions(host, connectionId), host.address, script], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const stderr = collectSshStderr(host, holder.stderr);
  const lease = sessionLease(host, holder, stderr);
  const reader = holder.stdout.getReader();
  let accepted = false;
  let stopping: Promise<void> | undefined;
  const stop = () => {
    stopping ??= stopAndReap(holder);
  };
  signal.addEventListener('abort', stop, { once: true });
  let progressTimer: ReturnType<typeof setTimeout> | undefined;
  let progressExpired = false;
  const armProgressTimer = () => {
    if (noProgressTimeoutMs === undefined) return;
    clearTimeout(progressTimer);
    progressTimer = setTimeout(() => {
      progressExpired = true;
      stop();
    }, noProgressTimeoutMs);
  };
  const failure = (
    kind: 'exit' | 'signal' | 'unexpected-eof' | 'progress-timeout' | 'stream-error',
    code: number,
    cause?: unknown,
  ): RemoteTransportError =>
    new RemoteTransportError(
      host.name,
      step,
      progressExpired ? REMOTE_TRANSPORT_FAILURE : code,
      true,
      JSON.stringify({
        kind: progressExpired ? 'progress-timeout' : kind,
        invocation: /^[0-9a-f-]{36}$/i.test(process.env.REMOTE_CHECK_INVOCATION_ID ?? '')
          ? process.env.REMOTE_CHECK_INVOCATION_ID
          : null,
        physicalRun: /^[0-9a-f-]{36}$/i.test(process.env.REZICS_CHECK_PHYSICAL_RUN_ID ?? '')
          ? process.env.REZICS_CHECK_PHYSICAL_RUN_ID
          : null,
        run: sshControlContext.getStore()?.run ?? null,
        connection: connectionId ?? host.name,
        pid: holder.pid,
        exitCode: holder.signalCode ? null : holder.exitCode,
        signal: holder.signalCode ?? null,
        ...(progressExpired ? { timeoutMs: noProgressTimeoutMs } : {}),
        ...stderr.snapshot(),
        ...(cause ? { streamError: scrubSshDiagnostic(host, String(cause)) } : {}),
      }),
    );
  armProgressTimer();
  try {
    let seen = '';
    let ready = false;
    while (!ready) {
      if (signal.aborted) throw new Aborted();
      const chunk = await reader.read();
      if (chunk.done) {
        const code = await lease.exited;
        if (signal.aborted) throw new Aborted();
        if (progressExpired) throw failure('progress-timeout', REMOTE_TRANSPORT_FAILURE);
        if (code === SLOT_BUSY) return null;
        throw failure(holder.signalCode ? 'signal' : code === 0 ? 'unexpected-eof' : 'exit', code);
      }
      armProgressTimer();
      const output = seen + new TextDecoder().decode(chunk.value);
      ready = token.test(output);
      seen = output.slice(-SSH_DIAGNOSTIC_TAIL_BYTES);
    }
    if (signal.aborted) throw new Aborted();
    if (progressExpired) {
      await lease.exited;
      throw failure('progress-timeout', REMOTE_TRANSPORT_FAILURE);
    }
    // Keep the session's input pipe live while the remote script holds its marker and reads until EOF.
    holder.stdin.write('\n');
    await holder.stdin.flush();
    accepted = true;
    return lease;
  } catch (error) {
    if (!accepted) {
      stop();
      await lease.exited;
    }
    if (signal.aborted) throw new Aborted();
    if (progressExpired) {
      await lease.exited;
      throw failure('progress-timeout', REMOTE_TRANSPORT_FAILURE);
    }
    if (!(error instanceof RemoteTransportError))
      throw failure('stream-error', holder.exitCode ?? REMOTE_TRANSPORT_FAILURE, error);
    throw error;
  } finally {
    clearTimeout(progressTimer);
    signal.removeEventListener('abort', stop);
  }
}

/** Takes one or more slots under a short host-wide reservation. */
async function takeSlots(
  host: Host,
  count: number,
  slotLimit: number,
  ordinaryCapacity: number,
  ordinaryAdmissionLimit: number,
  shortRun: boolean,
  estimateMs: number | undefined,
  gate: boolean,
  priority: 'landing' | 'critical' | undefined = undefined,
  multiWaiterId: string | undefined,
  memoryReservationBytes: number,
  landingWaiterId: string | undefined,
  signal: AbortSignal,
  pollMs = 5000,
  connectionId?: string,
  transferTimeoutMs = DEFAULT_TRANSFER_TIMEOUT_MS,
): Promise<Lease | null> {
  return takeSession(
    host,
    slotScript(
      host,
      count,
      slotLimit,
      ordinaryCapacity,
      ordinaryAdmissionLimit,
      shortRun,
      estimateMs,
      gate,
      priority,
      multiWaiterId,
      memoryReservationBytes,
      landingWaiterId,
      pollMs,
    ),
    /^SLOTS? \d+$/m,
    signal,
    connectionId,
    transferTimeoutMs,
    'slot take',
  );
}

async function takeGateMarker(host: Host, signal: AbortSignal, connectionId?: string): Promise<SessionLease | null> {
  return takeSession(host, gateMarkerScript(), /^GATE_MARKER$/m, signal, connectionId, undefined, 'gate marker take');
}

async function takeMultiSlotMarker(
  host: Host,
  id: string,
  slots: number,
  signal: AbortSignal,
  connectionId?: string,
): Promise<SessionLease | null> {
  return takeSession(
    host,
    multiSlotMarkerScript(id, slots),
    /^MULTI_SLOT_MARKER$/m,
    signal,
    connectionId,
    undefined,
    'multi-slot marker take',
  );
}

async function takeLandingMarker(
  host: Host,
  id: string,
  slots: number,
  arrivalOrder: string,
  estimateMs: number | undefined,
  memoryReservationBytes: number,
  signal: AbortSignal,
  connectionId?: string,
): Promise<SessionLease | null> {
  return takeSession(
    host,
    landingMarkerScript(id, slots, arrivalOrder, estimateMs, memoryReservationBytes),
    /^LANDING_MARKER$/m,
    signal,
    connectionId,
    undefined,
    'landing marker take',
  );
}

/** Hosts that can admit slots, with the most resource-backed free slots first. */
async function rankedHosts(
  hosts: Host[],
  signal: AbortSignal,
  slots: number,
  estimateMs: number | undefined,
  gate: boolean,
  preferUngated = false,
  multiWaiterId?: string,
  loggedSkips: Map<string, HostSkip> = new Map(),
  loggedSkipLines: Set<string> = new Set(),
  memoryReservationBytes = CHECK_SLOT_MEMORY_BYTES,
  priority: 'landing' | 'critical' | undefined = undefined,
  landingWaiterId?: string,
  pollMs = 5000,

  uploadedPlacement?: { host: Placement; directory: string },
  reclaim = false,
): Promise<RankedHost[]> {
  const probes = await Promise.all(
    hosts.map(async (host) => ({
      host,
      result: await probeHost(
        host,
        uploadedPlacement?.host.address === host.address ? uploadedPlacement.directory : undefined,
      ),
    })),
  );
  // A second probe after reclaim replaces every decision from the first round.
  loggedSkips.clear();
  const skip = (host: Host, reason: string, pressure?: keyof typeof pressureBlocks) => {
    loggedSkips.set(host.name, pressure ? { reason, pressure } : { reason });
    const key = JSON.stringify([host.name, pressure]);
    if (loggedSkipLines.has(key)) return;
    console.error(`remote-check: skipped ${reason}`);
    loggedSkipLines.add(key);
  };
  for (const entry of probes) {
    const probe = entry.result.probe;
    if (probe === null) {
      skip(entry.host, `${entry.host.name}: ${entry.result.error ?? 'no probe response'}`);
      continue;
    }
    if (probe.pressure !== 'clear') {
      skip(entry.host, `${entry.host.name}: ${pressureBlocks[probe.pressure]}`, probe.pressure);
      continue;
    }
    const limit = probe.sliceProcessors * CHECK_HOST_MAX_LOAD_PER_PROCESSOR;
    const reason =
      probe.load > limit
        ? `${entry.host.name}: load ${probe.load} exceeds limit ${limit}`
        : probe.availableMemory < CHECK_HOST_MIN_AVAILABLE_BYTES
          ? `${entry.host.name}: MemAvailable ${probe.availableMemory} bytes is under ${CHECK_HOST_MIN_AVAILABLE_BYTES} bytes`
          : probe.diskFree < hostFreeDiskFloor(entry.host)
            ? `${entry.host.name}: free disk ${probe.diskFree} bytes is under ${hostFreeDiskFloor(entry.host)} bytes`
            : probe.tmpBytes < CHECK_HOST_MIN_TMP_BYTES
              ? `${entry.host.name}: /tmp ${probe.tmpBytes} free bytes is under ${CHECK_HOST_MIN_TMP_BYTES} required bytes`
              : probe.tmpInodes < CHECK_HOST_MIN_TMP_INODES
                ? `${entry.host.name}: /tmp ${probe.tmpInodes} free inodes is under ${CHECK_HOST_MIN_TMP_INODES} required inodes`
                : undefined;
    if (reason) skip(entry.host, reason);
  }
  if (signal.aborted) throw new Aborted();
  const ranked = probes
    .filter((entry): entry is { host: Host; result: { probe: HostProbe } } => entry.result.probe !== null)
    .filter(({ host }) => !loggedSkips.has(host.name))
    .map(({ host, result }) =>
      rankHost(
        host,
        result.probe,
        slots,
        estimateMs,
        gate,
        priority,
        multiWaiterId,
        memoryReservationBytes,
        landingWaiterId,
        pollMs,
      ),
    )
    // Equal slot counts prefer the host with more measured slice memory headroom.
    .sort(
      (left, right) =>
        (preferUngated ? Number(left.gateWaiting) - Number(right.gateWaiting) : 0) ||
        right.freeSlots - left.freeSlots ||
        right.memoryHeadroom - left.memoryHeadroom,
    );
  if (!reclaim) return ranked;
  const needed = slots * memoryReservationBytes;
  if (startableHosts(ranked, slots, gate).some(({ freeSlots }) => freeSlots >= slots)) return ranked;
  const blocked = ranked.filter(
    ({ memoryHeadroom, memoryReclaimable }) => memoryHeadroom < needed && memoryReclaimable > 0,
  );
  if (blocked.length === 0) return ranked;
  await Promise.all(
    blocked.map(({ host, memoryHeadroom, memoryReclaimable }) =>
      reclaimSliceMemory(host, reclaimBytes(needed, memoryHeadroom, memoryReclaimable)),
    ),
  );
  if (signal.aborted) throw new Aborted();
  return rankedHosts(
    hosts,
    signal,
    slots,
    estimateMs,
    gate,
    preferUngated,
    multiWaiterId,
    loggedSkips,
    loggedSkipLines,
    memoryReservationBytes,
    priority,
    landingWaiterId,
    pollMs,
    uploadedPlacement,
    false,
  );
}

type HostProvider = () => Host[];
type Placement = Pick<Host, 'name' | 'address' | 'identity'>;

/** Reads once per admission round and keeps the last complete valid configuration through partial rewrites. */
function liveHosts(
  initial: Host[],
  file?: string,
  requested?: readonly string[],
  excluded: readonly string[] = [],
): HostProvider {
  const allowed = requested === undefined ? undefined : new Set(requested);
  const skipped = new Set(excluded);
  const eligible = (hosts: Host[]) =>
    performanceHosts(hosts).filter(({ name }) => (!allowed || allowed.has(name)) && !skipped.has(name));
  let lastValid = eligible(initial);
  let reportedInvalidRewrite = false;
  const available = () => {
    if (lastValid.length === 0) throw new Error('remote-check: no performance-approved host is configured');
    return lastValid;
  };
  return () => {
    if (!file) return available();
    try {
      lastValid = eligible(readHosts(file));
    } catch (error) {
      if (!reportedInvalidRewrite) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`remote-check: could not reload hosts file ${file}; retaining last valid list: ${detail}`);
        reportedInvalidRewrite = true;
      }
    }
    return available();
  };
}

function placementConfig(hosts: Host[]): string {
  return hosts.map(({ name, slots }) => `${name} ${slots} slots`).join(', ') || 'no configured hosts';
}

/** Chooses a responding upload target without taking an execution slot. */
async function selectPlacement(
  hosts: HostProvider,
  requestedSlots: number,
  estimateMs: number | undefined,
  gate: boolean,
  memoryReservationBytes: number,
  priority: 'landing' | 'critical' | undefined,
  signal: AbortSignal,
  pollMs: number,
  giveUpIfUnanswered: boolean,
  transportFailedHosts: ReadonlySet<string>,
  onAnswered?: () => void,
): Promise<Host | null> {
  let answered = false;
  const waitStarted = performance.now();
  const wait = checkWaitRecorder();
  wait.begin(); // Host probes are admission work, including the first unanswered round.
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let waitingState = 'no responding hosts';
  let waitingConfiguration = 'no configured hosts';
  const printWaiting = () => {
    console.error(
      `remote-check: waiting for an eligible check host (${waitingState}); configured ${waitingConfiguration}`,
    );
  };
  try {
    while (true) {
      if (signal.aborted) throw new Aborted();
      const current = hosts();
      const ranked = await rankedHosts(
        current,
        signal,
        requestedSlots,
        estimateMs,
        gate,
        false,
        undefined,
        new Map(),
        new Set(),
        memoryReservationBytes,
        priority,
      );
      if (ranked.length > 0) {
        answered = true;
        onAnswered?.();
        if (gate) {
          const largest = Math.max(...ranked.map(({ gateCapacity }) => gateCapacity));
          if (largest < 1) throw new Error('remote-check: no check host can run the gate while leaving one slot free');
          if (requestedSlots > largest) {
            throw new SlotRequestTooLarge(largest, requestedSlots);
          }
        } else {
          const cap = requestedSlotCap(
            ranked,
            priority === undefined && isShortRun(requestedSlots, estimateMs, gate),
            requestedSlots,
          );
          if (requestedSlots > cap) throw new SlotRequestTooLarge(cap, requestedSlots);
        }
        const shortRun = priority === undefined && isShortRun(requestedSlots, estimateMs, gate);
        const viable = ranked.filter(({ ordinaryCapacity, gateCapacity, capacity }) =>
          gate
            ? gateCapacity >= requestedSlots
            : shortRun
              ? capacity >= requestedSlots
              : ordinaryCapacity >= requestedSlots,
        );
        if (viable.length > 0) {
          const selectionSeconds = (performance.now() - waitStarted) / 1000;
          console.error(`remote-check: upload target selection ${selectionSeconds.toFixed(3)} s`);
          const untried = viable.filter(({ host }) => !transportFailedHosts.has(host.name));
          const preferred = untried.length > 0 ? untried : viable;
          const immediatelyStartable = preferred.filter(({ freeSlots }) => freeSlots >= requestedSlots);
          const startableOrdinary = immediatelyStartable.filter(({ host }) => !host.fallback);
          if (immediatelyStartable.length > 0)
            return (startableOrdinary.length ? startableOrdinary : immediatelyStartable)[0]!.host;
          const ordinary = preferred.filter(({ host }) => !host.fallback);
          return (ordinary.length ? ordinary : preferred)[0]!.host;
        }
      } else if (!answered && giveUpIfUnanswered) {
        return null;
      }
      if (!answered && ranked.length === 0 && giveUpIfUnanswered) return null;
      waitingState = ranked.length
        ? ranked.map(({ host, freeSlots, slotLimit }) => `${host.name} ${freeSlots}/${slotLimit} free`).join(', ')
        : 'no responding hosts';
      waitingConfiguration = placementConfig(current);
      if (!heartbeat) {
        printWaiting();
        heartbeat = setInterval(printWaiting, 60_000);
      }
      wait.record();
      await sleep(pollMs, signal);
    }
  } catch (error) {
    if (signal.aborted) reportCancelledSlotWait(waitStarted);
    throw error;
  } finally {
    clearInterval(heartbeat);
    wait.stop();
  }
}

/** One probe round. Responding hosts are ranked by resource-backed free slots. */
export async function answeringHosts(hosts: Host[]): Promise<Host[]> {
  return (await rankedHosts(hosts, new AbortController().signal, 1, undefined, false)).map(({ host }) => host);
}

/** Tries every host's slots once, most resource-backed free slots first, and never waits for one. */
async function acquireOnce(
  hosts: Host[],
  requestedSlots: number,
  estimateMs: number | undefined,
  signal: AbortSignal,
  gate = false,
  memoryReservationBytes = CHECK_SLOT_MEMORY_BYTES,
  priority: 'landing' | 'critical' | undefined = undefined,
  pollMs = 5000,

  connectionId?: string,
  transferTimeoutMs = DEFAULT_TRANSFER_TIMEOUT_MS,
): Promise<Lease | null> {
  const landingWaiterId = priority !== undefined ? randomUUID() : undefined;
  const ranked = await rankedHosts(
    hosts,
    signal,
    requestedSlots,
    estimateMs,
    gate,
    false,
    undefined,
    new Map(),
    new Set(),
    memoryReservationBytes,
    priority,
    landingWaiterId,
    pollMs,
    undefined,
    true,
  );
  let slots = requestedSlots;
  if (ranked.length > 0) {
    if (gate) {
      const largestAdmissible = Math.max(...ranked.map(({ gateCapacity }) => gateCapacity));
      if (largestAdmissible < 1)
        throw new Error('remote-check: no check host can run the gate while leaving one slot free');
      if (slots > largestAdmissible) {
        slots = largestAdmissible;
        console.error(
          `remote-check: gate requested ${requestedSlots} slots; using ${slots} to leave one slot of the host free`,
        );
      }
    } else {
      const cap = requestedSlotCap(
        ranked,
        priority === undefined && isShortRun(requestedSlots, estimateMs, gate),
        requestedSlots,
      );
      if (requestedSlots > cap) throw new SlotRequestTooLarge(cap, requestedSlots);
    }
  }
  for (const entry of startableHosts(ranked, slots, gate)) {
    const { host, freeSlots, slotLimit, ordinaryCapacity, ordinaryAdmissionLimit } = entry;
    if (freeSlots < slots) continue;
    const lease = await takeSlots(
      host,
      slots,
      slotLimit,
      ordinaryCapacity,
      ordinaryAdmissionLimit,
      priority === undefined && isShortRun(slots, estimateMs, gate),
      estimateMs,
      gate,
      priority,
      undefined,
      memoryReservationBytes,
      landingWaiterId,
      signal,
      pollMs,

      connectionId,
      transferTimeoutMs,
    );
    if (lease && signal.aborted) {
      await lease.release();
      throw new Aborted();
    }
    if (lease) return lease;
  }
  return null;
}

/** Uses fallback hosts only when no ordinary host can start this non-gate run in the current probe round. */
function startableHosts(ranked: RankedHost[], slots: number, gate: boolean): RankedHost[] {
  if (gate) return ranked;
  const startable = ranked.filter(({ freeSlots }) => freeSlots >= slots);
  const ordinary = startable.filter(({ host }) => !host.fallback);
  return ordinary.length > 0 ? ordinary : startable;
}

async function acquire(
  hosts: Host[],
  requestedSlots: number,
  estimateMs: number | undefined,
  pollMs: number,
  signal: AbortSignal,
  giveUpIfUnanswered = false,
  onAnswered?: () => void,
  gate = false,
  waitRepeatMs = 60_000,
  memoryReservationBytes = CHECK_SLOT_MEMORY_BYTES,
  priority: 'landing' | 'critical' | undefined = undefined,
  hostsForRound: HostProvider = () => hosts,
  placement?: Placement,
  connectionId?: string,
  transferTimeoutMs = DEFAULT_TRANSFER_TIMEOUT_MS,
  uploadedDirectory?: string,
): Promise<Lease | null> {
  let answered = false;
  let slots = requestedSlots;
  let warnedGateReduction = false;
  let marker: SessionLease | undefined;
  let markerHost: string | undefined;
  let landingMarker: SessionLease | undefined;
  let landingMarkerHost: string | undefined;
  const landingWaiterId = priority !== undefined && !gate ? randomUUID() : undefined;
  const landingArrivalOrder = landingWaiterId
    ? String(Math.floor(performance.timeOrigin + performance.now()))
    : undefined;
  const multiWaiterId = !gate && priority === undefined && slots > 1 ? randomUUID() : undefined;
  const priorityClass = gate ? 'gate' : (priority ?? (slots > 1 ? 'multi-slot' : 'ordinary'));
  const waitStarted = performance.now();
  const wait = checkWaitRecorder();
  wait.begin();
  let acquiredHost: string | undefined;
  const skippedHosts = new Map<string, HostSkip>();
  const loggedSkipLines = new Set<string>();
  let waitingHosts: RankedHost[] = [];
  let waitingConfiguration = placementConfig(hosts);
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let reclaim = true;
  let retriedPressureLock = false;
  const printWaiting = (): void => {
    const pressureBlock = placement && skippedHosts.get(placement.name)?.pressure;
    const state = waitingHosts.length
      ? waitingHosts
          .map(
            ({ host, freeSlots, slotLimit, memoryReserved, memoryMaximum, memoryReclaimable, diskFree }) =>
              `${host.name} ${freeSlots}/${slotLimit} free, disk ${diskFree} bytes free, memory ${memoryReserved / 2 ** 30} GiB reserved + ${(slots * memoryReservationBytes) / 2 ** 30} GiB requested of ${memoryMaximum / 2 ** 30} GiB, ${memoryReclaimable / 2 ** 30} GiB reclaimable file cache`,
          )
          .join(', ')
      : pressureBlock
        ? 'no eligible hosts'
        : 'no responding hosts';
    const reasons = [...skippedHosts.values()].map(({ reason }) => reason);
    const reservationGiB = (slots * memoryReservationBytes) / 2 ** 30;
    const pinnedPlacement = placement ? `; pinned placement ${placement.name}` : '';
    const waitingFor = pressureBlock
      ? 'waiting for pressure admission'
      : 'every check slot is busy; waiting for a free one';
    console.error(
      `remote-check: ${waitingFor} (${state}); configured ${waitingConfiguration}; priority ${priorityClass}${pinnedPlacement}; reservation ${reservationGiB} GiB${reasons.length ? `; skipped ${reasons.join('; ')}` : ''}`,
    );
  };
  const announceWait = (ranked: RankedHost[]): void => {
    waitingHosts = ranked;
    if (heartbeat) return;
    printWaiting();
    heartbeat = setInterval(printWaiting, waitRepeatMs);
  };
  try {
    while (true) {
      if (marker && !marker.isActive()) {
        await marker.release();
        marker = undefined;
        markerHost = undefined;
      }
      if (landingMarker && !landingMarker.isActive()) {
        await landingMarker.release();
        landingMarker = undefined;
        landingMarkerHost = undefined;
      }
      const currentHosts = hostsForRound();
      waitingConfiguration = placementConfig(currentHosts);
      const placementStillConfigured =
        !placement ||
        currentHosts.some(
          ({ name, address, identity }) =>
            name === placement.name && address === placement.address && identity === placement.identity,
        );
      if (placement && !placementStillConfigured) {
        console.error(`remote-check: rehoming before command start from ${placement.name}; placement removed`);
        return null;
      }
      const allRanked = await rankedHosts(
        currentHosts,
        signal,
        slots,
        estimateMs,
        gate,
        slots === 1,
        multiWaiterId,
        skippedHosts,
        loggedSkipLines,
        memoryReservationBytes,
        priority,
        landingWaiterId,
        pollMs,
        placement && uploadedDirectory ? { host: placement, directory: uploadedDirectory } : undefined,
        reclaim,
      );
      reclaim = false;
      const pressureBlock = placement && skippedHosts.get(placement.name)?.pressure;
      const ranked = placement
        ? allRanked.filter(
            ({ host }) =>
              host.name === placement.name &&
              host.address === placement.address &&
              host.identity === placement.identity,
          )
        : allRanked;
      const alternatives = placement
        ? startableHosts(
            allRanked.filter(
              ({ host }) =>
                host.name !== placement.name ||
                host.address !== placement.address ||
                host.identity !== placement.identity,
            ),
            slots,
            gate,
          ).filter(({ freeSlots }) => freeSlots >= slots)
        : [];
      const rehomeBeforeCommand = (host: RankedHost, reason: string) => {
        console.error(
          `remote-check: rehoming before command start from ${placement!.name} to ${host.host.name}; ${reason}; ${host.freeSlots}/${host.slotLimit} slots free`,
        );
        return null;
      };
      const pinnedTarget = ranked[0];
      if (pressureBlock === 'state-lock' && uploadedDirectory && !marker && !landingMarker && !retriedPressureLock) {
        // The pinned host stays excluded. Use one normal poll before discarding the upload.
        retriedPressureLock = true;
      } else if (pressureBlock && alternatives.length > 0) {
        return rehomeBeforeCommand(alternatives[0]!, pressureBlocks[pressureBlock]);
      }
      if (placement && ranked.length === 0 && !pressureBlock) return null;
      if (placement && ranked.length > 0) {
        const target = pinnedTarget!;
        const shortRun = priority === undefined && isShortRun(slots, estimateMs, gate);
        if (gate ? target.gateCapacity < slots : shortRun ? target.capacity < slots : target.ordinaryCapacity < slots)
          return null;
      }
      if (multiWaiterId && markerHost && !ranked.some(({ host }) => host.name === markerHost)) {
        if (marker) await marker.release();
        marker = undefined;
        markerHost = undefined;
      }
      if (ranked.length > 0) {
        answered = true;
        onAnswered?.();
        if (gate) {
          const largestAdmissible = Math.max(...ranked.map(({ gateCapacity }) => gateCapacity));
          if (largestAdmissible < 1) {
            throw new Error('remote-check: no check host can run the gate while leaving one slot free');
          }
          if (slots > largestAdmissible) {
            slots = largestAdmissible;
            if (!warnedGateReduction) {
              console.error(
                `remote-check: gate requested ${requestedSlots} slots; using ${slots} to leave one slot of the host free`,
              );
              warnedGateReduction = true;
            }
          }
        } else {
          const cap = requestedSlotCap(
            ranked,
            priority === undefined && isShortRun(requestedSlots, estimateMs, gate),
            requestedSlots,
          );
          if (requestedSlots > cap) throw new SlotRequestTooLarge(cap, requestedSlots);
        }
      } else if (giveUpIfUnanswered && !answered) return null;
      const globallyStartable = startableHosts(ranked, slots, gate);
      const markedHost = ranked.find(({ host }) => host.name === markerHost)?.host;
      if (multiWaiterId && markerHost && markedHost?.fallback && globallyStartable.some(({ host }) => !host.fallback)) {
        if (marker) await marker.release();
        marker = undefined;
        markerHost = undefined;
      }
      const markedLandingHost = ranked.find(({ host }) => host.name === landingMarkerHost)?.host;
      if (
        landingWaiterId &&
        landingMarkerHost &&
        markedLandingHost?.fallback &&
        globallyStartable.some(({ host }) => !host.fallback)
      ) {
        if (landingMarker) await landingMarker.release();
        landingMarker = undefined;
        landingMarkerHost = undefined;
      }
      const acquisitionHosts =
        landingWaiterId && landingMarkerHost
          ? ranked.filter(({ host }) => host.name === landingMarkerHost)
          : multiWaiterId && markerHost
            ? ranked.filter(({ host }) => host.name === markerHost)
            : ranked;
      const canStart = startableHosts(acquisitionHosts, slots, gate);
      for (const entry of canStart) {
        const { host, freeSlots, slotLimit, ordinaryCapacity, ordinaryAdmissionLimit } = entry;
        if (freeSlots < slots) continue;
        const lease = await takeSlots(
          host,
          slots,
          slotLimit,
          ordinaryCapacity,
          ordinaryAdmissionLimit,
          priority === undefined && isShortRun(slots, estimateMs, gate),
          estimateMs,
          gate,
          priority,
          multiWaiterId,
          memoryReservationBytes,
          landingWaiterId,
          signal,
          pollMs,
          connectionId,
          transferTimeoutMs,
        );
        if (lease) {
          acquiredHost = host.name;
          wait.stop();
        }
        if (lease && signal.aborted) {
          reportDuration('slot wait', waitStarted, host.name);
          await lease.release();
          throw new Aborted();
        }
        if (lease) {
          if (marker) await marker.release();
          if (landingMarker) await landingMarker.release();
          return lease;
        }
      }
      if (gate && ranked.length > 0) {
        const candidates = ranked.filter(({ gateCapacity }) => gateCapacity >= slots);
        const target = candidates.find(({ host }) => host.name === markerHost) ?? candidates[0];
        if (target && target.host.name !== markerHost) {
          if (marker) await marker.release();
          marker = undefined;
          markerHost = target.host.name;
          marker = (await takeGateMarker(target.host, signal, connectionId)) ?? undefined;
        }
      }
      if (landingWaiterId && ranked.length > 0 && !gate) {
        const eligible = ranked.filter(({ ordinaryCapacity }) => ordinaryCapacity >= slots);
        const currentlyReachable = eligible.filter(
          ({ resourceSlots, ordinarySlotsUsed }) => resourceSlots + ordinarySlotsUsed >= slots,
        );
        const candidates = (currentlyReachable.length > 0 ? currentlyReachable : eligible).sort(
          (left, right) =>
            left.ordinarySlotsUsed - right.ordinarySlotsUsed ||
            right.resourceSlots - left.resourceSlots ||
            right.memoryHeadroom - left.memoryHeadroom,
        );
        const target = ranked.find(({ host }) => host.name === landingMarkerHost) ?? candidates[0];
        if (target && target.host.name !== landingMarkerHost) {
          if (landingMarker) await landingMarker.release();
          landingMarkerHost = target.host.name;
          landingMarker =
            (await takeLandingMarker(
              target.host,
              landingWaiterId,
              slots,
              landingArrivalOrder!,
              estimateMs,
              memoryReservationBytes,
              signal,
            )) ?? undefined;
        } else if (target && !landingMarker) {
          landingMarker =
            (await takeLandingMarker(
              target.host,
              landingWaiterId,
              slots,
              landingArrivalOrder!,
              estimateMs,
              memoryReservationBytes,
              signal,
            )) ?? undefined;
        }
      }
      if (multiWaiterId && ranked.length > 0) {
        const eligible = ranked.filter(({ ordinaryCapacity }) => ordinaryCapacity >= slots);
        const currentlyReachable = eligible.filter(
          ({ resourceSlots, ordinarySlotsUsed, expressSlotUsed }) =>
            resourceSlots + ordinarySlotsUsed + Number(expressSlotUsed) >= slots,
        );
        const candidates = (currentlyReachable.length > 0 ? currentlyReachable : eligible).sort(
          (left, right) =>
            left.ordinarySlotsUsed - right.ordinarySlotsUsed ||
            right.resourceSlots - left.resourceSlots ||
            right.memoryHeadroom - left.memoryHeadroom,
        );
        const target = ranked.find(({ host }) => host.name === markerHost) ?? candidates[0];
        if (target && target.host.name !== markerHost) {
          if (marker) await marker.release();
          markerHost = target.host.name;
          marker = (await takeMultiSlotMarker(target.host, multiWaiterId, slots, signal, connectionId)) ?? undefined;
        } else if (target && !marker) {
          marker = (await takeMultiSlotMarker(target.host, multiWaiterId, slots, signal, connectionId)) ?? undefined;
        }
      }
      announceWait(allRanked);
      wait.record();
      await sleep(pollMs, signal);
    }
  } catch (error) {
    if (signal.aborted && acquiredHost === undefined) reportCancelledSlotWait(waitStarted);
    throw error;
  } finally {
    clearInterval(heartbeat);
    wait.stop();
    if (marker) await marker.release();
    if (landingMarker) await landingMarker.release();
  }
}

async function finished(child: ReturnType<typeof Bun.spawn>, signal: AbortSignal): Promise<number> {
  const stop = () => child.kill('SIGTERM');
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop();
  try {
    return await child.exited;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function stopAndReap(child: ReturnType<typeof Bun.spawn>): Promise<void> {
  try {
    child.kill('SIGTERM');
  } catch {
    // It may have exited between the timeout and the signal.
  }
  if ((await within(1_000, child.exited)) === null) {
    try {
      child.kill('SIGKILL');
    } catch {
      // The process may have exited while the signal was being sent.
    }
    await child.exited;
  }
}

async function boundedTextChild(
  child: ReturnType<typeof Bun.spawn>,
  signal: AbortSignal,
  noProgressMs: number,
  host: Host,
  step: string,
  retryable = true,
): Promise<{ code: number; stdout: string; stderr: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  let expire!: () => void;
  const timedOut = new Promise<void>((resolve) => {
    expire = resolve;
  });
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      expired = true;
      expire();
    }, noProgressMs);
  };
  // Both pipes report progress, but only stdout carries the remote protocol.
  const read = async (stream: typeof child.stdout): Promise<string> => {
    if (!(stream instanceof ReadableStream)) return '';
    let output = '';
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      output += decoder.decode(value, { stream: true });
      arm();
    }
    return output + decoder.decode();
  };
  arm();
  const completion = Promise.all([finished(child, signal), read(child.stdout), read(child.stderr)]).then(
    ([code, stdout, stderr]) => ({ code, stdout, stderr }),
  );
  try {
    const result = await Promise.race([completion, timedOut.then(() => null)]);
    if (result === null) {
      await stopAndReap(child);
      await completion;
      if (signal.aborted) throw new Aborted();
      throw new RemoteTransportError(host.name, step, REMOTE_TRANSPORT_FAILURE, retryable);
    }
    return result;
  } finally {
    clearTimeout(timer);
    if (expired && !child.killed) await stopAndReap(child);
  }
}

async function boundedSsh(
  host: Host,
  connectionId: string,
  script: string,
  step: string,
  timeoutMs: number,
): Promise<{ code: number; output: string; stdout: string; stderr: string }> {
  const { code, cleanup, reply, readError } = await captureSshReply(
    [sshExecutable(), ...sshOptions(host, connectionId), host.address, script],
    timeoutMs,
  );
  if (!cleanup.terminal)
    throw new RemoteTransportError(host.name, step, REMOTE_TRANSPORT_FAILURE, false, cleanup.reason);
  if (code === null) throw new RemoteTransportError(host.name, step, REMOTE_TRANSPORT_FAILURE);
  if (!reply) {
    const detail = `${readError ?? 'SSH output timed out'} (exit ${code})`;
    throw new RemoteTransportError(host.name, step, REMOTE_TRANSPORT_FAILURE, false, detail);
  }
  return { code, ...reply, output: reply.stdout + reply.stderr };
}

/** Verifies a selected host's own master before any upload or run work uses it. */
async function probeControl(host: Host, _initialId: string, timeoutMs: number): Promise<string> {
  const store = sshControlContext.getStore();
  const directory = boundSshDirectory();
  try {
    const lease = await acquireHostControl(host, directory, timeoutMs);
    store?.leases.push(lease);
    return host.name;
  } catch (error) {
    const code = error instanceof RemoteTransportError ? error.code : REMOTE_TRANSPORT_FAILURE;
    const detail = (error instanceof Error ? error.message : String(error)).replace(/^remote-check: /, '');
    throw new RemoteTransportError(host.name, 'control probe', code, false, detail);
  }
}

type FinishedRsync = { code: number; bytesSent?: number; vanishedFiles: number };

function rsyncProgressBytes(line: string): number | undefined {
  const match = line.match(
    /^\s*((?:\d+|\d{1,3}(?:,\d{3})+))B?\s+(100|[1-9]?\d)%(?:\s+(?:(?:\d+(?:\.\d+)?|--\.-)\s*[kKMGT]?B\/s\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s+\(xfr#\d+,\s+(?:to-chk|ir-chk)=\d+\/\d+\))?))?\s*$/,
  );
  if (!match) return undefined;
  const bytes = Number(match[1]!.replaceAll(',', ''));
  return Number.isSafeInteger(bytes) ? bytes : undefined;
}

async function finishedRsync(
  child: ReturnType<typeof Bun.spawn>,
  signal: AbortSignal,
  host: Host,
  step: string,
  noProgressMs: number,
  retryable = true,
): Promise<FinishedRsync> {
  let progressHighWater = 0;
  let lastObservedBytes: number | undefined;
  let progressPartial = '';
  let progressLineOverflow = false;
  let diagnosticPartial = '';
  let diagnosticLineOverflow = false;
  let diagnosticMarkerTail = '';
  let diagnosticLineVanished = false;
  let vanishedFiles = 0;
  let bytesSent: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expire!: () => void;
  let timeoutExpired = false;
  const timeoutSignal = new Promise<void>((resolve) => {
    expire = () => {
      timeoutExpired = true;
      resolve();
    };
  });
  const arm = () => {
    clearTimeout(timer);
    if (!timeoutExpired) timer = setTimeout(expire, noProgressMs);
  };
  const finishProgressLine = () => {
    if (!progressLineOverflow) {
      const amount = rsyncProgressBytes(progressPartial);
      if (amount !== undefined) {
        lastObservedBytes = amount;
        if (amount > progressHighWater) {
          progressHighWater = amount;
          arm();
        }
      }
    }
    progressPartial = '';
    progressLineOverflow = false;
  };
  const observeProgress = (text: string, final = false) => {
    let start = 0;
    for (let index = 0; index < text.length; index += 1) {
      if (text[index] !== '\r' && text[index] !== '\n') continue;
      const segment = text.slice(start, index);
      if (!progressLineOverflow) {
        if (progressPartial.length + segment.length > 1024) progressLineOverflow = true;
        else progressPartial += segment;
      }
      finishProgressLine();
      start = index + 1;
    }
    const segment = text.slice(start);
    if (!progressLineOverflow) {
      if (progressPartial.length + segment.length > 1024) progressLineOverflow = true;
      else progressPartial += segment;
    }
    if (final && (progressPartial.length > 0 || progressLineOverflow)) finishProgressLine();
  };

  const finishDiagnosticLine = () => {
    if (diagnosticLineVanished) vanishedFiles += 1;
    if (bytesSent === undefined && !diagnosticLineOverflow) {
      const match = diagnosticPartial.match(/^sent\s+([\d,]+)\s+bytes\b/);
      if (match) {
        const amount = Number(match[1]!.replaceAll(',', ''));
        if (Number.isSafeInteger(amount)) bytesSent = amount;
      }
    }
    diagnosticPartial = '';
    diagnosticLineOverflow = false;
    diagnosticMarkerTail = '';
    diagnosticLineVanished = false;
  };
  const observeDiagnostics = (text: string, final = false) => {
    const marker = 'file has vanished';
    const append = (segment: string) => {
      if (!diagnosticLineOverflow) {
        if (diagnosticPartial.length + segment.length > 4096) diagnosticLineOverflow = true;
        else diagnosticPartial += segment;
      }
      if ((diagnosticMarkerTail + segment).includes(marker)) diagnosticLineVanished = true;
      diagnosticMarkerTail = (diagnosticMarkerTail + segment).slice(-(marker.length - 1));
    };
    let start = 0;
    for (let index = 0; index < text.length; index += 1) {
      if (text[index] !== '\r' && text[index] !== '\n') continue;
      append(text.slice(start, index));
      finishDiagnosticLine();
      start = index + 1;
    }
    const segment = text.slice(start);
    append(segment);
    if (final && (diagnosticPartial.length > 0 || diagnosticLineOverflow || diagnosticLineVanished))
      finishDiagnosticLine();
  };

  const forward = async (
    stream: typeof child.stdout,
    destination: NodeJS.WriteStream,
    observe: (text: string, final?: boolean) => void,
  ): Promise<void> => {
    if (!(stream instanceof ReadableStream)) return;
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    const write = async (value: Uint8Array) => {
      if (destination.write(value)) return;
      await new Promise<void>((resolve) => {
        const drained = () => {
          destination.removeListener('drain', drained);
          resolve();
        };
        destination.once('drain', drained);
        void child.exited.then(() => {
          destination.removeListener('drain', drained);
          resolve();
        });
      });
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      observe(decoder.decode(value, { stream: true }));
      await write(value);
    }
    observe(decoder.decode(), true);
  };

  let abort!: () => void;
  const aborted = new Promise<void>((resolve) => {
    abort = resolve;
  });
  signal.addEventListener('abort', abort, { once: true });
  arm();
  const completion = Promise.all([
    child.exited,
    forward(child.stdout, process.stdout, observeProgress),
    forward(child.stderr, process.stderr, observeDiagnostics),
  ]).then(([code]) => ({ code, ...(bytesSent === undefined ? {} : { bytesSent }), vanishedFiles }));
  try {
    if (signal.aborted) abort();
    const outcome = await Promise.race([
      completion.then((result) => ({ kind: 'completed' as const, result })),
      timeoutSignal.then(() => ({ kind: 'timeout' as const })),
      aborted.then(() => ({ kind: 'aborted' as const })),
    ]);
    if (outcome.kind === 'completed') {
      if (signal.aborted) throw new Aborted();
      return outcome.result;
    }
    {
      await stopAndReap(child);
      await completion;
      if (signal.aborted || outcome.kind === 'aborted') throw new Aborted();
      throw new RemoteTransportError(
        host.name,
        step,
        REMOTE_TRANSPORT_FAILURE,
        retryable,
        `no-progress watchdog stopped and reaped the original local rsync child after ${noProgressMs} ms without increasing transfer bytes (last observed byte count: ${lastObservedBytes ?? 'none'})`,
      );
    }
  } catch (error) {
    if (signal.aborted) {
      await stopAndReap(child);
      await completion.catch(() => undefined);
      throw new Aborted();
    }
    if (child.exitCode === null) {
      await stopAndReap(child);
      await completion.catch(() => undefined);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

function reportVanishedFiles(direction: 'to' | 'from', host: string, count: number): void {
  console.error(`remote-check: rsync ${direction} ${host}: ${count} files vanished during transfer`);
}

function reportDuration(phase: string, started: number, host: string, bytesSent?: number, detail?: string): void {
  const bytes = bytesSent === undefined ? '' : `, ${bytesSent} bytes sent`;
  const extra = detail ? `, ${detail}` : '';
  console.error(
    `remote-check: ${phase} ${((performance.now() - started) / 1000).toFixed(3)} s on ${host}${bytes}${extra}`,
  );
}

function parseCheckGitPhaseTimings(
  output: string,
): { sharedStoreLockFetchSeconds: number; checkoutSeconds: number } | null {
  const phases = new Map<'shared-store lock/fetch' | 'checkout', number>();
  for (const line of output.slice(-4096).split(/\r?\n/)) {
    const match = /^REMOTE_CHECK_PHASE\t(shared-store lock\/fetch|checkout)\t(\d+)$/.exec(line);
    if (!match) continue;
    const phase = match[1] as 'shared-store lock/fetch' | 'checkout';
    const nanoseconds = Number(match[2]);
    if (phases.has(phase) || !Number.isSafeInteger(nanoseconds) || nanoseconds < 0) return null;
    phases.set(phase, nanoseconds / 1e9);
  }
  const sharedStoreLockFetchSeconds = phases.get('shared-store lock/fetch');
  const checkoutSeconds = phases.get('checkout');
  if (sharedStoreLockFetchSeconds === undefined || checkoutSeconds === undefined) return null;
  return { sharedStoreLockFetchSeconds, checkoutSeconds };
}

function reportObservedDuration(phase: string, seconds: number, host: string): void {
  console.error(`remote-check: ${phase} ${seconds.toFixed(3)} s on ${host}`);
}

function reportCancelledSlotWait(started: number): void {
  console.error(
    `remote-check: slot wait ${((performance.now() - started) / 1000).toFixed(3)} s (cancelled before a slot was acquired)`,
  );
}

async function baseState(
  host: Host,
  connectionId: string,
  timeoutMs: number,
): Promise<{ base: string | null; zstd: boolean }> {
  const { code, output } = await boundedSsh(host, connectionId, baseStateScript(), 'base lookup', timeoutMs);
  if (code !== 0) throw new RemoteTransportError(host.name, 'base lookup', code);
  const base = output.match(/^BASE (.+)$/m)?.[1];
  const age = output.match(/^AGE (.+)$/m)?.[1];
  const zstd = output.match(/^ZSTD ([01])$/m)?.[1];
  if (
    base === undefined ||
    age === undefined ||
    zstd === undefined ||
    (base !== '-' && !base.startsWith(`${ROOT}/bases/`))
  ) {
    throw new Error(`remote-check: invalid base state from ${host.name}`);
  }
  return { base: base === '-' ? null : base, zstd: zstd === '1' };
}

function assertReturnPath(path: string): void {
  if (
    path === '' ||
    Buffer.byteLength(path) > 1024 ||
    path.startsWith('/') ||
    /^[A-Za-z]:/.test(path) ||
    path.split('/').some((part) => part === '' || part === '.' || part === '..') ||
    /[\0\r\n]/.test(path)
  ) {
    throw new Error(`return path must stay inside the workspace: ${path}`);
  }
}

/** Validate the whole return set; copy mode lists only admitted files and empty directory leaves. */
export function returnsProbe(directory: string, paths: string[], inventory = false): string {
  if (paths.length > CHECK_ARTIFACTS_MAX_FILES) throw new Error('remote-check: too many return paths');
  for (const path of paths) assertReturnPath(path);
  return `# REMOTE_CHECK_RETURNS
${paths.map((path) => `# PATH ${path}`).join('\n')}
python3 - ${quote(directory)} ${quote(JSON.stringify(paths))} ${inventory ? '1' : '0'} <<'REMOTE_CHECK_RETURNS_PY'
import json, os, stat, sys
import base64, hashlib, subprocess

root = os.path.abspath(sys.argv[1])
paths = json.loads(sys.argv[2])
inventory = sys.argv[3] == '1'
max_files = ${CHECK_ARTIFACTS_MAX_FILES}
max_bytes = ${CHECK_ARTIFACTS_MAX_BYTES}
entries = {}
total = 0
examined = 0
failed = False

class Oversize(Exception):
    pass

def validate(path):
    if (len(path.encode('utf-8')) > 1024 or any(c in path for c in '\\0\\r\\n')
            or any(part in ('', '.', '..') for part in path.split('/'))):
        raise ValueError('unsafe path')

def visit(full, path, info, selected):
    global total, examined
    validate(path)
    examined += 1
    # Bounded leaves with 1024-byte paths can require at most this many ancestor entries.
    # Empty directory fanout consumes the same finite traversal budget.
    if examined > max_files * 1024:
        raise Oversize()
    if stat.S_ISDIR(info.st_mode):
        empty = True
        with os.scandir(full) as children:
            for child in children:
                empty = False
                visit(child.path, path + '/' + child.name, child.stat(follow_symlinks=False), selected)
        if not empty:
            return
        size = 0
        kind = 'directory'
        digest = hashlib.sha256(b'directory\\0').hexdigest()
        # Empty directory leaves are first-class manifest members, matching local source inventory.
    elif stat.S_ISREG(info.st_mode):
        size = info.st_size
        if info.st_nlink != 1:
            raise ValueError('hard-linked return')
        if size > max_bytes or total + size > max_bytes:
            raise Oversize()
        kind = 'file'
        value = hashlib.sha256()
        descriptor = os.open(full, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(descriptor, 'rb') as source:
            opened = os.fstat(source.fileno())
            if (opened.st_dev, opened.st_ino, opened.st_size, opened.st_nlink) != (info.st_dev, info.st_ino, info.st_size, 1):
                raise ValueError('returned file identity changed')
            for block in iter(lambda: source.read(1024 * 1024), b''):
                value.update(block)
        digest = value.hexdigest()
    else:
        raise ValueError('symlink or special file')
    if path not in entries:
        entries[path] = {'path': path, 'size': size, 'sha256': digest, 'kind': kind}
        total += size
        if len(entries) > max_files or total > max_bytes:
            raise Oversize()
    selected.append(path)

for path in paths:
    selected = []
    try:
        if os.path.realpath(root) != root or not stat.S_ISDIR(os.lstat(root).st_mode):
            raise ValueError('unsafe workspace')
        full = root
        for part in path.split('/'):
            full = os.path.join(full, part)
            info = os.lstat(full)
            if stat.S_ISLNK(info.st_mode):
                raise ValueError('symlink in return path')
        # A missing declaration is distinct from an entry disappearing during inventory.
    except FileNotFoundError:
        print('ABSENT ' + path)
        continue
    except (OSError, ValueError):
        print('UNSAFE ' + path)
        failed = True
        break
    try:
        visit(full, path, info, selected)
    except Oversize:
        print('OVERSIZE ' + path + ' ' + str(len(entries)) + ' ' + str(total))
        print('OVERSIZE_RETURN_SET')
        failed = True
        break
    except (OSError, ValueError):
        print('UNSAFE ' + path)
        failed = True
        break
    else:
        for present in selected if inventory else [path]:
            print('PRESENT ' + present)
if inventory and not failed:
    manifest = json.dumps(sorted(entries.values(), key=lambda item: item['path']), separators=(',', ':'), ensure_ascii=False).encode()
    print('MANIFEST ' + base64.b64encode(manifest).decode())
    try:
        version = subprocess.run(['rsync', '--version'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5)
        zstd = version.returncode == 0 and b'zstd' in version.stdout.lower()
    except (OSError, subprocess.TimeoutExpired):
        zstd = False
    print('ZSTD ' + ('1' if zstd else '0'))
REMOTE_CHECK_RETURNS_PY`;
}

/** Copies declared outputs back in one rsync. Missing paths log one stderr line and are left out of that rsync. */
async function copyReturns(
  host: Host,
  directory: string,
  connectionId: string,
  options: Pick<RemoteCheck, 'workspace' | 'returns' | 'transferTimeoutMs'>,
  signal: AbortSignal,
  terminal?: OutputTreeBinding & { exitCode: number },
): Promise<RemoteReturnManifest> {
  const paths = options.returns ?? [];
  if (paths.length === 0) return { schema: 1, status: 'empty', entries: [], missing: [], failures: [] };
  for (const path of paths) assertReturnPath(path);
  const probe = Bun.spawn(
    [sshExecutable(), ...sshOptions(host, connectionId), host.address, returnsProbe(directory, paths, true)],
    { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  );
  const transferLimit = transferTimeout(options);
  const { code: probed, stdout } = await boundedTextChild(probe, signal, transferLimit, host, 'returns probe', false);
  if (signal.aborted) throw new Aborted();
  if (probed !== 0) throw new RemoteTransportError(host.name, 'returns probe', probed, false);
  const present: string[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  let manifest: RemoteReturnedArtifact[] | undefined;
  let remoteZstd = false;
  for (const line of stdout.split('\n')) {
    if (/^(UNSAFE |OVERSIZE |OVERSIZE_RETURN_SET$)/.test(line)) {
      throw new Error(`remote-check: refused returned output from ${host.name}: ${line}`);
    }
    const found = line.match(/^PRESENT (.*)$/);
    const missingMatch = line.match(/^ABSENT (.*)$/);
    const manifestLine = line.match(/^MANIFEST ([A-Za-z0-9+/=]+)$/);
    if (found) {
      const file = found[1]!;
      assertReturnPath(file);
      const declarations = paths.filter((path) => file === path || file.startsWith(`${path}/`));
      if (declarations.length === 0) throw new Error(`remote-check: undeclared returned output from ${host.name}`);
      for (const path of declarations) seen.add(path);
      if (!present.includes(file)) present.push(file);
      if (present.length > CHECK_ARTIFACTS_MAX_FILES) throw new Error('remote-check: too many returned files');
    } else if (missingMatch) {
      if (!paths.includes(missingMatch[1]!))
        throw new Error(`remote-check: undeclared missing output from ${host.name}`);
      seen.add(missingMatch[1]!);
      missing.push(missingMatch[1]!);
      console.error(`remote-check: ${missingMatch[1]} is not on ${host.name}, skipping`);
    } else if (manifestLine) {
      if (manifest) throw new Error(`remote-check: duplicate returns manifest from ${host.name}`);
      if (manifestLine[1]!.length > 4 * Math.ceil((256 * 1024) / 3))
        throw new Error('remote-check: returns manifest exceeds its encoded bound');
      const bytes = Buffer.from(manifestLine[1]!, 'base64');
      if (bytes.byteLength > 256 * 1024) throw new Error('remote-check: returns manifest exceeds its bound');
      const parsed: unknown = JSON.parse(bytes.toString('utf8'));
      if (!Array.isArray(parsed) || parsed.length > CHECK_ARTIFACTS_MAX_FILES)
        throw new Error(`remote-check: invalid returns manifest from ${host.name}`);
      manifest = parsed.map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry))
          throw new Error(`remote-check: invalid returns manifest entry from ${host.name}`);
        const item = entry as Record<string, unknown>;
        if (
          Object.keys(item).sort().join(',') !== 'kind,path,sha256,size' ||
          typeof item.path !== 'string' ||
          !/^[a-f0-9]{64}$/.test(String(item.sha256)) ||
          !Number.isSafeInteger(item.size) ||
          (item.size as number) < 0 ||
          (item.size as number) > CHECK_ARTIFACTS_MAX_BYTES ||
          (item.kind !== 'file' && item.kind !== 'directory')
        )
          throw new Error(`remote-check: invalid returns manifest entry from ${host.name}`);
        assertReturnPath(item.path);
        return { path: item.path, size: item.size as number, sha256: item.sha256 as string, kind: item.kind };
      });
    } else if (/^ZSTD [01]$/.test(line)) {
      remoteZstd = line === 'ZSTD 1';
    } else if (line !== '') {
      throw new Error(`remote-check: invalid returns probe from ${host.name}`);
    }
  }
  for (const path of paths) {
    if (!seen.has(path)) throw new Error(`remote-check: returns probe omitted declared output on ${host.name}`);
  }
  if (!manifest) throw new Error(`remote-check: returns probe omitted its manifest from ${host.name}`);
  if (manifest.reduce((total, entry) => total + entry.size, 0) > CHECK_ARTIFACTS_MAX_BYTES)
    throw new Error('remote-check: aggregate returned bytes exceed the bound');
  if (
    manifest.some((entry) => entry.path === KERNEL_CLIENT_OUTPUT.transport && entry.size > OUTPUT_TREE_TRANSPORT_BYTES)
  )
    throw new Error('remote-check: named output transport exceeds its encoded bound');
  if (new Set(manifest.map(({ path }) => path)).size !== manifest.length)
    throw new Error(`remote-check: duplicate returned manifest path from ${host.name}`);
  if (JSON.stringify([...present].sort()) !== JSON.stringify(manifest.map(({ path }) => path).sort()))
    throw new Error(`remote-check: returns manifest does not match present paths from ${host.name}`);
  if (present.length === 0 && hasOutputTreeReturn(paths) && terminal?.exitCode === 0)
    throw new Error('remote-check: successful command omitted the declared output tree bundle');
  if (present.length === 0)
    return {
      schema: 1,
      status: missing.length ? 'missing' : 'complete',
      entries: manifest,
      missing,
      failures: [],
    };
  for (const path of present) {
    const destination = safeOutputTreePath(options.workspace, path, true);
    if (existsSync(destination)) {
      const info = lstatSync(destination);
      if (info.isFile() && info.nlink !== 1) throw new Error('remote-check: hard-linked return destination');
    }
  }
  const compression = rsyncCompressionArguments(remoteZstd, localRsyncSupportsZstd());
  console.error(
    `remote-check: returned outputs use ${compression.includes('--compress-choice=zstd') ? 'zstd' : 'default'} rsync compression on ${host.name}`,
  );
  const started = performance.now();
  let synced = 0;
  let vanishedFiles = 0;
  let firstFailure: RemoteTransportError | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) throw new Aborted();
    const sync = Bun.spawn(
      [
        'rsync',
        '-rpt',
        ...compression,
        '--dirs',
        '--no-links',
        '--info=progress2',
        '--mkpath',
        '--from0',
        '--files-from=-',
        '-e',
        rshOptions(host, connectionId),
        `${host.address}:${directory}/`,
        `${resolve(options.workspace)}/`,
      ],
      { stdin: new Blob([`${present.join('\0')}\0`]), stdout: 'pipe', stderr: 'pipe' },
    );
    try {
      ({ code: synced, vanishedFiles } = await finishedRsync(sync, signal, host, 'returns copy', transferLimit, false));
      if (synced !== 0 && synced !== 24) throw new RemoteTransportError(host.name, 'returns copy', synced, false);
      break;
    } catch (error) {
      if (signal.aborted) throw new Aborted();
      if (!(error instanceof RemoteTransportError) || error.step !== 'returns copy' || attempt !== 0) {
        if (firstFailure && error instanceof RemoteTransportError && error.step === 'returns copy') {
          const transferDiagnostic = (failure: RemoteTransportError) => {
            const detail = failure.message.includes('; ')
              ? failure.message.slice(failure.message.indexOf('; ') + 2, failure.message.indexOf('; ') + 162)
              : '';
            return detail ? `transport ${failure.code}: ${detail}` : `rsync exit ${failure.code}`;
          };
          throw new RemoteTransportError(
            host.name,
            'returns copy',
            error.code,
            false,
            `same-run retry failed; first attempt: ${transferDiagnostic(firstFailure)}; retry: ${transferDiagnostic(error)}`,
          );
        }
        throw error;
      }
      firstFailure = error;
      console.error(`remote-check: retrying returned outputs from ${host.name} for the same physical run`);
    }
  }
  reportDuration('rsync back', started, host.name);
  if (signal.aborted) throw new Aborted();
  if (synced === 24) reportVanishedFiles('from', host.name, vanishedFiles);
  const result: RemoteReturnManifest = {
    schema: 1,
    status: missing.length ? 'missing' : 'complete',
    entries: manifest,
    missing,
    failures: [],
  };
  let candidates: ReturnType<typeof outputTreeTransportCandidates>;
  try {
    candidates = outputTreeTransportCandidates(options.workspace, result, paths);
  } catch (error) {
    if (terminal && terminal.exitCode !== 0) return { ...result, status: 'failed', failures: [String(error)] };
    throw error;
  }
  for (const item of manifest) {
    const destination = resolve(options.workspace, item.path);
    safeOutputTreePath(options.workspace, item.path);
    if (item.kind === 'directory') {
      if (!existsSync(destination)) mkdirSync(destination, { recursive: true, mode: 0o700 });
      const stats = lstatSync(destination);
      if (stats.isSymbolicLink() || !stats.isDirectory())
        throw new Error(`remote-check: returned empty directory differs from its manifest: ${item.path}`);
      for (const child of readdirSync(destination)) rmSync(join(destination, child), { recursive: true, force: true });
      if (readdirSync(destination).length !== 0 || item.sha256 !== EMPTY_DIRECTORY_DIGEST)
        throw new Error(`remote-check: returned empty directory differs from its manifest: ${item.path}`);
    } else {
      const stats = lstatSync(destination);
      if (stats.isSymbolicLink() || (stats.isFile() && stats.nlink !== 1))
        throw new Error(`remote-check: returned output became a link: ${item.path}`);
      if (!stats.isFile() || stats.size !== item.size)
        throw new Error(`remote-check: returned file differs from its manifest: ${item.path}`);
      const digest = createHash('sha256')
        .update(readOutputTreeFile(options.workspace, item.path, item.size))
        .digest('hex');
      if (digest !== item.sha256) throw new Error(`remote-check: returned file digest mismatch: ${item.path}`);
    }
  }
  const treeReturn = hasOutputTreeReturn(paths) || candidates.length > 0;
  if (terminal && treeReturn) {
    if ((await currentCheckSourceManifest(options.workspace, paths)).sourceSha256 !== terminal.sourceSha256)
      throw new Error('remote-check: source changed before output tree receiving');
    receiveOutputTrees(options.workspace, options.workspace, result, terminal, paths);
  } else if (!terminal && treeReturn) throw new Error('remote-check: tree return lacks physical source custody');
  return result;
}

type PreparedRun = {
  host: Host;
  id: string;
  directory: string;
  connectionId: string;
  gitManifestRelativePath?: string;
  gitManifestSha256?: string;
  expectedSourceSha256?: string;
};

type CheckGitTransfer = { stage?: { directory: string; manifest: string } };

function retainCheckGit(options: Pick<RemoteCheck, 'expectedSourceManifest' | 'releaseSourcePublication'>): boolean {
  return options.expectedSourceManifest !== undefined && options.releaseSourcePublication !== true;
}

/** One publication survives host retries and is deleted only after the logical check finishes. */
export async function withCheckGitTransfer<T>(
  options: Pick<RemoteCheck, 'workspace' | 'expectedSourceManifest' | 'releaseSourcePublication'>,
  operation: (transfer: CheckGitTransfer) => Promise<T>,
): Promise<T> {
  const transfer: CheckGitTransfer = {};
  try {
    return await operation(transfer);
  } finally {
    if (transfer.stage) {
      const stage = transfer.stage;
      // Result/settlement delivery does not wait on GitHub cleanup. Frozen callers retain controller custody.
      void import('./check-git.ts')
        .then(async ({ releaseCheckGit, sweepCheckGit }) => {
          const snapshot = JSON.parse(readFileSync(stage.manifest, 'utf8')) as Partial<CheckGitPublication>;
          if (!snapshot.remote) return;
          if (!retainCheckGit(options)) await releaseCheckGit(options.workspace, stage.manifest);
          await sweepCheckGit(options.workspace);
        })
        .catch(() => {})
        .finally(() => {
          try {
            rmSync(stage.directory, { recursive: true, force: true });
          } catch {
            /* Best effort staging cleanup. */
          }
        });
    }
  }
}

/** Git supplies the staged tree; retain working edits, untracked inputs, permission deltas, and tracked deletions. */
export function gitWorkspaceOverlay(
  workspace: string,
  files: string[],
  frozen?: Pick<ExpectedSourceManifest, 'entries' | 'indexTree'>,
): { files: string[]; removed: string[] } {
  const list = (args: string[]) => {
    const result = Bun.spawnSync(['git', ...args], { cwd: workspace, stdout: 'pipe', stderr: 'pipe' });
    if (result.exitCode !== 0) throw new Error('remote-check: cannot list Git workspace overlay');
    return result.stdout.toString().split('\0').filter(Boolean);
  };
  const tracked = new Set(list(['ls-files', '-z']));
  const modified = new Set(list(['diff', '--name-only', '-z']));
  const wanted = new Set(files);
  const permissionChanged = new Set<string>();
  if (frozen) {
    const frozenModes = new Map<string, number>();
    for (const entry of frozen.entries)
      if (entry.kind === 'file' && wanted.has(entry.path)) frozenModes.set(entry.path, entry.mode);
    if (frozenModes.size > 0) {
      for (const entry of list(['ls-tree', '-r', '-z', '--full-tree', frozen.indexTree])) {
        const separator = entry.indexOf('\t');
        const mode = entry.slice(0, entry.indexOf(' '));
        if (separator < 0 || (mode !== '100644' && mode !== '100755')) continue;
        const path = entry.slice(separator + 1);
        const frozenMode = frozenModes.get(path);
        const checkoutMode = mode === '100755' ? 0o755 : 0o644;
        if (frozenMode !== undefined && frozenMode !== checkoutMode) permissionChanged.add(path);
      }
    }
  }
  return {
    files: files.filter((file) => !tracked.has(file) || modified.has(file) || permissionChanged.has(file)),
    removed: [...tracked].filter((file) => !wanted.has(file)),
  };
}

/** Transfers the workspace before admission so upload work never owns execution capacity. */
async function uploadRun(
  host: Host,
  connectionId: string,
  id: string,
  options: RemoteCheck,
  files: string[],
  signal: AbortSignal,
  transfer: CheckGitTransfer,
): Promise<PreparedRun> {
  const directory = `${ROOT}/runs/${id}`;
  const transferLimit = transferTimeout(options);
  if (hasOutputTreeReturn(options.returns ?? []))
    files = files.filter(
      (path) =>
        !outputTreeInputExclusions(options.returns ?? []).some(
          (excluded) => path === excluded || path.startsWith(`${excluded}/`),
        ),
    );
  validateCandidateUploadPaths(files);
  if ((options.expectedSourceSha256 === undefined) !== (options.expectedSourceManifest === undefined))
    throw new Error('remote-check: generic source evidence requires both its fingerprint and manifest');
  if (options.expectedSourceManifest)
    validateExpectedSourceManifest(options.expectedSourceManifest, options.expectedSourceSha256);
  const sshTimeout = sshCommandTimeout(options);
  const base = await baseState(host, connectionId, sshTimeout);
  if (signal.aborted) throw new Aborted();
  let localGitStage: string | undefined;
  let sourceManifestFile: string | undefined;
  let gitManifestRelativePath: string | undefined;
  let gitManifestSha256: string | undefined;
  try {
    let uploadFiles = [...files];
    let fetchedGit = false;
    let fetchedPublished = false;
    let rejectedIdentity = false;
    if (options.expectedSourceManifest) {
      const manifestBytes = Buffer.from(`${JSON.stringify(options.expectedSourceManifest)}\n`);
      const temporaryRoot = join(resolve(options.workspace), '.temp', 'check-host');
      mkdirSync(temporaryRoot, { recursive: true, mode: 0o700 });
      const directoryStat = lstatSync(temporaryRoot);
      if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory())
        throw new Error('remote-check: source manifest staging path is unsafe');
      sourceManifestFile = join(temporaryRoot, `source-manifest-${id}.json`);
      writeFileSync(sourceManifestFile, manifestBytes, { mode: 0o600, flag: 'wx' });
      uploadFiles.push(relative(resolve(options.workspace), sourceManifestFile));
    }
    if (commandUsesBun(options.command)) {
      const localTemp = join(resolve(options.workspace), '.temp');
      mkdirSync(localTemp, { recursive: true, mode: 0o700 });
      if (!lstatSync(localTemp).isDirectory())
        throw new Error('remote-check: local Git staging directory is unavailable');
      const gitStageStarted = performance.now();
      const {
        candidateSupportsAdditionalShallowCommits,
        stageCheckGit,
        fetchCheckGitScript,
        CHECK_GIT_FETCH_FAILED_BEFORE_PUBLICATION,
        CHECK_GIT_RUN_IDENTITY_IN_USE_EXIT,
      } = await import('./check-git.ts');
      const staging = {
        reuseCache: options.reuseGitSnapshotCache !== false,
        allowAdditionalShallowCommits: candidateSupportsAdditionalShallowCommits(options.workspace),
      };
      if (!transfer.stage) {
        const directory = mkdtempSync(join(localTemp, `remote-check-git-${id}-`));
        try {
          const publication =
            options.publishGitSnapshot === true
              ? {
                  ref: `refs/checks/${randomUUID()}`,
                  retain: retainCheckGit(options),
                  deadlineMs:
                    Date.now() +
                    configuredTimeout(
                      options.preparationTimeoutMs,
                      'REMOTE_CHECK_PREPARATION_TIMEOUT_MS',
                      DEFAULT_PREPARATION_TIMEOUT_MS,
                    ),
                }
              : undefined;
          const manifest = await stageCheckGit(options.workspace, directory, publication, staging);
          transfer.stage = { directory, manifest };
        } catch (error) {
          rmSync(directory, { recursive: true, force: true });
          throw error;
        }
      }
      reportDuration('Git snapshot staging', gitStageStarted, host.name);
      let manifestPath = transfer.stage.manifest;
      const publication = JSON.parse(readFileSync(manifestPath, 'utf8')) as Partial<CheckGitPublication>;
      if (publication.remote) {
        const fetchStarted = performance.now();
        try {
          const result = await boundedSsh(
            host,
            connectionId,
            fetchCheckGitScript(publication as CheckGitPublication, directory, `${ROOT}/check-git.git`),
            'GitHub fetch',
            sshTimeout,
          );
          if (result.code === CHECK_GIT_RUN_IDENTITY_IN_USE_EXIT) {
            rejectedIdentity = true;
            throw new Error('remote-check: run identity is active or already published');
          }
          if (result.code !== 0) {
            if (!result.output.includes(CHECK_GIT_FETCH_FAILED_BEFORE_PUBLICATION))
              throw new RemoteTransportError(
                host.name,
                'GitHub fetch',
                result.code,
                true,
                sshExitDetail(host, result.code, result.stderr),
              );
            throw new Error('check-git: host fetch failed');
          }
          fetchedPublished = true;
          const gitPhases = parseCheckGitPhaseTimings(result.output);
          if (gitPhases) {
            reportObservedDuration('shared-store lock/fetch', gitPhases.sharedStoreLockFetchSeconds, host.name);
            reportObservedDuration('checkout', gitPhases.checkoutSeconds, host.name);
          } else console.error(`remote-check: GitHub fetch phase details unavailable on ${host.name}`);
          const overlay = gitWorkspaceOverlay(options.workspace, files, options.expectedSourceManifest);
          if (overlay.removed.length) {
            const deleted = await boundedSsh(
              host,
              connectionId,
              `rm -f -- ${overlay.removed.map((file) => quote(`${directory}/${file}`)).join(' ')}`,
              'Git workspace deletions',
              sshTimeout,
            );
            if (deleted.code !== 0) throw new Error('check-git: host workspace deletion failed');
          }
          const originals = new Set(files);
          uploadFiles = [...overlay.files, ...uploadFiles.filter((file) => !originals.has(file))];
          fetchedGit = true;
          console.error(`remote-check: fetched native Git snapshot on ${host.name}`);
        } catch (error) {
          if (signal.aborted) throw new Aborted();
          if (rejectedIdentity || (error instanceof RemoteTransportError && !fetchedPublished)) throw error;
          console.error(`remote-check: GitHub fetch unavailable on ${host.name}; using full snapshot upload`);
          if (fetchedPublished) {
            try {
              const cleared = await boundedSsh(
                host,
                connectionId,
                `rm -rf -- ${quote(directory)}`,
                'Git fallback cleanup',
                sshTimeout,
              );
              if (cleared.code !== 0) throw new Error('remote-check: Git fallback cleanup failed');
            } catch {
              console.error('remote-check: Git fallback cleanup failed; preserving the primary preparation failure');
              throw error;
            }
          }
        } finally {
          reportDuration('GitHub fetch', fetchStarted, host.name);
        }
      }
      if (!fetchedGit) {
        if (publication.remote) {
          localGitStage = mkdtempSync(join(localTemp, `remote-check-git-${id}-fallback-`));
          manifestPath = await stageCheckGit(options.workspace, localGitStage, undefined, staging);
        } else localGitStage = undefined;
        const artifactDirectory = dirname(manifestPath);
        const packPath = join(artifactDirectory, 'snapshot.pack');
        gitManifestRelativePath = relative(resolve(options.workspace), manifestPath);
        gitManifestSha256 = createHash('sha256').update(readFileSync(manifestPath)).digest('hex');
        uploadFiles.push(gitManifestRelativePath, relative(resolve(options.workspace), packPath));
        const artifactBytes = statSync(manifestPath).size + statSync(packPath).size;
        console.error(`remote-check: staged native Git snapshot ${artifactBytes} bytes on ${host.name}`);
      }
    }
    const useZstd = base.zstd && localRsyncSupportsZstd();
    if (!useZstd) console.error(`remote-check: rsync zstd unavailable on ${host.name}; using default compression`);
    const rsyncStarted = performance.now();
    const compression = rsyncCompressionArguments(useZstd, useZstd);
    const sync = Bun.spawn(
      [
        'rsync',
        '-lpt',
        ...compression,
        '--stats',
        '--info=progress2',
        '--rsync-path=flock -s /srv/rezics-check/bases/.lock rsync',
        ...(fetchedGit ? ['--checksum'] : base.base ? ['--checksum', `--copy-dest=${ROOT}/bases/current`] : []),
        '--mkpath',
        '--from0',
        '--files-from=-',
        '-e',
        rshOptions(host, connectionId),
        `${resolve(options.workspace)}/`,
        `${host.address}:${directory}/`,
      ],
      { stdin: new Blob([`${uploadFiles.join('\0')}\0`]), stdout: 'pipe', stderr: 'pipe' },
    );
    const {
      code: synced,
      bytesSent,
      vanishedFiles,
    } = await finishedRsync(sync, signal, host, 'workspace upload', transferLimit);
    const rsyncMode = fetchedGit ? 'overlay after GitHub fetch' : base.base ? 'checksum copy-dest' : 'full tree';
    reportDuration('rsync', rsyncStarted, host.name, bytesSent, `${uploadFiles.length} files, ${rsyncMode}`);
    if (signal.aborted) throw new Aborted();
    if ([10, 12, 30, 35, 255].includes(synced)) throw new RemoteTransportError(host.name, 'workspace upload', synced);
    if (synced === 24) reportVanishedFiles('to', host.name, vanishedFiles);
    else if (synced !== 0) throw new Error(`rsync to ${host.name} failed with exit code ${synced}`);
    return {
      host,
      id,
      directory,
      connectionId,
      ...(gitManifestRelativePath === undefined
        ? {}
        : { gitManifestRelativePath, gitManifestSha256: gitManifestSha256! }),
    };
  } finally {
    if (sourceManifestFile !== undefined) rmSync(sourceManifestFile, { force: true });
    if (localGitStage !== undefined) rmSync(localGitStage, { recursive: true, force: true });
  }
}

async function cleanupPreparedRun(
  prepared: PreparedRun,
  unacknowledgedLease = false,
  terminalExit?: number,
): Promise<RemoteCleanupReceipt> {
  let lastFailure: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const cleanup = Bun.spawn(
        [
          sshExecutable(),
          ...sshOptions(prepared.host, prepared.connectionId),
          prepared.host.address,
          cleanupScript(
            prepared.id,
            prepared.directory,
            unacknowledgedLease ? prepared.host.name : undefined,
            attempt === 0 ? terminalExit : undefined,
          ),
        ],
        { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', env: process.env },
      );
      const {
        code: cleaned,
        stdout,
        stderr,
      } = await boundedTextChild(cleanup, new AbortController().signal, 60_000, prepared.host, 'run cleanup', false);
      if (cleaned !== 0 || stdout.trim() !== `CLEANED ${prepared.id}`) {
        throw new RemoteTransportError(
          prepared.host.name,
          'run cleanup verification',
          cleaned || REMOTE_TRANSPORT_FAILURE,
          false,
          cleaned === 0
            ? 'expected run cleanup acknowledgement was missing'
            : sshExitDetail(prepared.host, cleaned, stderr),
        );
      }
      return {
        schema: 1,
        host: prepared.host.name,
        run: prepared.id,
        status: 'verified',
        supervisorStopped: true,
        commandGroupTerminal: true,
        containersRemoved: true,
        runDirectoryRemoved: true,
        failures: [],
      };
    } catch (error) {
      if (attempt === 0 && terminalExit !== undefined && error instanceof RemoteTransportError)
        console.error(`remote-check: lease release observation for ${prepared.id} failed: ${error.message}`);
      lastFailure = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
  throw lastFailure instanceof Error
    ? lastFailure
    : new RemoteTransportError(prepared.host.name, 'run cleanup verification', REMOTE_TRANSPORT_FAILURE, false);
}

async function stopPreparedRun(prepared: PreparedRun): Promise<void> {
  let lastFailure: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const child = Bun.spawn(
        [
          sshExecutable(),
          ...sshOptions(prepared.host, prepared.connectionId),
          prepared.host.address,
          stopRunScript(prepared.id),
        ],
        { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', env: process.env },
      );
      const { code, stdout } = await boundedTextChild(
        child,
        new AbortController().signal,
        30_000,
        prepared.host,
        'original run stop',
        false,
      );
      if (code !== 0 || stdout.trim() !== 'STOPPED')
        throw new RemoteTransportError(
          prepared.host.name,
          'original run stop verification',
          code || REMOTE_TRANSPORT_FAILURE,
          false,
        );
      return;
    } catch (error) {
      lastFailure = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
  throw lastFailure instanceof Error
    ? lastFailure
    : new RemoteTransportError(prepared.host.name, 'original run stop verification', REMOTE_TRANSPORT_FAILURE, false);
}

async function recoverRunLifetimeFailure(prepared: PreparedRun, workspace: string): Promise<RunLifetimeFailure | null> {
  const script = `# REMOTE_CHECK_RUN_LIFETIME_STATUS
file=${quote(`${ROOT}/receipts/${prepared.id}/run-lifetime-status.json`)}
[ -r "$file" ] || file=${quote(`${prepared.directory}/run-lifetime-status.json`)}
if [ -r "$file" ]; then printf '%s' ${quote(RUN_LIFETIME_FAILURE_MARKER)}; head -c 4096 "$file"; printf '\\n'; fi`;
  const result = await boundedSsh(prepared.host, prepared.connectionId, script, 'run lifetime receipt', 5_000);
  const receipt = result.code === 0 ? parseRunLifetimeFailure(result.stdout) : null;
  if (receipt && receipt.host === prepared.host.name && receipt.run === prepared.id) {
    const path = join(workspace, '.temp/remote-check/receipts', prepared.id);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'run-lifetime-status.json'), JSON.stringify(receipt) + '\n');
    // This recovery path is independent of the command's possibly blocked/lost output stream and returns copy.
    console.error(runLifetimeFailureMarker(receipt) + JSON.stringify(receipt));
    return receipt;
  }
  return null;
}

const RESOURCE_RECEIPT_TIMEOUT_MS = 1_000;
const PREPARED_INPUTS_TIMEOUT_MS = 5_000;
type ReceiptRetry = { deadline: number; options: RemoteCheck; signal: AbortSignal };

async function recoverResources(
  prepared: PreparedRun,
  workspace: string,
  code: number,
  retry?: ReceiptRetry,
): Promise<PhysicalResourceReceipt | null | 'reaped-timeout'> {
  const step = 'physical resource receipt';
  const reader = `import json,sys
from pathlib import Path
path=Path(${JSON.stringify(`${ROOT}/receipts/${prepared.id}/physical-resources.json`)})
if not path.exists(): sys.exit(0)
with path.open() as source: value=json.loads(source.read(500000))
owner=json.loads(Path(${JSON.stringify(`${prepared.directory}/.remote-check-supervisor`)}).read_text())
assert value['boot']==Path('/proc/sys/kernel/random/boot_id').read_text().strip()
assert value['supervisor']=={'pid':owner['pid'],'start':owner['started'],'group':owner['group']}
print(json.dumps(value))`;
  const script = `# REMOTE_CHECK_PHYSICAL_RESOURCES\npython3 -c ${quote(reader)}`;
  try {
    if (retry) assertExecutionAllowed(retry.options, retry.signal);
    const timeoutMs = retry
      ? Math.min(4_000, Math.floor(retry.deadline - performance.now()))
      : RESOURCE_RECEIPT_TIMEOUT_MS;
    if (timeoutMs <= 0) return null;
    const result = await boundedSsh(prepared.host, prepared.connectionId, script, step, timeoutMs);
    if (result.code !== 0 || !result.stdout.trim()) return null;
    if (retry) {
      assertExecutionAllowed(retry.options, retry.signal);
      if (performance.now() >= retry.deadline) return null;
    }
    const resources = JSON.parse(result.stdout);
    const receipt = parseRemotePhysicalRunReceipt({
      schema: 1,
      host: prepared.host.name,
      run: prepared.id,
      exitCode: code,
      lifetimeFailure: null,
      resources,
    });
    if (!receipt) return null;
    const path = join(workspace, '.temp/remote-check/receipts', prepared.id);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'physical-resources.json'), JSON.stringify(resources) + '\n');
    return receipt.resources;
  } catch (error) {
    // boundedSsh marks only an exit timeout with verified transport cleanup retryable.
    if (
      !retry &&
      error instanceof RemoteTransportError &&
      error.host === prepared.host.name &&
      error.step === step &&
      error.code === REMOTE_TRANSPORT_FAILURE &&
      error.retryable
    )
      return 'reaped-timeout';
    return null;
  } // Sampling cannot change native exits, fallback, capacity or cleanup.
}

async function recoverPreparedInputs(
  prepared: PreparedRun,
  retry?: ReceiptRetry,
): Promise<RemotePreparedInputsEvidence | null> {
  const file = `${ROOT}/receipts/${prepared.id}/prepared-inputs.json`;
  const script = `# REMOTE_CHECK_PREPARED_INPUTS\nfile=${quote(file)}; if [ -r "$file" ]; then head -c 4096 "$file"; else exit 4; fi`;
  try {
    const argv = [sshExecutable(), ...sshOptions(prepared.host, prepared.connectionId), prepared.host.address, script];
    let result = await captureSshReply(argv, PREPARED_INPUTS_TIMEOUT_MS);
    // Even on a reaped exit timeout, partial output or an undrained pipe rules out another read.
    if (
      retry &&
      result.cleanup.terminal &&
      result.code === null &&
      result.reply?.stdout === '' &&
      result.reply.stderr === ''
    ) {
      assertExecutionAllowed(retry.options, retry.signal);
      const timeoutMs = Math.min(RESOURCE_RECEIPT_TIMEOUT_MS, Math.floor(retry.deadline - performance.now()));
      if (timeoutMs <= 0) return null;
      result = await captureSshReply(argv, timeoutMs);
      assertExecutionAllowed(retry.options, retry.signal);
      if (performance.now() >= retry.deadline) return null;
    }
    if (
      !result.cleanup.terminal ||
      result.code !== 0 ||
      !result.reply ||
      Buffer.byteLength(result.reply.stdout) > 4096
    )
      return null;
    const value: unknown = JSON.parse(result.reply.stdout);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const item = value as Record<string, unknown>;
    if (
      Object.keys(item).sort().join(',') !== 'fileCount,host,manifestSha256,run,schema,sourceSha256,totalBytes' ||
      item.schema !== 1 ||
      item.host !== prepared.host.name ||
      item.run !== prepared.id ||
      typeof item.sourceSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(item.sourceSha256) ||
      typeof item.manifestSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(item.manifestSha256) ||
      !Number.isSafeInteger(item.fileCount) ||
      (item.fileCount as number) < 0 ||
      (item.fileCount as number) > PREPARED_INPUT_MAX_FILES ||
      !Number.isSafeInteger(item.totalBytes) ||
      (item.totalBytes as number) < 0 ||
      (item.totalBytes as number) > PREPARED_INPUT_MAX_BYTES ||
      (prepared.expectedSourceSha256 && item.sourceSha256 !== prepared.expectedSourceSha256)
    )
      return null;
    return {
      schema: 1,
      sourceSha256: item.sourceSha256,
      manifestSha256: item.manifestSha256,
      fileCount: item.fileCount as number,
      totalBytes: item.totalBytes as number,
    };
  } catch {
    return null;
  }
}

/** Observe or stop only the supplied host/run identity. This path never allocates or starts a check. */
export async function reconcileRemoteRun(
  options: {
    hosts: readonly Host[];
    physical: { host: string; run: string };
    workspace: string;
    returns?: string[];
    expectedSourceSha256?: string;
    allowedHosts?: string[];
    /** Stop and clean only this exact run, without receiving native results or declared outputs. */
    cleanupOnly?: boolean;
    transferTimeoutMs?: number;
    controlProbeTimeoutMs?: number;
  },
  signal: AbortSignal = new AbortController().signal,
): Promise<RemoteCheckSettlement> {
  return withSshControl(options.workspace, () => reconcileRemoteRunOwned(options, signal));
}

async function reconcileRemoteRunOwned(
  options: {
    hosts: readonly Host[];
    physical: { host: string; run: string };
    workspace: string;
    returns?: string[];
    expectedSourceSha256?: string;
    allowedHosts?: string[];
    cleanupOnly?: boolean;
    transferTimeoutMs?: number;
    controlProbeTimeoutMs?: number;
  },
  signal: AbortSignal,
): Promise<RemoteCheckSettlement> {
  const { host: hostName, run: runId } = options.physical;
  if (!new RegExp(CHECK_HOST_NAME_PATTERN).test(hostName) || !/^[a-zA-Z0-9-]{1,96}$/.test(runId))
    throw new Error('remote-check: reconciliation requires a known original host and run identity');
  if (options.allowedHosts && !options.allowedHosts.includes(hostName))
    throw new Error('remote-check: reconciliation host is outside the approved host set');
  const host = performanceHosts(options.hosts).find(({ name }) => name === hostName);
  if (!host) throw new Error(`remote-check: original host ${hostName} is unavailable for reconciliation`);
  const prepared: PreparedRun = {
    host,
    id: runId,
    directory: `${ROOT}/runs/${runId}`,
    connectionId: randomUUID().slice(0, 8),
  };
  prepared.connectionId = await probeControl(
    host,
    prepared.connectionId,
    options.controlProbeTimeoutMs ?? DEFAULT_CONTROL_PROBE_TIMEOUT_MS,
  );
  if (options.cleanupOnly) {
    await stopPreparedRun(prepared);
    let cleanup: RemoteCleanupReceipt;
    try {
      cleanup = await cleanupPreparedRun(prepared);
    } catch (error) {
      cleanup = {
        schema: 1,
        host: hostName,
        run: runId,
        status: 'unknown',
        supervisorStopped: false,
        commandGroupTerminal: false,
        containersRemoved: false,
        runDirectoryRemoved: false,
        failures: [error instanceof Error ? error.message.slice(0, 512) : 'cleanup-only reconciliation failed'],
      };
    }
    return {
      schema: 1,
      host: hostName,
      run: runId,
      native: null,
      preparedInputs: null,
      returns: { schema: 1, status: 'empty', entries: [], missing: [], failures: [] },
      cleanup,
      transportChildReaped: true,
    };
  }
  const reader = String.raw`import hashlib,json
from pathlib import Path
root=Path(${JSON.stringify(`${ROOT}/receipts/${runId}`)})
def read_bytes(name,limit):
    path=root/name
    if path.is_symlink() or not path.is_file() or path.stat().st_size>limit: return None
    raw=path.read_bytes()
    return raw if len(raw)<=limit else None
def read_json(name,limit=8192):
    raw=read_bytes(name,limit)
    if raw is None: return None
    try: return json.loads(raw)
    except (UnicodeDecodeError,ValueError): return None
def preparation_abort():
    preparation_raw=read_bytes('preparation-status.json',65536)
    if preparation_raw is None: return None,'matching preparation abort receipt is unavailable'
    resources_raw=read_bytes('physical-resources.json',500000)
    if resources_raw is None: return None,'terminal physical resource receipt is unavailable'
    try:
        preparation=json.loads(preparation_raw)
        resources=json.loads(resources_raw)
        if (not isinstance(preparation,dict) or preparation.get('host')!=${JSON.stringify(hostName)} or
                preparation.get('run')!=${JSON.stringify(runId)} or preparation.get('phase')!='abort' or
                preparation.get('status')!='infrastructure-failure'):
            return None,'matching infrastructure abort receipt is unavailable'
        samples=resources.get('samples') if isinstance(resources,dict) else None
        supervisor=resources.get('supervisor') if isinstance(resources,dict) else None
        if (resources.get('schema')!=1 or resources.get('host')!=${JSON.stringify(hostName)} or
                resources.get('run')!=${JSON.stringify(runId)} or resources.get('commandStartedMonoMs') is not None or
                not isinstance(samples,list) or not 1<=len(samples)<=1444 or
                not isinstance(supervisor,dict) or not isinstance(samples[-1],dict) or
                samples[-1].get('phase')!='terminal' or
                any(not isinstance(sample,dict) or sample.get('phase')=='command' for sample in samples)):
            return None,'terminal resource receipt does not prove that the command never started'
        terminal_sample=samples[-1]
        return ({'schema':1,'host':${JSON.stringify(hostName)},'run':${JSON.stringify(runId)},
                 'status':'infrastructure-failure','phase':'abort',
                 **({'diagnostics':preparation['diagnostics']} if 'diagnostics' in preparation else {}),
                 'preparationReceiptSha256':hashlib.sha256(preparation_raw).hexdigest(),
                 'resourcesReceiptSha256':hashlib.sha256(resources_raw).hexdigest(),
                 'resources':{'schema':1,'host':${JSON.stringify(hostName)},'run':${JSON.stringify(runId)},
                              'boot':resources.get('boot'),'supervisor':supervisor,
                              'startedMonoMs':resources.get('startedMonoMs'),'commandStartedMonoMs':None,
                              'terminalMonoMs':resources.get('terminalMonoMs'),
                              'terminalSampleMonoMs':terminal_sample.get('monoMs'),
                              'sampleCount':len(samples),'commandSampleCount':0}},None)
    except (AttributeError,KeyError,TypeError,ValueError):
        return None,'terminal preparation evidence is malformed'
abort,abort_issue=preparation_abort()
print(json.dumps({'native':read_json('physical-run-status.json'),'preparedInputs':read_json('prepared-inputs.json'),
                  'lifetimeFailure':read_json('run-lifetime-status.json'),'preparationAbort':abort,
                  'preparationAbortUnavailable':abort_issue},separators=(',',':')))`;
  const observed = await boundedSsh(
    host,
    prepared.connectionId,
    `# REMOTE_CHECK_RECONCILE_STATUS\npython3 -c ${quote(reader)}`,
    'reconciliation status',
    10_000,
  );
  if (observed.code !== 0 || Buffer.byteLength(observed.stdout) > 96 * 1024)
    throw new RemoteTransportError(
      host.name,
      'reconciliation status',
      observed.code || REMOTE_TRANSPORT_FAILURE,
      false,
    );
  let native: RemotePhysicalRunReceipt | null = null;
  let preparedInputs: RemotePreparedInputsEvidence | null = null;
  let preparationAbort: RemotePreparationAbortEvidence | undefined;
  let preparationAbortUnavailable: string | undefined;
  const evidenceFailures: string[] = [];
  let root: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(observed.stdout);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid reconciliation response');
    root = value as Record<string, unknown>;
    if (
      Object.keys(root).sort().join(',') !==
      'lifetimeFailure,native,preparationAbort,preparationAbortUnavailable,preparedInputs'
    )
      throw new Error('invalid reconciliation response fields');
  } catch (error) {
    evidenceFailures.push(error instanceof Error ? error.message.slice(0, 512) : 'invalid reconciliation response');
    root = {};
  }
  try {
    if (Object.keys(root).length === 0) throw new Error('invalid reconciliation response');
    if (root.native !== null) {
      const item = root.native as Record<string, unknown>;
      if (
        !item ||
        Object.keys(item).sort().join(',') !== 'exitCode,host,run,schema' ||
        item.schema !== 1 ||
        item.host !== hostName ||
        item.run !== runId
      )
        throw new Error('stored native identity mismatch');
      const lifetimeFailure =
        root.lifetimeFailure === null
          ? null
          : parseRunLifetimeFailure(`${RUN_LIFETIME_FAILURE_MARKER}${JSON.stringify(root.lifetimeFailure)}`);
      if (root.lifetimeFailure !== null && !lifetimeFailure)
        throw new Error('stored native lifetime evidence is invalid');
      native = parseRemotePhysicalRunReceipt({
        schema: 1,
        host: hostName,
        run: runId,
        exitCode: item.exitCode,
        lifetimeFailure,
        resources: null,
      });
      if (!native) throw new Error('stored native terminal result is invalid');
    }
  } catch (error) {
    evidenceFailures.push(error instanceof Error ? error.message.slice(0, 512) : 'stored native evidence is invalid');
    native = null;
  }
  try {
    if (root.preparedInputs !== null) {
      const item = root.preparedInputs as Record<string, unknown>;
      if (
        !item ||
        Object.keys(item).sort().join(',') !== 'fileCount,host,manifestSha256,run,schema,sourceSha256,totalBytes' ||
        item.schema !== 1 ||
        item.host !== hostName ||
        item.run !== runId ||
        !/^[a-f0-9]{64}$/.test(String(item.sourceSha256)) ||
        !/^[a-f0-9]{64}$/.test(String(item.manifestSha256)) ||
        !Number.isSafeInteger(item.fileCount) ||
        (item.fileCount as number) < 0 ||
        (item.fileCount as number) > PREPARED_INPUT_MAX_FILES ||
        !Number.isSafeInteger(item.totalBytes) ||
        (item.totalBytes as number) < 0 ||
        (item.totalBytes as number) > PREPARED_INPUT_MAX_BYTES
      )
        throw new Error('stored prepared input evidence is invalid');
      preparedInputs = {
        schema: 1,
        sourceSha256: item.sourceSha256 as string,
        manifestSha256: item.manifestSha256 as string,
        fileCount: item.fileCount as number,
        totalBytes: item.totalBytes as number,
      };
    }
  } catch (error) {
    evidenceFailures.push(
      error instanceof Error ? error.message.slice(0, 512) : 'stored prepared input evidence is invalid',
    );
  }
  try {
    if (root.preparationAbort !== null) {
      preparationAbort =
        parseRemotePreparationAbortEvidence(root.preparationAbort, { host: hostName, run: runId }) ?? undefined;
      if (!preparationAbort) throw new Error('pre-command abort evidence does not match the original terminal run');
    }
  } catch (error) {
    evidenceFailures.push(
      error instanceof Error ? error.message.slice(0, 512) : 'pre-command abort evidence is invalid',
    );
  }
  if (typeof root.preparationAbortUnavailable === 'string' && root.preparationAbortUnavailable.length <= 512) {
    preparationAbortUnavailable = root.preparationAbortUnavailable;
  } else if (root.preparationAbortUnavailable !== null) {
    preparationAbortUnavailable = 'host did not provide a bounded preparation evidence status';
    evidenceFailures.push(preparationAbortUnavailable);
  }
  if (!native && preparationAbort) {
    let cleanup: RemoteCleanupReceipt;
    try {
      cleanup = await cleanupPreparedRun(prepared);
    } catch (error) {
      cleanup = {
        schema: 1,
        host: hostName,
        run: runId,
        status: 'unknown',
        supervisorStopped: false,
        commandGroupTerminal: false,
        containersRemoved: false,
        runDirectoryRemoved: false,
        failures: [error instanceof Error ? error.message.slice(0, 512) : 'preparation abort cleanup is unverified'],
      };
    }
    const settlement: RemoteCheckSettlement = {
      schema: 1,
      host: hostName,
      run: runId,
      native: null,
      preparationAbort,
      preparedInputs,
      returns: { schema: 1, status: 'empty', entries: [], missing: [], failures: [] },
      cleanup,
      transportChildReaped: true,
    };
    if (remotePreparationAbortSettlementReady(settlement, { host: hostName, run: runId })) return settlement;
    return {
      ...settlement,
      preparationAbortUnavailable: 'verified remote cleanup is unavailable; the preparation abort remains held',
    };
  }
  if (!native) {
    return {
      schema: 1,
      host: hostName,
      run: runId,
      native: null,
      preparedInputs,
      returns: {
        schema: 1,
        status: options.returns?.length ? 'unknown' : 'empty',
        entries: [],
        missing: [],
        failures: evidenceFailures,
      },
      cleanup: {
        schema: 1,
        host: hostName,
        run: runId,
        status: 'unknown',
        supervisorStopped: false,
        commandGroupTerminal: false,
        containersRemoved: false,
        runDirectoryRemoved: false,
        failures: ['original remote run remains pending; no stop or cleanup was requested'],
      },
      transportChildReaped: true,
      preparationAbortUnavailable:
        preparationAbortUnavailable ?? 'matching terminal preparation and resource evidence is unavailable',
    };
  }
  let returns: RemoteReturnManifest = {
    schema: 1,
    status: options.returns?.length ? 'unknown' : 'empty',
    entries: [],
    missing: [],
    failures: [],
  };
  try {
    await stopPreparedRun(prepared);
    try {
      returns = await copyReturns(
        host,
        prepared.directory,
        prepared.connectionId,
        {
          workspace: options.workspace,
          ...(options.returns === undefined ? {} : { returns: options.returns }),
          ...(options.transferTimeoutMs === undefined ? {} : { transferTimeoutMs: options.transferTimeoutMs }),
        },
        signal,
        native &&
          preparedInputs &&
          (!options.expectedSourceSha256 || preparedInputs.sourceSha256 === options.expectedSourceSha256)
          ? { host: native.host, run: native.run, exitCode: native.exitCode, sourceSha256: preparedInputs.sourceSha256 }
          : undefined,
      );
    } catch (error) {
      returns = {
        schema: 1,
        status: 'failed',
        entries: [],
        missing: [],
        failures: [error instanceof Error ? error.message.slice(0, 512) : 'reconciliation returns failed'],
      };
    }
  } catch (error) {
    returns = {
      schema: 1,
      status: 'unknown',
      entries: [],
      missing: [],
      failures: [error instanceof Error ? error.message.slice(0, 512) : 'original run stop is unverified'],
    };
  }
  let cleanup: RemoteCleanupReceipt;
  try {
    cleanup = await cleanupPreparedRun(prepared);
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 512) : 'reconciliation cleanup failed';
    cleanup = {
      schema: 1,
      host: hostName,
      run: runId,
      status: 'unknown',
      supervisorStopped: false,
      commandGroupTerminal: false,
      containersRemoved: false,
      runDirectoryRemoved: false,
      failures: [reason],
    };
  }
  if (evidenceFailures.length)
    returns = { ...returns, status: 'failed', failures: [...returns.failures, ...evidenceFailures] };
  return {
    schema: 1,
    host: hostName,
    run: runId,
    native,
    preparedInputs,
    returns,
    cleanup,
    transportChildReaped: true,
  };
}

/** Copy pinned dump archives and extract them on the host before a seeded walk enters the 6 GiB slice. */
async function restorePinnedDumpCache(
  host: Host,
  connectionId: string,
  command: string[],
  signal: AbortSignal,
  transferLimit: number,
): Promise<void> {
  if (!commandNeedsCrossMediaDumpCache(command)) return;
  const cacheRoot = crossMediaDumpCacheRoot();
  assertPinnedCrossMediaDumpCache(cacheRoot);
  const rsyncStarted = performance.now();
  const sync = Bun.spawn(dumpCacheRsyncArgs(cacheRoot, host.address, rshOptions(host, connectionId)), {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const { code: synced } = await finishedRsync(sync, signal, host, 'dump cache', transferLimit);
  reportDuration('dump cache', rsyncStarted, host.name);
  if (signal.aborted) throw new Aborted();
  if ([10, 12, 30, 35, 255].includes(synced)) throw new RemoteTransportError(host.name, 'dump cache', synced);
  if (synced !== 0 && synced !== 24)
    throw new Error(`dump cache rsync to ${host.name} failed with exit code ${synced}`);
  const extracted = await boundedSsh(
    host,
    connectionId,
    hostDumpExtractScript(),
    'dump extract',
    DEFAULT_PREPARATION_TIMEOUT_MS,
  );
  if (extracted.output.trim()) console.error(extracted.output.trimEnd());
  if (extracted.code !== 0)
    throw new Error(`dump cache extract on ${host.name} failed with exit code ${extracted.code}`);
}

/** Executes only after upload and slot admission. A forced stop retains declared output until return collection. */
async function runLeased(
  lease: Lease,
  prepared: PreparedRun,
  options: RemoteCheck,
  slotWaitStarted: number,
  slotWaitCompleted: number,
  signal: AbortSignal,
): Promise<number> {
  const { host, id, directory, connectionId } = prepared;
  let leaseReleased = false;
  let stoppedWithRetainedLease = false;
  let commandTerminal = false;
  let preserveRemoteRun = false;
  let run: ReturnType<typeof Bun.spawn> | undefined;
  let runTransport: OwnedSshTransport | undefined;
  let transportCleanupAttempted = false;
  let transportChildReaped = true;
  let native: RemotePhysicalRunReceipt | null = null;
  let preparedInputs: RemotePreparedInputsEvidence | null = null;
  let preparationAbort: RemoteCheckSettlement['preparationAbort'];
  let retainedAbortObserved = false;
  let returnManifest: RemoteReturnManifest = {
    schema: 1,
    status: options.returns?.length ? 'unknown' : 'empty',
    entries: [],
    missing: [],
    failures: [],
  };
  let cleanup: RemoteCleanupReceipt = {
    schema: 1,
    host: host.name,
    run: id,
    status: 'unknown',
    supervisorStopped: false,
    commandGroupTerminal: false,
    containersRemoved: false,
    runDirectoryRemoved: false,
    failures: [],
  };
  let code = REMOTE_TRANSPORT_FAILURE;
  let primaryFailure: unknown;
  let settlementStarted: number | undefined;
  let settlementCompleted: number | undefined;
  let executionNotStartedConfirmed = false;
  let phaseStartMarkerObserved = false;
  let liveExecutionStartReported = false;
  let liveExecutionStartUnavailableReason: string | undefined;
  let phaseChannelWarningPrinted = false;
  const cleanupFailures: string[] = [];
  let leaseReleaseFailure: { error: unknown } | undefined;
  const settleRunTransport = async (): Promise<void> => {
    if (transportCleanupAttempted) return;
    transportCleanupAttempted = true;
    if (!runTransport) {
      if (run) await run.exited;
      transportChildReaped = true;
      return;
    }
    const settled = await reapOwnedSshTransport(runTransport);
    transportChildReaped = settled.terminal;
    if (!settled.terminal) {
      cleanupFailures.push(`local SSH transport cleanup is unverified: ${settled.reason}`);
    }
  };
  const phaseClockId = `remote-check-client:${process.pid}`;
  const publishPhaseEvent = (event: RemoteCheckPhaseEvent): boolean => {
    if (!options.phaseEvent) return false;
    try {
      options.phaseEvent(event);
      return true;
    } catch {
      liveExecutionStartUnavailableReason =
        'The caller phase channel did not accept the event; retain the existing deadline.';
      if (!phaseChannelWarningPrinted) {
        console.error('remote-check: phase evidence transport unavailable');
        phaseChannelWarningPrinted = true;
      }
      return false;
    }
  };
  const releaseLease = async () => {
    if (leaseReleased) return;
    leaseReleased = true;
    await lease.release();
  };
  reportDuration('slot wait', slotWaitStarted, host.name);
  try {
    await lease.registerRun?.(id);
    assertExecutionAllowed(options, signal);
    console.error(`remote-check: running on ${host.name}`);
    options.started?.(host.name);
    assertExecutionAllowed(options, signal);
    await restorePinnedDumpCache(host, connectionId, options.command, signal, transferTimeout(options));
    assertExecutionAllowed(options, signal);
    const envelope = remoteLaunch(
      runScript(
        id,
        directory,
        options.cwd ?? '.',
        options.command,
        host.name,
        admitRemoteRuntime(options),
        options.progressIntervalMs,
        options.gate ? 'gate' : (options.priority ?? ((options.slots ?? 1) > 1 ? 'multi-slot' : 'ordinary')),
        configuredTimeout(
          options.preparationTimeoutMs,
          'REMOTE_CHECK_PREPARATION_TIMEOUT_MS',
          DEFAULT_PREPARATION_TIMEOUT_MS,
        ),
        options.estimateMs,
        options.maxMs,
        prepared.gitManifestRelativePath,
        prepared.gitManifestSha256,
        options.prepare,
        options.expectedSourceSha256,
        host.dependencyArtifactBudgetBytes,
        hostMemoryPerRunGiB(host),
      ),
    );
    const launch = () => {
      runTransport = spawnOwnedSshTransport(
        [sshExecutable(), ...sshOptions(host, connectionId), host.address, envelope.command],
        {
          stdin: envelope.stdin,
          stdout: 'inherit',
          stderr: 'inherit',
        },
      );
      transportChildReaped = false;
      return runTransport.child;
    };
    run = options.spawnWithCustody ? await options.spawnWithCustody({ host: host.name, run: id }, launch) : launch();
    transportChildReaped = false;
    const maxMs = effectiveRunLifetimeMs(options.estimateMs, options.maxMs);
    const deadlineAt = Date.now() + maxMs + 1_000;
    const heartbeatMs = options.livenessIntervalMs ?? DEFAULT_LIVENESS_INTERVAL_MS;
    const heartbeatChildren = new Set<ReturnType<typeof Bun.spawn>>();
    let resolveRetainedAbort!: (value: 'preparation-aborted') => void;
    const retainedAbortResult = new Promise<'preparation-aborted'>((resolve) => {
      resolveRetainedAbort = resolve;
    });
    const observeCommandStart = async () => {
      if (heartbeatChildren.size !== 0 || signal.aborted) return;
      let child: ReturnType<typeof Bun.spawn> | undefined;
      let probeTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        child = Bun.spawn(
          [
            sshExecutable(),
            ...sshOptions(host, connectionId),
            host.address,
            `${retainedPreparationAbortScript(directory, host.name, id)} || { ${statusScript(directory, host.name, id, false)}; }`,
          ],
          {
            stdin: 'ignore',
            stdout: 'pipe',
            stderr: 'ignore',
          },
        );
        heartbeatChildren.add(child);
        const outputStream = child.stdout;
        if (outputStream === undefined || typeof outputStream === 'number')
          throw new Error('remote command status did not expose a readable stream');
        const completion = Promise.all([child.exited, new Response(outputStream).text()]);
        const timedOut = new Promise<null>((resolve) => {
          probeTimer = setTimeout(() => resolve(null), DEFAULT_CONTROL_PROBE_TIMEOUT_MS);
        });
        const observed = await Promise.race([completion, timedOut]);
        if (observed === null) {
          liveExecutionStartUnavailableReason =
            'The remote command-start marker could not be observed live; retain the existing deadline.';
          await stopAndReap(child);
          return;
        }
        const [statusCode, stdout] = observed;
        if (statusCode !== 0) {
          liveExecutionStartUnavailableReason =
            'The remote command-start marker could not be observed live; retain the existing deadline.';
          return;
        }
        const status = parseRemoteCommandStatus(host, { code: statusCode, output: stdout, stdout });
        if (status.kind === 'preparation-aborted') {
          resolveRetainedAbort('preparation-aborted');
          return;
        }
        if (status.kind !== 'started' || phaseStartMarkerObserved || !options.phaseEvent) return;
        phaseStartMarkerObserved = true;
        liveExecutionStartReported = publishPhaseEvent({
          schema: 1,
          kind: 'execution-started',
          runner: { kind: 'check-host', id, host: host.name },
          authority: 'remote-command-started-marker',
        });
      } catch {
        liveExecutionStartUnavailableReason =
          'The remote command-start marker could not be observed live; retain the existing deadline.';
      } finally {
        if (probeTimer) clearTimeout(probeTimer);
        if (child) heartbeatChildren.delete(child);
      }
    };
    // The existing heartbeat slot also observes retained terminal evidence; no second monitor is needed.
    const heartbeat = setInterval(() => void observeCommandStart(), heartbeatMs);
    void observeCommandStart();
    const commandResult = finished(run, signal);
    const stopTimedOutCommand = async () => {
      console.error(`remote-check: deadline reached after ${maxMs} ms`);
      const retainLease = Boolean(options.returns?.length);
      const stopped = await boundedSsh(
        host,
        connectionId,
        stopRunScript(id, retainLease),
        'remote command stop',
        15_000,
      );
      if (stopped.code !== 0 || !stopped.output.includes('STOPPED'))
        throw new RemoteTransportError(
          host.name,
          'remote command stop',
          stopped.code || REMOTE_TRANSPORT_FAILURE,
          false,
        );
      // Signalling the lease holder here would remove the stopped run's directory before copyReturns.
      stoppedWithRetainedLease = retainLease;
      commandTerminal = true;
      code = REMOTE_DEADLINE_EXIT;
    };
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    const deadlineResult = new Promise<null>((resolve) => {
      // The host owns the deadline and receipt. This later controller guard only recovers a broken host monitor.
      deadlineTimer = setTimeout(() => resolve(null), Math.max(1, deadlineAt - Date.now()));
    });
    try {
      const completed = await Promise.race([commandResult.then((value) => value), retainedAbortResult, deadlineResult]);
      if (completed === 'preparation-aborted') {
        retainedAbortObserved = true;
        executionNotStartedConfirmed = true;
        commandTerminal = true;
        code = 70;
      } else if (completed === null) {
        await stopTimedOutCommand();
      } else {
        code = completed;
        commandTerminal = completed !== 255;
      }
    } finally {
      clearInterval(heartbeat);
      if (deadlineTimer) clearTimeout(deadlineTimer);
      await settleRunTransport();
      // No heartbeat channel may touch the run after its result is collected or its directory is removed.
      await Promise.all([...heartbeatChildren].map(stopAndReap));
    }
    assertExecutionAllowed(options, signal);
    if (code === 255) {
      const status = await waitForRemoteCommandStatus(host, id, connectionId, directory, deadlineAt, options, signal);
      assertExecutionAllowed(options, signal);
      if (status.kind === 'unreachable' || status.kind === 'unknown') {
        preserveRemoteRun = true;
        throw new RemoteTransportError(host.name, 'remote command', REMOTE_TRANSPORT_FAILURE, false);
      }
      if (status.kind === 'preparation-aborted') {
        retainedAbortObserved = true;
        executionNotStartedConfirmed = true;
        commandTerminal = true;
        code = 70;
      } else if (status.kind === 'not-started') {
        commandTerminal = true;
        executionNotStartedConfirmed = true;
        settlementStarted = performance.now();
        throw new RemoteTransportError(host.name, 'remote command startup', 255, true);
      }
      if (status.kind === 'cleaning' || status.kind === 'cleanup-incomplete') {
        preserveRemoteRun = true;
        throw new RemoteTransportError(
          host.name,
          'remote command cleanup',
          REMOTE_TRANSPORT_FAILURE,
          false,
          status.kind === 'cleanup-incomplete'
            ? 'the host reported incomplete cleanup. The physical run remains owned'
            : 'the host retained its root result but has not published terminal cleanup. The physical run remains owned',
        );
      }
      if (status.kind === 'started' || status.kind === 'preparing') {
        await stopTimedOutCommand();
        await settleRunTransport();
      } else if (status.kind === 'completed') {
        code = status.code;
        commandTerminal = true;
      }
    }
    if (commandTerminal) settlementStarted ??= performance.now();
    if (!stoppedWithRetainedLease) {
      try {
        await releaseLease();
      } catch (error) {
        leaseReleaseFailure = { error };
      }
    }
    if (retainedAbortObserved) {
      const recovered = await reconcileRemoteRunOwned(
        {
          hosts: [host],
          physical: { host: host.name, run: id },
          workspace: options.workspace,
          allowedHosts: [host.name],
        },
        signal,
      );
      preparationAbort = recovered.preparationAbort;
      if (!remotePreparationAbortSettlementReady(recovered, { host: host.name, run: id }))
        throw new Error('remote-check: retained preparation abort cleanup is unverified');
      console.error(
        `remote-check: retained infrastructure preparation abort on ${host.name} run=${id}; tests never started`,
      );
      primaryFailure ??= new Error('remote-check: infrastructure preparation aborted before command start');
    } else {
      let lifetimeFailure: RunLifetimeFailure | null = null;
      if (code === REMOTE_DEADLINE_EXIT) {
        try {
          lifetimeFailure = await recoverRunLifetimeFailure(prepared, options.workspace);
        } catch (error) {
          console.error(
            `remote-check: could not retrieve run lifetime receipt; retained on ${host.name} for ${id}: ${error instanceof Error ? error.message : error}`,
          );
        }
      }
      // Only the optional second read can spend unused time from the two ordinary reads.
      const readDeadline = performance.now() + RESOURCE_RECEIPT_TIMEOUT_MS + PREPARED_INPUTS_TIMEOUT_MS;
      const resources = await recoverResources(prepared, options.workspace, code);
      const physical: RemotePhysicalRunReceipt = {
        schema: 1,
        host: host.name,
        run: id,
        exitCode: code,
        lifetimeFailure,
        resources: resources === 'reaped-timeout' ? null : resources,
      };
      native = physical;
      if (options.expectedSourceSha256 !== undefined) {
        const retry =
          code === 0 &&
          commandTerminal &&
          transportChildReaped &&
          leaseReleased &&
          !stoppedWithRetainedLease &&
          !leaseReleaseFailure &&
          primaryFailure === undefined &&
          prepared.expectedSourceSha256 === options.expectedSourceSha256
            ? { deadline: readDeadline, options, signal }
            : undefined;
        // Only one read can retry, and only with the other receipt already verified.
        preparedInputs = await recoverPreparedInputs(prepared, physical.resources ? retry : undefined);
        if (!preparedInputs) {
          primaryFailure ??= new Error('remote-check: prepared source/generated input evidence is unavailable');
        } else if (
          resources === 'reaped-timeout' &&
          retry &&
          preparedInputs.sourceSha256 === options.expectedSourceSha256
        ) {
          const recovered = await recoverResources(prepared, options.workspace, code, retry);
          if (recovered !== 'reaped-timeout') physical.resources = recovered;
        }
      }
      try {
        await options.completed?.(physical);
      } catch (error) {
        primaryFailure ??= error;
      }
      try {
        returnManifest = await copyReturns(
          host,
          directory,
          connectionId,
          options,
          signal,
          preparedInputs && preparedInputs.sourceSha256 === options.expectedSourceSha256
            ? {
                host: native.host,
                run: native.run,
                exitCode: native.exitCode,
                sourceSha256: preparedInputs.sourceSha256,
              }
            : undefined,
        );
      } catch (error) {
        assertExecutionAllowed(options, signal);
        const reason = error instanceof Error ? error.message.slice(0, 512) : 'unknown returns failure';
        returnManifest = { schema: 1, status: 'failed', entries: [], missing: [], failures: [reason] };
        if (native.exitCode !== 0) {
          const cause = native.lifetimeFailure
            ? 'recorded remote lifecycle infrastructure interruption'
            : `native command exit ${native.exitCode}`;
          console.error(`remote-check: returns failed after ${cause}: ${reason}`);
        } else {
          primaryFailure ??= error;
        }
      }
    }
  } catch (error) {
    primaryFailure ??= error;
  } finally {
    const cancelled = signal.aborted || executionCancellation(options.cancellation);
    if (cancelled) {
      try { await stopPreparedRun(prepared); }
      catch (error) { preserveRemoteRun = true; cleanupFailures.push('cancelled run stop remains unverified'); primaryFailure ??= error; }
    }
    if (run || runTransport) {
      try {
        await settleRunTransport();
      } catch (error) {
        cleanupFailures.push(
          `transport child cleanup failed: ${error instanceof Error ? error.message.slice(0, 512) : 'unknown error'}`,
        );
      }
    }
    try {
      await releaseLease();
    } catch (error) {
      leaseReleaseFailure = { error };
    } finally {
      try {
        if (preserveRemoteRun) {
          cleanup = {
            ...cleanup,
            status: 'unknown',
            failures: ['started remote run retained for stale-run cleanup after transport loss'],
          };
        } else {
          const lost = leaseReleaseFailure?.error;
          const terminalExit =
            lost instanceof RemoteTransportError &&
            lost.host === host.name &&
            lost.step === 'slot lease cleanup' &&
            lost.code === 255 &&
            transportChildReaped &&
            native?.host === host.name &&
            native.run === id &&
            native.exitCode === code &&
            !cancelled &&
            !signal.aborted
              ? code
              : undefined;
          cleanup = await cleanupPreparedRun(prepared, leaseReleaseFailure !== undefined, terminalExit);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 512) : 'remote cleanup could not be verified';
        cleanupFailures.push(reason);
        cleanup = { ...cleanup, status: 'unknown', failures: [...cleanup.failures, reason] };
      }
    }
  }
  if (leaseReleaseFailure) {
    const { error } = leaseReleaseFailure;
    const detail = error instanceof Error ? scrubSshDiagnostic(host, error.message).slice(0, 512) : 'unknown error';
    const reason = `slot lease release failed: ${detail}`;
    if (cleanup.status === 'verified') {
      console.error(`remote-check: ${reason}; independently verified cleanup on ${host.name} run=${id}`);
    } else {
      cleanup = { ...cleanup, failures: [...cleanup.failures, reason] };
      primaryFailure ??= error;
    }
  }
  if (!transportChildReaped) {
    cleanupFailures.push('local SSH transport child terminality is unknown');
    cleanup = {
      ...cleanup,
      status: 'unknown',
      failures: [...cleanup.failures, 'local SSH transport child terminality is unknown'],
    };
  }
  if (cleanupFailures.length && cleanup.status === 'verified')
    cleanup = { ...cleanup, status: 'unknown', failures: [...cleanup.failures, ...cleanupFailures] };
  const settlement: RemoteCheckSettlement = {
    schema: 1,
    host: host.name,
    run: id,
    native,
    ...(preparationAbort ? { preparationAbort } : {}),
    preparedInputs,
    returns: returnManifest,
    cleanup,
    transportChildReaped,
  };
  try {
    await options.settled?.(settlement);
  } catch (error) {
    primaryFailure ??= error;
  }
  settlementCompleted = performance.now();
  if (options.phaseEvent) {
    if (!liveExecutionStartReported && !liveExecutionStartUnavailableReason) {
      liveExecutionStartUnavailableReason =
        'The remote command-start marker was not observed live; retain the existing deadline.';
    }
    const phaseReceipt = remoteCheckPhaseReceipt({
      host: host.name,
      run: id,
      resources: native?.resources ?? null,
      slotWait: { clockId: phaseClockId, startedMs: slotWaitStarted, completedMs: slotWaitCompleted },
      ...(settlementStarted === undefined || cleanup.status !== 'verified' || !transportChildReaped
        ? {}
        : { settlement: { clockId: phaseClockId, startedMs: settlementStarted, completedMs: settlementCompleted } }),
      liveExecutionStartObserved: liveExecutionStartReported,
      ...(liveExecutionStartUnavailableReason === undefined ? {} : { liveExecutionStartUnavailableReason }),
      executionNotStartedConfirmed,
      ...(cleanup.status === 'verified' && transportChildReaped
        ? {}
        : { settlementUnavailableReason: 'Remote cleanup or transport-child settlement is unverified.' }),
    });
    publishPhaseEvent({ schema: 1, kind: 'phase-receipt', receipt: phaseReceipt });
  }
  if (primaryFailure) throw primaryFailure;
  if (cleanup.status !== 'verified')
    throw new RemoteTransportError(host.name, 'run cleanup verification', REMOTE_TRANSPORT_FAILURE, false);
  if (!native) throw new RemoteTransportError(host.name, 'native terminal receipt', REMOTE_TRANSPORT_FAILURE, false);
  return code;
}

export async function withOutputTreeSource(
  options: RemoteCheck,
  sourceForWorkspace?: (workspace: string, returns: readonly string[]) => Promise<ExpectedSourceManifest>,
): Promise<RemoteCheck> {
  let declarations = validateArtifactDeclarations(options.returns ?? []);
  const requested = hasOutputTreeReturn(declarations) || commandRequestsKernelClientOutput(options.command);
  if (!requested) return options;
  if (!hasOutputTreeReturn(declarations)) {
    // The official emitter always needs the same closed transport before upload/admission.
    // An already frozen caller must have declared it when freezing its source.
    if (options.expectedSourceManifest)
      throw new Error('remote-check: frozen emitter lacks the named output declaration');
    declarations = validateArtifactDeclarations([...declarations, KERNEL_CLIENT_OUTPUT.transport]);
    options = { ...options, returns: declarations };
  }
  if ((options.expectedSourceSha256 === undefined) !== (options.expectedSourceManifest === undefined))
    throw new Error('remote-check: generic source evidence requires both its fingerprint and manifest');
  if (options.expectedSourceManifest) return options;
  const manifest = sourceForWorkspace
    ? await sourceForWorkspace(options.workspace, declarations)
    : await currentCheckSourceManifest(options.workspace, declarations);
  return { ...options, expectedSourceSha256: manifest.sourceSha256, expectedSourceManifest: manifest };
}

export async function remoteCheck(options: RemoteCheck, signal: AbortSignal): Promise<number> {
  return withSshControl(options.workspace, async () => {
    options = await withOutputTreeSource(options);
    effectiveRunLifetimeMs(options.estimateMs, options.maxMs);
    assertExecutionAllowed(options, signal);
    admitRemoteRuntime(options); // Local runtime verification precedes placement/upload/admission, never a held host slot.
    const files = workspaceFiles(options.workspace);
    const result = await withExecutionCancellation(options, signal, (ownedSignal) =>
      withCheckGitTransfer(options, (transfer) =>
        runWithTransportRetries(options, options.hosts, files, ownedSignal, false, undefined, transfer),
      ),
    );
    if (result === null) throw new Error('remote-check: no check host answered');
    return result;
  });
}

function assertExecutionAllowed(options: RemoteCheck, signal: AbortSignal): void {
  if (signal.aborted || executionCancellation(options.cancellation)) throw new Aborted();
}

async function withExecutionCancellation<T>(
  options: RemoteCheck,
  parent: AbortSignal,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const observed = observeExecutionCancellation(options.cancellation, parent);
  try {
    observed.check();
    return await operation(observed.signal);
  } finally {
    observed.close();
  }
}

/** Retries only failures known to have happened before a remote command produced a result. */
async function runWithTransportRetries(
  options: RemoteCheck,
  initialHosts: Host[],
  files: string[],
  signal: AbortSignal,
  giveUpIfUnanswered: boolean,
  onAnswered: (() => void) | undefined,
  transfer: CheckGitTransfer,
): Promise<number | null> {
  validateMemoryGiB(options.memoryGiB);
  const maxAttempts = options.maxTransportAttempts ?? 3;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 3)
    throw new Error('remote-check: max transport attempts must be between one and three');
  const slots = options.slots ?? 1;
  const memoryReservationBytes =
    options.memoryGiB === undefined ? CHECK_SLOT_MEMORY_BYTES : options.memoryGiB * 2 ** 30;
  const hostsForRound = liveHosts(initialHosts, options.hostsFile, options.allowedHosts, options.excludedHosts);
  const failedHosts = new Set<string>();
  let transportAttempts = 0;
  let lastFailure: RemoteTransportError | undefined;
  let answered = false;
  while (transportAttempts < maxAttempts) {
    assertExecutionAllowed(options, signal);
    if (transportAttempts > 0) {
      const delay = (options.retryBackoffMs ?? 100) * 2 ** (transportAttempts - 1);
      await sleep(delay, signal);
    }
    const host = await selectPlacement(
      hostsForRound,
      slots,
      options.estimateMs,
      options.gate ?? false,
      memoryReservationBytes,
      options.priority,
      signal,
      options.pollMs ?? 5000,
      giveUpIfUnanswered && !answered,
      failedHosts,
      () => {
        answered = true;
        onAnswered?.();
      },
    );
    if (!host) return null;
    const id = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
    const prepared: PreparedRun = {
      host,
      id,
      directory: `${ROOT}/runs/${id}`,
      connectionId: randomUUID().slice(0, 8),
      ...(options.expectedSourceSha256 === undefined ? {} : { expectedSourceSha256: options.expectedSourceSha256 }),
    };
    let managedByRun = false;
    let uploaded = false;
    let allocationPublished = false;
    let rehomedCleanup: RemoteCleanupReceipt;
    try {
      const control = sshControlContext.getStore();
      if (control) control.run = id;
      await options.allocated?.({ host: host.name, run: id });
      allocationPublished = true;
      assertExecutionAllowed(options, signal);
      prepared.connectionId = await probeControl(host, prepared.connectionId, controlProbeTimeout(options));
      Object.assign(prepared, await uploadRun(host, prepared.connectionId, id, options, files, signal, transfer));
      uploaded = true;
      assertExecutionAllowed(options, signal);
      const slotWaitStarted = performance.now();
      const lease = await acquire(
        [host],
        slots,
        options.estimateMs,
        options.pollMs ?? 5000,
        signal,
        false,
        () => {
          answered = true;
          onAnswered?.();
        },
        options.gate ?? false,
        options.waitRepeatMs,
        memoryReservationBytes,
        options.priority,
        hostsForRound,
        host,
        prepared.connectionId,
        transferTimeout(options),
        prepared.directory,
      );
      if (lease) {
        prepared.host = lease.host;
        managedByRun = true;
        return await runLeased(lease, prepared, options, slotWaitStarted, performance.now(), signal);
      }
      rehomedCleanup = await cleanupPreparedRun(prepared);
    } catch (error) {
      if (!managedByRun && allocationPublished) {
        let cleanup: RemoteCleanupReceipt | null = null;
        try {
          if (uploaded) cleanup = await cleanupPreparedRun(prepared);
        } catch (cleanupError) {
          await options.notStarted?.(
            { host: host.name, run: id },
            null,
            cleanupError instanceof Error ? cleanupError.message : 'preparation cleanup could not be verified',
          );
          throw cleanupError;
        }
        await options.notStarted?.(
          { host: host.name, run: id },
          cleanup,
          error instanceof Error ? error.message : 'remote reservation ended before command execution',
        );
      }
      assertExecutionAllowed(options, signal);
      if (
        !(error instanceof RemoteTransportError) ||
        !error.retryable ||
        transportAttempts + 1 >= maxAttempts ||
        signal.aborted
      )
        throw error;
      console.error(scrubSshDiagnostic(prepared.host, error.message));
      console.error(`remote-check: retrying transport failure on ${error.host} with code ${error.code}`);
      lastFailure = error;
      failedHosts.add(error.host);
      transportAttempts += 1;
      continue;
    }
    await options.notStarted?.(
      { host: host.name, run: id },
      rehomedCleanup,
      'placement changed before command execution',
    );
  }
  throw lastFailure;
}

/** Compatibility entry point that now fails closed instead of handing unavailable work to a local caller. */
export async function remoteCheckUnlessUnreachable(options: RemoteCheck, signal: AbortSignal): Promise<number> {
  return withSshControl(options.workspace, async () => {
    options = await withOutputTreeSource(options);
    effectiveRunLifetimeMs(options.estimateMs, options.maxMs);
    assertExecutionAllowed(options, signal);
    admitRemoteRuntime(options);
    const files = workspaceFiles(options.workspace);
    const result = await withExecutionCancellation(options, signal, (ownedSignal) =>
      withCheckGitTransfer(options, (transfer) =>
        runWithTransportRetries(options, options.hosts, files, ownedSignal, true, options.answered, transfer),
      ),
    );
    if (result === null) throw new Error('remote-check: no check host answered');
    return result;
  });
}

/** Tries each available host once without waiting for a slot. */
export async function tryRemoteCheck(options: RemoteCheck, signal: AbortSignal): Promise<TryOnce> {
  admitRemoteRuntime(options);
  return withSshControl(options.workspace, () =>
    withExecutionCancellation(options, signal, (ownedSignal) =>
      withCheckGitTransfer(options, (transfer) => tryRemoteCheckOwned(options, ownedSignal, transfer)),
    ),
  );
}

async function tryRemoteCheckOwned(
  options: RemoteCheck,
  signal: AbortSignal,
  transfer: CheckGitTransfer,
): Promise<TryOnce> {
  options = await withOutputTreeSource(options);
  effectiveRunLifetimeMs(options.estimateMs, options.maxMs);
  assertExecutionAllowed(options, signal);
  admitRemoteRuntime(options);
  validateMemoryGiB(options.memoryGiB);
  const slots = options.slots ?? 1;
  const memoryReservationBytes =
    options.memoryGiB === undefined ? CHECK_SLOT_MEMORY_BYTES : options.memoryGiB * 2 ** 30;
  const files = workspaceFiles(options.workspace);
  const hostsForRound = liveHosts(options.hosts, options.hostsFile, options.allowedHosts, options.excludedHosts);
  const initial = hostsForRound();
  const ranked = await rankedHosts(
    initial,
    signal,
    slots,
    options.estimateMs,
    options.gate ?? false,
    false,
    undefined,
    new Map(),
    new Set(),
    memoryReservationBytes,
    options.priority,
  );
  if (ranked.length === 0) return { status: 'no-slot' };
  const cap = requestedSlotCap(
    ranked,
    options.priority === undefined && isShortRun(slots, options.estimateMs, options.gate ?? false),
    slots,
  );
  if (slots > cap) throw new SlotRequestTooLarge(cap, slots);
  const candidates = ranked.filter(({ host }) => !host.fallback);
  const host = (candidates.length ? candidates : ranked)[0]!.host;
  const id = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
  const prepared: PreparedRun = {
    host,
    id,
    directory: `${ROOT}/runs/${id}`,
    connectionId: randomUUID().slice(0, 8),
    ...(options.expectedSourceSha256 === undefined ? {} : { expectedSourceSha256: options.expectedSourceSha256 }),
  };
  let uploaded = false;
  try {
    const control = sshControlContext.getStore();
    if (control) control.run = id;
    prepared.connectionId = await probeControl(host, prepared.connectionId, controlProbeTimeout(options));
    Object.assign(prepared, await uploadRun(host, prepared.connectionId, id, options, files, signal, transfer));
    uploaded = true;
    assertExecutionAllowed(options, signal);
    const current = hostsForRound().find(
      ({ name, address, identity }) => name === host.name && address === host.address && identity === host.identity,
    );
    if (!current) {
      await cleanupPreparedRun(prepared);
      return { status: 'no-slot' };
    }
    const slotWaitStarted = performance.now();
    const lease = await acquireOnce(
      [current],
      slots,
      options.estimateMs,
      signal,
      options.gate ?? false,
      memoryReservationBytes,
      options.priority,
      options.pollMs ?? 5000,

      prepared.connectionId,
      transferTimeout(options),
    );
    if (!lease) {
      await cleanupPreparedRun(prepared);
      return { status: 'no-slot' };
    }
    prepared.host = lease.host;
    const slotWaitCompleted = performance.now();
    return {
      status: 'ran',
      host: lease.host.name,
      code: await runLeased(lease, prepared, options, slotWaitStarted, slotWaitCompleted, signal),
    };
  } catch (error) {
    if (uploaded) await cleanupPreparedRun(prepared);
    throw error;
  }
}

async function parse(argv: string[]): Promise<RemoteCheck> {
  const hostsFile = process.env.KERNEL_CHECK_REMOTE;
  if (!hostsFile) throw new Error('KERNEL_CHECK_REMOTE must name the hosts file');
  const priorityValue = process.env.REMOTE_CHECK_PRIORITY;
  if (priorityValue !== undefined && priorityValue !== 'landing' && priorityValue !== 'critical') {
    throw new Error(`REMOTE_CHECK_PRIORITY must be landing or critical when set, received ${priorityValue}`);
  }
  let cwd: string | undefined;
  let slots: number | undefined;
  let memoryGiB: number | undefined;
  let estimateMs: number | undefined;
  let maxMs: number | undefined;
  let gate = false;
  let bindSource = false;
  let returns: string[] | undefined;
  let allowedHosts: string[] | undefined;
  let excludedHosts: string[] | undefined;
  const rest = [...argv];
  while (rest[0]?.startsWith('--') && rest[0] !== '--') {
    const flag = rest.shift();
    if (flag === '--output-tree') {
      returns ??= [];
      returns.push(outputTreeProfile(rest.shift() ?? '').transport);
      continue;
    }
    if (flag === '--returns') {
      const value = rest.shift();
      if (!value) throw new Error('--returns needs a path');
      returns ??= [];
      returns.push(value);
      continue;
    }
    if (flag === '--allowed-hosts') {
      const value = rest.shift();
      if (!value) throw new Error('--allowed-hosts needs a comma-separated host list');
      allowedHosts = value.split(',');
      if (allowedHosts.length === 0 || allowedHosts.some((name) => !new RegExp(CHECK_HOST_NAME_PATTERN).test(name)))
        throw new Error('--allowed-hosts contains an invalid host name');
      continue;
    }
    if (flag === '--exclude-hosts') {
      const value = rest.shift();
      if (!value) throw new Error('--exclude-hosts needs a comma-separated host list');
      excludedHosts = value.split(',');
      if (excludedHosts.length === 0 || excludedHosts.some((name) => !new RegExp(CHECK_HOST_NAME_PATTERN).test(name)))
        throw new Error('--exclude-hosts contains an invalid host name');
      continue;
    }
    if (flag === '--gate') {
      gate = true;
      continue;
    }
    if (flag === '--bind-source') {
      bindSource = true;
      continue;
    }
    if (flag === '--max-ms') {
      const value = rest.shift();
      if (value === undefined) throw new Error('--max-ms must be a positive safe integer, received no value');
      maxMs = Number(value);
      validateMaxMs(maxMs);
      continue;
    }
    if (flag === '--estimate-ms') {
      const value = rest.shift();
      if (value === undefined) throw new Error('--estimate-ms must be a non-negative safe integer, received no value');
      estimateMs = Number(value);
      validateEstimateMs(estimateMs);
      continue;
    }
    if ((flag !== '--cwd' && flag !== '--slots' && flag !== '--memory-gib') || rest.length === 0)
      throw new Error(`Unknown option: ${flag}`);
    const value = rest.shift()!;
    if (flag === '--cwd') cwd = value;
    else if (flag === '--slots') {
      slots = Number(value);
      if (!Number.isSafeInteger(slots) || slots < 1)
        throw new Error(`--slots must be a positive integer, received ${value}`);
    } else if (flag === '--memory-gib') {
      memoryGiB = Number(value);
      validateMemoryGiB(memoryGiB);
    }
  }
  const workspace = rest.shift();
  const separator = rest.shift();
  if (!workspace || separator !== '--' || rest.length === 0) {
    throw new Error(
      'Usage: remote-check.ts [--cwd <directory>] [--slots <n>] [--memory-gib <n>] [--estimate-ms <n>] [--gate] <workspace> -- <command...>',
    );
  }
  if (!existsSync(workspace)) throw new Error(`Workspace does not exist: ${workspace}`);
  const pollMs = process.env.REMOTE_CHECK_POLL_MS === undefined ? undefined : Number(process.env.REMOTE_CHECK_POLL_MS);
  if (pollMs !== undefined && (!Number.isSafeInteger(pollMs) || pollMs < 1))
    throw new Error('REMOTE_CHECK_POLL_MS must be a positive integer');
  const retryBackoffMs =
    process.env.REMOTE_CHECK_RETRY_BACKOFF_MS === undefined
      ? undefined
      : Number(process.env.REMOTE_CHECK_RETRY_BACKOFF_MS);
  if (retryBackoffMs !== undefined && (!Number.isSafeInteger(retryBackoffMs) || retryBackoffMs < 1))
    throw new Error('REMOTE_CHECK_RETRY_BACKOFF_MS must be a positive integer');
  const waitRepeatMs =
    process.env.REMOTE_CHECK_WAIT_REPEAT_MS === undefined ? undefined : Number(process.env.REMOTE_CHECK_WAIT_REPEAT_MS);
  if (waitRepeatMs !== undefined && (!Number.isSafeInteger(waitRepeatMs) || waitRepeatMs < 1))
    throw new Error('REMOTE_CHECK_WAIT_REPEAT_MS must be a positive integer');
  const cancellation = executionCancellationFromEnvironment();
  const phaseEvent = remoteCheckPhaseReporter();
  const custody = remoteCheckCustodyCallbacks(rest, returns ?? [], hostsFile);
  const { completed: persistCompleted, ...custodyCallbacks } = custody;
  const source = bindSource
    ? await currentCheckSourceManifest(workspace, returns).catch(() => {
        console.error('remote-check: candidate source binding unavailable; workspace reuse disabled');
      })
    : undefined;
  return {
    hosts: readHosts(hostsFile),
    ...(allowedHosts === undefined ? {} : { allowedHosts }),
    ...(excludedHosts === undefined ? {} : { excludedHosts }),
    ...(cancellation === undefined ? {} : { cancellation }),
    completed: async (receipt) => {
      await persistCompleted?.(receipt);
      cliPhysicalReceipt(receipt);
    },
    ...(phaseEvent === undefined ? {} : { phaseEvent }),
    ...custodyCallbacks,
    ...(source
      ? {
          expectedSourceSha256: source.sourceSha256,
          expectedSourceManifest: source,
          releaseSourcePublication: true,
        }
      : {}),
    workspace,
    command: rest,
    ...(cwd === undefined ? {} : { cwd }),
    ...(slots === undefined ? {} : { slots }),
    ...(memoryGiB === undefined ? {} : { memoryGiB }),
    ...(estimateMs === undefined ? {} : { estimateMs }),
    ...(maxMs === undefined ? {} : { maxMs }),
    ...(gate ? { gate } : {}),
    ...(priorityValue === undefined ? {} : { priority: priorityValue as 'landing' | 'critical' }),
    ...(returns === undefined ? {} : { returns }),
    ...(pollMs === undefined ? {} : { pollMs }),
    ...(retryBackoffMs === undefined ? {} : { retryBackoffMs }),
    ...(waitRepeatMs === undefined ? {} : { waitRepeatMs }),
    hostsFile,
  };
}

export function remoteCheckCustodyCallbacks(
  command: string[],
  returns: string[],
  hostsFile: string,
): Pick<RemoteCheck, 'allocated' | 'completed' | 'settled' | 'notStarted'> {
  const file = process.env.REZICS_CHECK_REMOTE_CUSTODY_FILE;
  const checkId = process.env.REZICS_CHECK_REMOTE_CUSTODY_ID;
  const physicalRunId = process.env.REZICS_CHECK_PHYSICAL_RUN_ID;
  if (file === undefined && checkId === undefined && physicalRunId === undefined) return {};
  if (!file || !checkId || !physicalRunId) throw new Error('remote-check: incomplete per-physical custody binding');
  const admitted = readJsonFile<CheckRemoteRunCustody>(file);
  if (!admitted || admitted.physicalRunId !== physicalRunId || admitted.binding?.checkId !== checkId) {
    throw new Error('remote-check: per-physical custody was not admitted before host reservation');
  }
  const updateLimitCharacters = remoteRunCustodyUpdateLimit();
  const update = (
    operation: (current: CheckRemoteRunCustody, attempts: CheckRemoteAttempt[]) => CheckRemoteAttempt[],
  ): void => {
    const current = readJsonFile<CheckRemoteRunCustody>(file);
    if (
      !current ||
      current.version !== 1 ||
      current.physicalRunId !== physicalRunId ||
      current.binding?.checkId !== checkId ||
      JSON.stringify(current.binding.remoteArgv) !== JSON.stringify(command) ||
      !Array.isArray(current.attempts)
    )
      throw new Error('remote-check: per-physical custody does not match this exact check command');
    if (
      (current.binding.hostsFile !== undefined && current.binding.hostsFile !== hostsFile) ||
      (current.binding.returns !== undefined && JSON.stringify(current.binding.returns) !== JSON.stringify(returns))
    )
      throw new Error('remote-check: per-physical source or returns binding changed');
    const attempts = operation(current, [...current.attempts]);
    const terminal =
      attempts.length > 0 &&
      attempts.every((attempt) => attempt.status === 'terminal' || attempt.status === 'not-started');
    const status = terminal
      ? 'terminal'
      : attempts.some((attempt) => attempt.status === 'uncertain')
        ? 'uncertain'
        : 'running';
    writeAtomicJson(
      file,
      {
        ...current,
        binding: { ...current.binding, hostsFile, returns: [...returns] },
        status,
        attempts,
        updatedAt: new Date().toISOString(),
      },
      true,
      updateLimitCharacters,
    );
  };
  const findAttempt = (attempts: CheckRemoteAttempt[], physical: { host: string; run: string }): number => {
    const index = attempts.findIndex((attempt) => attempt.host === physical.host && attempt.id === physical.run);
    if (index < 0) throw new Error('remote-check: remote reservation is absent from per-physical custody');
    return index;
  };
  return {
    allocated: (physical) => {
      update((_current, attempts) => {
        const previous = attempts.find((attempt) => attempt.host === physical.host && attempt.id === physical.run);
        if (previous) {
          if (previous.status !== 'running') throw new Error('remote-check: remote reservation was already retired');
          return attempts;
        }
        return [
          ...attempts,
          { host: physical.host, id: physical.run, status: 'running', startedAt: new Date().toISOString() },
        ];
      });
    },
    completed: (receipt) => {
      update((_current, attempts) => {
        const index = findAttempt(attempts, receipt);
        const previous = attempts[index]!;
        const identity = { checkId, physicalRunId, host: receipt.host, run: receipt.run };
        const previousNative =
          previous.nativeReference === undefined
            ? previous.native
            : readRemoteRunEvidence(file, previous.nativeReference, identity, 'native');
        if (previous.nativeReference !== undefined && previousNative === undefined)
          throw new Error('remote-check: retained native evidence is unavailable');
        if (previousNative !== undefined && JSON.stringify(previousNative) !== JSON.stringify(receipt))
          throw new Error('remote-check: conflicting native receipt for one remote reservation');
        if (previous.settlement !== undefined || previous.settlementReference !== undefined) return attempts;
        const nativeReference = publishRemoteRunEvidence(file, identity, 'native', receipt);
        const { native: _native, ...retained } = previous;
        attempts[index] = {
          ...retained,
          status: 'terminal',
          nativeReference,
          endedAt: previous.endedAt ?? new Date().toISOString(),
        };
        return attempts;
      });
    },
    settled: (settlement) => {
      update((_current, attempts) => {
        const index = findAttempt(attempts, settlement);
        const previous = attempts[index]!;
        const native = settlement.native && parseRemotePhysicalRunReceipt(settlement.native);
        if (native && (native.host !== settlement.host || native.run !== settlement.run))
          throw new Error('remote-check: settlement native receipt identity mismatch');
        if (
          previous.native !== undefined &&
          native !== null &&
          JSON.stringify(previous.native) !== JSON.stringify(native)
        )
          throw new Error('remote-check: settlement replaced the native receipt');
        const identity = { checkId, physicalRunId, host: settlement.host, run: settlement.run };
        const previousNative =
          previous.nativeReference === undefined
            ? previous.native
            : readRemoteRunEvidence(file, previous.nativeReference, identity, 'native');
        if (native !== null && previous.nativeReference !== undefined && previousNative === undefined)
          throw new Error('remote-check: retained native evidence is unavailable');
        if (
          previousNative !== undefined &&
          native !== null &&
          JSON.stringify(previousNative) !== JSON.stringify(native)
        )
          throw new Error('remote-check: settlement replaced the native receipt');
        const preparationAbortReady =
          native === null &&
          previousNative === undefined &&
          remotePreparationAbortSettlementReady(settlement, { host: settlement.host, run: settlement.run });
        const nativeEvidence = native ?? previousNative;
        const nativeReference =
          nativeEvidence === undefined
            ? previous.nativeReference
            : publishRemoteRunEvidence(file, identity, 'native', nativeEvidence);
        const { native: _native, cleanup: _cleanup, ...settlementEvidence } = settlement;
        const settlementReference = publishRemoteRunEvidence(file, identity, 'settlement', settlementEvidence);
        const { native: _previousNative, settlement: _previousSettlement, ...retained } = previous;
        attempts[index] = {
          ...retained,
          status: native || preparationAbortReady ? 'terminal' : 'uncertain',
          ...(nativeReference ? { nativeReference } : {}),
          settlementReference,
          cleanup: settlement.cleanup,
          endedAt: previous.endedAt ?? new Date().toISOString(),
        };
        return attempts;
      });
    },
    notStarted: (physical, cleanup, reason) => {
      update((_current, attempts) => {
        const index = findAttempt(attempts, physical);
        const previous = attempts[index]!;
        if (previous.status !== 'running') throw new Error('remote-check: cannot retire a non-pending reservation');
        attempts[index] = {
          ...previous,
          status: 'not-started',
          ...(cleanup === null ? {} : { cleanup }),
          ...(reason === undefined ? {} : { reason: reason.slice(0, 512) }),
          endedAt: new Date().toISOString(),
        };
        return attempts;
      });
    },
  };
}

function cliPhysicalReceipt(receipt: RemotePhysicalRunReceipt): void {
  cliReceipt({ receipt });
}

function cliReceipt(value: object): void {
  const fd = process.env.REMOTE_CHECK_RECEIPT_FD;
  const nonce = process.env.REMOTE_CHECK_RECEIPT_NONCE;
  if (fd === undefined && nonce === undefined) return;
  if (fd !== '3' || !nonce) throw new Error('Invalid remote-check receipt channel');
  writeSync(3, JSON.stringify({ nonce, ...value }) + '\n');
}

if (import.meta.main) {
  const controller = new AbortController();
  let received: number | undefined;
  for (const [name, number] of [
    ['SIGINT', 2],
    ['SIGTERM', 15],
    ['SIGHUP', 1],
  ] as const) {
    process.on(name, () => {
      received ??= number;
      controller.abort();
    });
  }
  try {
    process.exitCode = await remoteCheck(await parse(process.argv.slice(2)), controller.signal);
  } catch (error) {
    if (error instanceof RemoteTransportError) {
      console.error(error.message);
      console.error('remote-check: transport failure marker');
      cliReceipt({ transportFailure: { schema: 1, message: error.message } });
      process.exitCode = REMOTE_TRANSPORT_FAILURE;
    } else if (error instanceof SlotRequestTooLarge) {
      console.error(error.message);
      process.exitCode = SLOT_REQUEST_TOO_LARGE;
    } else {
      if (!(error instanceof Aborted)) console.error(error instanceof Error ? error.message : error);
      process.exitCode =
        error instanceof Aborted
          ? 128 + (executionCancellation(executionCancellationFromEnvironment())?.signal ?? received ?? 15)
          : 1;
    }
  }
  if (received !== undefined) process.exitCode = 128 + received;
}
