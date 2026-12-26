import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { initialize } from './init.ts';
import { applications, applicationUsage } from './application.ts';
import { products, type Product } from '../../packages/updater/src/index.ts';
import { names, target } from './catalogue.ts';
import { profile, repository, run } from './runtime.ts';
import { execute, workflow, type Operation } from './engine.ts';

const usage = `bun run release init [--domain staging.rezics.com]
bun run release migrate <account-api|platform|main-api|main-worker> <run-id>
bun run release build <component> [--ref main|dev]
bun run release status
bun run release plan <component> <run-id>
bun run release deploy <component> <run-id>
bun run release rollback <component>

Hosted commands operate on staging only. Production and channel publication belong to rezics/ops.
Components: ${names.join(', ')}

${applicationUsage}`;
const options = {
  domain: { type: 'string' },
  env: { type: 'string' },
  ref: { type: 'string' },
  help: { type: 'boolean' },
} as const;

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
  if (values.env !== undefined && values.env !== 'staging')
    throw Error('Use rezics/ops for production. This CLI manages staging only.');
  const environment = 'staging';
  if (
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
  if (action === 'init') return initialize(root, environment, values.domain ?? 'staging.rezics.com');
  const p = profile(environment, root, () => {
    /* Staging accepts both approved build branches. */
  });
  if (p.context === 'rezics-production') throw Error('Use a dedicated staging context');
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
  await execute(p, action as Operation, name, id);
}
if (import.meta.main)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
