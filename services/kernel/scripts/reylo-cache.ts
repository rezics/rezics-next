import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { typecheckCacheRoot } from '../../../scripts/typecheck.ts';
import { rekeyEntries, reyloAnalysisCommand } from './reylo-project.ts';
import { POSTGRES_IMAGE, schemaDumps } from './database.ts';

// Kernel's SQL analysis cache: shared by `typecheck`, `check` and every throwaway database consumer on a host.
const directory = resolve(fileURLToPath(new URL('..', import.meta.url)));

type ReyloCacheManifest = { version: 1; files: Record<string, string> };

export type ReyloAnalysisPreparation = {
  available: boolean;
  environment: NodeJS.ProcessEnv;
  analyzedFiles: number;
  totalFiles: number;
  /** Entries Reylo wrote while analysing the changed files; renamed entries are reused, not counted. */
  writtenEntries: number;
  dispose: () => void;
};

export type ReyloAnalysisDependencies = {
  cacheRoot?: string;
  repository?: string;
  workspace?: string;
  /** Additional SQL roots imported by this compiler project, all analyzed through its private Reylo view. */
  sourceWorkspaces?: readonly string[];
  /** A compatible workspace cache whose immutable snapshot can seed the first combined-project snapshot. */
  seedWorkspace?: string;
  /** Workspace whose schema dump layout defines the cache key. */
  schemaWorkspace?: string;
  schemaDumps?: (url: string, workspace: string) => Record<string, string>;
  identity?: (repository: string, workspace: string, sourceWorkspaces?: readonly string[]) => string;
  /** Native startup requires diagnostics instead of silently retrying live imports. */
  requireAnalysis?: boolean;
  /** A native caller has already inspected the schema through its exact published URL. */
  allowDirectDatabase?: boolean;
  phase?: <T>(name: string, work: () => T | Promise<T>) => Promise<T>;
  generate?: (
    files: readonly string[],
    configFile: string,
    env: NodeJS.ProcessEnv,
    workspace: string,
  ) => Promise<{ status: number; stdout: string; stderr: string }>;
};

function sha256(...parts: (string | Uint8Array)[]): string {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part).update('\0');
  return hash.digest('hex');
}

/** A canonical digest of the migrated schema, independent of the throwaway PostgreSQL server identity. */
export function schemaDumpDigest(dumps: Record<string, string>): string {
  const hash = createHash('sha256');
  for (const path of Object.keys(dumps).sort()) hash.update(path).update('\0').update(dumps[path]!).update('\0');
  return hash.digest('hex');
}

function reyloAnalysisIdentity(
  repository: string,
  workspace: string,
  sourceWorkspaces: readonly string[] = [workspace],
): string {
  const hash = createHash('sha256')
    .update(Bun.version)
    .update('\0')
    .update(Bun.revision)
    .update('\0')
    .update(process.versions.node ?? '')
    .update('\0');
  const inputs: readonly (readonly [string, string])[] = [
    ['package.json', join(repository, 'package.json')],
    ['bun.lock', join(repository, 'bun.lock')],
    ['scripts/typecheck.ts', join(repository, 'scripts/typecheck.ts')],
    ['scripts/compiler-database.ts', join(repository, 'scripts/compiler-database.ts')],
    ['services/kernel/package.json', join(workspace, 'package.json')],
    ['services/kernel/tsconfig.json', join(workspace, 'tsconfig.json')],
    ['services/kernel/scripts/reylo-cache.ts', fileURLToPath(import.meta.url)],
    ['services/kernel/scripts/reylo-project.ts', join(directory, 'scripts/reylo-project.ts')],
    ['typescript/package.json', join(repository, 'node_modules/typescript/package.json')],
    ['reylo/package.json', join(workspace, 'node_modules/reylo/package.json')],
    ['reylo/src/cli.js', join(workspace, 'node_modules/reylo/src/cli.js')],
    ['reylo/src/engine.js', join(workspace, 'node_modules/reylo/src/engine.js')],
    ['reylo/src/native.js', join(workspace, 'node_modules/reylo/src/native.js')],
  ];
  const engineOverride = process.env.REYLO_ENGINE_PATH;
  if (engineOverride) hash.update(engineOverride).update('\0').update(readFileSync(engineOverride)).update('\0');
  for (const [name, path] of inputs) {
    hash.update(name).update('\0').update(readFileSync(path)).update('\0');
  }
  const included = new Set([workspace, ...sourceWorkspaces].map((project) => resolve(project)));
  included.delete(directory);
  for (const project of [...included].sort()) {
    const relativeProject = relative(repository, project).split(sep).join('/');
    const projectInputs: readonly (readonly [string, string])[] = [
      ['package.json', join(project, 'package.json')],
      ['tsconfig.json', join(project, 'tsconfig.json')],
      ['node_modules/reylo/package.json', join(project, 'node_modules/reylo/package.json')],
      ['node_modules/reylo/src/cli.js', join(project, 'node_modules/reylo/src/cli.js')],
      ['node_modules/reylo/src/engine.js', join(project, 'node_modules/reylo/src/engine.js')],
      ['node_modules/reylo/src/native.js', join(project, 'node_modules/reylo/src/native.js')],
    ];
    for (const [name, path] of projectInputs)
      hash.update(`${relativeProject}/${name}`).update('\0').update(readFileSync(path)).update('\0');
  }
  return hash.digest('hex');
}

function stableDatabaseConfiguration(url: string, env: NodeJS.ProcessEnv): string {
  const database = new URL(url);
  return JSON.stringify({
    protocol: database.protocol,
    username: database.username,
    database: database.pathname,
    options: [...database.searchParams.entries()].sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0,
    ),
    pgOptions: env.PGOPTIONS ?? '',
    postgresImage: POSTGRES_IMAGE,
  });
}

class InvalidReyloAnalysisCache extends Error {}

function isInvalidCachePath(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR';
}

function cacheManifest(value: unknown): ReyloCacheManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new InvalidReyloAnalysisCache('Invalid Reylo analysis cache manifest');
  const record = value as { version?: unknown; files?: unknown };
  if (record.version !== 1 || !record.files || typeof record.files !== 'object' || Array.isArray(record.files))
    throw new InvalidReyloAnalysisCache('Invalid Reylo analysis cache manifest');
  const files = record.files as Record<string, unknown>;
  for (const [path, digest] of Object.entries(files))
    if (
      path.startsWith('/') ||
      path.includes('\\') ||
      !path.split('/').includes('src') ||
      path.split('/').at(-1) === 'src' ||
      path.split('/').some((part) => part === '' || part === '..' || part === '.') ||
      typeof digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(digest)
    )
      throw new InvalidReyloAnalysisCache('Invalid Reylo analysis cache manifest');
  return { version: 1, files: files as Record<string, string> };
}

type ReyloCacheSnapshot = {
  id: string;
  directory: string;
  manifest: ReyloCacheManifest;
  manifestText: string;
};

function readCacheSnapshot(base: string): ReyloCacheSnapshot | undefined {
  let snapshotId: string;
  try {
    snapshotId = readFileSync(join(base, 'current'), 'utf8').trim();
  } catch (error) {
    if (isInvalidCachePath(error)) return undefined;
    throw error;
  }
  if (!/^[a-f0-9]{64}$/.test(snapshotId)) return undefined;
  return readSnapshotDirectory(join(base, 'snapshots', snapshotId), snapshotId);
}

function readSnapshotDirectory(directory: string, snapshotId: string): ReyloCacheSnapshot | undefined {
  let manifestText: string;
  try {
    manifestText = readFileSync(join(directory, 'manifest.json'), 'utf8');
  } catch (error) {
    if (isInvalidCachePath(error)) return undefined;
    throw error;
  }
  let manifestValue: unknown;
  try {
    manifestValue = JSON.parse(manifestText);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
  try {
    return { id: snapshotId, directory, manifest: cacheManifest(manifestValue), manifestText };
  } catch (error) {
    if (error instanceof InvalidReyloAnalysisCache) return undefined;
    throw error;
  }
}

/** Readers copy as they verify. A competing publisher only needs to verify the existing tree. */
function verifySnapshot(snapshot: ReyloCacheSnapshot, privateRoot?: string): boolean {
  try {
    const hash = createHash('sha256');
    const destination = privateRoot === undefined ? undefined : join(privateRoot, 'reylo/.cache');
    copyCacheTree(join(snapshot.directory, 'reylo/.cache'), destination, hash, 'reylo/.cache');
    hash.update('manifest.json').update('\0').update(snapshot.manifestText).update('\0');
    if (hash.digest('hex') !== snapshot.id)
      throw new InvalidReyloAnalysisCache('Reylo analysis cache snapshot digest does not match its contents');
    return true;
  } catch (error) {
    if (!(error instanceof InvalidReyloAnalysisCache) && !isInvalidCachePath(error)) throw error;
    if (privateRoot !== undefined) rmSync(join(privateRoot, 'reylo/.cache'), { recursive: true, force: true });
    return false;
  }
}

function copyCacheTree(
  source: string,
  destination: string | undefined,
  hash: ReturnType<typeof createHash>,
  relativeRoot: string,
): void {
  if (destination !== undefined) mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true }).sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  )) {
    const from = resolve(source, entry.name);
    const to = destination === undefined ? undefined : resolve(destination, entry.name);
    const relativePath = `${relativeRoot}/${entry.name}`;
    if (entry.isSymbolicLink())
      throw new InvalidReyloAnalysisCache(`Reylo analysis cache contains a symbolic link: ${from}`);
    if (entry.isDirectory()) copyCacheTree(from, to, hash, relativePath);
    else if (entry.isFile()) {
      const contents = readFileSync(from);
      if (to !== undefined) writeFileSync(to, contents);
      hash.update(relativePath).update('\0').update(contents).update('\0');
    } else throw new InvalidReyloAnalysisCache(`Reylo analysis cache contains an unsupported file: ${from}`);
  }
}

function publishCacheSnapshot(base: string, project: string, manifest: string): void {
  const snapshots = join(base, 'snapshots');
  mkdirSync(snapshots, { recursive: true });
  const temporary = mkdtempSync(join(snapshots, '.snapshot-'));
  try {
    const hash = createHash('sha256');
    copyCacheTree(join(project, 'reylo/.cache'), join(temporary, 'reylo/.cache'), hash, 'reylo/.cache');
    writeFileSync(join(temporary, 'manifest.json'), manifest);
    hash.update('manifest.json').update('\0').update(manifest).update('\0');
    commitSnapshot(snapshots, temporary, hash.digest('hex'));
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function commitSnapshot(snapshots: string, temporary: string, digest: string): void {
  const base = dirname(snapshots);
  // The stable directory descriptor keeps this base locked after flock exits, through pointer swap and pruning.
  const descriptor = openSync(snapshots, 'r');
  try {
    const lock = Bun.spawnSync(['flock', '-x', '0'], {
      stdin: descriptor,
      stdout: 'ignore',
      stderr: 'pipe',
      timeout: 5_000,
    });
    if (!lock.success) throw new Error('Could not lock the Reylo snapshot directory for publication');
    const target = join(snapshots, digest);
    const present = existsSync(target);
    const resident = present ? readSnapshotDirectory(target, digest) : undefined;
    if (!resident || !verifySnapshot(resident)) {
      // Move a damaged tree intact. The normal sweep also handles an interrupted replacement.
      if (present) renameSync(target, join(snapshots, `damaged-${randomUUID()}`));
      renameSync(temporary, target);
    }
    const pointer = join(base, `.current-${randomUUID()}.tmp`);
    writeFileSync(pointer, `${digest}\n`);
    renameSync(pointer, join(base, 'current'));
    // Once `current` moves, the older snapshots of this base are unreferenced. A reader that still holds one finds it
    // invalid and analyses from scratch, as it would for any unreadable snapshot.
    for (const name of readdirSync(snapshots))
      if (name !== digest && !name.startsWith('.')) rmSync(join(snapshots, name), { recursive: true, force: true });
  } finally {
    closeSync(descriptor);
  }
}

async function generateReyloAnalysis(
  files: readonly string[],
  configFile: string,
  env: NodeJS.ProcessEnv,
  workspace: string,
): Promise<{ status: number; stdout: string; stderr: string }> {
  const child = Bun.spawn(reyloAnalysisCommand(files), {
    cwd: workspace,
    env: { ...env, REYLO_CONFIG: configFile },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [status, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { status, stdout, stderr };
}

/** The number of Reylo entries in a `reylo/.cache/queries` directory; a missing directory has none. */
function entryCount(queries: string): number {
  try {
    return readdirSync(queries).filter((file) => file.endsWith('.json')).length;
  } catch (error) {
    if (isInvalidCachePath(error)) return 0;
    throw error;
  }
}

/**
 * Build a private Reylo view for this run. The host cache is immutable and namespaced by the resulting schema dump;
 * Reylo's own statement entries then let a changed SQL file add only its new statement analysis.
 */
export async function prepareReyloAnalysisCache(
  env: NodeJS.ProcessEnv,
  dependencies: ReyloAnalysisDependencies = {},
): Promise<ReyloAnalysisPreparation> {
  const repository = resolve(dependencies.repository ?? resolve(directory, '../..'));
  const workspace = resolve(dependencies.workspace ?? directory);
  const sourceWorkspaces = [
    ...new Set([workspace, ...(dependencies.sourceWorkspaces ?? [])].map((project) => resolve(project))),
  ];
  const schemaWorkspace = resolve(dependencies.schemaWorkspace ?? workspace);
  const seedWorkspace = dependencies.seedWorkspace === undefined ? undefined : resolve(dependencies.seedWorkspace);
  const noCache = (): ReyloAnalysisPreparation => ({
    available: false,
    environment: env,
    analyzedFiles: 0,
    totalFiles: 0,
    writtenEntries: 0,
    dispose: () => {},
  });
  if (
    !env.DATABASE_URL ||
    (!env.KERNEL_DATABASE_CONTAINER && !dependencies.allowDirectDatabase) ||
    env.REYLO_CONFIG !== undefined ||
    sourceWorkspaces.some(
      (project) => existsSync(resolve(project, '.reylo.yaml')) || existsSync(resolve(project, '.reylo.yml')),
    )
  )
    return noCache();

  const phase = dependencies.phase ?? (async <T>(_name: string, work: () => T | Promise<T>) => await work());
  const dumps = await phase('schema', () =>
    (dependencies.schemaDumps ?? schemaDumps)(env.DATABASE_URL!, schemaWorkspace),
  );
  const schemaDigest = schemaDumpDigest(dumps);
  const cacheIdentity = dependencies.identity ?? reyloAnalysisIdentity;
  const databaseConfiguration = stableDatabaseConfiguration(env.DATABASE_URL, env);
  const identity = await phase('compiler-identity', () =>
    sha256(cacheIdentity(repository, workspace, sourceWorkspaces), databaseConfiguration),
  );
  const cacheRoot = dependencies.cacheRoot ?? typecheckCacheRoot(env);
  const namespace = `reylo-${basename(workspace)}`;
  const base = join(cacheRoot, namespace, identity, schemaDigest);
  const snapshot = readCacheSnapshot(base);
  let previous: ReyloCacheManifest = snapshot?.manifest ?? { version: 1, files: {} };

  const sourceFiles = sourceWorkspaces.flatMap((project) => {
    const projectPrefix = project === workspace ? '' : relative(repository, project).split(sep).join('/');
    const inputPrefix = relative(workspace, project).split(sep).join('/');
    return [...new Bun.Glob('src/**/*.sql').scanSync({ cwd: project })].sort().map((file) => ({
      key: projectPrefix ? `${projectPrefix}/${file}` : file,
      input: inputPrefix ? `${inputPrefix}/${file}` : file,
      path: resolve(project, file),
    }));
  });
  const hashes = await phase('sql-sources', () =>
    Object.fromEntries(sourceFiles.map(({ key, path }) => [key, sha256(readFileSync(path))])),
  );
  let changed = sourceFiles.filter(({ key }) => previous.files[key] !== hashes[key]);
  const runRoot = join(repository, '.temp/typecheck/reylo-runs');
  mkdirSync(runRoot, { recursive: true });
  const privateRoot = mkdtempSync(join(runRoot, `${basename(workspace)}-`));
  const configFile = join(privateRoot, '.reylo.yaml');
  let keep = false;
  try {
    let inherited = false;
    if (snapshot) {
      if (!(await phase('snapshot', () => verifySnapshot(snapshot, privateRoot)))) {
        previous = { version: 1, files: {} };
        changed = sourceFiles;
      }
    } else if (seedWorkspace) {
      const seedIdentity = sha256(cacheIdentity(repository, seedWorkspace, [seedWorkspace]), databaseConfiguration);
      const seedBase = join(cacheRoot, `reylo-${basename(seedWorkspace)}`, seedIdentity, schemaDigest);
      const seedSnapshot = readCacheSnapshot(seedBase);
      if (seedSnapshot && (await phase('seed-snapshot', () => verifySnapshot(seedSnapshot, privateRoot)))) {
        const prefix = relative(repository, seedWorkspace).split(sep).join('/');
        previous = {
          version: 1,
          files: Object.fromEntries(
            Object.entries(seedSnapshot.manifest.files).map(([path, digest]) => [`${prefix}/${path}`, digest]),
          ),
        };
        changed = sourceFiles.filter(({ key }) => previous.files[key] !== hashes[key]);
        inherited = true;
      }
    }
    const queries = join(privateRoot, 'reylo/.cache', 'queries');
    let written = 0;
    if (changed.length > 0) {
      writeFileSync(configFile, `direct_url: ${JSON.stringify(env.DATABASE_URL)}\n`);
      await phase('database-binding', () => rekeyEntries(queries, new URL(env.DATABASE_URL!)));
      const before = entryCount(queries);
      const generated = await phase('generate', () =>
        (dependencies.generate ?? generateReyloAnalysis)(
          changed.map(({ input }) => input),
          configFile,
          env,
          workspace,
        ),
      );
      if (generated.status !== 0) {
        if (dependencies.requireAnalysis)
          throw new Error(`Reylo generation exited (${generated.status})\n${generated.stdout}${generated.stderr}`);
        rmSync(privateRoot, { recursive: true, force: true });
        return noCache();
      }
      written = entryCount(queries) - before;
    }
    await phase('offline-binding', () => rekeyEntries(queries, null));
    writeFileSync(configFile, 'direct_url: ""\n');
    if (changed.length > 0 || inherited) {
      const manifest = JSON.stringify({ version: 1, files: hashes } satisfies ReyloCacheManifest) + '\n';
      mkdirSync(base, { recursive: true });
      await phase('publish', () => publishCacheSnapshot(base, privateRoot, manifest));
    }
    keep = true;
    return {
      available: true,
      environment: { ...env, REYLO_CONFIG: configFile },
      analyzedFiles: changed.length,
      totalFiles: sourceFiles.length,
      writtenEntries: written,
      dispose: () => rmSync(privateRoot, { recursive: true, force: true }),
    };
  } finally {
    if (!keep) rmSync(privateRoot, { recursive: true, force: true });
  }
}
