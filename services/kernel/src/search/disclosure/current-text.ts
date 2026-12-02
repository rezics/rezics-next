import { allCurrentMatch, anyCurrentMatch, notCurrentMatch } from '../current-filter-plan.ts';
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

/** Analyze current native text with the same analyzer installed on the queried Search generation. */
export function createCurrentTextMatcher(analyzeCurrent: CurrentTextAnalysis) {
  type Tokens = readonly EngineToken[];
  const cache = new Map<string, { tokens: Tokens; bytes: number }>();
  const inflight = new Map<string, Promise<Tokens>>();
  let retainedBytes = 0;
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

  async function analyze(analyzer: Analyzer, texts: readonly string[], grouped = false): Promise<readonly Tokens[]> {
    const reads = new Map<string, Tokens | Promise<Tokens>>();
    const missing: string[] = [];
    for (const text of new Set(texts)) {
      const key = JSON.stringify([analyzer, text]);
      const entry = cache.get(key);
      if (entry) {
        cache.delete(key);
        cache.set(key, entry);
        reads.set(text, entry.tokens);
      } else {
        const pending = inflight.get(key);
        if (pending) reads.set(text, pending);
        else missing.push(text);
      }
    }
    for (const batch of analysisBatches(missing)) {
      const pending = schedule(() => analyzeCurrent(analyzer, batch));
      for (let i = 0; i < batch.length; i++) {
        const text = batch[i]!;
        const key = JSON.stringify([analyzer, text]);
        const result = pending
          .then((values) => {
            const tokens = values[i]!;
            const bytes = tokens.reduce(
              (total, token) => total + Buffer.byteLength(token.token) + 32,
              Buffer.byteLength(key),
            );
            if (bytes <= CURRENT_TEXT_LIMITS.retainedBytes) {
              cache.set(key, { tokens, bytes });
              retainedBytes += bytes;
              while (
                cache.size > CURRENT_TEXT_LIMITS.retainedValues ||
                retainedBytes > CURRENT_TEXT_LIMITS.retainedBytes
              ) {
                const oldest = cache.entries().next().value!;
                cache.delete(oldest[0]);
                retainedBytes -= oldest[1].bytes;
              }
            }
            return tokens;
          })
          .finally(() => inflight.delete(key));
        inflight.set(key, result);
        reads.set(text, result);
      }
    }
    // Each caller holds its own result across concurrent admissions and retention eviction.
    const requested = texts.map((text) => reads.get(text)!);
    if (!grouped) return Promise.all(requested);
    // Drain the group before retrying a token-capped batch. Transport and
    // validation failures still withhold the complete window.
    const settled = await Promise.allSettled(requested);
    const failures = settled.filter((result) => result.status === 'rejected');
    if (failures.length)
      throw (failures.find(({ reason }) => !(reason instanceof SearchAnalysisTokenLimitError)) ?? failures[0]!).reason;
    return settled.map((result) => (result as PromiseFulfilledResult<Tokens>).value);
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

  async function matchesTexts(subjects: readonly IndexedSubject[], query: TextNode): Promise<RelationFacetMatch[]> {
    if (!subjects.length) return [];
    const leaves = queryLeaves(query);
    const literals = [...leaves.values()].map(({ value }) => value);
    const matches: RelationFacetMatch[] = [];
    for (let offset = 0; offset < subjects.length; offset += CURRENT_TEXT_LIMITS.subjectsPerGroup) {
      const selected = subjects.slice(offset, offset + CURRENT_TEXT_LIMITS.subjectsPerGroup);
      const values = selected.map((subject) => uniqueValues(subject, true));
      const inputs = [...new Set([...literals, ...values.flatMap(({ values }) => values)])];
      try {
        const analyzed = await analyze(CJK_ANALYZER, inputs, selected.length > 1);
        const byText = new Map(inputs.map((text, index) => [text, analyzed[index]!]));
        for (const value of values) matches.push(evaluateText(query, leaves, value, byText));
      } catch (error) {
        if (selected.length === 1 || !(error instanceof SearchAnalysisTokenLimitError)) throw error;
        // Preserve the original per-Subject admission for text whose
        // combined tokens exceed the physical response cap.
        for (const subject of selected) matches.push(await matchesText(subject, query));
      }
    }
    return matches;
  }

  async function matchesText(subject: IndexedSubject, query: TextNode): Promise<RelationFacetMatch> {
    return (await matchesTexts([subject], query))[0]!;
  }

  async function matchesPrefix(subject: IndexedSubject, prefix: string): Promise<RelationFacetMatch> {
    const { values: names, complete } = uniqueValues(subject, false);
    const inputs = [...new Set([prefix, ...names])];
    const analyzed = await analyze(NAME_PREFIX_ANALYZER, inputs);
    const byText = new Map(inputs.map((text, index) => [text, analyzed[index]!]));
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

  return { matchesText, matchesTexts, matchesPrefix };
}
