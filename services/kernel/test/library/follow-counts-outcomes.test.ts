// Keep the native suite's per-test driver hooks local to this entry point.
process.env.FOLLOW_COUNTS_DRIVER = new URL('./support/follow-counts-driver.ts', import.meta.url).href;
await import('../../../../specs/follow-counts-outcomes.test.ts');
