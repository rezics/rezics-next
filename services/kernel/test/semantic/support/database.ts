import { afterAll } from 'bun:test';
import pg from 'pg';
import { createPool } from '../../../src/database/pool.ts';

/** Each suite owns its application and administrative connections. */
export function openSemanticTestDatabase(adminMax = 2) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = createPool(databaseUrl);
  const admin = new pg.Pool({ connectionString: databaseUrl, max: adminMax });
  afterAll(async () => {
    await Promise.all([pool.end(), admin.end()]);
  });
  return { pool, admin, databaseUrl };
}
