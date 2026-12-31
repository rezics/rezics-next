import type { Pool } from 'pg';
import type { HistoryRegistry } from '../contract/index.ts';

const platforms = new WeakSet<Pool>();

/** Dispatch by the installed physical store, never by a missing business row. */
export async function bindHistoryStore(pool: Pool, registry: HistoryRegistry) {
  const result = await pool.query<{ platform: boolean }>(
    "SELECT to_regclass('platform_control.installation') IS NOT NULL AS platform",
  );
  const platform = result.rows[0]!.platform;
  if (platform !== !registry.requiredFamilies.includes('library')) throw new Error('History physical store mismatch');
  if (platform) platforms.add(pool);
}

export function platformHistory(pool: Pool) {
  return platforms.has(pool);
}
