import {
  analyzeInstalledMany,
  CJK_ANALYZER,
  NAME_KEY_NORMALIZER,
  SearchAnalysisTokenLimitError,
} from './engine-analysis.ts';
import type { OpenSearch } from './opensearch.ts';
import { BOOK_INDEX_COHORT_WIDTH } from './contract/indexing.ts';

// Independent values in the installed analyzer have native UTF-16 offsets.
// Require a complete, nonempty final value even when an entire Book emits no
// tokens. A Book containing the same text cannot be mistaken for this slot.
const end = 'qz';
const maxValues = 64;
const maxBytes = 4096;
type Groups = Awaited<ReturnType<typeof analyzeInstalledMany>>;
type Member = { values: string[]; result: PromiseWithResolvers<Groups | undefined> };

function collector(search: OpenSearch, index: string, mode: { normalizer: string } | { analyzer: string }) {
  const read = (text: readonly string[]) => analyzeInstalledMany(search, index, { ...mode, text });
  let open: Member[] | undefined;

  async function flush(group: Member[]) {
    if (open !== group) return;
    open = undefined;
    try {
      if (group.length === 1) return;
      const text = group.flatMap(({ values }) => [...values, end]);
      if (text.length > maxValues || Buffer.byteLength(JSON.stringify(text)) > maxBytes) return;
      const tokens = await read(text);
      let offset = 0;
      const portions: Groups[] = [];
      for (const { values } of group) {
        const after = offset + values.length;
        const boundary = tokens[after];
        const token = boundary?.[0];
        if (
          boundary?.length !== 1 ||
          !token ||
          token.token !== end ||
          token.startOffset !== 0 ||
          token.endOffset !== end.length
        )
          return;
        portions.push(tokens.slice(offset, after));
        offset = after + 1;
      }
      if (offset === tokens.length) group.forEach(({ result }, i) => result.resolve(portions[i]));
    } catch (error) {
      // The aggregate alone may hit the engine token budget. A transport
      // failure or malformed result still fails this turn for every member.
      if (!(error instanceof SearchAnalysisTokenLimitError)) for (const { result } of group) result.reject(error);
    } finally {
      for (const { result } of group) result.resolve(undefined);
    }
  }

  return async (input: readonly string[]): Promise<Groups> => {
    if (
      !input.length ||
      input.length >= maxValues ||
      input.some((value) => !value.isWellFormed() || value.length > maxBytes)
    )
      return read(input);
    const group: Member[] = (open ??= []);
    const result = Promise.withResolvers<Groups | undefined>();
    const values = [...input];
    group.push({ values, result });
    if (group.length === 1) setImmediate(() => void flush(group));
    if (group.length === BOOK_INDEX_COHORT_WIDTH) void flush(group);
    // An unproved split supplies no partial terms. Each original resumes
    // with its own unchanged analysis and token budget.
    return (await result.promise) ?? read(values);
  };
}

/** One writer and physical index. Only inputs already ready on this turn can
 * share a request. No result can be reused after the roster is sealed. */
function createBookBirthAnalysis(search: OpenSearch, index: string) {
  return {
    search,
    index,
    names: collector(search, index, { normalizer: NAME_KEY_NORMALIZER }),
    terms: collector(search, index, { analyzer: CJK_ANALYZER }),
  };
}
export type BookBirthAnalysis = ReturnType<typeof createBookBirthAnalysis>;

/** Rotation starts an independent roster even if a name is reused.
 * Existing callers still require both their normal physical checks. */
export function bookBirthAnalysisFor(search: OpenSearch, index: string) {
  let current: { incarnation: string; binding: string; analysis: BookBirthAnalysis } | undefined;
  return (incarnation: string, binding: string): BookBirthAnalysis => {
    if (current?.incarnation !== incarnation || current.binding !== binding)
      current = { incarnation, binding, analysis: createBookBirthAnalysis(search, index) };
    return current.analysis;
  };
}
