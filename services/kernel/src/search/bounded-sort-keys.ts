import type { BookBirthAnalysis } from './book-birth-analysis.ts';
import { readPhysicalMatchAtomFormat } from './match-atoms.ts';
import { MAX_NAME_SORT_CHARACTERS } from './document.ts';
import { analyzeInstalledMany, ENGINE_ANALYSIS_LIMITS, NAME_KEY_NORMALIZER } from './engine-analysis.ts';
import type { OpenSearch } from './opensearch.ts';

const MAX_ANALYSIS_BATCH_BYTES = 64 * 1024;
const encoder = new TextEncoder();

function isScalarString(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

function analysisBatches(names: readonly string[], maximumValues: number, emptyRequestBytes: number): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let requestBytes = emptyRequestBytes;

  for (const name of names) {
    const encodedNameBytes = encoder.encode(JSON.stringify(name)).byteLength;
    const nextBytes = requestBytes + encodedNameBytes + (current.length === 0 ? 0 : 1);
    if (current.length > 0 && (current.length >= maximumValues || nextBytes > MAX_ANALYSIS_BATCH_BYTES)) {
      batches.push(current);
      current = [];
      requestBytes = emptyRequestBytes;
    }

    // A single name may exceed the batch byte limit. Keep it whole and alone, matching the old writer's
    // admission of that name while preventing it from making any neighboring request unbounded.
    requestBytes += encodedNameBytes + (current.length === 0 ? 0 : 1);
    current.push(name);
  }

  if (current.length > 0) batches.push(current);
  return batches;
}

function normalizedKey(
  name: string,
  tokens: readonly { token: string; position: number; startOffset: number; endOffset: number }[],
): string {
  // The analysis adapter represents an empty input with an empty token list.
  if (name.length === 0 && tokens.length === 0) return '';
  if (tokens.length !== 1) throw new TypeError('OpenSearch name_key must return exactly one token per input');
  const token = tokens[0]!;
  if (
    !isScalarString(token.token) ||
    token.position !== 0 ||
    token.startOffset !== 0 ||
    token.endOffset !== name.length
  )
    throw new TypeError('OpenSearch name_key returned an invalid token position or value');
  return token.token;
}

/** Prepare full native name sort keys before bulk writes, replacing oversized keys with null. */
export async function prepareBoundedSortKeys<
  Action extends { op: 'index'; document: { name_sort?: string | null } } | { op: 'delete' },
>(search: OpenSearch, index: string, actions: readonly Action[], birth?: BookBirthAnalysis): Promise<Action[]> {
  // Historical target mappings are immutable. Only writes with an ambiguous native text value
  // need to inspect this capability. The same preparation runs for replay and reconciliation.
  if (actions.some((action) => action.op === 'index' && 'match_atoms' in action.document)) {
    const format = await readPhysicalMatchAtomFormat(search, index);
    if (format === 'legacy') {
      actions = actions.map((action) => {
        if (action.op !== 'index' || !('match_atoms' in action.document)) return action;
        const { match_atoms: _atoms, ...document } = action.document;
        return { ...action, document };
      });
    }
  }
  // Set preserves first-seen order while keeping duplicate names out of native analysis.
  const distinctNames = new Set<string>();
  for (const action of actions) {
    if (action.op === 'index' && typeof action.document.name_sort === 'string')
      distinctNames.add(action.document.name_sort);
  }

  const names = [...distinctNames];
  if (names.length === 0) return actions.map((action) => action);

  // Read the owner limits only when native normalization is needed. One key yields one token, so the value count
  // keeps all concurrently analyzed batches within the engine's token ceiling.
  const maximumValues = Math.max(1, Math.floor(ENGINE_ANALYSIS_LIMITS.tokens / ENGINE_ANALYSIS_LIMITS.concurrency));
  const emptyRequestBytes = encoder.encode(JSON.stringify({ normalizer: NAME_KEY_NORMALIZER, text: [] })).byteLength;
  const batches = analysisBatches(names, maximumValues, emptyRequestBytes);
  const normalized = new Map<string, string>();
  let next = 0;
  let failed = false;
  let failure: unknown;

  async function worker(): Promise<void> {
    while (!failed) {
      const position = next;
      next += 1;
      const batch = batches[position];
      if (batch === undefined) return;
      try {
        const groups =
          birth?.search === search && birth.index === index
            ? await birth.names(batch)
            : await analyzeInstalledMany(search, index, { normalizer: NAME_KEY_NORMALIZER, text: batch });
        for (let item = 0; item < batch.length; item += 1)
          normalized.set(batch[item]!, normalizedKey(batch[item]!, groups[item]!));
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
        return;
      }
    }
  }

  const concurrency = Math.min(ENGINE_ANALYSIS_LIMITS.concurrency, batches.length);
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (failed) throw failure;

  return actions.map((action) => {
    if (action.op !== 'index' || typeof action.document.name_sort !== 'string') return action;
    const value = normalized.get(action.document.name_sort);
    if (value === undefined) throw new Error('OpenSearch name_key result is missing');
    const name_sort = value.length <= MAX_NAME_SORT_CHARACTERS ? value : null;
    if (name_sort === action.document.name_sort) return action;
    return { ...action, document: { ...action.document, name_sort } };
  });
}
