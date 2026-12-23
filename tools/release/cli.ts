import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { initialize } from './init.ts';
import { applications, applicationUsage } from './application.ts';
import { products, type Product } from '../../packages/updater/src/index.ts';
import {
  migrationTargets,
  names,
  plan,
  supportsPlatform,
  target,
  targets,
  type Candidate,
  type Installed,
  type Target,
} from './catalogue.ts';
import { containers, digest, live, profile, read, repository, run, worker, type Profile } from './runtime.ts';

const usage = `bun run release init [--env staging|production] [--domain staging.rezics.com]
bun run release migrate <account-api|platform|main-api|main-worker> <run-id> [--env staging|production]
bun run release build <component> [--ref main|dev]
bun run release status [--env staging|production]
bun run release plan <component> <run-id> [--env staging|production]
bun run release deploy <component> <run-id> [--env staging|production]
bun run release rollback <component> [--env staging|production]

Default environment is staging. Production accepts successful main builds only.
Components: ${names.join(', ')}

${applicationUsage}`;
const workflow = 'product-build.yml';
const options = {
  domain: { type: 'string' },
  env: { type: 'string' },
  ref: { type: 'string' },
  help: { type: 'boolean' },
} as const;

function download(p: Profile, name: Target, id: string, dir: string) {
  if (!/^[1-9][0-9]{0,19}$/.test(id)) throw Error('Expected a GitHub Actions run ID');
  const job = JSON.parse(run(['gh', 'api', 'repos/' + repository + '/actions/runs/' + id]));
  if (
    job.path !== '.github/workflows/' + workflow ||
    job.conclusion !== 'success' ||
    job.status !== 'completed' ||
    job.event !== 'workflow_dispatch' ||
    job.head_repository?.full_name !== repository ||
    !(job.head_branch === 'main' || (p.environment === 'staging' && job.head_branch === 'dev'))
  )
    throw Error('Expected a completed product build from an approved branch');
  if (p.environment === 'production') {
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

type State = { current: Installed; previous: Installed; pending: Installed };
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

async function verify(p: Profile, c: Candidate & { configRevision?: string }, attempts: number) {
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

async function operate(p: Profile, action: string, name: Target | undefined, id: string | undefined, dir: string) {
  const file = join(p.root, 'installed.json');
  const state: State = existsSync(file) ? read(file) : { current: {}, previous: {}, pending: {} };
  if (action === 'status') {
    let failed = Object.keys(state.pending).length > 0;
    if (failed) console.error('Interrupted deployment', state.pending);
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
  if (!name) throw Error(usage);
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
  const ready = prepare(p, next, join(dir, 'next'), archive, state.current);
  if (action === 'plan') return;
  const fallback =
    prior && supportsPlatform(prior) && !rollback
      ? prepare(p, prior, join(dir, 'fallback'), archived(p, prior), state.current)
      : undefined;
  if (fallback) fallback.pull();
  ready.pull();
  if (!rollback && 'worker' in targets[name]) renameSync(archive, archived(p, next));
  const note = (result: string) =>
    appendFileSync(
      join(p.root, 'history.jsonl'),
      JSON.stringify({
        at: new Date().toISOString(),
        action,
        result,
        configRevision: p.configRevision,
        from: prior,
        to: next,
      }) + '\n',
    );
  state.pending[name] = { ...next, configRevision: p.configRevision };
  save(file, state);
  note('starting');
  try {
    ready.activate();
    await verify(p, { ...next, configRevision: p.configRevision }, 30);
  } catch (error) {
    note('failed');
    if (fallback && prior) {
      console.error('Restoring the previous compatible artifact for ' + name);
      fallback.activate();
      const restored = { ...prior, configRevision: p.configRevision };
      await verify(p, restored, 30);
      state.current[name] = restored;
      delete state.pending[name];
      save(file, state);
      note('restored');
    }
    throw error;
  }
  if (prior && prior.digest !== next.digest) {
    if (supportsPlatform(prior)) state.previous[name] = prior;
    else delete state.previous[name];
  }
  state.current[name] = { ...next, configRevision: p.configRevision };
  delete state.pending[name];
  save(file, state);
  note('verified');
  console.log('Verified', name, next.revision);
}

async function main() {
  process.umask(0o077);
  if (products.includes(process.argv[3] as Product)) return applications(process.argv.slice(2));
  const { values, positionals } = parseArgs({ options, allowPositionals: true, args: process.argv.slice(2) });
  const [action, component, id] = positionals;
  if (!action || values.help) return console.log(usage);
  if (action !== 'init' && values.domain) throw Error(usage);
  if (action === 'build') {
    const ref = values.ref ?? 'main';
    if (positionals.length !== 2 || !['main', 'dev'].includes(ref) || values.env) throw Error(usage);
    run(
      ['gh', 'workflow', 'run', workflow, '--repo', repository, '--ref', ref, '-f', 'component=' + target(component!)],
      undefined,
      true,
    );
    return;
  }
  const environment = values.env ?? 'staging';
  if (
    (environment !== 'production' && environment !== 'staging') ||
    values.ref ||
    !['init', 'migrate', 'plan', 'deploy', 'rollback', 'status'].includes(action) ||
    positionals.length !== (action === 'status' || action === 'init' ? 1 : action === 'rollback' ? 2 : 3)
  )
    throw Error(usage);
  const name = component ? target(component) : undefined;
  const root = resolve(
    process.env.REZICS_RELEASE_HOME ?? join(import.meta.dir, '../../.temp/.vault/releases'),
    environment,
  );
  if (action === 'init')
    return initialize(
      root,
      environment,
      values.domain ?? (environment === 'production' ? 'rezics.com' : 'staging.rezics.com'),
    );
  if (action === 'migrate' && (!name || !migrationTargets.includes(name))) throw Error(usage);
  const p = profile(environment, root);
  // One operator host. The OS releases the environment lock even on an interrupted process.
  if (process.env.REZICS_RELEASE_LOCK !== root) {
    const result = spawnSync(
      'flock',
      ['--nonblock', join(root, 'release.lock'), process.execPath, import.meta.path, ...process.argv.slice(2)],
      { stdio: 'inherit', env: { ...process.env, REZICS_RELEASE_LOCK: root } },
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    return;
  }
  const dir = mkdtempSync(join(root, 'prepare-'));
  try {
    await operate(p, action, name, id, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
if (import.meta.main)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
