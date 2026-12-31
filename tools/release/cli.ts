import { mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { initialize } from './init.ts';
import { applications, applicationUsage } from './application.ts';
import { products, type Product } from '../../packages/updater/src/index.ts';
import { migrationStores, names, target } from './catalogue.ts';
import { profile, repository, run } from './runtime.ts';
import { execute, workflow, type Operation } from './engine.ts';
import { acquireLock, productionRoot, requirePublishedTool, withDocker } from './operator.ts';
import { updates } from './updates.ts';

const usage = `bun run release init [--domain staging.rezics.com] [--env staging|production]
bun run release migrate <account-api|platform|main-api|main-worker> <plan-id> [--env staging|production]
bun run release resume <component> <pending-migration-plan-id> [--env staging|production]
bun run release build <component> [--ref main|dev]
bun run release status [--env staging|production]
bun run release plan <component> <run-id> [--env production --rehearsed <staging-build-id>]
bun run release deploy <component> <plan-id> [--env staging|production]
bun run release rollback <component> [--env staging|production]

Hosted commands default to staging. Production accepts successful main builds only.
Components: ${names.join(', ')}

bun run release plan updates <output> --env production
bun run release deploy updates <output> <sha256> --env production
bun run release rollback updates <version-id> --env production

${applicationUsage}`;
const options = {
  domain: { type: 'string' },
  rehearsed: { type: 'string' },
  env: { type: 'string' },
  ref: { type: 'string' },
  help: { type: 'boolean' },
} as const;

async function main() {
  process.umask(0o077);
  if (products.includes(process.argv[3] as Product)) return applications(process.argv.slice(2));
  const { values, positionals } = parseArgs({ options, allowPositionals: true, args: process.argv.slice(2) });
  const [action, component, id, digest] = positionals;
  if (!action || values.help) return console.log(usage);
  if (action !== 'init' && values.domain !== undefined) throw Error(usage);
  const productionPlan = action === 'plan' && component !== 'updates' && values.env === 'production';
  if (productionPlan ? !/^[a-f0-9]{64}$/.test(values.rehearsed ?? '') : values.rehearsed !== undefined)
    throw Error(usage);
  if (action === 'build') {
    const ref = values.ref ?? 'main';
    if (positionals.length !== 2 || !['main', 'dev'].includes(ref) || values.env !== undefined) throw Error(usage);
    run(
      ['gh', 'workflow', 'run', workflow, '--repo', repository, '--ref', ref, '-f', 'component=' + target(component!)],
      undefined,
      true,
    );
    return;
  }
  const environment = values.env ?? 'staging';
  const production = environment === 'production';
  if (values.ref !== undefined || (!production && environment !== 'staging')) throw Error(usage);
  if (component === 'updates') {
    if (
      !production ||
      !id ||
      !['plan', 'deploy', 'rollback'].includes(action) ||
      positionals.length !== (action === 'deploy' ? 4 : 3) ||
      (action === 'deploy' && !/^sha256:[a-f0-9]{64}$/.test(digest!))
    )
      throw Error(usage);
    const root = productionRoot();
    if (!acquireLock(root, true)) return;
    if (action !== 'plan') requirePublishedTool();
    const dir = mkdtempSync(join(root, 'prepare-'));
    try {
      await updates(action, id, dir, digest);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    return;
  }
  if (
    !['init', 'migrate', 'resume', 'plan', 'deploy', 'rollback', 'status'].includes(action) ||
    positionals.length !== (action === 'status' || action === 'init' ? 1 : action === 'rollback' ? 2 : 3) ||
    (id !== undefined && !(action === 'plan' ? /^[1-9][0-9]{0,19}$/ : /^[a-f0-9]{64}$/).test(id))
  )
    throw Error(usage);
  const name = component ? target(component) : undefined;
  if ((action === 'migrate' || action === 'resume') && (!name || !migrationStores(name).length))
    throw Error('Unsupported migration target');
  const root = production
    ? productionRoot()
    : resolve(process.env.REZICS_RELEASE_HOME ?? join(import.meta.dir, '../../.temp/.vault/releases'), 'staging');
  if (action === 'init') {
    if (production) requirePublishedTool();
    return initialize(
      root,
      environment,
      values.domain ?? (production ? 'rezics.com' : 'staging.rezics.com'),
      production ? 'rezics-production' : 'default',
    );
  }
  if (!acquireLock(root, production)) return;
  const p = profile(environment, root);
  if (production) {
    if (action !== 'status' && action !== 'plan') requirePublishedTool();
    return withDocker(root, async (dockerHost) => {
      await execute({ ...p, dockerHost }, action as Operation, name, id, values.rehearsed);
    });
  }
  await execute(p, action as Operation, name, id);
}

if (import.meta.main)
  main().catch((error) => {
    console.error(error instanceof SyntaxError ? 'Invalid release configuration' : error.message);
    process.exitCode = 1;
  });
