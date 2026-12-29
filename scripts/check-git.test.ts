import { afterEach, expect, spyOn, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { processIdentity } from './check-custody.ts';
import { withCheckGitTransfer } from './remote-check.ts';
import {
  CHECK_GIT_RELEASE_RETRY_MS,
  stageCheckGit,
  restoreCheckGit,
  releaseCheckGit,
  sweepCheckGit,
  fetchCheckGitScript,
  candidateSupportsAdditionalShallowCommits,
  type CheckGitPublication,
} from './check-git.ts';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function sandbox() {
  const root = mkdtempSync(join(import.meta.dir, '../.temp/rezics-check-git-'));
  roots.push(root);
  return root;
}
function git(cwd: string, ...args: string[]) {
  const run = Bun.spawnSync(['git', ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30000,
  });
  expect(run.exitCode, run.stderr.toString()).toBe(0);
  return run.stdout.toString().trim();
}
function repository(root: string) {
  const source = join(root, 'source');
  mkdirSync(source);
  git(source, 'init', '-q');
  writeFileSync(join(source, '.git/info/exclude'), '.temp/check-git-publications/\n');
  git(source, 'config', 'user.email', 'fixture@example.test');
  git(source, 'config', 'user.name', 'Fixture');
  writeFileSync(join(source, 'tracked.txt'), 'historical\n');
  writeFileSync(join(source, 'staged.txt'), 'old\n');
  git(source, 'add', 'tracked.txt', 'staged.txt');
  git(source, 'commit', '-qm', 'first native commit');
  const historical = git(source, 'rev-parse', 'HEAD');
  writeFileSync(join(source, 'tracked.txt'), 'base\n');
  git(source, 'commit', '-qam', 'second native commit');
  const base = git(source, 'rev-parse', 'HEAD');
  git(source, 'branch', 'dev', base);
  writeFileSync(join(source, 'tracked.txt'), 'committed\n');
  git(source, 'commit', '-qam', 'third native commit');
  const head = git(source, 'rev-parse', 'HEAD');
  const commit = (message: string, ...parents: string[]) =>
    git(source, 'commit-tree', head + '^{tree}', ...parents.flatMap((id) => ['-p', id]), '-m', message);
  return { source, historical, base, head, commit };
}
function copyWorkingFiles(source: string, target: string) {
  mkdirSync(target);
  for (const file of ['tracked.txt', 'staged.txt', 'untracked.txt']) {
    if (existsSync(join(source, file))) cpSync(join(source, file), join(target, file));
  }
}

test('native check Git custody retains the candidate and base as shallow history with independent worktree creation', async () => {
  const root = sandbox();
  const { source, historical, base, head } = repository(root);
  const linked = join(root, 'linked-source');
  git(source, 'worktree', 'add', '--detach', linked, head);
  writeFileSync(join(linked, 'staged.txt'), 'staged\n');
  git(linked, 'add', 'staged.txt');
  writeFileSync(join(linked, 'tracked.txt'), 'unstaged\n');
  writeFileSync(join(linked, 'untracked.txt'), 'new\n');
  git(source, 'config', 'remote.private.url', 'https://secret.invalid/credential-must-not-travel');
  const original = git(linked, 'status', '--porcelain=v1');
  const artifacts = join(root, 'artifacts');
  mkdirSync(artifacts);
  const manifest = await stageCheckGit(linked, artifacts);
  expect(JSON.parse(readFileSync(manifest, 'utf8')).format).toBe('rezics-native-git-snapshot-v1');
  const transferred = join(root, 'transferred');
  cpSync(artifacts, transferred, { recursive: true });
  const copiedManifest = join(transferred, manifest.slice(artifacts.length + 1));
  expect(dirname(manifest).startsWith(artifacts)).toBe(true);
  expect(git(linked, 'status', '--porcelain=v1')).toBe(original);
  const checkout = join(root, 'remote');
  copyWorkingFiles(linked, checkout);
  rmSync(linked, { recursive: true, force: true });
  rmSync(source, { recursive: true, force: true });
  rmSync(artifacts, { recursive: true, force: true });
  await restoreCheckGit(copiedManifest, checkout);
  expect(git(checkout, 'rev-parse', 'HEAD')).toBe(head);
  expect(git(checkout, 'rev-parse', '--is-shallow-repository')).toBe('true');
  expect(git(checkout, 'merge-base', 'dev', 'HEAD')).toBe(base);
  expect(git(checkout, 'diff', '--name-only', 'dev...HEAD')).toBe('tracked.txt');
  expect(git(checkout, 'rev-list', '--all')).not.toContain(historical);
  expect(git(checkout, 'status', '--porcelain=v1')).toBe(original);
  expect(readFileSync(join(checkout, 'tracked.txt'), 'utf8')).toBe('unstaged\n');
  expect(git(checkout, 'config', '--local', '--list')).not.toContain('credential-must-not-travel');
  const child = join(root, 'native-child');
  git(checkout, 'worktree', 'add', '--detach', child, 'HEAD');
  expect(readFileSync(join(child, 'tracked.txt'), 'utf8')).toBe('committed\n');
  git(checkout, 'worktree', 'remove', child);
}, 30000);

test('a merged side branch keeps its commits without reopening ancestors behind the check base', async () => {
  const root = sandbox();
  const source = join(root, 'source');
  mkdirSync(source);
  git(source, 'init', '-q', '-b', 'dev');
  git(source, 'config', 'user.email', 'fixture@example.test');
  git(source, 'config', 'user.name', 'Fixture');
  writeFileSync(join(source, 'old.txt'), 'deleted history\n');
  git(source, 'add', 'old.txt');
  git(source, 'commit', '-qm', 'historical tree');
  const history = git(source, 'rev-parse', 'HEAD');
  git(source, 'rm', '-q', 'old.txt');
  git(source, 'commit', '-qm', 'fork point before the check base');
  const fork = git(source, 'rev-parse', 'HEAD');
  git(source, 'branch', 'side');
  git(source, 'commit', '--allow-empty', '-qm', 'check base');
  const base = git(source, 'rev-parse', 'HEAD');
  git(source, 'branch', 'candidate');
  git(source, 'switch', '-q', 'side');
  git(source, 'commit', '--allow-empty', '-qm', 'keep this side branch commit');
  const side = git(source, 'rev-parse', 'HEAD');
  git(source, 'switch', '-q', 'dev');
  git(source, 'merge', '--no-ff', '-qm', 'merge the older side branch', 'side');
  const dev = git(source, 'rev-parse', 'HEAD');
  git(source, 'switch', '-q', 'candidate');
  writeFileSync(join(source, 'tracked.txt'), 'candidate source\n');
  git(source, 'add', 'tracked.txt');
  git(source, 'commit', '-qm', 'candidate source');
  const head = git(source, 'rev-parse', 'HEAD');

  const legacy = await stageCheckGit(source, join(root, 'legacy-artifacts'), undefined, {
    allowAdditionalShallowCommits: candidateSupportsAdditionalShallowCommits(source),
  });
  expect(JSON.parse(readFileSync(legacy, 'utf8')).pack.additionalShallowCommits).toBeUndefined();
  expect(candidateSupportsAdditionalShallowCommits(join(import.meta.dir, '..'))).toBe(true);
  const manifest = await stageCheckGit(source, join(root, 'artifacts'));
  expect(JSON.parse(readFileSync(manifest, 'utf8')).pack.additionalShallowCommits).toEqual([fork]);
  const checkout = join(root, 'remote');
  copyWorkingFiles(source, checkout);
  rmSync(source, { recursive: true, force: true });
  await restoreCheckGit(manifest, checkout);
  expect(git(checkout, 'rev-parse', 'HEAD')).toBe(head);
  expect(git(checkout, 'rev-parse', 'dev')).toBe(dev);
  expect(git(checkout, 'merge-base', '--all', 'HEAD', 'dev')).toBe(base);
  expect(git(checkout, 'diff', '--name-only', 'dev...HEAD')).toBe('tracked.txt');
  const commits = git(checkout, 'rev-list', '--all').split('\n');
  expect(commits).toContain(side);
  expect(commits).toContain(fork);
  expect(commits).not.toContain(history);
  expect(git(checkout, 'status', '--porcelain=v1')).toBe('');
}, 30000);

test('parallel merges from the same older fork retain both sides without a second check base', async () => {
  const root = sandbox();
  const { source, historical, base: fork, head: base } = repository(root);
  const mergeSide = (name: string) => {
    const side = git(source, 'commit-tree', fork + '^{tree}', '-p', fork, '-m', name);
    const tip = git(source, 'commit-tree', base + '^{tree}', '-p', base, '-p', side, '-m', 'merge ' + name);
    return { side, tip };
  };
  const left = mergeSide('left');
  const right = mergeSide('right');
  git(source, 'update-ref', 'refs/heads/dev', left.tip);
  git(source, 'switch', '-q', '--detach', right.tip);
  const manifest = await stageCheckGit(source, join(root, 'artifacts'));
  const checkout = join(root, 'remote');
  copyWorkingFiles(source, checkout);
  await restoreCheckGit(manifest, checkout);
  expect(git(checkout, 'merge-base', '--all', 'HEAD', 'dev')).toBe(base);
  const commits = git(checkout, 'rev-list', '--all').split('\n');
  expect(commits).toContain(left.side);
  expect(commits).toContain(right.side);
  expect(commits).not.toContain(historical);
}, 30000);

test('concurrent integrations keep both real merge bases without reopening their shared history', async () => {
  const root = sandbox();
  const { source, historical, base: fork, head: first, commit } = repository(root);
  const second = commit('other shared change', fork);
  // Both integrations have also picked up independent work from the older fork.
  const head = commit('candidate integration', first, second, commit('candidate side', fork));
  const dev = commit('published integration', second, first, commit('published side', fork));
  git(source, 'update-ref', 'refs/heads/dev', dev);
  git(source, 'switch', '-q', '--detach', head);
  const preferred = git(source, 'merge-base', 'HEAD', 'dev');
  const comparison = git(source, 'rev-list', 'HEAD...dev').split('\n').sort();
  const manifest = await stageCheckGit(source, join(root, 'artifacts'));
  const checkout = join(root, 'remote');
  copyWorkingFiles(source, checkout);
  await restoreCheckGit(manifest, checkout);
  expect(git(checkout, 'merge-base', 'HEAD', 'dev')).toBe(preferred);
  expect(git(checkout, 'merge-base', '--all', 'HEAD', 'dev').split('\n').sort()).toEqual([first, second].sort());
  expect(git(checkout, 'rev-list', 'HEAD...dev').split('\n').sort()).toEqual(comparison);
  expect(git(checkout, 'rev-list', '--all').split('\n')).not.toContain(historical);
}, 30000);

test('merges with a live parent on each side keep the path from the real base to their shared fork', async () => {
  const root = sandbox();
  const { source, historical, base: fork, head: link, commit } = repository(root);
  const sibling = commit('unrelated base parent', historical);
  const base = commit('shared integration', link, sibling);
  // Cutting either merge at the fork would also disconnect its only path to the live work.
  const integrate = (name: string) => {
    const live = commit(name + ' work', historical);
    const merge = commit(name + ' merge', fork, live);
    return commit(name, base, merge);
  };
  const head = integrate('candidate');
  const dev = integrate('published');
  git(source, 'update-ref', 'refs/heads/dev', dev);
  git(source, 'switch', '-q', '--detach', head);
  mkdirSync(join(source, 'scripts'));
  cpSync(join(import.meta.dir, 'check-git.ts'), join(source, 'scripts/check-git.ts'));
  writeFileSync(join(source, 'staged.txt'), 'staged separately\n');
  git(source, 'add', 'staged.txt');
  const index = git(source, 'write-tree');
  const comparison = git(source, 'rev-list', 'HEAD...dev').split('\n').sort();
  const manifest = await stageCheckGit(source, join(root, 'artifacts'));
  const checkout = join(root, 'remote');
  copyWorkingFiles(source, checkout);
  await restoreCheckGit(manifest, checkout);
  expect(git(checkout, 'rev-parse', 'HEAD', 'dev').split('\n')).toEqual([head, dev]);
  expect(git(checkout, 'write-tree')).toBe(index);
  expect(git(checkout, 'merge-base', '--all', 'HEAD', 'dev')).toBe(base);
  expect(git(checkout, 'rev-list', 'HEAD...dev').split('\n').sort()).toEqual(comparison);
  expect(git(checkout, 'rev-list', '--all').split('\n')).not.toContain(historical);
}, 30000);

test('native check Git custody gives concurrent physical runs independent mutable indexes', async () => {
  const root = sandbox();
  const { source, head } = repository(root);
  git(source, 'branch', '-D', 'dev');
  writeFileSync(join(source, 'untracked.txt'), 'separate\n');
  const inputs = [join(root, 'input-one'), join(root, 'input-two')];
  for (const input of inputs) mkdirSync(input);
  const manifests = await Promise.all(inputs.map((input) => stageCheckGit(source, input)));
  const snapshot = JSON.parse(readFileSync(manifests[0]!, 'utf8')) as { dev: string | null; shallow: string };
  expect(snapshot.dev).toBeNull();
  expect(snapshot.shallow).toBe(head);
  const targets = [join(root, 'run-one'), join(root, 'run-two')];
  for (const target of targets) copyWorkingFiles(source, target);
  await Promise.all(targets.map((target, index) => restoreCheckGit(manifests[index]!, target)));
  expect(git(targets[0]!, 'rev-parse', '--is-shallow-repository')).toBe('true');
  writeFileSync(join(targets[0]!, 'tracked.txt'), 'only run one\n');
  git(targets[0]!, 'add', 'tracked.txt');
  expect(git(targets[0]!, 'diff', '--cached', '--name-only')).toBe('tracked.txt');
  expect(git(targets[1]!, 'diff', '--cached', '--name-only')).toBe('');
  expect(git(source, 'rev-parse', 'HEAD')).toBe(head);
  expect(git(source, 'diff', '--cached', '--name-only')).toBe('');
  expect(readFileSync(join(targets[1]!, 'tracked.txt'), 'utf8')).toBe('committed\n');
}, 30000);

test('native check Git custody rejects retired and corrupt manifests before publishing a usable repository', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const artifacts = join(root, 'artifacts');
  mkdirSync(artifacts);
  const manifest = await stageCheckGit(source, artifacts);
  const snapshot = JSON.parse(readFileSync(manifest, 'utf8'));
  const checkout = join(root, 'remote');
  copyWorkingFiles(source, checkout);
  writeFileSync(manifest, JSON.stringify({ ...snapshot, format: 'rezics-native-git-snapshot-v2' }));
  await expect(restoreCheckGit(manifest, checkout)).rejects.toThrow('snapshot manifest is invalid');
  writeFileSync(manifest, 'corrupt incomplete snapshot\n');
  await expect(restoreCheckGit(manifest, checkout)).rejects.toThrow();
  expect(readFileSync(join(checkout, 'tracked.txt'), 'utf8')).toBe('committed\n');
  expect(existsSync(join(checkout, '.git'))).toBe(false);
}, 30000);

function publicOrigin(root: string, source: string) {
  const origin = join(root, 'origin.git');
  git(root, 'init', '--bare', '-q', origin);
  git(source, 'remote', 'add', 'origin', origin);
  git(source, 'push', '-q', 'origin', 'HEAD:refs/heads/dev');
  return origin;
}
function advertiseStagedTree(source: string, branch: string) {
  const tree = git(source, 'write-tree');
  const commit = git(source, 'commit-tree', tree, '-p', 'HEAD', '-m', 'public staged tree fixture');
  git(source, 'push', '-q', 'origin', `${commit}:refs/heads/${branch}`);
  return tree;
}
function fetchPublication(publication: CheckGitPublication, checkout: string, store: string, origin: string) {
  return Bun.spawnSync(['sh', '-c', fetchCheckGitScript(publication, checkout, store, origin)], {
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30000,
  });
}

test('a fetch owns the run lock before ref mutation and removes its pathname under the store lock', () => {
  const publication: CheckGitPublication = {
    format: 'rezics-native-git-snapshot-v1',
    objectFormat: 'sha1',
    head: 'a'.repeat(40),
    indexTree: 'b'.repeat(40),
    dev: 'c'.repeat(40),
    shallow: 'd'.repeat(40),
    remote: { ref: 'refs/checks/lock-scope', commit: 'e'.repeat(40) },
  };
  const retired = { ...publication };
  Reflect.set(retired, 'format', 'rezics-native-git-snapshot-v2');
  expect(() => fetchCheckGitScript(retired, '/tmp/lock-scope', '/tmp/check-git.git')).toThrow(
    'invalid published snapshot',
  );
  const script = fetchCheckGitScript(publication, '/tmp/lock-scope', '/tmp/check-git.git');
  const lockFile = "lock='/tmp/check-git.git.lock'";
  const pinFile = "preparing='/tmp/check-git.git.preparing/lock-scope'";
  const gcLock = "flock -x '/tmp/check-git.git.lock'";
  const storeLock = script.indexOf('flock -x 9');
  const rootGuard = script.indexOf('if [ -e "$root" ] || [ -L "$root" ]; then');
  const pin = script.indexOf('if ! flock -n 8; then');
  const fetch = script.indexOf('fetch --no-tags --no-write-fetch-head');
  const release = script.indexOf('store_locked=0\nflock -u 9');
  const checkout = script.indexOf('checkout-index --all --force');
  const lockFetchPhase = script.indexOf('REMOTE_CHECK_PHASE\\tshared-store lock/fetch');
  const checkoutStart = script.indexOf("checkout_started=$(python3 -c 'import time; print(time.monotonic_ns())')");
  const checkoutPhase = script.indexOf('REMOTE_CHECK_PHASE\\tcheckout');
  const gc = script.indexOf('gc --quiet --prune=7.days.ago');
  expect(script.indexOf(lockFile)).toBeGreaterThan(-1);
  expect(script.indexOf(pinFile)).toBeGreaterThan(-1);
  expect(script.indexOf('exec 9>>"$lock"')).toBeGreaterThan(-1);
  expect(script.indexOf('exec 8>>"$preparing"')).toBeGreaterThan(-1);
  expect(rootGuard).toBeGreaterThan(storeLock);
  expect(pin).toBeGreaterThan(rootGuard);
  expect(fetch).toBeGreaterThan(pin);
  expect(release).toBeGreaterThan(fetch);
  expect(checkout).toBeGreaterThan(release);
  expect(script.lastIndexOf('rm -f -- "$preparing"')).toBeGreaterThan(checkout);
  expect(lockFetchPhase).toBeGreaterThan(release);
  expect(checkoutStart).toBeGreaterThan(lockFetchPhase);
  expect(checkoutPhase).toBeGreaterThan(checkout);
  expect(script.indexOf(gcLock)).toBeGreaterThan(checkout);
  expect(gc).toBeGreaterThan(script.indexOf(gcLock));
  expect(script.indexOf(gcLock, script.indexOf(gcLock) + 1)).toBe(-1);
});

test('concurrent fetches of one store checkout independently after the shared fetch lock', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  writeFileSync(join(source, 'staged.txt'), 'staged candidate\n');
  git(source, 'add', 'staged.txt');
  const indexTree = advertiseStagedTree(source, 'staged-fixture');
  const manifestPath = await stageCheckGit(source, join(root, 'publication'), { ref: 'refs/checks/shared-store' });
  const publication = JSON.parse(readFileSync(manifestPath, 'utf8')) as CheckGitPublication;
  const store = join(root, 'check-git.git');
  const checkouts = [join(root, 'runs', 'one'), join(root, 'runs', 'two')];
  const procs = checkouts.map((checkout) =>
    Bun.spawn(['sh', '-c', fetchCheckGitScript(publication, checkout, store, origin)], {
      stdout: 'pipe',
      stderr: 'pipe',
    }),
  );
  const results = await Promise.all(
    procs.map(async (proc) => ({
      exitCode: await proc.exited,
      stderr: await new Response(proc.stderr).text(),
    })),
  );
  for (const result of results) expect(result.exitCode, result.stderr).toBe(0);
  for (const checkout of checkouts) {
    expect(git(checkout, 'write-tree')).toBe(indexTree);
    expect(readFileSync(join(checkout, 'staged.txt'), 'utf8')).toBe('staged candidate\n');
  }
  writeFileSync(join(checkouts[0]!, 'tracked.txt'), 'only run one\n');
  expect(readFileSync(join(checkouts[1]!, 'tracked.txt'), 'utf8')).toBe('committed\n');
}, 30000);

test('a public check sends only its synthetic commit and both hosts restore the exact native identities', async () => {
  const root = sandbox();
  const { source, base } = repository(root);
  writeFileSync(join(source, 'large.bin'), randomBytes(128000));
  git(source, 'add', 'large.bin');
  git(source, 'commit', '-qm', 'shared public objects');
  const head = git(source, 'rev-parse', 'HEAD');
  const origin = publicOrigin(root, source);
  writeFileSync(join(source, 'staged.txt'), 'staged candidate\n');
  git(source, 'add', 'staged.txt');
  const indexTree = advertiseStagedTree(source, 'staged-fixture');
  const previous = new Set(
    git(root, '--git-dir', origin, 'rev-list', '--objects', '--all')
      .split('\n')
      .map((line) => line.split(' ')[0]),
  );
  const status = git(source, 'status', '--porcelain');
  const manifestPath = await stageCheckGit(source, join(root, 'publication'), { ref: 'refs/checks/worker-check' });
  const publication = JSON.parse(readFileSync(manifestPath, 'utf8')) as CheckGitPublication;
  expect(publication.remote.ref).toBe('refs/checks/worker-check');
  expect(git(root, '--git-dir', origin, 'rev-parse', 'refs/heads/dev')).toBe(head);
  const added = git(root, '--git-dir', origin, 'rev-list', '--objects', '--all')
    .split('\n')
    .map((line) => line.split(' ')[0]!)
    .filter((oid) => !previous.has(oid));
  expect(added).toEqual([publication.remote.commit]);
  const bytes = added.reduce(
    (sum, oid) => sum + statSync(join(origin, 'objects', oid.slice(0, 2), oid.slice(2))).size,
    0,
  );
  expect(bytes).toBeLessThan(2048);
  for (const host of ['host-one', 'host-two']) {
    const checkout = join(root, host, 'runs', 'worker-check');
    const store = join(root, host, 'check-git.git');
    const restored = fetchPublication(publication, checkout, store, origin);
    expect(restored.exitCode, restored.stderr.toString()).toBe(0);
    expect(git(checkout, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(checkout, 'write-tree')).toBe(indexTree);
    expect(git(checkout, 'rev-parse', 'dev')).toBe(base);
    expect(readFileSync(join(checkout, 'staged.txt'), 'utf8')).toBe('staged candidate\n');
    expect(readFileSync(join(checkout, '.git/objects/info/alternates'), 'utf8').trim()).toBe(join(store, 'objects'));
  }
  expect(git(source, 'status', '--porcelain')).toBe(status);
  await releaseCheckGit(source, manifestPath);
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/')).toBe('');
}, 30000);

test.each(['authority', 'fetch'])(
  '%s failure falls back to a full snapshot with identical HEAD, index and dev',
  async (failure) => {
    const root = sandbox();
    const { source, head, base } = repository(root);
    publicOrigin(root, source);
    writeFileSync(join(source, 'staged.txt'), 'staged\n');
    git(source, 'add', 'staged.txt');
    const indexTree = advertiseStagedTree(source, 'staged-fixture');
    writeFileSync(join(source, 'tracked.txt'), 'unstaged\n');
    if (failure === 'authority') git(source, 'remote', 'set-url', 'origin', join(root, 'unreachable.git'));
    const published = await stageCheckGit(source, join(root, 'publication'), { ref: 'refs/checks/fallback' });
    let manifest = published;
    if (failure === 'fetch') {
      const publication = JSON.parse(readFileSync(published, 'utf8')) as CheckGitPublication;
      const result = fetchPublication(
        publication,
        join(root, 'failed-fetch'),
        join(root, 'store.git'),
        join(root, 'unreachable.git'),
      );
      expect(result.exitCode).not.toBe(0);
      expect(existsSync(join(root, 'failed-fetch/.git'))).toBe(false);
      manifest = await stageCheckGit(source, join(root, 'fallback'));
    }
    expect(existsSync(join(dirname(manifest), 'snapshot.pack'))).toBe(true);
    const checkout = join(root, 'restored');
    copyWorkingFiles(source, checkout);
    await restoreCheckGit(manifest, checkout);
    expect(git(checkout, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(checkout, 'write-tree')).toBe(indexTree);
    expect(git(checkout, 'rev-parse', 'dev')).toBe(base);
    expect(git(checkout, 'status', '--porcelain')).toBe(git(source, 'status', '--porcelain'));
    if (failure === 'fetch') await releaseCheckGit(source, published);
  },
  30000,
);

test('private key material in the staged tree is refused before a ref can be pushed', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  writeFileSync(join(source, 'staged.txt'), ['-----BEGIN', 'PRIVATE KEY-----'].join(' '));
  git(source, 'add', 'staged.txt');
  writeFileSync(join(source, 'staged.txt'), 'innocent working file\n');
  await expect(stageCheckGit(source, join(root, 'publication'), { ref: 'refs/checks/secret' })).rejects.toThrow(
    'private key',
  );
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/')).toBe('');
}, 30000);

function publicationFixture(hook: string) {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  const log = join(root, 'pushes');
  const receive = join(origin, 'hooks/pre-receive');
  writeFileSync(receive, `#!/bin/sh\ncat >> '${log}'\n${hook}\n`);
  chmodSync(receive, 0o755);
  return { root, source, origin, log };
}

test.each(['private HEAD', 'ahead dev', 'staged overlay', 'stale tracking ref', 'split origin'])(
  '%s uses the exact native pack without attempting a check-ref push',
  async (input) => {
    const { root, source, origin, log } = publicationFixture('exit 0');
    const workspace = join(root, 'detached');
    git(source, 'worktree', 'add', '--detach', workspace, 'HEAD');
    if (input === 'ahead dev') {
      const privateDev = git(source, 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'unpublished dev');
      git(source, 'update-ref', 'refs/heads/dev', privateDev);
    } else if (input === 'private HEAD') {
      git(workspace, 'commit', '--allow-empty', '-qm', 'unpublished HEAD');
    } else if (input === 'staged overlay') {
      writeFileSync(join(workspace, 'staged.txt'), 'private staged content\n');
      git(workspace, 'add', 'staged.txt');
    } else if (input === 'stale tracking ref') {
      git(source, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
      git(root, '--git-dir', origin, 'update-ref', 'refs/checks/old', git(source, 'rev-parse', 'HEAD'));
      git(root, '--git-dir', origin, 'update-ref', 'refs/heads/dev', git(source, 'rev-parse', 'dev'));
    } else {
      const unrelated = join(root, 'different.git');
      git(root, 'init', '--bare', '-q', unrelated);
      git(source, 'remote', 'set-url', 'origin', unrelated);
      git(source, 'remote', 'set-url', '--push', 'origin', origin);
    }
    const pushMarker = join(root, 'push-attempt');
    const prePush = join(source, '.git/hooks/pre-push');
    writeFileSync(prePush, `#!/bin/sh\ntouch '${pushMarker}'\n`, { mode: 0o755 });
    const head = git(workspace, 'rev-parse', 'HEAD');
    const dev = git(workspace, 'rev-parse', 'dev');
    const indexTree = git(workspace, 'write-tree');
    const manifest = await stageCheckGit(workspace, join(root, 'publication'), { ref: 'refs/checks/private' });
    expect(existsSync(pushMarker)).toBe(false);
    expect(existsSync(log)).toBe(false);
    expect(existsSync(join(workspace, '.temp/check-git-publications'))).toBe(false);
    expect(existsSync(join(dirname(manifest), 'snapshot.pack'))).toBe(true);
    const checkout = join(root, 'restored');
    copyWorkingFiles(workspace, checkout);
    await restoreCheckGit(manifest, checkout);
    expect(git(checkout, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(checkout, 'rev-parse', 'dev')).toBe(dev);
    expect(git(checkout, 'write-tree')).toBe(indexTree);
    expect(git(checkout, 'status', '--porcelain')).toBe(git(workspace, 'status', '--porcelain'));
  },
  30000,
);

test('one failed push retries the identical candidate and retains redacted transport diagnostics', async () => {
  const { root, source, origin, log } = publicationFixture(
    `if [ "$(wc -l < '../pushes')" -eq 1 ]; then echo 'fatal: gateway https://user:credential@github.test/repo?token=private authorization: Bearer hidden' >&2; exit 1; fi`,
  );
  const errors: string[] = [];
  const output = spyOn(console, 'error').mockImplementation((message) => {
    errors.push(String(message));
  });
  try {
    const path = await stageCheckGit(source, join(root, 'publication'), {
      ref: 'refs/checks/retry',
      backoff: async () => {},
    });
    const publication = JSON.parse(readFileSync(path, 'utf8')) as CheckGitPublication;
    const pushes = readFileSync(log, 'utf8').trim().split('\n');
    expect(pushes).toHaveLength(2);
    expect(pushes[0]).toBe(pushes[1]);
    expect(pushes[0]).toContain(publication.remote.commit);
    expect(git(root, '--git-dir', origin, 'rev-parse', publication.remote.ref)).toBe(publication.remote.commit);
    expect(errors.join('\n')).toContain('exit 1');
    expect(errors.join('\n')).toContain('gateway');
    expect(errors.join('\n')).not.toMatch(/credential@|token=private|hidden/);
    await releaseCheckGit(source, path);
  } finally {
    output.mockRestore();
  }
}, 30000);

test.each([false, true])(
  'final push failure keeps stderr and snapshot fallback; expired retry=%s',
  async (expire) => {
    const { root, source, log } = publicationFixture(`echo 'fatal: gateway unavailable' >&2; exit 1`);
    const errors: string[] = [];
    const output = spyOn(console, 'error').mockImplementation((message) => {
      errors.push(String(message));
    });
    let clock = 0;
    try {
      const manifest = await stageCheckGit(source, join(root, 'publication'), {
        ref: 'refs/checks/final-failure',
        deadlineMs: 1000,
        now: () => clock,
        backoff: async () => {
          if (expire) clock = 1000;
        },
      });
      expect(existsSync(join(dirname(manifest), 'snapshot.pack'))).toBe(true);
      expect(readFileSync(log, 'utf8').trim().split('\n')).toHaveLength(expire ? 1 : 2);
      expect(errors.join('\n')).toContain('gateway unavailable');
      expect(errors.join('\n')).toContain(expire ? 'deadline exceeded' : 'exit 1');
      expect(errors.join('\n')).toContain('using full snapshot upload');
    } finally {
      output.mockRestore();
    }
  },
  30000,
);

test('failed manifest delivery releases a published ref using the earlier intent', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  const artifacts = join(root, 'publication');
  // The receiving hook simulates a local manifest write failure after the server accepted the candidate.
  writeFileSync(join(origin, 'hooks/post-receive'), `#!/bin/sh\nmkdir '${artifacts}/manifest.json'\n`);
  chmodSync(join(origin, 'hooks/post-receive'), 0o755);
  await expect(stageCheckGit(source, artifacts, { ref: 'refs/checks/interrupted' })).rejects.toThrow();
  const journal = join(source, '.temp/check-git-publications/interrupted.json');
  if (existsSync(journal)) await releaseCheckGit(source, journal);
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/')).toBe('');
  await sweepCheckGit(source, Date.now() + CHECK_GIT_RELEASE_RETRY_MS + 1);
  expect(existsSync(journal)).toBe(false);
}, 30000);

test('stale sweep deletes only settled owned identities and preserves active, frozen and foreign refs', async () => {
  const root = sandbox();
  const { source, head } = repository(root);
  const origin = publicOrigin(root, source);
  for (const name of ['stale', 'active', 'retained', 'replaced', 'foreign', 'recent', 'unknown']) {
    const path = await stageCheckGit(source, join(root, name), {
      ref: `refs/checks/${name}`,
      retain: name === 'retained',
    });
    const journal = join(source, `.temp/check-git-publications/${name}.json`);
    const record = JSON.parse(readFileSync(journal, 'utf8'));
    record.ownership.createdAt = name === 'recent' ? 10 * 86400000 : 0;
    if (!['active', 'retained', 'unknown'].includes(name)) record.ownership.state = 'releasable';
    if (name === 'foreign') record.remote.ref = 'refs/heads/dev';
    if (name === 'unknown') delete record.ownership;
    writeFileSync(journal, JSON.stringify(record));
    if (name === 'replaced') git(source, 'push', '-q', '--force', 'origin', `${head}:refs/checks/replaced`);
    if (name === 'retained') await releaseCheckGit(source, path);
  }
  git(
    source,
    'push',
    '-q',
    'origin',
    `${head}:refs/heads/main`,
    `${head}:refs/tags/keep`,
    `${head}:refs/other/foreign`,
  );
  await sweepCheckGit(source, 10 * 86400000);
  const refs = git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)');
  expect(refs).not.toContain('refs/checks/stale');
  for (const ref of ['active', 'retained', 'replaced', 'foreign', 'recent', 'unknown'])
    expect(refs).toContain(`refs/checks/${ref}`);
  for (const ref of ['refs/heads/dev', 'refs/heads/main', 'refs/tags/keep', 'refs/other/foreign'])
    expect(refs).toContain(ref);
  await releaseCheckGit(source, join(root, 'retained/manifest.json'), { settled: true });
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/retained')).toBe('');
}, 30000);

test('a lost push response falls back and releases the exact remotely accepted candidate', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  const receiver = join(root, 'receive');
  const requests = join(root, 'requests');
  writeFileSync(receiver, `#!/bin/sh\nprintf 'request\\n' >> '${requests}'\ngit-receive-pack "$@"\nexit 1\n`);
  chmodSync(receiver, 0o755);
  git(source, 'config', 'remote.origin.receivepack', receiver);
  const manifest = await stageCheckGit(source, join(root, 'publication'), {
    ref: 'refs/checks/lost-response',
    backoff: async () => {},
  });
  expect(existsSync(join(dirname(manifest), 'snapshot.pack'))).toBe(true);
  expect(readFileSync(requests, 'utf8').trim().split('\n').length).toBeGreaterThanOrEqual(2);
  const journal = join(source, '.temp/check-git-publications/lost-response.json');
  if (existsSync(journal)) await releaseCheckGit(source, journal);
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/')).toBe('');
}, 30000);

test('an unavailable ownership journal falls back without publishing or releasing another ref', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  mkdirSync(join(source, '.temp'));
  writeFileSync(join(source, '.temp/check-git-publications'), 'unavailable');
  const manifest = await stageCheckGit(source, join(root, 'publication'), { ref: 'refs/checks/no-journal' });
  expect(existsSync(join(dirname(manifest), 'snapshot.pack'))).toBe(true);
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/')).toBe('');
  rmSync(join(source, '.temp/check-git-publications'));
  const owned = await stageCheckGit(source, join(root, 'owned'), { ref: 'refs/checks/existing' });
  const candidate = git(root, '--git-dir', origin, 'rev-parse', 'refs/checks/existing');
  const fallback = await stageCheckGit(source, join(root, 'duplicate'), { ref: 'refs/checks/existing' });
  expect(existsSync(join(dirname(fallback), 'snapshot.pack'))).toBe(true);
  expect(git(root, '--git-dir', origin, 'rev-parse', 'refs/checks/existing')).toBe(candidate);
  await releaseCheckGit(source, owned);
}, 30000);

test('an HTTPS-excluded runner packs locally and leaves existing ref custody for an authorized sweep', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  await stageCheckGit(source, join(root, 'owned'), { ref: 'refs/checks/pending' });
  const directory = join(source, '.temp/check-git-publications');
  const pending = join(directory, 'pending.json');
  const record = JSON.parse(readFileSync(pending, 'utf8'));
  record.ownership.state = 'releasable';
  record.ownership.createdAt = 0;
  writeFileSync(pending, JSON.stringify(record));

  git(source, 'remote', 'set-url', 'origin', 'https://unreachable.example.test/check.git');
  const child = Bun.spawnSync(
    [
      process.execPath,
      '--eval',
      `import { stageCheckGit, sweepCheckGit } from ${JSON.stringify(join(import.meta.dir, 'check-git.ts'))};
       await stageCheckGit(process.cwd(), ${JSON.stringify(join(root, 'fallback'))}, { ref: 'refs/checks/local-pack' });
       console.log(JSON.stringify(await sweepCheckGit(process.cwd())));`,
    ],
    { cwd: source, env: { ...process.env, GIT_ALLOW_PROTOCOL: 'file' }, stdout: 'pipe', stderr: 'pipe' },
  );
  expect(child.exitCode, child.stderr.toString()).toBe(0);
  expect(existsSync(join(root, 'fallback', 'snapshot.pack'))).toBe(true);
  expect(JSON.parse(child.stdout.toString())).toEqual({ visited: 0, remaining: true });
  expect(readdirSync(directory)).toEqual(['pending.json']);
  expect(readFileSync(pending, 'utf8')).toBe(JSON.stringify(record));
  expect(child.stderr.toString()).toContain('Git protocol policy excludes the HTTPS origin');
  expect(child.stderr.toString()).not.toContain('publication attempt');

  git(source, 'remote', 'set-url', 'origin', origin);
  expect(await sweepCheckGit(source)).toEqual({ visited: 1, remaining: false });
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/')).toBe('');
}, 15000);

function storeHas(store: string, oid: string) {
  return (
    Bun.spawnSync(['git', '--git-dir', store, 'cat-file', '-e', oid], {
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: 30000,
    }).exitCode === 0
  );
}
function ageStore(store: string) {
  const now = Date.now();
  const day = 86_400_000;
  const objectTime = new Date(now - 8 * day);
  const lastCollection = new Date(now - 2 * day);
  const objects = join(store, 'objects');
  for (const name of readdirSync(objects)) {
    const path = join(objects, name);
    const info = statSync(path);
    if (info.isFile()) utimesSync(path, objectTime, objectTime);
    if (!info.isDirectory()) continue;
    for (const child of readdirSync(path)) utimesSync(join(path, child), objectTime, objectTime);
  }
  const timestamp = join(store, 'gc.timestamp');
  if (existsSync(timestamp)) utimesSync(timestamp, lastCollection, lastCollection);
}
function pokeFifo(path: string) {
  try {
    const fd = openSync(path, constants.O_WRONLY | constants.O_NONBLOCK);
    try {
      writeSync(fd, 'go\n');
    } finally {
      closeSync(fd);
    }
  } catch {
    /* No reader remains. */
  }
}
function mktempBarrier(root: string) {
  const dir = join(root, 'barrier');
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const ready = join(dir, 'ready');
  const go = join(dir, 'go');
  expect(Bun.spawnSync(['mkfifo', ready, go]).exitCode).toBe(0);
  writeFileSync(
    join(bin, 'mktemp'),
    `#!/bin/sh
path=$(/usr/bin/mktemp "$@")
printf 'ready\\n' > ${JSON.stringify(ready)}
read dummy < ${JSON.stringify(go)}
printf '%s\\n' "$path"
`,
  );
  chmodSync(join(bin, 'mktemp'), 0o755);
  return { ready, go, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } };
}
async function publishCandidate(source: string, artifacts: string, ref: string, staged: string) {
  writeFileSync(join(source, 'staged.txt'), staged);
  git(source, 'add', 'staged.txt');
  const blob = git(source, 'hash-object', 'staged.txt');
  const indexTree = advertiseStagedTree(source, `fixture-${ref.split('/').at(-1)}`);
  const manifestPath = await stageCheckGit(source, artifacts, { ref });
  return { blob, indexTree, publication: JSON.parse(readFileSync(manifestPath, 'utf8')) as CheckGitPublication };
}

test('a live preparation pin keeps reused objects through another run forced GC', async () => {
  const root = sandbox();
  const { source, head, base } = repository(root);
  const origin = publicOrigin(root, source);
  const alpha = await publishCandidate(source, join(root, 'pub-a'), 'refs/checks/alpha', 'alpha unique\n');
  const beta = await publishCandidate(source, join(root, 'pub-b'), 'refs/checks/beta', 'beta unique\n');
  const store = join(root, 'check-git.git');
  const checkoutA = join(root, 'runs', 'alpha-run');
  const checkoutB = join(root, 'runs', 'beta-run');
  const barrier = mktempBarrier(root);
  const paused = Bun.spawn(['sh', '-c', fetchCheckGitScript(alpha.publication, checkoutA, store, origin)], {
    env: barrier.env,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  try {
    expect(readFileSync(barrier.ready, 'utf8')).toContain('ready');
    expect(storeHas(store, alpha.blob)).toBe(true);
    ageStore(store);
    const other = fetchPublication(beta.publication, checkoutB, store, origin);
    expect(other.exitCode, other.stderr.toString()).toBe(0);
    expect(git(root, '--git-dir', store, 'rev-parse', 'refs/check-runs/alpha-run')).toBe(
      alpha.publication.remote.commit,
    );
    expect(storeHas(store, alpha.blob)).toBe(true);
    pokeFifo(barrier.go);
    expect(await paused.exited, await new Response(paused.stderr).text()).toBe(0);
    expect(git(checkoutA, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(checkoutA, 'write-tree')).toBe(alpha.indexTree);
    expect(git(checkoutA, 'rev-parse', 'dev')).toBe(base);
    expect(readFileSync(join(checkoutA, 'staged.txt'), 'utf8')).toBe('alpha unique\n');
    expect(git(checkoutB, 'write-tree')).toBe(beta.indexTree);
  } finally {
    paused.kill('SIGKILL');
    pokeFifo(barrier.go);
    await paused.exited;
  }
}, 30000);

test('same-run publications reject active and published identities without replacing their Git roots', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  const alpha = await publishCandidate(source, join(root, 'pub-alpha'), 'refs/checks/alpha', 'alpha unique\n');
  const beta = await publishCandidate(source, join(root, 'pub-beta'), 'refs/checks/beta', 'beta unique\n');
  const store = join(root, 'check-git.git');
  const checkout = join(root, 'runs', 'shared-run');
  const preparing = join(`${store}.preparing`, 'shared-run');
  const barrier = mktempBarrier(root);
  const paused = Bun.spawn(['sh', '-c', fetchCheckGitScript(alpha.publication, checkout, store, origin)], {
    env: barrier.env,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  try {
    expect(readFileSync(barrier.ready, 'utf8')).toContain('ready');
    expect(alpha.publication.remote.commit).not.toBe(beta.publication.remote.commit);
    const originalPin = statSync(preparing).ino;
    const activeSuccessor = fetchPublication(beta.publication, checkout, store, origin);
    expect(activeSuccessor.exitCode, activeSuccessor.stderr.toString()).toBe(73);
    expect(git(root, '--git-dir', store, 'rev-parse', 'refs/check-runs/shared-run')).toBe(
      alpha.publication.remote.commit,
    );
    expect(statSync(preparing).ino).toBe(originalPin);
    expect(storeHas(store, alpha.blob)).toBe(true);

    ageStore(store);
    const activeGc = fetchPublication(beta.publication, join(root, 'runs', 'active-gc-run'), store, origin);
    expect(activeGc.exitCode, activeGc.stderr.toString()).toBe(0);
    expect(git(root, '--git-dir', store, 'rev-parse', 'refs/check-runs/shared-run')).toBe(
      alpha.publication.remote.commit,
    );
    expect(storeHas(store, alpha.blob)).toBe(true);

    pokeFifo(barrier.go);
    expect(await paused.exited, await new Response(paused.stderr).text()).toBe(0);
    expect(readFileSync(join(checkout, 'staged.txt'), 'utf8')).toBe('alpha unique\n');
    expect(existsSync(preparing)).toBe(false);

    ageStore(store);
    const publishedGc = fetchPublication(beta.publication, join(root, 'runs', 'published-gc-run'), store, origin);
    expect(publishedGc.exitCode, publishedGc.stderr.toString()).toBe(0);
    const publishedSuccessor = fetchPublication(beta.publication, checkout, store, origin);
    expect(publishedSuccessor.exitCode, publishedSuccessor.stderr.toString()).toBe(73);
    expect(git(root, '--git-dir', store, 'rev-parse', 'refs/check-runs/shared-run')).toBe(
      alpha.publication.remote.commit,
    );
    expect(storeHas(store, alpha.blob)).toBe(true);
    expect(existsSync(preparing)).toBe(false);
  } finally {
    paused.kill('SIGKILL');
    pokeFifo(barrier.go);
    await paused.exited;
  }
}, 30000);

test('GC keeps live completed runs, recovers abandoned pins, and allows identifier reuse', async () => {
  const root = sandbox();
  const { source } = repository(root);
  const origin = publicOrigin(root, source);
  const live = await publishCandidate(source, join(root, 'pub-live'), 'refs/checks/live', 'live unique\n');
  const removed = await publishCandidate(source, join(root, 'pub-removed'), 'refs/checks/removed', 'removed unique\n');
  const failed = await publishCandidate(source, join(root, 'pub-failed'), 'refs/checks/failed', 'failed unique\n');
  const dead = await publishCandidate(source, join(root, 'pub-dead'), 'refs/checks/dead', 'dead unique\n');
  const reused = await publishCandidate(source, join(root, 'pub-reused'), 'refs/checks/reused', 'reused unique\n');
  const store = join(root, 'check-git.git');
  const liveRoot = join(root, 'runs', 'live-run');
  const removedRoot = join(root, 'runs', 'removed-run');
  const failedRoot = join(root, 'runs', 'failed-run');
  const deadRoot = join(root, 'runs', 'dead-run');
  expect(fetchPublication(live.publication, liveRoot, store, origin).exitCode).toBe(0);
  expect(fetchPublication(removed.publication, removedRoot, store, origin).exitCode).toBe(0);
  rmSync(removedRoot, { recursive: true, force: true });
  const failBin = join(root, 'fail-bin');
  mkdirSync(failBin);
  writeFileSync(
    join(failBin, 'git'),
    `#!/bin/sh
for arg; do [ "$arg" = checkout-index ] && exit 1; done
exec /usr/bin/git "$@"
`,
  );
  chmodSync(join(failBin, 'git'), 0o755);
  const failedFetch = Bun.spawnSync(['sh', '-c', fetchCheckGitScript(failed.publication, failedRoot, store, origin)], {
    env: { ...process.env, PATH: `${failBin}:${process.env.PATH}` },
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30000,
  });
  expect(failedFetch.exitCode).not.toBe(0);
  expect(existsSync(failedRoot)).toBe(false);
  const barrier = mktempBarrier(root);
  const killed = Bun.spawn(['sh', '-c', fetchCheckGitScript(dead.publication, deadRoot, store, origin)], {
    env: barrier.env,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  expect(readFileSync(barrier.ready, 'utf8')).toContain('ready');
  killed.kill('SIGKILL');
  pokeFifo(barrier.go);
  await killed.exited;
  ageStore(store);
  const sweeper = fetchPublication(reused.publication, join(root, 'runs', 'sweep-run'), store, origin);
  expect(sweeper.exitCode, sweeper.stderr.toString()).toBe(0);
  const refs = git(root, '--git-dir', store, 'for-each-ref', '--format=%(refname)', 'refs/check-runs/');
  expect(refs).toContain('refs/check-runs/live-run');
  expect(refs).toContain('refs/check-runs/sweep-run');
  expect(refs).not.toContain('refs/check-runs/removed-run');
  expect(refs).not.toContain('refs/check-runs/failed-run');
  expect(refs).not.toContain('refs/check-runs/dead-run');
  expect(storeHas(store, live.blob)).toBe(true);
  expect(storeHas(store, failed.blob)).toBe(false);
  expect(storeHas(store, dead.blob)).toBe(false);
  const reuse = fetchPublication(reused.publication, deadRoot, store, origin);
  expect(reuse.exitCode, reuse.stderr.toString()).toBe(0);
  expect(git(deadRoot, 'write-tree')).toBe(reused.indexTree);
  expect(readFileSync(join(deadRoot, 'staged.txt'), 'utf8')).toBe('reused unique\n');
}, 30000);

test('owned Git release deadline reaps its process group and the existing sweep retries slow deletion within its shared bound', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  const manifest = await stageCheckGit(source, join(root, 'slow'), { ref: 'refs/checks/slow-release' });
  const journal = join(source, '.temp/check-git-publications/slow-release.json');
  const original = JSON.parse(readFileSync(journal, 'utf8'));
  const pids = join(root, 'release-pids');
  writeFileSync(
    join(origin, 'hooks/pre-receive'),
    `#!/bin/sh
cat >/dev/null
echo $$ > '${pids}'
sleep 2.2 &
echo $! >> '${pids}'
wait
`,
  );
  const errors: string[] = [];
  const output = spyOn(console, 'error').mockImplementation((message) => errors.push(String(message)));
  try {
    const deadlineMs = Date.now() + 2_000;
    await releaseCheckGit(source, manifest, { deadlineMs });
    const record = JSON.parse(readFileSync(journal, 'utf8'));
    expect(record.ownership).toMatchObject({
      origin: original.ownership.origin,
      createdAt: original.ownership.createdAt,
      state: 'releasable',
      release: { attempts: 1, failure: { kind: 'deadline', operation: 'push', signal: 'SIGTERM' } },
    });
    expect(record.ownership.release.failure.deadlineMs).toBe(deadlineMs);
    expect(record.ownership.release.failure.elapsedMs).toBeGreaterThanOrEqual(1900);
    expect(record.ownership.release.firstFailure).toEqual(record.ownership.release.failure);
    expect(errors.join('\n')).toContain('deadline exceeded');
    for (const pid of readFileSync(pids, 'utf8').trim().split('\n').map(Number))
      expect(processIdentity(pid)).toBeNull();
    expect(git(root, '--git-dir', origin, 'rev-parse', 'refs/checks/slow-release')).toBe(original.remote.commit);
    await sweepCheckGit(source);
    expect(JSON.parse(readFileSync(journal, 'utf8')).ownership.release.attempts).toBe(1);
    await sweepCheckGit(source, Date.now() + CHECK_GIT_RELEASE_RETRY_MS + 1);
    expect(existsSync(journal)).toBe(false);
    expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/slow-release')).toBe('');
    expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/heads/dev')).toBe(
      'refs/heads/dev',
    );
  } finally {
    output.mockRestore();
  }
}, 15_000);

test('actual Git rejection is not a deadline and deferred cleanup cannot rewrite a successful check or delete a replaced owner', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  const manifest = await stageCheckGit(source, join(root, 'logical'), { ref: 'refs/checks/logical-release' });
  const journal = join(source, '.temp/check-git-publications/logical-release.json');
  const original = JSON.parse(readFileSync(journal, 'utf8'));
  writeFileSync(
    join(origin, 'hooks/pre-receive'),
    '#!/bin/sh\ncat >/dev/null\necho "fatal: release rejected by Git" >&2\nexit 1\n',
  );
  const result = await withCheckGitTransfer({ workspace: source }, async (transfer) => {
    transfer.stage = { directory: dirname(manifest), manifest };
    return { exitCode: 0, passed: 20, failed: 0 };
  });
  expect(result).toEqual({ exitCode: 0, passed: 20, failed: 0 });
  const deadline = Date.now() + 3000;
  let record;
  while (Date.now() < deadline) {
    record = JSON.parse(readFileSync(journal, 'utf8'));
    if (record.ownership.release?.failure) break;
    await Bun.sleep(10);
  }
  expect(record.ownership).toMatchObject({
    origin: original.ownership.origin,
    createdAt: original.ownership.createdAt,
    state: 'releasable',
    release: { attempts: 1, failure: { kind: 'exit', exitCode: 1, signal: null } },
  });
  expect(record.ownership.release.failure.stderr).toContain('release rejected by Git');
  expect(record.ownership.release.failure.elapsedMs).toBeLessThan(2000);
  expect(result.exitCode).toBe(0);
  writeFileSync(join(origin, 'hooks/pre-receive'), '#!/bin/sh\ncat >/dev/null\nexit 0\n');
  const replacement = git(source, 'rev-parse', 'HEAD');
  git(source, 'push', '-q', '--force', 'origin', replacement + ':refs/checks/logical-release');
  await sweepCheckGit(source, Date.now() + CHECK_GIT_RELEASE_RETRY_MS + 1);
  expect(git(root, '--git-dir', origin, 'rev-parse', 'refs/checks/logical-release')).toBe(replacement);
  const retained = JSON.parse(readFileSync(journal, 'utf8'));
  expect(retained.remote).toEqual(original.remote);
  expect(retained.ownership.release.firstFailure).toEqual(record.ownership.release.firstFailure);
  expect(retained.ownership.release.attempts).toBe(2);
  expect(result).toEqual({ exitCode: 0, passed: 20, failed: 0 });
}, 10_000);

test('a release retry keeps its journal when absence would be observed on a different origin', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  const ref = 'refs/checks/split-origin';
  const manifest = await stageCheckGit(source, join(root, 'split-origin'), { ref });
  const journal = join(source, '.temp/check-git-publications/split-origin.json');
  const commit = git(origin, 'rev-parse', ref);
  const hook = join(origin, 'hooks/pre-receive');
  writeFileSync(hook, '#!/bin/sh\ncat >/dev/null\nexit 1\n');
  await releaseCheckGit(source, manifest);

  const other = join(root, 'other.git');
  git(root, 'init', '--bare', other);
  git(source, 'remote', 'set-url', '--push', 'origin', origin);
  git(source, 'remote', 'set-url', 'origin', other);
  await sweepCheckGit(source, Date.now() + CHECK_GIT_RELEASE_RETRY_MS + 1);
  expect(git(origin, 'rev-parse', ref)).toBe(commit);
  const record = JSON.parse(readFileSync(journal, 'utf8'));
  expect(record.ownership).toMatchObject({
    state: 'releasable',
    release: { attempts: 2, failure: { stderr: expect.stringContaining('fetch origin differs') } },
  });

  writeFileSync(hook, '#!/bin/sh\ncat >/dev/null\nexit 0\n');
  git(source, 'remote', 'set-url', 'origin', origin);
  await sweepCheckGit(source, Date.now() + CHECK_GIT_RELEASE_RETRY_MS + 1);
  expect(existsSync(journal)).toBe(false);
  expect(git(origin, 'for-each-ref', '--format=%(refname)', ref)).toBe('');
});

test('actual Git SIGTERM before its deadline stays a signal failure with retained owned custody', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  const manifest = await stageCheckGit(source, join(root, 'signal'), { ref: 'refs/checks/signal-release' });
  const ready = join(root, 'signal-ready');
  writeFileSync(
    join(origin, 'hooks/pre-receive'),
    `#!/bin/sh
cat >/dev/null
echo $$ > '${ready}'
sleep 10
`,
  );
  const releasing = releaseCheckGit(source, manifest);
  const deadline = Date.now() + 1000;
  while (!existsSync(ready) && Date.now() < deadline) await Bun.sleep(5);
  expect(existsSync(ready)).toBe(true);
  const identity = processIdentity(Number(readFileSync(ready, 'utf8').trim()))!;
  expect(identity.group).not.toBe(processIdentity()!.group);
  process.kill(-identity.group, 'SIGTERM');
  await releasing;
  const journal = join(source, '.temp/check-git-publications/signal-release.json');
  const record = JSON.parse(readFileSync(journal, 'utf8'));
  expect(record.ownership.release.failure).toMatchObject({
    kind: 'signal',
    operation: 'push',
    exitCode: null,
    signal: 'SIGTERM',
  });
  expect(record.ownership.release.failure.elapsedMs).toBeLessThan(2000);
  expect(record.ownership.state).toBe('releasable');
}, 5000);

test('legacy explicitly releasable custody retries through the same paced sweep without a seven-day delay', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  await stageCheckGit(source, join(root, 'legacy'), { ref: 'refs/checks/legacy-release' });
  const journal = join(source, '.temp/check-git-publications/legacy-release.json');
  const record = JSON.parse(readFileSync(journal, 'utf8'));
  record.ownership.state = 'releasable';
  record.ownership.createdAt = Date.now() - CHECK_GIT_RELEASE_RETRY_MS - 1;
  writeFileSync(journal, JSON.stringify(record));
  await sweepCheckGit(source);
  expect(existsSync(journal)).toBe(false);
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/legacy-release')).toBe('');
}, 5000);

test('bounded Git journal cursor advances across more than 32 malformed and symlink entries without starving due custody', async () => {
  const { root, source, origin } = publicationFixture('exit 0');
  await stageCheckGit(source, join(root, 'fair'), { ref: 'refs/checks/zz-fair' });
  const directory = join(source, '.temp/check-git-publications');
  const path = join(directory, 'zz-fair.json');
  const record = JSON.parse(readFileSync(path, 'utf8'));
  record.ownership.state = 'releasable';
  record.ownership.createdAt = 0;
  writeFileSync(path, JSON.stringify(record));
  for (let n = 0; n < 33; n++) writeFileSync(join(directory, String(n).padStart(4, '0') + '.json'), 'malformed');
  const foreign = join(root, 'foreign.json');
  writeFileSync(foreign, JSON.stringify(record));
  symlinkSync(foreign, join(directory, 'foreign-link.json'));
  const first = await sweepCheckGit(source);
  expect(first).toEqual({ visited: 32, remaining: true });
  expect(existsSync(path)).toBe(true);
  const cursor = readFileSync(join(directory, '.sweep-cursor'), 'utf8');
  const restarted = Bun.spawnSync(
    [
      process.execPath,
      '--eval',
      `import {sweepCheckGit} from ${JSON.stringify(join(import.meta.dir, 'check-git.ts'))}; console.log(JSON.stringify(await sweepCheckGit(${JSON.stringify(source)})));`,
    ],
    { cwd: source, stdout: 'pipe', stderr: 'pipe' },
  );
  expect(restarted.exitCode, restarted.stderr.toString()).toBe(0);
  const second = JSON.parse(restarted.stdout.toString());
  expect(second.visited).toBeLessThanOrEqual(32);
  expect(existsSync(path)).toBe(false);
  expect(git(root, '--git-dir', origin, 'for-each-ref', '--format=%(refname)', 'refs/checks/zz-fair')).toBe('');
  expect(readFileSync(join(directory, '.sweep-cursor'), 'utf8')).not.toBe(cursor);
  expect(readFileSync(foreign, 'utf8')).toBe(JSON.stringify(record));
  expect(second.remaining).toBe(true);
}, 5000);
