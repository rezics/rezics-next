import { createHash } from 'node:crypto';
import type { BookBirthAnalysis } from './book-birth-analysis.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import type { DiscoveryConsumerCaptureInput } from './discovery.ts';
import type { SubjectDocument } from './document.ts';
import {
  analyzeInstalledMany,
  CJK_ANALYZER,
  SearchAnalysisTokenLimitError,
  type EngineToken,
} from './engine-analysis.ts';
import { BOOK_RANK_ANALYSIS_FIELDS, discoveryIndexName, hasBookRankAnalysis } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import { conjunctiveSeparators } from './text.ts';

/** Counts of distinct native terms, split on the analyzed token rather than the source language. */
export type BookTermCounts = readonly [number, number];

// Two six-bit positions per analyzed term. Collisions may suppress an
// exclusion. No positive match, ranking or disclosure relies on a slot.
const maxIndexedSlots = 16;
function slotOf(term: string) {
  return createHash('sha256').update(term).digest().readUInt16BE(0) >>> 4;
}

const maxValues = 64;
const maxBytes = 4096;
const maxQueries = 128;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const known = new WeakMap<OpenSearch, Set<string>>();
async function qualify(search: OpenSearch, owner: OpenSearch, target: DiscoveryTarget, index: string) {
  const key = JSON.stringify([index, target.uuid, target.incarnation]);
  const qualified = known.get(owner) ?? new Set<string>();
  if (qualified.has(key)) return true;
  const { status, body } = await search.request('GET', '/' + index, undefined, {
    query: { filter_path: '*.settings.index.uuid,*.mappings._meta.incarnation,' + BOOK_RANK_ANALYSIS_FIELDS },
  });
  const entry = record(body) && body[index];
  if (
    status !== 200 ||
    !record(entry) ||
    !record(entry.settings) ||
    !record(entry.settings.index) ||
    !record(entry.mappings) ||
    !record(entry.mappings._meta) ||
    entry.settings.index.uuid !== target.uuid ||
    entry.mappings._meta.incarnation !== target.incarnation ||
    !hasBookRankAnalysis(entry.settings.index, entry.mappings)
  )
    return false;
  if (qualified.size >= 16) qualified.delete(qualified.values().next().value!);
  qualified.add(key);
  known.set(owner, qualified);
  return true;
}

function bounds(groups: readonly (readonly EngineToken[])[], required: boolean) {
  const seen = new Set<string>();
  let ascii = 0;
  for (const group of groups) {
    let last = -1;
    for (const { position, token } of group) {
      // A stacked alternative is not an independent obligation in an AND match.
      if (required && position <= last) return;
      last = position;
      if (seen.has(token)) continue;
      seen.add(token);
      if (Buffer.byteLength(token) === token.length) ascii++;
    }
  }
  if (!seen.size) return;
  const counts: BookTermCounts = [ascii, seen.size - ascii];
  return { counts, seen };
}

async function countTerms(
  search: OpenSearch,
  owner: OpenSearch,
  target: DiscoveryTarget,
  values: string[],
  required: boolean,
  birth?: BookBirthAnalysis,
) {
  if (!values.length || values.length > maxValues || Buffer.byteLength(JSON.stringify(values)) > maxBytes) return;
  const index = discoveryIndexName(target.prefix, target.generation);
  if (!(await qualify(search, owner, target, index))) return;
  try {
    const groups =
      birth?.search === search && birth.index === index
        ? await birth.terms(values)
        : await analyzeInstalledMany(search, index, { analyzer: CJK_ANALYZER, text: values });
    return bounds(groups, required);
  } catch (error) {
    if (error instanceof SearchAnalysisTokenLimitError) return;
    throw error;
  }
}

export async function indexedBookTerms(
  search: OpenSearch,
  target: DiscoveryTarget,
  document: Pick<SubjectDocument, 'names' | 'descriptions'>,
  birth?: BookBirthAnalysis,
) {
  if ('search_text' in document || document.names.length + document.descriptions.length > maxValues) return;
  const result = await countTerms(search, search, target, [...document.names, ...document.descriptions], false, birth);
  if (!result) return;
  // All distinct terms or no slots. A prefix could hide a matching alias.
  return {
    terms: result.counts,
    ...(result.seen.size <= maxIndexedSlots && { termSlots: Array.from(result.seen, slotOf) }),
  };
}

/** Only positive AND operands with no neutral alternatives supply mandatory terms.
 * The cache holds a digest, two counts and one mandatory slot. Each cold read pays the owner's engine meter.
 */
export function createRequiredBookTerms(owner: OpenSearch) {
  const reads = new Map<string, { counts: BookTermCounts; slot: number }>();
  return async (
    search: OpenSearch,
    target: DiscoveryTarget,
    plan: Pick<DiscoveryConsumerCaptureInput, 'text' | 'textField' | 'creditQualifiers'>,
  ) => {
    if (plan.textField || !plan.text || plan.creditQualifiers) return;
    const terms = plan.text.kind === 'and' ? plan.text.children : [plan.text];
    if (terms.length > maxValues || conjunctiveSeparators(terms, false)) return;
    const values: string[] = [];
    for (const term of terms) {
      if (term.kind !== 'term') return;
      values.push(term.value);
    }
    const key = createHash('sha256')
      .update(JSON.stringify([target.uuid, target.incarnation, values]))
      .digest('hex');
    const cached = reads.get(key);
    if (cached) return cached;
    const result = await countTerms(search, owner, target, values, true);
    if (!result) return;
    const demand = { counts: result.counts, slot: slotOf(result.seen.values().next().value!) };
    if (reads.size >= maxQueries) reads.delete(reads.keys().next().value!);
    reads.set(key, demand);
    return demand;
  };
}
