import type { Pool } from 'pg';
import { readPublicationPolicy, type PublicationKind } from '../../../src/content/publication-policy.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';

/** Resolve the installed Global policy in this fixture's database. */
export async function globalPolicyId(pool: Pool, kind: PublicationKind = 'discussion') {
  const id = await readPublicationPolicy(pool, { placeId: GLOBAL_CONTEXT, kind }, Date.now() + 10_000);
  if (!id) throw new Error(`Missing Global ${kind} policy`);
  return id;
}
