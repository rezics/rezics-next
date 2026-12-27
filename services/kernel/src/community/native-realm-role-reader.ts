import type { Pool } from 'pg';
import type { AccessRealmRoleReader } from '../request/access.ts';

const sources = new WeakMap<AccessRealmRoleReader, { pool: Pool; batch: AccessRealmRoleReader['batch'] }>();

/** Only Community and its lazy native Kernel adapter can lend the batched role plan. */
export function bindNativeRealmRoleReader(reader: AccessRealmRoleReader, pool: Pool) {
  sources.set(reader, { pool, batch: reader.batch });
}

export function hasNativeRealmRoleReader(reader: AccessRealmRoleReader | undefined, pool: Pool) {
  if (!reader?.batch) return false;
  const source = sources.get(reader);
  return source?.pool === pool && source.batch === reader.batch;
}
