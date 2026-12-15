import { type EngineToken } from './disclosure/admission.ts';
export { CJK_ANALYZER, NAME_PREFIX_ANALYZER, type EngineToken } from './disclosure/admission.ts';
import { SearchUnavailableError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';
/** Released development analysis plugin. The unmodified upstream image does not install it. */
export declare const ANALYSIS_ICU_PLUGIN = "analysis-icu";
export declare const NAME_KEY_NORMALIZER = "name_key";
export declare const ENGINE_ANALYSIS_LIMITS: Readonly<{
    tokens: 4096;
    concurrency: 16;
    plugins: 256;
}>;
export type EngineAnalyzeRequest = Readonly<{
    text: string;
    analyzer?: string;
    normalizer?: string;
    tokenizer?: string;
    char_filter?: readonly string[];
    filter?: readonly string[];
}>;
export type EngineAnalyzeManyRequest = Readonly<Omit<EngineAnalyzeRequest, 'text'> & {
    text: readonly string[];
}>;
export declare class SearchAnalysisTokenLimitError extends SearchUnavailableError {
    constructor();
}
/** Exact original-language slice for a native token. Folded token text is never substituted. */
export declare function sourceSpan(text: string, token: EngineToken): string;
/**
 * Analyze against an installed generation, or the node-level `_analyze` API when `index` is omitted.
 * Tokens keep native offsets so callers can bind folded matches back to exact source text.
 * Malformed third-party replies are SearchUnavailableError and do not retain engine bodies.
 */
export declare function analyzeInstalled(search: OpenSearch, index: string | undefined, request: EngineAnalyzeRequest): Promise<readonly EngineToken[]>;
/**
 * Analyze independent values in one native multi-value request. OpenSearch flattens the tokens while adding
 * cumulative UTF-16 offsets and positions; return one local token list per input, including duplicates and empties.
 */
export declare function analyzeInstalledMany(search: OpenSearch, index: string | undefined, request: EngineAnalyzeManyRequest, options?: Pick<SearchRequestOptions, 'timeoutMs'>): Promise<readonly (readonly EngineToken[])[]>;
export declare function installedAnalysisPlugins(search: OpenSearch): Promise<readonly string[]>;
/** The documented development node is OpenSearch 3.x with analysis-icu. */
export declare function requireDevelopmentAnalyzer(search: OpenSearch): Promise<{
    version: string;
}>;
