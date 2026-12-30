import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { typeboxAliases } from '../../vite-elysia-typebox.ts';

export const viteDepCacheReadyName = '_ready';
export const viteDepCacheLockName = '_lock';
export const viteDepCacheMetadataName = join('deps', '_metadata.json');
export const viteDepCacheSsrMetadataName = join('deps_ssr', '_metadata.json');
export const viteDepCacheMetadataFiles = [viteDepCacheMetadataName, viteDepCacheSsrMetadataName] as const;

export const webViteCalendarOptimizeDeps = ['react-day-picker', 'date-fns', '@date-fns/tz'] as const;

/** Full-route dependency scan defaults for builds. */
export const webViteClientOptimizeDeps = {
  noDiscovery: false,
  entries: ['src/routes/**/*.tsx', 'src/server.ts', 'src/session/routes.ts'],
  holdUntilCrawlEnd: true,
  include: [] as string[],
  exclude: [...webViteCalendarOptimizeDeps],
} as const;

/** Vite resolves the base CommonJS shim to the installed React hook in both graphs. */
export const webViteSelectorShimAliases = [
  { find: /^use-sync-external-store\/shim(?:\/index\.js)?$/, replacement: 'react' },
] as const;

const clientTypeboxIncludes = [
  'typebox',
  'typebox/compile',
  'typebox/schema',
  'typebox/system',
  'typebox/type',
  'typebox/value',
];

/** The scan cannot see TypeBox imports introduced by Elysia's live-module transform. */
export const webViteTestClientOptimizeDeps = {
  noDiscovery: false,
  entries: ['src/server.ts', 'src/session/routes.ts'],
  holdUntilCrawlEnd: false,
  include: ['@xyflow/react', ...clientTypeboxIncludes],
  exclude: [...webViteCalendarOptimizeDeps],
} as const;

// With discovery off, Vite must prebundle nested CommonJS dependencies before ESM consumers
// can import named exports such as Puck's FilterXSS and the distribution solver's Range.
const nestedCommonJsIncludes = [
  '@puckeditor/core > flat',
  '@puckeditor/core > object-hash',
  '@puckeditor/core > xss',
  '@rezics/distribution > semver',
  '@videojs/react > react-compiler-runtime',
] as const;

/**
 * Interactive servers keep dependency optimization explicit. Vite's cold scan follows the generated route tree's
 * dynamic imports, walking every reader and re-optimizing the browser while the first route is loading. These are
 * the installed dependencies the Web graph asks Vite to bundle; other ESM modules remain loadable on demand.
 */
export const webViteWalkClientOptimizeDeps = {
  noDiscovery: true,
  holdUntilCrawlEnd: false,
  entries: [] as string[],
  include: [
    '@base-ui/react/*',
    '@inlang/paraglide-js/urlpattern-polyfill',
    ...nestedCommonJsIncludes,
    '@tanstack/react-query',
    '@tanstack/react-router > @tanstack/react-store',
    '@tanstack/react-router-ssr-query',
    '@xyflow/react',
    'lucide-react',
    'openid-client',
    'react',
    'react-dom',
    'react-dom/client',
    'react/jsx-dev-runtime',
    'react/jsx-runtime',
    ...clientTypeboxIncludes,
    'valibot',
  ],
  exclude: [...webViteCalendarOptimizeDeps],
} as const;

export function webViteClientOptimizeDepsFor(
  env: NodeJS.ProcessEnv = process.env,
  command: 'build' | 'serve' = 'build',
) {
  return command === 'serve' || env.REZICS_WALK_STACK_SLOT ? webViteWalkClientOptimizeDeps : webViteClientOptimizeDeps;
}

export const webViteWorkerSsrOptimizeDeps = {
  noDiscovery: true,
  holdUntilCrawlEnd: true,
  entries: [] as string[],
  include: [
    'react',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/server',
    'react-dom/server.edge',
    // Worker export inspection imports the UI barrel before listen. Bundle its high-fan-out packages
    // once instead of transforming thousands of icon and primitive modules through the SSR runner.
    'lucide-react',
    '@base-ui/react/*',
    '@tanstack/react-router > @tanstack/react-store',
    '@inlang/paraglide-js/urlpattern-polyfill',
    // CommonJS packages a Worker graph walk reached raw. Nested parents are not resolvable from the app root.
    'satori/standalone',
    ...nestedCommonJsIncludes,
    '@xyflow/react',
    // TypeBox subpaths Elysia imports. Worker conditions omit `import`, so the optimizer and workerd otherwise
    // treat `typebox/type` as `elysia/dist/type/typebox/type`.
    ...typeboxAliases.map(({ find }) => find).sort(),
  ],
  exclude: [...webViteCalendarOptimizeDeps],
};

export const webViteWarmSsrEnvName = 'WEB_VITE_WARM_SSR';
export const webVitePreparedSsrHash = 'WEB_VITE_PREPARED_SSR_HASH';

const webViteWorkerSsrConditionNames = ['workerd', 'worker', 'module', 'browser'] as const;

/** Worker resolve conditions used when warming SSR optimizeDeps without Miniflare. */
export const webViteWorkerSsrResolve = {
  noExternal: true as const,
  conditions: [...webViteWorkerSsrConditionNames, 'development|production'],
};

/** Rolldown options matching Cloudflare's Worker optimizer so warmed files use the same builds. */
export const webViteWorkerSsrRolldownOptions = {
  platform: 'neutral' as const,
  resolve: {
    conditionNames: [...webViteWorkerSsrConditionNames, 'development'],
    extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json', '.cjs', '.cts', '.ctx'],
  },
  transform: { target: 'es2026' as const },
};

/** SSR environment that pre-bundles the pinned includes without loading worktree source. */
export const webViteWorkerSsrEnvironment = {
  consumer: 'server' as const,
  keepProcessEnv: true,
  resolve: webViteWorkerSsrResolve,
  optimizeDeps: {
    noDiscovery: webViteWorkerSsrOptimizeDeps.noDiscovery,
    holdUntilCrawlEnd: webViteWorkerSsrOptimizeDeps.holdUntilCrawlEnd,
    entries: [] as string[],
    include: [...webViteWorkerSsrOptimizeDeps.include],
    exclude: [...webViteWorkerSsrOptimizeDeps.exclude],
    rolldownOptions: webViteWorkerSsrRolldownOptions,
  },
};

/** Optimizer inputs that decide what is pre-bundled. Worktree paths and serve plugin lists are restamped later. */
export const webViteOptimizerIdentity = {
  client: webViteTestClientOptimizeDeps,
  walkClient: webViteWalkClientOptimizeDeps,
  selectorShimAliases: webViteSelectorShimAliases.map(({ find, replacement }) => ({
    find: find.source,
    replacement,
  })),
  ssr: {
    noDiscovery: webViteWorkerSsrOptimizeDeps.noDiscovery,
    holdUntilCrawlEnd: webViteWorkerSsrOptimizeDeps.holdUntilCrawlEnd,
    entries: webViteWorkerSsrOptimizeDeps.entries,
    include: webViteWorkerSsrOptimizeDeps.include,
    exclude: webViteWorkerSsrOptimizeDeps.exclude,
  },
} as const;

export type ViteDepCacheReady = {
  workspaceRoot: string;
  lockHash: string;
  builtAt: string;
};

export type PrepareViteDepCacheOptions = {
  workspaceRoot: string;
  appRoot: string;
  env?: NodeJS.ProcessEnv;
  cacheHome?: string;
  signal?: AbortSignal;
  lockBytes?: Uint8Array | string;
  patchBytes?: string;
  optimizer?: unknown;
  build?: (stagingDirectory: string, env: NodeJS.ProcessEnv) => Promise<void>;
  now?: () => Date;
  pollIntervalMs?: number;
  waitMs?: number;
};

export type ViteDepCache = {
  directory: string;
  workspaceRoot: string;
  lockHash: string;
  reused: boolean;
};

export type ViteDepCacheOptimizerHashes = {
  hash: string;
  lockfileHash: string;
  configHash: string;
};

export type ViteEnvironmentForDepHash = {
  config: {
    root: string;
    keepProcessEnv?: boolean;
    mode?: string;
    tsconfig?: unknown;
    resolve?: unknown;
    assetsInclude?: unknown;
    plugins?: Array<{ name: string }>;
    optimizeDeps?: {
      include?: string[];
      exclude?: string[];
      rolldownOptions?: Record<string, unknown> & { output?: Record<string, unknown> };
    };
    optimizeDepsPluginNames?: string[];
  };
};

export type ViteDepCacheAlignEnvironment = ViteEnvironmentForDepHash & {
  name?: string;
  depsOptimizer?: { init: () => Promise<unknown> };
};

const lockfileFormats: Array<{ path: string; checkPatchesDir: false | string; manager: string }> = [
  { path: 'node_modules/.pnpm/lock.yaml', checkPatchesDir: false, manager: 'pnpm' },
  { path: 'node_modules/.package-lock.json', checkPatchesDir: 'patches', manager: 'npm' },
  { path: 'node_modules/.yarn-state.yml', checkPatchesDir: false, manager: 'yarn' },
  { path: 'bun.lock', checkPatchesDir: 'patches', manager: 'bun' },
  { path: '.rush/temp/shrinkwrap-deps.json', checkPatchesDir: false, manager: 'pnpm' },
  { path: 'aube-lock.yaml', checkPatchesDir: false, manager: 'aube' },
  { path: 'nub.lock', checkPatchesDir: false, manager: 'nub' },
  { path: '.pnp.cjs', checkPatchesDir: '.yarn/patches', manager: 'yarn' },
  { path: '.pnp.js', checkPatchesDir: '.yarn/patches', manager: 'yarn' },
  { path: 'node_modules/.yarn-integrity', checkPatchesDir: 'patches', manager: 'yarn' },
  { path: 'bun.lockb', checkPatchesDir: 'patches', manager: 'bun' },
];

function cacheHome(env: NodeJS.ProcessEnv, override?: string): string {
  if (override) return resolve(override);
  if (env.XDG_CACHE_HOME) return resolve(env.XDG_CACHE_HOME);
  return join(homedir(), '.cache');
}

export function viteDepCacheRoot(env: NodeJS.ProcessEnv = process.env, home?: string): string {
  return join(cacheHome(env, home), 'rezics', 'web-vite-deps');
}

export function hashLockfile(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function viteHash(text: string): string {
  return createHash('sha256').update(text).digest('hex').substring(0, 8);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function tryStatSync(path: string): ReturnType<typeof statSync> | undefined {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
}

function lookupFile(dir: string, fileNames: readonly string[]): string | undefined {
  let current = dir;
  for (;;) {
    for (const fileName of fileNames) {
      const fullPath = join(current, fileName);
      if (tryStatSync(fullPath)?.isFile()) return fullPath;
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

/** Concatenated `patches/` file bytes so reuse follows content, not directory mtime. */
export function readPatchBytes(workspaceRoot: string): string {
  const directory = join(workspaceRoot, 'patches');
  const root = tryStatSync(directory);
  if (!root?.isDirectory()) return '';
  const parts: string[] = [];
  const walk = (current: string) => {
    const entries = readdirSync(current, { withFileTypes: true }).sort((left, right) =>
      left.name.localeCompare(right.name),
    );
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) parts.push(relative(directory, path).replaceAll('\\', '/'), readFileSync(path, 'utf8'));
    }
  };
  walk(directory);
  return parts.join('\0');
}

export function hashViteDepCacheIdentity(input: {
  lockBytes: Uint8Array | string;
  patchBytes?: string;
  optimizer?: unknown;
}): string {
  const lock = typeof input.lockBytes === 'string' ? input.lockBytes : Buffer.from(input.lockBytes).toString('utf8');
  return hashLockfile(
    `${lock}\0${input.patchBytes ?? ''}\0${JSON.stringify(input.optimizer ?? webViteOptimizerIdentity)}`,
  );
}

/** Same 8-character lockfile hash Vite uses, including the names and mtimes of installed patches. */
export function viteLockfileHash(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const formats = [...lockfileFormats].sort((_, { manager }) =>
    env.npm_config_user_agent?.startsWith(manager) ? 1 : -1,
  );
  const lockfilePath =
    lookupFile(
      root,
      formats.map((format) => format.path),
    ) ?? lookupFile(root, ['yarn.lock']);
  let content = lockfilePath ? readFileSync(lockfilePath, 'utf8') : '';
  if (lockfilePath) {
    const normalized = lockfilePath.replaceAll('\\', '/');
    const format = [...formats, { path: 'yarn.lock', checkPatchesDir: false as const, manager: 'yarn' }].find((entry) =>
      normalized.endsWith(entry.path),
    );
    if (format?.checkPatchesDir) {
      const baseDir = lockfilePath.slice(0, -format.path.length);
      const patches = join(baseDir, format.checkPatchesDir);
      if (tryStatSync(patches)?.isDirectory()) {
        for (const name of readdirSync(patches)) {
          if (!name.endsWith('.patch')) continue;
          const file = tryStatSync(join(patches, name));
          if (file?.isFile()) content += name + file.mtimeMs.toString();
        }
      }
    }
  }
  return viteHash(content);
}

/** The live server owns config invalidation. Only a cold or changed installation needs the warm child. */
export function preparedWorkerHash(directory: string, appRoot: string): string | undefined {
  const path = join(directory, viteDepCacheSsrMetadataName);
  try {
    const metadata = JSON.parse(readFileSync(path, 'utf8')) as Partial<ViteDepCacheOptimizerHashes> | null;
    if (typeof metadata?.hash === 'string' && metadata.lockfileHash === viteLockfileHash(appRoot)) return metadata.hash;
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/** Same config hash Vite compares at optimizer init, including root, plugins and resolve. */
export function viteEnvironmentConfigHash(environment: ViteEnvironmentForDepHash): string {
  const { config } = environment;
  const optimizeDeps = config.optimizeDeps ?? {};
  const rolldownOptions = optimizeDeps.rolldownOptions;
  return viteHash(
    JSON.stringify(
      {
        define: !config.keepProcessEnv ? process.env.NODE_ENV || config.mode : null,
        root: config.root,
        tsconfig: config.tsconfig,
        resolve: config.resolve,
        assetsInclude: config.assetsInclude,
        plugins: (config.plugins ?? []).map((plugin) => plugin.name),
        optimizeDeps: {
          include: optimizeDeps.include ? unique(optimizeDeps.include).sort() : undefined,
          exclude: optimizeDeps.exclude ? unique(optimizeDeps.exclude).sort() : undefined,
          rolldownOptions: {
            ...rolldownOptions,
            plugins: undefined,
            onLog: undefined,
            onwarn: undefined,
            checks: undefined,
            output: {
              ...rolldownOptions?.output,
              plugins: undefined,
            },
          },
        },
        optimizeDepsPluginNames: config.optimizeDepsPluginNames,
      },
      (_, value) => {
        if (typeof value === 'function' || value instanceof RegExp) return value.toString();
        return value;
      },
    ),
  );
}

export function viteEnvironmentDepHashes(
  environment: ViteEnvironmentForDepHash,
  env: NodeJS.ProcessEnv = process.env,
): ViteDepCacheOptimizerHashes {
  const lockfileHash = viteLockfileHash(environment.config.root, env);
  const configHash = viteEnvironmentConfigHash(environment);
  return {
    lockfileHash,
    configHash,
    hash: viteHash(lockfileHash + configHash),
  };
}

export function viteDepCacheOptimizeCommand(appRoot: string): string[] {
  return [join(appRoot, 'node_modules', '.bin', 'vite'), 'optimize', '--force'];
}

/** Node, not Bun: Cloudflare's config loader refuses `process.versions.bun`, matching the Vite CLI. */
export function viteDepCacheWarmCommand(appRoot: string): string[] {
  return ['node', join(appRoot, 'scripts', 'warm-vite-deps.ts')];
}

export function viteDepCacheMetadataFile(environmentName: string): string {
  return environmentName === 'client' ? viteDepCacheMetadataName : join(`deps_${environmentName}`, '_metadata.json');
}

function writeMetadataHashes(path: string, hashes: ViteDepCacheOptimizerHashes): void {
  const metadata = JSON.parse(readFileSync(path, 'utf8')) as ViteDepCacheOptimizerHashes;
  if (
    metadata.lockfileHash === hashes.lockfileHash &&
    metadata.configHash === hashes.configHash &&
    metadata.hash === hashes.hash
  )
    return;
  metadata.lockfileHash = hashes.lockfileHash;
  metadata.configHash = hashes.configHash;
  metadata.hash = hashes.hash;
  writeFileSync(path, `${JSON.stringify(metadata, null, 2)}\n`);
}

/** Rewrite Vite metadata lockfileHash in this process so a later optimizer skip uses the same hash. */
export function alignViteLockfileHashes(
  directory: string,
  appRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const lockfileHash = viteLockfileHash(appRoot, env);
  for (const relativePath of viteDepCacheMetadataFiles) {
    const path = join(directory, relativePath);
    if (!existsSync(path)) continue;
    const metadata = JSON.parse(readFileSync(path, 'utf8')) as { lockfileHash?: string };
    if (metadata.lockfileHash === lockfileHash) continue;
    metadata.lockfileHash = lockfileHash;
    writeFileSync(path, `${JSON.stringify(metadata, null, 2)}\n`);
  }
}

/**
 * Copy this Vite process's optimizer hashes onto published metadata before init reads it.
 * `vite optimize` and middleware-mode warm hash a different plugin list than `vite serve`,
 * so an isolated-network start would otherwise delete the cache and hang on DNS.
 */
export function alignViteDepCacheToOptimizer(
  directory: string,
  environmentName: string,
  hashes: ViteDepCacheOptimizerHashes,
): void {
  const path = join(directory, viteDepCacheMetadataFile(environmentName));
  if (!existsSync(path)) return;
  writeMetadataHashes(path, hashes);
}

export function alignViteDepCacheEnvironments(
  directory: string,
  environments: Record<string, ViteDepCacheAlignEnvironment | undefined>,
): void {
  for (const [name, environment] of Object.entries(environments)) {
    if (!environment?.config) continue;
    alignViteDepCacheToOptimizer(directory, environment.name ?? name, viteEnvironmentDepHashes(environment));
  }
}

/**
 * Restamp hashes now and again immediately before `depsOptimizer.init`.
 * Cloudflare may call init during `configureServer`, which is before Vite's post-hooks.
 */
export function bindViteDepCacheAlign(
  directory: string,
  environments: Record<string, ViteDepCacheAlignEnvironment | undefined>,
): () => void {
  alignViteDepCacheEnvironments(directory, environments);
  for (const [name, environment] of Object.entries(environments)) {
    const optimizer = environment?.depsOptimizer;
    if (!optimizer) continue;
    const originalInit = optimizer.init.bind(optimizer);
    optimizer.init = async () => {
      alignViteDepCacheEnvironments(directory, { [name]: environment });
      return originalInit();
    };
  }
  return () => alignViteDepCacheEnvironments(directory, environments);
}

/** Copy published dependency output into a run-private directory the Vite process may restamp. */
export function materializeViteDepCache(published: ViteDepCache, runDirectory: string, workspaceRoot: string): string {
  rmSync(runDirectory, { recursive: true, force: true });
  mkdirSync(dirname(runDirectory), { recursive: true, mode: 0o700 });
  cpSync(published.directory, runDirectory, { recursive: true });
  const runWorkspaceRoot = realpathSync(workspaceRoot);
  for (const metadataFile of viteDepCacheMetadataFiles) {
    const runMetadata = join(runDirectory, metadataFile);
    if (!existsSync(runMetadata)) continue;
    const publishedDeps = dirname(join(published.directory, metadataFile));
    const runDeps = dirname(runMetadata);
    const metadata = JSON.parse(readFileSync(runMetadata, 'utf8')) as {
      optimized?: Record<string, { src?: string }>;
    };
    // Vite stores src and file relative to the metadata directory. The emitted files move with the cache,
    // while sources live in the consuming checkout or in an external dependency store.
    for (const dependency of Object.values(metadata.optimized ?? {})) {
      if (!dependency.src) continue;
      const buildSource = resolve(publishedDeps, dependency.src);
      const workspacePath = relative(published.workspaceRoot, buildSource);
      const source =
        workspacePath === '..' || workspacePath.startsWith(`..${sep}`) || isAbsolute(workspacePath)
          ? buildSource
          : resolve(runWorkspaceRoot, workspacePath);
      dependency.src = relative(runDeps, source).replaceAll(sep, '/');
    }
    writeFileSync(runMetadata, `${JSON.stringify(metadata, null, 2)}\n`);
  }
  return runDirectory;
}
