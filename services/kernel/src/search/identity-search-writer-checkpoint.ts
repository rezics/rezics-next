import type { CommandTransaction } from '../command/command.ts';
import type { IdentityJobRef } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { SearchNativeReceivingPlan } from './identity-receiving-native-internal.ts';
import { readSearchIdentityWriterSupportSql } from './identity-search-receiving-directory-sql.ts';

export type SearchIdentityWriterAcceptance = Pick<
  SearchNativeReceivingPlan,
  'selection' | 'source' | 'scopeDigest' | 'references'
>;
export type SearchIdentityWriterSupportPhase = 'definition' | 'original' | 'terminal' | 'terms';

/** Read in the caller's snapshot. Each phase still has to prove its exact retained frontier. */
export function readSearchIdentityWriterCheckpoint(
  tx: CommandTransaction,
  partition: number,
  job: IdentityJobRef,
  request: string,
  phase: SearchIdentityWriterSupportPhase | 'binding',
  scope: string,
) {
  return tx.query<{ transaction_id: string; frontier: unknown; proven: boolean }>(readSearchIdentityWriterSupportSql, [
    partition,
    job.jobId,
    String(job.epoch),
    request,
    phase,
    scope,
  ]);
}
