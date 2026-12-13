import { terminalKeywordOperand, terminalSubjectCandidateLimit } from '../semantic/index.ts';
import { isDeepStrictEqual } from 'node:util';
import type { PublicFilterConsumerCaptureInput } from './public-filter-consumer-contract.ts';
import type { OpenSearch } from './opensearch.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { prepareTerminalPostings, terminalMatchedHit, terminalProfileQuery } from './terminal-postings.ts';
import { readSubjectTerminalTextMapping } from './indices.ts';
import { compileText } from './text.ts';
import { compileMatchEvidence, readSubjectMatchEvidencePage } from './match-evidence.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { admitHitPayload } from './query-payload.ts';
import { compileFilter } from './filter.ts';
import type { SearchHit } from './query.ts';
import { measurePublicFilterIteratorSteps } from './public-filter-consumer.ts';

const actual = new WeakMap<
  object,
  {
    start: object;
    target: string;
    incarnation: string;
    capture: PublicFilterConsumerCaptureInput;
    rows: readonly Pick<SearchHit, 'id' | 'partition' | 'securityRevision'>[];
  }
>();
export function readTerminalSubjectWindow(
  receipt: object,
  start: object,
  target: string,
  incarnation: string,
  capture: PublicFilterConsumerCaptureInput,
) {
  const window = actual.get(receipt);
  if (
    window?.start === start &&
    window.target === target &&
    window.incarnation === incarnation &&
    isDeepStrictEqual(window.capture, capture)
  )
    return window.rows;
}

type NativeResponse = {
  _shards: { total: number; skipped: number };
  hits: {
    hits: {
      _score: number;
      _id: string;
      _index: string;
      _source: { partition: number; security_revision: number };
      sort: (string | number | null)[];
      matched_queries?: string[];
    }[];
  };
};
/** One complete sparse operand bounds the candidate domain on the physical reader. The full original
 * query retains every scoring and evidence clause when ranking those candidates. */
export async function prepareTerminalSubjectWindow(
  search: OpenSearch,
  prefix: string,
  target: string,
  input: PublicFilterConsumerCaptureInput,
  deadline: number,
  admitSortFormat?: () => void,
) {
  const capture = structuredClone(input);
  const slots = capture.pageSize;
  const sort = capture.sort;
  const keyword =
    (sort === 'id' || sort === 'name') && capture.text?.kind === 'term'
      ? terminalKeywordOperand(capture.filterDocument)
      : undefined;
  if (
    !capture.text ||
    !slots ||
    !Number.isSafeInteger(slots) ||
    slots < 1 ||
    slots > 100 ||
    capture.after ||
    (sort !== 'relevance' && !keyword) ||
    capture.rating ||
    (keyword
      ? capture.overflowProperties?.some((key) => key !== 'schema:keywords')
      : capture.overflowProperties?.length)
  )
    return;
  const domain = terminalSubjectCandidateLimit(slots);
  const posting = await prepareTerminalPostings(
    search,
    target,
    capture.text,
    domain,
    deadline,
    admitSortFormat &&
      (async (engine, index, work, opening) => {
        const field = await readSubjectTerminalTextMapping(engine, index, opening.uuid, work);
        admitSortFormat();
        return field;
      }),
    keyword !== undefined,
  );
  if (!posting) return;

  const text = compileText(capture.text, { field: 'search_text', prefix: 't' });
  const evidence = compileMatchEvidence(text);
  // The terminal keyword reader must cover every possible positive AND negative.
  // The engine must never discard an original on the basis of its old tag projection.
  const filter = keyword
    ? undefined
    : (capture.filter ??
      (capture.filterDocument && compileFilter(capture.filterDocument, { prefix: 'f', relationOverflow: true }).query));
  // A tag window has to recheck all originals, so the first excess hit already
  // rules out this path. Leave larger windows with retained preparation.
  const size = (keyword ? slots : domain) + 1;
  const ranked = {
    bool: {
      must: evidence.query,
      ...(filter === undefined ? {} : { filter }),
      ...(capture.boost === undefined
        ? {}
        : {
            should: [
              { term: { 'names.exact': { value: capture.boost, boost: 10 } } },
              { match_phrase: { names: { query: capture.boost, boost: 3 } } },
            ],
          }),
    },
  };
  let dispatched = false;
  return {
    incarnation: posting.opening.uuid,
    async execute(start: object) {
      if (dispatched || Date.now() >= deadline) throw new SearchUnavailableError();
      dispatched = true;
      const response = await search.request<NativeResponse>(
        'POST',
        '/' + target + '/_search',
        {
          query: posting.query(ranked),
          highlight: evidence.highlight,
          _source: ['partition', 'security_revision'],
          size,
          sort:
            sort === 'id'
              ? [{ id: 'asc' }]
              : sort === 'name'
                ? [{ name_sort: 'asc' }, { id: 'asc' }]
                : [{ _score: 'desc' }, { id: 'asc' }],
          ...(keyword && { track_scores: true }),
          track_total_hits: false,
          profile: true,
        },
        { query: terminalProfileQuery, work: posting.work() },
      );
      if (response.status !== 200 || response.body?._shards?.total !== 1 || response.body._shards.skipped !== 0)
        throw new SearchUnavailableError();
      assertCompleteSearch(response.body);
      if (measurePublicFilterIteratorSteps(response.body) > 128 * (slots + 1) * (text.leaves.length + 1))
        throw new SearchUnavailableError('Terminal posting work exceeded its request allowance');
      admitHitPayload(
        response.body,
        { sort, size, ...(capture.generation !== undefined && { generation: capture.generation }) },
        prefix,
      );
      const raw = response.body.hits.hits;
      if (
        raw.some((hit) => hit._index !== target || (sort === 'relevance' && hit._score !== hit.sort[0])) ||
        !(await posting.close())
      )
        throw new SearchUnavailableError('Terminal reader changed');
      if (raw.length >= size) return;
      const selected = raw.flatMap(terminalMatchedHit);
      if (selected.length > slots || (keyword && selected.length !== raw.length)) return;
      const matches = readSubjectMatchEvidencePage(selected, evidence);
      const hits: SearchHit[] = selected.map((hit, i) => ({
        id: hit._id,
        index: hit._index,
        partition: hit._source.partition,
        securityRevision: hit._source.security_revision,
        sort: hit.sort,
        matched: hit.matched_queries,
        engineEvidence: matches[i]!,
      }));
      const receipt = Object.freeze({});
      actual.set(receipt, {
        start,
        target,
        incarnation: posting.opening.uuid,
        capture,
        rows: Object.freeze(
          raw.map(({ _id: id, _source }) =>
            Object.freeze({
              id,
              partition: _source.partition,
              securityRevision: _source.security_revision,
            }),
          ),
        ),
      });
      return { receipt, hits };
    },
  };
}
