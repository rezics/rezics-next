import { afterAll, expect, test } from 'bun:test';
import { startDevServer } from './support/dev-server.ts';
import { join, resolve } from 'node:path';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { createStoryRecordedKernelFetch, storyViewerId } from '../src/kernel/fake';
import {
  interfaceRealmAddress,
  interfaceRealmHome,
  interfaceRealmId,
  interfaceRealmTitle,
  newestRealmDiscussions,
} from '../src/kernel/fake/realm-home-interface';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import collection from '../src/kernel/recorded/library-collection.json';
import { threadHref } from '../src/threads/thread-href';
import { cleanupAll, withCleanup } from './support/server-custody.ts';

const app = join(import.meta.dir, '..');
const root = resolve(app, '../..');
const timeout = 300_000;
const sessionCookie = '__Host-rezics_session';
const sessionId = 'a'.repeat(43);
const readerCredential = 'Bearer anonymous-reads-reader';
const realmPath = `/en/realms/by-address/${interfaceRealmAddress}`;
const addressRead = `/v1/realmAddresses/${interfaceRealmAddress}`;
const realmRead = `/v1/realms/${interfaceRealmId}`;
const homeRead = `${realmRead}/home`;
const discussion = newestRealmDiscussions[0]!;
const collectionId = collection.collection.id;
const threadPath = `/en${threadHref(discussion)}`;
const privateThreadId = '01a17a3b-09b4-77bf-a24b-1234ebeab5c3';
const privateThreadTitle = 'Members-only letters';
const privateThreadPath = `/en${threadHref({ id: privateThreadId, title: privateThreadTitle })}`;
const sessionCookieHeader = `${sessionCookie}=${sessionId}`;

type KernelCall = { path: string; authorization: string | null; ownerManagement: boolean };
const kernelCalls: KernelCall[] = [];
let sessionReads = 0;
let credentialReads = 0;
let realmAccess: 'public' | 'member' | 'non-member' = 'public';
let realmHasNoAddress = false;
let privateThreadAccess: 'member' | 'non-member' = 'member';
const recorded = createStoryRecordedKernelFetch();

const platformClosed = {
  type: 'https://rezics.com/problems/platform_closed',
  title: 'Platform Closed',
  status: 403,
  code: 'platform_closed',
  retryable: false,
  effect_status: 'not_applied',
  request_id: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
};
const notFound = {
  type: 'https://rezics.com/problems/not_found',
  title: 'Not Found',
  status: 404,
  code: 'not_found',
  retryable: false,
  effect_status: 'not_applicable',
  request_id: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
};

const kernel = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/session-read') {
      sessionReads += 1;
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/credential-read') {
      credentialReads += 1;
      return new Response(null, { status: 204 });
    }
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });

    const authorization = request.headers.get('authorization');
    kernelCalls.push({
      path: url.pathname,
      authorization,
      ownerManagement: url.searchParams.get('ownerManagement') === 'true',
    });

    if (url.pathname === addressRead && realmAccess !== 'public') {
      if (authorization !== readerCredential || realmAccess !== 'member')
        return Response.json(platformClosed, {
          status: 403,
          headers: { 'content-type': 'application/problem+json' },
        });
    }
    if (realmHasNoAddress && (url.pathname === realmRead || url.pathname === homeRead)) {
      const home = interfaceRealmHome(authorization === readerCredential);
      const realm = { ...home.realm, address: null };
      return Response.json(url.pathname === realmRead ? { realm } : { ...home, realm });
    }
    if (url.pathname === `/v1/threads/${privateThreadId}/reading-page`) {
      if (authorization !== readerCredential || privateThreadAccess !== 'member')
        return Response.json(notFound, { status: 404, headers: { 'content-type': 'application/problem+json' } });
      const firstPost = { ...discussion.firstPost, authorId: storyViewerId, threadId: privateThreadId };
      const page = authoredReadingPage({
        ...discussion,
        id: privateThreadId,
        title: privateThreadTitle,
        authorId: storyViewerId,
        firstPost,
      });
      page.viewer = { kind: 'account', id: storyViewerId };
      page.actions = {
        state: 'current',
        retryable: false,
        reply: { state: 'available' },
        references: [
          {
            type: 'content.post',
            id: firstPost.id,
            state: 'current',
            sourceRevisionId: firstPost.revisionId,
            operations: [{ action: 'post:revise', operationId: 'post.revise', state: 'available' }],
          },
        ],
      };
      page.currentness.actions = 'current';
      return Response.json(page);
    }
    return recorded(request);
  },
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;
let directory: string | undefined;
type ResourceScope = 'suite' | 'test';
type OwnedResource = { label: string; scope: ResourceScope; close: () => Promise<void> };
type ResourceLease<T> = OwnedResource & { value: Promise<T> };
const resources = new Set<OwnedResource>();
const resourceByValue = new WeakMap<object, OwnedResource>();
let browserLease: ResourceLease<Browser> | undefined;
let teardownStarted = false;

function ownResource<T extends object>(
  label: string,
  scope: ResourceScope,
  create: () => T | PromiseLike<T>,
  dispose: (resource: T) => unknown | PromiseLike<unknown>,
): ResourceLease<T> {
  if (teardownStarted) throw new Error(`${label} acquisition began after suite teardown`);
  let resource: T | undefined;
  let closing: Promise<void> | undefined;
  let lease!: ResourceLease<T>;
  const value = Promise.resolve()
    .then(create)
    .then((created) => {
      resource = created;
      resourceByValue.set(created, lease);
      if (teardownStarted) void lease.close().catch(() => {});
      return created;
    });
  void value.catch(() => {});
  const close = () =>
    (closing ??= (async () => {
      let current = resource;
      if (current === undefined) {
        try {
          current = await value;
        } catch {
          resources.delete(lease);
          return;
        }
      }
      await dispose(current);
      resources.delete(lease);
    })());
  lease = { label, scope, value, close };
  resources.add(lease);
  return lease;
}

function browserForTest(): Promise<Browser> {
  if (teardownStarted) throw new Error('Anonymous-reads browser acquisition began after suite teardown');
  browserLease ??= ownResource(
    'Anonymous-reads browser',
    'suite',
    () => chromium.launch(),
    (browser) => browser.close(),
  );
  return browserLease.value;
}

function resourceCleanupActions(scope?: ResourceScope, after?: Set<OwnedResource>) {
  return [...resources]
    .filter(
      (resource) => (scope === undefined || resource.scope === scope) && (after === undefined || !after.has(resource)),
    )
    .map((resource) => ({ label: resource.label, run: resource.close, timeoutMs: 6000 }));
}

async function closeContext(context: BrowserContext): Promise<void> {
  const resource = resourceByValue.get(context);
  await (resource ? resource.close() : context.close());
}

function lifetimeTest(name: string, operation: () => void | Promise<void>, timeoutMs?: number): void {
  const run = async () => {
    const existing = new Set(resources);
    await withCleanup(operation, [
      {
        label: 'Anonymous-reads test browser contexts',
        run: () => cleanupAll(resourceCleanupActions('test', existing)),
        timeoutMs: 8000,
      },
    ]);
  };
  if (timeoutMs === undefined) test(name, run);
  else test(name, run, timeoutMs);
}
function reset() {
  realmHasNoAddress = false;
  realmAccess = 'public';
  privateThreadAccess = 'member';
  kernelCalls.length = 0;
  sessionReads = 0;
  credentialReads = 0;
}

function site(): Promise<string> {
  return (started ??= (async () => {
    try {
      if (teardownStarted) throw new Error('Anonymous-reads Vite acquisition began after suite teardown');
      await mkdir(join(root, '.temp'), { recursive: true });
      directory = await mkdtemp(join(root, '.temp/anonymous-reads-'));
      const config = join(directory, 'vite.config.ts');
      const sessionReadUrl = `${kernel.url.origin}/session-read`;
      const credentialReadUrl = `${kernel.url.origin}/credential-read`;
      await Bun.write(
        config,
        `
      import { resolveWebViteConfig } from ${JSON.stringify(pathToFileURL(join(app, 'tests/support/vite-config.ts')).href)};
      export default async (env) => {
        const config = await resolveWebViteConfig(env, ${JSON.stringify(app)});
        return { ...config, cacheDir: ${JSON.stringify(join(directory, 'cache'))}, plugins: [...(config.plugins ?? []), {
        name: 'anonymous-reads-session-fixture', enforce: 'pre',
        transform(code, id) {
          if (!id.endsWith('/src/session/store.ts')) return;
          return code
            .replace(
              'async signedIn(): Promise<{ signedIn: boolean; subject?: string; csrfToken: string | null }> {',
              'async signedIn(): Promise<{ signedIn: boolean; subject?: string; csrfToken: string | null }> { await fetch(${JSON.stringify(sessionReadUrl)}); return { signedIn: true, subject: ${JSON.stringify(storyViewerId)}, csrfToken: "anonymous-reads-csrf" };',
            )
            .replace(
              'credential(): Promise<Credential> {',
              'credential(): Promise<Credential> { return fetch(${JSON.stringify(credentialReadUrl)}).then(() => ({ status: "active", subject: ${JSON.stringify(storyViewerId)}, accessToken: "anonymous-reads-reader", csrfToken: "anonymous-reads-csrf" }));',
            );
        }
      }] };
      };
      `,
      );
      if (teardownStarted) throw new Error('Anonymous-reads Vite acquisition began after suite teardown');
      const running = await startDevServer({
        exclusive: true,
        cwd: app,
        command: ({ port }) => [
          'bun',
          'run',
          'dev',
          '--config',
          config,
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--strictPort',
        ],
        env: {
          KERNEL_ORIGIN: kernel.url.origin,
          PUBLIC_ORIGIN: 'http://localhost:0',
          AUTH_ISSUER: `${kernel.url.origin}/auth`,
          WEBSITE_CLIENT_ID: 'rezics-anonymous-reads',
          WEBSITE_CLIENT_KEY: JSON.stringify({ kty: 'EC', crv: 'P-256', d: 'fixture', kid: 'anonymous-reads' }),
          API_RESOURCE: 'https://api.rezics.test',
          WEBSITE_SCOPES: 'media:create media:read media:complete media:erase',
        },
        warmUpPaths: [],
      });
      server = running;
      return running.origin;
    } catch (error) {
      if (server) {
        await withCleanup(async () => {
          throw error;
        }, [{ label: 'Anonymous-reads Vite startup', run: () => server!.stop(), timeoutMs: 7000 }]);
      } else if (directory) {
        const partialDirectory = directory;
        await withCleanup(async () => {
          throw error;
        }, [
          {
            label: 'Partial anonymous-reads Vite fixture directory',
            run: async () => {
              await rm(partialDirectory, { recursive: true, force: true });
              if (directory === partialDirectory) directory = undefined;
            },
            timeoutMs: 5000,
          },
        ]);
      }
      throw error;
    }
  })());
}

async function browserPage(origin: string, mode: 'anonymous' | 'session'): Promise<Page> {
  const existing = new Set(resources);
  try {
    const browser = await browserForTest();
    const lease = ownResource(
      'Anonymous-reads browser context',
      'test',
      () => browser.newContext(),
      (context) => context.close(),
    );
    const context = await lease.value;
    if (mode === 'session') {
      const cookieUrl = new URL(origin);
      cookieUrl.protocol = 'https:';
      await context.addCookies([
        { name: sessionCookie, value: sessionId, url: cookieUrl.href, secure: true, sameSite: 'Lax' },
      ]);
    }
    const page = await context.newPage();
    // Keep session counts scoped to page data reads; cover authorization has its own session path.
    const appOrigin = new URL(origin).origin;
    await page.route(
      (url) => url.origin === appOrigin && url.pathname.startsWith('/media/'),
      (route) => route.abort(),
    );
    return page;
  } catch (error) {
    await withCleanup<Page>(async () => {
      throw error;
    }, [
      {
        label: 'Partial anonymous-reads browser setup',
        run: () => cleanupAll(resourceCleanupActions('test', existing)),
        timeoutMs: 8000,
      },
    ]);
    throw error;
  }
}

afterAll(async () => {
  teardownStarted = true;
  await withCleanup(
    () =>
      withCleanup(
        () => cleanupAll(resourceCleanupActions('test')),
        [
          ...resourceCleanupActions('suite'),
          { label: 'Anonymous-reads Vite server', run: () => server?.stop(), timeoutMs: 7000 },
          { label: 'Anonymous-reads kernel fake', run: () => kernel.stop(true), timeoutMs: 5000 },
        ],
      ),
    [
      {
        label: 'Anonymous-reads generated Vite config and cache directory',
        run: async () => {
          if (!directory) return;
          await started?.catch(() => {});
          if (!directory) return;
          const ownedDirectory = directory;
          await rm(ownedDirectory, { recursive: true, force: true });
          if (directory === ownedDirectory) directory = undefined;
        },
        timeoutMs: 5000,
      },
    ],
  );
});

function authorizations(path: string) {
  return kernelCalls.filter((call) => call.path === path).map((call) => call.authorization);
}

lifetimeTest(
  'public Realm, thread and collection documents ignore session cookies and send no credentials',
  async () => {
    const origin = await site();
    const idPath = `/en/realms/${interfaceRealmId}`;
    for (const path of [realmPath, idPath, threadPath, `/en/collections/${collectionId}`]) {
      reset();
      realmHasNoAddress = path === idPath;
      const response = await fetch(`${origin}${path}`, { headers: { cookie: sessionCookieHeader }, redirect: 'manual' });
      expect(response.status, path).toBe(200);
      await response.arrayBuffer();
      expect(sessionReads).toBe(0);
      expect(credentialReads).toBe(0);
      expect(kernelCalls.length).toBeGreaterThan(0);
      expect(kernelCalls.every((call) => call.authorization === null)).toBe(true);
    }
  },
  timeout,
);

lifetimeTest(
  'hydrating a public Realm reuses the anonymous address and Home reads',
  async () => {
    const origin = await site();
    reset();
    const page = await browserPage(origin, 'anonymous');
    const response = await page.goto(`${origin}${realmPath}`);
    expect(response?.status()).toBe(200);
    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('heading', { level: 1, name: interfaceRealmTitle }).waitFor();
    await page.waitForLoadState('networkidle');
    expect(authorizations(addressRead)).toEqual([null]);
    expect(authorizations(homeRead)).toEqual([null]);
    expect(sessionReads).toBe(0);
    expect(credentialReads).toBe(0);
  },
  timeout,
);

lifetimeTest(
  'Realm membership comes from one personal Home read after anonymous rendering by address or ID',
  async () => {
    const origin = await site();
    for (const byId of [true, false]) {
      reset();
      realmHasNoAddress = byId;
      const page = await browserPage(origin, 'session');
      await page.goto(`${origin}${byId ? `/en/realms/${interfaceRealmId}` : realmPath}`);
      await page.getByRole('button', { name: 'Joined', exact: true }).waitFor();
      await page.waitForLoadState('networkidle');
      expect(authorizations(byId ? realmRead : addressRead)).toEqual([null, readerCredential]);
      expect(authorizations(homeRead)).toEqual([null, readerCredential]);
      expect(sessionReads).toBe(1);

      if (!byId) {
        await page.getByRole('link', { name: discussion.title, exact: true }).click();
        await page.waitForURL((url) => url.pathname === threadPath);
        await page.getByRole('heading', { level: 1, name: discussion.title }).waitFor();
        await page.waitForLoadState('networkidle');
        expect(authorizations(`/v1/threads/${discussion.id}/reading-page`)).toEqual([null, readerCredential]);
      }
      await closeContext(page.context());
    }
  },
  timeout,
);

lifetimeTest(
  'a signed-in collection loads curator controls after hydration without rereading on the server',
  async () => {
    const origin = await site();
    reset();
    const page = await browserPage(origin, 'session');
    await page.goto(`${origin}/en/collections/${collectionId}`);
    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('heading', { level: 1, name: collection.collection.title }).waitFor();
    await page.waitForLoadState('networkidle');
    const path = `/v1/collections/${collectionId}`;
    expect(authorizations(path)).toEqual([null, readerCredential]);
    // Public member rows stay anonymous. Personal viewer facts come from a separate read.
    expect(authorizations(`${path}/members`)).toEqual([null, null, readerCredential]);
    expect(kernelCalls.some((call) => call.ownerManagement)).toBe(false);
    await page.getByRole('button', { name: 'More actions', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await page.getByRole('textbox', { name: 'Title' }).waitFor();
    await page.waitForLoadState('networkidle');
    expect(kernelCalls.filter((call) => call.ownerManagement)).toEqual([
      { path, authorization: readerCredential, ownerManagement: true },
    ]);
    expect(authorizations(`${path}/members`)).toEqual([null, null, readerCredential, readerCredential]);
    expect(sessionReads).toBe(1);
    await closeContext(page.context());
  },
  timeout,
);

lifetimeTest(
  'only an admitted reader can reach Realm Home after a closed anonymous address read',
  async () => {
    const origin = await site();
    for (const access of ['member', 'non-member'] as const) {
      reset();
      realmAccess = access;
      const page = await browserPage(origin, 'session');
      const response = await page.goto(`${origin}${realmPath}`);
      await page.locator('html[data-hydrated]').waitFor();
      const member = access === 'member';
      const main = page.locator('main');
      await main.getByRole('heading', { level: 1, name: member ? interfaceRealmTitle : 'Not open yet' }).waitFor();
      await page.waitForLoadState('networkidle');
      expect(response?.status()).toBe(403);
      expect(authorizations(addressRead)).toEqual([null, readerCredential]);
      expect(authorizations(homeRead)).toEqual(member ? [readerCredential] : []);
      expect(sessionReads).toBe(1);
      if (!member) {
        expect(credentialReads).toBe(1);
        expect(await main.innerText()).not.toContain(interfaceRealmTitle);
        expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
      }
      await closeContext(page.context());
    }
  },
  timeout,
);

lifetimeTest(
  'a not-found thread becomes visible for a signed-in reader, with at most one reread',
  async () => {
    const origin = await site();
    reset();
    const page = await browserPage(origin, 'session');
    const response = await page.goto(`${origin}${privateThreadPath}`);
    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('heading', { name: privateThreadTitle }).waitFor();
    await page
      .locator(`#thread-${privateThreadId}`)
      .getByRole('button', { name: 'More actions', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'Edit' }).waitFor();
    await page.waitForLoadState('networkidle');
    expect(response?.status()).toBe(404);
    expect(authorizations(`/v1/threads/${privateThreadId}/reading-page`)).toEqual([null, readerCredential]);
    expect(sessionReads).toBe(1);
    await closeContext(page.context());
  },
  timeout,
);

lifetimeTest(
  'a not-found thread stays not found for a signed-in reader without access, with only one reread',
  async () => {
    const origin = await site();
    reset();
    privateThreadAccess = 'non-member';
    const page = await browserPage(origin, 'session');
    const response = await page.goto(`${origin}${privateThreadPath}`);
    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('heading', { name: 'Page not found' }).waitFor();
    await page.waitForLoadState('networkidle');
    expect(response?.status()).toBe(404);
    expect(authorizations(`/v1/threads/${privateThreadId}/reading-page`)).toEqual([null, readerCredential]);
    expect(sessionReads).toBe(1);
    expect(credentialReads).toBe(1);
    expect(await page.locator('main').innerText()).not.toContain(privateThreadTitle);
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
    await closeContext(page.context());
  },
  timeout,
);

lifetimeTest('closed and not-found pages return their real status and robots noindex', async () => {
  const origin = await site();
  reset();
  realmAccess = 'non-member';
  const closed = await fetch(`${origin}${realmPath}`, {
    headers: { cookie: sessionCookieHeader },
  });
  expect(closed.status).toBe(403);
  expect(authorizations(addressRead)).toEqual([null]);
  expect(authorizations(homeRead)).toEqual([]);
  expect(await closed.text()).toMatch(/name="robots"[^>]*content="noindex"|content="noindex"[^>]*name="robots"/);
  expect(sessionReads).toBe(0);
  expect(credentialReads).toBe(0);

  reset();
  const missing = await fetch(`${origin}/en/route-that-does-not-exist`);
  expect(missing.status).toBe(404);
  expect(await missing.text()).toMatch(/name="robots"[^>]*content="noindex"|content="noindex"[^>]*name="robots"/);
});
