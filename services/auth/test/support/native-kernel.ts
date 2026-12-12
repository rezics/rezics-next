import { afterAll, beforeAll } from 'bun:test';
import { createRequire } from 'node:module';
import { Pool } from 'pg';
import { kernelTestDatabase, testDatabase } from '../../scripts/database.ts';
import { closeDatabaseResources } from '../../../kernel/test/support/drop-test-database.ts';
import { authKernelDatabase, withKernelUrl } from './native-database.ts';

export const nativeKernelSetupTimeout = 600_000;

/** Call after selecting the migrated Kernel database and before importing native consumers. */
export async function preloadNativeKernel(): Promise<void> {
  await import(createRequire(new URL('../../../kernel/package.json', import.meta.url)).resolve('reylo/register'));
  const { installNativeTestComposition } = await import('../../../kernel/test/support/native-history-composition.ts');
  await installNativeTestComposition();
}

/** Clients stop before their database, including when only part of setup succeeds. */
export function beforeNativeDatabase(
  setup: (url: string) => Promise<void>,
  options: {
    open?: typeof kernelTestDatabase;
    setupTimeout: number;
    cleanupTimeout?: number;
    close: Array<() => unknown>;
  },
) {
  let database: ReturnType<typeof kernelTestDatabase> | undefined;
  async function close() {
    const owned = database;
    database = undefined;
    if (owned) await closeDatabaseResources(...options.close, owned.close);
  }
  beforeAll(async () => {
    database = (options.open ?? authKernelDatabase)();
    try {
      await setup(database.url);
    } catch (error) {
      try {
        await close();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Native Auth setup and cleanup failed', { cause: error });
      }
      throw error;
    }
  }, options.setupTimeout);
  if (options.cleanupTimeout === undefined) afterAll(close);
  else afterAll(close, options.cleanupTimeout);
}

/** Cold native SQL analysis is file setup. Keep its database live for lazy imports,
 * separately from the connections, deadlines and measured work of each scenario. */
export function beforeNativeKernelTests(load = preloadNativeKernel) {
  beforeNativeDatabase((url) => withKernelUrl(url, load), {
    open: kernelTestDatabase,
    setupTimeout: nativeKernelSetupTimeout,
    close: [],
  });
}

export type AccountBindings = typeof import('../../../kernel/test/access/native-account-bindings-fixture.ts');
export type AccountFixture = Awaited<ReturnType<AccountBindings['nativeFixture']>>;

/** Transport scenarios use separate Auth and Access stores. Lend the host this file's
 * checked Auth lane instead of having it create another Auth template and copy. */
export function beforeNativeTransport(prepare: (bindings: AccountBindings, fixture: AccountFixture) => Promise<void>) {
  beforeNativeKernelTests();
  let auth: ReturnType<typeof testDatabase> | undefined;
  let pool: Pool | undefined;
  let fixture: AccountFixture | undefined;
  async function setup(url: string) {
    const { exportJWK, generateKeyPair } = await import('jose');
    const pair = await generateKeyPair('ES256', { extractable: true });
    auth = testDatabase();
    const authUrl = auth.url;
    await withKernelUrl(url, async () => {
      const bindings = await import('../../../kernel/test/access/native-account-bindings-fixture.ts');
      pool = new Pool({ connectionString: url });
      fixture = await bindings.nativeFixture(pool, undefined, {
        database: { url: authUrl, close() {} },
        privateKey: { ...(await exportJWK(pair.privateKey)), kid: 'ordinary-native' },
      });
      await prepare(bindings, fixture);
    });
  }
  beforeNativeDatabase(setup, {
    open: kernelTestDatabase,
    setupTimeout: 180000,
    cleanupTimeout: 60000,
    close: [() => fixture?.close(), () => pool?.end(), () => auth?.close()],
  });
}
