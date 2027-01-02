import { admittedCatalogueWorkId } from '../src/features/feed/home-work-library/catalogue';
import { installReactGlobals } from './support/dom-globals.ts';
import './support/ensure-document.ts';
import { expect, test } from 'bun:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  admittedFeedWorkId,
  homeWorkLibraryRows,
  reconcileHomeWorkLibraryAcknowledgement,
  sameHomeWorkLibraryScope,
  type HomeWorkLibraryProjection,
  type HomeWorkLibraryScope,
} from '../src/features/feed/home-work-library/contract';
import {
  HomeWorkLibraryAction,
  HomeWorkLibraryProvider,
  HomeWorkRating,
} from '../src/features/feed/home-work-library/view';
import { createHomeWorkLibraryAdmission } from '../src/features/feed/home-work-library/admission';
import { recordedBookState } from '../src/kernel/fake/library-entry-states';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';
import { readerStateText } from '../src/shell/reader-facts';
import { setLocale } from '../src/paraglide/runtime.js';

const scope: HomeWorkLibraryScope = {
  reader: 'reader-1',
  credentialEpoch: 'credential-1',
  source: 'home:discovery',
  observation: 'page-1',
  locale: 'en',
  route: '/',
};

function projection(current: () => boolean = () => true): HomeWorkLibraryProjection {
  return {
    scope,
    page: {
      state: 'ready',
      rows: [
        {
          rowKey: 'occurrence-1',
          subjectId: 'work-1',
          entry: { state: 'present', value: { subjectId: 'work-1', state: recordedBookState(1)!, revision: 4 } },
          score: { state: 'present', value: { reader: scope.reader, kind: 'ready', units: 16 } },
          actions: { state: 'current', allowed: [] },
        },
      ],
    },
    lease: { subscribe: () => () => {}, snapshot: () => 0, isCurrent: current },
  };
}

test('Home admits only an exact disclosed work identity and joins by original occurrence and Subject', () => {
  const items = homeFeedStoryPage('en', true, 'mixed').feedItems;
  const work = items.find((item) => admittedFeedWorkId(item));
  expect(work && admittedFeedWorkId(work)).toBe(work?.destination.kind === 'subject' ? work.destination.id : undefined);
  expect(items.filter((item) => item.destination.kind !== 'subject').map(admittedFeedWorkId)).toEqual(
    items.filter((item) => item.destination.kind !== 'subject').map(() => undefined),
  );
  if (work) expect(admittedFeedWorkId({ ...work, summary: { ...work.summary, creativeWork: false } })).toBeUndefined();
  expect(admittedCatalogueWorkId({ id: 'w', summary: { id: 'other', creativeWork: true } })).toBeUndefined();

  const original = projection();
  const first = original.page.rows[0]!;
  const repeated = {
    ...original,
    page: {
      ...original.page,
      rows: [first, { ...first, rowKey: 'occurrence-2', actions: { state: 'unavailable' as const } }],
    },
  };
  const lookup = homeWorkLibraryRows(repeated);
  expect(lookup('occurrence-1', 'work-1')?.actions).toEqual({ state: 'current', allowed: [] });
  expect(lookup('occurrence-2', 'work-1')?.actions.state).toBe('unavailable');
  expect(lookup('occurrence-1', 'redirected-work')).toBeUndefined();
  expect(lookup(undefined, 'work-1')).toBeUndefined();
  expect(lookup('occurrence-3', 'work-1')).toBeUndefined();
  const duplicate = homeWorkLibraryRows({
    ...repeated,
    page: { ...repeated.page, rows: [...repeated.page.rows, { ...first, subjectId: 'other' }, first] },
  });
  expect(duplicate('occurrence-1', 'work-1')).toBeUndefined();
  expect(duplicate('occurrence-2', 'work-1')?.actions.state).toBe('unavailable');
});

test('only current acknowledged facts reconcile repeated occurrences; uncertainty and retirement do not change them', () => {
  const initial = projection();
  const before = {
    ...initial,
    page: { ...initial.page, rows: [...initial.page.rows, { ...initial.page.rows[0]!, rowKey: 'occurrence-2' }] },
  };
  const unknown = reconcileHomeWorkLibraryAcknowledgement(before, {
    state: 'unknown',
    scope,
    commandId: 'original-command',
    rowKey: 'occurrence-1',
    subjectId: 'work-1',
    entry: { state: 'absent' },
  });
  expect(unknown).toBe(before);
  const after = reconcileHomeWorkLibraryAcknowledgement(before, {
    state: 'acknowledged',
    scope,
    commandId: 'original-command',
    rowKey: 'occurrence-1',
    subjectId: 'work-1',
    entry: { state: 'absent' },
  });
  const lookup = homeWorkLibraryRows(after);
  expect(lookup('occurrence-1', 'work-1')?.entry).toEqual({ state: 'absent' });
  expect(lookup('occurrence-2', 'work-1')?.entry).toEqual({ state: 'absent' });
  expect(after.page.rows.map((row) => row.rowKey)).toEqual(['occurrence-1', 'occurrence-2']);
  expect(lookup('missing', 'work-1')).toBeUndefined();
  const withdrawn = { ...before, page: { ...before.page, rows: before.page.rows.slice(1) } };
  expect(
    reconcileHomeWorkLibraryAcknowledgement(withdrawn, {
      scope,
      rowKey: 'occurrence-1',
      subjectId: 'work-1',
      commandId: 'original-command',
      state: 'acknowledged',
      entry: { state: 'absent' },
    }),
  ).toBe(withdrawn);
  expect(
    reconcileHomeWorkLibraryAcknowledgement(before, {
      scope: { ...scope, reader: 'replacement' },
      rowKey: 'occurrence-1',
      subjectId: 'work-1',
      commandId: 'original-command',
      state: 'acknowledged',
      entry: { state: 'absent' },
    }),
  ).toBe(before);
  const retired = projection(() => false);
  expect(
    reconcileHomeWorkLibraryAcknowledgement(retired, {
      state: 'acknowledged',
      scope,
      commandId: 'original-command',
      rowKey: 'occurrence-1',
      subjectId: 'work-1',
      entry: { state: 'absent' },
    }),
  ).toBe(retired);
  expect(sameHomeWorkLibraryScope(scope, { ...scope, credentialEpoch: 'credential-2' })).toBe(false);
  expect(sameHomeWorkLibraryScope(scope, { ...scope, source: 'following' })).toBe(false);
  expect(sameHomeWorkLibraryScope(scope, { ...scope, observation: 'page-2' })).toBe(false);
  expect(sameHomeWorkLibraryScope(scope, { ...scope, locale: 'de' })).toBe(false);
  expect(sameHomeWorkLibraryScope(scope, { ...scope, route: '/other' })).toBe(false);
});

test('unavailable or malformed occurrences do not invalidate an unrelated admitted row; the raw page bound precedes deduplication', () => {
  const original = projection();
  const row = original.page.rows[0]!;
  const mixed = { ...original, page: { ...original.page, rows: [row, { ...row, rowKey: 'bad', subjectId: 'other' }] } };
  const lookup = homeWorkLibraryRows(mixed);
  expect(lookup('bad', 'other')).toBeUndefined();
  expect(lookup(row.rowKey, row.subjectId)).toBe(row);
  expect(
    homeWorkLibraryRows({ ...original, page: { state: 'unavailable', rows: [] } })(row.rowKey, row.subjectId),
  ).toBeUndefined();
  expect(
    homeWorkLibraryRows({
      ...original,
      page: {
        ...original.page,
        rows: Array.from({ length: 101 }, (_, index) => ({ ...row, rowKey: String(index) })),
      },
    })('0', row.subjectId),
  ).toBeUndefined();
});

test('retained completions cannot reconcile after source withdrawal or a reader incarnation changes', () => {
  let incarnation = 1;
  const initial = projection();
  const admission = createHomeWorkLibraryAdmission(initial, {
    getSnapshot: () => ({ state: 'signed-in', observation: { subject: scope.reader, id: incarnation } }),
  });
  const retained = { ...initial, lease: admission.lease };
  const lookup = homeWorkLibraryRows(retained);
  expect(lookup('occurrence-1', 'work-1')).toBeDefined();
  const completion = () =>
    reconcileHomeWorkLibraryAcknowledgement(retained, {
      scope,
      state: 'acknowledged',
      commandId: 'original-command',
      rowKey: 'occurrence-1',
      subjectId: 'work-1',
      entry: { state: 'absent' },
    });
  incarnation++;
  expect(lookup('occurrence-1', 'work-1')).toBeUndefined();
  expect(completion()).toBe(retained);
  incarnation = 1;
  expect(completion()).toBe(retained);
  const source = createHomeWorkLibraryAdmission(initial);
  const withdrawn = { ...initial, lease: source.lease };
  const retainedLookup = homeWorkLibraryRows(withdrawn);
  source.retire();
  expect(retainedLookup('occurrence-1', 'work-1')).toBeUndefined();
});

test('private status needs a current grant and retires with the source or reader independently of ratings', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://rezics.example/en' });
  const restoreDomGlobals = installReactGlobals(window, {
    Event: window.Event,
    MutationObserver: window.MutationObserver,
  });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const sample = projection();
  const row = sample.page.rows[0]!;
  const granted = {
    ...row,
    actions: {
      state: 'current' as const,
      allowed: [{ action: 'library_entry:update', operations: ['library_entry.put'] }],
    },
  };
  const current: HomeWorkLibraryProjection = {
    ...sample,
    page: { state: 'ready', rows: [granted] },
  };
  const client = new QueryClient();
  const reader = { state: 'signed-in', subject: scope.reader, csrfToken: 'credential' };
  client.setQueryData(['session'], reader);
  const destination = '/en/subjects/work-1/Example';
  const render = (expectedScope = scope, prepared = current) => (
    <QueryClientProvider client={client}>
      <HomeWorkLibraryProvider expectedScope={expectedScope} signedIn enabled projection={prepared}>
        <HomeWorkRating rowKey="occurrence-1" subjectId="work-1" locale="en" />
        <HomeWorkLibraryAction
          rowKey="occurrence-1"
          subjectId="work-1"
          subjectType="schema:Book"
          href={destination}
          title="Example"
          locale="en"
        />
        <HomeWorkLibraryAction
          subjectId="work-1"
          subjectType="schema:Book"
          href={destination}
          title="Example"
          locale="en"
        />
      </HomeWorkLibraryProvider>
    </QueryClientProvider>
  );
  try {
    setLocale('en', { reload: false });
    await act(async () => root.render(render()));
    const links = host.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]?.textContent).toBe(readerStateText('schema:Book', recordedBookState(1)!, 'en'));
    expect(links[0]?.getAttribute('href')).toBe(destination + '?slot=collections');
    expect(host.textContent).toContain('8 / 10');
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('[role="status"]')).toBeNull();

    for (const [index, candidate] of [
      row,
      { ...granted, entry: { state: 'unavailable' as const } },
      {
        ...granted,
        entry: { state: 'present' as const, value: { subjectId: 'work-1', state: 'retired', revision: 1 } },
      },
      { ...granted, entry: { state: 'absent' as const } },
    ].entries()) {
      const fresh = { ...scope, observation: 'row-' + index };
      const page = { state: 'ready' as const, rows: [candidate] };
      await act(async () => root.render(render(fresh, { ...current, scope: fresh, page })));
      if (candidate.entry.state === 'absent') {
        expect(host.querySelector('a')?.textContent).toBe('');
        expect(host.querySelector('a svg')).not.toBeNull();
      } else expect(host.querySelector('a')).toBeNull();
    }
    // A zero score is still a rating, even without permission to change it.
    const zeroScope = { ...scope, observation: 'zero' };
    const zero: HomeWorkLibraryProjection = {
      ...current,
      scope: zeroScope,
      page: {
        state: 'ready',
        rows: [
          {
            ...row,
            actions: { state: 'unavailable' },
            score: { state: 'present', value: { reader: scope.reader, kind: 'ready', units: 0 } },
          },
        ],
      },
    };
    await act(async () => root.render(render(zeroScope, zero)));
    expect(host.textContent).toContain('0 / 10');
    expect(host.querySelector('a')).toBeNull();
    await act(async () => root.render(render({ ...scope, observation: 'withdrawn' })));
    await act(async () => root.render(render()));
    expect(host.textContent).not.toContain('/ 10');
    await act(async () => root.render(render(scope, { ...current })));
    expect(host.textContent).not.toContain('/ 10');
    const freshScope = { ...scope, observation: 'fresh-page' };
    const fresh = { ...current, scope: freshScope };
    await act(async () => root.render(render(freshScope, fresh)));
    expect(host.textContent).toContain('8 / 10');
    await act(async () => {
      client.setQueryData(['session'], { ...reader, subject: 'replacement' });
    });
    expect(host.textContent).not.toContain('/ 10');
    await act(async () => root.render(render(freshScope, { ...fresh })));
    expect(host.textContent).not.toContain('/ 10');
    await act(async () => {
      client.setQueryData(['session'], reader);
    });
    expect(host.textContent).not.toContain('/ 10');
    await act(async () => root.render(render({ ...scope, observation: 'replacement' })));
    await act(async () => root.render(render()));
    expect(host.textContent).not.toContain('/ 10');
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('a')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
    restoreDomGlobals();
    await window.happyDOM.abort();
  }
});
