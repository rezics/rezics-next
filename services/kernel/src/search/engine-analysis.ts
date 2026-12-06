import { CJK_ANALYZER, NAME_PREFIX_ANALYZER, type EngineToken } from './disclosure/admission.ts';
export { CJK_ANALYZER, NAME_PREFIX_ANALYZER, type EngineToken } from './disclosure/admission.ts';
import { OpenSearchError, SearchUnavailableError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';

/** Released development analysis plugin. The unmodified upstream image does not install it. */
export const ANALYSIS_ICU_PLUGIN = 'analysis-icu';
export const NAME_KEY_NORMALIZER = 'name_key';

export const ENGINE_ANALYSIS_LIMITS = Object.freeze({
  tokens: 4096,
  concurrency: 16,
  plugins: 256,
});

export type EngineAnalyzeRequest = Readonly<{
  text: string;
  analyzer?: string;
  normalizer?: string;
  tokenizer?: string;
  char_filter?: readonly string[];
  filter?: readonly string[];
}>;

export type EngineAnalyzeManyRequest = Readonly<Omit<EngineAnalyzeRequest, 'text'> & { text: readonly string[] }>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function unavailable(message = 'OpenSearch analysis is malformed'): never {
  throw new SearchUnavailableError(message);
}

class SearchAnalysisOverloadedError extends SearchUnavailableError {
  readonly reason = 'overloaded';

  constructor(message: string) {
    super(message);
    this.name = 'SearchAnalysisOverloadedError';
  }
}

export class SearchAnalysisTokenLimitError extends SearchUnavailableError {
  constructor() {
    super('OpenSearch analysis exceeded its token limit');
  }
}

function analysisHttpFailure(status: number, body: unknown): never {
  const message = `OpenSearch analysis returned HTTP ${status}`;
  if (status === 429 && record(body) && record(body.error)) {
    const { type, durability } = body.error;
    if (type === 'circuit_breaking_exception' && durability === 'TRANSIENT') {
      // Let Work back off after the Search turn settles. Do not issue another request in this turn.
      throw new SearchAnalysisOverloadedError(message);
    }
  }
  if ((status === 400 || status === 500) && record(body) && record(body.error)) {
    const { type, reason } = body.error;
    if (
      type === 'illegal_state_exception' &&
      typeof reason === 'string' &&
      /^The number of tokens produced by calling _analyze has exceeded the allowed maximum of \[\d+\]\./.test(reason)
    )
      throw new SearchAnalysisTokenLimitError();
  }
  return unavailable(message);
}

function readToken(value: unknown, allowEmptyNameKey: boolean): EngineToken {
  if (
    !record(value) ||
    typeof value.token !== 'string' ||
    !value.token.isWellFormed() ||
    !Number.isSafeInteger(value.position) ||
    (value.position as number) < 0 ||
    !Number.isSafeInteger(value.start_offset) ||
    (value.start_offset as number) < 0 ||
    !Number.isSafeInteger(value.end_offset) ||
    (value.end_offset as number) < (value.start_offset as number) ||
    (value.end_offset === value.start_offset && (!allowEmptyNameKey || value.token !== ''))
  )
    unavailable();
  return {
    token: value.token,
    position: value.position as number,
    startOffset: value.start_offset as number,
    endOffset: value.end_offset as number,
  };
}

/** Exact original-language slice for a native token. Folded token text is never substituted. */
export function sourceSpan(text: string, token: EngineToken): string {
  if (token.startOffset > text.length || token.endOffset > text.length) unavailable();
  const span = text.slice(token.startOffset, token.endOffset);
  if (!span.isWellFormed() || span.length === 0) unavailable();
  return span;
}

function checkedToken(text: string, token: EngineToken, normalizer?: string): EngineToken | undefined {
  if (
    normalizer === NAME_KEY_NORMALIZER &&
    token.token === '' &&
    token.startOffset === text.length &&
    token.endOffset === text.length
  ) {
    // The native char filter can consume the whole value and emit a zero-width key at its end.
    if (text.length === 0) return;
    token = { ...token, startOffset: 0 };
  }
  sourceSpan(text, token);
  return token;
}

/**
 * Analyze against an installed generation, or the node-level `_analyze` API when `index` is omitted.
 * Tokens keep native offsets so callers can bind folded matches back to exact source text.
 * Malformed third-party replies are SearchUnavailableError and do not retain engine bodies.
 */
export async function analyzeInstalled(
  search: OpenSearch,
  index: string | undefined,
  request: EngineAnalyzeRequest,
): Promise<readonly EngineToken[]> {
  const tokens: EngineToken[] = [];
  for (const token of await readAnalysisTokens(search, index, request)) {
    const checked = checkedToken(request.text, token, request.normalizer);
    if (checked) tokens.push(checked);
  }
  return tokens;
}

/**
 * Analyze independent values in one native multi-value request. OpenSearch flattens the tokens while adding
 * cumulative UTF-16 offsets and positions; return one local token list per input, including duplicates and empties.
 */
export async function analyzeInstalledMany(
  search: OpenSearch,
  index: string | undefined,
  request: EngineAnalyzeManyRequest,
  options?: Pick<SearchRequestOptions, 'timeoutMs'>,
): Promise<readonly (readonly EngineToken[])[]> {
  if (request.text.length === 0) return [];
  const tokens = await readAnalysisTokens(search, index, request, options);
  const starts: number[] = [];
  let offset = 0;
  for (let i = 0; i < request.text.length; i++) {
    starts.push(offset);
    offset += request.text[i]!.length + (i + 1 < request.text.length ? 1 : 0);
  }
  const values = request.text.map(() => [] as EngineToken[]);
  for (const token of tokens) {
    let low = 0;
    let high = starts.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (starts[middle]! <= token.startOffset) low = middle + 1;
      else high = middle;
    }
    const valueIndex = low - 1;
    if (valueIndex < 0) unavailable();
    const base = starts[valueIndex]!;
    const text = request.text[valueIndex]!;
    if (token.endOffset > base + text.length) unavailable();
    const local = {
      ...token,
      startOffset: token.startOffset - base,
      endOffset: token.endOffset - base,
    };
    const checked = checkedToken(text, local, request.normalizer);
    if (checked) values[valueIndex]!.push(checked);
  }
  return values.map((group) => {
    const firstPosition = group.reduce((first, token) => Math.min(first, token.position), Number.MAX_SAFE_INTEGER);
    return group.map((token) => ({ ...token, position: token.position - firstPosition }));
  });
}

type AnalysisRequest = Omit<EngineAnalyzeRequest, 'text'> & { text: string | readonly string[] };

async function readAnalysisTokens(
  search: OpenSearch,
  index: string | undefined,
  request: AnalysisRequest,
  options?: Pick<SearchRequestOptions, 'timeoutMs'>,
): Promise<readonly EngineToken[]> {
  const texts = typeof request.text === 'string' ? [request.text] : request.text;
  if (texts.some((text) => !text.isWellFormed())) throw new TypeError('Analysis text must be well-formed UTF-16');
  const path = index ? `/${index}/_analyze` : '/_analyze';
  let response: { status: number; body: unknown };
  try {
    response = await search.request<unknown>(
      'POST',
      path,
      {
        text: Array.isArray(request.text) ? [...request.text] : request.text,
        ...(request.analyzer === undefined ? {} : { analyzer: request.analyzer }),
        ...(request.normalizer === undefined ? {} : { normalizer: request.normalizer }),
        ...(request.tokenizer === undefined ? {} : { tokenizer: request.tokenizer }),
        ...(request.char_filter === undefined ? {} : { char_filter: [...request.char_filter] }),
        ...(request.filter === undefined ? {} : { filter: [...request.filter] }),
      },
      options,
    );
  } catch (error) {
    if (error instanceof SearchUnavailableError) throw error;
    if (error instanceof OpenSearchError) analysisHttpFailure(error.status, error.body);
    throw error;
  }
  if (response.status !== 200) analysisHttpFailure(response.status, response.body);
  if (!record(response.body) || !Array.isArray(response.body.tokens)) unavailable();
  if (response.body.tokens.length > ENGINE_ANALYSIS_LIMITS.tokens) throw new SearchAnalysisTokenLimitError();
  const tokens = response.body.tokens.map((token) => readToken(token, request.normalizer === NAME_KEY_NORMALIZER));
  // These installed text analyzers omit empty terms. Accepting one makes every name match an empty prefix.
  // Keep normalizers separate: removing an ignorable character can legitimately produce an empty key.
  if (
    (request.analyzer === CJK_ANALYZER || request.analyzer === NAME_PREFIX_ANALYZER) &&
    tokens.some(({ token }) => token.length === 0)
  )
    unavailable();
  return tokens;
}

export async function installedAnalysisPlugins(search: OpenSearch): Promise<readonly string[]> {
  let response: { status: number; body: unknown };
  try {
    response = await search.request<unknown>('GET', '/_cat/plugins', undefined, { query: { format: 'json' } });
  } catch (error) {
    if (error instanceof SearchUnavailableError) throw error;
    if (error instanceof OpenSearchError) unavailable('OpenSearch plugin inventory is malformed');
    throw error;
  }
  if (response.status !== 200 || !Array.isArray(response.body) || response.body.length > ENGINE_ANALYSIS_LIMITS.plugins)
    unavailable('OpenSearch plugin inventory is malformed');
  return response.body.map((entry) => {
    if (!record(entry) || typeof entry.component !== 'string' || !entry.component.isWellFormed())
      unavailable('OpenSearch plugin inventory is malformed');
    return entry.component;
  });
}

/** The documented development node is OpenSearch 3.x with analysis-icu. */
export async function requireDevelopmentAnalyzer(search: OpenSearch): Promise<{ version: string }> {
  let root: { status: number; body: unknown };
  try {
    root = await search.request<unknown>('GET', '/');
  } catch (error) {
    if (error instanceof SearchUnavailableError) throw error;
    if (error instanceof OpenSearchError) unavailable('OpenSearch development node is not 3.x');
    throw error;
  }
  const version = record(root.body) && record(root.body.version) ? root.body.version.number : undefined;
  if (root.status !== 200 || typeof version !== 'string' || !/^3\.\d+\.\d+/.test(version))
    unavailable('OpenSearch development node is not 3.x');
  const plugins = await installedAnalysisPlugins(search);
  if (!plugins.includes(ANALYSIS_ICU_PLUGIN)) unavailable('OpenSearch development node is missing analysis-icu');
  const folded = await analyzeInstalled(search, undefined, {
    tokenizer: 'icu_tokenizer',
    filter: ['icu_folding'],
    text: 'Ｒｕｓｔ',
  });
  if (folded.map(({ token }) => token).join() !== 'rust')
    unavailable('OpenSearch ICU folding is not the released analyzer');
  return { version };
}
