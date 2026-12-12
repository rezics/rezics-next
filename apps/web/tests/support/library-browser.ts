import type { test as registerTest } from 'bun:test';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions } from 'playwright';
import { startDevServer, type DevServerHandle, type DevServerOptions } from './dev-server.ts';
import { cleanupAll, withCleanup } from './server-custody.ts';

// Each file owns a separate listener, Vite handle and browser. Never share cookies or contexts.
export function libraryBrowserSuite(
  bunTest: typeof registerTest,
  fake: { url: URL; stop(closeConnections: boolean): unknown },
  clientEnv: NodeJS.ProcessEnv,
  startup: Pick<DevServerOptions, 'warmUpPaths' | 'firstPath' | 'javaScriptEnabled'> = { warmUpPaths: [] },
) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let started: Promise<string> | undefined;
  let server: DevServerHandle | undefined;
  let browser: Browser | undefined;
  let browserLaunch: Promise<Browser> | undefined;
  let browserClosing: Promise<void> | undefined;
  let cleanupPromise: Promise<void> | undefined;
  const ownedContexts = new Set<BrowserContext>();
  const pendingContextSetups = new Set<Promise<unknown>>();
  const contextClosures = new WeakMap<BrowserContext, Promise<void>>();
  const failedContextSetups = new WeakSet<BrowserContext>();

  function site(): Promise<string> {
    if (signal.aborted) return Promise.reject(new Error('Site startup requested after suite teardown began'));
    return (started ??= startDevServer({
      signal,
      env: { ...clientEnv, KERNEL_ORIGIN: fake.url.origin, AUTH_ISSUER: `${fake.url.origin}/auth` },
      ...startup,
    }).then(async (running) => {
      if (signal.aborted) {
        await running.stop();
        throw new DOMException('The dev server startup was aborted', 'AbortError');
      }
      server = running;
      return running.origin;
    }));
  }

  function test(name: string, operation: () => unknown | PromiseLike<unknown>, timeoutMs?: number) {
    return bunTest(
      name,
      async () => {
        const before = new Set(ownedContexts);
        await withCleanup(operation, [
          {
            label: `${name} browser contexts`,
            timeoutMs: 6000,
            run() {
              const current = [...ownedContexts].filter(
                (context) => !before.has(context) && !failedContextSetups.has(context),
              );
              return cleanupAll(
                current.map((context) => ({
                  label: 'browser context',
                  run: () => closeContextAttempt(context),
                  timeoutMs: 5500,
                })),
              );
            },
          },
        ]);
      },
      timeoutMs,
    );
  }

  function closeContextAttempt(context: BrowserContext): Promise<void> {
    let closing = contextClosures.get(context);
    if (!closing) {
      closing = cleanupAll([{ label: 'browser context', run: () => context.close(), timeoutMs: 5000 }]);
      contextClosures.set(context, closing);
      void closing.then(
        () => ownedContexts.delete(context),
        () => {},
      );
    }
    return closing;
  }

  async function closeContext(context: BrowserContext): Promise<void> {
    // Report cached close failures with the original assertion in the test wrapper.
    await closeContextAttempt(context).catch(() => {});
  }

  function closeBrowserHandle(instance: Browser): Promise<void> {
    browserClosing ??= cleanupAll([{ label: 'Playwright browser', run: () => instance.close(), timeoutMs: 5000 }]);
    void browserClosing.catch(() => {});
    return browserClosing;
  }

  function launchBrowser(): Promise<Browser> {
    if (signal.aborted) return Promise.reject(new Error('Browser launch requested after suite teardown began'));
    browserLaunch ??= chromium.launch().then(async (instance) => {
      browser = instance;
      if (signal.aborted) {
        await closeBrowserHandle(instance);
        throw new Error('Browser launch completed after suite teardown began');
      }
      return instance;
    });
    void browserLaunch.catch(() => {});
    return browserLaunch;
  }

  async function withBrowserContext<T>(
    options: BrowserContextOptions,
    prepare: (context: BrowserContext) => Promise<T>,
  ): Promise<{ context: BrowserContext; value: T }> {
    let context: BrowserContext | undefined;
    let complete = false;
    const operation = withCleanup(async () => {
      const instance = await launchBrowser();
      context = await instance.newContext(options);
      ownedContexts.add(context);
      if (signal.aborted) throw new Error('Browser context opened after suite teardown began');
      const value = await prepare(context);
      if (signal.aborted) throw new Error('Browser context setup completed after suite teardown began');
      complete = true;
      return { context, value };
    }, [
      {
        label: 'partial browser context setup',
        run: () => (complete || !context ? undefined : closeContextAttempt(context)),
        timeoutMs: 6000,
      },
    ]);
    pendingContextSetups.add(operation);
    try {
      return await operation;
    } catch (error) {
      if (context) failedContextSetups.add(context);
      throw error;
    } finally {
      pendingContextSetups.delete(operation);
    }
  }

  async function closeBrowser(): Promise<void> {
    let instance = browser;
    if (!instance && browserLaunch) {
      try {
        instance = await browserLaunch;
      } catch {
        instance = browser;
      }
    }
    if (instance) await closeBrowserHandle(instance);
  }

  function cleanupSuite(): Promise<void> {
    return (cleanupPromise ??= (async () => {
      lifetime.abort();
      const pending = started;
      await withCleanup(
        () =>
          cleanupAll([
            ...[...ownedContexts].map((context, index) => ({
              label: `browser context ${index + 1}`,
              run: () => closeContextAttempt(context),
              timeoutMs: 6000,
            })),
            ...[...pendingContextSetups].map((setup, index) => ({
              label: `pending browser context setup ${index + 1}`,
              run: () => setup,
              timeoutMs: 7000,
            })),
            {
              label: 'pending Vite startup',
              timeoutMs: 15_000,
              async run() {
                if (!pending || server) return;
                try {
                  await pending;
                } catch (error) {
                  if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
                }
              },
            },
          ]),
        [
          { label: 'Playwright browser', run: closeBrowser, timeoutMs: 7000 },
          { label: 'fake API listener', run: () => fake.stop(true), timeoutMs: 7000 },
          { label: 'Vite process group', run: () => server?.stop(), timeoutMs: 8000 },
        ],
      );
    })());
  }

  return { test, site, withBrowserContext, closeContext, closeContextAttempt, cleanupSuite };
}
