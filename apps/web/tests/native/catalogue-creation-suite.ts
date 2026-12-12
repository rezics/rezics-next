import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack, type NativeWebStackOptions } from './stack.ts';

type CreationFixture = { stack: NativeWebStack; auth: NativeAuthStack; close?(): Promise<void> };

export function catalogueCreationSuite(
  name: string,
  options: NativeWebStackOptions = {},
  prepare?: () => Promise<void>,
) {
  return catalogueFixtureSuite(name, async () => {
    const stack = await startNativeWebStack(options);
    const auth = await startAuthStack(stack);
    return { stack, auth };
  }, prepare);
}

export function catalogueFixtureSuite<T extends CreationFixture>(
  name: string,
  start: () => Promise<T>,
  prepare?: () => Promise<void>,
) {
  const lifecycle = new NativeTestLifecycle(name);
  let fixture: T;

  nativeBeforeAll(lifecycle, 300_000, async () => {
    fixture = await start();
    if (fixture.close) lifecycle.register({ label: name, close: fixture.close.bind(fixture) });
    await prepare?.();
  });
  // Both stacks register their stop and force handlers with the active lifecycle.
  nativeAfterAll(lifecycle, 180_000);

  return {
    get stack() {
      return fixture.stack;
    },
    get auth() {
      return fixture.auth;
    },
    test(title: string, run: (fixture: T) => Promise<void>, timeoutMs = 900_000) {
      nativeTest(title, timeoutMs, () => run(fixture), lifecycle);
    },
  };
}
