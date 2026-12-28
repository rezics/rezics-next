import type { Pool } from 'pg';
import { readIdentityBasis } from '../semantic/identity-adapters/read.ts';

export type SearchIdentityEpoch = Readonly<{ status: 'ready'; digest: string }> | Readonly<{ status: 'preparing' }>;

/** One digest for the current published identity meaning, or readiness while an epoch is pending. */
export async function observeSearchIdentityEpoch(
  pool: Pool,
  deadline: number,
  freshSearch = false,
): Promise<SearchIdentityEpoch> {
  const observed = await readIdentityBasis(pool, { deadline, freshSearch });
  return observed.state === 'ready' ? { status: 'ready', digest: observed.basis.digest } : { status: 'preparing' };
}
