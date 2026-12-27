import { expect, test } from 'bun:test';
import { fetchLiveBuild, runDeployment } from '../scripts/storybook-deploy.ts';

test('waits for Cloudflare propagation after activating a version', async () => {
  const commit = 'a'.repeat(40);
  const previous = 'b'.repeat(40);
  const events: string[] = [];
  let liveReads = 0;
  await runDeployment({
    dryRun: false,
    commit,
    build: async () => {},
    cf: async (args) => {
      events.push(args.slice(0, 3).join(' '));
      return args[1] === 'versions' ? 'Worker Version ID: a3105764-f90a-49d2-ae80-40ce98bfed45' : 'deployed';
    },
    fetchBuild: async () => {
      events.push('read live revision');
      liveReads++;
      if (liveReads <= 2) return { commit: previous };
      if (liveReads === 3) throw new Error('HTTP 503');
      return { commit };
    },
    waitForLiveBuildRetry: async () => {
      events.push('wait');
    },
    isTreeClean: async () => [],
    print: (line) => {
      if (line.startsWith('Published')) events.push(line);
    },
  });
  expect(events).toEqual([
    'read live revision',
    'workers versions create',
    'workers deployments create',
    'read live revision',
    'wait',
    'read live revision',
    'wait',
    'read live revision',
    'Published a3105764-f90a-49d2-ae80-40ce98bfed45',
  ]);
});

test('a matching commit cannot hide a stale child preview, missing runtime or unstyled preview', async () => {
  const commit = 'a'.repeat(40);
  const artifactIdentity = 'b'.repeat(64);
  let stage = 'stale';
  const observe = () =>
    fetchLiveBuild(async ({ pathname }) => {
      if (pathname === '/build.json') return Response.json({ commit, artifactIdentity });
      if (pathname.endsWith('/iframe')) {
        const id = pathname === '/ui/iframe' && stage === 'stale' ? 'old' : artifactIdentity;
        return new Response(`<script data-rezics-preview="${id}"></script>
      <script type="module" crossorigin src="./assets/iframe-entry.js"></script>
      <link rel="modulepreload" crossorigin href="./assets/iframe-runtime.js">
      <link rel="stylesheet" crossorigin href="./assets/iframe-theme.css">`);
      }
      if (pathname.endsWith('.css')) {
        if (stage === 'unstyled' && pathname.startsWith('/account/'))
          return new Response('<html>', { headers: { 'content-type': 'text/html' } });
        return new Response('body {}', { headers: { 'content-type': 'text/css' } });
      }
      if (pathname === '/account/assets/iframe-runtime.js') {
        if (stage === 'missing') return new Response(null, { status: 404 });
        if (stage === 'fallback') return new Response('<html>', { headers: { 'content-type': 'text/html' } });
      }
      return new Response('export {};', { headers: { 'content-type': 'text/javascript' } });
    });
  await expect(observe()).rejects.toThrow('Stale preview at /ui/iframe');
  stage = 'missing';
  await expect(observe()).rejects.toThrow('HTTP 404 for /account/assets/iframe-runtime.js');
  stage = 'fallback';
  await expect(observe()).rejects.toThrow('Invalid preview module at /account/assets/iframe-runtime.js');
  stage = 'unstyled';
  await expect(observe()).rejects.toThrow('Invalid preview stylesheet at /account/assets/iframe-theme.css');
  stage = 'ready';
  expect(await observe()).toEqual({ commit });
});
