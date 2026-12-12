import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import fixtures from '../src/kernel/fixtures.json';
import { startDevServer } from './support/dev-server.ts';
import { cleanupAll } from './support/server-custody.ts';

const app = resolve(import.meta.dir, '..');
const root = resolve(app, '../..');
const temporary = join(root, '.temp');
const storybook = join(app, 'node_modules/.bin/storybook');
const subjectId = fixtures.subjects[0]!.id;
const paths = ['/en', `/en/subjects/${subjectId}`, '/en/search', '/en/library'];

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let browser: Promise<Browser> | undefined;
let staticServer: ReturnType<typeof Bun.serve> | undefined;
let storybookOutput: string | undefined;

async function withPage(run: (page: Page) => Promise<void>) {
  const instance = await (browser ??= chromium.launch());
  const context = await instance.newContext();
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

async function launchForcedDevServer(): Promise<string> {
  server = await startDevServer({
    exclusive: true,
    cwd: app,
    command: ({ port }) => [
      'bun',
      'run',
      'dev',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
      '--force',
    ],
    warmUpPaths: [],
  });
  return server.origin;
}

async function buildStorybook(): Promise<string> {
  mkdirSync(temporary, { recursive: true });
  storybookOutput = mkdtempSync(join(temporary, 'dev-dependencies-storybook-'));
  const run = Bun.spawn(
    [storybook, 'build', '--config-dir', join(app, '.storybook'), '--output-dir', storybookOutput],
    { cwd: app, stdout: 'pipe', stderr: 'pipe', env: { ...process.env, CI: '1', STORYBOOK_DISABLE_TELEMETRY: '1' } },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ]);
  expect(code, `${stdout}\n${stderr}`).toBe(0);
  return storybookOutput;
}

afterAll(async () => {
  await cleanupAll([
    { label: 'Optimizer browser', run: async () => (await browser)?.close() },
    { label: 'Forced dev server', run: () => server?.stop(), timeoutMs: 18_000 },
    {
      label: 'Static Storybook',
      run: async () => {
        await staticServer?.stop(true);
        if (storybookOutput) rmSync(storybookOutput, { recursive: true, force: true });
      },
    },
  ]);
});

test('the cold client optimizer serves first page loads without reloads or unresolved dependencies', async () => {
  const origin = await launchForcedDevServer();
  for (const path of paths) {
    await withPage(async (page) => {
      let loadEvents = 0;
      page.on('load', () => loadEvents++);
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      expect(loadEvents, path).toBe(1);
    });
  }

  const output = server?.diagnostics() ?? '';
  expect(output).not.toMatch(/Failed to resolve dependency|Cannot optimize dependency/i);
  expect(output).not.toMatch(/optimized dependencies changed\. reloading/i);
}, 900_000);

test('Storybook builds and serves a page story with the development optimizer configuration', async () => {
  const output = await buildStorybook();
  staticServer = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const file = resolve(output, `.${pathname}`);
      if (file !== output && !file.startsWith(`${output}${sep}`))
        return new Response('Not found', { status: 404 });
      const target = Bun.file(file);
      return (await target.exists()) ? new Response(target) : new Response('Not found', { status: 404 });
    },
  });
  const origin = `http://127.0.0.1:${staticServer.port}`;
  const response = await fetch(`${origin}/index.json`);
  expect(response.ok).toBe(true);
  const index = (await response.json()) as {
    entries: Record<string, { id: string; type: string }>;
  };
  const id = 'pages-discovery-home--signed-out';
  expect(index.entries[id]).toMatchObject({ id, type: 'story' });
  await withPage(async (page) => {
    await page.goto(`${origin}/iframe.html?id=${id}&viewMode=story`, { waitUntil: 'networkidle' });
    await page.getByRole('main').waitFor();
  });
}, 900_000);
