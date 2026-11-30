import { viteNonceMarker } from './src/security/headers.ts';
import { testWorkerBindingsEnvName } from './src/test-runtime-binding-config.ts';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import { devResponseCompression } from './scripts/dev-response-compression.ts';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { createWorkerPersistence } from '../../scripts/worker-persistence.ts';
import { bundledWebStartupPlugin, catalogueWebOutputEnv, releaseWebOutput } from './scripts/bundled-web-startup.ts';
import { ensureMessagesReady } from './scripts/messages-ready.ts';
import { omitLoadedModulePreloads } from './scripts/preload-static-imports.ts';
import { devIconImports } from './scripts/dev-icons.ts';
import { devPrimitiveImports } from './scripts/dev-primitive-imports.ts';
import { supervisedWebRestart, webDevRestartEnv } from './scripts/web-dev-restart.ts';
import { messageImports } from './scripts/message-imports.ts';
import { generatedMessageSourceMaps } from './scripts/generated-message-source-maps.ts';
import {
  catalogueLocaleModules,
  appMessagePlugin,
  catalogueParaglideImports,
  catalogueParaglideRuntime,
  paraglideViteOptions,
} from './scripts/paraglide-vite.ts';
import { clientModuleSelectorEsm, clientPackageConditions } from './scripts/client-module-esm.ts';
import { traceWebVitePlugins, webStartupLog, webStartupMode, webStartupTraceId } from './scripts/web-startup.ts';
import { logWebStartupMemory, webStartupMemoryAdmitted } from './tests/native/native-memory.ts';
import {
  alignViteLockfileHashes,
  bindViteDepCacheAlign,
  elysiaTypeboxLiveModuleCode,
  webViteClientShimAliases,
  webViteClientOptimizeDepsFor,
  webViteTestClientOptimizeDeps,
  webViteTypeboxWorkerGraph,
  webViteWarmSsrEnvName,
  webViteWorkerSsrEnvironment,
  webViteWorkerSsrOptimizeDeps,
  type ViteDepCacheAlignEnvironment,
  type ViteWorkerResolveAlias,
} from './tests/support/vite-dep-cache.ts';
import { elysiaWorkerdTypebox } from './vite-elysia-typebox.ts';

const configuredInspectorPort = process.env.WORKER_INSPECTOR_PORT;
const nativeWebHost = process.env.NATIVE_WEB_TEST_HOST;
const nativeWebCertificate = process.env.NATIVE_WEB_TEST_TLS_CERT;
const nativeWebKey = process.env.NATIVE_WEB_TEST_TLS_KEY;
const nativeWebTls = Boolean(nativeWebHost || nativeWebCertificate || nativeWebKey);
if (nativeWebTls && (nativeWebHost !== 'web.native.rezics.com' || !nativeWebCertificate || !nativeWebKey))
  throw new Error('Native web TLS requires the reserved host and its test certificate');
const appRoot = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(appRoot, '../..');
const testRuntimeBindings = fileURLToPath(new URL('./src/test-runtime-bindings.ts', import.meta.url));
const workerSsrOptimizeDeps = webViteWorkerSsrOptimizeDeps;

function bunInstallRoot(resolved: string): string | undefined {
  const marker = `${sep}node_modules${sep}.bun${sep}`;
  const index = resolved.indexOf(marker);
  if (index === -1) return undefined;
  return resolved.slice(0, index + `${sep}node_modules`.length);
}

function isWithinRoot(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

function packageRootOf(resolved: string, name: string): string {
  const needle = `${sep}node_modules${sep}${name.replaceAll('/', sep)}`;
  const index = resolved.lastIndexOf(needle);
  if (index !== -1) return resolved.slice(0, index + needle.length);
  let current = resolved;
  for (;;) {
    try {
      const listed = JSON.parse(readFileSync(join(current, 'package.json'), 'utf8')) as { name?: string };
      if (listed.name === name) return current;
    } catch {
      // Walk toward the filesystem root until the named package directory is found.
    }
    const parent = dirname(current);
    if (parent === current) return dirname(resolved);
    current = parent;
  }
}

function resolveInstalledPackage(name: string, fromFile: string): string | undefined {
  const require = createRequire(fromFile);
  for (const specifier of [name, `${name}/package.json`]) {
    try {
      return realpathSync(require.resolve(specifier));
    } catch {
      // Package exports may hide the specifier.
    }
  }
  for (const directory of require.resolve.paths(name) ?? []) {
    try {
      return realpathSync(join(directory, name));
    } catch {
      // This lookup path does not contain the package.
    }
  }
}

function minimizeFsRoots(roots: Iterable<string>): string[] {
  const unique = [...new Set(roots)].sort((left, right) => left.length - right.length || left.localeCompare(right));
  const kept: string[] = [];
  for (const root of unique) {
    if (kept.some((parent) => isWithinRoot(parent, root))) continue;
    kept.push(root);
  }
  return kept;
}

function installedPackageNames(): string[] {
  const manifest = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  return [
    ...new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {}),
      '@tanstack/react-start',
      'vite',
      'react',
      'react-dom',
    ]),
  ];
}

/** Smallest directories that cover the packages Vite's client and Worker actually resolve. */
function resolvedInstallRoots(): string[] {
  const roots = new Set<string>();
  const admit = (root: string) => {
    if (!isWithinRoot(workspaceRoot, root)) roots.add(root);
  };
  for (const from of [appRoot, workspaceRoot]) {
    try {
      admit(realpathSync(join(from, 'node_modules')));
    } catch {
      // A missing optional install directory must not block config load.
    }
    const fromFile = join(from, 'package.json');
    for (const name of installedPackageNames()) {
      const resolved = resolveInstalledPackage(name, fromFile);
      if (!resolved) continue;
      admit(bunInstallRoot(resolved) ?? packageRootOf(resolved, name));
    }
  }
  return minimizeFsRoots(roots);
}

const dependencyRoots = resolvedInstallRoots();

/**
 * Generated paraglide/runtime.js imports `@inlang/paraglide-js/urlpattern-polyfill`, which re-exports
 * `urlpattern-polyfill`. Workerd export-type inspection resolves with workerd/worker/module/browser,
 * not `import`/`require`. That package's exports then miss and Node `main` loads CJS `index.cjs`.
 * `runInRunnerObject` has no `module`, so evaluating that CJS throws `module is not defined`.
 * Adding `import` to those conditions hung Rolldown before Copies printed ready.
 *
 * Host-b evidence: Worker discovery printed `(ssr) [optimizer] scanning dependencies...` and then
 * nothing for 150s. Empty include plus `noDiscovery` printed no Vite line at all. The composition
 * that reaches ready is Web's host-local optimizeDeps cache plus Worker `noDiscovery` with an
 * explicit React/TanStack/paraglide include. Every CommonJS package the Worker graph reaches must be listed here or
 * replaced at load, since a served CommonJS module fails Worker inspection with `require is not defined`. A graph walk
 * found `react-dom/server` (app source imports it; under the Worker conditions it resolves to `server.edge.js`),
 * `satori/standalone`, and Puck's `flat` and `object-hash`, which are nested under `@puckeditor/core` because they are
 * not resolvable from the app root. TipTap imports the `use-sync-external-store` shim files by path, so the selector
 * plugin replaces them at load. That plugin must run before the denied-dependency loader, which returns raw contents.
 * Calendar packages stay excluded.
 */
const webRequire = createRequire(import.meta.url);
const viteEntry = realpathSync(webRequire.resolve('vite'));
const viteRoot = packageRootOf(viteEntry, 'vite');
const vitePackage = JSON.parse(readFileSync(join(viteRoot, 'package.json'), 'utf8')) as {
  name?: string;
  version?: string;
};
const viteIdentity = `${vitePackage.name ?? 'vite'}@${vitePackage.version ?? 'unknown'}`;
const paraglideRequire = createRequire(webRequire.resolve('@inlang/paraglide-js'));
const urlpatternPolyfillCjs = paraglideRequire.resolve('urlpattern-polyfill');
const urlpatternPolyfillDir = dirname(urlpatternPolyfillCjs);
const urlpatternPolyfillEsm = join(urlpatternPolyfillDir, 'index.js');
const urlpatternPolyfillDistEsm = join(urlpatternPolyfillDir, 'dist/urlpattern.js');
const urlpatternPolyfillAlias = { find: 'urlpattern-polyfill', replacement: urlpatternPolyfillEsm } as const;
const workerResolveAliases: ViteWorkerResolveAlias[] = [urlpatternPolyfillAlias, ...webViteTypeboxWorkerGraph.aliases];
const urlpatternPolyfillId = /urlpattern-polyfill/;
const typeboxBareSpecifierId = /^typebox(?:\/|$)/;
const workerSelectorImport = 'use-sync-external-store/shim/with-selector';
const workerSelectorShimPath = join(appRoot, 'src/kernel/use-sync-external-store-with-selector.ts');
const typeboxAliasByFind = new Map(webViteTypeboxWorkerGraph.aliases.map((alias) => [alias.find, alias.replacement]));

function filePathOf(id: string): string {
  return (id.split('?')[0] ?? id).replace(/\\/g, '/');
}

function urlpatternPolyfillReplacement(id: string): string | undefined {
  const path = filePathOf(id);
  // Paraglide's dist/urlpattern-polyfill/index.js is a wrapper whose own module path must be preserved.
  if (
    id === 'urlpattern-polyfill' ||
    path === urlpatternPolyfillCjs.replace(/\\/g, '/') ||
    path === urlpatternPolyfillEsm.replace(/\\/g, '/') ||
    path.endsWith('/node_modules/urlpattern-polyfill/index.cjs') ||
    path.endsWith('/node_modules/urlpattern-polyfill/index.js')
  ) {
    return urlpatternPolyfillEsm;
  }
  if (
    id === 'urlpattern-polyfill/urlpattern' ||
    path.endsWith('/node_modules/urlpattern-polyfill/dist/urlpattern.cjs') ||
    path.endsWith('/node_modules/urlpattern-polyfill/dist/urlpattern.js')
  ) {
    return urlpatternPolyfillDistEsm;
  }
  return undefined;
}

function pinWorkerResolveAliases(resolveConfig: { alias?: unknown }): void {
  const finds = new Set(workerResolveAliases.map((entry) => entry.find));
  const alias = resolveConfig.alias;
  if (Array.isArray(alias)) {
    const next = alias.filter(
      (entry) => !(entry && typeof entry === 'object' && 'find' in entry && finds.has(String(entry.find))),
    );
    next.unshift(...workerResolveAliases);
    alias.length = 0;
    alias.push(...next);
    return;
  }
  if (alias && typeof alias === 'object') {
    const record = alias as Record<string, string>;
    for (const entry of workerResolveAliases) record[entry.find] = entry.replacement;
    return;
  }
  resolveConfig.alias = [...workerResolveAliases];
}

function looksLikeCjs(id: string, code: string): boolean {
  const path = filePathOf(id);
  if (path.endsWith('.mjs') || path.endsWith('.mts')) return false;
  if (path.endsWith('.cjs') || path.endsWith('.cts')) return true;
  if (/\b(?:import\s|export\s)/.test(code)) return false;
  return /\bmodule\.exports\b/.test(code) || /\bexports\.\w+\s*=/.test(code);
}

function workerCjsShim(code: string): string {
  return `const module = { exports: {} }; let exports = module.exports;\n${code}\nexport default module.exports;\n`;
}

function pinWorkerSsrOptimizeDeps(environment?: { optimizeDeps?: Record<string, unknown> }): void {
  if (!environment) return;
  environment.optimizeDeps = {
    ...environment.optimizeDeps,
    ...workerSsrOptimizeDeps,
    include: [...workerSsrOptimizeDeps.include],
    exclude: [...workerSsrOptimizeDeps.exclude],
    entries: [],
  };
}

export function shouldUseStandaloneLocalizationGenerator(env: NodeJS.ProcessEnv = process.env): boolean {
  // Normal serve uses Paraglide's content-validated Vite cache; only custom test compilers need the standalone runner.
  return env.REZICS_TEST_RUNTIME === '1' && Boolean(env.REZICS_PARAGLIDE_COMPILER_MODULE);
}

let inspectorPort: number | false = false;
if (configuredInspectorPort !== undefined) {
  const parsedInspectorPort = Number(configuredInspectorPort);
  if (
    !/^\d+$/.test(configuredInspectorPort) ||
    !Number.isInteger(parsedInspectorPort) ||
    parsedInspectorPort < 1 ||
    parsedInspectorPort > 65535
  ) {
    throw new Error(
      `WORKER_INSPECTOR_PORT must be an integer from 1 to 65535; received ${JSON.stringify(configuredInspectorPort)}`,
    );
  }
  inspectorPort = parsedInspectorPort;
}

/** The Cloudflare plugin denies every dependency of cloudflare.config.ts to browser file serving. The site Worker
 * imports one of those dependencies as `/src/...` module ids, which are not the absolute deny paths, so the
 * Worker load has to map those ids back onto the denied files. The browser environment keeps the deny list. */
function workerDeniedDependencies(): Plugin {
  let denied = new Set<string>();
  const deniedFile = (id: string): string | undefined => {
    const file = id.split('?', 1)[0]!;
    const candidates = [
      file,
      isAbsolute(file) ? file : resolve(appRoot, file.replace(/^\//, '')),
      file.startsWith('/src/') ? join(appRoot, file.slice(1)) : undefined,
    ];
    for (const candidate of candidates) {
      if (!candidate) continue;
      if (denied.has(candidate)) return candidate;
      try {
        const real = realpathSync(candidate);
        if (denied.has(real)) return real;
      } catch {
        // The id is not a readable path; try the next candidate.
      }
    }
    return undefined;
  };
  return {
    name: 'worker-denied-dependencies',
    apply: 'serve',
    enforce: 'pre',
    configResolved(resolved) {
      denied = new Set();
      for (const entry of resolved.server.fs.deny) {
        denied.add(entry);
        denied.add(isAbsolute(entry) ? entry : resolve(appRoot, entry));
      }
    },
    load(id) {
      if (this.environment?.name === 'client') return null;
      const file = deniedFile(id);
      if (!file) return null;
      this.addWatchFile(file);
      return readFileSync(file, 'utf8');
    },
  };
}

function webStartupEvidencePlugin(): Plugin {
  const memory = process.env[webStartupMemoryAdmitted] === '1';
  const startedAt = performance.now();
  const modules = new Map<string, number>();
  return {
    name: 'web-startup-evidence',
    enforce: 'post',
    configResolved(config) {
      const workerIncludes = config.environments?.ssr?.optimizeDeps?.include?.length ?? 0;
      webStartupLog('config-resolved', {
        command: config.command,
        runtime: `${process.release.name}@${process.version}`,
        executable: basename(process.execPath),
        vite: viteIdentity,
        viteEntry: relative(viteRoot, viteEntry),
        clientHold: config.optimizeDeps.holdUntilCrawlEnd ? 'enabled' : 'disabled',
        clientEntries: config.optimizeDeps.entries?.length ?? 0,
        workerIncludes,
      });
      webStartupLog('server-initialization-start', { stage: 'optimizer-and-listen' });
    },
    transform(_code, id) {
      if (!memory && !webStartupTraceId()) return;
      const environment = this.environment.name;
      const count = (modules.get(environment) ?? 0) + 1;
      modules.set(environment, count);
      if (count % 250 !== 0) return;
      webStartupLog('module-graph', {
        environment,
        modules: count,
        elapsedMs: Math.round(performance.now() - startedAt),
        rssMiB: Math.round(process.memoryUsage().rss / 1024 / 1024),
        heapMiB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        module: relative(appRoot, filePathOf(id)),
      });
      if (memory && environment === 'ssr' && (count === 5000 || count === 6250))
        logWebStartupMemory(`ssr-${count}`, 'vite');
      if (memory && environment === 'client' && (count === 2500 || count === 3750))
        logWebStartupMemory(`client-${count}`, 'vite');
    },
    configureServer(server) {
      webStartupLog('server-initialization-configured', { stage: 'listen-next' });
      server.httpServer?.once('listening', () => {
        if (memory) logWebStartupMemory('vite-listen', 'vite');
        const address = server.httpServer?.address();
        webStartupLog('listen', {
          outcome: 'ready',
          host: typeof address === 'object' && address ? address.address : 'pipe',
          port: typeof address === 'object' && address ? address.port : 'unknown',
        });
      });
      server.httpServer?.once('close', () => webStartupLog('listen', { outcome: 'closed' }));
    },
  };
}

export default defineConfig((context) => {
  const viteCacheDir = process.env.WEB_VITE_CACHE_DIR;
  if (viteCacheDir) alignViteLockfileHashes(viteCacheDir, appRoot);
  if (process.env[webViteWarmSsrEnvName] === '1') {
    return {
      ...(viteCacheDir ? { cacheDir: viteCacheDir } : {}),
      ssr: { target: 'webworker', noExternal: true },
      environments: {
        ssr: {
          ...webViteWorkerSsrEnvironment,
          resolve: { ...webViteWorkerSsrEnvironment.resolve, alias: [...workerResolveAliases] },
        },
      },
      resolve: { alias: [...workerResolveAliases] },
      optimizeDeps: { noDiscovery: true, include: [] },
    };
  }
  const persistence = createWorkerPersistence('web', context, appRoot);
  const testRuntime = process.env.REZICS_TEST_RUNTIME === '1';
  const output = process.env.NATIVE_WEB_PREVIEW_ROOT;
  const catalogueOutput = output && output === process.env[catalogueWebOutputEnv];
  const releaseOutput = output && output === releaseWebOutput(process.env);
  const previewRoot =
    catalogueOutput || (testRuntime && process.env.NATIVE_WEB_BUNDLED_CLIENT === '1') ? output : undefined;
  const previewEnv = previewRoot && (catalogueOutput || releaseOutput) ? { envDir: previewRoot } : {};
  const compactMessages =
    !testRuntime && (catalogueOutput || context.command === 'serve') && process.env[catalogueLocaleModules] === '1';
  const managedServe =
    context.command === 'serve' && !context.isPreview && !testRuntime && process.env.REZICS_ASPIRE_MANAGED === '1';
  const paraglide = paraglideViteOptions(compactMessages);
  const workerPlugin = cloudflare({
    viteEnvironment: { name: 'ssr' },
    inspectorPort,
    remoteBindings: false,
    ...(persistence.directory ? { persistState: { path: persistence.directory } } : {}),
  });
  if (previewRoot && context.isPreview) {
    // Preview loads the emitted Worker manifest and assets into local workerd.
    // The release fixture supplies its bindings through the process environment; use its private env directory.
    return {
      root: previewRoot,
      ...previewEnv,
      preview: {
        allowedHosts: process.env.WEB_DEV_ALLOW_ANY_HOST === '1' ? true : [],
        ...(nativeWebTls ? { https: { cert: nativeWebCertificate!, key: nativeWebKey! } } : {}),
      },
      plugins: [bundledWebStartupPlugin(), ...workerPlugin, persistence.cleanupPlugin],
    };
  }
  const testWorkerBindings = process.env[testWorkerBindingsEnvName] ?? '{}';
  const walkCacheDir = process.env.REZICS_WALK_STACK_SLOT
    ? resolve(workspaceRoot, '.temp/web-vite', process.env.REZICS_WALK_STACK_SLOT)
    : undefined;
  const selectedCacheDir = viteCacheDir ?? walkCacheDir;
  const clientOptimizeDeps = testRuntime
    ? webViteTestClientOptimizeDeps
    : webViteClientOptimizeDepsFor(process.env, context.command);
  const optimizer = testRuntime ? 'test-bounded' : clientOptimizeDeps.entries.length > 0 ? 'route-scan' : 'on-demand';
  webStartupLog('config-selected', {
    command: context.command,
    mode: webStartupMode(context.mode),
    runtime: `${process.release.name}@${process.version}`,
    executable: basename(process.execPath),
    vite: viteIdentity,
    optimizer,
    clientHold: clientOptimizeDeps.holdUntilCrawlEnd ? 'enabled' : 'disabled',
    workerOptimizer: 'pinned-include-no-discovery',
    paraglide: testRuntime ? 'prepared-only' : paraglide.outputStructure,
    cloudflareLocal: process.env.CLOUDFLARE_VITE_FORCE_LOCAL === 'true' ? 'enabled' : 'unset',
    trace: webStartupTraceId() ? 'enabled' : 'disabled',
  });
  return {
    ...(selectedCacheDir ? { cacheDir: selectedCacheDir } : {}),
    ...(previewRoot ? { root: previewRoot, cacheDir: join(previewRoot, '.vite') } : {}),
    ...previewEnv,
    ...(managedServe ? { experimental: { bundledDev: true } } : {}),
    server: {
      // The native stack binds 127.0.0.1 in an isolated network; publication tests prove a foreign Host never reaches page URLs.
      allowedHosts: process.env.WEB_DEV_ALLOW_ANY_HOST === '1' ? true : [],
      ...(nativeWebTls ? { https: { cert: nativeWebCertificate!, key: nativeWebKey! } } : {}),
      // Allow the resolved install roots of packages the client and Worker actually load, including shared stores.
      fs: {
        allow: [workspaceRoot, ...dependencyRoots, ...(selectedCacheDir ? [resolve(selectedCacheDir)] : [])],
      },
    },
    html: { cspNonce: viteNonceMarker },
    resolve: {
      alias: [
        ...workerResolveAliases,
        // Vite resolves bare aliases from the shared config in both the browser and the Worker.
        ...webViteClientShimAliases,
        ...(managedServe || (context.command === 'build' && !testRuntime)
          ? [{ find: '#development-kernel-transport', replacement: join(appRoot, 'src/kernel/native-transport.ts') }]
          : []),
      ],
      dedupe: ['react', 'react-dom', '@tanstack/react-query'],
    },
    // Fonts must stay on the site origin; the page policy does not allow data: fonts.
    build: { assetsInlineLimit: 0, ...(previewRoot ? { sourcemap: false, reportCompressedSize: false } : {}) },
    environments: {
      client: {
        build: {
          rolldownOptions: {
            preserveEntrySignatures: false,
            output: {
              ...(managedServe || context.command === 'build'
                ? {
                    // The generated route tree statically imports every route record. Keep its dependencies
                    // together; components and loaders keep their independent lazy entries.
                    strictExecutionOrder: true,
                    codeSplitting: {
                      // Bundled dev requires shared chunks for incremental updates.
                      ...(context.command === 'build'
                        ? {
                            experimentalInlineCommonChunks: {
                              maxSize: 32_000,
                              exclude: (id: string) =>
                                !id.includes('/src/paraglide/messages/') &&
                                !id.includes('/lucide-react/dist/esm/icons/') &&
                                !/\/@base-ui\/(?:utils\/clamp|react\/(?:utils\/resolveAriaLabelledBy|internals\/serializeValue))\.mjs$/.test(
                                  id,
                                ),
                            },
                          }
                        : {}),
                      groups: [{ name: 'route-tree', test: /\/src\/routeTree\.gen\.ts$/, maxSize: 2_200_000 }],
                    },
                  }
                : {}),
              // Cloudflare redirects non-canonical asset paths, including chunks named after the @handle routes.
              sanitizeFileName: (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_'),
            },
          },
        },
      },
    },
    optimizeDeps: {
      // Keep client optimization bounded: Vite's cold scanner follows generated route chunks and walks every reader,
      // swapping dependency hashes while the first page is loading. Known optimizer dependencies are explicit;
      // unoptimized ESM modules remain available when a later route is visited.
      ...clientOptimizeDeps,
      entries: [...clientOptimizeDeps.entries],
      include: [...clientOptimizeDeps.include],
      exclude: [...clientOptimizeDeps.exclude],
    },
    ssr: {
      optimizeDeps: {
        ...workerSsrOptimizeDeps,
        include: [...workerSsrOptimizeDeps.include],
        exclude: [...workerSsrOptimizeDeps.exclude],
      },
    },
    plugins: traceWebVitePlugins([
      ...(managedServe ? [clientPackageConditions()] : []),
      ...(process.env[webDevRestartEnv] === '1' ? [supervisedWebRestart()] : []),
      ...(viteCacheDir
        ? [
            {
              name: 'web-vite-dep-cache-align',
              enforce: 'pre' as const,
              configureServer(server: { environments: Record<string, ViteDepCacheAlignEnvironment | undefined> }) {
                return bindViteDepCacheAlign(viteCacheDir, server.environments);
              },
            },
          ]
        : []),
      omitLoadedModulePreloads(),
      {
        name: 'urlpattern-polyfill-esm',
        enforce: 'pre',
        resolveId: {
          filter: { id: urlpatternPolyfillId },
          handler(id) {
            return urlpatternPolyfillReplacement(id);
          },
        },
        load: {
          filter: { id: urlpatternPolyfillId },
          handler(id) {
            const replacement = urlpatternPolyfillReplacement(id);
            if (!replacement) return;
            if (filePathOf(id) === replacement.replace(/\\/g, '/')) return;
            return readFileSync(replacement, 'utf8');
          },
        },
      },
      {
        // Workerd's runner eval has no `module`. CJS that still reaches this environment is named
        // here so the executing file is in the Vite log, then wrapped so inspection can finish.
        name: 'worker-cjs-eval-shim',
        apply: 'serve',
        applyToEnvironment(environment) {
          return environment.name !== 'client';
        },
        transform: {
          filter: { code: /\bmodule\.exports\b|\bexports\.\w+\s*=/ },
          handler(code, id) {
            if (!looksLikeCjs(id, code)) return;
            console.error(`[worker-cjs] ${id}`);
            return { code: workerCjsShim(code), map: null };
          },
        },
      },
      ...(testRuntime && !previewRoot
        ? [
            {
              name: 'rezics-test-env-bindings',
              enforce: 'pre' as const,
              applyToEnvironment(environment: { name: string }) {
                return environment.name === 'ssr';
              },
              transform(code: string, id: string) {
                if (filePathOf(id) === filePathOf(testRuntimeBindings)) {
                  return {
                    code: code.replace(
                      'declare const __REZICS_TEST_WORKER_BINDINGS__: Record<string, string>;',
                      `const __REZICS_TEST_WORKER_BINDINGS__: Record<string, string> = ${testWorkerBindings};`,
                    ),
                    map: null,
                  };
                }
                if (id.includes('test-runtime-bindings')) return;
                if (!code.includes("from 'cloudflare:workers'")) return;
                return {
                  code: code.replaceAll("from 'cloudflare:workers'", `from ${JSON.stringify(testRuntimeBindings)}`),
                  map: null,
                };
              },
            },
          ]
        : []),
      {
        name: 'bundled-client-whitespace',
        apply: 'serve',
        applyToEnvironment: ({ name, config }) => name === 'client' && config.experimental.bundledDev === true,
        outputOptions(output) {
          // Keep identifiers and expressions available to React Refresh and the generated source maps.
          return {
            ...output,
            minify: { compress: false, mangle: false, codegen: { removeWhitespace: true, legalComments: 'inline' } },
          };
        },
      } satisfies Plugin,
      {
        name: 'generate-localization',
        async config(_config, { command }) {
          // A normal serve is compiled by Paraglide's Vite plugin below. Keep the standalone runner for test seams.
          if (command !== 'serve' || !shouldUseStandaloneLocalizationGenerator()) return;
          const traceId = webStartupTraceId();
          const code = await ensureMessagesReady(appRoot, process.env, traceId ? { traceId } : {});
          if (code !== 0) throw new Error(`Paraglide generation exited ${code} before Vite started`);
        },
      },
      // Finite checks and catalogue walks prepare messages before starting the Worker.
      ...(managedServe
        ? [
            devIconImports(),
            devPrimitiveImports(),
            {
              name: 'dev-document-stylesheet',
              applyToEnvironment: (environment) => environment.name === 'client',
              transform(css, id) {
                if (id !== join(appRoot, 'src/styles.css')) return;
                // Start's route stylesheet and Vite's hot-update module can both refer to the compiled asset.
                const digest = createHash('sha256').update(css).digest('hex').slice(0, 20);
                const fileName = `assets/document-${digest}.css`;
                this.emitFile({ type: 'asset', fileName, source: css });
                return { code: `@import url("/${fileName}");`, map: { mappings: '' } };
              },
            } satisfies Plugin,
            {
              name: 'dev-response-compression',
              configureServer(server) {
                server.middlewares.use(
                  devResponseCompression((path) => server.environments.client.bundledDev?.memoryFiles.get(path)),
                );
              },
            } satisfies Plugin,
          ]
        : []),
      ...(testRuntime || compactMessages ? [] : [appMessagePlugin(appRoot, paraglide)]),
      compactMessages ? catalogueParaglideImports(appRoot) : messageImports(appRoot, managedServe),
      generatedMessageSourceMaps(appRoot, compactMessages ? catalogueParaglideRuntime : undefined),
      // The generated client route tree references every route. Split loaders and page components so their feature
      // graphs load with the visited route instead of blocking the root shell.
      tanstackStart({
        ...(previewRoot ? { srcDirectory: relative(previewRoot, join(appRoot, 'src')) } : {}),
        router: {
          codeSplittingOptions: {
            // Reading these pages needs both exports on every visit, including hydration.
            splitBehavior: ({ routeId }) =>
              routeId === '/' || routeId === '/books'
                ? [['loader', 'component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']]
                : undefined,
            defaultBehavior: [
              ['loader'],
              ['component'],
              ['pendingComponent'],
              ['errorComponent'],
              ['notFoundComponent'],
            ],
          },
        },
      }),
      react(),
      tailwindcss(),
      elysiaWorkerdTypebox(),
      ...workerPlugin,
      ...(persistence.cleanupPlugin ? [persistence.cleanupPlugin] : []),
      {
        // Cloudflare's config hook enables discovery from the Worker entry. mergeConfig concatenates `entries`, so a
        // later configEnvironment cannot remove that crawl. Pin the resolved Worker optimizer after plugin merge.
        name: 'web-worker-explicit-dependencies',
        enforce: 'post' as const,
        config() {
          return {
            resolve: { alias: [...workerResolveAliases] },
            environments: { ssr: { optimizeDeps: { ...workerSsrOptimizeDeps, entries: [] } } },
          };
        },
        configEnvironment(name: string) {
          if (name === 'client') {
            // Route entries declare their render styles so Start can collect SSR CSS before compiling a page.
            return managedServe
              ? { build: { rolldownOptions: { experimental: { devMode: { lazy: true } } } } }
              : undefined;
          }
          return {
            resolve: { alias: [...workerResolveAliases] },
            optimizeDeps: { ...workerSsrOptimizeDeps, entries: [] },
          };
        },
        configResolved(config: {
          optimizeDeps: Record<string, unknown>;
          resolve: { alias?: unknown };
          ssr: { resolve?: { alias?: unknown }; optimizeDeps?: Record<string, unknown> };
          environments?: Record<string, { resolve: { alias?: unknown }; optimizeDeps?: Record<string, unknown> }>;
        }) {
          // TanStack adds the server entry to the client optimizer during configEnvironment. Vite concatenates
          // entries across plugins, so the earlier empty array cannot remove it. Finish the interactive serve
          // selection after those merges: visiting a page discovers its client dependencies, while the independent
          // Worker optimizer retains its explicit CommonJS includes below.
          if (context.command === 'serve' && !testRuntime) {
            config.optimizeDeps.entries = [];
            config.optimizeDeps.holdUntilCrawlEnd = false;
            const client = config.environments?.client;
            if (client) {
              client.optimizeDeps = {
                ...client.optimizeDeps,
                entries: [],
                holdUntilCrawlEnd: false,
                noDiscovery: clientOptimizeDeps.noDiscovery,
                include: [...clientOptimizeDeps.include],
              };
            }
          }
          pinWorkerResolveAliases(config.resolve);
          if (!config.ssr.resolve) config.ssr.resolve = {};
          pinWorkerResolveAliases(config.ssr.resolve);
          pinWorkerSsrOptimizeDeps(config.ssr);
          for (const [name, environment] of Object.entries(config.environments ?? {})) {
            if (name === 'client') continue;
            pinWorkerResolveAliases(environment.resolve);
            pinWorkerSsrOptimizeDeps(environment);
          }
        },
      },
      {
        // Elysia's default TypeBox stubs call require("typebox/type"). Workerd has no sync loader, so the Worker
        // loads the sibling live ESM and aliases those subpaths to installed TypeBox exports.
        name: 'web-worker-typebox-esm',
        enforce: 'pre',
        applyToEnvironment(environment) {
          return environment.name !== 'client';
        },
        resolveId: {
          filter: { id: typeboxBareSpecifierId },
          handler(id) {
            return typeboxAliasByFind.get(id);
          },
        },
        load(id) {
          const code = elysiaTypeboxLiveModuleCode(id);
          if (!code) return null;
          return { code, map: null };
        },
      },
      // Before the denied-dependency loader, which returns raw file contents for denied paths.
      clientModuleSelectorEsm(workerSelectorImport, workerSelectorShimPath),
      workerDeniedDependencies(),
      previewRoot ? bundledWebStartupPlugin() : webStartupEvidencePlugin(),
    ] as PluginOption[]),
  };
});
