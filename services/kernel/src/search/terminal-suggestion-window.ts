import { isDeepStrictEqual } from 'node:util';
import { assertCompleteSearch } from './complete-search.ts';
import type { OpenSearch, SearchRequestWork } from './opensearch.ts';
import { SearchUnavailableError } from './opensearch.ts';
import type { PublicSuggestionCaptureInput } from './public-filter-consumer-contract.ts';
import { compilePublicSuggestion } from './public-suggestion-input.ts';
import type { SubjectHit } from './query.ts';
import { admitSuggestPayload } from './query-payload.ts';
import { readTerminalPhysicalCut } from './terminal-postings.ts';

type Observation = {
  start: object;
  target: string;
  incarnation: string;
  capture: PublicSuggestionCaptureInput;
  hits: readonly Readonly<SubjectHit>[];
};
const observations = new WeakMap<object, Observation>();

export function readTerminalSuggestionWindow(
  receipt: object,
  start: object,
  target: string,
  incarnation: string,
  capture: PublicSuggestionCaptureInput,
) {
  const observation = observations.get(receipt);
  if (
    observation?.start === start &&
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
