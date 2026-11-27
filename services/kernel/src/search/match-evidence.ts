import { createHash } from 'node:crypto';
import type { IndexedSubject } from './source.ts';
import type { TextLeaf } from './text.ts';
import { MATCH_ATOM_LIMITS, matchAtom, publicMatchAtoms, type MatchAtom } from './match-atoms.ts';

export type MatchEvidenceField = 'title' | 'alias' | 'description';
export type MatchEvidenceReason = {
  field: MatchEvidenceField;
  language: string;
  text: string;
  spans: { start: number; end: number }[];
};
export type MatchEvidence =
  | { state: 'absent' }
  | { state: 'unsupported' }
  | { state: 'unavailable' }
  | {
      state: 'current';
      source: { id: string; revision: number };
      query: string;
      reasons: MatchEvidenceReason[];
    };

export const MATCH_EVIDENCE_LIMITS = Object.freeze({
  reasons: 3,
  spans: 8,
  textBytes: 256,
  fragmentBytes: 1024,
  scanBytes: MATCH_ATOM_LIMITS.scanBytes,
  enginePageBytes: 262_144,
  pageBytes: 131_072,
});

export type MatchEvidenceQuery = Readonly<{
  query: Record<string, unknown>;
  highlight: Record<string, unknown>;
  queryBinding: string;
  names: Readonly<Record<'names' | 'descriptions', readonly string[]>>;
}>;

type CompiledText = { query: Record<string, unknown>; leaves: readonly TextLeaf[] };
type TextField = 'names' | 'descriptions';
const textFields: readonly TextField[] = ['names', 'descriptions'];

function leafQuery(field: string, leaf: TextLeaf, name: string): Record<string, unknown> {
  return leaf.kind === 'term'
    ? { match: { [field]: { query: leaf.value, operator: 'and', boost: 0, _name: name } } }
    : { match_phrase: { [field]: { query: leaf.value, boost: 0, _name: name } } };
}

/** Add zero-score named field probes while retaining the installed text query as the sole required clause. */
export function compileMatchEvidence(compiled: CompiledText): MatchEvidenceQuery {
  const names: Record<TextField, string[]> = { names: [], descriptions: [] };
  const probes: Record<TextField, Record<string, unknown>[]> = { names: [], descriptions: [] };
  for (const leaf of compiled.leaves) {
    if (leaf.negated) continue;
    for (const field of textFields) {
      const name = `e_${field === 'names' ? 'n' : 'd'}_${leaf.name}`;
      names[field].push(name);
      probes[field].push(leafQuery(field, leaf, name));
    }
  }
  const should = textFields.flatMap((field) => probes[field]);
  const positive = compiled.leaves.filter((leaf) => !leaf.negated);
  if (positive.length) {
    const atomField = 'match_atoms.value';
    const clause = {
      bool: { should: positive.map((leaf) => leafQuery(atomField, leaf, 'a_' + leaf.name)), minimum_should_match: 1 },
    };
    // Optional, zero-score: older physical generations and ordinary flat values retain their native query.
    should.push({
      nested: {
        path: 'match_atoms',
        ignore_unmapped: true,
        score_mode: 'none',
        query: clause,
        inner_hits: {
          name: 'matched_subject_atoms',
          size: MATCH_EVIDENCE_LIMITS.reasons,
          _source: true,
          highlight: {
            pre_tags: ['<em>'],
            post_tags: ['</em>'],
            encoder: 'html',
            fields: { [atomField]: { type: 'unified', fragment_size: 128, number_of_fragments: 1 } },
          },
        },
      },
    });
  }
  return {
    query: {
      bool: {
        must: [compiled.query],
        should,
        minimum_should_match: 0,
      },
    },
    highlight: {
      pre_tags: ['<em>'],
      post_tags: ['</em>'],
      encoder: 'html',
      require_field_match: true,
      fields: Object.fromEntries(
        textFields.flatMap((field) =>
          probes[field].length
            ? [
                [
                  field,
                  {
                    type: 'unified',
                    force_source: true,
                    fragment_size: 128,
                    number_of_fragments: MATCH_EVIDENCE_LIMITS.reasons,
                    highlight_query: { bool: { should: probes[field], minimum_should_match: 1 } },
                  },
                ],
              ]
            : [],
        ),
      ),
    },
    queryBinding: createHash('sha256').update(JSON.stringify(compiled.query)).digest('hex'),
    names,
  };
}

type MatchedAtom = { atom: MatchAtom; fragment: string; name: string };
type EngineIdentity = { _id: unknown; _index: unknown };

export type EngineMatchEvidence = Readonly<{
  matched: readonly string[];
  highlight?: unknown;
  atoms?: readonly MatchedAtom[];
  malformed?: boolean;
}>;

function readMatchedAtoms(
  inner: unknown,
  parent: EngineIdentity | undefined,
  plan: MatchEvidenceQuery,
  admittedMatches: readonly string[],
): MatchedAtom[] | null {
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  if (inner === undefined) return [];
  if (!record(inner)) return null;
  const result = inner.matched_subject_atoms;
  if (result === undefined) return [];
  if (
    !record(result) ||
    !record(result.hits) ||
    !Array.isArray(result.hits.hits) ||
    result.hits.hits.length > MATCH_EVIDENCE_LIMITS.reasons
  )
    return null;
  const atoms: MatchedAtom[] = [];
  for (const hit of result.hits.hits) {
    if (
      !record(hit) ||
      !parent ||
      typeof parent._id !== 'string' ||
      typeof parent._index !== 'string' ||
      hit._id !== parent._id ||
      hit._index !== parent._index ||
      !record(hit._nested) ||
      hit._nested.field !== 'match_atoms' ||
      !Number.isSafeInteger(hit._nested.offset) ||
      (hit._nested.offset as number) < 0 ||
      (hit._nested.offset as number) >= MATCH_ATOM_LIMITS.count ||
      !matchAtom(hit._source) ||
      !record(hit.highlight)
    )
      return null;
    const values = hit.highlight['match_atoms.value'];
    if (
      !Array.isArray(values) ||
      values.length !== 1 ||
      typeof values[0] !== 'string' ||
      Buffer.byteLength(values[0]) > MATCH_EVIDENCE_LIMITS.fragmentBytes
    )
      return null;
    const field = hit._source.field === 'description' ? 'descriptions' : 'names';
    if (!Array.isArray(hit.matched_queries) || hit.matched_queries.length > 256) return null;
    const innerNames = new Set(hit.matched_queries);
    const name = plan.names[field].find(
      (query) => admittedMatches.includes(query) && innerNames.has('a_' + query.slice(4)),
    );
    if (!name) return null;
    atoms.push({ atom: { ...hit._source }, fragment: values[0], name });
  }
  return atoms;
}

export function readEngineMatchEvidence(
  matched: unknown,
  highlight: unknown,
  plan: MatchEvidenceQuery,
  inner?: unknown,
  parent?: EngineIdentity,
): EngineMatchEvidence {
  if (
    !Array.isArray(matched) ||
    matched.length > 256 ||
    !matched.every((value) => typeof value === 'string' && value.length <= 128) ||
    new Set(matched).size !== matched.length
  )
    return { matched: [], malformed: true };
  const admittedNames = new Set([...plan.names.names, ...plan.names.descriptions]);
  const admittedMatches = matched.filter((value) => admittedNames.has(value));
  const atoms = readMatchedAtoms(inner, parent, plan, admittedMatches);
  if (!atoms) return { matched: admittedMatches, malformed: true };
  if (highlight === undefined) return { matched: admittedMatches, ...(atoms.length ? { atoms } : {}) };
  if (!highlight || typeof highlight !== 'object' || Array.isArray(highlight))
    return { matched: admittedMatches, malformed: true };
  const fields = highlight as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== 'names' && key !== 'descriptions'))
    return { matched: admittedMatches, malformed: true };
  const copied: Record<string, string[]> = {};
  let bytes = 0;
  for (const key of ['names', 'descriptions'] as const) {
    const fragments = fields[key];
    if (fragments === undefined) continue;
    if (
      !Array.isArray(fragments) ||
      fragments.length > MATCH_EVIDENCE_LIMITS.reasons ||
      !fragments.every(
        (value) =>
          typeof value === 'string' &&
          value.isWellFormed() &&
          Buffer.byteLength(value, 'utf8') <= MATCH_EVIDENCE_LIMITS.fragmentBytes,
      )
    )
      return { matched: admittedMatches, malformed: true };
    for (const fragment of fragments) bytes += Buffer.byteLength(fragment, 'utf8');
    copied[key] = [...fragments];
  }
  if (bytes > 2 * MATCH_EVIDENCE_LIMITS.reasons * MATCH_EVIDENCE_LIMITS.fragmentBytes)
    return { matched: admittedMatches, malformed: true };
  return { matched: admittedMatches, highlight: copied, ...(atoms.length ? { atoms } : {}) };
}

/** Bind evidence to the physical hit and apply the page limit before retaining or disclosing it. */
export function readSubjectMatchEvidencePage(
  hits: readonly (EngineIdentity & { matched_queries?: string[]; highlight?: unknown; inner_hits?: unknown })[],
  plan: MatchEvidenceQuery,
): readonly EngineMatchEvidence[] {
  const evidence = hits.map((hit) =>
    readEngineMatchEvidence(hit.matched_queries ?? [], hit.highlight, plan, hit.inner_hits, hit),
  );
  const bytes = evidence.reduce((total, value) => total + Buffer.byteLength(JSON.stringify(value), 'utf8'), 0);
  return bytes <= MATCH_EVIDENCE_LIMITS.enginePageBytes
    ? evidence
    : hits.map((hit) => ({ matched: [...(hit.matched_queries ?? [])], malformed: true }));
}

type Fragment = { text: string; spans: { start: number; end: number }[] };

function decodeEntity(value: string): string | undefined {
  if (value === '&amp;') return '&';
  if (value === '&lt;') return '<';
  if (value === '&gt;') return '>';
  if (value === '&quot;') return '"';
  if (value === '&#39;' || value === '&apos;') return "'";
  const numeric = /^&#(?:x([0-9a-f]{1,6})|(\d{1,7}));$/i.exec(value);
  if (!numeric) return undefined;
  const point = numeric[1] ? Number.parseInt(numeric[1], 16) : Number(numeric[2]);
  if (point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return undefined;
  return String.fromCodePoint(point);
}

/** Parse only the server-owned <em> markers and standard escaped text; raw engine markup is never serialized. */
function parseFragment(value: unknown): Fragment | undefined {
  if (
    typeof value !== 'string' ||
    !value.isWellFormed() ||
    Buffer.byteLength(value, 'utf8') > MATCH_EVIDENCE_LIMITS.fragmentBytes
  )
    return undefined;
  let text = '';
  let open: number | undefined;
  const spans: { start: number; end: number }[] = [];
  for (let index = 0; index < value.length;) {
    if (value.startsWith('<em>', index)) {
      if (open !== undefined) return undefined;
      open = text.length;
      index += 4;
      continue;
    }
    if (value.startsWith('</em>', index)) {
      if (open === undefined || open === text.length) return undefined;
      spans.push({ start: open, end: text.length });
      open = undefined;
      index += 5;
      continue;
    }
    if (value[index] === '<') return undefined;
    if (value[index] === '&') {
      const end = value.indexOf(';', index + 1);
      if (end < 0 || end - index > 12) return undefined;
      const decoded = decodeEntity(value.slice(index, end + 1));
      if (decoded === undefined) return undefined;
      text += decoded;
      index = end + 1;
      continue;
    }
    const point = value.codePointAt(index);
    if (point === undefined) return undefined;
    const character = String.fromCodePoint(point);
    text += character;
    index += character.length;
  }
  if (open !== undefined || text.length === 0 || spans.length === 0) return undefined;
  if (!text.isWellFormed() || Buffer.byteLength(text, 'utf8') > MATCH_EVIDENCE_LIMITS.textBytes) return undefined;
  if (
    spans.some(
      ({ start, end }) =>
        start < 0 ||
        end > text.length ||
        start >= end ||
        (start > 0 && /[\uD800-\uDBFF]/.test(text[start - 1]!)) ||
        (end < text.length && /[\uDC00-\uDFFF]/.test(text[end]!)),
    )
  )
    return undefined;
  return { text, spans: spans.slice(0, MATCH_EVIDENCE_LIMITS.spans) };
}

/** Project only engine-highlighted excerpts that map to one current public source value and language. */
export function projectMatchEvidence(
  subject: IndexedSubject,
  candidate: EngineMatchEvidence | undefined,
  plan: MatchEvidenceQuery | undefined,
): MatchEvidence {
  if (!plan) return { state: 'absent' };
  if (!candidate || candidate.malformed) return { state: 'unavailable' };
  const matched = new Set(candidate.matched);
  if (matched.size !== candidate.matched.length) return { state: 'unavailable' };
  const highlight = candidate.highlight;
  if (!highlight || typeof highlight !== 'object' || Array.isArray(highlight)) return { state: 'unavailable' };
  const fields = highlight as Record<string, unknown>;
  const reasons: MatchEvidenceReason[] = [];
  const reported = new Set<string>();
  const sources: MatchAtom[] = [];
  let scanned = 0;
  for (const source of publicMatchAtoms(subject)) {
    scanned += Buffer.byteLength(source.language, 'utf8') + Buffer.byteLength(source.value, 'utf8');
    if (scanned > MATCH_EVIDENCE_LIMITS.scanBytes) return { state: 'unavailable' };
    sources.push(source);
  }
  for (const { atom, fragment: raw, name } of candidate.atoms ?? []) {
    const field = atom.field === 'description' ? 'descriptions' : 'names';
    if (!plan.names[field].includes(name) || !matched.has(name)) return { state: 'unavailable' };
    const fragment = parseFragment(raw);
    if (
      !fragment ||
      !atom.value.includes(fragment.text) ||
      !sources.some(
        (source) => source.field === atom.field && source.language === atom.language && source.value === atom.value,
      )
    )
      return { state: 'unavailable' };
    const identity = JSON.stringify([atom.field, atom.language, fragment.text]);
    if (!reported.has(identity)) {
      reported.add(identity);
      reasons.push({ field: atom.field, language: atom.language, text: fragment.text, spans: fragment.spans });
    }
  }
  for (const [engineField, publicField] of [
    ['names', 'title'],
    ['descriptions', 'description'],
  ] as const) {
    if (!plan.names[engineField].some((name) => matched.has(name))) continue;
    const fragments = fields[engineField];
    if (!Array.isArray(fragments) || fragments.length < 1 || fragments.length > MATCH_EVIDENCE_LIMITS.reasons)
      return { state: 'unavailable' };
    for (const rawFragment of fragments) {
      const fragment = parseFragment(rawFragment);
      if (!fragment) return { state: 'unavailable' };
      const identities = new Map<string, MatchAtom>();
      for (const source of sources) {
        if (
          (engineField === 'names'
            ? source.field === 'title' || source.field === 'alias'
            : source.field === publicField) &&
          source.value.includes(fragment.text)
        ) {
          identities.set(`${source.field}\0${source.language}\0${source.value}`, source);
          if (identities.size > 1) break;
        }
      }
      if (identities.size === 0) return { state: 'unavailable' };
      // A short ambiguous excerpt cannot identify its language. A different excerpt
      // from the same engine response may still uniquely identify a current source.
      if (identities.size > 1) continue;
      const source = [...identities.values()][0]!;
      const reason = JSON.stringify([source.field, source.language, fragment.text]);
      if (reported.has(reason)) continue;
      reported.add(reason);
      reasons.push({ field: source.field, language: source.language, text: fragment.text, spans: fragment.spans });
    }
  }
  if (reasons.length === 0) return { state: 'unavailable' };
  return {
    state: 'current',
    source: { id: subject.id, revision: subject.securityRevision },
    query: plan.queryBinding,
    reasons: reasons.slice(0, MATCH_EVIDENCE_LIMITS.reasons),
  };
}

export function boundMatchEvidencePage<T extends { matchEvidence: MatchEvidence }>(hits: readonly T[]): T[] {
  const result = hits.map((hit) => ({ ...hit }));
  let bytes = 0;
  try {
    for (const hit of result) {
      bytes += Buffer.byteLength(JSON.stringify(hit.matchEvidence), 'utf8');
      if (bytes > MATCH_EVIDENCE_LIMITS.pageBytes)
        return result.map((item) => ({
          ...item,
          matchEvidence: item.matchEvidence.state === 'current' ? { state: 'unavailable' } : item.matchEvidence,
        }));
    }
  } catch {
    return result.map((item) => ({
      ...item,
      matchEvidence: item.matchEvidence.state === 'current' ? { state: 'unavailable' } : item.matchEvidence,
    }));
  }
  return result;
}
