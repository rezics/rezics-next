import { isDeepStrictEqual } from 'node:util';
import { assertCompleteSearch } from './complete-search.ts';
import { OpenSearchError, type OpenSearch, type SearchRequestWork } from './opensearch.ts';
import type { PublicFilterConsumerCaptureInput } from './public-filter-consumer-contract.ts';
import { measurePublicFilterIteratorSteps } from './public-filter-consumer.ts';
import type { SearchResult } from './query.ts';
import { hasPublicBookSearchShape } from './request.ts';
import {
  offerTerminalPosting,
  readTerminalPhysicalCut,
  terminalProfileQuery,
  type TerminalPhysicalCut,
} from './terminal-postings.ts';

type Shard = {
  routing?: { primary?: boolean; state?: string; relocating_node?: string | null; node?: string };
  seq_no?: { max_seq_no?: number; local_checkpoint?: number };
  docs?: { count?: number; deleted?: number };
  refresh?: { external_total?: number };
  retention_leases?: { primary_term?: number };
};

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

type CountResponse = {
  _shards?: { total?: number; skipped?: number };
  hits?: { total?: { relation?: string; value?: number }; hits?: unknown[] };
  terminated_early?: boolean;
};

/** Bound the union of the analyzer's postings before scoring. The real query still
 * requires all tokens, applies its Type predicate and keeps the original boosts.
 * Both a single ASCII token and overlapping CJK bigrams use the installed analyzer. */
async function postingCount(search: OpenSearch, target: string, value: string, slots: number, work: SearchRequestWork) {
  // A fully visible tie must fit the existing three rounds of this cut.
  const limit = 3 * slots;
  const { status, body } = await search.request<CountResponse>(
    'POST',
    '/' + target + '/_search',
    {
      size: 0,
      query: { match: { search_text: { query: value, operator: 'or' } } },
      track_total_hits: limit + 1,
      terminate_after: limit + 1,
      profile: true,
    },
    { query: { ...terminalProfileQuery, filter_path: terminalProfileQuery.filter_path + ',hits.total' }, work },
  );
  if (status !== 200 || body?.terminated_early) return;
  assertCompleteSearch(body);
  const total = body.hits?.total;
  if (
    body._shards?.total !== 1 ||
    body._shards.skipped !== 0 ||
    !Array.isArray(body.hits?.hits) ||
    body.hits.hits.length ||
    total?.relation !== 'eq' ||
    !integer(total.value, slots + 1, limit) ||
    measurePublicFilterIteratorSteps(body) > 256 * (slots + 1)
  )
    return;
  return total.value;
}

export type PostingBound = {
  cut: TerminalPhysicalCut;
  count: number;
  target: string;
  plan: PublicFilterConsumerCaptureInput;
  work: () => SearchRequestWork;
};

/** The vector count only selects an optional zero-hit probe. Keep the receipt on the
 * request that asked for it until the retained PIT has been captured and checked. */
export function offerBookRelevance(
  search: OpenSearch,
  target: string,
  plan: PublicFilterConsumerCaptureInput,
  retain: (bound: PostingBound) => void,
) {
  const { text, pageSize: slots, filterDocument: filter } = plan;
  if (
    text?.kind !== 'term' ||
    plan.sort !== 'relevance' ||
    !integer(slots, 1, 100) ||
    plan.after ||
    plan.rating ||
    plan.overflowProperties?.length ||
    !filter ||
    !('type' in filter) ||
    filter.type.in.length !== 1 ||
    !hasPublicBookSearchShape({ filter })
  )
    return;
  offerTerminalPosting(search, async (hint, cut, work) => {
    if (hint <= slots || hint > 3 * slots) return false;
    const count = await postingCount(search, target, text.value, slots, work());
    if (count === undefined) return false;
    retain({ cut, count, target, plan, work });
    return true;
  });
}

export async function confirmBookRelevance(search: OpenSearch, bound: PostingBound, incarnation: string) {
  return (
    incarnation === bound.cut.uuid &&
    isDeepStrictEqual(bound.cut, await readTerminalPhysicalCut(search, bound.target, bound.work(), bound.cut))
  );
}

/** The actual ranked execution must corroborate the bound on its own retained reader. */
export function withinBookRelevance(
  page: {
    result: Pick<SearchResult, 'total'>;
    window: { examined: number };
    cost: { engineSearches: number; engineIteratorSteps: number };
  },
  count: number,
  slots: number,
) {
  const { total } = page.result;
  return (
    total.relation === 'exact' &&
    integer(total.value, 0, count) &&
    page.window.examined === Math.min(101, 2 * slots + 1, total.value) &&
    integer(page.cost.engineSearches, 1) &&
    integer(page.cost.engineIteratorSteps, 0, 256 * (slots + 1))
  );
}

/** Bracket PIT capture with the physical incarnation, completed write frontier
 * and externally visible reader. Include nested and deleted Lucene documents.
 */
export async function bookRelevanceBound(search: OpenSearch, target: string, slots: number | undefined) {
  if (!integer(slots, 1, 100)) return null;
  const limit = Math.min(600, 6 * slots + 3);
  const response = await search
    .request<{
      _shards?: { total?: number; successful?: number; failed?: number };
      indices?: Record<string, { uuid?: string; shards?: Record<string, Shard[]> }>;
    }>('GET', `/${target}/_stats/docs,refresh`, undefined, {
      query: {
        level: 'shards',
        filter_path: [
          '_shards',
          'indices.*.uuid',
          ...['routing', 'seq_no', 'docs', 'refresh.external_total', 'retention_leases.primary_term'].map(
            (field) => 'indices.*.shards.*.' + field,
          ),
        ].join(','),
      },
    })
    .catch((error) => {
      if (error instanceof OpenSearchError && [400, 403, 404].includes(error.status)) return null;
      throw error;
    });
  const body = response?.body;
  const index = body?.indices?.[target];
  const copies = index?.shards?.['0'];
  const shard = copies?.[0];
  const routing = shard?.routing;
  const sequence = shard?.seq_no?.max_seq_no;
  const refresh = shard?.refresh?.external_total;
  const term = shard?.retention_leases?.primary_term;
  const count = shard?.docs?.count;
  const deleted = shard?.docs?.deleted;
  if (
    response?.status !== 200 ||
    body?._shards?.total !== 1 ||
    body._shards.successful !== 1 ||
    body._shards.failed !== 0 ||
    !index?.uuid ||
    Object.keys(body.indices!).length !== 1 ||
    Object.keys(index.shards ?? {}).length !== 1 ||
    copies?.length !== 1 ||
    routing?.primary !== true ||
    routing.state !== 'STARTED' ||
    routing.relocating_node !== null ||
    !routing.node ||
    !integer(term, 1) ||
    !integer(refresh, 0) ||
    !integer(sequence, -1, limit - 1) ||
    shard?.seq_no?.local_checkpoint !== sequence ||
    !integer(count, 0, slots) ||
    !integer(deleted, 0, limit - count)
  )
    return null;
  return { uuid: index.uuid, node: routing.node, term, sequence, refresh };
}
