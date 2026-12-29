#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  createReadStream,
  existsSync,
  fchmodSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { acquireDirectoryLease, acquireDirectoryLeaseWaiting } from './directory-lease.ts';

const MANIFEST_FILE = 'manifest.json';
const PACK_FILE = 'snapshot.pack';
const CACHE_DIRECTORY = '.temp/remote-check-git-cache';
// One current owned envelope; native Git object and pack formats retain their external identities.
const FORMAT = 'rezics-native-git-snapshot-v1';
const OBJECT_FORMATS = ['sha1', 'sha256'] as const;
// Leave room for the fixed metadata in the existing 4 KiB cache manifest limit, including SHA-256 repositories.
const MAX_ADDITIONAL_SHALLOW_COMMITS = 48;
export const CHECK_GIT_PACK_SHALLOW_COMMITS = 1;
export const CHECK_GIT_PACK_BASE_PARENTS = 1;
// Dozens of workers pack concurrently on a loaded host; two minutes was too short at load 70.
const GIT_OPERATION_TIMEOUT_MS = 600_000;
export const CHECK_GIT_FETCH_FAILED_BEFORE_PUBLICATION = 'check-git: preparation failed before publication';
export const CHECK_GIT_RUN_IDENTITY_IN_USE_EXIT = 73;

type ObjectFormat = (typeof OBJECT_FORMATS)[number];
type PackHistory = {
  additionalShallowCommits?: string[];
  // The selected merge base is still the comparison identity, but is not itself a cut.
  keepBaseParents?: true;
};
type Manifest = {
  format: typeof FORMAT;
  objectFormat: ObjectFormat;
  head: string;
  indexTree: string;
  dev: string | null;
  shallow: string;
  pack: PackHistory & { file: typeof PACK_FILE; bytes: number; sha256: string };
};

export type CheckGitPublication = Omit<Manifest, 'pack'> & { remote: { ref: string; commit: string } };
const CHECK_GIT_ORIGIN = 'https://github.com/rezics/rezics-next.git';

function shell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** The store lock serializes ref changes and per-run lock-file lifecycle; checkout is per-run. */
export function fetchCheckGitScript(
  publication: CheckGitPublication,
  checkout: string,
  store: string,
  origin = CHECK_GIT_ORIGIN,
): string {
  const { head, indexTree, dev, shallow, objectFormat, remote } = publication;
  if (
    publication.format !== FORMAT ||
    !(OBJECT_FORMATS as readonly string[]).includes(objectFormat) ||
    !/^refs\/checks\/[a-zA-Z0-9-]+$/.test(remote.ref) ||
    ![head, indexTree, shallow, remote.commit, ...(dev ? [dev] : [])].every((id) => validObjectId(id, objectFormat))
  )
    throw new Error('check-git: invalid published snapshot');
  const run = basename(checkout);
  if (!/^[a-zA-Z0-9-]+$/.test(run)) throw new Error('check-git: invalid run identity');
  const storePath = resolve(store);
  const rootPath = resolve(checkout);
  const lock = `${storePath}.lock`;
  const preparingDir = `${storePath}.preparing`;
  const preparing = `${preparingDir}/${run}`;
  const gcBody = `set -eu
store=${shell(storePath)}
root=${shell(rootPath)}
preparing_dir=${shell(preparingDir)}
if [ ! -f "$store/gc.timestamp" ] || [ "$(date +%s)" -gt "$(($(stat -c %Y "$store/gc.timestamp" 2>/dev/null || echo 0) + 86400))" ]; then
  mkdir -p "$preparing_dir"
  git --git-dir="$store" for-each-ref --format='%(refname)' refs/check-runs/ | while read -r ref; do
    case "$ref" in refs/check-runs/[a-zA-Z0-9-]*) ;; *) continue ;; esac
    run="$(basename "$ref")"
    published="$(dirname "$root")/$run"
    if [ -e "$published" ] || [ -L "$published" ]; then continue; fi
    pin="$preparing_dir/$run"
    exec 7>>"$pin"
    if flock -n 7; then
      if [ ! -e "$published" ] && [ ! -L "$published" ]; then
        rm -f -- "$pin"
        git --git-dir="$store" update-ref -d "$ref"
      fi
    fi
    exec 7>&-
  done
  git --git-dir="$store" gc --quiet --prune=7.days.ago
  touch "$store/gc.timestamp"
fi
`;
  return `# REMOTE_CHECK_GITHUB_FETCH
set -eu
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0
store=${shell(storePath)}
root=${shell(rootPath)}
lock=${shell(lock)}
preparing_dir=${shell(preparingDir)}
preparing=${shell(preparing)}
mkdir -p ${shell(dirname(storePath))} "$(dirname "$root")"
store_fetch_started=$(python3 -c 'import time; print(time.monotonic_ns())')
exec 9>>"$lock"
flock -x 9
mkdir -p "$preparing_dir"
if [ -e "$root" ] || [ -L "$root" ]; then
  echo 'check-git: run identity is already published' >&2
  exit ${CHECK_GIT_RUN_IDENTITY_IN_USE_EXIT}
fi
exec 8>>"$preparing"
if ! flock -n 8; then
  echo 'check-git: run identity is already active' >&2
  exit ${CHECK_GIT_RUN_IDENTITY_IN_USE_EXIT}
fi
stage=''
prep_owned=1
published=0
store_locked=1
cleanup() {
  result=$?
  trap - EXIT
  cleanup_ok=1
  if [ -n "$stage" ]; then rm -rf -- "$stage" || cleanup_ok=0; fi
  if [ "$store_locked" -eq 0 ]; then
    if flock -x 9; then store_locked=1; else cleanup_ok=0; fi
  fi
  if [ "$prep_owned" -eq 1 ] && [ "$store_locked" -eq 1 ]; then
    exec 8>&- || cleanup_ok=0
    rm -f -- "$preparing" || cleanup_ok=0
    prep_owned=0
  fi
  if [ "$store_locked" -eq 1 ]; then
    flock -u 9 || cleanup_ok=0
    store_locked=0
  fi
  if [ "$published" -eq 0 ] && [ "$result" -ne 0 ] && [ "$cleanup_ok" -eq 1 ] && [ ! -e "$root" ] && [ ! -L "$root" ]; then
    printf '%s\\n' 'check-git: preparation failed before publication' >&2
  fi
  exit "$result"
}
trap cleanup EXIT
if [ ! -d "$store" ]; then git init --bare --quiet --template= --object-format=${objectFormat} "$store"; fi
if git --git-dir="$store" -c gc.auto=0 fetch --no-tags --no-write-fetch-head ${shell(origin)} ${shell(`+${remote.ref}:refs/check-runs/${run}`)}; then :; else fetch_status=$?; exit "$fetch_status"; fi
test "$(git --git-dir="$store" rev-parse ${shell(`refs/check-runs/${run}`)})" = ${shell(remote.commit)}
test "$(git --git-dir="$store" rev-parse ${shell(`${remote.commit}^{tree}`)})" = ${shell(indexTree)}
git --git-dir="$store" cat-file -e ${shell(`${head}^{commit}`)}
${dev ? `git --git-dir="$store" cat-file -e ${shell(`${dev}^{commit}`)}` : ''}
store_locked=0
flock -u 9
store_fetch_finished=$(python3 -c 'import time; print(time.monotonic_ns())')
printf 'REMOTE_CHECK_PHASE\\tshared-store lock/fetch\\t%s\\n' "$((store_fetch_finished - store_fetch_started))"
checkout_started=$(python3 -c 'import time; print(time.monotonic_ns())')
stage=$(mktemp -d "$root.fetch-XXXXXX")
git init --quiet --template= --object-format=${objectFormat} "$stage"
printf '%s\\n' "$store/objects" > "$stage/.git/objects/info/alternates"
printf '%s\\n' ${shell(shallow)} > "$stage/.git/shallow"
git -C "$stage" config core.logAllRefUpdates false
git -C "$stage" update-ref refs/heads/check-snapshot ${shell(head)}
${dev ? `git -C "$stage" update-ref refs/heads/dev ${shell(dev)}` : ''}
git -C "$stage" update-ref refs/rezics-check/staged-index ${shell(indexTree)}
git -C "$stage" symbolic-ref HEAD refs/heads/check-snapshot
git -C "$stage" read-tree ${shell(indexTree)}
git -C "$stage" checkout-index --all --force
test "$(git -C "$stage" rev-parse HEAD)" = ${shell(head)}
test "$(git -C "$stage" write-tree)" = ${shell(indexTree)}
${dev ? `test "$(git -C "$stage" merge-base HEAD dev)" = ${shell(shallow)}` : ''}
mkdir -p "$stage/.git/info"
printf '%s\\n' '/.alive' '/.bun-install-complete' '/.remote-check-slot-count' '/bun-runtime-transpiler-cache/' '/command-phases.tsv' '/command-started' '/exit-status' >> "$stage/.git/info/exclude"
mv -T -- "$stage" "$root"
stage=''
published=1
checkout_finished=$(python3 -c 'import time; print(time.monotonic_ns())')
printf 'REMOTE_CHECK_PHASE\\tcheckout\\t%s\\n' "$((checkout_finished - checkout_started))"
flock -x 9
store_locked=1
exec 8>&-
rm -f -- "$preparing"
prep_owned=0
store_locked=0
flock -u 9
trap - EXIT
exec 9>&-
flock -x ${shell(lock)} sh -c ${shell(gcBody)} || echo 'check-git: store age pruning deferred' >&2
`;
}

const CHECK_REF = /^refs\/checks\/[a-zA-Z0-9-]+$/;
const RELEASE_TIMEOUT_MS = 10_000;
const PUBLICATION_AUTHORITY_TIMEOUT_MS = 10_000;
const RAW_GIT_GRAPH = { GIT_NO_REPLACE_OBJECTS: '1', GIT_GRAFT_FILE: '' };
export const CHECK_GIT_RELEASE_RETRY_MS = 60_000;
type GitPushOutcome = {
  kind: 'deadline' | 'exit' | 'signal' | 'execution';
  operation?: string;
  exitCode: number | null;
  signal: string | null;
  deadlineMs: number;
  elapsedMs: number;
  stderr: string;
};
class GitPushError extends Error {
  constructor(readonly outcome: GitPushOutcome) {
    super(
      `check-git: check ref ${outcome.operation ?? 'push'} ${outcome.kind === 'deadline' ? 'deadline exceeded' : 'failed'} (exit ${outcome.exitCode}${outcome.signal ? `, ${outcome.signal}` : ''}; elapsed ${outcome.elapsedMs}ms; deadline ${outcome.deadlineMs}): ${outcome.stderr}`,
    );
  }
}
type OwnedPublication = CheckGitPublication & {
  ownership: {
    origin: string | null;
    createdAt: number;
    state: 'active' | 'retained' | 'releasable';
    release?: {
      requestedAt: number;
      attempts: number;
      retryAt?: number;
      failure?: GitPushOutcome;
      firstFailure?: GitPushOutcome;
      blocked?: { kind: 'replaced'; observedCommit: string; observedAt: number };
    };
  };
};
type PublicationOptions = {
  ref: string;
  retain?: boolean;
  deadlineMs?: number;
  /** Controlled-clock seams; production uses one absolute preparation deadline. */
  now?: () => number;
  backoff?: (ms: number) => Promise<void>;
};

const PUBLICATION_JOURNAL_NAME = /^[a-zA-Z0-9-]+\.json$/;

function publicationDirectory(workspace: string): string {
  return join(resolve(workspace), '.temp/check-git-publications');
}

function publicationRecord(workspace: string, ref: string): string {
  return join(publicationDirectory(workspace), `${ref.slice('refs/checks/'.length)}.json`);
}

/** Keep the owning checkout while any exact or unclassified publication journal remains. */
export function hasCheckGitPublicationJournals(workspace: string): boolean {
  const directory = publicationDirectory(workspace);
  try {
    return (
      !lstatSync(directory).isDirectory() || readdirSync(directory).some((name) => PUBLICATION_JOURNAL_NAME.test(name))
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

function originUrl(workspace: string, direction: 'fetch' | 'push', timeoutMs = 2000): string | null {
  if (timeoutMs <= 0) return null;
  try {
    const flags = direction === 'push' ? ['--push', '--all'] : ['--all'];
    const result = Bun.spawnSync(['git', 'remote', 'get-url', ...flags, 'origin'], {
      cwd: workspace,
      env: transportEnvironment({}),
      stdout: 'pipe',
      stderr: 'ignore',
      timeout: Math.min(2000, timeoutMs),
    });
    const url = result.stdout.toString().replace(/\n$/, '');
    return result.exitCode === 0 && url && !/[\r\n]/.test(url) ? url : null;
  } catch {
    return null;
  }
}
function originIdentity(url: string | null): string | null {
  return url === null ? null : createHash('sha256').update(url).digest('hex');
}

function httpsExcludedByGitPolicy(): boolean {
  const allowed = process.env.GIT_ALLOW_PROTOCOL;
  return allowed !== undefined && !allowed.split(':').includes('https');
}

function savePublication(path: string, record: OwnedPublication): void {
  const temporary = `${path}.${process.pid}.pending`;
  writeFileSync(temporary, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  renameSync(temporary, path);
}

function transportDiagnostic(value: unknown): string {
  let message = String(value).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
  message = message.replace(/https?:\/\/[^\s'"<>]+/gi, (url) => {
    try {
      const parsed = new URL(url);
      return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch {
      return '[redacted URL]';
    }
  });
  message = message.replace(
    /((?:authorization|password|passwd|token|secret|credential)[\w-]*\s*[:=]\s*|bearer\s+|basic\s+)(?:(?:bearer|basic)\s+)?[^\s,;]+/gi,
    '$1[redacted]',
  );
  for (const [key, secret] of Object.entries(process.env)) {
    if (secret && secret.length >= 4 && /TOKEN|PASSWORD|SECRET|CREDENTIAL/i.test(key))
      message = message.replaceAll(secret, '[redacted]');
  }
  return message.slice(-8192);
}

/** Only an exact recorded candidate can be deleted; retained runs require controller settlement. */
export async function releaseCheckGit(
  workspace: string,
  manifestPath: string,
  options: { settled?: boolean; deadlineMs?: number } = {},
): Promise<void> {
  let owned: { path: string; record: OwnedPublication } | undefined;
  let lease: ReturnType<typeof acquireDirectoryLeaseWaiting> | undefined;
  const deadlineMs = options.deadlineMs ?? Date.now() + RELEASE_TIMEOUT_MS;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as CheckGitPublication;
    if (!manifest.remote || !CHECK_REF.test(manifest.remote.ref)) return;
    const path = publicationRecord(workspace, manifest.remote.ref);
    lease = acquireDirectoryLeaseWaiting(`${path}.release.lease`, Math.max(0, deadlineMs - Date.now()));
    if (!existsSync(path)) return;
    const info = lstatSync(path);
    if (!info.isFile() || info.size > 16_384) return;
    const record = JSON.parse(readFileSync(path, 'utf8')) as OwnedPublication;
    if (
      !(OBJECT_FORMATS as readonly string[]).includes(record.objectFormat) ||
      !record.ownership ||
      !['active', 'retained', 'releasable'].includes(record.ownership.state)
    )
      return;
    const pushOrigin = originUrl(workspace, 'push', deadlineMs - Date.now());
    if (
      record.remote.ref !== manifest.remote.ref ||
      record.remote.commit !== manifest.remote.commit ||
      !validObjectId(record.remote.commit, record.objectFormat) ||
      pushOrigin === null ||
      record.ownership.origin !== originIdentity(pushOrigin)
    )
      return;
    if (record.ownership.state === 'retained' && !options.settled) return;
    if (record.ownership.release?.blocked?.kind === 'replaced') return;
    record.ownership.state = 'releasable';
    record.ownership.release = {
      ...record.ownership.release,
      requestedAt: record.ownership.release?.requestedAt ?? Date.now(),
      attempts: (record.ownership.release?.attempts ?? 0) + 1,
    };
    owned = { path, record };
    savePublication(path, record);
    if (record.ownership.release.attempts > 1) {
      if (originUrl(workspace, 'fetch', deadlineMs - Date.now()) !== pushOrigin)
        throw new Error('check-git: fetch origin differs from the recorded push origin');
      const observed = await observeRemoteRef(workspace, record.remote.ref, deadlineMs);
      if (observed === null) {
        rmSync(path, { force: true });
        return;
      }
      if (observed !== record.remote.commit) {
        record.ownership.release.blocked = { kind: 'replaced', observedCommit: observed, observedAt: Date.now() };
        savePublication(path, record);
        return;
      }
    }
    await pushCheckGit(
      workspace,
      [`--force-with-lease=${record.remote.ref}:${record.remote.commit}`, `:${record.remote.ref}`],
      {},
      deadlineMs,
    );
    rmSync(path, { force: true });
  } catch (error) {
    if (!owned && (error as NodeJS.ErrnoException).code === 'ENOENT') return;
    if (owned) {
      const release = owned.record.ownership.release!;
      release.retryAt = Date.now() + CHECK_GIT_RELEASE_RETRY_MS;
      release.failure =
        error instanceof GitPushError
          ? error.outcome
          : {
              kind: 'execution',
              exitCode: null,
              signal: null,
              deadlineMs,
              elapsedMs: 0,
              stderr: transportDiagnostic(error).slice(-2048),
            };
      release.firstFailure ??= release.failure;
      try {
        savePublication(owned.path, owned.record);
      } catch {
        /* Existing exact custody remains authoritative. */
      }
    }
    console.error(`check-git: ref cleanup deferred: ${transportDiagnostic(error)}`);
  } finally {
    lease?.release();
  }
}

/** Dispose of one historical local journal after its owner has proven the original publisher exited. */
export async function abandonUnpublishedCheckGit(
  workspace: string,
  expected: { ref: string; commit: string; head: string; indexTree: string },
  pin: () => Promise<void>,
): Promise<void> {
  if (!CHECK_REF.test(expected.ref)) throw new Error('check-git: invalid historical publication ref');
  const directory = publicationDirectory(workspace);
  const deadlineMs = Date.now() + RELEASE_TIMEOUT_MS;
  const path = publicationRecord(workspace, expected.ref);
  const exists = (file: string) => lstatSync(file, { throwIfNoEntry: false });
  const owned = (info: Stats) =>
    (info.mode & 0o077) === 0 && (typeof process.getuid !== 'function' || info.uid === process.getuid());
  const dir = exists(directory);
  if (!dir) return;
  if (!dir.isDirectory() || !owned(dir) || !isDirectory(dirname(directory)))
    throw new Error('check-git: historical publication journal directory is unsafe');
  const lease = acquireDirectoryLeaseWaiting(`${path}.release.lease`, Math.max(0, deadlineMs - Date.now()));
  try {
    const info = exists(path);
    if (!info) return;
    if (!info.isFile() || info.nlink !== 1 || info.size > 16_384 || !owned(info))
      throw new Error('check-git: historical publication journal is unsafe');
    const bytes = readFileSync(path);
    const record = JSON.parse(bytes.toString('utf8')) as OwnedPublication;
    const push = originUrl(workspace, 'push', deadlineMs - Date.now());
    if (
      record.format !== FORMAT ||
      !(OBJECT_FORMATS as readonly string[]).includes(record.objectFormat) ||
      !validObjectId(expected.commit, record.objectFormat) ||
      record.head !== expected.head ||
      record.indexTree !== expected.indexTree ||
      record.remote?.ref !== expected.ref ||
      record.remote.commit !== expected.commit ||
      record.ownership?.state !== 'retained' ||
      record.ownership.release ||
      !push ||
      record.ownership.origin !== originIdentity(push) ||
      originUrl(workspace, 'fetch', deadlineMs - Date.now()) !== push
    )
      throw new Error('check-git: historical publication journal differs from the exact retained source and origin');
    if ((await observeRemoteRef(workspace, expected.ref, deadlineMs)) !== null)
      throw new Error('check-git: historical publication is still advertised by origin');
    if (!readFileSync(path).equals(bytes)) throw new Error('check-git: historical publication journal changed');
    await pin();
    rmSync(path);
  } finally {
    lease.release();
  }
}

export type CheckGitSweepResult = { visited: number; remaining: boolean };
/** A durable filename cursor rotates the bounded journal page across calls and process restarts. */
export async function sweepCheckGit(
  workspace: string,
  now = Date.now(),
  options: { deadlineMs?: number; limit?: number; signal?: AbortSignal } = {},
): Promise<CheckGitSweepResult> {
  const deadlineMs = Math.min(Date.now() + RELEASE_TIMEOUT_MS, options.deadlineMs ?? Infinity);
  const directory = publicationDirectory(workspace);
  const pattern = PUBLICATION_JOURNAL_NAME;
  const cursorPath = join(directory, '.sweep-cursor');
  let visited = 0;
  let lease: ReturnType<typeof acquireDirectoryLease> | undefined;
  try {
    const info = lstatSync(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) return { visited, remaining: true };
    if (httpsExcludedByGitPolicy() && originUrl(workspace, 'push', deadlineMs - Date.now())?.startsWith('https://'))
      return { visited, remaining: readdirSync(directory).some((name) => pattern.test(name)) };
    lease = acquireDirectoryLease(join(directory, '.sweep.lease'));
    const names = readdirSync(directory)
      .filter((name) => pattern.test(name))
      .sort();
    let cursor = '';
    try {
      const info = lstatSync(cursorPath);
      if (info.isFile() && !info.isSymbolicLink() && info.size <= 1024) {
        const saved = readFileSync(cursorPath, 'utf8').trim();
        if (pattern.test(saved)) cursor = saved;
      }
    } catch {
      /* Start the bounded page at its beginning. */
    }
    const ordered = [...names.filter((name) => name > cursor), ...names.filter((name) => name <= cursor)];
    for (const name of ordered) {
      if (visited >= Math.min(32, options.limit ?? 32) || Date.now() >= deadlineMs || options.signal?.aborted) break;
      visited++;
      // Advance before transport, including malformed/symlink entries, so one slow entry cannot starve later owners.
      const pending = `${cursorPath}.${process.pid}.pending`;
      writeFileSync(pending, name + '\n', { mode: 0o600 });
      renameSync(pending, cursorPath);
      const path = join(directory, name);
      try {
        const info = lstatSync(path);
        if (!info.isFile() || info.isSymbolicLink() || info.size > 16_384) continue;
        const record = JSON.parse(readFileSync(path, 'utf8')) as OwnedPublication;
        const retryAt = record.ownership?.release?.retryAt ?? record.ownership?.createdAt + CHECK_GIT_RELEASE_RETRY_MS;
        if (
          !CHECK_REF.test(record.remote.ref) ||
          name !== `${record.remote.ref.slice('refs/checks/'.length)}.json` ||
          record.ownership?.state !== 'releasable' ||
          record.ownership.release?.blocked?.kind === 'replaced' ||
          !Number.isFinite(retryAt) ||
          retryAt > now
        )
          continue;
        await releaseCheckGit(workspace, path, { deadlineMs });
      } catch {
        /* Unknown custody remains present and cannot authorize removal. */
      }
    }
    return { visited, remaining: readdirSync(directory).some((name) => pattern.test(name)) };
  } catch (error) {
    return { visited, remaining: (error as NodeJS.ErrnoException).code !== 'ENOENT' };
  } finally {
    lease?.release();
  }
}

async function observeRemoteRef(workspace: string, ref: string, deadlineMs: number): Promise<string | null> {
  const result = await gitTransport(
    workspace,
    ['ls-remote', '--exit-code', '--refs', 'origin', ref],
    {},
    deadlineMs,
    Date.now,
    [0, 2],
  );
  if (result.code === 2 && result.stdout.trim() === '') return null;
  const rows = result.stdout.trim().split('\n');
  if (result.code !== 0 || rows.length !== 1 || rows[0]!.split(/\s+/)[1] !== ref)
    throw new Error('check-git: exact remote ref observation is unavailable');
  const commit = rows[0]!.split(/\s+/)[0]!;
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit))
    throw new Error('check-git: exact remote object identity is unavailable');
  return commit;
}

async function publicCheckOrigin(
  workspace: string,
  { objectFormat, head, dev, indexTree }: Pick<Manifest, 'objectFormat' | 'head' | 'dev' | 'indexTree'>,
  deadlineMs: number,
  now: () => number,
): Promise<string> {
  const authorityDeadline = Math.min(deadlineMs, now() + PUBLICATION_AUTHORITY_TIMEOUT_MS);
  const origin = originUrl(workspace, 'push', authorityDeadline - now());
  if (origin?.startsWith('https://') && httpsExcludedByGitPolicy())
    throw new Error('check-git: Git protocol policy excludes the HTTPS origin');
  const localFixture = origin && process.env.NODE_ENV === 'test' && isAbsolute(origin) && isDirectory(origin);
  if (
    !origin ||
    (origin !== CHECK_GIT_ORIGIN && !localFixture) ||
    originUrl(workspace, 'fetch', authorityDeadline - now()) !== origin
  )
    throw new Error('check-git: public origin authority is unavailable');

  const inspect = async (args: string[]) =>
    (await gitTransport(workspace, args, RAW_GIT_GRAPH, authorityDeadline, now)).stdout.trim();
  const branches = await inspect(['ls-remote', '--exit-code', '--refs', '--heads', 'origin']);
  const tips = branches.split('\n').map((line) => {
    const [oid, ref, extra] = line.split('\t');
    if (!validObjectId(oid, objectFormat) || !ref?.startsWith('refs/heads/') || extra !== undefined)
      throw new Error('check-git: public origin branch advertisement is invalid');
    return oid;
  });
  // An advertised tip can be ahead of this clone. Only locally available commits can prove ancestry.
  const known = await inspect(['rev-list', '--no-walk', '--ignore-missing', ...new Set(tips)]);
  if (!known) throw new Error('check-git: public origin branch tips are unavailable locally');
  const publicTips = known.split('\n');
  if (await inspect(['rev-list', '--max-count=1', head, ...(dev ? [dev] : []), '--not', ...publicTips]))
    throw new Error('check-git: selected commit lineage is outside public origin branches');

  if ((await inspect(['rev-parse', `${head}^{tree}`])) !== indexTree) {
    // A newly composed tree only exists in staging. For existing trees, check exact reachability.
    const tree = await gitTransport(
      workspace,
      ['cat-file', '-e', indexTree],
      RAW_GIT_GRAPH,
      authorityDeadline,
      now,
      [0, 1],
    );
    if (
      tree.code !== 0 ||
      !(await inspect(['rev-list', '--objects', '--no-object-names', '--filter=blob:none', ...publicTips]))
        .split('\n')
        .includes(indexTree)
    )
      throw new Error('check-git: staged tree is outside public origin branches');
  }
  return origin;
}

async function pushCheckGit(
  workspace: string,
  refspecs: string[],
  overrides: Record<string, string> = {},
  deadlineMs = Date.now() + GIT_OPERATION_TIMEOUT_MS,
  now = Date.now,
): Promise<void> {
  const result = await gitTransport(
    workspace,
    ['push', '--no-follow-tags', '--progress', 'origin', ...refspecs],
    overrides,
    deadlineMs,
    now,
  );
  const bytes = result.stderr.match(/Writing objects: 100%[^\r\n]*/g)?.at(-1);
  if (bytes) console.error(`check-git: ${bytes}`);
}

function transportEnvironment(overrides: Record<string, string>): Record<string, string> {
  const env = environment(overrides);
  // Authentication remains local; it is never part of the published manifest or host repository.
  for (const key of ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM']) {
    if (process.env[key] === undefined) delete env[key];
    else env[key] = process.env[key]!;
  }
  return env;
}

async function gitTransport(
  workspace: string,
  args: string[],
  overrides: Record<string, string>,
  deadlineMs: number,
  now: () => number,
  acceptedCodes: readonly number[] = [0],
): Promise<{ code: number; stdout: string; stderr: string }> {
  const beganAt = now();
  const remaining = Math.min(GIT_OPERATION_TIMEOUT_MS, deadlineMs - beganAt);
  if (remaining <= 0)
    throw new GitPushError({
      kind: 'deadline',
      exitCode: null,
      signal: null,
      deadlineMs,
      elapsedMs: 0,
      operation: args[0]!,
      stderr: 'publication preparation deadline exceeded before Git started',
    });
  const pushed = Bun.spawn(['git', ...args], {
    cwd: workspace,
    env: transportEnvironment(overrides),
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    detached: true,
  });
  let expired = false;
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  const stop = (signal: NodeJS.Signals) => {
    try {
      process.kill(-pushed.pid, signal);
    } catch {
      /* The owned Git process group may already be gone. */
    }
  };
  const timer = setTimeout(() => {
    expired = true;
    stop('SIGTERM');
    killTimer = setTimeout(() => stop('SIGKILL'), 1000);
  }, remaining);
  let code: number;
  let stderr: string;
  let stdout: string;
  try {
    [code, stderr, stdout] = await Promise.all([
      pushed.exited,
      new Response(pushed.stderr).text(),
      new Response(pushed.stdout).text(),
    ]);
  } finally {
    clearTimeout(timer);
    clearTimeout(killTimer);
  }
  const detail = transportDiagnostic(stderr);
  if (expired || !acceptedCodes.includes(code))
    throw new GitPushError({
      kind: expired ? 'deadline' : pushed.signalCode ? 'signal' : 'exit',
      operation: args[0]!,
      exitCode: pushed.signalCode ? null : code,
      signal: pushed.signalCode ? String(pushed.signalCode) : null,
      deadlineMs,
      elapsedMs: Math.max(0, now() - beganAt),
      stderr: detail.slice(-2048),
    });
  return { code, stdout, stderr: detail };
}

function environment(overrides: Record<string, string> = {}): Record<string, string> {
  const clean = { ...process.env } as Record<string, string>;
  for (const key of Object.keys(clean)) {
    if (
      [
        'GIT_DIR',
        'GIT_WORK_TREE',
        'GIT_INDEX_FILE',
        'GIT_OBJECT_DIRECTORY',
        'GIT_ALTERNATE_OBJECT_DIRECTORIES',
        'GIT_COMMON_DIR',
        'GIT_CEILING_DIRECTORIES',
        'GIT_PREFIX',
        'GIT_CONFIG',
        'GIT_CONFIG_COUNT',
        'GIT_CONFIG_PARAMETERS',
      ].includes(key) ||
      /^GIT_CONFIG_(?:KEY|VALUE)_\d+$/.test(key)
    ) {
      delete clean[key];
    }
  }
  return {
    ...clean,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_LAZY_FETCH: '1',
    ...overrides,
  };
}

function git(cwd: string, args: string[], overrides: Record<string, string> = {}): string {
  const result = Bun.spawnSync(['git', ...args], {
    cwd,
    env: environment(overrides),
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'ignore',
    timeout: GIT_OPERATION_TIMEOUT_MS,
  });
  if (result.exitCode !== 0) throw new Error('check-git: native Git operation failed');
  return result.stdout.toString().trim();
}

function runGit(cwd: string, args: string[], overrides: Record<string, string> = {}): void {
  git(cwd, args, overrides);
}

function optionalGit(cwd: string, args: string[], missingExitCode: number): string | undefined {
  const result = Bun.spawnSync(['git', ...args], {
    cwd,
    env: environment(),
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'ignore',
    timeout: GIT_OPERATION_TIMEOUT_MS,
  });
  if (result.exitCode === 0) return result.stdout.toString().trim();
  if (!result.exitedDueToTimeout && result.exitCode === missingExitCode) return undefined;
  throw new Error('check-git: native Git operation failed');
}

function validObjectId(value: unknown, format: ObjectFormat): value is string {
  return typeof value === 'string' && new RegExp(`^[a-f0-9]{${format === 'sha1' ? 40 : 64}}$`).test(value);
}

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isRegularFile(path: string): boolean {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
}

async function sha256File(path: string): Promise<string> {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}

function alternateObjectPath(path: string): string {
  return /[:\\"]/.test(path) ? `"${path.replace(/[\\":]/g, '\\$&')}"` : path;
}

function shallowFile(shallow: string, { additionalShallowCommits = [], keepBaseParents }: PackHistory = {}): string {
  const roots = keepBaseParents ? additionalShallowCommits : [shallow, ...additionalShallowCommits];
  return roots.join('\n') + '\n';
}

function candidateMarker(workspace: string, marker: string): boolean {
  const script = join(workspace, 'scripts', 'check-git.ts');
  return isRegularFile(script) && readFileSync(script, 'utf8').split('\n').includes(marker);
}

/** Remote restore uses the candidate's uploaded script, which can predate the driving tool. */
export function candidateSupportsAdditionalShallowCommits(workspace: string): boolean {
  return candidateMarker(workspace, `export const CHECK_GIT_PACK_SHALLOW_COMMITS = ${CHECK_GIT_PACK_SHALLOW_COMMITS};`);
}

// Each parent points back through the first commit that reached it from a real base.
// Open only those links. A sibling outside the link must still stop the pack.
function linkBaseParents(
  rows: string,
  original: Set<string>,
  shallow: string,
  adjusted: Set<string>,
  forks: string[],
): PackHistory | undefined {
  const via = new Map<string, { child: string; parents: string[] }>();
  for (const row of rows.split('\n')) {
    const [child, ...parents] = row.split(' ');
    for (const id of parents) if (!via.has(id)) via.set(id, { child: child!, parents });
  }
  const roots = new Set([...adjusted, ...original]);
  const opened = new Set<string>();
  for (let id of forks) {
    while (!original.has(id)) {
      const link = via.get(id);
      if (!link) return;
      if (opened.has(link.child)) break;
      opened.add(link.child);
      for (const parent of link.parents) roots.add(parent);
      id = link.child;
    }
  }
  for (const id of opened) roots.delete(id);
  roots.delete(shallow);
  if (!roots.size || roots.size > MAX_ADDITIONAL_SHALLOW_COMMITS) return;
  const history: PackHistory = { additionalShallowCommits: [...roots].sort() };
  if (opened.has(shallow)) history.keepBaseParents = true;
  return history;
}

function boundPackHistory(
  source: string,
  bare: string,
  isolatedGit: Record<string, string>,
  { head, dev, shallow, objectFormat }: Omit<Manifest, 'pack' | 'format'>,
): PackHistory | undefined {
  if (dev === null) return;
  // Independent integrations can have several real merge bases. Every one
  // bounds shared history, even though Git selects just one for a diff.
  const original = new Set(
    head === shallow || dev === shallow
      ? [shallow]
      : git(source, ['merge-base', '--all', head, dev], RAW_GIT_GRAPH).split('\n'),
  );
  if (!original.has(shallow) || original.size > MAX_ADDITIONAL_SHALLOW_COMMITS + 1) return;
  // A merged side branch can have an older parent outside the path through the merge base.
  const stops = git(source, ['rev-list', '--boundary', head, dev, '--not', ...original], RAW_GIT_GRAPH)
    .split('\n')
    .filter((line) => line.startsWith('-'))
    .map((line) => line.slice(1))
    .filter((id) => id !== shallow)
    .sort();
  if (stops.length === 0 || stops.length > MAX_ADDITIONAL_SHALLOW_COMMITS) return;
  if (!stops.every((id, index) => validObjectId(id, objectFormat) && id !== stops[index - 1]))
    throw new Error('check-git: invalid history boundary');

  const path = join(bare, 'shallow');
  const apply = (history: PackHistory) => writeFileSync(path, shallowFile(shallow, history));
  const initial = { additionalShallowCommits: stops };
  apply(initial);
  const mergeBases = () => new Set(git(bare, ['merge-base', '--all', head, dev], isolatedGit).split('\n'));
  const unchanged = (current: Set<string>) =>
    current.size === original.size &&
    [...original].every((id) => current.has(id)) &&
    (original.size === 1 || git(bare, ['merge-base', head, dev], isolatedGit) === shallow);
  const bases = mergeBases();
  if (unchanged(bases)) return initial;

  // Independent side branches can reach the same old fork on both sides of
  // the real base. Cutting the base makes that fork look like a second base.
  // Stop at each branch's first commit only if ALL its parents are already
  // outside the comparison. A merge with a live parent must keep its edges.
  const extra = new Set([...bases].filter((id) => !original.has(id)));
  if (extra.size && [...extra].every((id) => stops.includes(id))) {
    const boundary = new Set(stops.filter((id) => !original.has(id)));
    const adjusted = new Set(stops.filter((id) => original.has(id)));
    const history = git(bare, ['rev-list', '--parents', head, dev], isolatedGit);
    for (const row of history.split('\n')) {
      const [child, ...parents] = row.split(' ');
      if (parents.some((id) => extra.has(id)) && parents.every((id) => boundary.has(id))) {
        adjusted.add(child!);
      } else {
        for (const id of parents) if (boundary.has(id)) adjusted.add(id);
      }
    }
    if (adjusted.size && adjusted.size <= MAX_ADDITIONAL_SHALLOW_COMMITS) {
      const revised = { additionalShallowCommits: [...adjusted].sort() };
      apply(revised);
      const current = mergeBases();
      if (unchanged(current)) return revised;

      // Both sides may need a merge whose other parent is still in the comparison.
      // Keep those merges intact and let the real bases reach the older shared forks.
      const forks = [...current].filter((id) => !original.has(id));
      if (
        forks.length &&
        forks.every((id) => adjusted.has(id)) &&
        candidateMarker(source, `export const CHECK_GIT_PACK_BASE_PARENTS = ${CHECK_GIT_PACK_BASE_PARENTS};`)
      ) {
        apply({ additionalShallowCommits: [...adjusted].filter((id) => !original.has(id)), keepBaseParents: true });
        // Only probe nearby commits. A base can also lead into unrelated, much older history.
        const rows = git(bare, ['rev-list', '--parents', '--max-count=48', ...original], isolatedGit);
        const linked = linkBaseParents(rows, original, shallow, adjusted, forks);
        if (linked) {
          apply(linked);
          if (unchanged(mergeBases())) return linked;
        }
      }
    }
  }
  writeFileSync(path, shallowFile(shallow));
}

function verifySnapshotRepository(
  repository: string,
  packPath: string,
  manifest: Omit<Manifest, 'pack'>,
  history?: PackHistory,
): void {
  mkdirSync(repository, { recursive: true });
  const template = join(repository, 'template');
  const gitDirectory = join(repository, 'git');
  mkdirSync(template);
  runGit(repository, [
    'init',
    '--bare',
    '--quiet',
    `--object-format=${manifest.objectFormat}`,
    `--template=${template}`,
    gitDirectory,
  ]);
  writeFileSync(join(gitDirectory, 'shallow'), shallowFile(manifest.shallow, history), {
    mode: 0o600,
    flag: 'wx',
  });
  const pack = Bun.spawnSync(['git', '--git-dir', gitDirectory, 'index-pack', '--strict', '--stdin'], {
    cwd: repository,
    env: environment(),
    stdin: Bun.file(packPath),
    stdout: 'ignore',
    stderr: 'ignore',
    timeout: GIT_OPERATION_TIMEOUT_MS,
  });
  if (pack.exitCode !== 0) throw new Error('check-git: native Git pack verification failed');
  const gitEnv = { GIT_DIR: gitDirectory };
  runGit(repository, ['update-ref', 'refs/heads/check-snapshot', manifest.head], gitEnv);
  if (manifest.dev !== null) runGit(repository, ['update-ref', 'refs/heads/dev', manifest.dev], gitEnv);
  runGit(repository, ['update-ref', 'refs/rezics-check/staged-index', manifest.indexTree], gitEnv);
  runGit(repository, ['symbolic-ref', 'HEAD', 'refs/heads/check-snapshot'], gitEnv);
  runGit(repository, ['fsck', '--strict', '--connectivity-only', '--no-reflogs'], gitEnv);
  if (
    manifest.dev !== null &&
    git(repository, ['merge-base', manifest.head, manifest.dev], gitEnv) !== manifest.shallow
  ) {
    throw new Error('check-git: restored snapshot does not preserve its development merge base');
  }
  runGit(repository, ['cat-file', '-e', `${manifest.head}^{commit}`], gitEnv);
  runGit(repository, ['cat-file', '-e', `${manifest.indexTree}^{tree}`], gitEnv);
}

function reusableCacheRoot(source: string): string | undefined {
  const scratch = join(source, '.temp');
  if (!isDirectory(scratch)) return undefined;
  const ignored = Bun.spawnSync(['git', 'check-ignore', '--quiet', CACHE_DIRECTORY], {
    cwd: source,
    env: environment(),
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'ignore',
    timeout: GIT_OPERATION_TIMEOUT_MS,
  });
  // A new envelope gets a fresh namespace; immutable earlier manifests are never rewritten or reused.
  return ignored.exitCode === 0 ? join(source, CACHE_DIRECTORY, FORMAT) : undefined;
}

function reusableSnapshotKey(
  { objectFormat, head, indexTree, dev }: Pick<Manifest, 'objectFormat' | 'head' | 'indexTree' | 'dev'>,
  history?: PackHistory,
) {
  const suffix = history?.keepBaseParents ? '-linked' : history?.additionalShallowCommits ? '-bounded' : '';
  return `${objectFormat}-${head}-${indexTree}-${dev ?? 'unscoped'}${suffix}`;
}

/** Release the immutable cache leaves of an already released and covered task worktree. */
export function prepareCheckGitCacheForWorktreeRemoval(source: string): void {
  if (!isDirectory(join(source, CACHE_DIRECTORY))) return;
  const root = reusableCacheRoot(source);
  if (!root || !isDirectory(root)) return;
  if (git(source, ['ls-files', '-z', '--', CACHE_DIRECTORY]))
    throw new Error('check-git: snapshot cache contains tracked paths');

  const entries: { path: string; stat: Stats }[] = [];
  for (const key of readdirSync(root)) {
    const path = join(root, key);
    if (key.startsWith('.pending-')) throw new Error(`check-git: snapshot cache preparation is unsettled: ${path}`);
    const stat = lstatSync(path);
    if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o555) continue;
    const manifestPath = join(path, MANIFEST_FILE);
    const packPath = join(path, PACK_FILE);
    const manifestStat = lstatSync(manifestPath, { throwIfNoEntry: false });
    const packStat = lstatSync(packPath, { throwIfNoEntry: false });
    if (
      !manifestStat?.isFile() ||
      manifestStat.size > 4096 ||
      !packStat?.isFile() ||
      readdirSync(path).sort().join('\0') !== `${MANIFEST_FILE}\0${PACK_FILE}`
    )
      throw new Error(`check-git: unexpected snapshot cache contents: ${path}`);
    const manifest = parseManifest(readFileSync(manifestPath, 'utf8'));
    if (key !== reusableSnapshotKey(manifest, manifest.pack) || packStat.size !== manifest.pack.bytes)
      throw new Error(`check-git: snapshot cache identity does not match its path: ${path}`);
    entries.push({ path, stat });
  }
  for (const { path, stat } of entries) {
    const descriptor = openSync(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const current = fstatSync(descriptor);
      if (current.dev !== stat.dev || current.ino !== stat.ino || current.mode !== stat.mode)
        throw new Error(`check-git: snapshot cache changed during closeout: ${path}`);
      fchmodSync(descriptor, (stat.mode & 0o777) | 0o200);
    } finally {
      closeSync(descriptor);
    }
  }
}

async function readReusableSnapshot(
  directory: string,
  identity: Pick<Manifest, 'objectFormat' | 'head' | 'indexTree' | 'dev' | 'shallow'>,
  history?: PackHistory,
): Promise<{ manifestPath: string; packPath: string }> {
  const manifestPath = join(directory, MANIFEST_FILE);
  const packPath = join(directory, PACK_FILE);
  if (
    !isDirectory(directory) ||
    !isRegularFile(manifestPath) ||
    !isRegularFile(packPath) ||
    readdirSync(directory).sort().join('\0') !== [MANIFEST_FILE, PACK_FILE].sort().join('\0')
  ) {
    throw new Error('check-git: reusable native Git snapshot cache is incomplete');
  }
  const manifest = parseManifest(readFileSync(manifestPath, 'utf8'));
  if (
    manifest.objectFormat !== identity.objectFormat ||
    manifest.head !== identity.head ||
    manifest.indexTree !== identity.indexTree ||
    manifest.dev !== identity.dev ||
    manifest.shallow !== identity.shallow ||
    manifest.pack.keepBaseParents !== history?.keepBaseParents ||
    (manifest.pack.additionalShallowCommits ?? []).join('\n') !==
      (history?.additionalShallowCommits ?? []).join('\n') ||
    statSync(packPath).size !== manifest.pack.bytes ||
    (await sha256File(packPath)) !== manifest.pack.sha256
  ) {
    throw new Error('check-git: reusable native Git snapshot cache failed integrity verification');
  }
  return { manifestPath, packPath };
}

async function publishReusableSnapshot(
  cacheRoot: string,
  cacheDirectory: string,
  manifestPath: string,
  packPath: string,
  identity: Pick<Manifest, 'objectFormat' | 'head' | 'indexTree' | 'dev' | 'shallow'>,
  history?: PackHistory,
): Promise<void> {
  mkdirSync(cacheRoot, { recursive: true, mode: 0o700 });
  if (!isDirectory(cacheRoot)) throw new Error('check-git: native Git snapshot cache directory is unsafe');
  if (existsSync(cacheDirectory)) {
    await readReusableSnapshot(cacheDirectory, identity, history);
    return;
  }
  const pending = mkdtempSync(join(cacheRoot, `.pending-${identity.head.slice(0, 12)}-`));
  let pendingExists = true;
  try {
    const cachedManifest = join(pending, MANIFEST_FILE);
    const cachedPack = join(pending, PACK_FILE);
    copyFileSync(manifestPath, cachedManifest);
    copyFileSync(packPath, cachedPack);
    chmodSync(cachedManifest, 0o444);
    chmodSync(cachedPack, 0o444);
    chmodSync(pending, 0o555);
    try {
      renameSync(pending, cacheDirectory);
      pendingExists = false;
    } catch (error) {
      if (!existsSync(cacheDirectory)) throw error;
      await readReusableSnapshot(cacheDirectory, identity, history);
    }
  } finally {
    if (pendingExists) {
      chmodSync(pending, 0o700);
      rmSync(pending, { recursive: true, force: true });
    }
  }
  await readReusableSnapshot(cacheDirectory, identity, history);
}

/** Stages the source HEAD and staged index tree into an independent, self-contained native Git pack. */
export async function stageCheckGit(
  workspace: string,
  artifactDirectory: string,
  publication?: PublicationOptions,
  {
    reuseCache = true,
    allowAdditionalShallowCommits = true,
  }: {
    reuseCache?: boolean;
    allowAdditionalShallowCommits?: boolean;
  } = {},
): Promise<string> {
  const now = publication?.now ?? Date.now;
  const deadlineMs = publication?.deadlineMs ?? now() + 900_000;
  const source = resolve(workspace);
  const artifacts = resolve(artifactDirectory);
  if (!isDirectory(source)) throw new Error('check-git: source checkout is unavailable');
  mkdirSync(artifacts, { recursive: true, mode: 0o700 });
  if (!isDirectory(artifacts)) throw new Error('check-git: artifact directory is unavailable');
  if (readdirSync(artifacts).length !== 0) throw new Error('check-git: artifact directory must be empty');

  const objectFormatText = git(source, ['rev-parse', '--show-object-format']);
  if (!(OBJECT_FORMATS as readonly string[]).includes(objectFormatText)) {
    throw new Error('check-git: unsupported native Git object format');
  }
  const objectFormat = objectFormatText as ObjectFormat;
  const head = git(source, ['rev-parse', '--verify', 'HEAD^{commit}']);
  const devCandidate = optionalGit(source, ['rev-parse', '--verify', 'dev^{commit}'], 128);
  const dev = devCandidate && validObjectId(devCandidate, objectFormat) ? devCandidate : undefined;
  if (devCandidate !== undefined && dev === undefined)
    throw new Error('check-git: development ref identity is invalid');
  const mergeBaseCandidate = dev ? optionalGit(source, ['merge-base', head, dev], 1) : undefined;
  const mergeBase =
    mergeBaseCandidate && validObjectId(mergeBaseCandidate, objectFormat) ? mergeBaseCandidate : undefined;
  if (mergeBaseCandidate !== undefined && mergeBase === undefined) {
    throw new Error('check-git: development merge-base identity is invalid');
  }
  const shallow = mergeBase ?? head;
  const devCommit = mergeBase ? dev! : null;
  const objectDirectory = git(source, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']);
  const sourceIndex = git(source, ['rev-parse', '--path-format=absolute', '--git-path', 'index']);
  if (!validObjectId(head, objectFormat) || !isDirectory(objectDirectory)) {
    throw new Error('check-git: source repository identity is invalid');
  }

  const build = mkdtempSync(join(artifacts, '.build-'));
  const packPath = join(artifacts, PACK_FILE);
  const manifestPath = join(artifacts, MANIFEST_FILE);
  const indexCopy = join(build, 'source.index');
  const bare = join(build, 'snapshot');
  const template = join(build, 'template');
  try {
    if (existsSync(sourceIndex)) copyFileSync(sourceIndex, indexCopy);
    else runGit(source, ['read-tree', head], { GIT_INDEX_FILE: indexCopy });
    mkdirSync(template);
    runGit(build, ['init', '--bare', '--quiet', `--object-format=${objectFormat}`, `--template=${template}`, bare]);

    const isolatedObjects = {
      GIT_OBJECT_DIRECTORY: join(bare, 'objects'),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: alternateObjectPath(objectDirectory),
    };
    const isolatedGit = { GIT_DIR: bare, GIT_ALTERNATE_OBJECT_DIRECTORIES: alternateObjectPath(objectDirectory) };
    writeFileSync(join(bare, 'shallow'), `${shallow}\n`, { mode: 0o600, flag: 'wx' });
    // Keep the source Git directory active while reading a copied index. This lets Git resolve linked-worktree
    // split-index shared files without changing the source index or writing objects into the source object store.
    const indexTree = git(source, ['write-tree'], {
      ...isolatedObjects,
      GIT_INDEX_FILE: indexCopy,
    });
    if (!validObjectId(indexTree, objectFormat)) throw new Error('check-git: staged index identity is invalid');
    const identity: Pick<Manifest, 'objectFormat' | 'head' | 'indexTree' | 'dev' | 'shallow'> = {
      objectFormat,
      head,
      indexTree,
      dev: devCommit,
      shallow,
    };
    if (publication !== undefined) {
      if (!CHECK_REF.test(publication.ref)) throw new Error('check-git: publication must use a check-only ref');
      // Scan the actual staged tree as well as check-run's working inputs, before any Git object is pushed.
      const scanned = Bun.spawnSync(
        ['git', 'grep', '-I', '-l', '-E', '--', '-----BEGIN ([A-Z0-9 ]+ )?PRIVATE KEY-----', indexTree],
        {
          cwd: source,
          env: environment({ ...isolatedObjects, ...RAW_GIT_GRAPH }),
          stdout: 'pipe',
          stderr: 'pipe',
          timeout: GIT_OPERATION_TIMEOUT_MS,
        },
      );
      if (scanned.exitCode !== 0 && scanned.exitCode !== 1) throw new Error('check-git: private key scan failed');
      if (
        scanned.stdout
          .toString()
          .split('\n')
          .filter(Boolean)
          .some((path) => path !== `${indexTree}:scripts/check-run.test.ts`)
      )
        throw new Error('check-git: candidate contains private key material');
      const recordPath = publicationRecord(source, publication.ref);
      let commit: string | undefined;
      let firstFailure: string | undefined;
      let intentRecorded = false;
      try {
        const origin = await publicCheckOrigin(source, identity, deadlineMs, now);
        const publishObjects = { ...isolatedObjects, ...RAW_GIT_GRAPH };
        commit = git(
          source,
          [
            'commit-tree',
            indexTree,
            '-p',
            head,
            ...(devCommit && devCommit !== head ? ['-p', devCommit] : []),
            '-m',
            'Remote check candidate',
          ],
          {
            ...publishObjects,
            GIT_AUTHOR_NAME: 'Remote check',
            GIT_AUTHOR_EMAIL: 'check@rezics.invalid',
            GIT_COMMITTER_NAME: 'Remote check',
            GIT_COMMITTER_EMAIL: 'check@rezics.invalid',
          },
        );
        const manifest: CheckGitPublication = { format: FORMAT, ...identity, remote: { ref: publication.ref, commit } };
        mkdirSync(dirname(recordPath), { recursive: true, mode: 0o700 });
        if (!isDirectory(join(source, '.temp')) || !isDirectory(dirname(recordPath)))
          throw new Error('check-git: publication journal directory is unsafe');
        const record: OwnedPublication = {
          ...manifest,
          ownership: {
            origin: originIdentity(origin),
            createdAt: now(),
            state: publication.retain ? 'retained' : 'active',
          },
        };
        // Persist intent before transport: a lost response or failed manifest retains exact cleanup identity.
        writeFileSync(recordPath, `${JSON.stringify(record)}\n`, { mode: 0o600, flag: 'wx' });
        intentRecorded = true;
        for (let attempt = 0; ; attempt++) {
          try {
            await pushCheckGit(source, [`${commit}:${publication.ref}`], publishObjects, deadlineMs, now);
            break;
          } catch (error) {
            firstFailure ??= transportDiagnostic(error);
            console.error(
              `check-git: publication attempt ${attempt + 1} ${commit}:${publication.ref}: ${transportDiagnostic(error)}`,
            );
            if (attempt === 1) throw error;
            if (deadlineMs - now() <= 250)
              throw new Error('check-git: publication preparation deadline exceeded before retry');
            await (publication.backoff ?? Bun.sleep)(250);
          }
        }
        writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`, { mode: 0o600, flag: 'wx' });
        return manifestPath;
      } catch (error) {
        console.error(
          `check-git: GitHub publication unavailable; using full snapshot upload for ${commit ? `${commit}:` : ''}${publication.ref}: ${firstFailure ? `first: ${firstFailure}; ` : ''}final: ${transportDiagnostic(error)}`,
        );
        // Failed or interrupted publication may already exist remotely; cleanup must not gate fallback delivery.
        if (intentRecorded) void releaseCheckGit(source, recordPath);
      }
    }
    const history = allowAdditionalShallowCommits ? boundPackHistory(source, bare, isolatedGit, identity) : undefined;
    const cacheRoot = reuseCache ? reusableCacheRoot(source) : undefined;
    if (cacheRoot !== undefined) {
      mkdirSync(cacheRoot, { recursive: true, mode: 0o700 });
      if (!isDirectory(cacheRoot)) throw new Error('check-git: native Git snapshot cache directory is unsafe');
      const cacheDirectory = join(cacheRoot, reusableSnapshotKey(identity, history));
      if (existsSync(cacheDirectory)) {
        const cached = await readReusableSnapshot(cacheDirectory, identity, history);
        copyFileSync(cached.manifestPath, manifestPath);
        copyFileSync(cached.packPath, packPath);
        return manifestPath;
      }
    }
    runGit(build, ['update-ref', 'refs/heads/check-snapshot', head], isolatedGit);
    if (devCommit !== null) runGit(build, ['update-ref', 'refs/heads/dev', devCommit], isolatedGit);
    runGit(build, ['update-ref', 'refs/rezics-check/staged-index', indexTree], isolatedGit);
    runGit(build, ['symbolic-ref', 'HEAD', 'refs/heads/check-snapshot'], isolatedGit);

    const descriptor = openSync(packPath, 'wx', 0o600);
    let packed: ReturnType<typeof Bun.spawnSync>;
    try {
      packed = Bun.spawnSync(['git', 'pack-objects', '--stdout', '--revs', '--threads=2'], {
        cwd: build,
        env: environment(isolatedGit),
        stdin: new Blob([
          `refs/heads/check-snapshot\n${devCommit === null ? '' : 'refs/heads/dev\n'}refs/rezics-check/staged-index\n`,
        ]),
        stdout: descriptor,
        stderr: 'pipe',
        timeout: GIT_OPERATION_TIMEOUT_MS,
      });
    } finally {
      closeSync(descriptor);
    }
    if (packed.exitCode !== 0 || !isRegularFile(packPath)) {
      const reason = packed.exitedDueToTimeout ? 'timed out' : (packed.stderr?.toString() ?? '').trim().slice(-300);
      throw new Error(`check-git: native Git snapshot packing failed${reason ? `: ${reason}` : ''}`);
    }

    const manifestWithoutPack: Omit<Manifest, 'pack'> = {
      format: FORMAT,
      objectFormat,
      head,
      indexTree,
      dev: devCommit,
      shallow,
    };
    const validation = join(build, 'validation');
    verifySnapshotRepository(validation, packPath, manifestWithoutPack, history);
    const packBytes = statSync(packPath).size;
    if (!Number.isSafeInteger(packBytes) || packBytes < 1) throw new Error('check-git: native Git pack is empty');
    const manifest: Manifest = {
      ...manifestWithoutPack,
      pack: {
        file: PACK_FILE,
        bytes: packBytes,
        sha256: await sha256File(packPath),
        ...history,
      },
    };
    writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`, { mode: 0o600, flag: 'wx' });
    if (cacheRoot !== undefined) {
      await publishReusableSnapshot(
        cacheRoot,
        join(cacheRoot, reusableSnapshotKey(identity, history)),
        manifestPath,
        packPath,
        identity,
        history,
      );
    }
    return manifestPath;
  } catch (error) {
    rmSync(packPath, { force: true });
    rmSync(manifestPath, { force: true });
    if (error instanceof Error && error.message.startsWith('check-git:')) throw error;
    throw new Error('check-git: native Git snapshot staging failed');
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}

function parseManifest(contents: string): Manifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new Error('check-git: snapshot manifest is invalid');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('check-git: snapshot manifest is invalid');
  const candidate = parsed as Partial<Manifest>;
  const additional = candidate.pack?.additionalShallowCommits;
  if (
    candidate.format !== FORMAT ||
    !(OBJECT_FORMATS as readonly unknown[]).includes(candidate.objectFormat) ||
    !validObjectId(candidate.head, candidate.objectFormat as ObjectFormat) ||
    !validObjectId(candidate.indexTree, candidate.objectFormat as ObjectFormat) ||
    !(candidate.dev === null || validObjectId(candidate.dev, candidate.objectFormat as ObjectFormat)) ||
    !validObjectId(candidate.shallow, candidate.objectFormat as ObjectFormat) ||
    (candidate.dev === null && candidate.shallow !== candidate.head) ||
    !candidate.pack ||
    (candidate.pack.keepBaseParents !== undefined &&
      (candidate.pack.keepBaseParents !== true || additional === undefined)) ||
    candidate.pack.file !== PACK_FILE ||
    !Number.isSafeInteger(candidate.pack.bytes) ||
    candidate.pack.bytes < 1 ||
    typeof candidate.pack.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(candidate.pack.sha256) ||
    (additional !== undefined &&
      (candidate.dev === null ||
        !Array.isArray(additional) ||
        additional.length === 0 ||
        additional.length > MAX_ADDITIONAL_SHALLOW_COMMITS ||
        !additional.every(
          (id, index) =>
            validObjectId(id, candidate.objectFormat as ObjectFormat) &&
            id !== candidate.shallow &&
            (index === 0 || additional[index - 1]! < id),
        )))
  ) {
    throw new Error('check-git: snapshot manifest is invalid');
  }
  return candidate as Manifest;
}

/** Restores a snapshot into a new native repository without checking out or overwriting workspace files. */
export async function restoreCheckGit(manifestPath: string, checkout: string): Promise<void> {
  const manifestFile = resolve(manifestPath);
  const root = resolve(checkout);
  if (!isDirectory(root) || !isRegularFile(manifestFile)) throw new Error('check-git: snapshot input is missing');
  const manifest = parseManifest(readFileSync(manifestFile, 'utf8'));
  const packPath = join(dirname(manifestFile), manifest.pack.file);
  if (!isRegularFile(packPath) || statSync(packPath).size !== manifest.pack.bytes) {
    throw new Error('check-git: snapshot pack is missing or partial');
  }
  if ((await sha256File(packPath)) !== manifest.pack.sha256) {
    throw new Error('check-git: snapshot pack integrity check failed');
  }

  const gitDirectory = join(root, '.git');
  if (existsSync(gitDirectory)) throw new Error('check-git: checkout already contains Git metadata');
  const staging = mkdtempSync(join(root, '.check-git-restore-'));
  const template = join(staging, 'template');
  const metadata = join(staging, 'metadata');
  let published = false;
  try {
    mkdirSync(template);
    runGit(staging, [
      'init',
      '--bare',
      '--quiet',
      `--object-format=${manifest.objectFormat}`,
      `--template=${template}`,
      metadata,
    ]);
    writeFileSync(join(metadata, 'shallow'), shallowFile(manifest.shallow, manifest.pack), {
      mode: 0o600,
      flag: 'wx',
    });
    const pack = Bun.spawnSync(['git', '--git-dir', metadata, 'index-pack', '--strict', '--stdin'], {
      cwd: staging,
      env: environment(),
      stdin: Bun.file(packPath),
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: GIT_OPERATION_TIMEOUT_MS,
    });
    if (pack.exitCode !== 0) throw new Error('check-git: native Git pack verification failed');

    const gitEnv = { GIT_DIR: metadata };
    runGit(staging, ['config', '--file', join(metadata, 'config'), 'core.bare', 'false']);
    runGit(staging, ['config', '--file', join(metadata, 'config'), 'core.logAllRefUpdates', 'false']);
    runGit(staging, ['update-ref', 'refs/heads/check-snapshot', manifest.head], gitEnv);
    if (manifest.dev !== null) runGit(staging, ['update-ref', 'refs/heads/dev', manifest.dev], gitEnv);
    runGit(staging, ['update-ref', 'refs/rezics-check/staged-index', manifest.indexTree], gitEnv);
    runGit(staging, ['symbolic-ref', 'HEAD', 'refs/heads/check-snapshot'], gitEnv);
    runGit(staging, ['cat-file', '-e', `${manifest.head}^{commit}`], gitEnv);
    runGit(staging, ['cat-file', '-e', `${manifest.indexTree}^{tree}`], gitEnv);
    runGit(root, ['--git-dir', metadata, '--work-tree', root, 'read-tree', manifest.indexTree], {
      ...gitEnv,
      GIT_WORK_TREE: root,
      GIT_INDEX_FILE: join(metadata, 'index'),
    });
    mkdirSync(join(metadata, 'info'), { recursive: true });
    appendFileSync(
      join(metadata, 'info', 'exclude'),
      '\n# Files created by the bounded remote check runner.\n/.alive\n/.bun-install-complete\n/.remote-check-slot-count\n/bun-runtime-transpiler-cache/\n/command-phases.tsv\n/command-started\n/exit-status\n',
    );
    runGit(staging, ['--git-dir', metadata, 'fsck', '--strict', '--connectivity-only', '--no-reflogs'], gitEnv);
    if (
      manifest.dev !== null &&
      git(staging, ['--git-dir', metadata, 'merge-base', manifest.head, manifest.dev], gitEnv) !== manifest.shallow
    ) {
      throw new Error('check-git: restored snapshot does not preserve its development merge base');
    }
    if (git(staging, ['--git-dir', metadata, 'rev-parse', 'HEAD'], gitEnv) !== manifest.head) {
      throw new Error('check-git: restored HEAD does not match the snapshot');
    }

    renameSync(metadata, gitDirectory);
    published = true;
    rmSync(staging, { recursive: true, force: true });
    if (git(root, ['rev-parse', 'HEAD']) !== manifest.head) {
      throw new Error('check-git: restored HEAD does not match the snapshot');
    }
    const cacheRoot = reusableCacheRoot(root);
    if (cacheRoot !== undefined) {
      await publishReusableSnapshot(
        cacheRoot,
        join(cacheRoot, reusableSnapshotKey(manifest, manifest.pack)),
        manifestFile,
        packPath,
        {
          objectFormat: manifest.objectFormat,
          head: manifest.head,
          indexTree: manifest.indexTree,
          dev: manifest.dev,
          shallow: manifest.shallow,
        },
        manifest.pack,
      );
    }
  } catch (error) {
    if (published) rmSync(gitDirectory, { recursive: true, force: true });
    if (error instanceof Error && error.message.startsWith('check-git:')) throw error;
    throw new Error('check-git: native Git snapshot restoration failed');
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

async function main(): Promise<number> {
  const [action, manifest, checkout, expectedManifestSha256] = process.argv.slice(2);
  if (action !== 'restore' || !manifest || !checkout) {
    console.error('Usage: bun scripts/check-git.ts restore <manifest> <checkout> [manifest-sha256]');
    return 2;
  }
  try {
    if (expectedManifestSha256 !== undefined) {
      if (
        !/^[a-f0-9]{64}$/.test(expectedManifestSha256) ||
        (await sha256File(resolve(manifest))) !== expectedManifestSha256
      ) {
        throw new Error('check-git: snapshot manifest integrity check failed');
      }
    }
    await restoreCheckGit(manifest, checkout);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'check-git: native Git snapshot restoration failed');
    return 1;
  }
}

if (import.meta.main) process.exitCode = await main();
