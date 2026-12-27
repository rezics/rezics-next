import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { PublicFilterSourceBootstrapBinding } from '../semantic/index.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { decode, encode } from './public-filter-codec.ts';
import type {
  PublicFilterConsumerContext,
  PublicFilterConsumerJob,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type { PublicFilterCustody } from './public-filter-custody-contract.ts';
import { literalBinding } from './public-filter-scored.ts';
import read from './subject-literal-expiry.sql';
import fence from './subject-literal-expiry-fence.sql';

const lifetime = {
  deadlineError: () => new SearchUnavailableError('Subject preparation retirement expired'),
  isUncertainSettledQueryError: () => true,
};

/** The delivery can expire while a worker still owns a partial literal input.
 * Its unique registration stays addressable until Source releases the original build. */
export async function retireExpiredSubjectInput(
  pool: Pool,
  prefix: string,
  search: OpenSearch,
  custody: Pick<PublicFilterCustody, 'closeObservation'>,
  binding: Pick<PublicFilterSourceBootstrapBinding, 'abort'>,
  job: PublicFilterConsumerJob,
  context: PublicFilterConsumerContext,
): Promise<'done' | 'wait' | 'drain'> {
  const locator = /^0:bootstrap:0%3A([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(job.job);
  const target = job.consumer.physicalTarget;
  if (!locator || /^(.+)subjects-g[1-9][0-9]*$/.exec(target)?.[1] !== prefix) return 'done';
  const build = `0:${locator[1]}`;
  const consumer = encode(job.consumer);
  const row = await withBoundedReadConnection(
    pool,
    context.deadline,
    async (client) =>
      (
        await client.query<{ id: string; consumer_work: string }>(
          read.sql,
          nativeQueryValues(read, { build, target, consumer }),
        )
      ).rows[0],
    lifetime,
  );
  if (!row) return 'done';
  const work = row.consumer_work;
  const state = decode<{
    scoredLiteral?: true;
    materializing: PublicFilterQueriedObservation | null;
    queried: PublicFilterQueriedObservation | null;
    adopted: boolean;
  }>(work);
  if (!state.scoredLiteral || state.adopted || state.queried) return 'done';
  const queried = state.materializing;
  if (!queried || encode(queried.consumer) !== consumer) return 'wait';
  const registration = { partition: 0, id: row.id };
  const { proof } = literalBinding({ registration, build, generation: 1n, work, queried });
  const fenced = await withBoundedReadConnection(
    pool,
    context.deadline,
    (client) => client.query(fence.sql, nativeQueryValues(fence, { target, proof })),
    lifetime,
  );
  if (fenced.rowCount !== 1) return 'wait';
  // Never hold a SQL connection across PIT closure. A lost response reuses the committed fence.
  const closed = await custody.closeObservation(queried, search, context);
  if (closed.status !== 'closed') return 'wait';
  const result = await binding.abort(
    {
      bootstrap: build,
      closedPreparation: { registration: row.id, observation: queried.snapshot.observation, work },
    },
    context,
  );
  return result.status === 'aborted' ? 'done' : result.status === 'pending' ? 'drain' : 'wait';
}
