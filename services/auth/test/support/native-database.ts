import { kernelTestDatabase, migrate, testDatabase } from '../../scripts/database.ts';
import { closeDatabaseResources } from '../../../kernel/test/support/drop-test-database.ts';

/** Some scenarios need both schemas on the same connection. Only migrate a private copy.
 * Without a Kernel template, kernelTestDatabase already starts from a migrated Auth database. */
export function authKernelDatabase() {
  const database = kernelTestDatabase();
  try {
    if (process.env.AUTH_CHECK_KERNEL_TEMPLATE) migrate(database.url);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export async function withKernelUrl<T>(url: string, load: () => Promise<T>): Promise<T> {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = url;
  try {
    return await load();
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
}

/** Load growth instrumentation after native SQL preload. Only combined fixtures opt in to Auth's producer. */
export async function openGrowthFixture(schema: 'auth' | 'auth-and-kernel') {
  const combined = schema === 'auth-and-kernel';
  const open = combined
    ? (await import('./auth-growth-database.ts')).openAuthGrowthDatabase
    : (await import('../../../kernel/test/support/growth.ts')).openGrowthDatabase;
  const database = combined ? authKernelDatabase() : testDatabase();
  try {
    const db = await open(database.url);
    return { db, close: () => closeDatabaseResources(() => db.close(), database.close) };
  } catch (error) {
    database.close();
    throw error;
  }
}
