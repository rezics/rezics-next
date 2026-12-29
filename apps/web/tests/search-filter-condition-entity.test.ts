import { afterEach, expect, test } from 'bun:test';
import {
  appendConditionEntity,
  conditionEntityFilter,
  conditionEntityRequestIdentity,
  ConditionEntityLookupError,
  resolveConditionEntityLabels,
  conditionEntityPicker,
  type ConditionEntityContext,
} from '../src/search/condition-entity';
import { suggestionResponse } from '../src/search/suggestions';
import type { SuggestionResult } from '../src/search/header-search/suggestion-page';

const first = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const second = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const third = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const fourth = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const fifth = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const target = 'ex:Work';
const scope = { kind: 'realm' as const, id: '0192f3a0-6c1e-7b2a-9d4e-000000000010' };
const context: ConditionEntityContext = {
  locale: 'ja',
  reader: 'reader-a',
  release: 'release-a',
  resourceScope: scope,
  available: true,
};
const page: SuggestionResult = {
  as_of: '2026-11-04T00:00:00.000Z',
  types: { [target]: { ja: '作品', 'zh-Hant': '作品' } },
  subjects: [
    { id: first, type: target, labels: { en: 'Same', ja: '同名', 'zh-Hant': '同名' }, summary: null },
    { id: second, type: target, labels: { en: 'Same', ja: '同名', 'zh-Hant': '同名' }, summary: null },
  ],
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('a pasted operand keeps the released filters and only sends its exact identity', async () => {
  const calls: URL[] = [];
  globalThis.fetch = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://rezics.test');
    calls.push(url);
    const id = url.searchParams.get('id');
    const match = url.searchParams.get('match');
    if (match)
      return Response.json({ subjects: match === first ? [page.subjects[0]] : [], types: page.types, next: null });
    if (url.searchParams.has('page')) {
      const later = url.searchParams.get('cursor') === 'later';
      return Response.json({
        subjects: [page.subjects[later ? 0 : 1]],
        types: page.types,
        next: later ? null : 'later',
      });
    }
    if (!id) return Response.json(page);
    if (id !== first) return Response.json({ state: 'withheld', id });
    return Response.json({ state: 'ready', id, labels: { ja: '同名' }, type: target, typeLabels: { ja: '作品' } });
  }) as typeof fetch;
  const signal = new AbortController().signal;
  const unscoped = { locale: context.locale, release: context.release!, available: true, languages: ['ja'] };
  const search = (text: string) => conditionEntityPicker([target], unscoped)(text, signal);
  for (const rejected of [
    'https://elsewhere.test/work?draft=1',
    'elsewhere.test/private?token=1',
    '/en/realms/' + first,
  ]) {
    expect(await search(rejected)).toEqual([]);
  }
  expect(calls).toHaveLength(0);
  const [accepted] = await search('/ja/subjects/' + first.toUpperCase() + '/work?draft=1#details');
  expect(accepted).toMatchObject({ id: first, title: '同名', typeLabel: '作品', types: [target] });
  const exact = calls[0]!.searchParams;
  expect(exact.get('q')).toBeNull();
  expect(exact.get('match')).toBe(first);
  expect(exact.get('release')).toBe(context.release!);
  expect(exact.get('filter')).toBe(conditionEntityFilter([target]));
  expect(exact.get('language')).toBe('ja');
  expect(await search(second)).toEqual([]);
  const scoped = conditionEntityPicker([target], context);
  const address = '/en/subjects/' + first + '?private=1';
  expect(await scoped(address, signal)).toEqual([]);
  expect(calls[2]!.searchParams.get('id')).toBe(first);
  const request = calls[3]!.searchParams;
  expect(request.get('q')).toBe('同名');
  expect(request.get('page')).toBe('1');
  expect(request.get('filter')).toBe(conditionEntityFilter([target], scope));
  expect(scoped.canSearchAll(address)).toBe(true);
  const firstPage = await scoped.page(address, signal);
  expect(firstPage).toEqual({ items: [], next: 'later' });
  const later = await scoped.page(address, signal, firstPage.next!);
  expect(later.items.map(({ id }) => id)).toEqual([first]);
  expect(calls.at(-1)!.searchParams.get('filter')).toBe(conditionEntityFilter([target], scope));
  expect(await scoped(third, signal)).toEqual([]);
  for (const title of ['J. R. R. Tolkien: A life', 'Fate/stay night', 'Web 2.0', 'S.A.O. / A memoir']) {
    await search(title);
    expect(calls.at(-1)!.searchParams.get('q')).toBe(title);
  }
});

test('native candidates retain localized labels and distinct identities; only selected IDs enter the filter', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://rezics.test');
    calls.push({ url, init });
    return Response.json(page);
  }) as typeof fetch;
  const signal = new AbortController().signal;

  const candidates = await conditionEntityPicker([target], context)('同', signal);
  expect(candidates.map(({ id }) => id)).toEqual([first, second]);
  expect(candidates.map(({ title }) => title[0])).toEqual(['同', '同']);
  expect(candidates[0]!.title).not.toContain(first);
  expect(candidates[1]!.title).not.toContain(second);
  expect(candidates[0]!.typeLabel).toBe('作品');
  expect(calls[0]!.url.searchParams.get('filter')).toBe(conditionEntityFilter([target], scope));
  expect(calls[0]!.url.searchParams.get('release')).toBe('release-a');
  expect(calls[0]!.init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', signal });
  expect(appendConditionEntity([''], first)).toEqual([first]);
  expect(appendConditionEntity(['typed text'], first)).toEqual([first]);
  expect(() => appendConditionEntity([''], '同名')).toThrow(ConditionEntityLookupError);
  let refusedReads = 0;
  globalThis.fetch = (async () => {
    refusedReads++;
    return Response.json(page);
  }) as typeof fetch;
  await expect(conditionEntityPicker([target], { ...context, available: false })('同', signal)).rejects.toThrow(
    ConditionEntityLookupError,
  );
  expect(refusedReads).toBe(0);
});

test('reopening keeps successful siblings and distinguishes withheld, retryable, preparing and invalid operands', async () => {
  const calls: URL[] = [];
  globalThis.fetch = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://rezics.test');
    calls.push(url);
    const id = url.searchParams.get('id')!;
    if (id === first)
      return Response.json({
        state: 'ready',
        id,
        labels: { ja: '同名', 'zh-Hant': '同名' },
        type: target,
        typeLabels: { ja: '作品' },
      });
    if (id === second) return Response.json({ state: 'withheld', id });
    if (id === third) return Response.json({ code: 'temporarily_unavailable' }, { status: 503 });
    if (id === fourth) return Response.json({ code: 'semantic_not_ready' }, { status: 503 });
    return Response.json({ state: 'ready', id: first, labels: { ja: 'wrong identity' }, type: target, typeLabels: {} });
  }) as typeof fetch;
  const resolved = await resolveConditionEntityLabels(
    [first, second, third, fourth, fifth],
    [target],
    context,
    new AbortController().signal,
  );

  expect(calls.map((url) => url.searchParams.get('id')).sort()).toEqual([first, second, third, fourth, fifth]);
  expect(calls.every((url) => !url.searchParams.has('q'))).toBe(true);
  expect(resolved).toEqual({
    labels: { [first]: { label: '同名', type: '作品' } },
    withheld: [second],
    failures: { [third]: 'unavailable', [fourth]: 'preparing', [fifth]: 'invalid' },
  });

  const retryCalls: URL[] = [];
  globalThis.fetch = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://rezics.test');
    retryCalls.push(url);
    const id = url.searchParams.get('id')!;
    return Response.json({ state: 'ready', id, labels: { ja: 'Recovered' }, type: target, typeLabels: {} });
  }) as typeof fetch;
  const retried = await resolveConditionEntityLabels([third], [target], context, new AbortController().signal);
  expect(retryCalls.map((url) => url.searchParams.get('id'))).toEqual([third]);
  expect(retried.labels[third]?.label).toBe('Recovered');

  expect(conditionEntityRequestIdentity('statement-1', 'ex:related', [target], context)).not.toBe(
    conditionEntityRequestIdentity('statement-1', 'ex:related', [target], { ...context, reader: 'reader-b' }),
  );

  const request = new Request(
    `https://rezics.test/api/search/suggestions?id=${first}&locale=ja&release=release-a&filter=${encodeURIComponent(conditionEntityFilter([target], scope))}`,
  );
  let routedId = '';
  const response = await suggestionResponse(
    request,
    {},
    async () => page,
    async (id) => {
      routedId = id;
      return { state: 'withheld', id };
    },
  );
  expect(routedId).toBe(first);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ state: 'withheld', id: first });
});

test('credentials retire a label batch instead of becoming per-value outages', async () => {
  globalThis.fetch = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'https://rezics.test');
    const id = url.searchParams.get('id')!;
    return id === first
      ? Response.json({ state: 'ready', id, labels: { ja: 'Current' }, type: target, typeLabels: {} })
      : Response.json({ code: 'forbidden' }, { status: 403 });
  }) as typeof fetch;

  await expect(
    resolveConditionEntityLabels([first, second], [target], context, new AbortController().signal),
  ).rejects.toMatchObject({ failure: 'credentials' });
});

test('a retired label read cannot publish after its signal is aborted and operand reads stop at the grammar limit', async () => {
  let finish: ((response: Response) => void) | undefined;
  globalThis.fetch = (() =>
    new Promise<Response>((resolve) => {
      finish = resolve;
    })) as typeof fetch;
  const controller = new AbortController();
  const pending = resolveConditionEntityLabels([first], [target], context, controller.signal);
  controller.abort();
  finish?.(Response.json({ state: 'ready', id: first, labels: { ja: 'Retired label' }, type: target, typeLabels: {} }));
  await expect(pending).rejects.toThrow();

  let reads = 0;
  let active = 0;
  let maximumActive = 0;
  globalThis.fetch = (async (input) => {
    reads++;
    active++;
    maximumActive = Math.max(maximumActive, active);
    const id = new URL(input instanceof Request ? input.url : String(input), 'https://rezics.test').searchParams.get(
      'id',
    )!;
    await new Promise((resolve) => setTimeout(resolve, 1));
    active--;
    return Response.json({ state: 'withheld', id });
  }) as typeof fetch;
  const many = Array.from(
    { length: 80 },
    (_, index) => `0192f3a0-6c1e-7b2a-9d4e-${String(index + 20).padStart(12, '0')}`,
  );
  const result = await resolveConditionEntityLabels(many, [target], context, new AbortController().signal);
  expect(reads).toBe(64);
  expect(maximumActive).toBe(4);
  expect(result.withheld).toHaveLength(64);
  expect(result.failures).toEqual({});
});
