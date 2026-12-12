import { expect } from 'bun:test';
import { createHash } from 'node:crypto';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { currentNativeLifecycle } from './lifecycle.ts';

const shell = '/studio-offline/';
const worker = shell + 'worker.js';
const prefix = 'rezics-studio-offline-';
const expectPage = browserExpect.configure({ timeout: 45_000 });

export type StudioGeneration = { cache: string; document: string; script: string };

function generation(document: string, template: string): StudioGeneration {
  const cache =
    prefix +
    createHash('sha256')
      .update(JSON.stringify([document, template]))
      .digest('hex');
  return { cache, document, script: template.replace('const cacheName = "";', `const cacheName = "${cache}";`) };
}

/** Switch the scoped HTTP responses at the private browser bridge. Page routing misses worker script updates. */
export async function stageStudioUpdate(origin: string) {
  const lifecycle = currentNativeLifecycle();
  if (!lifecycle) throw new Error('Studio update requires the native test lifecycle');
  const nativeFetch = globalThis.fetch;
  const read = async (path: string) => {
    const response = await nativeFetch(origin + path, { redirect: 'error' });
    expect(response.status).toBe(200);
    return response.text();
  };
  const script = await read(worker);
  const document = await read(shell);
  const template = script.replace(/^const cacheName = .*;$/m, 'const cacheName = "";');
  const candidate = generation(document, template);
  expect(candidate.script).toBe(script);
  // A differs by one public HTML tag. B is the exact production build, including its worker.
  const active = generation(document.replace('<head>', '<head><meta name="previous-shell" content="A">'), template);
  expect(active.cache).not.toBe(candidate.cache);
  const paths: string[] = JSON.parse(script.match(/const assets = new Set\((.*)\);/)?.[1] ?? '[]');
  const entry = document.match(/<script type="module" src="([^"]+)"/)?.[1];
  if (!entry || !paths.includes(entry)) throw new Error('Missing required Studio editor script');
  expect(paths[0]).toBe(shell);
  for (const path of paths.slice(1)) expect(path).toMatch(/^\/studio-offline\/assets\/[\w./-]+$/);
  expect(paths.filter((path) => /\/data-.*\.js$/.test(path))).toHaveLength(1);
  expect(paths.filter((path) => /\/messages-.*\.js$/.test(path))).toHaveLength(1);

  let serving = active;
  let release = Promise.withResolvers<void>();
  let held = false;
  let fail = true;
  const transfers: { path: string; bytes: number; status: number }[] = [];
  const close = () => {
    release.resolve();
    globalThis.fetch = nativeFetch;
  };
  const unregister = lifecycle.register({ label: 'Studio offline HTTP responses', close, force: close });
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    // The native bridge forwards absolute URL objects. Leave all other requests, including Auth, alone.
    if (!(input instanceof URL) || input.origin !== origin || !input.pathname.startsWith(shell))
      return nativeFetch(input, init);
    const path = input.pathname + input.search;
    const version = serving;
    let response: Response;
    if (path === entry && fail) {
      held = true;
      await release.promise;
      response = new Response('Unavailable', { status: 503 });
    } else {
      response = await nativeFetch(input, init);
      if (version === active && (path === worker || path === shell) && response.status === 200) {
        const headers = new Headers(response.headers);
        for (const key of ['content-length', 'content-encoding', 'etag', 'last-modified']) headers.delete(key);
        headers.set('cache-control', 'no-cache');
        await response.body?.cancel();
        response = new Response(path === worker ? version.script : version.document, { headers });
      }
    }
    transfers.push({ path, bytes: (await response.clone().arrayBuffer()).byteLength, status: response.status });
    return response;
  }) as typeof fetch;

  return {
    active,
    candidate,
    publish() {
      serving = candidate;
      held = false;
      fail = true;
      release = Promise.withResolvers<void>();
      transfers.length = 0;
    },
    async expectHeld(page: Page) {
      await expectPage.poll(() => held, { message: 'Worker requested the held editor script' }).toBe(true);
      await expectPage
        .poll(() =>
          page.evaluate(
            async ({ cache, shell }) => {
              const registration = await navigator.serviceWorker.getRegistration(shell);
              if (registration?.installing?.state !== 'installing') return false;
              return Boolean(await caches.match(shell, { cacheName: cache }));
            },
            { cache: serving.cache, shell },
          ),
        )
        .toBe(true);
      console.info('Studio offline installation', {
        active: serving === active ? null : active.cache,
        installing: serving.cache,
      });
    },
    interrupt() {
      release.resolve();
    },
    async expectFailed(page: Page) {
      console.info('Studio offline interrupted ' + JSON.stringify({ failed: serving.cache, transfers }));
      expect(transfers.filter((item) => item.path === entry).map((item) => item.status)).toEqual([503]);
      expect(await studioCaches(page)).toEqual(serving === active ? [] : [active.cache]);
    },
    // Keep the entry unavailable through the offline reopen. Only measure downloads from the explicit retry.
    restoreEntry() {
      fail = false;
      transfers.length = 0;
    },
    async expectReady(page: Page) {
      await expectPage.poll(() => studioCaches(page)).toEqual([serving.cache]);
      const cached = await page.evaluate(
        async ({ cache, shell }) => {
          const registration = await navigator.serviceWorker.getRegistration(shell);
          const entries = await (await caches.open(cache)).keys();
          return {
            scope: registration?.scope,
            state: registration?.active?.state,
            script: registration?.active?.scriptURL,
            controlled: navigator.serviceWorker.controller !== null,
            paths: entries.map((request) => request.url).sort(),
          };
        },
        { cache: serving.cache, shell },
      );
      expect(cached).toEqual({
        scope: origin + shell,
        state: 'activated',
        script: origin + worker,
        controlled: false,
        paths: paths.map((path) => origin + path).sort(),
      });
      const resources = transfers.filter((item) => item.path !== worker);
      expect(resources.map((item) => item.path).sort()).toEqual([...paths].sort());
      expect(resources.every(({ status, bytes }) => status === 200 && bytes > 0)).toBe(true);
      const decodedBytes = resources.reduce((total, item) => total + item.bytes, 0);
      console.info(
        'Studio offline preparation ' +
          JSON.stringify({
            active: serving.cache,
            resources: resources.length,
            decodedBytes,
            transfers,
          }),
      );
      expect(decodedBytes).toBeLessThan(8_120_000);
    },
    close() {
      close();
      unregister();
    },
  };
}

async function studioCaches(page: Page) {
  return page.evaluate(async (prefix) => (await caches.keys()).filter((key) => key.startsWith(prefix)), prefix);
}

export async function expectStudioController(page: Page, version: StudioGeneration) {
  const control = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const controller = navigator.serviceWorker.controller;
    return {
      scope: registration?.scope,
      active: controller !== null && controller === registration?.active,
      state: controller?.state,
      script: controller?.scriptURL,
      previous: Boolean(document.querySelector('meta[name="previous-shell"]')),
    };
  });
  const origin = new URL(page.url()).origin;
  expect(control).toEqual({
    scope: origin + shell,
    active: true,
    state: 'activated',
    script: origin + worker,
    previous: version.document.includes('name="previous-shell"'),
  });
  console.info('Studio offline bookmark controlled by ' + version.cache);
}
