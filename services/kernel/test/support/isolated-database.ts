import { Pool } from 'pg';
import { dropTestDatabase } from './drop-test-database.ts';

/** Clone the migrated fixture without connecting to its source or leaving a live session on it. */
export async function openIsolatedDatabase(
  source: 'DATABASE_URL' | 'GEO_TEST_DATABASE_URL' | URL = 'DATABASE_URL',
  options: { templateOnly?: true } = {},
) {
  const label = typeof source === 'string' ? source : 'Fixture URL';
  const address = typeof source === 'string' ? process.env[source] : source.href;
  if (!address) throw new Error(`${label} must name the test database template`);
  const url = new URL(address);
  const template = decodeURIComponent(url.pathname.slice(1));
  if (!template) throw new Error(`${label} must name the test database template`);
  const name = `kernel_test_${crypto.randomUUID().replaceAll('-', '')}`;
  const postgres = new URL(url);
  postgres.pathname = '/postgres';
  const admin = new Pool({ connectionString: postgres.href, max: 1 });
  try {
    const access = options.templateOnly ? ' ALLOW_CONNECTIONS false' : '';
    await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template.replaceAll('"', '""')}"${access}`);
  } catch (error) {
    await admin.end();
    throw error;
  }
  url.pathname = `/${name}`;
  return {
    url: url.href,
    admin,
    async close() {
      try {
        await dropTestDatabase(admin, name);
      } finally {
        await admin.end();
      }
    },
  };
}
