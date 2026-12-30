import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { RedisClient } from 'bun';
import {
  DOCKER_BUILD_TIMEOUT_MS,
  retainOriginalAndCleanupFailure,
  runDocker,
} from '../../../scripts/compiler-database.ts';
import { workerLocalContainerError } from '../../../scripts/stack-run.ts';
import { cgroupArgs } from './search.ts';

const image = 'redis:8.12.2-alpine@sha256:7c001f908c1ff6b7cb87fabf75dce17abea4de0f4a4a1e26d94a43a7c2a4ddb2';
const owner = 'rezics.presence.dev';
const container = process.env.KERNEL_PRESENCE_REDIS_CONTAINER ?? 'rezics-presence-dev';
const port = Number(process.env.KERNEL_PRESENCE_REDIS_PORT ?? '56379');
const address = `127.0.0.1:${port}`;
const endpoint = `redis://${address}`;

function ownedContainer() {
  const id = runDocker(['ps', '-aq', '--filter', 'name=^/' + container.replaceAll('.', '\\.') + '$']);
  if (!id) return;
  if (runDocker(['inspect', '-f', `{{ index .Config.Labels "${owner}" }}`, id]) !== '1')
    throw new Error('Reserved Presence container name already in use');
  return id;
}

async function waitForRedis() {
  const deadline = performance.now() + 15_000;
  while (performance.now() < deadline) {
    const redis = new RedisClient(endpoint, { connectionTimeout: 500, idleTimeout: 500, autoReconnect: false });
    try {
      await redis.connect();
      if ((await redis.ping()) === 'PONG') return;
    } catch {
      // Container startup can lag the published TCP port.
    } finally {
      redis.close();
    }
    await Bun.sleep(150);
  }
  throw new Error('Development Presence Redis did not answer PING');
}

async function setup(action: string) {
  if (action !== 'up' && action !== 'down') throw new Error('Expected up or down');
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,160}$/.test(container) || !Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Invalid development Redis container name or port');
  const refusal = await workerLocalContainerError(process.env, process.cwd());
  if (refusal) throw new Error(refusal);

  const id = ownedContainer();
  if (action === 'down') {
    if (id) runDocker(['rm', '-f', '-v', id]);
    return;
  }
  if (id) {
    if (runDocker(['inspect', '-f', '{{.Config.Image}}', id]) !== image)
      throw new Error('Redis image changed. Stop dev and run bun run --cwd services/kernel presence:redis down');
    if (runDocker(['inspect', '-f', '{{.State.Running}}', id]) !== 'true') runDocker(['start', id]);
  } else {
    const nonce = randomUUID();
    try {
      runDocker(
        [
          'run',
          '-d',
          ...cgroupArgs(),
          '--name',
          container,
          '--label',
          owner + '=1',
          '--label',
          owner + '.nonce=' + nonce,
          '--memory',
          '128m',
          '--memory-swap',
          '128m',
          '--tmpfs',
          '/data',
          '-p',
          address + ':6379',
          image,
          'redis-server',
          '--save',
          '',
          '--appendonly',
          'no',
          '--maxmemory',
          '64mb',
          '--maxmemory-policy',
          'noeviction',
          '--lazyfree-lazy-expire',
          'yes',
        ],
        { timeout: DOCKER_BUILD_TIMEOUT_MS },
      );
    } catch (error) {
      try {
        const incomplete = ownedContainer();
        if (
          incomplete &&
          runDocker(['inspect', '-f', `{{ index .Config.Labels "${owner}.nonce" }}`, incomplete]) === nonce
        )
          runDocker(['rm', '-f', '-v', incomplete]);
      } catch (cleanup) {
        throw retainOriginalAndCleanupFailure(error, cleanup, 'Presence Redis setup failed');
      }
      throw error;
    }
  }
  if (runDocker(['port', container, '6379/tcp']) !== address)
    throw new Error('Existing Presence Redis has a different port. Select its port or another container name');
  await waitForRedis();
  const path = resolve(import.meta.dir, '../.env');
  const previous = (await Bun.file(path).exists()) ? await Bun.file(path).text() : '';
  const field = 'KERNEL_PRESENCE_REDIS_URL=';
  const lines = previous.split('\n');
  if (!lines.at(-1)) lines.pop();
  const index = lines.findLastIndex((line) => line.startsWith(field));
  lines[index === -1 ? lines.length : index] = field + endpoint;
  const next = [...lines, ''].join('\n');
  if (previous !== next) await Bun.write(path, next);
}

if (import.meta.main) await setup(process.argv[2] ?? 'up');
