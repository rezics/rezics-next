import { isDeepStrictEqual } from 'node:util';
import { assertCompleteSearch } from './complete-search.ts';
import type { OpenSearch, SearchRequestWork } from './opensearch.ts';
import { SearchUnavailableError } from './opensearch.ts';
import type { PublicSuggestionCaptureInput } from './public-filter-consumer-contract.ts';
import { compilePublicSuggestion } from './public-suggestion-input.ts';
import type { SearchHit, SubjectHit } from './query.ts';
import { admitHitPayload, admitSuggestPayload } from './query-payload.ts';
import { readTerminalPhysicalCut } from './terminal-postings.ts';

type Observation = {
  start: object;
  target: string;
  incarnation: string;
  capture: PublicSuggestionCaptureInput;
  hits: readonly Readonly<SubjectHit>[];
  scoped?: true;
};
const observations = new WeakMap<object, Observation>();

export function readTerminalSuggestionWindow(
  receipt: object,
  start: object,
  target: string,
  incarnation: string,
  capture: PublicSuggestionCaptureInput,
  scoped = false,
) {
  const observation = observations.get(receipt);
  if (
    observation?.start === start &&
    Boolean(observation.scoped) === scoped &&
    observation.target === target &&
    observation.incarnation === incarnation &&
    isDeepStrictEqual(observation.capture, capture)
  )
    return observation.hits;
}

/** A suggestion returns one capped native ranking. A complete primary reader supplies
 * that entire ranking, including later exclusions, without retaining a continuation. */
export async function prepareTerminalSuggestionWindow(
  search: OpenSearch,
  prefix: string,
  target: string,
  input: PublicSuggestionCaptureInput,
  deadline: number,
) {
  const capture = structuredClone(input);
  const query = compilePublicSuggestion(capture);
  let remaining = 64 * 1024 + 5 * 1024 * capture.size;
  const work = (): SearchRequestWork => ({
    bytes: remaining,
    deadline,
    settle(used) {
      remaining -= used;
      if (remaining < 0) throw new SearchUnavailableError();
    },
  });
  const opening = await readTerminalPhysicalCut(search, target, work());
  if (!opening) return;
  let dispatched = false;
  return {
    incarnation: opening.uuid,
    async execute(start: object) {
      if (dispatched || Date.now() >= deadline) throw new SearchUnavailableError();
      dispatched = true;
      const result = await search.request<{
        _shards: { total: number; skipped: number };
        hits: { hits: { _id: string; _index: string; _source: { partition: number; security_revision: number } }[] };
      }>(
        'POST',
        `/${target}/_search`,
        {
          query,
          size: capture.size,
          track_total_hits: false,
          _source: ['partition', 'security_revision'],
        },
        { query: { allow_partial_search_results: false }, work: work() },
      );
      if (result.status !== 200 || result.body?._shards?.total !== 1 || result.body._shards.skipped !== 0)
        throw new SearchUnavailableError();
      assertCompleteSearch(result.body);
      admitSuggestPayload(result.body, capture.size, prefix, capture.generation);
      const rows = result.body.hits.hits;
      if (rows.some((row) => row._index !== target) || new Set(rows.map((row) => row._id)).size !== rows.length)
        throw new SearchUnavailableError();
      // A concurrent refresh, relocation or write invalidates even an empty result.
      // Its caller can reopen using the existing retained observation in that case.
      if (!isDeepStrictEqual(opening, await readTerminalPhysicalCut(search, target, work()))) return;
      const hits = Object.freeze(
        rows.map((row) =>
          Object.freeze({
            id: row._id,
            index: row._index,
            partition: row._source.partition,
            securityRevision: row._source.security_revision,
          }),
        ),
      );
      const receipt = Object.freeze({});
      observations.set(receipt, { start, target, incarnation: opening.uuid, capture, hits });
      return { hits, receipt };
    },
  };
}

/** Keep each scoped refill on the same primary ranking while the caller applies its current predicate. */
export async function prepareScopedSuggestionWindow(
  search: OpenSearch,
  prefix: string,
  target: string,
  input: PublicSuggestionCaptureInput,
  deadline: number,
  receive: (hits: readonly SearchHit[], exhausted: boolean) => Promise<number>,
) {
  const capture = structuredClone(input);
  if (capture.generation === undefined) return;
  const generation = capture.generation;
  const limit = (capture.size - 1) / 2;
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) throw new RangeError('Invalid scoped suggestion limit');
  const query = compilePublicSuggestion(capture);
  const maximum = 6 * limit + 3;
  let bytes = 96 * 1024 + 5 * 1024 * maximum;
  const work = (): SearchRequestWork => ({
    bytes,
    deadline,
    settle(used) {
      bytes -= used;
      if (bytes < 0) throw new SearchUnavailableError();
    },
  });
  const opening = await readTerminalPhysicalCut(search, target, work());
  if (!opening) return;
  let dispatched = false;
  return {
    incarnation: opening.uuid,
    async execute(start: object) {
      if (dispatched || Date.now() >= deadline) throw new SearchUnavailableError();
      dispatched = true;
      let wanted = limit;
      const hits: SearchHit[] = [];
      const ids = new Set<string>();
      for (let round = 0; round < 3 && wanted > 0; round++) {
        const size = Math.min(2 * wanted + 1, maximum - hits.length);
        const after = hits.at(-1)?.sort;
        const result = await search.request<{
          _shards: { total: number; skipped: number };
          hits: {
            hits: {
              _id: string;
              _index: string;
              _source: { partition: number; security_revision: number };
              sort: SearchHit['sort'];
            }[];
          };
        }>(
          'POST',
          `/${target}/_search`,
          {
            query,
            size,
            sort: [{ _score: 'desc' }, { id: 'asc' }],
            track_total_hits: false,
            ...(after ? { search_after: after } : {}),
            _source: ['partition', 'security_revision'],
          },
          { query: { allow_partial_search_results: false, search_type: 'dfs_query_then_fetch' }, work: work() },
        );
        if (result.status !== 200 || result.body?._shards?.total !== 1 || result.body._shards.skipped !== 0)
          throw new SearchUnavailableError();
        assertCompleteSearch(result.body);
        admitHitPayload(result.body, { sort: 'relevance', size, generation, ...(after ? { after } : {}) }, prefix);
        const batch = result.body.hits.hits.map((row): SearchHit => {
          if (row._index !== target || ids.has(row._id)) throw new SearchUnavailableError();
          ids.add(row._id);
          return {
            id: row._id,
            index: row._index,
            partition: row._source.partition,
            securityRevision: row._source.security_revision,
            matched: [],
            sort: [...row.sort],
          };
        });
        hits.push(...batch);
        const exhausted = batch.length < size;
        const next = await receive(structuredClone(batch), exhausted);
        if (!Number.isInteger(next) || next < 0 || next > wanted) throw new SearchUnavailableError();
        wanted = next;
        if (exhausted) break;
      }
      // After current scope or Source work has started, a changed physical reader retires this attempt.
      if (!isDeepStrictEqual(opening, await readTerminalPhysicalCut(search, target, work(), opening)))
        throw new SearchUnavailableError();
      const receipt = Object.freeze({});
      observations.set(receipt, {
        start,
        target,
        incarnation: opening.uuid,
        capture,
        hits: structuredClone(hits),
        scoped: true,
      });
      return { hits, receipt };
    },
  };
}
