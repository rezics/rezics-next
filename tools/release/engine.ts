// The hosted release engine verifies both the workflow and the selected artifact.
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  mainRecoveryIssue,
  migrationStores,
  names,
  plan,
  targets,
  type Candidate,
  type Installed,
  type Target,
} from './catalogue.ts';
import { containers, digest, live, read, repository, run, worker, type Profile } from './runtime.ts';
import { buildId, recordPlan, requirePlan, save, verifySelection } from './plans.ts';
import { checkCompleted, checkConflicts, migrate, migrationStatus, type Migrations } from './migration.ts';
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
    c.attempt !== job.run_attempt ||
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

type State = {
  current: Installed;
  previous: Installed;
  pending: Partial<Record<Target, NonNullable<Installed[Target]> & { plan?: string }>>;
  migrations?: Migrations;
  migrated?: Partial<Record<Target, string>>;
  hosting?: Hosting;
};

function archived(p: Profile, c: Candidate) {
  return join(p.root, c.digest.slice(7) + '.tar');
}
function prepare(p: Profile, c: Candidate, dir: string, archive: string, current: Installed) {
  mkdirSync(dir);
  return 'worker' in targets[c.component] ? worker(p, c, archive, dir, current['account-api']) : containers(p, c, dir);
}

async function verify(
  p: Profile,
  c: Candidate & { configRevision?: string; bindingId?: string },
  attempts: number,
  confirmAttempt = false,
) {
  for (let i = 0; i < attempts; i++) {
    try {
      if (await live(p, c, confirmAttempt)) return;
    } catch {
      /* May be switching routes. */
    }
    if (i + 1 < attempts) await Bun.sleep(2000);
  }
  throw Error(c.component + ' did not report the expected live revision and health');
}

async function operate(
  p: Profile,
  action: Operation,
  name: Target | undefined,
  id: string | undefined,
  dir: string,
  rehearsed?: string,
) {
  const file = join(p.root, 'installed.json');
  const state: State = existsSync(file) ? read(file) : { current: {}, previous: {}, pending: {} };
  const migrations: Migrations = (state.migrations ??= {});
  const migrated: Partial<Record<Target, string>> = (state.migrated ??= {});
  if (action === 'status') {
    let failed = Object.keys(state.pending).length > 0;
    for (const item of Object.values(state.pending))
      console.error('Interrupted deployment', item.component, item.plan ?? 'no plan ID', item.digest);
    for (const intent of Object.values(migrations)) {
      failed = true;
      migrationStatus(p, intent, dir);
    }
    const recovery = mainRecoveryIssue(state.current);
    if (recovery) {
      console.error(recovery);
      failed = true;
    }
    for (const n of names) {
      const completed = migrated[n];
      if (completed && !migrations[n]) {
        console.log(n, 'migration complete, awaiting deployment of plan', completed);
        try {
          const selected = requirePlan(p, n, completed);
          checkCompleted(containers(p, selected.candidate, dir), selected.stores);
        } catch {
          console.error(n, 'cannot confirm completed migration');
          failed = true;
        }
      }
      const c = state.current[n];
      if (!c) {
        console.log(n, 'untracked');
        continue;
      }
      const staged = p.environment === 'staging' && !state.pending[n] && Number.isSafeInteger(c.attempt);
      const ok = await live(p, c, staged).catch(() => false);
      if (!ok) failed = true;
      const status = ok ? 'healthy' : 'unknown or drifted';
      console.log(n, status, c.run, 'attempt', c.attempt, c.revision, c.digest, 'config', c.configRevision);
      if (ok && staged) console.log(n, 'Verified staging build', buildId(c));
    }
    if (failed) process.exitCode = 1;
    return;
  }
  if (!name) throw Error('Expected component');
  const migrating = action === 'migrate' || action === 'resume';
  const rollback = action === 'rollback';
  const prior = state.current[name];
  const pending = state.pending[name];
  if (action !== 'plan') checkConflicts(migrations, state.pending, name, migrating ? id : undefined);
  if (action === 'deploy' && migrated[name] && migrated[name] !== id)
    throw Error('Deploy the migrated plan or qualify and migrate the replacement first');
  let next: Candidate | undefined;
  let accepted: Installed[Target];
  if (rollback) next = pending ? prior : state.previous[name];
  else if (action === 'plan') {
    next = download(p, name, id!, dir);
    if (p.environment === 'production' && rehearsed !== buildId(next))
      throw Error('Expected the build identity verified in staging');
  } else {
    const selected = requirePlan(p, name, id!);
    const completed = !migrations[name] && migrated[name] === id;
    if (action === 'resume') {
      // Explicitly reselect a previously admitted image even if a rerun replaced the run's latest artifact.
      if (!completed && migrations[name]?.id !== id) throw Error('Expected the pending migration plan');
      next = selected.candidate;
    } else if (
      action === 'deploy' &&
      pending &&
      pending.plan === id &&
      pending.configRevision === p.configRevision &&
      buildId(pending) === buildId(selected.candidate) &&
      (await live(p, pending, true).catch(() => false))
    ) {
      // The immutable deployment was already accepted. Never activate a replacement on this path.
      next = selected.candidate;
      accepted = {
        ...next,
        configRevision: p.configRevision,
        ...(pending.bindingId && { bindingId: pending.bindingId }),
      };
    } else {
      next = download(p, name, selected.candidate.run, dir);
      verifySelection(p, next, id!);
    }
    if (migrating) {
      // A provider may have changed since planning. An admitted migration can still
      // reconcile its original stores without activating code.
      if (!completed && !migrations[name]) plan(state.current, next, state.pending);
      if (completed) {
        const runtime = containers(p, next, dir);
        runtime.pull();
        checkCompleted(runtime, selected.stores);
        return;
      }
      migrate(p, id!, selected, migrations, dir, () => save(file, state));
      delete migrations[name];
      migrated[name] = id!;
      save(file, state);
      return;
    }
  }
  if (!next) throw Error('No previous version available');
  if (pending && pending.dataFormat !== next.dataFormat) throw Error('Resolve the interrupted data transition first');
  const change = plan(state.current, next, state.pending);
  const profile = { environment: p.environment, configRevision: p.configRevision, stores: migrationStores(name) };
  console.log(JSON.stringify({ ...profile, ...change }, null, 2));
  const archive = rollback ? archived(p, next) : join(dir, 'worker.tar');
  // The contract plan already protects downstream consumers. Their availability cannot block
  // a repair of the provider, nor can a failed current version prevent its own replacement.
  for (const c of Object.values(state.current)) {
    if (c.component !== name && c.provides.some((k) => next.requires.includes(k))) await verify(p, c, 1);
  }
  const note = (result: string, to: NonNullable<Installed[Target]>) =>
    appendFileSync(
      join(p.root, 'history.jsonl'),
      JSON.stringify({
        at: new Date().toISOString(),
        action,
        result,
        plan: id,
        configRevision: p.configRevision,
        from: prior,
        to,
      }) + '\n',
    );
  const finish = (selected: NonNullable<Installed[Target]>) => {
    if (prior && prior.digest !== selected.digest) {
      if (change.canFallback) state.previous[name] = prior;
      else delete state.previous[name];
    }
    state.current[name] = selected;
    if (!rollback) delete migrated[name];
    delete state.pending[name];
    save(file, state);
    note('verified', selected);
    console.log('Verified', name, selected.revision);
    if (!rollback && p.environment === 'staging') console.log('Verified staging build', buildId(selected));
  };
  if (accepted) {
    if (migrated[name]) checkCompleted(containers(p, accepted, dir), profile.stores);
    if (!(await live(p, accepted, true))) throw Error('Interrupted deployment changed during confirmation');
    return finish(accepted);
  }
  const deployment = { ...p, hosting: state.hosting ?? {} };
  const ready = prepare(deployment, next, join(dir, 'next'), archive, state.current);
  if (action === 'plan') return recordPlan(p, next);
  const fallback =
    prior && change.canFallback && !rollback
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
  if (!rollback && migrated[name] && 'ledger' in ready) checkCompleted(ready, profile.stores);
  if (!rollback && 'worker' in targets[name]) renameSync(archive, archived(p, next));
  const selected = installation(next, ready);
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
  state.pending[name] = { ...selected, ...(id && { plan: id }) };
  save(file, state);
  note('starting', selected);
  try {
    ready.activate();
    await verify(p, selected, 30, !rollback);
  } catch (error) {
    note('failed', selected);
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
  finish(selected);
}

export type Operation = 'migrate' | 'resume' | 'status' | 'plan' | 'deploy' | 'rollback';

// The caller owns the environment lock for the entire transaction.
export async function execute(p: Profile, action: Operation, name?: Target, id?: string, rehearsed?: string) {
  if (!['status', 'plan', 'migrate', 'resume', 'deploy', 'rollback'].includes(action)) throw Error('Unknown release action');
  if (p.environment === 'production' && !p.dockerHost?.startsWith('unix:///'))
    throw Error('Missing production Docker transport');
  if ((action === 'migrate' || action === 'resume') && (!name || !migrationStores(name).length))
    throw Error('Unsupported migration target');
  const dir = mkdtempSync(join(p.root, 'prepare-'));
  try {
    return await operate(p, action, name, id, dir, rehearsed);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
