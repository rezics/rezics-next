import { expect, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement as h } from 'react';
import type {
  SourceObservationInspection,
  SourceObservationInspect,
  SourceObservationItem,
  SourceObservationRequest,
} from '../src/features/catalogue/source-observation/contract';

const subjectId = '00000000-0000-8000-8000-000000000042';
const currentDigest = 'c'.repeat(64);
const selectedDigest = 'a'.repeat(64);
const historyDigest = 'b'.repeat(64);

function item(
  digest: string,
  sourceAlias: string,
  sourceRecordId: string,
  nativeOrder: string,
  asOf: string,
): SourceObservationItem {
  return {
    digest,
    payloadVersion: 1,
    sourceAlias,
    sourceRecordId,
    asOf,
    nativeOrder,
    legacy: false,
    provenance: { kind: 'unversioned', digest },
    payload: {
      sourceAlias,
      sourceRecordId,
      scale: { min: 0, max: 10 },
      mean: digest === selectedDigest ? 7.40001 : 7.40002,
      count: digest === selectedDigest ? 120 : 125,
      asOf,
      licence: 'CC-BY-4.0',
      attribution: 'Provider archive',
      figures: {
        schemaVersion: 1,
        rank: {
          unit: 'subjects',
          position: 22,
          ...(digest === selectedDigest ? {} : { population: digest === historyDigest ? 700 : 720 }),
        },
        distribution: {
          unit: 'ratings',
          completeness: 'partial',
          bins:
            digest === selectedDigest
              ? [
                  { score: 1, count: 0 },
                  { score: 3, count: 3 },
                ]
              : Array.from({ length: 10 }, (_, index) => ({ score: index + 1, count: index + 1 })),
        },
      },
    },
  };
}

function clearedItem(digest: string): SourceObservationItem {
  return {
    digest,
    payloadVersion: 1,
    sourceAlias: 'vndb',
    sourceRecordId: 'cleared-record',
    asOf: '2026-11-02',
    nativeOrder: '23',
    legacy: false,
    provenance: { kind: 'unversioned', digest },
    payload: { sourceAlias: 'vndb', sourceRecordId: 'cleared-record', count: 0, asOf: '2026-11-02' },
  };
}

const headItem = item(currentDigest, 'bangumi', '248001', '22', '2026-11-01');
const selectedItem = item(selectedDigest, 'bangumi', '248001', '17', '2026-10-20');
const historyItem = item(historyDigest, 'bangumi', '248001', '16', '2026-10-19');
const clearObservation = clearedItem('e'.repeat(64));
const exactInspection: SourceObservationInspection = {
  source: 'bangumi',
  head: { digest: headItem.digest, state: 'published', observation: headItem },
  selectedObservation: selectedItem,
};
const clearedInspection: SourceObservationInspection = {
  source: 'vndb',
  head: { digest: clearObservation.digest, state: 'cleared', observation: clearObservation },
  selectedObservation: clearObservation,
};

function ready(inspection: SourceObservationInspection) {
  return { kind: 'ready' as const, inspection };
}

test('the consumer admits ten supplied bins and one native history row while preserving empty continuation', async () => {
  const { admitSourceObservation, inspectSourceObservation, sourceObservationHref, SOURCE_OBSERVATION_GENERATED_SEAM } =
    await import('../src/features/catalogue/source-observation/contract');
  const request: SourceObservationRequest = { subjectId, source: 'bangumi', history: true };
  const base = {
    source: 'bangumi',
    head: { digest: headItem.digest, state: 'published', observation: headItem },
    resolution: {
      put: { expectedObservation: headItem.digest },
      clear: { expectedObservation: headItem.digest },
    },
  };
  const oneRow = admitSourceObservation(request, {
    ...base,
    history: { items: [historyItem], nextCursor: null },
  });
  expect(oneRow?.history?.items).toHaveLength(1);
  const payload = oneRow?.history?.items[0]?.payload;
  if (!payload || !('scale' in payload)) throw new Error('Expected published history figures');
  expect(payload.figures?.distribution?.bins).toHaveLength(10);
  const continuing = admitSourceObservation(request, {
    ...base,
    history: { items: [], nextCursor: 'opaque-cursor' },
  });
  expect(continuing?.history).toEqual({ items: [], nextCursor: 'opaque-cursor' });
  expect(
    admitSourceObservation(request, {
      ...base,
      history: { items: [historyItem, historyItem], nextCursor: null },
    }),
  ).toBeNull();
  expect(sourceObservationHref(`/en/subjects/${subjectId}/sources?realm=realm-a`, 'bangumi', selectedDigest)).toBe(
    `/en/subjects/${subjectId}/sources?realm=realm-a&provider=bangumi&digest=${selectedDigest}`,
  );
  expect(sourceObservationHref(`/en/subjects/${subjectId}/sources`, 'other-provider', selectedDigest)).toBeNull();
  expect(await inspectSourceObservation(null, { subjectId, source: 'bangumi', digest: selectedDigest })).toEqual({
    kind: 'unavailable',
    capability: SOURCE_OBSERVATION_GENERATED_SEAM,
  });
  expect(
    await inspectSourceObservation(async () => ({ status: 404 }), {
      subjectId,
      source: 'bangumi',
      digest: selectedDigest,
    }),
  ).toEqual({ kind: 'missing' });
  expect(
    await inspectSourceObservation(async () => ({ status: 404 }), { subjectId, source: 'bangumi', history: true }),
  ).toEqual({ kind: 'missing' });
  expect(
    await inspectSourceObservation(async () => ({ status: 409 }), { subjectId, source: 'bangumi', history: true }),
  ).toEqual({ kind: 'conflict' });
  expect(
    await inspectSourceObservation(async () => ({ status: 503 }), { subjectId, source: 'bangumi', history: true }),
  ).toEqual({ kind: 'unavailable' });
});

test('one selected reading compares with the current head and each explicit history action replaces one bounded page', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en' });
  const keys =
    'window document navigator HTMLElement Element Node MutationObserver getComputedStyle IS_REACT_ACT_ENVIRONMENT'.split(
      ' ',
    );
  const saved = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of keys)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: key === 'window' ? window : key === 'IS_REACT_ACT_ENVIRONMENT' ? true : window[key],
    });
  const { createRoot } = await import('react-dom/client');
  const { setLocale, m } = await import('../src/paraglide/runtime.js').then(async (runtime) => ({
    setLocale: runtime.setLocale,
    m: await import('../src/paraglide/messages.js').then((messages) => messages.m),
  }));
  setLocale('en', { reload: false });
  const { SourceObservationReader } = await import('../src/features/catalogue/source-observation/reader');
  const calls: SourceObservationRequest[] = [];
  const inspect: SourceObservationInspect = async (request) => {
    calls.push(request);
    if (request.source === 'vndb') return ready(clearedInspection);
    if (request.digest) return ready(exactInspection);
    if (request.history)
      return ready({
        source: 'bangumi',
        head: exactInspection.head,
        history: { items: [], nextCursor: 'opaque-native-cursor' },
      });
    return ready({
      source: 'bangumi',
      head: exactInspection.head,
      history: { items: [historyItem], nextCursor: null },
    });
  };
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  try {
    await act(async () => {
      root.render(
        h(SourceObservationReader, {
          subjectId,
          source: 'bangumi',
          digest: selectedDigest,
          locale: 'en',
          sourcesHref: `/en/subjects/${subjectId}/example/sources`,
          inspect,
        }),
      );
      await tick();
    });
    expect(calls).toEqual([{ subjectId, source: 'bangumi', digest: selectedDigest }]);
    expect(host.textContent).toContain(m.source_observation_current());
    expect(host.textContent).toContain(m.source_observation_selected());
    expect(host.textContent).toContain('248001');
    expect(host.textContent).toContain('bangumi');
    expect(host.textContent).toContain('2026-10-20');
    expect(host.textContent).toContain('0–10');
    expect(host.textContent).toContain(m.source_observation_native_order_note());
    expect(host.textContent).toContain('CC-BY-4.0');
    expect(host.textContent).not.toContain('opaque-native-cursor');
    expect(host.querySelectorAll('[data-slot="source-observation-item"]')).toHaveLength(2);
    const row = (label: string) => {
      const found = [...host.querySelectorAll('tbody tr')].find(
        (node) => node.querySelector('th')?.firstChild?.textContent === label,
      );
      if (!found) throw new Error(`Missing observation row ${label}`);
      return {
        values: [...found.querySelectorAll('td')].map((node) => node.textContent),
        different: found.hasAttribute('data-different'),
      };
    };
    expect(row(m.rwsourcechange_date())).toEqual({ values: ['2026-10-20', '2026-11-01'], different: true });
    expect(row(m.rwsourcechange_mean())).toEqual({ values: ['7.40001', '7.40002'], different: true });
    expect(row(m.subject_ratings())).toEqual({ values: ['120', '125'], different: true });
    expect(row(m.rwsourcechange_rank())).toEqual({ values: ['22', '22'], different: false });
    expect(row(m.rwsourcechange_population())).toEqual({
      values: [m.rwsourcechange_unknown(), '720'],
      different: false,
    });
    expect(row(m.rwsourcechange_score({ score: '1' }))).toEqual({ values: ['0', '1'], different: true });
    expect(row(m.rwsourcechange_score({ score: '2' }))).toEqual({
      values: [m.rwsourcechange_unknown(), '2'],
      different: false,
    });

    const load = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.source_observation_load_history(),
    );
    expect(load).toBeTruthy();
    await act(async () => {
      load!.click();
      await tick();
    });
    expect(calls[1]).toEqual({ subjectId, source: 'bangumi', history: true });
    expect(host.textContent).toContain(m.source_observation_no_visible_item());
    expect(host.textContent).not.toContain(m.source_observation_exhausted());
    expect(host.textContent).toContain(selectedDigest);
    expect(host.textContent).toContain('2026-11-01');
    expect(host.querySelectorAll('[data-slot="source-observation-history-page"] li')).toHaveLength(0);

    const next = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.source_observation_continue(),
    );
    expect(next).toBeTruthy();
    await act(async () => {
      next!.click();
      await tick();
    });
    expect(calls[2]).toEqual({ subjectId, source: 'bangumi', cursor: 'opaque-native-cursor' });
    expect(host.querySelectorAll('[data-slot="source-observation-history-page"] li')).toHaveLength(1);
    expect(host.textContent).toContain(selectedDigest);
    const compare = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.includes('248001') && button.textContent.includes('2026-10-19'),
    );
    expect(compare).toBeTruthy();
    await act(async () => compare!.click());
    expect(host.textContent).toContain(historyDigest);
    expect(host.textContent).toContain('2026-11-01');
    expect(document.activeElement).toBe(host.querySelector('h2'));
    expect(row(m.rwsourcechange_population())).toEqual({ values: ['700', '720'], different: true });
    expect(calls).toHaveLength(3);
    const link = (label: string) => [...host.querySelectorAll('a')].find((node) => node.textContent === label);
    expect(link(m.rwsourcechange_open())?.getAttribute('href')).toBe(
      `/en/subjects/${subjectId}/example/sources?provider=bangumi&digest=${historyDigest}`,
    );
    expect(link(m.rwsourcechange_return())?.getAttribute('href')).toBe(
      `/en/subjects/${subjectId}/example/sources?provider=bangumi&digest=${selectedDigest}`,
    );

    const otherRecord = item('f'.repeat(64), 'bangumi', '248002', '12', '2026-10-14');
    await act(async () => {
      root.render(
        h(SourceObservationReader, {
          key: 'different-provider-record',
          subjectId,
          source: 'bangumi',
          digest: otherRecord.digest,
          locale: 'en',
          sourcesHref: `/en/subjects/${subjectId}/example/sources`,
          inspect: async () => ready({ ...exactInspection, selectedObservation: otherRecord }),
        }),
      );
      await tick();
    });
    expect(host.textContent).toContain(m.rwsourcechange_records());
    expect(row(m.source_observation_record())).toEqual({ values: ['248002', '248001'], different: true });
    expect(row(m.rwsourcechange_date())).toEqual({ values: ['2026-10-14', '2026-11-01'], different: false });
    expect(link(m.rwsourcechange_return())).toBeUndefined();

    await act(async () => {
      root.render(
        h(SourceObservationReader, {
          key: 'cleared-source',
          subjectId,
          source: 'vndb',
          digest: clearObservation.digest,
          locale: 'en',
          sourcesHref: `/en/subjects/${subjectId}/example/sources`,
          inspect,
        }),
      );
      await tick();
    });
    expect(host.textContent).toContain(m.source_observation_head_cleared());
    expect(host.textContent).toContain(m.source_observation_cleared());
    expect(host.textContent).toContain(m.rwsourcechange_same());
    expect(host.querySelector('table')).toBeNull();
    expect(host.querySelectorAll('[data-slot="source-observation-item"]')).toHaveLength(1);
    expect(host.textContent).toContain('cleared-record');
    expect(host.textContent).not.toContain('120');

    await act(async () => {
      root.render(
        h(SourceObservationReader, {
          key: 'concealed-observation',
          subjectId,
          source: 'bangumi',
          digest: selectedDigest,
          locale: 'en',
          sourcesHref: `/en/subjects/${subjectId}/example/sources?realm=realm-a#subject-sources-heading`,
          inspect: async () => ({ kind: 'missing' }),
        }),
      );
      await tick();
    });
    expect(host.textContent).toContain(m.not_found_message());
    expect(host.querySelector('[data-slot="source-observation-snapshot"]')).toBeNull();
    expect(host.innerHTML).not.toContain(selectedDigest);
    expect(host.textContent).not.toContain('248001');
    expect([...host.querySelectorAll('button')].some((button) => button.textContent === m.sources_retry())).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    await window.happyDOM.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('a conflict retry replays the exact original cursor and a late retired observation cannot replace its successor', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en' });
  const keys =
    'window document navigator HTMLElement Element Node MutationObserver getComputedStyle IS_REACT_ACT_ENVIRONMENT'.split(
      ' ',
    );
  const saved = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of keys)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: key === 'window' ? window : key === 'IS_REACT_ACT_ENVIRONMENT' ? true : window[key],
    });
  const { createRoot } = await import('react-dom/client');
  const { setLocale } = await import('../src/paraglide/runtime.js');
  const { m } = await import('../src/paraglide/messages.js');
  const { SourceObservationReader } = await import('../src/features/catalogue/source-observation/reader');
  setLocale('en', { reload: false });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const calls: SourceObservationRequest[] = [];
  const cursor = 'retry-the-supplied-cursor';
  let cursorConflict = true;
  let historyUnavailable = true;
  let releaseOld!: (outcome: ReturnType<typeof ready>) => void;
  const retired = new Promise<ReturnType<typeof ready>>((resolve) => {
    releaseOld = resolve;
  });
  const replacement = item('d'.repeat(64), 'vndb', '12345', '5', '2026-11-03');
  const replacementInspection: SourceObservationInspection = {
    source: 'vndb',
    head: { digest: replacement.digest, state: 'published', observation: replacement },
  };
  const inspect: SourceObservationInspect = async (request) => {
    calls.push(request);
    if (request.source === 'bangumi' && request.digest) return ready(exactInspection);
    if (request.source === 'bangumi' && request.history) {
      return ready({
        source: 'bangumi',
        head: exactInspection.head,
        history: { items: [], nextCursor: cursor },
      });
    }
    if (request.source === 'bangumi' && request.cursor && cursorConflict) {
      cursorConflict = false;
      return { kind: 'conflict' };
    }
    if (request.source === 'bangumi' && request.cursor && historyUnavailable) {
      historyUnavailable = false;
      return { kind: 'unavailable' };
    }
    if (request.source === 'bangumi') return retired;
    return ready(replacementInspection);
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  try {
    await act(async () => {
      root.render(
        h(SourceObservationReader, {
          key: 'old-scope',
          subjectId,
          source: 'bangumi',
          digest: selectedDigest,
          locale: 'en',
          sourcesHref: `/en/subjects/${subjectId}/example/sources`,
          inspect,
        }),
      );
      await tick();
    });
    expect(calls[0]).toEqual({ subjectId, source: 'bangumi', digest: selectedDigest });
    const load = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.source_observation_load_history(),
    );
    expect(load).toBeTruthy();
    await act(async () => {
      load!.click();
      await tick();
    });
    expect(calls[1]).toEqual({ subjectId, source: 'bangumi', history: true });
    const continueHistory = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.source_observation_continue(),
    );
    expect(continueHistory).toBeTruthy();
    await act(async () => {
      continueHistory!.click();
      await tick();
    });
    expect(calls[2]).toEqual({ subjectId, source: 'bangumi', cursor });
    expect(host.textContent).toContain(m.sources_conflict());
    const retryConflict = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.sources_retry(),
    );
    expect(retryConflict).toBeTruthy();
    await act(async () => {
      retryConflict!.click();
      await tick();
    });
    expect(calls[3]).toEqual(calls[2]);
    expect(host.textContent).toContain(m.sources_unavailable());
    const retryUnavailable = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.sources_retry(),
    );
    expect(retryUnavailable).toBeTruthy();
    await act(async () => {
      retryUnavailable!.click();
      await tick();
    });
    expect(calls[4]).toEqual(calls[2]);

    await act(async () => {
      root.render(
        h(SourceObservationReader, {
          key: 'new-scope',
          subjectId,
          source: 'vndb',
          digest: replacement.digest,
          locale: 'en',
          sourcesHref: `/en/subjects/${subjectId}/example/sources`,
          inspect,
        }),
      );
      await tick();
    });
    expect(calls[5]).toEqual({ subjectId, source: 'vndb', digest: replacement.digest });
    releaseOld(ready(exactInspection));
    await act(async () => tick());
    expect(host.textContent).toContain('12345');
    expect(host.textContent).not.toContain('248001');
    expect(host.textContent).not.toContain(selectedDigest);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    await window.happyDOM.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('Sources observation uses the generated Kernel observations GET and drops CAS resolution', async () => {
  const { createKernelClient } = await import('@rezics/client');
  const { inspectSourceObservation } = await import('../src/features/catalogue/source-observation/contract');
  const { sourceObservationOperation } = await import('../src/features/catalogue/source-observation/kernel');
  const requests: URL[] = [];
  const native = {
    source: 'bangumi',
    head: {
      digest: headItem.digest,
      state: 'published',
      observation: headItem,
    },
    selectedObservation: selectedItem,
    resolution: {
      put: { expectedObservation: headItem.digest },
      clear: { expectedObservation: headItem.digest },
    },
  };
  const client = createKernelClient('http://observation.test', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(request.url);
      requests.push(url);
      expect(request.cache).toBe('no-store');
      return Response.json(native);
    }) as typeof fetch,
  });
  const outcome = await inspectSourceObservation(sourceObservationOperation(client), {
    subjectId,
    source: 'bangumi',
    digest: selectedDigest,
  });
  expect(requests).toHaveLength(1);
  expect(requests[0]!.pathname).toBe(`/v1/subjects/${subjectId}/source-statistics/bangumi/observations`);
  expect(requests[0]!.searchParams.get('digest')).toBe(selectedDigest);
  expect(outcome).toEqual({
    kind: 'ready',
    inspection: {
      source: 'bangumi',
      head: { digest: headItem.digest, state: 'published', observation: headItem },
      selectedObservation: selectedItem,
    },
  });
});
