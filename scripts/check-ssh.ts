#!/usr/bin/env bun
/**
 * One OpenSSH ControlMaster per configured check host, shared by every remote-check SSH and rsync path.
 *
 * Sockets live under a short owned directory: `$XDG_RUNTIME_DIR/rezics-ssh/<host>`, or `/tmp/rezics-ssh-<uid>/<host>`
 * when the runtime directory is unset (`REMOTE_CHECK_SSH_CONTROL_DIR` overrides). OpenSSH's unix_listener adds a
 * `.XXXXXXXXXX` suffix, so a path at or over 97 bytes fails; a long override or runtime directory relocates to a
 * hashed `/tmp/rs<uid>-<digest>` that still names one socket per host. Concurrent callers reuse that master.
 * Completing a run never `-O exit`s it. Only a refused or missing listener permits recovery, at most once per host per minute.
 * Recovery holds the exclusive lease flock through retirement; acquisition holds it shared before probing.
 */
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { processIdentity, terminateDetachedGroup, type RunnerIdentity } from './check-custody.ts';

export const CONTROL_MASTER = 'auto';
export const CONTROL_PERSIST = '10m';
export const SSH_CONTROL_DIR_MODE = 0o700;
/** A finished SSH operation gets 250 ms to close its own descendants before exact SIGKILL cleanup. */
export const SSH_OPERATION_CLEANUP_GRACE_MS = 250;
/**
 * ConnectTimeout bounds only the TCP connect; banner exchange, key exchange and authentication run unbounded. A cold
 * master on a loaded check host took 57 s on 2026-11-06, so the probe waits well past that before it gives up.
 */
export const DEFAULT_CONTROL_PROBE_TIMEOUT_MS = 90_000;
/** Bounds a local `-O check`; a timeout is not evidence that the master is gone. */
const CONTROL_CHECK_TIMEOUT_MS = 5_000;
/** Placement-probe recovery of one host's master is claimed at most this often, across remote-check processes. */
export const MASTER_RECOVERY_INTERVAL_MS = 60_000;
/** Consecutive placement-probe timeouts of this length report one environment event for the host. */
export const PLACEMENT_PROBE_TIMEOUT_EVENT_MS = 5 * 60_000;
const FLOCK_BUSY = 75;
/** Linux `sockaddr_un.sun_path` length, including the trailing NUL OpenSSH writes. */
export const UNIX_LISTENER_PATH_LIMIT = 108;
/** OpenSSH `unix_listener` temporary suffix `.XXXXXXXXXX`. */
export const UNIX_LISTENER_TMP_SUFFIX = 11;
/** Longest configured host name (`a-zA-Z0-9` plus hyphen, 64 characters after the first). */
export const SSH_HOST_NAME_MAX = 64;

export type SshControlHost = {
  readonly name: string;
  readonly address: string;
  readonly identity: string;
};

export type OwnedSshTransport<
  In extends Bun.SpawnOptions.Writable = Bun.SpawnOptions.Writable,
  Out extends Bun.SpawnOptions.Readable = Bun.SpawnOptions.Readable,
  Err extends Bun.SpawnOptions.Readable = Bun.SpawnOptions.Readable,
> = {
  readonly child: Bun.Subprocess<In, Out, Err>;
  readonly identity: RunnerIdentity | null;
};

export type OwnedSshTransportCleanup = { terminal: true } | { terminal: false; reason: string };

/** Start one SSH operation in a process group that cannot include its caller or a peer transport. */
export function spawnOwnedSshTransport<
  const In extends Bun.SpawnOptions.Writable = 'ignore',
  const Out extends Bun.SpawnOptions.Readable = 'pipe',
  const Err extends Bun.SpawnOptions.Readable = 'inherit',
>(argv: string[], options: Bun.SpawnOptions.SpawnOptions<In, Out, Err> = {}): OwnedSshTransport<In, Out, Err> {
  const child = Bun.spawn<In, Out, Err>(argv, { ...options, detached: true });
  const identity = processIdentity(child.pid);
  const caller = processIdentity();
  return {
    child,
    identity: identity?.group === child.pid && identity.group !== caller?.group ? identity : null,
  };
}

/** Bounded, identity-fenced cleanup of only this SSH invocation's descendants. */
export async function reapOwnedSshTransport(
  operation: OwnedSshTransport,
  graceMs = SSH_OPERATION_CLEANUP_GRACE_MS,
): Promise<OwnedSshTransportCleanup> {
  if (!operation.identity) {
    if ((await within(graceMs, operation.child.exited)) === null) {
      try {
        operation.child.kill('SIGTERM');
      } catch {
        // The exact spawn handle may already have exited.
      }
      if ((await within(1_000, operation.child.exited)) === null) {
        try {
          operation.child.kill('SIGKILL');
        } catch {
          // The exact spawn handle may already have exited.
        }
        if ((await within(1_000, operation.child.exited)) === null)
          return { terminal: false, reason: 'SSH client exit is unverified without its process identity' };
      }
    }
    return { terminal: false, reason: 'SSH descendants are unverified without a verifiable process-group identity' };
  }
  const result = await terminateDetachedGroup(operation.identity, graceMs);
  if (!result.terminal) return { terminal: false, reason: result.reason ?? 'SSH process group cleanup is unverified' };
  if ((await within(1_000, operation.child.exited)) === null)
    return { terminal: false, reason: 'SSH client exit was not observed after its process group emptied' };
  return { terminal: true };
}

export const SSH_DIAGNOSTIC_TAIL_BYTES = 4096;

/** Retain host aliases and SSH error text, never configured addresses, key paths or home-directory paths. */
export function scrubSshDiagnostic(host: SshControlHost, text: string): string {
  for (const secret of [host.address, host.address.split('@').at(-1)!, host.identity]
    .filter((secret) => Boolean(secret) && secret !== host.name)
    .sort((a, b) => b.length - a.length))
    text = text.replaceAll(secret, '[private]');
  return text
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[address]')
    .replace(/(?<![a-z0-9])(?:[a-f0-9]{0,4}:){2,}[a-f0-9:.%]+/gi, '[address]')
    .replace(/\/(?:home|Users|root)\/[^\s'"<>]+/g, '[private-path]')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '?');
}

/** Drain immediately and concurrently with stdout; only a bounded byte tail survives pipe backpressure. */
export function collectSshStderr(host: SshControlHost, stream: ReadableStream<Uint8Array>) {
  let tail = Buffer.alloc(0);
  let bytes = 0;
  const snapshot = () => ({
    stderrBytes: bytes,
    stderrTruncated: bytes > SSH_DIAGNOSTIC_TAIL_BYTES,
    stderrTail: scrubSshDiagnostic(host, tail.toString('utf8')),
  });
  const drained = (async () => {
    const reader = stream.getReader();
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        tail = Buffer.from(Buffer.concat([tail, Buffer.from(chunk.value)]).subarray(-SSH_DIAGNOSTIC_TAIL_BYTES));
      }
    } catch (error) {
      tail = Buffer.from(scrubSshDiagnostic(host, `stderr read unavailable: ${String(error)}`)).subarray(
        -SSH_DIAGNOSTIC_TAIL_BYTES,
      );
    } finally {
      reader.releaseLock();
    }
  })();
  return { snapshot, drained };
}

const HOST_NAME = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/;

function quote(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

function unixUserId(): number {
  const getuid = process.getuid;
  if (typeof getuid !== 'function') throw new Error('remote-check: SSH control directories require a Unix user id');
  return getuid.call(process);
}

/** True when OpenSSH can bind `path` and its temporary suffix inside `sun_path`. */
export function unixListenerFits(path: string): boolean {
  return Buffer.byteLength(path) + UNIX_LISTENER_TMP_SUFFIX < UNIX_LISTENER_PATH_LIMIT;
}

/**
 * Short owned directory that holds one control socket per configured host.
 * `runtimeDirectory` is `$XDG_RUNTIME_DIR`; without it the socket lives under `/tmp/rezics-ssh-<uid>`.
 */
export function controlSocketDirectoryPath(
  runtimeDirectory: string | undefined,
  uid: number | undefined,
  fallbackId = process.pid,
): string {
  if (runtimeDirectory) {
    if (!runtimeDirectory || runtimeDirectory.includes('\0'))
      throw new Error('remote-check: SSH control directory is invalid');
    return join(resolve(runtimeDirectory), 'rezics-ssh');
  }
  return `/tmp/rezics-ssh-${uid ?? fallbackId}`;
}

function relocateIfTooLong(directory: string, uid: number): string {
  if (unixListenerFits(join(directory, 'h'.repeat(SSH_HOST_NAME_MAX)))) return directory;
  const digest = createHash('sha256').update(directory).digest('hex').slice(0, 8);
  const relocated = `/tmp/rs${uid.toString(16)}-${digest}`;
  if (!unixListenerFits(join(relocated, 'h'.repeat(SSH_HOST_NAME_MAX)))) {
    throw new Error('remote-check: SSH control directory cannot fit a Unix socket path');
  }
  return relocated;
}

/** Directory that holds one control socket per configured host name, independent of worktree path length. */
export function sshControlDirectory(workspace: string, env: NodeJS.ProcessEnv = process.env): string {
  void workspace;
  const uid = unixUserId();
  const configured = env.REMOTE_CHECK_SSH_CONTROL_DIR;
  if (configured) {
    if (!configured || configured.includes('\0')) throw new Error('remote-check: SSH control directory is invalid');
    return relocateIfTooLong(resolve(configured), uid);
  }
  return relocateIfTooLong(controlSocketDirectoryPath(env.XDG_RUNTIME_DIR, uid), uid);
}

export function hostControlSocketPath(directory: string, hostName: string): string {
  if (!HOST_NAME.test(hostName)) throw new Error(`remote-check: SSH control host name is invalid: ${hostName}`);
  const path = join(directory, hostName);
  if (!unixListenerFits(path)) {
    throw new Error(
      `remote-check: SSH ControlPath exceeds the Unix socket path limit (${UNIX_LISTENER_PATH_LIMIT} bytes with OpenSSH's temporary suffix): ${path}`,
    );
  }
  return path;
}

export function ensureSshControlDirectory(directory: string, uid = unixUserId()): string {
  mkdirSync(directory, { recursive: true, mode: SSH_CONTROL_DIR_MODE });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== uid) {
    throw new Error(`remote-check: SSH control directory is not a user-owned directory: ${directory}`);
  }
  if ((info.mode & 0o777) !== SSH_CONTROL_DIR_MODE) chmodSync(directory, SSH_CONTROL_DIR_MODE);
  return directory;
}

function controlRoot(directory: string): string {
  return ensureSshControlDirectory(relocateIfTooLong(directory, unixUserId()));
}

function hostLockPath(directory: string, hostName: string, suffix: string): string {
  if (!HOST_NAME.test(hostName)) throw new Error(`remote-check: SSH control host name is invalid: ${hostName}`);
  return join(directory, `${hostName}.${suffix}`);
}

/** OpenSSH options for every operational SSH and rsync path, including probes, polling, heartbeat and cleanup. */
export function sshControlOptions(host: SshControlHost, directory: string): string[] {
  const root = controlRoot(directory);
  return [
    '-i',
    host.identity,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    'BatchMode=yes',
    '-o',
    'ConnectTimeout=15',
    '-o',
    'ServerAliveInterval=15',
    '-o',
    'ServerAliveCountMax=4',
    '-o',
    `ControlMaster=${CONTROL_MASTER}`,
    '-o',
    `ControlPersist=${CONTROL_PERSIST}`,
    '-o',
    `ControlPath=${hostControlSocketPath(root, host.name)}`,
  ];
}

/** Resolve `ssh` from the current PATH so tests and callers can inject a fake without a hashed lookup. */
export function sshExecutable(env: NodeJS.ProcessEnv = process.env): string {
  for (const directory of (env.PATH ?? '').split(':')) {
    if (!directory) continue;
    const candidate = join(directory, 'ssh');
    try {
      if (existsSync(candidate) && (lstatSync(candidate).mode & 0o111) !== 0) return candidate;
    } catch {
      continue;
    }
  }
  return 'ssh';
}

export function rsyncRemoteShell(host: SshControlHost, directory: string): string {
  return [sshExecutable(), ...sshControlOptions(host, directory)].map(quote).join(' ');
}

export function sshControlArgv(
  host: SshControlHost,
  directory: string,
  operation?: 'check' | 'exit',
  command?: string,
): string[] {
  const options = sshControlOptions(host, directory);
  const ssh = sshExecutable();
  if (operation) return [ssh, '-O', operation, ...options, host.address];
  if (command === undefined) throw new Error('remote-check: SSH command is missing');
  return [ssh, ...options, host.address, command];
}

async function within<T>(timeoutMs: number, work: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** A multiplexed peer can hold either pipe open even after the client's entire group has exited. */
export async function captureSshReply(argv: string[], timeoutMs: number) {
  const operation = spawnOwnedSshTransport<'ignore', 'pipe', 'pipe'>(argv, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env,
  });
  const { child } = operation;
  const pending = new Set<ReadableStreamDefaultReader<Uint8Array>>();
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    pending.add(reader);
    const decoder = new TextDecoder();
    let text = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return text + decoder.decode();
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      pending.delete(reader);
      reader.releaseLock();
    }
  };
  // Observe either pipe failing before exit and route it as a transport failure after cleanup.
  const output = Promise.all([read(child.stdout), read(child.stderr)]).then(
    ([stdout, stderr]) => ({ reply: { stdout, stderr }, readError: undefined }),
    () => ({ reply: null, readError: 'SSH output read failed' }),
  );
  try {
    const deadline = performance.now() + timeoutMs;
    let code: number | null;
    let cleanup: OwnedSshTransportCleanup;
    try {
      code = await within(timeoutMs, child.exited);
    } finally {
      // An owned proxy may itself be holding the pipe. Reap first, then spend only the remaining budget.
      cleanup = await reapOwnedSshTransport(operation);
    }
    const drainMs = Math.max(0, Math.min(SSH_OPERATION_CLEANUP_GRACE_MS, deadline - performance.now()));
    const result = cleanup.terminal ? await within(drainMs, output) : null;
    return { code, cleanup, reply: result?.reply ?? null, readError: result?.readError };
  } finally {
    // Cancellation is local to our readers. Never join the peer or treat a canceled read as EOF.
    for (const reader of pending) void reader.cancel().catch(() => {});
  }
}

export type MasterControlResult = { code: number; output: string; cleanupTerminal: boolean; timedOut?: boolean };

/** OpenSSH warns about a stale socket and then connects directly; the warning is not the failure. */
const MULTIPLEX_WARNING = /disabling multiplexing/;

function probeFailureDetail(output: string, code: number | null): string {
  const lines = output
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const line = lines.find((entry) => !MULTIPLEX_WARNING.test(entry)) ?? lines[0];
  if (line) return line;
  if (code === null) return 'control probe timed out';
  return `exit ${code}`;
}

/**
 * Removes a control socket that no master listens on. OpenSSH leaves the file behind when its master is killed, and
 * ControlMaster=auto then cannot bind the path again ("already exists, disabling multiplexing"): every later connection
 * is a full handshake until someone removes the file. Only a refused or missing listener qualifies; a timed-out check
 * leaves a possibly live master alone.
 */
async function removeDeadControlSocket(host: SshControlHost, directory: string): Promise<boolean> {
  const root = controlRoot(directory);
  const path = hostControlSocketPath(root, host.name);
  try {
    if (!lstatSync(path).isSocket()) return false;
  } catch {
    return false;
  }
  const result = await masterControl(host, root, 'check', CONTROL_CHECK_TIMEOUT_MS);
  if (!deadMasterEvidence(result)) return false;
  rmSync(path, { force: true });
  return true;
}

async function masterControl(
  host: SshControlHost,
  directory: string,
  operation: 'check' | 'exit',
  timeoutMs: number,
): Promise<MasterControlResult> {
  const { code, cleanup, reply } = await captureSshReply(sshControlArgv(host, directory, operation), timeoutMs);
  return {
    code: code ?? 255,
    output: reply ? reply.stdout + reply.stderr : '',
    cleanupTerminal: cleanup.terminal,
    ...(code === null || !reply ? { timedOut: true } : {}),
  };
}

/** True when the host's persisted master is alive and accepting multiplexed sessions. */
export async function hostMasterIsLive(host: SshControlHost, directory: string, timeoutMs = 1_000): Promise<boolean> {
  const result = await masterControl(host, directory, 'check', timeoutMs);
  return result.code === 0 && result.cleanupTerminal && !result.timedOut;
}

/**
 * Drop only a stale or lost master. Live masters stay up so other runs keep their connection.
 * OpenSSH `-O exit` is a no-op once the socket is already gone.
 */
export async function dropStaleHostMaster(host: SshControlHost, directory: string, timeoutMs = 1_000): Promise<void> {
  const root = controlRoot(directory);
  await withExclusiveLock(hostLockPath(root, host.name, 'lease'), async () => {
    const result = await masterControl(host, root, 'check', timeoutMs);
    if (!deadMasterEvidence(result)) return;
    await masterControl(host, root, 'exit', timeoutMs);
    await removeDeadControlSocket(host, root);
  });
}

function deadMasterEvidence(result: MasterControlResult): boolean {
  return (
    result.cleanupTerminal &&
    !result.timedOut &&
    result.code !== 0 &&
    /Connection refused|No such file or directory/.test(result.output)
  );
}

type FlockHold = { release: () => Promise<void> };

async function holdFlock(file: string, shared: boolean, blocking: boolean): Promise<FlockHold | null> {
  writeFileSync(file, '', { flag: 'a', mode: 0o600 });
  const child = Bun.spawn(
    [
      'flock',
      ...(shared ? ['-s'] : []),
      ...(blocking ? [] : ['-n']),
      '--no-fork',
      '-E',
      String(FLOCK_BUSY),
      file,
      'sh',
      '-c',
      'printf LOCKED\\n; exec cat >/dev/null',
    ],
    { stdin: 'pipe', stdout: 'pipe', stderr: 'ignore' },
  );
  const reader = child.stdout.getReader();
  const first = await reader.read();
  reader.releaseLock();
  if (first.done) {
    const code = await child.exited;
    if (code === FLOCK_BUSY) return null;
    throw new Error(`remote-check: flock failed for ${file} (exit ${code})`);
  }
  let released: Promise<void> | undefined;
  return {
    release() {
      return (released ??= (async () => {
        try {
          await child.stdin.end();
        } catch {
          // The helper may already have exited.
        }
        await child.exited;
      })());
    },
  };
}

async function withExclusiveLock<T>(file: string, work: () => T | Promise<T>, blocking = false): Promise<T | null> {
  const hold = await holdFlock(file, false, blocking);
  if (!hold) return null;
  try {
    return await work();
  } finally {
    await hold.release();
  }
}

function exclusiveLockIsHeld(file: string): boolean {
  if (!existsSync(file)) return false;
  const result = Bun.spawnSync(['flock', '-n', '-E', String(FLOCK_BUSY), file, 'true'], {
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'ignore',
  });
  if (result.exitCode === FLOCK_BUSY) return true;
  if (result.exitCode !== 0) {
    throw new Error(`remote-check: flock inspect failed for ${file} (exit ${result.exitCode})`);
  }
  return false;
}

const CONTROL_OK = 'REMOTE_CHECK_CONTROL_OK';

export type HostControlLease = {
  readonly host: SshControlHost;
  readonly directory: string;
  readonly socketPath: string;
  readonly connectionMs: number;
};

type HeldLease = {
  count: number;
  host: SshControlHost;
  directory: string;
  unlock: () => Promise<void>;
};

const liveLeases = new Map<string, HeldLease>();

function leaseKey(directory: string, hostName: string): string {
  return `${resolve(directory)}\0${hostName}`;
}

export function activeHostControlCount(directory: string, hostName: string): number {
  return liveLeases.get(leaseKey(directory, hostName))?.count ?? 0;
}

/** True when this process or another remote-check process holds a run lease on the host master. */
export function hostControlLeaseIsHeld(directory: string, hostName: string): boolean {
  const root = controlRoot(directory);
  if (activeHostControlCount(root, hostName) > 0) return true;
  return exclusiveLockIsHeld(hostLockPath(root, hostName, 'lease'));
}

export function reportConnectionWork(hostName: string, started: number, recovered = false): void {
  const recoveredMark = recovered ? ', recovered stale master' : '';
  console.error(
    `remote-check: connection ${((performance.now() - started) / 1000).toFixed(3)} s on ${hostName}${recoveredMark}`,
  );
}

function readRecoveryStamp(path: string): number | undefined {
  try {
    const value = Number(readFileSync(path, 'utf8').trim());
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Retire only an affirmatively dead listener while excluding every in-process and cross-process lease. */
export async function recoverHungHostMaster(
  host: SshControlHost,
  directory: string,
  now = Date.now(),
  timeoutMs = 1_000,
): Promise<boolean> {
  const root = controlRoot(directory);
  const claimed = await withExclusiveLock(hostLockPath(root, host.name, 'lease'), async () => {
    const stampPath = hostLockPath(root, host.name, 'recovered-at');
    const last = readRecoveryStamp(stampPath);
    if (last !== undefined && now - last < MASTER_RECOVERY_INTERVAL_MS) return false;
    const result = await masterControl(host, root, 'check', timeoutMs);
    // A slow or failing control check is uncertainty. Neither authorizes cutting a multiplexed session.
    if (!deadMasterEvidence(result)) return false;
    await masterControl(host, root, 'exit', timeoutMs);
    await removeDeadControlSocket(host, root);
    writeFileSync(stampPath, `${now}\n`);
    return true;
  });
  return claimed === true;
}

type ProbeTimeoutState = { firstAt: number; reported: boolean };

function readProbeTimeoutState(path: string): ProbeTimeoutState | undefined {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<ProbeTimeoutState>;
    const firstAt = parsed.firstAt;
    if (typeof firstAt !== 'number' || !Number.isSafeInteger(firstAt) || firstAt < 0) return undefined;
    return { firstAt, reported: parsed.reported === true };
  } catch {
    return undefined;
  }
}

export function placementProbeTimeoutEvent(hostName: string, error: string): string {
  return `remote-check: environment: check host ${hostName} skipped for probe timeouts: ${error}`;
}

/** Record a placement-probe timeout. After five minutes in a row, returns one environment event line. */
export async function notePlacementProbeTimeout(
  directory: string,
  hostName: string,
  error: string,
  now = Date.now(),
): Promise<string | null> {
  const root = controlRoot(directory);
  const statePath = hostLockPath(root, hostName, 'probe-timeouts');
  const event = await withExclusiveLock(
    hostLockPath(root, hostName, 'probe-timeouts.lock'),
    () => {
      let state = readProbeTimeoutState(statePath);
      if (!state || state.firstAt > now) state = { firstAt: now, reported: false };
      let line: string | null = null;
      if (!state.reported && now - state.firstAt >= PLACEMENT_PROBE_TIMEOUT_EVENT_MS) {
        state.reported = true;
        line = placementProbeTimeoutEvent(hostName, error);
      }
      writeFileSync(statePath, JSON.stringify(state));
      return line;
    },
    true,
  );
  return event ?? null;
}

export async function clearPlacementProbeTimeout(directory: string, hostName: string): Promise<void> {
  const root = controlRoot(directory);
  const statePath = hostLockPath(root, hostName, 'probe-timeouts');
  if (!existsSync(statePath)) return;
  await withExclusiveLock(
    hostLockPath(root, hostName, 'probe-timeouts.lock'),
    () => {
      try {
        unlinkSync(statePath);
      } catch {
        // Already gone.
      }
    },
    true,
  );
}

/**
 * Verify the host master before upload or run work uses it. A dead socket is dropped once and the next auto
 * connection creates a replacement. Callers hold a lease so a completed run cannot `-O exit` a shared master.
 */
export async function acquireHostControl(
  host: SshControlHost,
  directory: string,
  timeoutMs = DEFAULT_CONTROL_PROBE_TIMEOUT_MS,
): Promise<HostControlLease> {
  const root = controlRoot(directory);
  const started = performance.now();
  const recovered = await withExclusiveLock(hostLockPath(root, host.name, 'lease'), () =>
    removeDeadControlSocket(host, root),
  );
  const lock = await holdFlock(hostLockPath(root, host.name, 'lease'), true, true);
  if (!lock) throw new Error(`remote-check: SSH lease lock failed for ${host.name}`);
  let adopted = false;
  try {
    let lastDetail = 'control probe failed';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      // The shared lease spans probe startup and the entire run; retirement cannot race successful admission.
      const { code, cleanup, reply, readError } = await captureSshReply(
        sshControlArgv(host, root, undefined, `# REMOTE_CHECK_CONTROL_PROBE\nprintf '${CONTROL_OK}\\n'`),
        timeoutMs,
      );
      if (!cleanup.terminal) {
        const result = code === null ? 'control probe timed out' : `control probe exited ${code}`;
        throw new Error(
          `remote-check: connection to ${host.name} failed during control probe: ${result}; ${cleanup.reason}`,
        );
      }
      if (!reply) {
        lastDetail = readError ?? 'control probe output timed out';
        if (code !== null) lastDetail += ` (exit ${code})`;
        continue;
      }
      const text = reply.stdout + reply.stderr;
      if (code === 0 && text.includes(CONTROL_OK)) {
        const key = leaseKey(root, host.name);
        const held = liveLeases.get(key);
        if (held) {
          held.count += 1;
          await lock.release();
        } else liveLeases.set(key, { count: 1, host, directory: root, unlock: () => lock.release() });
        adopted = true;
        reportConnectionWork(host.name, started, recovered === true);
        return {
          host,
          directory: root,
          socketPath: hostControlSocketPath(root, host.name),
          connectionMs: performance.now() - started,
        };
      }
      lastDetail = probeFailureDetail(text, code);
    }
    throw new Error(`remote-check: connection to ${host.name} failed during control probe: ${lastDetail}`);
  } finally {
    if (!adopted) await lock.release();
  }
}

/**
 * Release this caller's claim on the host master. The persisted ControlMaster stays for other runs; ControlPersist
 * reaps it after idle. Never `-O exit` here. Waits until the cross-process lease flock is dropped so a later
 * recoverHungHostMaster cannot see a released run as still holding the master.
 */
export async function releaseHostControl(lease: HostControlLease): Promise<void> {
  const key = leaseKey(lease.directory, lease.host.name);
  const held = liveLeases.get(key);
  if (!held) return;
  held.count -= 1;
  if (held.count > 0) return;
  liveLeases.delete(key);
  await held.unlock();
}

/** Test seam: forget in-process lease counts without touching a live OpenSSH master. */
export async function resetHostControlLeases(): Promise<void> {
  const held = [...liveLeases.values()];
  liveLeases.clear();
  await Promise.all(held.map((entry) => entry.unlock()));
}
