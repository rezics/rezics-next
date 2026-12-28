import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { getConfig } from '@tanstack/router-generator';
import { chromium, type Browser } from 'playwright';
import { formatBuildOutput } from '../scripts/storybook-build-output.ts';
import storybook from '../.storybook/cloudflare.config.ts';
import { runDeployment, runStatus } from '../scripts/storybook-deploy.ts';
import { smokeStorybook } from '../scripts/storybook-smoke.ts';
import { childCatalogues } from '../.storybook/catalogues.ts';
import { generateRoutes } from '../.storybook/route-generation.ts';
import type { Plugin, ResolvedConfig } from 'vite';

const root = resolve(import.meta.dir, '../../../');
const app = resolve(root, 'apps/web');
const output = resolve(app, 'storybook-static');
const cloudflareOutput = resolve(app, '.cloudflare/output');
let browser: Browser;
let previewServer: ReturnType<typeof Bun.serve>;
let expectedCommit: string;

describe('Storybook route preparation', () => {
  test('generates the current route tree without registering colocated helpers or starting a runtime', async () => {
    const sources = ['generate-routes.ts', 'route-generation.ts'].map((name) =>
      readFileSync(resolve(app, '.storybook', name), 'utf8'),
    );
    expect(sources.join('\n')).not.toMatch(/from ['"](?:vite|@cloudflare\/|@tanstack\/react-start)/);
    expect(sources.join('\n')).not.toMatch(/createServer|optimizeDeps|vite\.config/);
    const webPackage = JSON.parse(readFileSync(resolve(app, 'package.json'), 'utf8'));
    const installedGenerator = JSON.parse(
      readFileSync(resolve(app, 'node_modules/@tanstack/router-generator/package.json'), 'utf8'),
    );
    expect(webPackage.devDependencies['@tanstack/router-generator']).toBe(installedGenerator.version);
    expect(webPackage.scripts['generate:routes']).toBe('node .storybook/generate-routes.ts');

    await generateRoutes(app);
    const tree = readFileSync(resolve(app, 'src/routeTree.gen.ts'), 'utf8');
    const { routesDirectory, routeFileIgnorePrefix } = getConfig({}, app);
    const routeFiles = readdirSync(routesDirectory, { recursive: true }).filter((name) => /\.(ts|tsx)$/.test(name));
    expect(routeFiles.length).toBeGreaterThan(0);
    for (const name of routeFiles) {
      const path = name.replaceAll('\\', '/');
      const routeImport = `from './routes/${path.replace(/\.(ts|tsx)$/, '')}'`;
      if (routeFileIgnorePrefix && path.split('/').some((part) => part.startsWith(routeFileIgnorePrefix))) {
        expect(tree).not.toContain(routeImport);
      } else {
        expect(tree).toContain(routeImport);
      }
    }
    expect(tree).toContain("import type { getRouter } from './router.tsx'");
    expect(tree).toContain("import type { startInstance } from './start.ts'");
    expect(tree).toContain("declare module '@tanstack/react-start'");
    expect(tree).toContain('ssr: true');
    expect(tree).toContain('router: Awaited<ReturnType<typeof getRouter>>');
    expect(tree).toContain('config: Awaited<ReturnType<typeof startInstance.getOptions>>');
  });

  test('regenerates additions, renames and removals using TanStack filename and parameter handling', async () => {
    mkdirSync(resolve(root, '.temp'), { recursive: true });
    const fixture = mkdtempSync(resolve(root, '.temp/storybook-routes-'));
    const routes = resolve(fixture, 'src/routes');
    const readTree = () => readFileSync(resolve(fixture, 'src/routeTree.gen.ts'), 'utf8');
    const routeSource =
      "import { createFileRoute } from '@tanstack/react-router'; export const Route = createFileRoute('/placeholder')({});";
    try {
      mkdirSync(routes, { recursive: true });
      writeFileSync(resolve(fixture, 'vite.config.ts'), "throw new Error('production Vite config was loaded');");
      writeFileSync(
        resolve(routes, '__root.tsx'),
        "import { createRootRoute } from '@tanstack/react-router'; export const Route = createRootRoute(); throw new Error('route module was evaluated');",
      );
      await generateRoutes(fixture);
      writeFileSync(resolve(routes, '@{$handle}.tsx'), routeSource);
      writeFileSync(resolve(routes, 'robots[.]txt.ts'), routeSource);
      await generateRoutes(fixture);
      expect(readTree()).toContain("'/@{$handle}'");
      expect(readTree()).toContain("'/robots.txt'");
      renameSync(resolve(routes, '@{$handle}.tsx'), resolve(routes, 'people.$handle.tsx'));
      rmSync(resolve(routes, 'robots[.]txt.ts'));
      await generateRoutes(fixture);
      expect(readTree()).toContain("'/people/$handle'");
      expect(readTree()).not.toContain('/@{$handle}');
      expect(readTree()).not.toContain('/robots.txt');
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  test('propagates generation failure through the Node entry point even when ignored output exists', () => {
    mkdirSync(resolve(root, '.temp'), { recursive: true });
    const fixture = mkdtempSync(resolve(root, '.temp/storybook-routes-failure-'));
    try {
      mkdirSync(resolve(fixture, 'src/routes'), { recursive: true });
      writeFileSync(resolve(fixture, 'src/routeTree.gen.ts'), '// stale output');
      const result = Bun.spawnSync(['node', resolve(app, '.storybook/generate-routes.ts')], {
        cwd: fixture,
        stdout: 'pipe',
        stderr: 'pipe',
      });
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toMatch(/root route|__root/);
      expect(readFileSync(resolve(fixture, 'src/routeTree.gen.ts'), 'utf8')).toBe('// stale output');

      const main = readFileSync(resolve(app, '.storybook/main.ts'), 'utf8');
      const preparation = main.slice(0, main.indexOf('const config: StorybookConfig'));
      expect(preparation).toContain("spawnSync('node', ['.storybook/generate-routes.ts']");
      expect(preparation).not.toMatch(/existsSync|mtime|statSync/);
      expect(preparation).toContain('if (result.error) throw result.error');
      expect(preparation).toMatch(/if \(result.status !== 0\) throw new Error/);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});

describe('Storybook browser route boundary', () => {
  async function prepare() {
    const storybook = (await import('../.storybook/main.ts')).default;
    const react: Plugin = { name: 'vite:react-babel' };
    const config = await storybook.viteFinal!({ plugins: [react] }, {} as never);
    const plugins = (await Promise.all(config.plugins ?? [])).flat(Infinity).filter(Boolean) as Plugin[];
    const compiler = plugins.find((plugin) => plugin.name === 'tanstack-router:code-splitter:compile-reference-file');
    expect(compiler).toBeDefined();
    expect(plugins.indexOf(compiler!)).toBeLessThan(plugins.indexOf(react));
    expect(plugins.some((plugin) => /cloudflare|tanstack-start/.test(plugin.name))).toBe(false);
    const configure = compiler!.configResolved!;
    await (typeof configure === 'function' ? configure : configure.handler)({
      root: app,
      command: 'build',
      plugins,
    } as ResolvedConfig);
    const hook = compiler!.transform!;
    const transform = typeof hook === 'function' ? hook : hook.handler;
    return async (path: string) => {
      const source = readFileSync(resolve(app, path), 'utf8');
      const result = await transform.call({} as never, source, resolve(app, path), { ssr: false });
      return { source, code: typeof result === 'string' ? result : (result?.code ?? source) };
    };
  }

  test('keeps the actual card route while removing its native execution imports from the browser', async () => {
    const transform = await prepare();
    const { source, code } = await transform('src/routes/cards/$id.ts');
    const imports = (text: string) => new Bun.Transpiler({ loader: 'ts' }).scanImports(text).map(({ path }) => path);
    expect(imports(source)).toContain('../../media/share-card.worker');
    expect(source).toContain('GET: respond, HEAD: respond');
    expect(imports(code)).toEqual(['@tanstack/react-router']);
    expect(code).not.toContain('currentShareCardResponse');
    expect(code).toContain('/cards/$id');
    expect(code).toContain('publicCache: false');
    const tree = readFileSync(resolve(app, 'src/routeTree.gen.ts'), 'utf8');
    expect(tree).toContain("from './routes/cards/$id'");
  });

  test('retains actual UI loaders, recorded read imports, heads and components on mixed routes', async () => {
    const transform = await prepare();
    const { code } = await transform('src/routes/library/labels.tsx');
    const imports = new Bun.Transpiler({ loader: 'tsx' }).scanImports(code).map(({ path }) => path);
    expect(imports).toContain('../../library/labels-read-route');
    expect(imports).toContain('../../library/labels-page');
    expect(imports).toContain('../../shell/head');
    expect(imports).not.toContain('../../library/labels-actions');
    expect(code).toContain('/library/labels');
    for (const retained of [
      'validateSearch',
      'loaderDeps',
      'loader:',
      'readLabelsPage',
      'head:',
      'component:',
      'LabelsPageView',
    ])
      expect(code).toContain(retained);

    // The root's real providers, shell, locale and public head stay in the same module.
    const root = await transform('src/routes/__root.tsx');
    expect(root.code).toBe(root.source);
    const handlers = await transform('.storybook/react-start.ts');
    expect(handlers.code).toBe(handlers.source);
  });
});

describe('failed build diagnostics', () => {
  test('retains the native fatal prelude and terminal socket error alongside useful stdout', () => {
    const prelude = 'FATAL: native startup aborted\n';
    const terminal = '\nerror: local socket closed';
    const stdout = 'Generating export types\nStarting Storybook';
    const details = formatBuildOutput(stdout, `${prelude}${'native detail\n'.repeat(2_000)}${terminal}`);

    expect(details.startsWith(`[stderr]\n${prelude}`)).toBe(true);
    expect(details).toContain(`${terminal}\n[stdout]\n${stdout}`);
    expect(details).toContain('[output omitted]');
    expect(details.split(prelude)).toHaveLength(2);
    expect(details.split(terminal)).toHaveLength(2);
    expect(details.length).toBeLessThanOrEqual(8_000);
  });

  test('preserves short output completely and identifies each nonempty stream', () => {
    expect(formatBuildOutput('build progress\n', 'fatal error\n')).toBe(
      '[stderr]\nfatal error\n\n[stdout]\nbuild progress\n',
    );
    expect(formatBuildOutput('', 'fatal error')).toBe('[stderr]\nfatal error');
    expect(formatBuildOutput('build progress', '')).toBe('[stdout]\nbuild progress');
    expect(formatBuildOutput('', '')).toBe('');
  });

  test('bounds combined output including labels and omission markers as either stream grows', () => {
    for (const scale of [1, 8, 64]) {
      const stderr = `fatal prelude\n${'e'.repeat(8_000 * scale)}\nterminal socket error`;
      const stdout = `stdout beginning\n${'o'.repeat(8_000 * scale)}\nstdout ending`;
      const streams = [
        [stdout, stderr],
        [stdout, 'short stderr'],
        ['short stdout', stderr],
      ] as const;
      for (const [out, err] of streams) {
        const details = formatBuildOutput(out, err);
        expect(details.length).toBeLessThanOrEqual(8_000);
        expect(details).toContain('[output omitted]');
        expect(details.startsWith(`[stderr]\n${err.slice(0, 13)}`)).toBe(true);
        expect(details).toContain(`${err.slice(-21)}\n[stdout]\n${out.slice(0, 16)}`);
        expect(details.endsWith(out.slice(-13))).toBe(true);
      }
    }
  });
});

beforeAll(async () => {
  rmSync(cloudflareOutput, { recursive: true, force: true });
  const gitCommit = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: root });
  expectedCommit = gitCommit.exitCode === 0 ? gitCommit.stdout.toString().trim() : '0'.repeat(40);
  const build = Bun.spawnSync(['bun', 'run', '--cwd', 'apps/web', 'storybook:build'], {
    cwd: root,
    env: { ...process.env, STORYBOOK_COMMIT: expectedCommit, STORYBOOK_OUTPUT_DIR: output },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  expect(build.exitCode).toBe(0);
  expect(existsSync(cloudflareOutput)).toBe(false);
  browser = await chromium.launch({ headless: true });
  previewServer = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const path = resolve(output, pathname === '/' ? 'index.html' : `.${pathname}`);
      if (!path.startsWith(`${output}/`)) return new Response('not found', { status: 404 });
      const file = Bun.file(path);
      return (await file.exists()) ? new Response(file) : new Response('not found', { status: 404 });
    },
  });
}, 600_000);

afterAll(async () => {
  await browser?.close();
  previewServer?.stop(true);
});

describe('storybook review build', () => {
  test('publishes each catalogue with a public index and shared build metadata', () => {
    const index = JSON.parse(readFileSync(resolve(output, 'index.json'), 'utf8')) as {
      entries: Record<string, { title: string; type: string }>;
    };
    const webStories = Object.values(index.entries).filter((entry) => entry.type === 'story');
    expect(webStories.length).toBeGreaterThan(0);
    expect(webStories.filter((entry) => /^(Pages|Patterns|Interfaces|Families)\//.test(entry.title))).toEqual([]);
    expect(Object.values(index.entries).some((entry) => /accessibility.?probe/i.test(entry.title))).toBe(false);
    for (const { id } of childCatalogues) {
      const child = JSON.parse(readFileSync(resolve(output, id, 'index.json'), 'utf8')) as typeof index;
      const entries = Object.values(child.entries);
      expect(
        entries.some((entry) => entry.type === 'story'),
        id,
      ).toBe(true);
      expect(entries.some((entry) => /accessibility.?probe/i.test(entry.title))).toBe(false);
      expect(existsSync(resolve(output, id, 'index.html'))).toBe(true);
    }

    const metadata = JSON.parse(readFileSync(resolve(output, 'build.json'), 'utf8')) as {
      commit: string;
      storybookVersion: string;
      builtAt: string;
    };
    expect(metadata.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(metadata.storybookVersion).toMatch(/^11\./);
    expect(Number.isNaN(Date.parse(metadata.builtAt))).toBe(false);
    expect(metadata.builtAt).toMatch(/Z$/);
    expect(metadata.commit).toBe(expectedCommit);
  });

  test('serves deep links for a page, a composed UI story, a translated dark story, and recorded cover media', async () => {
    expect(previewServer).toBeDefined();
    await smokeStorybook(previewServer.url.toString(), browser);
    const metadata = JSON.parse(readFileSync(resolve(output, 'build.json'), 'utf8')) as {
      commit: string;
      builtAt: string;
    };
    const page = await browser.newPage();
    try {
      await page.goto(previewServer.url.toString());
      await page.waitForFunction((expected) => document.title.includes(expected), metadata.commit.slice(0, 7));
      expect(await page.title()).toContain(metadata.builtAt);
    } finally {
      await page.close();
    }
  }, 60_000);
});

describe('deployment sequencing', () => {
  test('status prints live and local commits and exits 0 when they match without building or calling Cloudflare', async () => {
    const calls: string[] = [];
    const outputLines: string[] = [];
    const commit = 'a'.repeat(40);
    const status = await runStatus({
      localCommit: commit,
      fetchBuild: async () => {
        calls.push('fetch');
        return { commit };
      },
      print: (line) => outputLines.push(line),
    });
    expect(status).toBe(0);
    expect(calls).toEqual(['fetch']);
    expect(outputLines.join('\n')).toContain(`Live commit: ${commit}`);
    expect(outputLines.join('\n')).toContain(`Local commit: ${commit}`);
  });

  test('status exits 3 for a different live commit and 2 when the live build cannot be read', async () => {
    const outputLines: string[] = [];
    const localCommit = 'a'.repeat(40);
    let reads = 0;
    const behindStatus = await runStatus({
      localCommit,
      fetchBuild: async () => {
        reads++;
        return { commit: 'b'.repeat(40) };
      },
      print: (line) => outputLines.push(line),
    });
    expect(behindStatus).toBe(3);
    expect(reads).toBe(1);
    expect(outputLines.join('\n')).toContain(`Live commit: ${'b'.repeat(40)}`);

    for (const fetchBuild of [
      async () => ({}),
      async () => {
        throw new Error('unavailable');
      },
    ]) {
      const unavailableStatus = await runStatus({
        localCommit,
        fetchBuild: async () => {
          reads++;
          return fetchBuild();
        },
        print: (line) => outputLines.push(line),
      });
      expect(unavailableStatus).toBe(2);
    }
    expect(reads).toBe(3);
  });

  const commit = 'a'.repeat(40);
  const previous = 'b'.repeat(40);
  const version = 'a3105764-f90a-49d2-ae80-40ce98bfed45';
  function publication() {
    const events: string[] = [];
    const calls: string[][] = [];
    const options = {
      dryRun: false,
      commit,
      build: async () => {
        events.push('build');
      },
      cf: async (args: string[]) => {
        calls.push(args);
        events.push(args.slice(0, 3).join(' '));
        return args[1] === 'versions' ? `│  Worker Version ID: ${version}\n` : 'deployed';
      },
      isTreeClean: async () => {
        events.push('clean');
        return [];
      },
      fetchBuild: async () => {
        events.push('fetch');
        return { commit: calls.length ? commit : previous };
      },
      waitForLiveBuildRetry: async () => {},
      print: () => {},
    };
    return { events, calls, options };
  }

  test('skips a live commit unless a clean, forced deployment was requested', async () => {
    const { events, options } = publication();
    const fetchBuild = async () => ({ commit });
    await runDeployment({ ...options, fetchBuild });
    expect(events).toEqual(['clean']);
    await runDeployment({ ...options, fetchBuild, force: true });
    expect(events).toEqual(['clean', 'clean', 'build', 'workers versions create', 'workers deployments create']);
  });

  test('missing revisions and dirty trees block uploads even with force', async () => {
    const { options, events } = publication();
    await expect(runDeployment({ ...options, commit: undefined })).rejects.toThrow(/commit SHA/);
    for (const force of [true, false]) {
      await expect(
        runDeployment({
          ...options,
          force,
          isTreeClean: async () => ['apps/web/src/changed.ts', 'packages/ui/src/changed.tsx'],
        }),
      ).rejects.toThrow(/apps\/web\/src\/changed.ts.*packages\/ui\/src\/changed.tsx/);
    }
    expect(events).toEqual([]);
  });

  test('deploys exactly the validated version to the catalogue with no route changes', async () => {
    const { calls, events, options } = publication();
    await runDeployment({
      ...options,
      validate: async () => {
        events.push('validate');
      },
    });
    expect(events).toEqual([
      'clean',
      'fetch',
      'validate',
      'workers versions create',
      'workers deployments create',
      'fetch',
    ]);
    expect(calls).toEqual([
      ['workers', 'versions', 'create', '../storybook-static', '--message', commit],
      [
        'workers',
        'deployments',
        'create',
        '--worker',
        'rezics-storybook',
        '--strategy',
        'percentage',
        '--versions',
        JSON.stringify([{ version_id: version, percentage: 100 }]),
      ],
    ]);
    expect(storybook.worker.domains).toEqual(['storybook.rezics.com']);
    expect(storybook.worker.previewUrls).toBe(false);
  });

  test('a dry run validates only the built assets without reading the live domain', async () => {
    const { calls, events, options } = publication();
    await runDeployment({ ...options, dryRun: true, commit: undefined });
    expect(events).toEqual(['build', 'workers versions create']);
    expect(calls).toEqual([['workers', 'versions', 'create', '../storybook-static', '--dry-run']]);
  });

  test('a failed build or missing upload ID cannot advance production', async () => {
    const { calls, options } = publication();
    await expect(
      runDeployment({
        ...options,
        build: async () => {
          throw new Error('build failed');
        },
      }),
    ).rejects.toThrow('build failed');
    expect(calls).toEqual([]);
    await expect(
      runDeployment({
        ...options,
        cf: async (args) => {
          calls.push(args);
          return `Previous version: ${version}`;
        },
      }),
    ).rejects.toThrow('Missing uploaded Worker version ID');
    expect(calls).toHaveLength(1);
  });

  test('an unavailable primary domain permits upload but a stale live commit fails the release', async () => {
    const { options, calls } = publication();
    await expect(
      runDeployment({
        ...options,
        fetchBuild: async () => {
          if (!calls.length) throw new Error('unavailable');
          return { commit: previous };
        },
      }),
    ).rejects.toThrow(/live Storybook.*commit/i);
    expect(calls).toHaveLength(2);
  });
});
