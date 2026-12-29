#!/usr/bin/env bun
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import {
  acquireDirectoryLease,
  acquireDirectoryLeaseWaiting,
  defaultLeases,
  type DirectoryLease,
} from './directory-lease.ts';
import { fileRegistrations, MANIFEST_PATH, productionOwnership } from './architecture-map.ts';
import { BASELINE_PATH as BOUNDARY_BASELINE_PATH, reviewPublishedImports } from './architecture.ts';
import { publishedAcceptanceAdvice } from './acceptance-references.ts';
import { prepareCheckGitCacheForWorktreeRemoval } from './check-git.ts';
import {
  accountInstallationEntry,
  authWorkflowStartupInputs,
  serviceInstallerSelection,
} from '../services/kernel/scripts/installation-inputs.ts';
import { parseSharedMigrations } from '../services/kernel/scripts/migration-versions.ts';

const dev = 'refs/heads/dev';
const trackingDev = 'refs/remotes/origin/dev';
const protectedPrefixes = new Set([
  'archive',
  'checks',
  'dev',
  'dev-verified',
  'freeze',
  'goal',
  'legacy',
  'legacy-final',
  'legacy-main-final',
  'main',
  'master',
  'origin',
  'refs',
  'release',
  'stabilize',
]);
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
type Worktree = { path: string; head?: string; branch?: string; locked: boolean; prunable: boolean };
type Approval = { branch: string; tip: string; path: string; remoteTip?: string | null };
type Origin = { dev: string; task?: string };

// External Git context could redirect a worktree command to a different index or repository.
const env = { ...process.env };
for (const name of [
  'GIT_DIR',
  'GIT_COMMON_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
  'GIT_GRAFT_FILE',
  'GIT_SHALLOW_FILE',
  'GIT_PREFIX',
  'GIT_IMPLICIT_WORK_TREE',
])
  delete env[name];

// A stalled ref lookup can hold the dev lock between local landing and publication.
const refLookupTimeoutMs = 15_000;

function gitResult(cwd: string, args: string[]) {
  const lookup = args[0] === 'ls-remote';
  const run = () =>
    spawnSync('git', ['--no-replace-objects', ...args], {
      cwd,
      encoding: 'utf8',
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024,
      ...(lookup ? { timeout: refLookupTimeoutMs } : {}),
    });
  let result = run();
  if (lookup && (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') {
    console.error('finish-worktree: Origin ref lookup timed out, retrying once');
    result = run();
  }
  if (result.error) throw result.error;
  return result;
}

function git(cwd: string, ...args: string[]): string {
  const result = gitResult(cwd, args);
  if (result.status !== 0)
    throw new Error(
      'git ' + args[0] + ' failed: ' + (result.stderr.trim() || result.stdout.trim() || String(result.signal)),
    );
  return result.stdout;
}

/** SQL versions omit the SDK's schema and the triggers Auth installs after launch. */
export function publishedInstallerChanges(root: string, base: string, tip: string, files: Set<string>): string[] {
  const review = new Set<string>();
  if (files.has(accountInstallationEntry)) review.add('Account installation entry');
  if (files.has('services/kernel/scripts/migration-versions.ts')) review.add('Platform shared selection');
  const common =
    files.has('package.json') || [...files].some((file) => file.startsWith('patches/') && file.endsWith('.patch'));
  const manifests = new Map<string, string>();
  function read(commit: string, file: string) {
    const object = commit + ':' + file;
    if (!manifests.has(object)) manifests.set(object, git(root, 'show', object));
    return manifests.get(object)!;
  }
  for (const service of ['kernel', 'auth']) {
    const path = 'services/' + service;
    const manifest = path + '/package.json';
    const migration = service === 'kernel' ? 'Main and Platform installation' : 'Auth migration';
    if (files.has(path + '/scripts/migrations.ts')) review.add(migration);
    if (files.has(path + '/scripts/database.ts'))
      review.add(service === 'kernel' ? 'Kernel database fixtures' : 'Auth database fixtures');
    if (!common && !files.has(manifest)) continue;
    const select = (commit: string) => serviceInstallerSelection(read(commit, 'package.json'), read(commit, manifest));
    const before = select(base);
    const after = select(tip);
    if (before.dbmate !== after.dbmate) review.add(migration);
    if (before.dbos !== after.dbos || before.patch !== after.patch || (after.patch && files.has(after.patch)))
      review.add(service === 'kernel' ? migration : 'Auth DBOS startup');
  }
  if (authWorkflowStartupInputs.some((file) => files.has(file))) review.add('Auth DBOS startup');
  return [...review];
}

const sharedSelector = 'services/platform/db/shared.txt';
const migrationStore = (service: string) =>
  service === 'kernel' ? 'Main' : service === 'platform' ? 'Platform' : 'Auth';
const migrationPath = /^services\/(kernel|platform|auth)\/db\/((?:[^/]+\/)*migrations\/(\d+)_[^/]+\.sql)$/;

// Read tree identities, never the SQL or a moving checkout. A shared input can leave Platform
// while the same version and file remain selected by Main.
function publishedMigrations(root: string, revision: string) {
  const stores = {
    Main: new Map<string, string>(),
    Platform: new Map<string, string>(),
    Auth: new Map<string, string>(),
  };
  const tree = git(
    root,
    '--no-lazy-fetch',
    'ls-tree',
    '-rz',
    revision,
    '--',
    'services/kernel/db',
    'services/auth/db',
    'services/platform/db',
  );
  const rows = tree.split('\0');
  const shared = new Set(
    rows.some((row) => row.endsWith('\t' + sharedSelector))
      ? parseSharedMigrations(git(root, '--no-lazy-fetch', 'show', revision + ':' + sharedSelector))
      : [],
  );
  for (const row of rows) {
    const tab = row.indexOf('\t');
    const match = migrationPath.exec(row.slice(tab + 1));
    if (!match) continue;
    const identity = row.slice(0, tab);
    const store = stores[migrationStore(match[1]!)];
    const version = match[3]!;
    if (store.has(version)) throw new Error('Duplicate published migration version ' + version);
    store.set(version, identity);
    if (store === stores.Main && shared.delete(match[2]!)) stores.Platform.set(version, identity);
  }
  if (shared.size) throw new Error('Missing published Platform migration input');
  return stores;
}

function migrationDetail(versions: Set<string>, kind: string) {
  if (!versions.size) return '';
  const list = [...versions].sort().slice(0, 6).join(', ');
  return ` ${versions.size} ${kind} (${list}${versions.size > 6 ? ', …' : ''}).`;
}

export function publishedMigrationAdvice(root: string, base: string, tip: string, changes: [string, string][]) {
  const dumps = new Set<string>();
  const stores = new Set<string>();
  for (const [, file] of changes) {
    // Main owns its expected dumps even when Platform shares the migration.
    if (file === 'services/auth/db/schema.sql') dumps.add('Auth');
    if (/^services\/kernel\/db\/(?:(?!migrations\/)[a-z][a-z0-9_]*\/)?schema\.sql$/.test(file)) dumps.add('Main');
    if (file === sharedSelector) stores.add('Platform');
    const match = migrationPath.exec(file);
    if (match) stores.add(migrationStore(match[1]!));
  }
  const advice: string[] = [];
  const replaced = new Set<string>();
  if (stores.size) {
    const before = publishedMigrations(root, base);
    const after = publishedMigrations(root, tip);
    let details = '';
    for (const name of ['Main', 'Platform', 'Auth'] as const) {
      const edited = new Set<string>();
      const added = new Set<string>();
      const removed = new Set<string>();
      const renumbered = new Set<string>();
      const additions = new Map<string, string>();
      for (const [version, identity] of after[name]) {
        if (before[name].has(version)) continue;
        stores.add(name);
        added.add(version);
        additions.set(identity, version);
      }
      for (const [version, identity] of before[name]) {
        const current = after[name].get(version);
        if (current === identity) continue;
        stores.add(name);
        replaced.add(name);
        if (current !== undefined) edited.add(version);
        else {
          removed.add(version);
          const next = additions.get(identity);
          if (next) renumbered.add(version + ' → ' + next);
        }
      }
      const detail =
        migrationDetail(edited, 'edited in place') +
        migrationDetail(removed, 'removed') +
        migrationDetail(added, 'added') +
        migrationDetail(renumbered, 'same SQL under a new version');
      if (detail) details += ` ${name} —${detail}`;
    }
    advice.push(
      `Review ${[...stores].sort().join(', ')} migration inputs at ${tip}.${details} ` +
        'Recheck each affected store’s evidence for fresh installs, restored copies and same-edition replay. ' +
        'Compare bun services/kernel/scripts/migration-versions.ts against the installation record before reusing data.',
    );
  }
  if (dumps.size) {
    const revision = stores.size ? '' : ` at ${tip}`;
    advice.push(`Recheck ${[...dumps].sort().join(' and ')} schema.sql changes${revision} against captured dumps.`);
  }
  if (replaced.size) {
    advice.push(
      `For earlier pre-release histories in ${[...replaced].sort().join(', ')}, use separate empty databases. ` +
        'Keep original stores and backups isolated. Never copy the old ledger.',
    );
  }
  return advice;
}

/** Inspect only changed guides and their aggregate scopes at the published revision. */
export async function publishedDocumentIssues(root: string, tip: string, changes: [string, string][]) {
  if (!changes.length) return [];
  if (changes.length > 1024) throw new Error('Large document change');
  const {
    BUDGETS_PATH,
    BASELINE_PATH,
    documentSizePolicy,
    researchStudy,
    researchOwnerCandidates,
    researchOwnerIssue,
  } = await import('./docs-check.ts');
  function objects(args: string[], input = '') {
    const result = spawnSync('git', ['--no-replace-objects', '--no-lazy-fetch', '--literal-pathspecs', ...args], {
      cwd: root,
      env,
      encoding: 'utf8',
      input,
      timeout: 2500,
      maxBuffer: 1024 * 1024,
    });
    if (result.error || result.status !== 0) throw new Error('Cannot read published documents');
    return result.stdout.split('\0');
  }

  const config = objects(
    ['cat-file', '-Z', '--batch=%(objectmode)'],
    [BUDGETS_PATH, BASELINE_PATH].map((path) => tip + ':' + path + '\0').join(''),
  );
  if (config[0]?.endsWith(' missing') && config[1]?.endsWith(' missing')) return [];
  const regular = (mode: string) => mode === '100644' || mode === '100755';
  if (config.length !== 5 || !regular(config[0]!) || !regular(config[2]!)) throw new Error('Invalid budget files');
  const changed = new Map(changes.map(([status, file]) => [file, status]));
  const policy = documentSizePolicy(JSON.parse(config[1]!), JSON.parse(config[3]!), new Set(changed.keys()));
  if (!policy) throw new Error('Unknown document budget format');
  const paths = new Set<string>();
  for (const glob of policy.directories) {
    const literal = glob.split(/[?*]/, 1)[0]!;
    const prefix = literal.slice(0, literal.lastIndexOf('/') + 1);
    // Never expand a broad pattern into a full repository or handbook scan.
    if (!prefix || prefix === 'docs/') throw new Error('Unbounded document budget');
    paths.add(prefix);
  }
  const directories = [...paths];
  for (const file of policy.files)
    if (changed.get(file) !== 'D' && !directories.some((prefix) => file.startsWith(prefix))) paths.add(file);

  const sizes = new Map<string, number>();
  if (paths.size) {
    const rows = objects([
      'ls-tree',
      '-r',
      '-z',
      '--format=%(objectmode) %(objectsize)%x09%(path)',
      tip,
      '--',
      ...paths,
    ]);
    for (const row of rows) {
      if (!row) continue;
      const tab = row.indexOf('\t');
      const [mode, bytes] = row.slice(0, tab).split(' ');
      if (tab < 0 || !mode || !bytes) throw new Error('Missing document size');
      if (!regular(mode)) continue;
      const size = Number(bytes);
      if (!Number.isSafeInteger(size) || size < 0) throw new Error('Invalid document size');
      sizes.set(row.slice(tab + 1), size);
    }
  }
  const issues = policy.review(sizes).violations;
  const studies = changes.filter(([status, file]) => status !== 'D' && researchStudy(file)).map(([, file]) => file);
  if (!studies.length) return issues.sort();

  try {
    // Read only changed studies and test candidate modes at the same tip, even after a concurrent publication.
    const batch = (files: string[]) => files.map((file) => tip + ':' + file + '\0').join('');
    const content = objects(['cat-file', '-Z', '--batch=%(objectmode)'], batch(studies));
    if (content.length !== studies.length * 2 + 1) throw new Error('Unexpected study content');
    const owners = studies.map((file, i) =>
      regular(content[i * 2]!) ? researchOwnerCandidates(root, file, content[i * 2 + 1]!) : [],
    );
    const targets = [...new Set(owners.flat())];
    const modes = targets.length ? objects(['cat-file', '-Z', '--batch-check=%(objectmode)'], batch(targets)) : [''];
    if (modes.length !== targets.length + 1) throw new Error('Unexpected owner metadata');
    const present = new Set(targets.filter((_, index) => regular(modes[index]!)));
    for (const [index, file] of studies.entries()) {
      const issue = researchOwnerIssue(
        file,
        owners[index]!.find((candidate) => present.has(candidate)),
      );
      if (issue) issues.push(issue);
    }
  } catch {
    issues.push('Could not verify changed research owners at ' + tip + '. Check their Current contract links.');
  }
  return issues.sort();
}

function refTip(cwd: string, ref: string): string | undefined {
  const named = ref.startsWith('refs/');
  const result = gitResult(cwd, named ? ['show-ref', '--verify', '--hash', ref] : ['rev-parse', '--verify', ref]);
  if (named && result.status !== 0 && gitResult(cwd, ['show-ref', '--exists', ref]).status === 2) return undefined;
  const value = result.stdout.trim();
  if (result.status !== 0 || !oid.test(value)) throw new Error('Cannot read exact Git ref ' + ref);
  return value;
}

function ancestor(cwd: string, earlier: string, later: string): boolean {
  const result = gitResult(cwd, ['merge-base', '--is-ancestor', earlier, later]);
  if (result.status !== 0 && result.status !== 1)
    throw new Error('Cannot verify Git ancestry: ' + result.stderr.trim());
  return result.status === 0;
}

const exists = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

function requireIdle(cwd: string) {
  const gitDir = git(cwd, 'rev-parse', '--absolute-git-dir').trim();
  const busy = [
    'MERGE_HEAD',
    'CHERRY_PICK_HEAD',
    'REVERT_HEAD',
    'rebase-merge',
    'rebase-apply',
    'sequencer',
    'BISECT_START',
    'index.lock',
  ];
  if (busy.some((entry) => exists(join(gitDir, entry))))
    throw new Error('Worktree has a Git operation in progress: ' + cwd);
}

function requireClean(cwd: string) {
  requireIdle(cwd);
  if (git(cwd, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=none'))
    throw new Error('Worktree has changes or a Git operation in progress: ' + cwd);
}

function worktrees(cwd: string): Worktree[] {
  return git(cwd, 'worktree', 'list', '--porcelain', '-z')
    .split('\0\0')
    .filter(Boolean)
    .map((record) => {
      const fields = record.split('\0');
      if (!fields[0]?.startsWith('worktree ')) throw new Error('Invalid Git worktree record');
      return {
        path: fields[0].slice(9),
        head: fields.find((field) => field.startsWith('HEAD '))?.slice(5),
        branch: fields.find((field) => field.startsWith('branch '))?.slice(7),
        locked: fields.some((field) => field === 'locked' || field.startsWith('locked ')),
        prunable: fields.some((field) => field === 'prunable' || field.startsWith('prunable ')),
      };
    });
}

function sourceWorktree(root: string, branch: string, pending?: Approval): { approval: Approval; linked: boolean } {
  const registered = worktrees(root);
  const matches = registered.filter((entry) => entry.branch === branch);
  if (matches.length > 1) throw new Error('The task branch has more than one worktree: ' + branch);
  const row = matches[0];
  const tip = refTip(root, branch);
  if (tip !== undefined && gitResult(root, ['symbolic-ref', '--quiet', '--no-recurse', branch]).status !== 1)
    throw new Error('The task must be a direct local branch: ' + branch);
  if (!row) {
    if (!pending) throw new Error('The task branch must have a released linked worktree: ' + branch);
    if (tip !== undefined && tip !== pending.tip) throw new Error('The task ref changed during closeout: ' + branch);
    if (exists(pending.path) || registered.some((entry) => entry.path === pending.path))
      throw new Error('Worktree removal left a path to review before retrying: ' + pending.path);
    return { approval: pending, linked: false };
  }
  if (row.locked || row.prunable || row.path === root || !isAbsolute(row.path))
    throw new Error('The task worktree is locked or unavailable: ' + row.path);
  if (registered.some((entry) => entry.path.startsWith(row.path + sep)))
    throw new Error('The task worktree contains a separate registered worktree: ' + row.path);
  if (
    !tip ||
    tip !== row.head ||
    refTip(row.path, 'HEAD') !== tip ||
    git(row.path, 'symbolic-ref', 'HEAD').trim() !== branch
  )
    throw new Error('The task worktree and its branch must agree: ' + branch);
  if (pending && (tip !== pending.tip || row.path !== pending.path))
    throw new Error('The approved task worktree or tip changed: ' + branch);
  requireClean(row.path);
  return { approval: { branch, tip, path: row.path }, linked: true };
}

function readApproval(path: string, root: string, branch: string): Approval | undefined {
  if (!exists(path)) return undefined;
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (
    !value ||
    typeof value !== 'object' ||
    !('branch' in value) ||
    value.branch !== branch ||
    !('tip' in value) ||
    typeof value.tip !== 'string' ||
    !oid.test(value.tip) ||
    !('path' in value) ||
    typeof value.path !== 'string' ||
    !isAbsolute(value.path) ||
    value.path !== resolve(value.path) ||
    value.path === root ||
    ('remoteTip' in value &&
      value.remoteTip !== null &&
      (typeof value.remoteTip !== 'string' || !oid.test(value.remoteTip)))
  )
    throw new Error('Invalid pending worktree closeout record: ' + path);
  return {
    branch,
    tip: value.tip,
    path: value.path,
    ...('remoteTip' in value ? { remoteTip: value.remoteTip as string | null } : {}),
  };
}

function recordApproval(path: string, approval: Approval) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = path + '.' + randomUUID();
  writeFileSync(temporary, JSON.stringify(approval) + '\n', { flag: 'wx', mode: 0o600, flush: true });
  renameSync(temporary, path);
}

function originRefs(root: string, branch: string): Origin {
  const lines = git(root, 'ls-remote', '--refs', 'origin', dev, branch).trim().split('\n');
  const found = new Map<string, string>();
  for (const line of lines) {
    if (!line) continue;
    const [commit, ref] = line.split('\t');
    if (commit === undefined || !oid.test(commit) || (ref !== dev && ref !== branch) || found.has(ref))
      throw new Error('Origin returned ambiguous or invalid branch evidence');
    found.set(ref, commit);
  }
  const head = found.get(dev);
  if (!head) throw new Error('Origin does not advertise dev');
  return { dev: head, task: found.get(branch) };
}

function fetchDev(root: string, branch: string, track = true): Origin {
  git(
    root,
    'fetch',
    '--no-tags',
    '--no-prune',
    '--no-prune-tags',
    '--no-auto-maintenance',
    '--no-recurse-submodules',
    '--no-write-fetch-head',
    '--refmap=',
    'origin',
    track ? '+' + dev + ':' + trackingDev : dev,
  );
  const live = originRefs(root, branch);
  if (track && refTip(root, trackingDev) !== live.dev)
    throw new Error('Origin dev changed during fetch; retry from its new head');
  return live;
}

function expectRemoteTask(live: Origin, approvedTip: string | undefined, branch: string) {
  if (live.task !== undefined && live.task !== approvedTip)
    throw new Error('Origin task branch differs from its approved remote tip: ' + branch);
}

function publishedLocalRetirement(root: string, branch: string, tip: string): Origin | undefined {
  const live = originRefs(root, branch);
  if (live.task !== undefined) return undefined;
  if (gitResult(root, ['cat-file', '-e', live.dev + '^{commit}']).status !== 0) {
    const fetched = fetchDev(root, branch, false);
    expectRemoteTask(fetched, undefined, branch);
    if (fetched.dev !== live.dev) throw new Error('Origin dev changed during fetch; retry from its new head');
  }
  return ancestor(root, tip, live.dev) ? live : undefined;
}

function requirePrimary(root: string): string {
  if (worktrees(root)[0]?.path !== root || git(root, 'symbolic-ref', 'HEAD').trim() !== dev)
    throw new Error('Run finish-worktree from the primary dev checkout');
  requireIdle(root);
  return refTip(root, dev)!;
}

function advancePrimary(root: string, expected: string, target: string) {
  if (requirePrimary(root) !== expected) throw new Error('Primary dev changed during closeout; retry');
  if (target !== expected) git(root, 'merge', '--ff-only', '--no-autostash', '--no-overwrite-ignore', target);
  if (requirePrimary(root) !== target) throw new Error('Primary dev did not reach the approved revision');
  return target;
}

// Existing checkouts share this location and owner format. Ignore unrelated local settings.
function closeoutSettings(root: string) {
  const path = resolve(root, env.GOAL_LOCAL_CONFIG ?? '.temp/goal/local.json');
  function record(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid local closeout settings');
    return value as Record<string, unknown>;
  }
  function text(value: unknown) {
    if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid local closeout path or branch');
    return value;
  }
  let local: Record<string, unknown> = {};
  if (lstatSync(path, { throwIfNoEntry: false })) {
    if (gitResult(root, ['ls-files', '--error-unmatch', '--', path]).status === 0)
      throw new Error('Local closeout settings must be untracked');
    try {
      local = record(JSON.parse(readFileSync(path, 'utf8')));
    } catch {
      throw new Error('Cannot read local closeout settings');
    }
  }
  const policy = local.policy === undefined ? {} : record(local.policy);
  const overrides = policy.leases === undefined ? {} : record(policy.leases);
  const leases = { ...defaultLeases };
  for (const key of Object.keys(leases) as (keyof typeof leases)[]) {
    const value = overrides[key];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
      throw new Error('Invalid local closeout lease setting');
    leases[key] = value;
  }
  return {
    leases,
    stateDirectory: resolve(
      root,
      text(env.GOAL_STATE_DIRECTORY ?? (local.stateDirectory === undefined ? '.temp/goal' : local.stateDirectory)),
    ),
    branches: [local.mainBranch, local.integrationBranch, local.stabilizeBranch]
      .filter((branch) => branch !== undefined)
      .map(text),
  };
}

async function finishWorktree(name: string, retirementOnly: boolean) {
  const invocation = git(process.cwd(), 'rev-parse', '--show-toplevel').trimEnd();
  const root = worktrees(invocation)[0]!.path;
  const valid = gitResult(root, ['check-ref-format', '--branch', name]);
  if (valid.status !== 0 || valid.stdout.trimEnd() !== name || protectedPrefixes.has(name.split('/')[0]!))
    throw new Error('Expected an unprotected local task branch name');
  const settings = closeoutSettings(root);
  if (settings.branches.includes(name)) throw new Error('Expected an unprotected local task branch name');
  const branch = 'refs/heads/' + name;
  const taskState = join(root, '.temp', 'finish-worktree', createHash('sha256').update(branch).digest('hex'));
  const taskLease = acquireDirectoryLease(taskState + '.lease', settings.leases);
  let publishedChange: { base: string; tip: string } | undefined;
  let devLease: DirectoryLease | undefined;
  try {
    if (invocation !== root && git(invocation, 'symbolic-ref', 'HEAD').trim() !== branch)
      throw new Error('Run finish-worktree from the primary checkout or the nominated task worktree');
    const pushTarget = git(root, 'remote', 'get-url', '--push', '--all', 'origin');
    const readTarget = git(root, 'remote', 'get-url', '--all', 'origin');
    if (pushTarget !== readTarget || !/^[^\r\n]+\n$/u.test(pushTarget))
      throw new Error('Origin must have one common read and push URL for exact closeout');
    const pendingPath = taskState + '.json';
    const pending = readApproval(pendingPath, root, branch);
    const { approval, linked } = sourceWorktree(root, branch, pending);
    const localRetirement = retirementOnly ? publishedLocalRetirement(root, branch, approval.tip) : undefined;
    if (retirementOnly && !localRetirement)
      throw new Error('--no-update-primary only retires tasks already published on dev without a remote task branch');
    if (!localRetirement)
      devLease = acquireDirectoryLeaseWaiting(join(settings.stateDirectory, 'train.lease'), undefined, settings.leases);
    let primaryTip = localRetirement ? undefined : requirePrimary(root);
    const live = localRetirement ?? fetchDev(root, branch);
    const approvedRemoteTip = pending?.remoteTip === undefined ? live.task : (pending.remoteTip ?? undefined);
    const remoteTip = localRetirement ? undefined : approvedRemoteTip;
    expectRemoteTask(live, remoteTip, branch);
    if (live.task !== undefined && !ancestor(root, live.task, approval.tip))
      throw new Error('Origin task branch differs from the approved source history: ' + branch);
    if (primaryTip !== undefined && !ancestor(root, primaryTip, live.dev) && !ancestor(root, primaryTip, approval.tip))
      throw new Error(
        'Primary dev has unpublished or divergent commits outside the nominated task; integrate and review them first',
      );
    if (primaryTip !== undefined && !ancestor(root, approval.tip, live.dev)) {
      if (!linked) throw new Error('The removed worktree tip is not in published dev; retain its refs');
      if (!ancestor(root, live.dev, approval.tip))
        throw new Error(
          `Integrate Origin dev ${live.dev} in ${approval.path} and review the combined change before publishing`,
        );
      if (!sourceWorktree(root, branch, approval).linked)
        throw new Error('The task worktree disappeared before publication');
      primaryTip = advancePrimary(root, primaryTip, approval.tip);
      const beforePush = originRefs(root, branch);
      expectRemoteTask(beforePush, remoteTip, branch);
      if (beforePush.dev !== live.dev) throw new Error('Origin dev changed before publication; retry');
      if (requirePrimary(root) !== primaryTip) throw new Error('Primary dev changed before publication; retry');
      git(root, 'push', '--no-follow-tags', '--recurse-submodules=no', 'origin', primaryTip + ':' + dev);
      publishedChange = { base: live.dev, tip: primaryTip };
    }

    const published = localRetirement ?? fetchDev(root, branch);
    expectRemoteTask(published, remoteTip, branch);
    if (!localRetirement && !ancestor(root, approval.tip, published.dev))
      throw new Error('Origin dev has not confirmed the integration; retain the task');
    if (primaryTip !== undefined) advancePrimary(root, primaryTip, published.dev);

    const source = sourceWorktree(root, branch, approval);
    const beforeRemoval = originRefs(root, branch);
    expectRemoteTask(beforeRemoval, remoteTip, branch);
    if (beforeRemoval.dev !== published.dev) throw new Error('Origin dev changed before cleanup; retry');
    if (!pending || pending.remoteTip === undefined)
      recordApproval(pendingPath, { ...approval, remoteTip: remoteTip ?? null });
    if (source.linked) {
      prepareCheckGitCacheForWorktreeRemoval(approval.path);
      if (localRetirement && !sourceWorktree(root, branch, approval).linked)
        throw new Error('The task worktree disappeared before local removal; retry');
      git(root, 'worktree', 'remove', '--', approval.path);
    }
    if (sourceWorktree(root, branch, approval).linked) throw new Error('The task worktree is still registered');
    const beforeDelete = originRefs(root, branch);
    expectRemoteTask(beforeDelete, remoteTip, branch);
    if (beforeDelete.dev !== published.dev) throw new Error('Origin dev changed before ref retirement; retry');
    if (!localRetirement && beforeDelete.task !== undefined)
      git(
        root,
        'push',
        '--no-follow-tags',
        '--recurse-submodules=no',
        '--force-with-lease=' + branch + ':' + beforeDelete.task,
        'origin',
        ':' + branch,
      );
    const settled = localRetirement ? originRefs(root, branch) : fetchDev(root, branch);
    if (
      settled.task !== undefined ||
      (localRetirement ? settled.dev !== published.dev : !ancestor(root, approval.tip, settled.dev))
    )
      throw new Error('Origin did not confirm task retirement and published source; retain the local ref');
    if (sourceWorktree(root, branch, approval).linked)
      throw new Error('The task worktree reappeared; retain the local ref');
    if (refTip(root, branch) !== undefined) git(root, 'update-ref', '--no-deref', '-d', branch, approval.tip);
    if (refTip(root, branch) !== undefined) throw new Error('The task ref still exists: ' + branch);
    const branchSection = 'branch.' + name;
    const keyPrefix = branchSection + '.';
    const localKeys = git(root, 'config', '--local', '--name-only', '--null', '--list').split('\0');
    if (localKeys.some((key) => key.startsWith(keyPrefix) && !key.slice(keyPrefix.length).includes('.')))
      git(root, 'config', '--local', '--remove-section', branchSection);
    unlinkSync(pendingPath);
    console.log('Published ' + approval.tip + ' on Origin dev ' + settled.dev + ' and retired ' + name);
  } finally {
    try {
      devLease?.release();
    } finally {
      taskLease.release();
    }
  }

  // No writes or gates. Read the exact published trees after releasing both leases, even
  // when other tasks have already moved dev or left edits in the primary checkout.
  if (publishedChange) {
    const { base, tip } = publishedChange;
    const added: string[] = [];
    const removed: string[] = [];
    const edited: string[] = [];
    const sources: string[] = [];
    const migrations: [string, string][] = [];
    const changedFiles = new Set<string>();
    const documents: [string, string][] = [];
    try {
      const fields = git(
        root,
        'diff',
        '--no-renames',
        '--name-status',
        '-z',
        '--diff-filter=ADMT',
        base,
        tip,
        '--',
      ).split('\0');
      for (let i = 0; i + 1 < fields.length; i += 2) {
        const file = fields[i + 1]!;
        if (fields[i] === 'M') edited.push(file);
        if (fields[i] === 'A') added.push(file);
        if (fields[i] === 'D') removed.push(file);
        else if (file === MANIFEST_PATH || file === BOUNDARY_BASELINE_PATH || /\.[cm]?[jt]sx?$/.test(file))
          sources.push(file);
        if (file.startsWith('services/')) migrations.push([fields[i]!, file]);
        changedFiles.add(file);
        if (!file.startsWith('.temp/') && /(?:\.md|\.capabilities\.[^/]*)$/.test(file))
          documents.push([fields[i]!, file]);
      }
      const notices = publishedAcceptanceAdvice(root, env, base, tip, removed, edited);
      if (notices.length) console.warn(`Acceptance references for ${base}..${tip}`);
      for (const notice of notices.slice(0, 8)) console.warn(notice.slice(0, 320).replace(/[\x00-\x1f\x7f]/g, '?'));
      if (notices.length > 8)
        console.warn(`${notices.length - 8} more references. Use bun run guide --path <file> --all.`);
    } catch {
      console.warn(`Could not locate acceptance references for ${base}..${tip}. Publication and retirement succeeded.`);
    }
    try {
      const notices = publishedMigrationAdvice(root, base, tip, migrations);
      if (notices.length) console.warn(notices.join(' '));
    } catch {
      console.warn('Could not identify changed migration inputs. Publication and retirement succeeded.');
    }
    if (changedFiles.size) {
      try {
        const review = publishedInstallerChanges(root, base, tip, changedFiles);
        if (review.length)
          console.warn(
            `Review ${review.join(', ')} at ${tip} before reusing database evidence. SQL digests omit installer changes.`,
          );
      } catch {
        console.warn(
          `Could not compare database installers at ${base} and ${tip}. Publication and retirement succeeded.`,
        );
      }
    }
    if (documents.length) {
      const review = `bun scripts/docs-check.ts --changed ${base}`;
      try {
        const issues = await publishedDocumentIssues(root, tip, documents);
        for (const issue of issues.slice(0, 8))
          console.warn('Review ' + issue.slice(0, 320).replace(/[\x00-\x1f\x7f]/g, '?'));
        if (issues.length) {
          const more = issues.length > 8 ? String(issues.length - 8) + ' more findings. ' : '';
          console.warn(more + 'Inspect documents at ' + tip + ' with ' + review);
        }
      } catch {
        console.warn(`Document review unavailable. Publication and retirement succeeded. Inspect with ${review}`);
      }
    }
    if (added.length || removed.length || sources.length) {
      try {
        const manifest = JSON.parse(git(root, 'show', tip + ':' + MANIFEST_PATH));
        let issues = 0;
        for (const [file, registrations] of fileRegistrations(manifest, removed)) {
          if (++issues <= 8)
            console.warn(`Review ${MANIFEST_PATH} for removed ${file} — still listed in ${registrations.join(', ')}`);
        }
        for (const file of added) {
          const issue = productionOwnership(manifest, file)?.issue;
          if (!issue) continue;
          if (++issues <= 8) console.warn(`Review ${MANIFEST_PATH} for ${file} — ${issue}`);
        }
        if (issues > 8) console.warn(`${issues - 8} more ownership issues. Use bun run guide --path <file>.`);
        if (sources.length || removed.length) {
          const review = `bun scripts/architecture.ts --imports ${base} ${tip}`;
          try {
            const { issues, outsideRoots, initializers, exceptions, incomplete } = reviewPublishedImports(
              root,
              manifest,
              sources,
              base,
              tip,
              env,
              1024,
              removed,
            );
            const notices = [
              ...incomplete.map((path) => 'Incomplete import comparison. Check syntax in both revisions of ' + path),
              ...issues.map((issue) => 'Review ' + issue),
              ...initializers.map((notice) => 'Review ' + notice),
              ...outsideRoots.map((path) => 'Check whether this file ships: ' + path),
              ...exceptions,
            ];
            for (const notice of notices.slice(0, 8))
              console.warn(notice.slice(0, 320).replace(/[\x00-\x1f\x7f]/g, '?'));
            if (notices.length > 8) console.warn(`${notices.length - 8} more import notices. See all with ${review}`);
          } catch {
            console.warn(
              `Direct import review unavailable. Publication and retirement succeeded. Inspect with ${review}`,
            );
          }
        }
      } catch {
        console.warn('Could not resolve production file registrations. Publication and retirement succeeded.');
      }
    }
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const retirementOnly = args[0] === '--no-update-primary';
    if (retirementOnly) args.shift();
    if (args.length !== 1) throw new Error('Usage: bun scripts/finish-worktree.ts [--no-update-primary] <task-branch>');
    await finishWorktree(args[0]!, retirementOnly);
  } catch (error) {
    console.error('finish-worktree: ' + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  }
}
