import { afterAll, beforeAll } from 'bun:test';
import { createRequire } from 'node:module';
import { kernelTestDatabase } from '../../scripts/database.ts';
import { withKernelUrl } from './native-database.ts';

export const nativeKernelSetupTimeout = 600_000;

/** Call after selecting the migrated Kernel database and before importing native consumers. */
export async function preloadNativeKernel(): Promise<void> {
  await import(createRequire(new URL('../../../kernel/package.json', import.meta.url)).resolve('reylo/register'));
  const { installNativeTestComposition } = await import('../../../kernel/test/support/native-history-composition.ts');
  await installNativeTestComposition();
}

/** Cold native SQL analysis is file setup. Keep its database live for lazy imports,
 * separately from the connections, deadlines and measured work of each scenario. */
export function beforeNativeKernelTests(load = preloadNativeKernel) {
  let analysis: ReturnType<typeof kernelTestDatabase> | undefined;
  beforeAll(async () => {
    analysis = kernelTestDatabase();
    try {
      await withKernelUrl(analysis.url, load);
    } catch (error) {
      analysis.close();
      analysis = undefined;
      throw error;
    }
  }, nativeKernelSetupTimeout);
  afterAll(() => analysis?.close());
}
