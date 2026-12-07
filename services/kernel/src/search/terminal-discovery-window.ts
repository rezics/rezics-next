import { isDeepStrictEqual } from 'node:util';
import { partitionOf } from '../route/contract.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { discoveryAlias, discoveryIndexName, readDiscoveryPhysicalIdentity } from './indices.ts';
import { CALENDAR_INDEX_FORMAT } from './release-search-calendar.ts';
import { compileText } from './text.ts';
import { compileMatchEvidence, readSubjectMatchEvidencePage } from './match-evidence.ts';
import { prepareTerminalPostings, terminalMatchedHit, terminalProfileQuery } from './terminal-postings.ts';
import { measurePublicFilterIteratorSteps } from './public-filter-consumer.ts';
import { assertCompleteSearch, exactSearchWindow } from './complete-search.ts';
import { discoveryNativeQuery } from './discovery-native-query.ts';
import { readProjectedDiscoveryHits } from './discovery-query.ts';
import { TERMINAL_DISCOVERY_SOURCE_FIELDS } from './discovery-documents.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryEngineHit, DiscoveryRegistry } from './discovery.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';

const receipts = new WeakMap<
  object,
  {
    start: object;
    capture: DiscoveryConsumerCaptureInput;
    target: string;
    incarnation: string;
    rows: readonly DiscoveryEngineHit[];
  }
>();
export function readTerminalDiscoveryRows(
  receipt: object,
  start: object,
  target: string,
  incarnation: string,
  capture: DiscoveryConsumerCaptureInput,
) {
  const saved = receipts.get(receipt);
  return saved?.start === start &&
    saved.target === target &&
    saved.incarnation === incarnation &&
    isDeepStrictEqual(saved.capture, capture)
    ? saved.rows.map(({ key, revision }) => ({
        id: key.id,
        partition: partitionOf(key.route),
        securityRevision: revision,
      }))
    : undefined;
}
type Response = {
  _shards: { total: number; skipped: number };
  hits: {
    total?: { relation: string; value: number };
    hits: { _id: string; _index: string; matched_queries?: string[]; _score: number }[];
  };
};
/** Finite complete mixed-native ranking. The Subject identity owner can settle a window only when
 * every candidate (including denied candidates and discarded attempts) has that owner. */
export async function prepareTerminalDiscoveryWindow(
  search: OpenSearch,
  scope: DiscoveryTarget,
  input: DiscoveryConsumerCaptureInput,
  registry: DiscoveryRegistry,
  deadline: number,
) {
  const capture = structuredClone(input),
    slots = capture.pageSize;
  if (
    !capture.text ||
    !slots ||
    !Number.isSafeInteger(slots) ||
    slots < 1 ||
    slots > 100 ||
    capture.textField ||
    capture.creditQualifiers ||
    // Statement captures need the published property dependencies. The identity-only
    // terminal observer cannot accept them, even when the posting list fits the page.
    capture.overflowProperties?.length ||
    capture.after ||
    capture.rating ||
    capture.sort !== 'relevance' ||
    !capture.filter
  )
    return;
  const admittedFilter = capture.filter;
  const target = discoveryIndexName(scope.prefix, scope.generation);
  const posting = await prepareTerminalPostings(
    search,
    target,
    capture.text,
    slots,
    deadline,
    async (engine, index, work) => {
      const physical = await readDiscoveryPhysicalIdentity(engine, index, discoveryAlias(scope.prefix), {
        work,
        lexical: true,
      });
      if (
        physical?.uuid !== scope.uuid ||
        physical.incarnation !== scope.incarnation ||
        physical.calendarFormat !== CALENDAR_INDEX_FORMAT
      )
        return;
      return physical.searchTextMapping;
    },
  );
  if (!posting) return;
  const text = compileText(capture.text, { field: 'search_text', prefix: 't' });
  const evidence = compileMatchEvidence(text);
  const size = slots + 1;
  const sort = [{ _score: 'desc' }, { id: 'asc' }, { kind: 'asc' }, { identity: 'asc' }];
  const ranked = discoveryNativeQuery({
    query: evidence.query,
    filter: admittedFilter,
    ...(capture.boost === undefined ? {} : { boost: capture.boost }),
  });
  let used = false;
  return {
    incarnation: posting.opening.uuid,
    async execute(start: object) {
      if (used || Date.now() >= deadline) throw new SearchUnavailableError();
      used = true;
      const response = await search.request<Response>(
        'POST',
        '/' + target + '/_search',
        {
          query: posting.query(ranked),
          highlight: evidence.highlight,
          _source: TERMINAL_DISCOVERY_SOURCE_FIELDS,
          size,
          sort,
          profile: true,
          track_total_hits: size + 1,
        },
        {
          query: {
            ...terminalProfileQuery,
            filter_path: terminalProfileQuery.filter_path + ',hits.total',
            search_type: 'dfs_query_then_fetch',
          },
          work: posting.work(),
        },
      );
      if (response.status !== 200 || response.body?._shards?.total !== 1 || response.body._shards.skipped !== 0)
        throw new SearchUnavailableError();
      assertCompleteSearch(response.body);
      if (measurePublicFilterIteratorSteps(response.body) > 128 * size * (text.leaves.length + 1))
        throw new SearchUnavailableError('Terminal discovery work exceeded its request allowance');
      const raw = response.body.hits.hits;
      const rows = readProjectedDiscoveryHits(response.body, registry, target, size, 'relevance');
      if (!(await posting.close())) throw new SearchUnavailableError();
      if (rows.some(({ key }) => key.owner !== 'semantic')) return;
      // At the fetch limit, only a complete count of the mandatory posting can prove exhaustion.
      const total = response.body.hits.total;
      if (rows.length === size && !exactSearchWindow(total, rows.length)) return;
      const selected = raw.flatMap((hit, index) =>
        terminalMatchedHit(hit).map((matched) => ({ row: rows[index]!, matched })),
      );
      if (selected.length > slots) return;
      const pageEvidence = readSubjectMatchEvidencePage(
        selected.map(({ matched }) => matched),
        evidence,
      );
      const hits = selected.map(({ row, matched }, index) => ({
        ...row,
        matched: matched.matched_queries,
        engineEvidence: pageEvidence[index]!,
      }));
      const receipt = Object.freeze({});
      receipts.set(receipt, { start, target, incarnation: posting.opening.uuid, capture, rows });
      return { hits, receipt };
    },
  };
}
