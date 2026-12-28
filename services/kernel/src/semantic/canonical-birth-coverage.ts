import type { Pool } from 'pg';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import type { subjectBirthInstall } from '../command/subject-installation.ts';
import type { Resource } from '../request/access.ts';

const coverage = new WeakMap<Pool, string>();

/** The installed native receiver supplies fixed SQL, consuming at most one owned
 * population and returning at most one certified generation. No request text
 * enters the statement. Separate compositions retain their normal delivery.
 */
export function installBirthCanonicalCoverage(pool: Pool, certificate: string) {
  coverage.set(
    pool,
    `WITH birth_population AS MATERIALIZED (
    -- Read the already locked home by its primary key. Looking it up in
    -- the sparse announcement queue takes a serializable predicate on a
    -- leaf shared by unrelated writers, even at opposite ends of the roster.
    SELECT partition_no,canonical_generation,canonical_delivered_generation,
           canonical_announced_generation,canonical_announcement_pending,
           canonical_empty_seed,canonical_count,xmin AS writer
      FROM semantic.partition_subjects
     WHERE partition_no=$1
  ), owned AS MATERIALIZED (
    SELECT partition_no,canonical_generation,canonical_delivered_generation AS previous
      FROM birth_population
     WHERE writer=pg_current_xact_id()::xid
       AND canonical_announcement_pending AND canonical_announced_generation=canonical_delivered_generation
       AND ((canonical_delivered_generation=0 AND canonical_empty_seed AND canonical_count=1
             AND canonical_generation-$2::bigint=1)
         OR (canonical_delivered_generation>0 AND canonical_generation-$2=canonical_delivered_generation))
       AND EXISTS (SELECT FROM core.partition WHERE partition_no=$1 AND epoch=$3 AND position=$4
                    AND write_state='active' AND xmin=pg_current_xact_id()::xid)
       AND EXISTS (SELECT FROM semantic.subject WHERE route=$5 AND subject_id=$6 AND route/16=$1
                    AND type='schema:Book' AND recorded_transaction_id=$7 AND xmin=pg_current_xact_id()::xid)
  ), ${certificate}, acknowledged AS (
    UPDATE semantic.partition_subjects p
       SET canonical_announced_generation=c.canonical_generation,canonical_delivered_generation=c.canonical_generation
      FROM certified c
     WHERE p.partition_no=$1 AND p.partition_no=c.partition_no AND p.canonical_generation=c.canonical_generation
       AND c.complete AND c.revision>0
    RETURNING p.canonical_generation=c.canonical_generation
          AND p.canonical_delivered_generation=c.canonical_generation
          AND p.canonical_announced_generation=c.canonical_generation AS exact
  )
  SELECT (SELECT count(*) FROM certified)=(SELECT count(*) FROM acknowledged)
     AND NOT EXISTS (SELECT FROM acknowledged WHERE exact IS NOT TRUE) AS valid`,
  );
}

/** The original and its self mapping contribute two generation changes, and
 * each label contributes two more. Any other pending work keeps its receiver.
 * The writer already holds both updated home rows through commit. A torn
 * certificate must abort the entire original, including its receipt.
 */
export function prepareBirthCanonicalCoverage(
  tx: CommandTransaction,
  install: NonNullable<ReturnType<typeof subjectBirthInstall>>,
  target: Resource,
  labels: number,
) {
  const text = coverage.get(currentCommandResources(tx).pool);
  if (!text || !labels) return;
  const { partition, transactionId } = currentCommand(tx);
  install.operations.canonicalCoverage = async () => {
    const result = await tx.query<{ valid: boolean }>({
      name: 'semantic_book_birth_canonical_v2',
      text,
      values: [
        partition,
        2 + 2 * labels,
        install.epoch,
        install.position.toString(),
        target.route,
        target.id,
        transactionId,
      ],
    });
    if (result.rows.length !== 1 || result.rows[0]?.valid !== true)
      throw new Error('Incomplete canonical birth coverage');
  };
}
