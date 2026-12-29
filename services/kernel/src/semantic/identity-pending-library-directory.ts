import type { PoolClient } from 'pg';
import { IdentityStatementKey } from '../library/contract/identity-admitted-directory-bounds.ts';
import { memoizedValue } from '../memoized.ts';
import type { LibraryDirectoryTicketTurn } from './contract/identity-epoch-ports.ts';
import type { IdentityJobRef } from './contract/identity-values.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import releasedPage from './identity-epoch-pending-directory-page.sql';

export type ReleasedDirectoryPage = {
  empty: boolean;
  disposition_transaction_id: string;
  disposition_epoch: number;
  disposition_position: string;
  digest: string;
  page_id: string;
  source_receipt: Record<string, unknown> | null;
};

/** Resolve the selected page on its released home. The caller must still match the job-home copy. */
export function releasedLibraryDirectory() {
  return memoizedValue(releasedLibraryDirectory, () => {
    const page = releasedPage.sql;
    // Pin the terminal sentinel inside the native proof and keep its durable digest.
    const end = `WITH released_eof AS (
    ${page.replace(/;\s*$/, '')}
    AND i.sequence=i.final_sequence AND page.original IS NULL AND v.source_receipt IS NULL
  )
  SELECT page_id,true AS empty,disposition_transaction_id,disposition_epoch,disposition_position,
         NULL::jsonb AS source_receipt,digest
  FROM released_eof`;
    return Object.freeze({
      pageKey: new IdentityStatementKey(page),
      endKey: new IdentityStatementKey(end),
      async read(
        tx: PoolClient,
        job: IdentityJobRef,
        home: number,
        selection: LibraryDirectoryTicketTurn['selection'],
      ): Promise<ReleasedDirectoryPage | undefined> {
        const { input } = selection;
        const sql = selection.sequence === input.prearm_sequence ? end : page;
        return (
          await tx.query<ReleasedDirectoryPage>(sql, [
            input.control_partition,
            job.jobId,
            job.epoch.toString(),
            selection.scopeDigest,
            home,
            selection.jobTransactionId,
            json(selection.seal),
            input.generation,
            input.terminal,
            input.basis_version,
            input.owner_epoch,
            input.prearm_sequence,
            input.prearm_transaction_id,
            input.prearm_epoch,
            input.prearm_position,
            selection.sequence,
          ])
        ).rows[0];
      },
    });
  });
}
