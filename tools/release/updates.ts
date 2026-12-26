import { createHash } from 'node:crypto';
import { realpathSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import config from '../../services/updates/cloudflare.config.ts';
import { current } from '../../packages/updater/src/client.ts';
import { channels, products } from '../../packages/updater/src/index.ts';
import { cloudflare } from './runtime.ts';

async function verifyChannels() {
  for (const product of products) for (const channel of channels) await current(product, channel);
  console.log('Verified all signed application channels');
}

export async function updates(action: string, input: string, cwd: string, approved?: string) {
  const { entrypoint, ...worker } = config.worker;
  if (action === 'rollback' && input) {
    activateVersion(worker.name, input, cwd);
    return verifyChannels();
  }
  if (!input || (action !== 'plan' && action !== 'deploy'))
    throw Error('Expected plan updates OUTPUT or deploy updates OUTPUT SHA256');
  // Only copy this single-module Worker's build output. Never load the builder's project or scripts.
  const source = realpathSync(input);
  const dir = join(cwd, '.cloudflare/output/v1');
  const hash = createHash('sha256');
  for (const name of ['config.json', 'workers/default/worker.config.json', 'workers/default/bundle/index.js']) {
    const path = join(source, name);
    if (realpathSync(path) !== path || !lstatSync(path).isFile()) throw Error('Expected regular build files');
    const bytes = readFileSync(path);
    if (!bytes.length) throw Error('Empty build artifact');
    if (name === 'config.json') {
      const { producer, buildContext, ...extra } = JSON.parse(bytes.toString());
      if (
        producer?.name !== '@cloudflare/vite-plugin' ||
        typeof producer.version !== 'string' ||
        !isDeepStrictEqual(buildContext, { isPreview: false, mode: 'production' }) ||
        Object.keys(extra).length
      )
        throw Error('Expected a production Vite build');
    } else if (name.endsWith('.json')) {
      const expected = { ...worker, manifest: { type: 'partial', mainModule: 'index.js', modules: {} } };
      if (!isDeepStrictEqual(JSON.parse(bytes.toString()), expected))
        throw Error('Worker settings differ from the reviewed revision');
    }
    hash.update(name + ':' + bytes.length + ':').update(bytes);
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), bytes);
  }
  const digest = 'sha256:' + hash.digest('hex');
  if (action === 'deploy' && approved !== digest) throw Error('Update Worker digest changed. Review a fresh plan.');
  const args = ['deploy', '--prebuilt'];
  cloudflare([...args, '--dry-run'], cwd);
  console.log('Prepared', worker.name, digest);
  if (action === 'plan') return;
  cloudflare([...args, '--message', digest], cwd);
  await verifyChannels();
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function activateVersion(worker: string, id: string, cwd: string) {
  if (!uuid.test(id)) throw Error('Expected an exact Worker version ID');
  cloudflare(
    [
      'workers',
      'deployments',
      'create',
      '--worker',
      worker,
      '--strategy',
      'percentage',
      '--versions',
      JSON.stringify([{ version_id: id, percentage: 100 }]),
    ],
    cwd,
  );
  console.log('Activated', worker, id);
}
