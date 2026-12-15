import { analyzeInstalledMany } from './engine-analysis.ts';
import type { OpenSearch } from './opensearch.ts';
type Groups = Awaited<ReturnType<typeof analyzeInstalledMany>>;
/** One writer and physical index. Only inputs already ready on this turn can
 * share a request. No result can be reused after the roster is sealed. */
declare function createBookBirthAnalysis(search: OpenSearch, index: string): {
    search: OpenSearch;
    index: string;
    names: (input: readonly string[]) => Promise<Groups>;
    terms: (input: readonly string[]) => Promise<Groups>;
};
export type BookBirthAnalysis = ReturnType<typeof createBookBirthAnalysis>;
/** Rotation starts an independent roster even if a name is reused.
 * Existing callers still require both their normal physical checks. */
export declare function bookBirthAnalysisFor(search: OpenSearch, index: string): (incarnation: string, binding: string) => BookBirthAnalysis;
export {};
