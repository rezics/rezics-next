import { expect, test } from 'bun:test';
import { createCurrentTextDisclosure, CURRENT_TEXT_LIMITS } from '../../src/search/current-text-adapter.ts';
import {
  analyzeInstalledMany,
  CJK_ANALYZER,
  ENGINE_ANALYSIS_LIMITS,
  NAME_PREFIX_ANALYZER,
} from '../../src/search/engine-analysis.ts';
import { OpenSearchError, SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { parseText } from '../../src/search/text.ts';
import { createCurrentTextMatcher } from '../../src/search/disclosure/current-text.ts';
import { createSearchDisclosureApplication } from '../../src/search/disclosure-application.ts';
import { RELEASED_NAME_ID, releasedMultilingualSubject } from './support/released-names.ts';

function client(
  request: (
    method: Parameters<OpenSearch['request']>[0],
    path: string,
    body?: unknown,
    options?: Parameters<OpenSearch['request']>[3],
  ) => Promise<{ status: number; body: unknown }>,
): OpenSearch {
  return {
    request: request as OpenSearch['request'],
    bulk: async () => {
      throw new Error('unused');
    },
  };
}

function tokens(texts: readonly string[]) {
  const result: { token: string; position: number; start_offset: number; end_offset: number }[] = [];
  let position = 0;
  let offset = 0;
  for (let i = 0; i < texts.length; i++) {
    const text = texts[i]!;
    for (const match of text.matchAll(/\S+/gu)) {
      const start = match.index!;
      const value = match[0]!;
      result.push({
        token: value.normalize('NFKC').toLowerCase(),
        position: position++,
        start_offset: offset + start,
        end_offset: offset + start + value.length,
      });
    }
    offset += text.length + (i + 1 < texts.length ? 1 : 0);
  }
  return result;
}

function analyzing(onAnalyze?: (analyzer: string, texts: readonly string[]) => void): OpenSearch {
  return client(async (method, path, body) => {
    expect(method).toBe('POST');
    expect(path).toBe('/subjects-test-1/_analyze');
    const request = body as { analyzer: string; text: readonly string[] };
    onAnalyze?.(request.analyzer, request.text);
    return { status: 200, body: { tokens: tokens(request.text) } };
  });
}

test('current-text analyzer concurrency is the installed owner limit', () => {
  expect(CURRENT_TEXT_LIMITS.concurrency).toBe(ENGINE_ANALYSIS_LIMITS.concurrency);
});

test('separate current-text requests reuse only verified analysis of the exact index, analyzer and input', async () => {
  const calls: { index: string; analyzer: string; text: readonly string[] }[] = [];
  const search = client(async (_method, path, body, options) => {
    expect(options?.timeoutMs).toBeGreaterThan(0);
    expect(options?.timeoutMs).toBeLessThanOrEqual(10_000);
    const request = body as { analyzer: string; text: readonly string[] };
    calls.push({ index: path, ...request });
    return { status: 200, body: { tokens: tokens(request.text) } };
  });
  const disclosure = createSearchDisclosureApplication({
    analyze: (index, analyzer, text, options) => analyzeInstalledMany(search, index, { analyzer, text }, options),
  });
  const open = (index: string, uuid: string) =>
    disclosure.currentTextForIncarnation(index, uuid, () => Date.now() + 10_000);
  const book = releasedMultilingualSubject({
    labels: [{ language: 'en', value: 'Rust book' }],
    aliases: [],
    descriptions: [],
    statements: [],
  });
  const query = parseText('"Rust book"');
  const cold = open('catalogue', 'first');
  expect(await cold.matcher.matchesText(book, query)).toBe(true);
  expect(await open('catalogue', 'first').matcher.matchesText(book, query)).toBe(true);
  expect(calls.length).toBe(2);

  cold.retain();
  const warm = open('catalogue', 'first');
  expect(await warm.matcher.matchesText(book, query)).toBe(true);
  expect(calls.length).toBe(2);
  expect(await warm.matcher.matchesText(book, parseText('"book Rust"'))).toBe(false);
  expect(calls.at(-1)?.text).toEqual(['book Rust']);
  expect(await warm.matcher.matchesText(book, parseText('rust'))).toBe(true);
  expect(calls.at(-1)?.text).toEqual(['rust']);
  expect(await warm.matcher.matchesPrefix(book, 'Rust')).toBe(true);
  expect(calls.at(-1)).toEqual({
    index: '/catalogue/_analyze',
    analyzer: NAME_PREFIX_ANALYZER,
    text: ['Rust', 'Rust book'],
  });

  warm.retain();
  expect(await open('catalogue', 'first').matcher.matchesText(book, parseText('rust'))).toBe(true);
  expect(calls.at(-1)?.text).toEqual(['rust']);
  expect(await open('catalogue', 'first').matcher.matchesPrefix(book, 'Rust')).toBe(true);
  expect(calls.at(-1)?.analyzer).toBe(NAME_PREFIX_ANALYZER);
  expect(await open('catalogue', 'first').matcher.matchesText({ ...book, visibility: 'hidden' }, query)).toBe(true);
  expect(calls.at(-1)?.text).toEqual(['Rust book']);

  expect(await open('catalogue', 'replacement').matcher.matchesText(book, query)).toBe(true);
  expect(await open('other', 'first').matcher.matchesText(book, query)).toBe(true);
  expect(calls.slice(-2)).toEqual([
    { index: '/catalogue/_analyze', analyzer: CJK_ANALYZER, text: ['Rust book'] },
    { index: '/other/_analyze', analyzer: CJK_ANALYZER, text: ['Rust book'] },
  ]);
});

test('an aborted pending analysis leaves another request and its retained tokens independent', async () => {
  const { promise: started, resolve: start } = Promise.withResolvers<void>();
  const { promise: blocked, reject: abort } = Promise.withResolvers<never>();
  let calls = 0;
  const timeouts: number[] = [];
  const disclosure = createSearchDisclosureApplication({
    async analyze(_index, _analyzer, texts, options) {
      timeouts.push(options!.timeoutMs);
      if (++calls === 1) {
        start();
        return blocked;
      }
      return texts.map((token) => [{ token, position: 0, startOffset: 0, endOffset: token.length }]);
    },
  });
  const open = (budgetMs: number) =>
    disclosure.currentTextForIncarnation('catalogue', 'first', () => Date.now() + budgetMs);
  const book = releasedMultilingualSubject({
    labels: [{ language: 'en', value: 'Rust' }],
    aliases: [],
    descriptions: [],
    statements: [],
  });
  const query = parseText('Rust');
  const first = open(100);
  const pending = first.matcher.matchesText(book, query);
  await started;
  const second = open(10_000);
  expect(await second.matcher.matchesText(book, query)).toBe(true);
  second.retain();

  abort(new SearchUnavailableError('Caller deadline elapsed'));
  await expect(pending).rejects.toThrow('Caller deadline elapsed');
  expect(await open(100).matcher.matchesText(book, query)).toBe(true);
  expect(calls).toBe(2);
  expect(timeouts[0]).toBeLessThanOrEqual(100);
  expect(timeouts[1]).toBeGreaterThanOrEqual(9_000);
});

test('a cold Book window shares native analysis and keeps per-Book match decisions', async () => {
  const books = Array.from({ length: 102 }, (_, index) =>
    releasedMultilingualSubject({
      labels: [{ language: 'zh', value: index % 2 ? `海風 book ${index}` : `山海 book ${index}` }],
      aliases: [],
      descriptions: [],
      statements: [],
    }),
  );
  for (const input of ['海風', '海風 book']) {
    const query = parseText(input);
    const scalarCalls: (readonly string[])[] = [];
    const groupedCalls: (readonly string[])[] = [];
    const scalar = createCurrentTextDisclosure(
      analyzing((_, texts) => scalarCalls.push(texts)),
      'subjects-test-1',
    );
    const grouped = createCurrentTextDisclosure(
      analyzing((_, texts) => groupedCalls.push(texts)),
      'subjects-test-1',
    );
    const reference: Awaited<ReturnType<typeof scalar.matchesText>>[] = [];
    for (const book of books) reference.push(await scalar.matchesText(book, query));
    expect(reference).toEqual(books.map((_, index) => index % 2 === 1));
    expect(await grouped.matchesTexts(books, query)).toEqual(reference);
    expect(scalarCalls).toHaveLength(102);
    expect(groupedCalls).toHaveLength(7);
  }
});

test('a warm Book window reuses 21 overlapping titles but still matches an edit against live text', async () => {
  const calls: (readonly string[])[] = [];
  const search = analyzing((_, texts) => calls.push(texts));
  const disclosure = createSearchDisclosureApplication({
    analyze: (index, analyzer, text, options) => analyzeInstalledMany(search, index, { analyzer, text }, options),
  });
  const open = () => disclosure.currentTextForIncarnation('subjects-test-1', 'first', () => Date.now() + 10_000);
  const query = parseText('atlas');
  const titles = Array.from({ length: 61 }, (_, i) => `Atlas ${i}`);
  const books = titles.map((value, i) =>
    releasedMultilingualSubject({
      id: `018f0000-0000-7000-8000-00a0${String(i + 1).padStart(8, '0')}`,
      type: 'schema:Book',
      labels: [{ language: 'en', value }],
      aliases: [],
      descriptions: [],
      statements: [],
    }),
  );
  const first = open();
  expect(await first.matcher.matchesTexts(books.slice(0, 41), query)).toEqual(Array(41).fill(true));
  first.retain();
  calls.length = 0;
  const next = books.slice(20);
  const warm = open();
  expect(await warm.matcher.matchesTexts(next, query)).toEqual(Array(41).fill(true));
  expect(calls).toEqual([['atlas'], titles.slice(41, 52), titles.slice(52)]);

  calls.length = 0;
  next[0] = { ...next[0]!, labels: [{ language: 'en', value: 'Renamed' }] };
  expect(await warm.matcher.matchesTexts(next, query)).toEqual([false, ...Array(40).fill(true)]);
  expect(calls).toEqual([['Renamed']]);
});

test('a combined token-limit failure falls back to independent native Book analysis', async () => {
  const books = ['海風航誌', '海風書庫'].map((value) =>
    releasedMultilingualSubject({ labels: [{ language: 'zh', value }], aliases: [], descriptions: [], statements: [] }),
  );
  const calls: (readonly string[])[] = [];
  const query = parseText('海風航誌');
  const search = client(async (_method, _path, body) => {
    const { text } = body as { text: readonly string[] };
    calls.push(text);
    if (calls.length === 1)
      throw new OpenSearchError(500, {
        error: {
          type: 'illegal_state_exception',
          reason: 'The number of tokens produced by calling _analyze has exceeded the allowed maximum of [4096].',
        },
      });
    return { status: 200, body: { tokens: tokens(text) } };
  });
  const matcher = createCurrentTextDisclosure(search, 'subjects-test-1');
  expect(await matcher.matchesTexts(books, query)).toEqual([true, false]);
  expect(calls).toEqual([['海風航誌', '海風書庫'], ['海風航誌'], ['海風書庫']]);

  for (const status of [429, 200]) {
    let attempts = 0;
    const failing = createCurrentTextDisclosure(
      client(async () => {
        attempts++;
        return { status, body: {} };
      }),
      'subjects-test-1',
    );
    await expect(failing.matchesTexts(books, query)).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(attempts).toBe(1);
  }
});

test('current-text uses the queried generation analyzers for terms, phrases and prefixes', async () => {
  const seen: string[] = [];
  const disclosure = createCurrentTextDisclosure(
    analyzing((analyzer, texts) => seen.push(analyzer + ':' + texts.join('|'))),
    'subjects-test-1',
  );
  const subject = releasedMultilingualSubject({
    aliases: [{ language: 'und', value: 'Shutage' }],
    descriptions: [{ language: 'en', value: 'science adventure' }],
    statements: [],
  });
  expect(await disclosure.matchesText(subject, parseText('shutage'))).toBe(true);
  expect(await disclosure.matchesText(subject, parseText('"science adventure"'))).toBe(true);
  expect(await disclosure.matchesText(subject, parseText('shutage -shutage'))).toBe(false);
  expect(await disclosure.matchesText(subject, parseText('魔法禁書目錄外伝'))).toBe(false);
  expect(await disclosure.matchesPrefix(subject, 'Shut')).toBe(true);
  expect(await disclosure.matchesPrefix(subject, '命运')).toBe(false);
  expect(seen.some((entry) => entry.startsWith(`${CJK_ANALYZER}:`))).toBe(true);
  expect(seen.some((entry) => entry.startsWith(`${NAME_PREFIX_ANALYZER}:`))).toBe(true);
});

test('current names, descriptions and query leaves share bounded batches without crossing phrase values', async () => {
  const calls: { analyzer: string; texts: readonly string[] }[] = [];
  const aliases = [
    ...Array.from({ length: 2_500 }, (_, index) => ({
      language: 'und',
      value: 'alias' + String(index).padStart(4, '0'),
    })),
    { language: 'en', value: 'alias0000' },
    { language: 'en', value: 'red' },
    { language: 'fr', value: 'lantern' },
  ];
  const subject = releasedMultilingualSubject({
    labels: [],
    aliases,
    descriptions: [{ language: 'en', value: 'soft blue' }],
    statements: [],
  });
  const disclosure = createCurrentTextDisclosure(
    analyzing((analyzer, texts) => calls.push({ analyzer, texts })),
    'subjects-test-1',
  );

  expect(await disclosure.matchesText(subject, parseText('"red lantern"'))).toBe(false);
  expect(await disclosure.matchesText(subject, parseText('"soft blue"'))).toBe(true);
  expect(await disclosure.matchesText(subject, parseText('alias2499'))).toBe(true);
  expect(await disclosure.matchesPrefix(subject, 'alias2499')).toBe(true);

  const currentCalls = calls.filter(({ analyzer }) => analyzer === CJK_ANALYZER);
  const prefixCalls = calls.filter(({ analyzer }) => analyzer === NAME_PREFIX_ANALYZER);
  expect(currentCalls.length).toBeLessThanOrEqual(CURRENT_TEXT_LIMITS.batchesPerSubject);
  expect(prefixCalls.length).toBeLessThanOrEqual(CURRENT_TEXT_LIMITS.batchesPerSubject);
  for (const { texts } of [...currentCalls, ...prefixCalls]) {
    const bytes = texts.reduce((total, text) => total + Buffer.byteLength(text, 'utf8'), 0);
    expect(bytes <= CURRENT_TEXT_LIMITS.batchBytes || texts.length === 1).toBe(true);
  }
  const submitted = currentCalls.flatMap(({ texts }) => texts);
  expect(submitted).toContain('soft blue');
  expect(submitted).toContain('red lantern');
  expect(submitted.filter((text) => text === 'alias0000')).toHaveLength(1);
  expect(submitted.filter((text) => text.startsWith('alias'))).toHaveLength(2_500);
});

test('malformed analyzer replies stay unavailable, and omitted names remain unproven', async () => {
  const disclosure = createCurrentTextDisclosure(
    client(async () => {
      throw new OpenSearchError(400, { error: { reason: 'generation-internal' } });
    }),
    'subjects-test-1',
  );
  const error: unknown = await disclosure
    .matchesText(releasedMultilingualSubject({ id: RELEASED_NAME_ID }), parseText('shutage'))
    .catch((value: unknown) => value);
  expect(error).toBeInstanceOf(SearchUnavailableError);
  expect(error).not.toHaveProperty('body');
  expect(JSON.stringify(error)).not.toContain('generation-internal');

  const emptyToken = createCurrentTextDisclosure(
    client(async () => ({
      status: 200,
      body: { tokens: [{ token: '', position: 0, start_offset: 0, end_offset: 1 }] },
    })),
    'subjects-test-1',
  );
  await expect(emptyToken.matchesPrefix(releasedMultilingualSubject(), 'absent')).rejects.toBeInstanceOf(
    SearchUnavailableError,
  );
  await expect(emptyToken.matchesText(releasedMultilingualSubject(), parseText('absent'))).rejects.toBeInstanceOf(
    SearchUnavailableError,
  );

  const analyzed: string[] = [];
  const bounded = createCurrentTextDisclosure(
    analyzing((_analyzer, texts) => analyzed.push(...texts)),
    'subjects-test-1',
  );
  const bulky = 'x'.repeat(CURRENT_TEXT_LIMITS.scanBytes - 4);
  expect(
    await bounded.matchesText(
      releasedMultilingualSubject({
        labels: [],
        aliases: [
          { language: 'und', value: bulky },
          { language: 'und', value: 'Shutage' },
        ],
        descriptions: [],
        statements: [],
      }),
      parseText('shutage'),
    ),
  ).toBe('not_proven');
  expect(analyzed).toContain('shutage');
  expect(analyzed).toContain(bulky);
  expect(analyzed).not.toContain('Shutage');
});

test('coverage preserves witnesses and decisive Boolean operands without certifying capped absence', async () => {
  const matcher = createCurrentTextDisclosure(analyzing(), 'subjects-test-1');
  const complete = releasedMultilingualSubject({
    labels: [{ language: 'en', value: 'Shutage' }],
    aliases: [],
    descriptions: [],
    statements: [],
  });
  const capped = { ...complete, aliases: [{ language: 'en', value: 'x'.repeat(CURRENT_TEXT_LIMITS.scanBytes) }] };
  for (const [query, expected] of [
    ['shutage', true],
    ['absent', 'not_proven'],
    ['"late phrase"', 'not_proven'],
    ['-absent', 'not_proven'],
    ['shutage absent', 'not_proven'],
    ['-shutage absent', false],
    ['shutage | absent', true],
    ['-shutage | absent', 'not_proven'],
    ['-(shutage | absent)', false],
    ['-(-shutage absent)', true],
  ] as const)
    expect(await matcher.matchesText(capped, parseText(query))).toBe(expected);
  expect(await matcher.matchesText(complete, parseText('absent'))).toBe(false);
  expect(await matcher.matchesText(complete, parseText('-absent'))).toBe(true);
  expect(await matcher.matchesPrefix(capped, 'Shut')).toBe(true);
  expect(await matcher.matchesPrefix(capped, 'absent')).toBe('not_proven');
  expect(await matcher.matchesPrefix(complete, 'absent')).toBe(false);
  const descriptionsOnly = { ...complete, descriptions: capped.aliases };
  expect(await matcher.matchesText(descriptionsOnly, parseText('absent'))).toBe('not_proven');
  expect(await matcher.matchesPrefix(descriptionsOnly, 'absent')).toBe(false);
});

test('bounded completed analyzer results preserve concurrent readers and reanalyze evicted values', async () => {
  let complete!: () => void;
  const started = new Promise<void>((resolve) => {
    complete = resolve;
  });
  let firstReads = 0;
  const matcher = createCurrentTextMatcher(async (_analyzer, texts) => {
    if (texts.includes('firstvalue')) firstReads++;
    await started;
    return texts.map((text) => [{ token: text, position: 0, startOffset: 0, endOffset: text.length }]);
  });
  const value = (words: string[]) =>
    releasedMultilingualSubject({
      labels: words.map((text) => ({ language: 'und', value: text })),
      aliases: [],
      descriptions: [],
      statements: [],
    });
  const first = value(['firstvalue']);
  const repeated = [
    matcher.matchesText(first, parseText('firstvalue')),
    matcher.matchesText(first, parseText('firstvalue')),
  ];
  complete();
  expect(await Promise.all(repeated)).toEqual([true, true]);
  expect(firstReads).toBe(1);
  for (let offset = 0; offset < CURRENT_TEXT_LIMITS.retainedValues; offset += 256) {
    const words = Array.from({ length: 256 }, (_, index) => `word${offset + index}`);
    expect(await matcher.matchesText(value(words), parseText(words[0]!))).toBe(true);
  }
  expect(await matcher.matchesText(first, parseText('firstvalue'))).toBe(true);
  expect(firstReads).toBe(2);
});

test('current disclosure admits only real analyzer witnesses when an unquoted separator is empty', async () => {
  const matcher = createCurrentTextMatcher(async (_analyzer, texts) =>
    texts.map((text) =>
      [...text.matchAll(/[\p{L}\p{N}]+|♡|😊/gu)].map((match, position) => ({
        token: match[0],
        position,
        startOffset: match.index,
        endOffset: match.index + match[0].length,
      })),
    ),
  );
  const current = releasedMultilingualSubject({
    labels: [{ language: 'und', value: '川 ♡' }],
    aliases: [],
    descriptions: [],
    statements: [],
  });
  for (const [query, want] of [
    ['川 ～', true],
    ['♡ ～', true],
    ['♡ ～ 😊', false],
    ['川 -♡', false],
    ['～ 。', false],
    ['川 "～"', false],
  ] as const)
    expect(await matcher.matchesText(current, parseText(query)), query).toBe(want);
});

test('large distinct current values evict by token and input size before the entry limit', async () => {
  const size = 12_000;
  // 384 values exceed the 4 MiB allowance while staying below the 4,096-entry cap.
  const count = 384;
  const value = (i: number) => String(i).padEnd(size, 'x');
  const oldest = value(0);
  const newest = value(count - 1);
  let oldestReads = 0;
  let newestReads = 0;
  const matcher = createCurrentTextMatcher(async (_analyzer, texts) => {
    if (texts.includes(oldest)) oldestReads++;
    if (texts.includes(newest)) newestReads++;
    return texts.map((text) => [{ token: text, position: 0, startOffset: 0, endOffset: text.length }]);
  });
  const query = parseText('needle');
  async function read(text: string) {
    const subject = releasedMultilingualSubject({
      labels: [
        { language: 'en', value: 'needle' },
        { language: 'ja', value: text },
      ],
      aliases: [],
      descriptions: [],
      statements: [],
    });
    expect(await matcher.matchesText(subject, query)).toBe(true);
  }
  for (let i = 0; i < count; i++) await read(value(i));
  await read(newest);
  await read(oldest);
  expect(newestReads).toBe(1);
  expect(oldestReads).toBe(2);
});
