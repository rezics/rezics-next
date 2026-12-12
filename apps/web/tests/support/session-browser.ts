import type { test as bunTest } from 'bun:test';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions } from 'playwright';
import { cleanupAll, withCleanup, type CleanupAction } from './server-custody.ts';

type ResourceScope = 'suite' | 'test';
type OwnedResource = { label: string; scope: ResourceScope; close: () => Promise<void> };
type ResourceLease<T> = OwnedResource & { value: Promise<T> };

export function sessionBrowser(test: typeof bunTest, suite: string) {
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
    if (teardownStarted) throw new Error(`${suite} browser acquisition began after suite teardown`);
    browserLease ??= ownResource(
      `${suite} browser`,
      'suite',
      () => chromium.launch(),
      (browser) => browser.close(),
    );
    return browserLease.value;
  }

  function resourceCleanupActions(scope: ResourceScope, after?: Set<OwnedResource>) {
    return [...resources]
      .filter((resource) => resource.scope === scope && !after?.has(resource))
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
          label: `${suite} test browser contexts`,
          run: () => cleanupAll(resourceCleanupActions('test', existing)),
          timeoutMs: 8000,
        },
      ]);
    };
    if (timeoutMs === undefined) test(name, run);
    else test(name, run, timeoutMs);
  }

  function contextLease(options?: BrowserContextOptions) {
    return ownResource(
      `${suite} browser context`,
      'test',
      async () => (await browserForTest()).newContext(options),
      (context) => context.close(),
    );
  }

  async function setup<T>(operation: () => Promise<T>): Promise<T> {
    const existing = new Set(resources);
    try {
      return await operation();
    } catch (error) {
      return withCleanup<T>(() => {
        throw error;
      }, [
        {
          label: `Partial ${suite.toLowerCase()} browser setup`,
          run: () => cleanupAll(resourceCleanupActions('test', existing)),
          timeoutMs: 8000,
        },
      ]);
    }
  }

  function teardown(actions: CleanupAction[]) {
    teardownStarted = true;
    return withCleanup(
      () => cleanupAll(resourceCleanupActions('test')),
      [...resourceCleanupActions('suite'), ...actions],
    );
  }

  return {
    contextLease,
    setup,
    lifetimeTest,
    closeContext,
    teardown,
    get teardownStarted() {
      return teardownStarted;
    },
  };
}
