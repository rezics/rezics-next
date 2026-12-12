import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';

type SuiteTimeouts = { setupMs: number; testMs: number; teardownMs?: number };

// Web and Auth own their stop and force handlers. Register extra resources in acquisition order.
export function nativeSuite(
  name: string,
  { setupMs, testMs, teardownMs = 180_000 }: SuiteTimeouts,
  setup: () => Promise<void>,
) {
  const lifecycle = new NativeTestLifecycle(name);
  nativeBeforeAll(lifecycle, setupMs, setup);
  nativeAfterAll(lifecycle, teardownMs);
  return (title: string, run: () => unknown, timeoutMs = testMs) => nativeTest(title, timeoutMs, run, lifecycle);
}
