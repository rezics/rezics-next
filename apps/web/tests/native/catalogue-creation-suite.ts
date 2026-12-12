import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeSuite } from './native-suite.ts';
import { startNativeWebStack, type NativeWebStack, type NativeWebStackOptions } from './stack.ts';

type CreationFixture = { stack: NativeWebStack; auth: NativeAuthStack };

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
  let fixture: T;

  const registerTest = nativeSuite(name, { setupMs: 300_000, testMs: 900_000 }, async () => {
    fixture = await start();
    await prepare?.();
  });

  return {
    get stack() {
      return fixture.stack;
    },
    get auth() {
      return fixture.auth;
    },
    test(title: string, run: (fixture: T) => Promise<void>, timeoutMs?: number) {
      registerTest(title, () => run(fixture), timeoutMs);
    },
  };
}
