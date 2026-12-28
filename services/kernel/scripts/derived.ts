import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, POSTGRES_IMAGE, schemaDumps } from './database.ts';
import { serviceInstallerSelection } from './installation-inputs.ts';
import { migrationFingerprint, validateKernelMigrationVersions } from './migration-versions.ts';
import { cleanup, cleanupStale, docker, run } from './check.ts';
import { cgroupArgs } from './search.ts';
import {
  dockerNetworkArgs,
  isolatedPostgresSocketDir,
  newCompilerNonce,
  ownerProcessIdentity,
  postgresPublishArgs,
  reapLabeledContainers,
  resolvePostgresListenUrl,
  retryDockerCreateOnce,
  sharesIsolatedStackNetwork,
} from '../../../scripts/compiler-database.ts';
import { withCommandPhase } from './command-phases.ts';
import { prepareReyloAnalysisCache } from './reylo-cache.ts';

const directory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(directory, '../..');

type DerivedCacheState = {
  version: 2;
  checkout: string;
  installation: string;
  container: string;
};

type DerivedContainer = {
  id: string;
  running: boolean;
  checkout: string;
};

type OpenApiCacheState = {
  version: 1;
  sources: string;
  output: string;
};

const sourceExtensions = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.sql',
  '.sql-fragment',
]);

function digest(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function checkoutKey(root = repository): string {
  return digest(resolve(root)).slice(0, 20);
}

/** A cache hit skips migrate(), including the SDK schema omitted from application dumps. */
export function derivedDatabaseFingerprint(kernelDirectory: string, image: string): string {
  const root = resolve(kernelDirectory, '../..');
  const tools = serviceInstallerSelection(
    readFileSync(resolve(root, 'package.json'), 'utf8'),
    readFileSync(resolve(kernelDirectory, 'package.json'), 'utf8'),
  );
  const migrations = [...new Bun.Glob('db/**/migrations/*.sql').scanSync({ cwd: kernelDirectory })];
  return digest(
    JSON.stringify({
      migrations: migrationFingerprint(migrations, kernelDirectory, image),
      installer: digest(readFileSync(resolve(kernelDirectory, 'scripts/migrations.ts'))),
      tools,
      patch: tools.patch && digest(readFileSync(resolve(root, tools.patch))),
    }),
  );
}

export function reusableDerivedDatabase(
  state: DerivedCacheState | undefined,
  container: DerivedContainer | undefined,
  checkout: string,
  installation: string,
): boolean {
  return Boolean(
    state?.version === 2 &&
    state.checkout === checkout &&
    state.installation === installation &&
    container?.running &&
    container.id === state.container &&
    container.checkout === checkout,
  );
}

/** Source changes invalidate OpenAPI; output edits also force a repair from the generator. */
export function openApiCacheMatches(
  state: OpenApiCacheState | undefined,
  sources: string,
  output: string | undefined,
): boolean {
  return Boolean(state?.version === 1 && state.sources === sources && output && state.output === output);
}

function sourceFiles(root: string, pattern: string): string[] {
  return [...new Bun.Glob(pattern).scanSync({ cwd: root })]
    .filter((file) => sourceExtensions.has(file.slice(file.lastIndexOf('.'))))
    .sort();
}

/** Fingerprint local routes, their source modules and workspace package implementations without loading the app. */
export function openApiSourceFingerprint(kernelDirectory = directory, repositoryRoot = repository): string {
  const manifests = [
    'package.json',
    'bun.lock',
    'services/kernel/package.json',
    ...[...new Bun.Glob('packages/*/package.json').scanSync({ cwd: repositoryRoot })],
  ].filter((file) => existsSync(resolve(repositoryRoot, file)));
  const entries = [
    ...sourceFiles(kernelDirectory, 'src/**/*').map(
      (file) =>
        [
          relative(repositoryRoot, resolve(kernelDirectory, file)).split(sep).join('/'),
          resolve(kernelDirectory, file),
        ] as const,
    ),
    ...['scripts/openapi.ts', 'scripts/action-manifest.ts', 'test/support/receipt-keys.ts']
      .filter((file) => existsSync(resolve(kernelDirectory, file)))
      .map(
        (file) =>
          [
            relative(repositoryRoot, resolve(kernelDirectory, file)).split(sep).join('/'),
            resolve(kernelDirectory, file),
          ] as const,
      ),
    ...sourceFiles(repositoryRoot, 'packages/*/src/**/*')
      .filter((file) => !file.startsWith('packages/client/src/kernel/'))
      .map((file) => [file, resolve(repositoryRoot, file)] as const),
    ...manifests.map((file) => [file, resolve(repositoryRoot, file)] as const),
  ].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  const hash = createHash('sha256');
  for (const [name, path] of entries) hash.update(name).update('\0').update(readFileSync(path)).update('\0');
  return hash.digest('hex');
}

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return undefined;
    throw error;
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value));
  renameSync(temporary, path);
}

function withCacheLock<T>(path: string, work: () => T): T {
  mkdirSync(dirname(path), { recursive: true });
  const deadline = Date.now() + 10 * 60_000;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  while (true) {
    let descriptor: number;
    try {
      descriptor = openSync(path, 'wx', 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      let ownerText: string;
      try {
        ownerText = readFileSync(path, 'utf8').trim();
      } catch (readError) {
        if ((readError as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw readError;
      }
      if (!ownerText) {
        let lockAge: number;
        try {
          lockAge = Date.now() - statSync(path).mtimeMs;
        } catch (statError) {
          if ((statError as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw statError;
        }
        if (lockAge > 10_000) {
          try {
            unlinkSync(path);
          } catch (unlinkError) {
            if ((unlinkError as NodeJS.ErrnoException).code !== 'ENOENT') throw unlinkError;
          }
          continue;
        }
        if (Date.now() >= deadline) throw new Error(`Timed out waiting for derived cache lock ${path}`);
        Atomics.wait(pause, 0, 0, 50);
        continue;
      }
      const owner = Number(ownerText);
      let alive = Number.isSafeInteger(owner) && owner > 0;
      if (alive) {
        try {
          process.kill(owner, 0);
        } catch (signalError) {
          alive = (signalError as NodeJS.ErrnoException).code !== 'ESRCH';
        }
      }
      if (!alive) {
        try {
          if (readFileSync(path, 'utf8').trim() !== ownerText) continue;
        } catch (readError) {
          if ((readError as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw readError;
        }
        try {
          unlinkSync(path);
        } catch (unlinkError) {
          if ((unlinkError as NodeJS.ErrnoException).code !== 'ENOENT') throw unlinkError;
        }
        continue;
      }
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for derived cache lock ${path}`);
      Atomics.wait(pause, 0, 0, 50);
      continue;
    }
    try {
      writeFileSync(descriptor, String(process.pid));
    } catch (error) {
      closeSync(descriptor);
      unlinkSync(path);
      throw error;
    }
    try {
      return work();
    } finally {
      closeSync(descriptor);
      try {
        unlinkSync(path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  }
}

function inspectDerivedContainer(name: string): DerivedContainer | undefined {
  const id = docker(['ps', '-a', '--filter', `name=^/${name}$`, '--format', '{{.ID}}']).trim();
  if (!id) return undefined;
  const [fullId, running, checkout] = docker([
    'inspect',
    '--format',
    '{{.Id}}|{{.State.Running}}|{{ index .Config.Labels "rezics.kernel.derived.checkout" }}',
    id,
  ])
    .trim()
    .split('|');
  return { id: fullId!, running: running === 'true', checkout: checkout ?? '' };
}

function mappedPort(container: string): string {
  if (sharesIsolatedStackNetwork()) return '5432';
  const port = docker(['port', container, '5432/tcp']).match(/127\.0\.0\.1:(\d+)/)?.[1];
  if (!port) throw new Error('Could not determine the throwaway database port');
  return port;
}

function createDatabaseContainer(name: string, checkout: string): string {
  return docker([
    'run',
    '-d',
    '--name',
    name,
    '--label',
    `rezics.kernel.derived.checkout=${checkout}`,
    '-p',
    '127.0.0.1::5432',
    '--tmpfs',
    '/var/lib/postgresql:rw,size=1g',
    '-e',
    'POSTGRES_USER=rezics',
    '-e',
    'POSTGRES_PASSWORD=rezics',
    '-e',
    'POSTGRES_DB=rezics',
    POSTGRES_IMAGE,
    '-c',
    'fsync=off',
    '-c',
    'synchronous_commit=off',
    '-c',
    'full_page_writes=off',
  ]).trim();
}

function ownerIdentityLabels(pid: number): { pid: string; start: string; boot: string } {
  let start = '';
  let boot = '';
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const end = stat.lastIndexOf(')');
    const fields = stat
      .slice(end + 2)
      .trim()
      .split(/\s+/);
    if (/^\d+$/.test(fields[19] ?? '')) start = fields[19]!;
  } catch {
    // Tests pass a pid with no /proc entry; the reaper then treats the owner as gone.
  }
  try {
    boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  } catch {
    // Offline fixtures have no boot id; pid+start still fences reuse on a live host.
  }
  return { pid: String(pid), start, boot };
}

export const KERNEL_DERIVED_NONCE_LABEL = 'rezics.kernel.derived.nonce';

/** One-run compiler database: slice-confined, disk-backed, never a checkout bind mount. `--rm` drops it when it exits. */
export function throwawayDatabaseRunArgs(pid = process.pid, nonce = newCompilerNonce(pid)): string[] {
  const owner = ownerIdentityLabels(pid);
  const labels = [`rezics.kernel.derived.pid=${owner.pid}`, `${KERNEL_DERIVED_NONCE_LABEL}=${nonce}`];
  if (owner.start) labels.push(`rezics.kernel.derived.start=${owner.start}`);
  if (owner.boot) labels.push(`rezics.kernel.derived.boot=${owner.boot}`);
  const volumeLabels = labels.filter((label) => !label.startsWith(`${KERNEL_DERIVED_NONCE_LABEL}=`));
  const network = dockerNetworkArgs();
  return [
    'run',
    '-d',
    '--stop-timeout',
    '2',
    '--rm',
    ...network,
    ...cgroupArgs(),
    ...labels.flatMap((label) => ['--label', label]),
    ...postgresPublishArgs(pid, network),
    '--mount',
    `type=volume,destination=/var/lib/postgresql,${volumeLabels.map((label) => `volume-label=${label}`).join(',')}`,
    '-e',
    'POSTGRES_USER=rezics',
    '-e',
    'POSTGRES_PASSWORD=rezics',
    '-e',
    'POSTGRES_DB=rezics',
    POSTGRES_IMAGE,
    '-c',
    'fsync=off',
    '-c',
    'synchronous_commit=off',
    '-c',
    'full_page_writes=off',
  ];
}

/** Start the one-run derived container; a timeout reaps that nonce and retries once. */
export function startThrowawayDatabaseContainer(
  pid = process.pid,
  nonce = newCompilerNonce(pid),
  dockerCommand: typeof docker = docker,
): string {
  const start = (attemptNonce: string): string => {
    try {
      return dockerCommand(throwawayDatabaseRunArgs(pid, attemptNonce));
    } catch (error) {
      reapLabeledContainers(KERNEL_DERIVED_NONCE_LABEL, attemptNonce, dockerCommand);
      throw error;
    }
  };
  return retryDockerCreateOnce(nonce, start, () => newCompilerNonce(pid));
}

function reusableDatabaseUrl(installation: string): { container: string; url: string } {
  const checkout = checkoutKey();
  const name = `rezics-kernel-derived-${checkout}`;
  const cacheDirectory = resolve(repository, '.temp');
  const statePath = resolve(cacheDirectory, `kernel-derived-${checkout}.json`);
  const lockPath = resolve(cacheDirectory, `kernel-derived-${checkout}.lock`);
  return withCacheLock(lockPath, () => {
    const state = readJson<DerivedCacheState>(statePath);
    let found = inspectDerivedContainer(name);
    if (found && found.checkout !== checkout) throw new Error(`Refusing unowned derived database container ${name}`);
    if (reusableDerivedDatabase(state, found, checkout, installation)) {
      const port = mappedPort(found!.id);
      return { container: found!.id, url: `postgres://rezics:rezics@127.0.0.1:${port}/rezics?sslmode=disable` };
    }

    if (found) docker(['rm', '-f', found.id]);
    rmSync(statePath, { force: true });
    const container = createDatabaseContainer(name, checkout);
    try {
      const port = mappedPort(container);
      const url = `postgres://rezics:rezics@127.0.0.1:${port}/rezics?sslmode=disable`;
      migrate(url);
      writeJson(statePath, { version: 2, checkout, installation, container } satisfies DerivedCacheState);
      return { container, url };
    } catch (error) {
      docker(['rm', '-f', container]);
      throw error;
    }
  });
}

function contractDigest(): string | undefined {
  const files = ['openapi', 'actions'].map((name) => resolve(repository, 'contracts/' + name + '.json'));
  if (!files.every((file) => existsSync(file))) return;
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(file)).update('\0');
  return hash.digest('hex');
}

function generateOpenApiIfNeeded(): boolean {
  const sources = openApiSourceFingerprint();
  const statePath = resolve(repository, '.temp', `kernel-openapi-${checkoutKey()}.json`);
  const state = readJson<OpenApiCacheState>(statePath);
  const output = contractDigest();
  if (openApiCacheMatches(state, sources, output)) return false;
  return true;
}

function recordOpenApiGeneration(): void {
  const output = contractDigest();
  if (!output) throw new Error('Kernel contracts were not emitted');
  writeJson(resolve(repository, '.temp', `kernel-openapi-${checkoutKey()}.json`), {
    version: 1,
    sources: openApiSourceFingerprint(),
    output,
  } satisfies OpenApiCacheState);
}

/**
 * Run `work` on a throwaway database, reusing it only when installation inputs match. Remove one-run containers.
 * Unless `analysis` is false, `work` also gets the host's warm Reylo analysis as REYLO_CONFIG in its environment
 * and in this process. Kernel modules then read cached statements without describing them against the database.
 */
export async function withThrowawayDatabase<T>(
  work: (env: NodeJS.ProcessEnv) => Promise<T> | T,
  options: { reuse?: boolean; analysis?: boolean; requireAnalysis?: boolean } = {},
): Promise<T> {
  const reuse = options.reuse ?? false;
  const analysis = options.requireAnalysis === true || (options.analysis ?? true);
  let container = '';
  let disposeAnalysis: (() => void) | undefined;
  let derivedListenStop: (() => void) | undefined;
  const inheritedUrl = process.env.DATABASE_URL;
  const inheritedContainer = process.env.KERNEL_DATABASE_CONTAINER;
  const inheritedAnalysis = process.env.REYLO_CONFIG;
  const stopListen = (): void => {
    derivedListenStop?.();
    derivedListenStop = undefined;
    rmSync(isolatedPostgresSocketDir(), { recursive: true, force: true });
  };
  const onSigint = (): void => {
    stopListen();
    if (!reuse) cleanup([container], docker, false);
    process.exit(130);
  };
  const onSigterm = (): void => {
    stopListen();
    if (!reuse) cleanup([container], docker, false);
    process.exit(143);
  };
  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);
  try {
    if (process.env.KERNEL_CHECK_SKIP_STALE_CLEANUP !== '1' && !process.env.KERNEL_CHECK_ON_REMOTE) {
      cleanupStale('derived');
    }
    let url = '';
    if (reuse) {
      const prepared = reusableDatabaseUrl(derivedDatabaseFingerprint(directory, POSTGRES_IMAGE));
      container = prepared.container;
      url = prepared.url;
    } else {
      await withCommandPhase('database-image', async () => {
        process.stdout.write(`Derived database owner ${ownerProcessIdentity()}\n`);
        container = startThrowawayDatabaseContainer();
        const listen = await resolvePostgresListenUrl(container);
        derivedListenStop = listen.stop;
        url = listen.url;
      });
      await withCommandPhase('migrations', () => {
        migrate(url);
      });
    }
    process.env.KERNEL_DATABASE_CONTAINER = container;
    process.env.DATABASE_URL = url;
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: url, KERNEL_DATABASE_CONTAINER: container };
    if (analysis) {
      if (options.requireAnalysis) delete env.REYLO_CONFIG;
      const prepared = await withCommandPhase(
        'sql-analysis',
        () => prepareReyloAnalysisCache(env, { requireAnalysis: options.requireAnalysis === true }),
        env,
      );
      disposeAnalysis = prepared.dispose;
      if (options.requireAnalysis && !prepared.available)
        throw new Error('Required Kernel SQL analysis is unavailable');
      if (options.requireAnalysis)
        console.info(
          `Kernel SQL analysis ready ${prepared.analyzedFiles}/${prepared.totalFiles}, entries ${prepared.writtenEntries}`,
        );
      const reyloConfig = prepared.environment.REYLO_CONFIG;
      if (reyloConfig !== undefined) {
        env.REYLO_CONFIG = reyloConfig;
        process.env.REYLO_CONFIG = reyloConfig;
      }
    }
    return await work(env);
  } finally {
    disposeAnalysis?.();
    stopListen();
    if (!reuse) await withCommandPhase('cleanup', () => cleanup([container]));
    // A later consumer must not inherit a URL or analysis this one-run container no longer serves.
    if (inheritedUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = inheritedUrl;
    if (inheritedContainer === undefined) delete process.env.KERNEL_DATABASE_CONTAINER;
    else process.env.KERNEL_DATABASE_CONTAINER = inheritedContainer;
    if (inheritedAnalysis === undefined) delete process.env.REYLO_CONFIG;
    else process.env.REYLO_CONFIG = inheritedAnalysis;
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
  }
}

export function derivedAction(args: readonly string[]): 'schema' | 'contracts' | 'analysis' {
  if (args.length === 0) return 'contracts';
  if (args.length === 1 && args[0] === 'schema') return 'schema';
  if (args.length === 1 && args[0] === 'analysis') return 'analysis';
  throw new Error(`Unsupported derived arguments: ${args.join(' ')}`);
}

/** Write dumps from the checkout's derived database, ignoring inherited development settings. */
async function writeSchemaDumps(env: NodeJS.ProcessEnv): Promise<void> {
  const url = env.DATABASE_URL;
  const container = env.KERNEL_DATABASE_CONTAINER;
  if (!url || !container) throw new Error('Throwaway database connection is missing');
  // withThrowawayDatabase also installs the selected container for schemaDumps' pg_dump.
  const dumps = schemaDumps(url, directory);
  for (const [path, dump] of Object.entries(dumps)) {
    await Bun.write(resolve(directory, path), dump);
  }
}

async function main(): Promise<void> {
  const action = derivedAction(process.argv.slice(2));
  validateKernelMigrationVersions(directory, new Date());
  if (action === 'analysis') {
    await withThrowawayDatabase(() => console.info('Kernel SQL analysis prepared'), { requireAnalysis: true });
    return;
  }
  if (action === 'schema') {
    // Schema dumps read the catalogue only; they never load a Kernel module, so they skip the analysis cache.
    await withThrowawayDatabase(writeSchemaDumps, { reuse: true, analysis: false });
    return;
  }
  const generateOpenApi = generateOpenApiIfNeeded();
  await withThrowawayDatabase(
    (env) => {
      if (generateOpenApi) {
        run('bun', ['scripts/openapi.ts'], env);
        recordOpenApiGeneration();
      }
      run('bun', ['scripts/client.ts'], env);
    },
    { reuse: true },
  );
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
