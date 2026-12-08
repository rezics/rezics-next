import { allCurrentMatch, anyCurrentMatch, notCurrentMatch } from '../current-filter-plan.ts';
import { createHmac, randomBytes } from 'node:crypto';
import { publicNames } from '../document-names.ts';
import type { IndexedSubject, RelationFacetMatch } from '../source.ts';
import { conjunctiveSeparators, type TextNode } from '../text.ts';
import { SearchAnalysisTokenLimitError } from '../engine-analysis.ts';
import { CJK_ANALYZER, NAME_PREFIX_ANALYZER, type EngineToken } from './admission.ts';

export type CurrentTextAnalyzer = typeof CJK_ANALYZER | typeof NAME_PREFIX_ANALYZER;
export type CurrentTextAnalysis = (
  analyzer: CurrentTextAnalyzer,
  texts: readonly string[],
) => Promise<readonly (readonly EngineToken[])[]>;
type Analyzer = CurrentTextAnalyzer;
type Tokens = readonly Pick<EngineToken, 'token' | 'position'>[];
export const CURRENT_TEXT_LIMITS = Object.freeze({
  scanBytes: 32 * 1024,
  batchBytes: 4 * 1024,
  batchesPerSubject: 9,
  subjectsPerGroup: 16,
  concurrency: 16,
  retainedValues: 4096,
  retainedBytes: 4 * 1024 * 1024,
});

/** Only admitted whole values reach analysis; an omitted value leaves relevant coverage incomplete. */
function uniqueValues(subject: IndexedSubject, includeDescriptions: boolean): { values: string[]; complete: boolean } {
  const unique = new Set<string>();
  const values: string[] = [];
  let scanned = 0;
  const add = (language: string, value: string): boolean => {
    const size = Buffer.byteLength(language, 'utf8') + Buffer.byteLength(value, 'utf8');
    if (scanned + size > CURRENT_TEXT_LIMITS.scanBytes) return false;
    scanned += size;
    if (!unique.has(value)) {
      unique.add(value);
      values.push(value);
    }
    return true;
  };
  for (const name of publicNames(subject)) {
    if (!add(name.language, name.value)) return { values, complete: false };
  }
  if (includeDescriptions) {
    for (const name of subject.descriptions) {
      if (!add(name.language, name.value)) return { values, complete: false };
    }
  }
  return { values, complete: true };
}

function analysisBatches(texts: readonly string[]): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let bytes = 0;
  const flush = () => {
    if (batch.length) batches.push(batch);
    batch = [];
    bytes = 0;
  };
  for (const text of texts) {
    const size = Buffer.byteLength(text, 'utf8');
    if (batch.length && (size > CURRENT_TEXT_LIMITS.batchBytes || bytes + size > CURRENT_TEXT_LIMITS.batchBytes))
      flush();
    if (size > CURRENT_TEXT_LIMITS.batchBytes) batches.push([text]);
    else {
      batch.push(text);
      bytes += size;
    }
  }
  flush();
  return batches;
}

function createAnalysisCache() {
  const entries = new Map<string, { tokens: Tokens; bytes: number; retain: boolean }>();
  let retainedBytes = 0;

  function get(key: string): Tokens | undefined {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    entries.set(key, entry);
    return entry.tokens;
  }

  function set(key: string, tokens: Tokens, bytes: number, retain = false) {
    if (bytes > CURRENT_TEXT_LIMITS.retainedBytes) return;
    const existing = entries.get(key);
    if (existing) {
      entries.delete(key);
      retainedBytes -= existing.bytes;
    }
    entries.set(key, { tokens, bytes, retain });
    retainedBytes += bytes;
    while (entries.size > CURRENT_TEXT_LIMITS.retainedValues || retainedBytes > CURRENT_TEXT_LIMITS.retainedBytes) {
      const [oldest, entry] = entries.entries().next().value!;
      entries.delete(oldest);
      retainedBytes -= entry.bytes;
    }
  }

  return { get, set, entries };
}

function currentTextMatcher(
  analyzeCurrent: CurrentTextAnalysis,
  retained?: { cache: ReturnType<typeof createAnalysisCache>; identity: string; secret: Buffer },
) {
  const cache = createAnalysisCache();
  const inflight = new Map<string, Promise<Tokens>>();
  const waiting: (() => void)[] = [];
  let active = 0;

  async function schedule<T>(operation: () => Promise<T>): Promise<T> {
    if (active >= CURRENT_TEXT_LIMITS.concurrency) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await Promise.resolve().then(operation);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  }

  function prepareAnalysis(analyzer: Analyzer, texts: readonly string[], publicTexts?: ReadonlySet<string>) {
    // CJK terms and phrases compare token equality and positions. Prefix matching uses the native token text.
    const shared = analyzer === CJK_ANALYZER ? retained : undefined;
    const inputs = [...new Set(texts)].map((text) => {
      const input = JSON.stringify([analyzer, text]);
      const key = shared
        ? shared.identity + createHmac('sha256', shared.secret).update('input\0').update(input).digest('base64url')
        : input;
      const retain = shared !== undefined && publicTexts?.has(text) === true;
      const tokens = cache.get(key) ?? (retain ? shared?.cache.get(key) : undefined);
      return { text, key, retain, tokens };
    });
    return { shared, inputs };
  }

  async function completeAnalysis(
    analyzer: Analyzer,
    { shared, inputs }: ReturnType<typeof prepareAnalysis>,
    grouped: boolean,
  ): Promise<ReadonlyMap<string, Tokens>> {
    const reads = new Map<string, Tokens | Promise<Tokens>>();
    const missing = new Map<string, { key: string; retain: boolean }>();
    for (const { text, key, retain, tokens } of inputs) {
      if (tokens !== undefined) reads.set(text, tokens);
      else {
        const pending = inflight.get(key);
        if (pending) reads.set(text, pending);
        else missing.set(text, { key, retain });
      }
    }
    for (const batch of analysisBatches([...missing.keys()])) {
      const pending = schedule(() => analyzeCurrent(analyzer, batch));
      for (let i = 0; i < batch.length; i++) {
        const text = batch[i]!;
        const { key, retain } = missing.get(text)!;
        const result = pending
          .then((values) => {
            const tokens = shared
              ? values[i]!.map((entry) => ({
                  position: entry.position,
                  token: createHmac('sha256', shared.secret).update('token\0').update(entry.token).digest('base64url'),
                }))
              : values[i]!;
            const bytes = tokens.reduce(
              (total, token) => total + Buffer.byteLength(token.token) + 32,
              Buffer.byteLength(key),
            );
            cache.set(key, tokens, bytes, retain);
            return tokens;
          })
          .finally(() => inflight.delete(key));
        inflight.set(key, result);
        reads.set(text, result);
      }
    }
    // Each caller holds its own result across concurrent admissions and retention eviction.
    const requested = inputs.map(({ text }) => reads.get(text)!);
    if (!grouped) {
      const resolved = await Promise.all(requested);
      return new Map(inputs.map(({ text }, index) => [text, resolved[index]!]));
    }
    // Drain the group before retrying a token-capped batch. Transport and
    // validation failures still withhold the complete window.
    const settled = await Promise.allSettled(requested);
    const failures = settled.filter((result) => result.status === 'rejected');
    if (failures.length)
      throw (failures.find(({ reason }) => !(reason instanceof SearchAnalysisTokenLimitError)) ?? failures[0]!).reason;
    return new Map(inputs.map(({ text }, index) => [text, (settled[index] as PromiseFulfilledResult<Tokens>).value]));
  }

  function queryLeaves(query: TextNode): Map<string, { kind: 'term' | 'phrase'; value: string }> {
    const leaves = new Map<string, { kind: 'term' | 'phrase'; value: string }>();
    const visit = (node: TextNode): void => {
      switch (node.kind) {
        case 'term':
        case 'phrase':
          leaves.set(JSON.stringify([node.kind, node.value]), { kind: node.kind, value: node.value });
          return;
        case 'not':
          visit(node.child);
          return;
        case 'and':
        case 'or':
          for (const child of node.children) visit(child);
      }
    };
    visit(query);
    return leaves;
  }

  function evaluateText(
    query: TextNode,
    leaves: ReturnType<typeof queryLeaves>,
    { values: texts, complete }: ReturnType<typeof uniqueValues>,
    byText: ReadonlyMap<string, Tokens>,
  ): RelationFacetMatch {
    const currentValues = texts.map((text) => byText.get(text)!);
    const all = new Set(currentValues.flatMap((tokens) => tokens.map(({ token }) => token)));
    const leafMatches = new Map<string, RelationFacetMatch>();
    const absence = complete ? false : 'not_proven';
    for (const [key, leaf] of leaves) {
      const tokens = byText.get(leaf.value)!;
      if (!tokens.length) {
        leafMatches.set(key, false);
        continue;
      }
      if (leaf.kind === 'term') {
        leafMatches.set(key, tokens.every(({ token }) => all.has(token)) ? true : absence);
        continue;
      }
      const phrase = tokens.map(({ token, position }) => ({ token, offset: position - tokens[0]!.position }));
      const matched = currentValues.some((candidate) => {
        for (const token of candidate) {
          if (token.token !== phrase[0]!.token) continue;
          if (
            phrase.every((part) =>
              candidate.some(
                (current) => current.position === token.position + part.offset && current.token === part.token,
              ),
            )
          )
            return true;
        }
        return false;
      });
      leafMatches.set(key, matched ? true : absence);
    }
    const evaluate = (node: TextNode, negated = false): RelationFacetMatch => {
      switch (node.kind) {
        case 'term':
        case 'phrase':
          return leafMatches.get(JSON.stringify([node.kind, node.value])) ?? false;
        case 'not':
          return notCurrentMatch(evaluate(node.child, !negated));
        case 'and': {
          const separators = conjunctiveSeparators(node.children, negated);
          if (
            separators?.requireSymbol &&
            !node.children.some(
              (child) => child.kind === 'term' && separators.neutral.has(child) && byText.get(child.value)!.length > 0,
            )
          )
            return false;
          return allCurrentMatch(
            node.children.map((child) =>
              separators?.neutral.has(child) && child.kind === 'term' && byText.get(child.value)?.length === 0
                ? true
                : evaluate(child, negated),
            ),
          );
        }
        case 'or':
          return anyCurrentMatch(node.children.map((child) => evaluate(child, negated)));
      }
    };
    return evaluate(query);
  }

  function prepareTextQuery(query: TextNode) {
    const leaves = queryLeaves(query);
    const literals = [...leaves.values()].map(({ value }) => value);
    function prepareGroup(selected: readonly IndexedSubject[]) {
      const values = selected.map((subject) => uniqueValues(subject, true));
      const publicTexts = retained
        ? new Set(
            values.flatMap(({ values }, index) => {
              const subject = selected[index]!;
              return subject.visibility === 'visible' && subject.redirect === null ? values : [];
            }),
          )
        : undefined;
      const analysis = prepareAnalysis(
        CJK_ANALYZER,
        [...literals, ...values.flatMap(({ values }) => values)],
        publicTexts,
      );
      const evaluate = (byText: ReadonlyMap<string, Tokens>) =>
        values.map((value) => evaluateText(query, leaves, value, byText));
      return { analysis, evaluate };
    }

    // The reader may hold a PostgreSQL snapshot. A miss never starts, joins or waits for transport.
    function cachedGroup(group: ReturnType<typeof prepareGroup>): RelationFacetMatch[] | undefined {
      const byText = new Map<string, Tokens>();
      for (const { text, tokens } of group.analysis.inputs) {
        if (tokens === undefined) return;
        byText.set(text, tokens);
      }
      return group.evaluate(byText);
    }

    function matchesCached(subjects: readonly IndexedSubject[]): RelationFacetMatch[] | undefined {
      const matches: RelationFacetMatch[] = [];
      for (let offset = 0; offset < subjects.length; offset += CURRENT_TEXT_LIMITS.subjectsPerGroup) {
        const group = prepareGroup(subjects.slice(offset, offset + CURRENT_TEXT_LIMITS.subjectsPerGroup));
        const current = cachedGroup(group);
        if (!current) return;
        matches.push(...current);
      }
      return matches;
    }

    async function matches(subjects: readonly IndexedSubject[]): Promise<RelationFacetMatch[]> {
      const result: RelationFacetMatch[] = [];
      for (let offset = 0; offset < subjects.length; offset += CURRENT_TEXT_LIMITS.subjectsPerGroup) {
        const selected = subjects.slice(offset, offset + CURRENT_TEXT_LIMITS.subjectsPerGroup);
        const group = prepareGroup(selected);
        const cached = cachedGroup(group);
        if (cached) {
          result.push(...cached);
          continue;
        }
        try {
          const byText = await completeAnalysis(CJK_ANALYZER, group.analysis, selected.length > 1);
          result.push(...group.evaluate(byText));
        } catch (error) {
          if (selected.length === 1 || !(error instanceof SearchAnalysisTokenLimitError)) throw error;
          // Preserve per-Subject admission when combined tokens exceed the physical response cap.
          for (const subject of selected) result.push(...(await matches([subject])));
        }
      }
      return result;
    }

    async function prepareLiterals() {
      const analysis = prepareAnalysis(CJK_ANALYZER, literals);
      if (analysis.inputs.some(({ tokens }) => tokens === undefined))
        await completeAnalysis(CJK_ANALYZER, analysis, false);
    }

    return { matches, matchesCached, prepareLiterals };
  }

  function matchesTexts(subjects: readonly IndexedSubject[], query: TextNode): Promise<RelationFacetMatch[]> {
    return prepareTextQuery(query).matches(subjects);
  }

  async function matchesText(subject: IndexedSubject, query: TextNode): Promise<RelationFacetMatch> {
    return (await matchesTexts([subject], query))[0]!;
  }

  async function matchesPrefix(subject: IndexedSubject, prefix: string): Promise<RelationFacetMatch> {
    const { values: names, complete } = uniqueValues(subject, false);
    const inputs = [...new Set([prefix, ...names])];
    const byText = await completeAnalysis(NAME_PREFIX_ANALYZER, prepareAnalysis(NAME_PREFIX_ANALYZER, inputs), false);
    const query = byText.get(prefix)!;
    if (!query.length) return false;
    const candidates = names.map((name) => byText.get(name)!);
    const exact = new Set(candidates.flatMap((tokens) => tokens.map(({ token }) => token)));
    const final = query.at(-1)!.token;
    const matched =
      query.slice(0, -1).some(({ token }) => exact.has(token)) ||
      candidates.some((tokens) => tokens.some(({ token }) => token.startsWith(final)));
    return matched ? true : complete ? false : 'not_proven';
  }

  function retain() {
    if (!retained) return false;
    let published = false;
    for (const [key, entry] of cache.entries) {
      if (entry.retain) {
        retained.cache.set(key, entry.tokens, entry.bytes);
        published = true;
      }
    }
    return published;
  }

  return { matcher: { matchesText, matchesTexts, matchesPrefix, prepareTextQuery }, retain };
}

/** Analyze current native text with the same analyzer installed on the queried Search generation. */
export function createCurrentTextMatcher(analyzeCurrent: CurrentTextAnalysis) {
  return currentTextMatcher(analyzeCurrent).matcher;
}

/** Keep pending work inside each caller. Publish completed tokens after its native incarnation check succeeds. */
export function createRetainedCurrentTextMatchers() {
  const cache = createAnalysisCache();
  let secret: Buffer | undefined;
  return (index: string, indexUuid: string, analyze: CurrentTextAnalysis) =>
    currentTextMatcher(analyze, {
      cache,
      identity: JSON.stringify([index, indexUuid]),
      secret: (secret ??= randomBytes(32)),
    });
}
