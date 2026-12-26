import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { resolve, sep } from 'node:path';
import { childCatalogues } from '../.storybook/catalogues.ts';
import {
  bundledWebStage,
  catalogueWebOutputEnv,
  prebuiltSitemapFixture,
  releaseWebOutput,
} from './bundled-web-startup.ts';
import { ensureMessagesReady, prepareLiveMessages } from './messages-ready.ts';
import { ownBunProcess } from '../tests/support/server-custody.ts';
import { webDevRestartEnv } from './web-dev-restart.ts';
import {
  createWebStartupTraceId,
  listenForWebStartupSignals,
  runWebStartupChild,
  webStartupLog,
  webStartupSelection,
  webStartupSignalExitCode,
  webStartupTraceIdEnvName,
} from './web-startup.ts';

const webRoot = resolve(import.meta.dir, '..');
const repoRoot = resolve(webRoot, '../..');
const ownStartupChild = (child: Bun.Subprocess) =>
  ownBunProcess(child, { label: 'Web startup', termGraceMs: 1_000, settleTimeoutMs: 5_000 });

type LaunchPlan = {
  kind: 'vite' | 'app' | 'storybook' | 'catalogue-build' | 'catalogue-preview';
  command: string;
  cwd: string;
  args: string[];
  releaseBuild?: true;
};

function isLoopbackHost(host: string): boolean {
  const address = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  return (
    address.toLowerCase() === 'localhost' ||
    (isIP(address) === 4 && address.startsWith('127.')) ||
    (isIP(address) === 6 && address.toLowerCase() === '::1')
  );
}

function storybookHosts(args: string[]): string[] {
  const hosts: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === '--host') {
      const host = args[index + 1];
      if (!host || host.startsWith('--')) throw new Error('--host requires a loopback address.');
      hosts.push(host);
      index += 1;
    } else if (arg.startsWith('--host=')) {
      hosts.push(arg.slice('--host='.length));
    }
  }
  return hosts;
}

export function storybookLaunchPlan(
  args: string[],
  env: Record<string, string | undefined> = process.env,
  roots = { web: webRoot },
): LaunchPlan {
  if (args[0] === '--app') {
    const forwarded = args.slice(1);
    const buildFlagIndex = forwarded.indexOf('--build-bundled');
    const buildOnly = buildFlagIndex !== -1;
    const release = releaseWebOutput(env);
    const catalogue = !release && Boolean(env[catalogueWebOutputEnv]);
    if (buildOnly && !catalogue && !release) throw new Error('Bundled Web build requires a private output directory');
    const hosts = storybookHosts(forwarded);
    if (buildOnly) forwarded.splice(buildFlagIndex, 1);
    for (const host of hosts) {
      if (!isLoopbackHost(host)) {
        throw new Error(`Local Web may bind only to a loopback address; received "${host}".`);
      }
    }
    if (hosts.length === 0) forwarded.push('--host', '127.0.0.1');
    const port = forwarded.some((arg) => arg === '--port' || arg.startsWith('--port=')) ? [] : ['--port', '3000'];
    // Existing finite test callers of `bun run dev` still require check custody.
    const kind = catalogue
      ? buildOnly
        ? 'catalogue-build'
        : 'catalogue-preview'
      : env.REZICS_TEST_RUNTIME === '1'
        ? 'vite'
        : 'app';
    return {
      kind,
      command: 'vite',
      cwd: roots.web,
      args: ['--config', 'vite.config.ts', ...port, '--strictPort', ...forwarded],
      ...(buildOnly && release ? { releaseBuild: true } : {}),
    };
  }

  if (args[0] === '--web') {
    if (env.REZICS_TEST_RUNTIME !== '1') {
      throw new Error(
        'This entry point only starts Vite for finite test commands; use bun run dev for the local app or bun run storybook for interface development.',
      );
    }
    return {
      kind: 'vite',
      command: 'vite',
      cwd: roots.web,
      args: ['--config', 'vite.config.ts', ...args.slice(1)],
    };
  }

  const selected = childCatalogues.filter(({ id }) => args.includes(`--${id}`));
  if (selected.length > 1) throw new Error('Choose one Storybook workspace.');
  const [child] = selected;
  const forwarded = child ? args.filter((arg) => arg !== `--${child.id}`) : [...args];
  const hosts = storybookHosts(forwarded);
  for (const host of hosts) {
    if (!isLoopbackHost(host)) {
      throw new Error(`Storybook may bind only to a loopback address; received "${host}".`);
    }
  }
  if (hosts.length === 0) forwarded.push('--host', '127.0.0.1');

  return {
    kind: 'storybook',
    command: 'storybook',
    cwd: child ? resolve(roots.web, '../..', child.workspace) : roots.web,
    args: ['dev', '--config-dir', '.storybook', ...forwarded],
  };
}

export function webMessagePreparation(kind: LaunchPlan['kind'], env: NodeJS.ProcessEnv) {
  if (kind === 'app' || kind === 'catalogue-build') return prepareLiveMessages;
  if (kind === 'vite' && !releaseWebOutput(env)) return ensureMessagesReady;
}

/** Leave room for workerd and the native stack instead of sizing V8 from the whole host. */
export function webServeEnvironment(kind: LaunchPlan['kind'], env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const bundledNative = kind === 'vite' && env.REZICS_TEST_RUNTIME === '1' && env.NATIVE_WEB_BUNDLED_CLIENT === '1';
  if (kind !== 'app' && kind !== 'catalogue-build' && !bundledNative) return env;
  const options = env.NODE_OPTIONS ?? '';
  // An explicit operator heap limit remains authoritative; other Node options are retained.
  if (/(?:^|\s)--max[-_]old[-_]space[-_]size(?:=|\s)/.test(options)) return env;
  // Bundled native checks compile the complete client graph in one V8 process.
  const heapMiB = bundledNative || kind === 'catalogue-build' ? 2560 : 2048;
  return { ...env, NODE_OPTIONS: `${options} --max-old-space-size=${heapMiB}`.trim() };
}

async function runBundledPreview(plan: LaunchPlan, env: NodeJS.ProcessEnv, signal: AbortSignal, traceId: string) {
  // Cloudflare places Build Output under the Vite root. Give each launch its own output and keep
  // the real source and packages at their original paths for the Worker and client builds.
  const catalogueBuild = plan.kind === 'catalogue-build';
  const buildOnly = catalogueBuild || plan.releaseBuild;
  const output =
    plan.kind === 'vite'
      ? releaseWebOutput(env)
      : catalogueBuild || plan.kind === 'catalogue-preview'
        ? env[catalogueWebOutputEnv]
        : undefined;
  const parent = env.WEB_TEST_STATE_INSTANCE_DIR ?? resolve(repoRoot, '.temp');
  if (!output) await mkdir(parent, { recursive: true });
  const root = output ?? (await mkdtemp(resolve(parent, 'compiled-web-')));
  try {
    const options = {
      ownChild: ownStartupChild,
      env: { ...env, NODE_ENV: 'production', NATIVE_WEB_PREVIEW_ROOT: root },
      signal,
      traceId,
    };
    if (buildOnly || !output) {
      bundledWebStage('prepare-build');
      const inputs = ['cloudflare.config.ts', 'scripts', 'src', 'public', 'node_modules', 'package.json'];
      if (prebuiltSitemapFixture(options.env)) inputs.push('tests');
      for (const input of inputs) {
        await symlink(resolve(webRoot, input), resolve(root, input));
      }
      if (catalogueBuild) {
        // Feed the compiler the scopes validated from setup. The preview receives the real local secrets.
        const file = resolve(root, 'website.json');
        await writeFile(file, JSON.stringify({ WEBSITE_SCOPES: env.WEBSITE_SCOPES }), { mode: 0o600, flag: 'wx' });
        Object.assign(options.env, { WEBSITE_CONFIGURATION_FILE: file });
      }
      bundledWebStage('build');
      const built = await runWebStartupChild('vite', ['build', '--config', 'vite.config.ts'], plan.cwd, options);
      if (built !== 0) bundledWebStage('build-failed');
      if (buildOnly || built !== 0) return built;
    }
    bundledWebStage('preview');
    return await runWebStartupChild('vite', ['preview', ...plan.args], plan.cwd, options);
  } finally {
    if (!output) await rm(root, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const traceId = createWebStartupTraceId();
  const startupEnv: NodeJS.ProcessEnv = { ...process.env, [webStartupTraceIdEnvName]: traceId };
  const interruptions = listenForWebStartupSignals();
  try {
    webStartupLog('entry-start', {}, startupEnv);
    let args = process.argv.slice(2);
    let operator = false;
    if (args.includes('--operator')) {
      const { operatorEntry } = await import('./operator-entry.ts');
      const entry = operatorEntry(args);
      args = entry.args;
      operator = entry.operator;
    }
    const plan = storybookLaunchPlan(args, startupEnv);
    // Parallel checkouts share the host's inotify quota, including nested .temp/worktrees.
    // Set this before either Vite or the router creates its watcher. Keep explicit overrides.
    if ((plan.kind === 'app' || plan.kind === 'storybook') && repoRoot.split(sep).includes('.temp')) {
      startupEnv.CHOKIDAR_USEPOLLING ??= 'true';
      startupEnv.CHOKIDAR_INTERVAL ??= '1000';
    }
    if (operator && plan.kind === 'storybook' && plan.cwd === webRoot) startupEnv.STORYBOOK_REVIEW ??= '1';
    const buildOnly = plan.kind === 'catalogue-build';
    const catalogue = buildOnly || plan.kind === 'catalogue-preview';
    if (catalogue) {
      const { walkStackAdmitted } = await import('../../../scripts/stack-run.ts');
      if (
        startupEnv.REZICS_TEST_RUNTIME === '1' ||
        startupEnv.REZICS_WALK_IMPORT_CATALOGUE !== '1' ||
        !walkStackAdmitted(startupEnv, repoRoot)
      ) {
        throw new Error('Catalogue Web build and preview require an admitted catalogue walk');
      }
      if (buildOnly) {
        delete startupEnv.WEBSITE_CLIENT_KEY;
        // The Worker config uses presence to select the native media transport's secret binding.
        if (startupEnv.LOCAL_MEDIA_TOKEN) startupEnv.LOCAL_MEDIA_TOKEN = 'configured';
      }
    }
    if (plan.kind === 'app') startupEnv.WEB_VITE_CACHE_DIR ??= resolve(webRoot, '.temp/vite-live');
    webStartupLog('binding-selection', webStartupSelection(plan.kind, startupEnv), startupEnv);
    if (plan.kind === 'vite') {
      webStartupLog('check-custody-start', {}, startupEnv);
      const { requireWebCheckCustody } = await import('./web-check-custody.ts');
      requireWebCheckCustody(repoRoot, webRoot);
      webStartupLog('check-custody-complete', {}, startupEnv);
    }

    let generated = 0;
    const prepare = webMessagePreparation(plan.kind, startupEnv);
    if (prepare) {
      const startedAt = performance.now();
      if (buildOnly || (plan.kind === 'vite' && startupEnv.NATIVE_WEB_BUNDLED_CLIENT === '1'))
        bundledWebStage('prepare-messages');
      webStartupLog('messages-preparation-start', {}, startupEnv);
      generated = await prepare(webRoot, startupEnv, { signal: interruptions.signal, traceId });
      webStartupLog(
        'messages-preparation-complete',
        { exit: generated, elapsedMs: Math.round(performance.now() - startedAt) },
        startupEnv,
      );
    }

    if (generated === 0 && plan.kind === 'app' && !interruptions.signal.aborted) {
      const startedAt = performance.now();
      const { preparedWorkerHash, webVitePreparedSsrHash } = await import('../tests/support/vite-dep-cache.ts');
      const cache = startupEnv.WEB_VITE_CACHE_DIR!;
      delete startupEnv[webVitePreparedSsrHash];
      const ready = preparedWorkerHash(cache, webRoot);
      webStartupLog('dependencies-preparation-start', { worker: ready ? 'reused' : 'cold' }, startupEnv);
      if (!ready) {
        // Finish native allocations outside the long-lived Worker graph. Only the cache this
        // child prepared can cross from the middleware optimizer to the live plugin list.
        generated = await runWebStartupChild('node', ['scripts/warm-vite-deps.ts'], plan.cwd, {
          ownChild: ownStartupChild,
          env: startupEnv,
          signal: interruptions.signal,
          traceId,
        });
        if (generated === 0) {
          const prepared = preparedWorkerHash(cache, webRoot);
          if (prepared) startupEnv[webVitePreparedSsrHash] = prepared;
        }
      }
      webStartupLog(
        'dependencies-preparation-complete',
        { exit: generated, elapsedMs: Math.round(performance.now() - startedAt) },
        startupEnv,
      );
    }

    if (generated !== 0 && !interruptions.signal.aborted) {
      console.error(`Web preparation exited ${generated} before Vite started`);
      process.exitCode = generated;
    } else if (catalogue || (plan.kind === 'vite' && startupEnv.NATIVE_WEB_BUNDLED_CLIENT === '1')) {
      process.exitCode = await runBundledPreview(
        plan,
        webServeEnvironment(plan.kind, startupEnv),
        interruptions.signal,
        traceId,
      );
    } else {
      process.exitCode = await runWebStartupChild(plan.command, plan.args, plan.cwd, {
        superviseDevRestarts: plan.kind === 'app' && startupEnv[webDevRestartEnv] === '1',
        ownChild: ownStartupChild,
        env: webServeEnvironment(plan.kind, startupEnv),
        signal: interruptions.signal,
        traceId,
      });
    }
  } catch (error) {
    if (interruptions.signal.aborted) {
      process.exitCode = webStartupSignalExitCode(interruptions.signal);
      webStartupLog('startup-interrupted', { signal: process.exitCode }, startupEnv);
    } else {
      console.error(error instanceof Error ? (error.stack ?? error.message) : error);
      process.exitCode = 75;
    }
  } finally {
    interruptions.dispose();
    webStartupLog('entry-exit', { exit: process.exitCode ?? 0 }, startupEnv);
  }
}
