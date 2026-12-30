import type { Pool, QueryResult } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import type { RetainedErasureCopy, RetainedErasureProgress } from './public-filter-custody.ts';
import { digest } from './public-filter-registration.ts';
import dueLiterals from './public-filter-literal-due.sql';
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
  binding: Pick<PublicFilterSourceBootstrapBinding, 'abort' | 'fenceExpiredRegistration'>,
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
    bootstrap: { coveragePublication?: string };
    materializing: PublicFilterQueriedObservation | null;
    queried: PublicFilterQueriedObservation | null;
    adopted: boolean;
  }>(work);
  if (!state.scoredLiteral || state.adopted || state.queried) return 'done';
  const queried = state.materializing;
  if (!queried || encode(queried.consumer) !== consumer) return 'wait';
  const registration = { partition: 0, id: row.id };
  const { proof } = literalBinding({ registration, build, generation: 1n, work, queried });
  if (!state.bootstrap.coveragePublication) {
    // Only Source can fence an independent enrollment. This also excludes
    // a concurrent EOF or generation job before releasing its original PIT.
    const result = await binding.fenceExpiredRegistration?.({ bootstrap: build, registration: row.id, work }, context);
    if (result?.status !== 'fenced') return 'wait';
  } else {
    const fenced = await withBoundedReadConnection(
      pool,
      context.deadline,
      (client) => client.query(fence.sql, nativeQueryValues(fence, { target, proof })),
      lifetime,
    );
    if (fenced.rowCount !== 1) return 'wait';
  }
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

/** A sealed Subject order has no serving PIT claim. Its own EOF marker also
 * identifies the input if the producer died between retention and handoff. */
export async function drainExpiredLiteralOrders(
  prefix: string,
  context: PublicFilterConsumerContext,
  custody: {
    due(
      statement: string,
      values: unknown[],
      charge: { points: number; keys: number; writes: number },
    ): Promise<QueryResult>;
    validate(value: PublicFilterQueriedObservation): void;
    cleanup(
      copy: RetainedErasureCopy,
      owner: {
        prefix: string;
        build: string;
        queried: PublicFilterQueriedObservation;
      },
    ): Promise<RetainedErasureProgress>;
  },
) {
  const now = Date.now();
  if (now >= context.deadline) return true;
  const due = await custody.due(
    dueLiterals.sql,
    nativeQueryValues(dueLiterals, {
      prefix,
      now_ms: String(now),
      retry_ms: String(now + 10_000),
    }),
    { points: 12, keys: 16, writes: 4 },
  );
  for (const row of due.rows) {
    const q = decode<PublicFilterQueriedObservation>(row.queried);
    custody.validate(q);
    if (
      q.snapshot.kind !== 'prepared' ||
      q.snapshot.observation !== row.observation ||
      q.snapshot.build !== row.prepared_build ||
      q.snapshot.generation !== 1n ||
      row.covered !== encode({ observation: row.prepared_build }) ||
      !q.consumer.physicalTarget.startsWith(prefix) ||
      !/^subjects-g[1-9][0-9]*$/.test(q.consumer.physicalTarget.slice(prefix.length))
    )
      continue;
    const copy = {
      partition: 0,
      registration: row.registration,
      incarnation: q.consumer.incarnation,
      observation: q.snapshot.observation,
      expiry: { queriedDigest: digest(q), expiresAt: Number(row.expires_at) },
    };
    let original: (RetainedErasureCopy & { input: PublicFilterQueriedObservation }) | undefined;
    if (row.original) {
      const input = decode<PublicFilterQueriedObservation>(row.input_query);
      custody.validate(input);
      if (
        input.snapshot.kind !== 'pit' ||
        input.snapshot.observation !== row.original ||
        row.input_cut !== row.covered ||
        digest(input) !== row.reader ||
        !isDeepStrictEqual(input.consumer, q.consumer)
      )
        continue;
      original = {
        ...copy,
        input,
        observation: input.snapshot.observation,
        expiry: { queriedDigest: row.reader, expiresAt: Number(row.input_expiry) },
      };
    }
    for (let unit = 0; unit < 16; unit++) {
      if (Date.now() >= context.deadline) return true;
      const result = await custody.cleanup(original ?? copy, {
        prefix,
        build: q.snapshot.build,
        queried: original?.input ?? q,
      });
      if (result.state === 'more') continue;
      if (result.state !== 'removed' || !original) break;
      original = undefined;
    }
  }
  return due.rows.length === 4;
}
