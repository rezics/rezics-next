import type { OpenSearch, SearchRequestWork } from './opensearch.ts';
import { SearchUnavailableError } from './opensearch.ts';
import {
  completePhysicalShards,
  physicalPitStatsQuery,
  physicalPitWitness,
  type PhysicalPitStats,
} from './physical-pit.ts';
import { conjunctiveSeparators, textOperandQuery, type TextNode } from './text.ts';
type Operand = Extract<TextNode, { kind: 'term' | 'phrase' }>;
function mandatoryOperands(node: TextNode): Operand[] {
  if (node.kind === 'term' || node.kind === 'phrase') return [node];
  if (node.kind !== 'and') return [];
  const neutral = conjunctiveSeparators(node.children, false)?.neutral;
  return node.children.filter((child) => !neutral?.has(child)).flatMap(mandatoryOperands);
}

type ReaderStats = PhysicalPitStats & {
  indices: Record<
    string,
    {
      shards: Record<string, { refresh?: { external_total?: number }; retention_leases?: { primary_term?: number } }[]>;
    }
  >;
};
type PhysicalPrimary = Readonly<{ uuid: string; term: number; node: string; historyUuid: string }>;

async function readTerminalReader(
  search: OpenSearch,
  target: string,
  work: SearchRequestWork,
  opening?: PhysicalPrimary,
) {
  // A missing initial capability can go to retained custody. After START, distinguish an
  // ordinary in-flight write on this same primary from malformed or changed ownership.
  const invalid = () => {
    if (opening) throw new SearchUnavailableError('Terminal physical owner changed or was incomplete');
    return undefined;
  };
  const r = await search.request<ReaderStats>('GET', `/${target}/_stats/docs,refresh`, undefined, {
    query: {
      ...physicalPitStatsQuery,
      filter_path:
        physicalPitStatsQuery.filter_path +
        ',indices.*.shards.*.refresh.external_total,indices.*.shards.*.retention_leases.primary_term',
    },
    work,
  });
  const index = r.body?.indices?.[target];
  if (
    r.status !== 200 ||
    !index ||
    Object.keys(r.body.indices).length !== 1 ||
    !completePhysicalShards(r.body._shards) ||
    r.body._shards.total !== 1 ||
    Object.keys(index.shards ?? {}).length !== 1 ||
    index.shards?.['0']?.length !== 1
  )
    return invalid();
  const copy = index.shards['0'][0];
  if (!copy) return invalid();
  const refresh = copy.refresh?.external_total;
  const term = copy.retention_leases?.primary_term;
  const historyUuid = copy.commit?.user_data?.history_uuid;
  const node = copy.routing?.node;
  if (
    typeof index.uuid !== 'string' ||
    !index.uuid ||
    typeof historyUuid !== 'string' ||
    !historyUuid ||
    typeof node !== 'string' ||
    !node ||
    copy.routing.primary !== true ||
    copy.routing.state !== 'STARTED' ||
    copy.routing.relocating_node !== null ||
    !Number.isSafeInteger(refresh) ||
    refresh! < 0 ||
    !Number.isSafeInteger(term) ||
    term! < 1 ||
    (opening &&
      (index.uuid !== opening.uuid ||
        term !== opening.term ||
        node !== opening.node ||
        historyUuid !== opening.historyUuid))
  )
    return invalid();
  const position = copy.seq_no;
  if (
    !position ||
    ![position.global_checkpoint, position.local_checkpoint, position.max_seq_no].every(
      (n) => Number.isSafeInteger(n) && n >= -1,
    ) ||
    position.global_checkpoint > position.local_checkpoint ||
    position.local_checkpoint > position.max_seq_no
  )
    return invalid();
  const primary = { uuid: index.uuid, term: term!, node, historyUuid };
  return { primary, refresh: refresh!, stats: r.body };
}

export async function readTerminalPhysicalCut(
  search: OpenSearch,
  target: string,
  work: SearchRequestWork,
  opening?: PhysicalPrimary,
) {
  const reader = await readTerminalReader(search, target, work, opening);
  if (!reader) return;
  return physicalCut(reader, target);
}

function physicalCut(reader: NonNullable<Awaited<ReturnType<typeof readTerminalReader>>>, target: string) {
  const history = physicalPitWitness(reader.stats, target, reader.primary.uuid);
  if (history) return { ...reader.primary, history, refresh: reader.refresh };
}

export type TerminalPhysicalCut = NonNullable<ReturnType<typeof physicalCut>>;
type PostingChoice = (count: number, cut: TerminalPhysicalCut, work: () => SearchRequestWork) => Promise<boolean>;
const choices = new WeakMap<OpenSearch, PostingChoice>();

/** Only a request-local reader can opt out of terminal scoring. Consume its choice once,
 * after the native mapping and token checks, before START or any ranked dispatch. */
export function offerTerminalPosting(reader: OpenSearch, choose: PostingChoice) {
  choices.set(reader, choose);
}

export const terminalProfileQuery = {
  allow_partial_search_results: false,
  filter_path: [
    'error,status,timed_out,terminated_early,_shards,hits.hits',
    'profile.shards.id,profile.shards.searches.query.type,profile.shards.searches.query.**.type',
    'profile.shards.searches.query.**.next_doc_count,profile.shards.searches.query.**.advance_count',
  ].join(','),
};

type Vectors = {
  docs?: {
    _index?: string;
    found?: boolean;
    term_vectors?: {
      search_text?: { terms?: Record<string, { doc_freq?: number; tokens?: { position?: number }[] }> };
    };
  }[];
};
function sparseTerm(vectors: Vectors, target: string, inputs: number, slots: number, allowAbsent: boolean) {
  if (!Array.isArray(vectors.docs) || vectors.docs.length !== inputs) return;
  let selected: { count: number; input: number } | undefined;
  for (const [input, vector] of vectors.docs.entries()) {
    if (vector._index !== target || vector.found !== true) return;
    const terms = Object.values(vector.term_vectors?.search_text?.terms ?? {});
    const positions = new Set<number>();
    if (
      !terms.length ||
      !terms.every(
        (t) =>
          Array.isArray(t.tokens) &&
          t.tokens.length &&
          t.tokens.every((token) => {
            const p = token.position;
            if (!Number.isSafeInteger(p) || p! < 0 || positions.has(p!)) return false;
            positions.add(p!);
            return true;
          }),
      )
    )
      continue;
    for (const term of terms)
      if (
        Number.isSafeInteger(term.doc_freq) &&
        (term.doc_freq! > 0 || (allowAbsent && term.doc_freq === 0)) &&
        term.doc_freq! <= slots &&
        (!selected || term.doc_freq! < selected.count)
      )
        selected = { count: term.doc_freq!, input };
  }
  return selected;
}

async function readPhysicalTextField(search: OpenSearch, target: string, work: SearchRequestWork): Promise<unknown> {
  const mapping = await search.request<
    Record<string, { mappings?: { search_text?: { mapping?: { search_text?: unknown } } } }>
  >('GET', `/${target}/_mapping/field/search_text`, undefined, { work });
  return mapping.status === 200 ? mapping.body?.[target]?.mappings?.search_text?.mapping?.search_text : undefined;
}

type TerminalPostings = {
  opening: PhysicalPrimary;
  work(): SearchRequestWork;
  close(): ReturnType<typeof readTerminalReader>;
  query(ranked: Record<string, unknown>): Record<string, unknown>;
};

export async function prepareTerminalPostings(
  search: OpenSearch,
  target: string,
  ast: TextNode,
  slots: number,
  deadline: number,
  readField: (
    search: OpenSearch,
    target: string,
    work: SearchRequestWork,
    opening: PhysicalPrimary,
  ) => Promise<unknown> = readPhysicalTextField,
  allowAbsent = false,
): Promise<TerminalPostings | undefined> {
  const choose = choices.get(search);
  choices.delete(search);
  const operands = mandatoryOperands(ast).slice(0, 8);
  if (!operands.length) return;
  let bytes = 0;
  const byteLimit = 64 * 1024 + 5 * 1024 * slots;
  const work = (): SearchRequestWork => ({
    bytes: byteLimit - bytes,
    deadline,
    settle(used) {
      bytes += used;
      if (bytes > byteLimit) throw new SearchUnavailableError();
    },
  });
  const reader = await readTerminalReader(search, target, work());
  if (!reader) return;
  const opening = reader.primary;
  const field = await readField(search, target, work(), opening);
  if (
    typeof field !== 'object' ||
    field === null ||
    !('type' in field) ||
    field.type !== 'text' ||
    !('analyzer' in field) ||
    field.analyzer !== 'cjk_bigram_v2' ||
    ('search_analyzer' in field && (field.search_analyzer ?? field.analyzer) !== field.analyzer) ||
    ('search_quote_analyzer' in field && (field.search_quote_analyzer ?? field.analyzer) !== field.analyzer)
  )
    return;
  const response = await search.request<Vectors>(
    'POST',
    `/${target}/_mtermvectors`,
    {
      parameters: {
        fields: ['search_text'],
        term_statistics: true,
        field_statistics: false,
        positions: true,
        offsets: false,
        payloads: false,
      },
      docs: operands.map(({ value }) => ({ doc: { search_text: value } })),
    },
    { query: { realtime: false }, work: work() },
  );
  if (response.status !== 200) return;
  // Frequencies only nominate a cheap mandatory filter. Complete exhaustion is
  // checked against the actual reader that also executes the original ranking.
  const bound = sparseTerm(
    response.body,
    target,
    operands.length,
    operands.length > 1 ? 2 * slots : slots,
    allowAbsent,
  );
  if (!bound) return;
  if (choose && ast.kind === 'term') {
    const cut = physicalCut(reader, target);
    if (cut && (await choose(bound.count, cut, work))) return;
  }
  const operand = operands[bound.input]!;
  // Only the outer anchor is evidence. Named operands would repeat their
  // membership checks in the engine's fetch phase for every examined hit.
  const anchor =
    bound.count <= slots
      ? textOperandQuery(operand, 'search_text')
      : { bool: { filter: operands.map((required) => textOperandQuery(required, 'search_text')) } };
  return {
    opening,
    work,
    close: () => readTerminalReader(search, target, work(), opening),
    query(ranked: Record<string, unknown>) {
      return {
        bool: {
          filter: { bool: { filter: anchor, _name: 'terminal_anchor' } },
          should: [{ bool: { must: ranked, _name: 'terminal_match' } }],
          minimum_should_match: 0,
        },
      };
    },
  };
}

/** Every raw hit must identify the mandatory native filter. Remove planner names
 * before the original named clauses reach match evidence or public adapters. */
export function terminalMatchedHit<T extends { matched_queries?: string[]; _score?: number }>(hit: T) {
  const names = hit.matched_queries;
  if (!Array.isArray(names) || !names.includes('terminal_anchor')) throw new SearchUnavailableError();
  if (!names.includes('terminal_match')) {
    if (hit._score !== 0) throw new SearchUnavailableError();
    return [];
  }
  return [{ ...hit, matched_queries: names.filter((name) => !name.startsWith('terminal_')) }];
}
