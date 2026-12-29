// The hosted release engine verifies both the workflow and the selected artifact.
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  migrationTargets,
  names,
  plan,
  supportsPlatform,
  targets,
  type Candidate,
  type Installed,
  type Target,
} from './catalogue.ts';
import { containers, digest, live, read, repository, run, worker, type Profile } from './runtime.ts';
import type { Hosting } from './product-hosts.ts';

export const workflow = 'product-build.yml';

function download(p: Profile, name: Target, id: string, dir: string) {
  if (!/^[1-9][0-9]{0,19}$/.test(id)) throw Error('Expected a GitHub Actions run ID');
  const job = JSON.parse(run(['gh', 'api', 'repos/' + repository + '/actions/runs/' + id]));
  if (
    job.path !== '.github/workflows/' + workflow ||
    job.conclusion !== 'success' ||
    job.status !== 'completed' ||
    job.event !== 'workflow_dispatch' ||
    job.head_repository?.full_name !== repository ||
    !['main', 'dev'].includes(job.head_branch) ||
    !/^[a-f0-9]{40}$/.test(job.head_sha) ||
    !Number.isSafeInteger(job.run_attempt) ||
    job.run_attempt < 1
  )
    throw Error('Expected a completed product build from an approved branch');
  if (p.environment === 'production') {
    if (job.head_branch !== 'main') throw Error('Production requires a main build');
    const comparison = run([
      'gh',
      'api',
      'repos/' + repository + '/compare/' + job.head_sha + '...main',
      '--jq',
      '.status',
    ]);
    if (comparison !== 'identical' && comparison !== 'ahead') throw Error('Candidate has not landed on main');
  }
  run([
    'gh',
    'run',
    'download',
    id,
    '--repo',
    repository,
    '--name',
    'product-' + name + '-' + job.run_attempt,
    '--dir',
    dir,
  ]);
  const c = read(join(dir, 'candidate.json')) as Candidate;
  if (
    c.component !== name ||
    c.run !== id ||
    c.revision !== job.head_sha ||
    !/^[0-9a-f]{40}$/.test(c.revision) ||
    !/^sha256:[0-9a-f]{64}$/.test(c.digest) ||
    !Number.isSafeInteger(c.dataFormat) ||
    ![c.provides, c.requires].every((v) => Array.isArray(v) && v.every((x) => typeof x === 'string'))
  )
    throw Error('Unexpected artifact identity');
  if ('worker' in targets[name] && digest(join(dir, 'worker.tar')) !== c.digest) throw Error('Worker archive changed');
  return c;
}

type State = { current: Installed; previous: Installed; pending: Installed; hosting?: Hosting };
function save(file: string, state: State) {
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 2));
  renameSync(file + '.tmp', file);
}
function archived(p: Profile, c: Candidate) {
  return join(p.root, c.digest.slice(7) + '.tar');
}
function prepare(p: Profile, c: Candidate, dir: string, archive: string, current: Installed) {
  mkdirSync(dir);
  return 'worker' in targets[c.component] ? worker(p, c, archive, dir, current['account-api']) : containers(p, c, dir);
}

async function verify(p: Profile, c: Candidate & { configRevision?: string; bindingId?: string }, attempts: number) {
  for (let i = 0; i < attempts; i++) {
    try {
      if (await live(p, c)) return;
    } catch {
      /* May be switching routes. */
    }
    if (i + 1 < attempts) await Bun.sleep(2000);
  }
  throw Error(c.component + ' did not report the expected live revision and health');
}

async function operate(p: Profile, action: Operation, name: Target | undefined, id: string | undefined, dir: string) {
  const file = join(p.root, 'installed.json');
  const state: State = existsSync(file) ? read(file) : { current: {}, previous: {}, pending: {} };
  if (action === 'status') {
    let failed = Object.keys(state.pending).length > 0;
    if (failed) console.error('Interrupted deployment', Object.keys(state.pending));
    for (const n of names) {
      const c = state.current[n];
      if (!c) {
        console.log(n, 'untracked');
        continue;
      }
      const ok = await live(p, c).catch(() => false);
      if (!ok) failed = true;
      console.log(n, ok ? 'healthy' : 'unknown or drifted', c.run, c.revision, c.digest, 'config', c.configRevision);
    }
    if (failed) process.exitCode = 1;
    return;
  }
  if (!name) throw Error('Expected component');
  if (action === 'migrate') {
    for (const component of migrationTargets)
      if (state.pending[component])
        throw Error('Resolve the interrupted deployment of ' + component + ' before migrating');
    const c = download(p, name, id!, dir);
    if (!supportsPlatform(c)) throw Error('Use a Platform-compatible migration job');
    const runtime = containers(p, c, dir);
    runtime.pull();
    runtime.migrate();
    appendFileSync(
      join(p.root, 'history.jsonl'),
      JSON.stringify({ at: new Date().toISOString(), action, result: 'migrated', to: c }) + '\n',
    );
    return;
  }
  const rollback = action === 'rollback';
  const prior = state.current[name];
  const pending = state.pending[name];
  const next = rollback ? (pending ? prior : state.previous[name]) : download(p, name, id!, dir);
  if (!next) throw Error('No previous version available');
  if (pending && pending.dataFormat !== next.dataFormat) throw Error('Resolve the interrupted data transition first');
  for (const other of Object.values(state.pending)) {
    if (
      other.component !== name &&
      (next.requires.some((k) => other.provides.includes(k)) || next.provides.some((k) => other.requires.includes(k)))
    )
      throw Error('Resolve the interrupted deployment of ' + other.component + ' first');
  }
  const change = plan(state.current, next);
  console.log(JSON.stringify({ environment: p.environment, configRevision: p.configRevision, ...change }, null, 2));
  const archive = rollback ? archived(p, next) : join(dir, 'worker.tar');
  // The contract plan already protects downstream consumers. Their availability cannot block
  // a repair of the provider, nor can a failed current version prevent its own replacement.
  for (const c of Object.values(state.current)) {
    if (c.component !== name && c.provides.some((k) => next.requires.includes(k))) await verify(p, c, 1);
  }
  const deployment = { ...p, hosting: state.hosting ?? {} };
  const ready = prepare(deployment, next, join(dir, 'next'), archive, state.current);
  if (action === 'plan') return;
  const fallback =
    prior && supportsPlatform(prior) && !rollback
      ? prepare(
          deployment,
          prior,
          join(dir, 'fallback'),
          // A verified redownload can replace a lost copy of these exact bytes.
          prior.digest === next.digest ? archive : archived(p, prior),
          state.current,
        )
      : undefined;
  if (fallback) fallback.pull();
  ready.pull();
  if (!rollback && 'worker' in targets[name]) renameSync(archive, archived(p, next));
  const selected = installation(next, ready);
  const note = (result: string, to = selected) =>
    appendFileSync(
      join(p.root, 'history.jsonl'),
      JSON.stringify({
        at: new Date().toISOString(),
        action,
        result,
        configRevision: p.configRevision,
        from: prior,
        to,
      }) + '\n',
    );
  function installation(candidate: Candidate, prepared: typeof ready) {
    // Persist the need for isolation before the provider can attach the first route.
    if ('hosting' in prepared) state.hosting = prepared.hosting;
    const result: Candidate & { configRevision: string; bindingId?: string } = {
      ...candidate,
      configRevision: p.configRevision,
    };
    if ('bindingId' in prepared && prepared.bindingId) result.bindingId = prepared.bindingId;
    else delete result.bindingId;
    return result;
  }
  state.pending[name] = selected;
  save(file, state);
  note('starting');
  try {
    ready.activate();
    await verify(p, selected, 30);
  } catch (error) {
    note('failed');
    if (fallback && prior) {
      console.error('Restoring the previous compatible artifact for ' + name);
      // Even an identical Worker archive gets a new binding. Keep the failed change pending
      // until verification, but record the exact fallback before the provider can accept it.
      const restored = installation(prior, fallback);
      note('restoring', restored);
      fallback.activate();
      await verify(p, restored, 30);
      state.current[name] = restored;
      delete state.pending[name];
      save(file, state);
      note('restored', restored);
    }
    throw error;
  }
  if (prior && prior.digest !== next.digest) {
    if (supportsPlatform(prior)) state.previous[name] = prior;
    else delete state.previous[name];
  }
  state.current[name] = selected;
  delete state.pending[name];
  save(file, state);
  note('verified');
  console.log('Verified', name, next.revision);
}

export type Operation = 'migrate' | 'status' | 'plan' | 'deploy' | 'rollback';

// The caller owns the environment lock for the entire transaction.
export async function execute(p: Profile, action: Operation, name?: Target, id?: string) {
  if (!['status', 'plan', 'migrate', 'deploy', 'rollback'].includes(action)) throw Error('Unknown release action');
  if (p.environment === 'production' && !p.dockerHost?.startsWith('unix:///'))
    throw Error('Missing production Docker transport');
  if (action === 'migrate' && (!name || !migrationTargets.includes(name))) throw Error('Unsupported migration target');
  const dir = mkdtempSync(join(p.root, 'prepare-'));
  try {
    await operate(p, action, name, id, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
