import { createHash } from 'node:crypto';
import { assertCompleteSearch } from './complete-search.ts';
import { readSubjectScoreLayout } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { admitHitPayload } from './query-payload.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import type { SubjectScoreOperand } from './subject-score-plan.ts';
import type { SubjectScoreMeter } from './subject-score-disclosure.ts';
import { PUBLIC_FILTER_PREPARATION_BYTE_LIMIT } from './public-filter-budget.ts';

type NativePage = {
  pit_id: string;
  _shards: { total: number; skipped: number };
  hits: {
    hits: {
      _id: string;
      _index: string;
      _source: { partition: number; security_revision: number };
      sort: [string | null, string];
    }[];
  };
};

function allocation(queried: PublicFilterQueriedObservation) {
  const match = /^([a-z0-9][a-z0-9-]{0,47})subjects-g([1-9][0-9]*)$/.exec(queried.consumer.physicalTarget);
  if (!match || queried.snapshot.kind !== 'pit') throw new SearchUnavailableError('Invalid catalogue score target');
  return { prefix: match[1]!, generation: Number(match[2]) };
}

/** Read creation settings once, before choosing a reader for the original PIT. */
export async function openScoreLayout(search: OpenSearch, queried: PublicFilterQueriedObservation) {
  const { prefix, generation } = allocation(queried);
  return readSubjectScoreLayout(search, prefix, generation, queried.consumer.incarnation);
}

/** Both searches must have passed the normal completion checks first. */
export function requireScoreReader(body: Pick<NativePage, 'pit_id' | '_shards'>, pit: string, primaries: number) {
  if (
    !Number.isSafeInteger(primaries) ||
    primaries < 1 ||
    body.pit_id !== pit ||
    body._shards.total !== primaries ||
    body._shards.skipped !== 0
  )
    throw new SearchUnavailableError('Catalogue scoring left its retained reader');
}

/** On the installed sorted generation, seek one positive posting union without scoring,
 * counting, intersecting or highlighting it. The next read applies all of those predicates
 * to just these keys. No name key ever becomes a serving cursor. */
export async function orderedSubjectNominations(input: {
  search: OpenSearch;
  meter: SubjectScoreMeter;
  measure(body: unknown): number;
  queried: PublicFilterQueriedObservation;
  operand: SubjectScoreOperand;
  quota: number;
  position: number;
  primaries: number;
  after?: readonly (string | number | null)[];
}) {
  const { search, meter, queried, operand, quota, position, after, primaries } = input;
  const { snapshot } = queried;
  const { prefix, generation } = allocation(queried);
  if (snapshot.kind !== 'pit' || meter.cost.engineSearches + 2 > 4)
    throw new SearchUnavailableError('Invalid ordered catalogue preparation');
  const query =
    operand.mode === 'types'
      ? { terms: { type: operand.types } }
      : { match: { search_text: { query: operand.literal, operator: 'or' } } };
  const { status, body } = await search.request<NativePage>(
    'POST',
    '/_search',
    {
      pit: { id: snapshot.pit },
      query,
      size: quota,
      track_total_hits: false,
      sort: [{ name_sort: 'asc' }, { id: 'asc' }],
      ...(after && { search_after: after }),
      _source: ['partition', 'security_revision'],
      profile: true,
    },
    {
      query: { allow_partial_search_results: false, pre_filter_shard_size: primaries },
      maxResponseBytes: PUBLIC_FILTER_PREPARATION_BYTE_LIMIT / 4,
    },
  );
  assertCompleteSearch(body);
  admitHitPayload(body, { sort: 'name', generation, size: quota, ...(after && { after }) }, prefix);
  if (status !== 200) throw new SearchUnavailableError('Catalogue nomination failed');
  requireScoreReader(body, snapshot.pit, primaries);
  const steps = input.measure(body);
  meter.cost.engineIteratorSteps += steps;
  if (steps > 256 * (quota + 1)) throw new SearchUnavailableError('Unbounded catalogue seek');
  const raw = body.hits.hits;
  const hits = raw.map(({ _id, _index, _source }) => ({
    id: _id,
    index: _index,
    partition: _source.partition,
    securityRevision: _source.security_revision,
  }));
  return {
    driver: 'ordered',
    hits,
    examined: raw.length,
    next: position + raw.length,
    key: raw.at(-1)?.sort ?? after ?? [null, null],
    eof: raw.length < quota,
    receiptDigest: createHash('sha256')
      .update(JSON.stringify([queried.snapshot, query, after, quota, raw]))
      .digest('hex'),
  };
}
