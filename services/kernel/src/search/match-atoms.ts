import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { publicNames } from './document-names.ts';
import type { IndexedSubject } from './source.ts';

export const MATCH_ATOM_LIMITS = Object.freeze({ count: 128, scanBytes: 32 * 1024, valueBytes: 1024 });

export const MATCH_EVIDENCE_LIMITS = Object.freeze({
  reasons: 3,
  spans: 8,
  textBytes: 256,
  fragmentBytes: 1024,
  scanBytes: MATCH_ATOM_LIMITS.scanBytes,
  enginePageBytes: 262_144,
  pageBytes: 131_072,
});

export type MatchAtom = { field: 'title' | 'alias' | 'description'; language: string; value: string };

export function* publicMatchAtoms(subject: IndexedSubject): Generator<MatchAtom> {
  yield* publicNames(subject);
  for (const description of subject.descriptions) yield { field: 'description', ...description };
}

/** Preserve projected name order and keep native identities where a flat field combines distinct atoms. */
export function subjectMatchText(subject: IndexedSubject): {
  names: string[];
  descriptions: string[];
  match_atoms?: MatchAtom[];
} {
  const names = new Set<string>();
  const descriptions = new Set<string>();
  const groups = new Map<string, Map<string, MatchAtom>>();
  let bytes = 0;
  for (const atom of publicMatchAtoms(subject)) {
    const description = atom.field === 'description';
    (description ? descriptions : names).add(atom.value);
    if (bytes > MATCH_ATOM_LIMITS.scanBytes) continue;
    const size = Buffer.byteLength(atom.value);
    bytes += Buffer.byteLength(atom.language) + size;
    if (size > MATCH_ATOM_LIMITS.valueBytes || bytes > MATCH_ATOM_LIMITS.scanBytes) continue;
    const key = (description ? 'd' : 'n') + atom.value;
    let identities = groups.get(key);
    if (!identities) {
      identities = new Map();
      groups.set(key, identities);
    }
    identities.set(atom.field + '\0' + atom.language, atom);
  }
  const text = { names: [...names], descriptions: [...descriptions] };
  if (bytes > MATCH_ATOM_LIMITS.scanBytes) return text;
  const atoms: MatchAtom[] = [];
  for (const identities of groups.values()) {
    if (identities.size > 1) atoms.push(...identities.values());
    if (atoms.length > MATCH_ATOM_LIMITS.count) return text;
  }
  return atoms.length ? { ...text, match_atoms: atoms } : text;
}

export function matchAtom(value: unknown): value is MatchAtom {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const atom = value as Partial<MatchAtom>;
  return (
    Object.keys(atom).length === 3 &&
    (atom.field === 'title' || atom.field === 'alias' || atom.field === 'description') &&
    typeof atom.language === 'string' &&
    atom.language.length > 0 &&
    atom.language.length <= 64 &&
    typeof atom.value === 'string' &&
    atom.value.length > 0 &&
    Buffer.byteLength(atom.value) <= MATCH_ATOM_LIMITS.valueBytes
  );
}

/** The optional nested analyzer must obey the same token and offset recipe as the original flat field. */
export function matchAtomIndexFormat(mappings: unknown): 'legacy' | 'attributed' | 'invalid' {
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(mappings) || !record(mappings.properties) || (mappings._meta !== undefined && !record(mappings._meta)))
    return 'invalid';
  const marker = mappings._meta?.match_atom_format;
  const nested = mappings.properties.match_atoms;
  if (marker === undefined && nested === undefined) return 'legacy';
  if (
    marker !== 1 ||
    !record(nested) ||
    nested.type !== 'nested' ||
    nested.dynamic !== 'strict' ||
    !record(nested.properties)
  )
    return 'invalid';
  const { field, language, value } = nested.properties;
  const keyword = (v: unknown) => record(v) && v.type === 'keyword' && v.index !== false;
  return keyword(field) &&
    keyword(language) &&
    record(value) &&
    value.type === 'text' &&
    value.analyzer === 'cjk_bigram_v2' &&
    (value.search_analyzer === undefined || value.search_analyzer === value.analyzer) &&
    value.index_options === 'offsets' &&
    value.index !== false
    ? 'attributed'
    : 'invalid';
}

export async function readPhysicalMatchAtomFormat(search: OpenSearch, index: string): Promise<'legacy' | 'attributed'> {
  const { status, body } = await search.request<Record<string, { mappings?: unknown }>>(
    'GET',
    `/${index}/_mapping`,
    undefined,
    {
      query: {
        filter_path:
          '*.mappings.properties.names.type,*.mappings._meta.match_atom_format,*.mappings.properties.match_atoms',
      },
    },
  );
  const format = matchAtomIndexFormat(body?.[index]?.mappings);
  if (status !== 200 || format === 'invalid')
    throw new SearchUnavailableError('Subject text evidence mapping is unavailable');
  return format;
}
