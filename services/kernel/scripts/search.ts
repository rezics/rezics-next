import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  DOCKER_BUILD_TIMEOUT_MS,
  retainOriginalAndCleanupFailure,
  runDocker,
} from '../../../scripts/compiler-database.ts';
import base from '../db/search/opensearch/image.json';

const directory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const imageDirectory = resolve(directory, 'db/search/opensearch');
const container = process.env.KERNEL_SEARCH_CONTAINER ?? 'rezics-search-dev';
const volume = process.env.KERNEL_SEARCH_VOLUME ?? container;
const port = Number(process.env.KERNEL_SEARCH_PORT ?? '59200');
export const subjectAutoCreateIndexSetting = 'action.auto_create_index=-*subjects-g*,+*';

function docker(args: string[], cwd = directory): string {
  return runDocker(args, { cwd });
}

export function searchImageTag(context = imageDirectory): string {
  const sources = 'book-rank-receiver/src';
  const paths = [
    'Dockerfile',
    'book-rank-receiver/plugin-descriptor.properties',
    'book-rank-receiver/plugin-security.policy',
    ...readdirSync(resolve(context, sources))
      .filter((name) => name.endsWith('.java'))
      .sort()
      .map((name) => `${sources}/${name}`),
  ];
  const fingerprint = createHash('sha256');
  for (const path of paths) {
    const content = createHash('sha256')
      .update(readFileSync(resolve(context, path)))
      .digest();
    fingerprint.update(path).update('\0').update(content);
  }
  return `rezics-search:${fingerprint.digest('hex').slice(0, 12)}`;
}

export function buildSearchImage(): string {
  // Check the actual inputs even on a cache hit. The reader and the native
  // growth comparison both depend on this version and base-image digest.
  const dockerfile = readFileSync(resolve(imageDirectory, 'Dockerfile'), 'utf8');
  const descriptor = readFileSync(resolve(imageDirectory, 'book-rank-receiver/plugin-descriptor.properties'), 'utf8');
  const firstStage = dockerfile.match(/^[ \t]*FROM[ \t]+(\S+)[ \t]+AS[ \t]+search-base[ \t]*$/im);
  const versions = descriptor.match(/^opensearch\.version=.*$/gm);
  if (
    firstStage?.[1] !== `opensearchproject/opensearch:${base.version}@${base.digest}` ||
    versions?.length !== 1 ||
    versions[0] !== 'opensearch.version=' + base.version
  )
    throw new Error('Align the OpenSearch Dockerfile and receiver descriptor with db/search/opensearch/image.json');
  const image = searchImageTag();
  const existing = spawnSync('docker', ['image', 'inspect', image], {
    cwd: imageDirectory,
    encoding: 'utf8',
    stdio: 'ignore',
  });
  if (existing.error) throw existing.error;
  if (existing.status === 0) return image;
  docker(['build', '--tag', image, '.'], imageDirectory);
  return image;
}

export async function waitForSearch(url: string, containerName: string, timeoutMs = 120_000): Promise<void> {
  const endpoint = new URL('/_cluster/health?wait_for_status=yellow&timeout=2s', url);
  const deadline = Date.now() + timeoutMs;
  let lastFailure = 'no response';

  while (Date.now() < deadline) {
    const remainingMs = deadline - Date.now();
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(Math.min(2500, remainingMs)) });
      if (!response.ok) {
        lastFailure = `HTTP ${response.status}`;
      } else {
        const health = (await response.json()) as { status?: string; timed_out?: boolean };
        if (!health.timed_out && (health.status === 'yellow' || health.status === 'green')) return;
        lastFailure = `cluster status ${health.status ?? 'unknown'}`;
      }
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    }

    const sleepMs = Math.min(500, deadline - Date.now());
    if (sleepMs > 0) await Bun.sleep(sleepMs);
  }

  let logs: string;
  try {
    logs = docker(['logs', '--tail', '80', containerName]);
  } catch (error) {
    logs = error instanceof Error ? error.message : String(error);
  }
  throw new Error(
    `OpenSearch node did not reach yellow or green health within ${timeoutMs} ms (${lastFailure}).\n${logs}`,
  );
}

/** A check running on a development host keeps its containers inside its run's slice. */
export function cgroupArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  if (env.REZICS_WALK_STACK_SLOT) return [];
  return env.KERNEL_CHECK_ON_REMOTE ? [`--cgroup-parent=${env.REZICS_CHECK_SLICE || 'rezics-check.slice'}`] : [];
}

/** Docker memory pair so a walk volume's file cache cannot fill the host run slice. */
export function containerMemoryArgs(value: string | undefined, name: string): string[] {
  if (!value) return [];
  if (!/^[1-9][0-9]{0,3}m$/.test(value)) throw new Error(`${name} must be 1-9999m, received ${JSON.stringify(value)}`);
  return ['--memory', value, '--memory-swap', value];
}

/** Walk stacks set a smaller heap; mmap and unbounded file cache of seeded indexes blow the 6 GiB run slice. */
export function searchRunArgs(image: string, env: NodeJS.ProcessEnv = process.env): string[] {
  return [
    'run',
    '-d',
    ...cgroupArgs(env),
    ...containerMemoryArgs(env.KERNEL_SEARCH_MEMORY, 'KERNEL_SEARCH_MEMORY'),
    '--name',
    container,
    '-p',
    `127.0.0.1:${port}:9200`,
    '-v',
    `${volume}:/usr/share/opensearch/data`,
    '-e',
    'discovery.type=single-node',
    '-e',
    subjectAutoCreateIndexSetting,
    '-e',
    'DISABLE_SECURITY_PLUGIN=true',
    '-e',
    'DISABLE_INSTALL_DEMO_CONFIG=true',
    '-e',
    'DISABLE_PERFORMANCE_ANALYZER_AGENT_CLI=true',
    '-e',
    `OPENSEARCH_JAVA_OPTS=${env.OPENSEARCH_JAVA_OPTS?.trim() || '-Xms512m -Xmx512m'}`,
    ...(env.KERNEL_SEARCH_ALLOW_MMAP === '0' ? ['-e', 'node.store.allow_mmap=false'] : []),
    image,
  ];
}

function developmentEnv(existing: string, url: string): string {
  const lines = existing.split('\n');
  if (lines.at(-1) === '') lines.pop();
  let hasOpenSearchUrl = false;
  const updated = lines.map((line) => {
    if (!line.startsWith('OPENSEARCH_URL=')) return line;
    hasOpenSearchUrl = true;
    return `OPENSEARCH_URL=${url}`;
  });
  if (!hasOpenSearchUrl) updated.push(`OPENSEARCH_URL=${url}`);
  return `${updated.join('\n')}\n`;
}

function containerExists(): boolean {
  return docker(['ps', '-aq', '--filter', `name=^${container}$`]).length > 0;
}

async function up(): Promise<void> {
  // Rebuild and recovery also run in the release image, without local check placement.
  const { workerLocalContainerError } = await import('../../../scripts/stack-run.ts');
  const refusal = await workerLocalContainerError(process.env, process.cwd());
  if (refusal) throw new Error(refusal);
  const image = buildSearchImage();
  if (containerExists()) {
    const existingImage = docker(['inspect', '-f', '{{.Config.Image}}', container]);
    if (existingImage !== image) docker(['rm', '-f', '-v', container]);
  }

  if (containerExists()) {
    const running = docker(['inspect', '-f', '{{.State.Running}}', container]);
    if (running !== 'true') docker(['start', container]);
  } else {
    docker(['volume', 'create', volume]);
    try {
      // `docker run` also pulls the image when it is absent; a busy daemon exceeds the 120s run bound on a loaded host.
      runDocker(searchRunArgs(image), { cwd: directory, timeout: DOCKER_BUILD_TIMEOUT_MS });
    } catch (error) {
      try {
        docker(['rm', '-f', '-v', container]);
      } catch (cleanupError) {
        throw retainOriginalAndCleanupFailure(error, cleanupError, 'OpenSearch run failed');
      }
      throw error;
    }
  }

  const url = `http://127.0.0.1:${port}`;
  await waitForSearch(url, container);
  const envFile = resolve(directory, '.env');
  const existingEnv = (await Bun.file(envFile).exists()) ? await Bun.file(envFile).text() : '';
  const generated = developmentEnv(existingEnv, url);
  if (generated !== existingEnv) await Bun.write(envFile, generated);
}

async function rebuild(): Promise<void> {
  const { ConfigError } = await import('../src/commerce/config.ts');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ConfigError('DATABASE_URL');
  const encodedRouteKey = process.env.KERNEL_ROUTE_KEY;
  if (!encodedRouteKey || !/^[A-Za-z0-9_-]+$/.test(encodedRouteKey)) throw new ConfigError('KERNEL_ROUTE_KEY');
  const routeKey = Buffer.from(encodedRouteKey, 'base64url');
  if (routeKey.byteLength !== 32 || routeKey.toString('base64url') !== encodedRouteKey)
    throw new ConfigError('KERNEL_ROUTE_KEY');
  const { readSearchConfig } = await import('../src/search/config.ts');
  const config = readSearchConfig(process.env);
  if (!config) throw new ConfigError('OPENSEARCH_URL');
  const { composeSearchNativeAccess, composeSearchNativePorts } = await import('../src/composition/search-native.ts');
  const { createPool } = await import('../src/database/pool.ts');
  const { createOpenSearch } = await import('../src/search/opensearch.ts');
  const { RebuildError, rebuildSubjects } = await import('../src/search/generations.ts');
  const { rebuildDiscovery } = await import('../src/search/discovery-rebuild.ts');
  const { createRatedSubjectSource } = await import('../src/search/rated-source.ts');
  const pool = createPool(databaseUrl);
  try {
    const searchNativePorts = composeSearchNativePorts();
    const { source } = createRatedSubjectSource(pool, routeKey, undefined, searchNativePorts);
    const search = createOpenSearch(config.url);
    const result = await rebuildSubjects({
      publication: 'native',
      pool,
      search,
      source,
      prefix: config.prefix,
      ...(config.primaryShards !== undefined && { primaryShards: config.primaryShards }),
      // The worker's runner discovers the new generation on its own.
      runner: { async refresh() {} },
    });
    const { subjectListingSource } = await import('../src/library/listing-counts.ts');
    const { createKernelRuntimeDefaults } = await import('../src/composition/runtime-defaults.ts');
    const { createDiscoveryProducerEntry } = await import('../src/composition/discovery.ts');
    const { createWorkClient } = await import('../src/work/client.ts');
    const defaults = createKernelRuntimeDefaults({ env: process.env, searchNativePorts });
    const workClient = await createWorkClient(databaseUrl, pool);
    try {
      const access = composeSearchNativeAccess({ pool, routeKey, defaults, workClient });
      const producers = createDiscoveryProducerEntry({
        pool,
        routeKey,
        access,
        clock: defaults.clock,
        tokens: defaults.tokens,
      });
      const discovery = await rebuildDiscovery({
        pool,
        search,
        listing: subjectListingSource(pool),
        observeWorker: true,
        producers,
        prefix: config.prefix,
        ...(config.primaryShards !== undefined && { primaryShards: config.primaryShards }),
        routeKey,
      });
      console.log(JSON.stringify({ ...result, discovery }));
    } finally {
      await workClient.close();
    }
  } catch (error) {
    if (error instanceof RebuildError) {
      console.error(
        JSON.stringify({ reason: error.reason, generation: error.generation, partitions: error.partitions }),
      );
      process.exitCode = 1;
      return;
    }
    throw error;
  } finally {
    await pool.end();
  }
}

async function subjectCensus(): Promise<void> {
  const [mode, ...extra] = process.argv.slice(3);
  if (extra.length || (mode !== undefined && mode !== '--recover'))
    throw new Error('Expected subject-census [--recover]');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Expected DATABASE_URL');
  const { createPool } = await import('../src/database/pool.ts');
  const { inspectSubjectCensus } = await import('../src/semantic/search-census.ts');
  const pool = createPool(databaseUrl);
  try {
    const result = await inspectSubjectCensus(pool, mode === '--recover');
    console.log(JSON.stringify(result));
    if (result.status === 'drift') process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

async function bookReady(): Promise<void> {
  const [mode, ...extra] = process.argv.slice(3);
  if (extra.length || (mode !== undefined && mode !== '--recover')) throw new Error('Expected book-ready [--recover]');
  const { ConfigError } = await import('../src/commerce/config.ts');
  const { readSearchConfig } = await import('../src/search/config.ts');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ConfigError('DATABASE_URL');
  const config = readSearchConfig(process.env);
  if (!config) throw new ConfigError('OPENSEARCH_URL');
  const { readBookReadiness } = await import('../src/search/book-readiness.ts');
  const { recoverRestoredBook } = await import('./book-recovery.ts');
  const { createPool } = await import('../src/database/pool.ts');
  const { createOpenSearch } = await import('../src/search/opensearch.ts');
  const pool = createPool(databaseUrl);
  try {
    const search = createOpenSearch(config.url, { timeoutMs: 3_000 });
    const deadline = Date.now() + 15_000;
    const observed = await readBookReadiness(pool, search, config.prefix, deadline);
    const result =
      mode === '--recover' && observed.status === 'waiting' && observed.reason === 'current-proof'
        ? await recoverRestoredBook(databaseUrl, pool, search, config.prefix, deadline)
        : observed;
    console.log(JSON.stringify(result));
    if (result.status !== 'ready') process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const action = process.argv[2] ?? 'up';
  if (action === 'up') await up();
  else if (action === 'down') {
    if (containerExists() && docker(['inspect', '-f', '{{.State.Running}}', container]) === 'true') {
      docker(['stop', container]);
    }
  } else if (action === 'reset') {
    if (containerExists()) docker(['rm', '-f', '-v', container]);
    try {
      docker(['volume', 'rm', volume]);
    } catch {
      // A missing volume is already reset.
    }
    await up();
  } else if (action === 'rebuild') await rebuild();
  else if (action === 'book-ready') await bookReady();
  else if (action === 'subject-census') await subjectCensus();
  else throw new Error(`Unknown search action: ${action}`);
}

if (import.meta.main) {
  await main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
