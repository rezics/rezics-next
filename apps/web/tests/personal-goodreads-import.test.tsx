import { chooseSelect, selectTrigger, selectValue } from './support/select';
import { afterEach, expect, mock, test } from 'bun:test';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { createKernelClient } from '@rezics/client';
import type { Decision } from '../src/library/personal-goodreads-import/decisions';
import type { GoodreadsPort } from '../src/library/personal-goodreads-import/port';
import type { GoodreadsPreview } from '../src/library/personal-goodreads-import/native';
import type { VndbVisit } from '../src/library/personal-list-import/visit';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library/import-goodreads' });
for (const [key, value] of Object.entries({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  ShadowRoot: window.ShadowRoot,
  NodeFilter: window.NodeFilter,
  ResizeObserver: window.ResizeObserver,
  Element: window.Element,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
})) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}

const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { m } = await import('../src/paraglide/messages.js');
const { GoodreadsImportPage } = await import('../src/library/personal-goodreads-import/page');
const { goodreadsNative } = await import('../src/library/personal-goodreads-import/native');
const { GoodreadsPortContext } = await import('../src/library/personal-goodreads-import/port');

const editionOne = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const editionTwo = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const editionThree = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';
const csv = [
  'Title,Author,ISBN13,Exclusive Shelf,My Review',
  'Quiet Orbit,Example Author,9780374602642,read,Private source text',
  'No Catalogue Edition,,,,',
  'Already Read,,,to-read,',
  'Duplicate of Quiet Orbit,Example Author,9780374602642,,',
  '',
].join('\r\n');
const states = [
  { id: 'reading', label: 'Reading' },
  { id: 'completed', label: 'Read' },
];
const firstPage: GoodreadsPreview = {
  after: -1,
  next: 2,
  total: 4,
  rows: [
    {
      ordinal: 0,
      title: 'Quiet Orbit',
      author: 'Example Author',
      isbn: null,
      isbn13: '9780374602642',
      exclusiveShelf: 'read',
      basis: 'isbn',
      duplicateOf: null,
      match: 'multiple',
      rowToken: 'first-row',
      candidates: [
        { id: editionOne, label: 'Quiet Orbit', states, existingState: null },
        { id: editionTwo, label: 'Quiet Orbit', states, existingState: null },
      ],
    },
    {
      ordinal: 1,
      title: 'No Catalogue Edition',
      author: null,
      isbn: null,
      isbn13: null,
      exclusiveShelf: null,
      basis: 'title',
      duplicateOf: null,
      match: 'unmatched',
      candidates: [],
      rowToken: null,
    },
    {
      ordinal: 2,
      title: 'Already Read',
      author: null,
      isbn: null,
      isbn13: null,
      exclusiveShelf: 'to-read',
      basis: 'title',
      duplicateOf: null,
      match: 'exact',
      rowToken: 'existing-row',
      candidates: [{ id: editionThree, label: 'Existing hardback', states, existingState: 'completed' }],
    },
  ],
};
const lastPage: GoodreadsPreview = {
  after: 2,
  next: null,
  total: 4,
  rows: [
    {
      ordinal: 3,
      title: 'Duplicate of Quiet Orbit',
      author: null,
      isbn: null,
      isbn13: null,
      exclusiveShelf: null,
      basis: 'duplicate',
      duplicateOf: 0,
      match: 'duplicate',
      candidates: [],
      rowToken: null,
    },
  ],
};

function session(subject = 'reader'): VndbVisit {
  const controller = new AbortController();
  return {
    subject,
    csrfToken: 'csrf',
    controller,
    current: () => !controller.signal.aborted,
    retire: () => controller.abort(),
  };
}

const host = () => document.querySelector<HTMLElement>('[data-test-goodreads]')!;
function button(label: string, container = host()) {
  const result = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label && !item.closest('[hidden]'),
  );
  if (!result) throw new Error(`Missing button ${label}`);
  return result;
}
async function click(label: string, container?: HTMLElement) {
  await act(async () => button(label, container).click());
}
async function chooseEdition(row: HTMLElement, id: string) {
  const control = row.querySelector<HTMLInputElement>(`input[type="radio"][value="${id}"]`)!;
  await act(async () => control.click());
}

async function upload(file = new window.File([csv], 'example.csv', { type: 'text/csv' })) {
  const input = host().querySelector<HTMLInputElement>('input[type=file]')!;
  await act(async () => {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  await click(m.library_goodreads_preview());
}

let root: ReturnType<typeof createRoot> | undefined;
async function mount(port: GoodreadsPort, visit: VndbVisit) {
  if (!root) {
    const node = document.createElement('div');
    node.dataset.testGoodreads = '';
    document.body.append(node);
    root = createRoot(node);
  }
  await act(async () =>
    root!.render(
      <GoodreadsPortContext.Provider value={port}>
        <GoodreadsImportPage visit={visit} />
      </GoodreadsPortContext.Provider>,
    ),
  );
}

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
});

function fixturePort(overrides: Partial<GoodreadsPort> = {}): GoodreadsPort {
  return {
    status: async ({ targetId }) => ({ kind: 'ok', value: { targetId, state: 'reading' } }),
    preview: async ({ after }) => ({ kind: 'ok', value: after === 2 ? lastPage : firstPage }),
    review: async ({ targetId, state }) => ({
      kind: 'ok',
      value: { ordinal: 0, targetId, state, reviewToken: 'selected-one' },
    }),
    apply: async () => ({
      kind: 'ok',
      value: { rows: [{ ordinal: 0, targetId: editionTwo, state: 'reading', outcome: 'applied' }] },
    }),
    ...overrides,
  };
}

const { awaitVisibleRead } = await import('./support/await-visible-read');

test('an unreadable CSV is described by the file field and a replacement can load', async () => {
  const preview = mock(fixturePort().preview);
  await mount(fixturePort({ preview }), session());
  await upload(new window.File([new Uint8Array([0xff])], 'invalid.csv', { type: 'text/csv' }));
  const field = host().querySelector<HTMLInputElement>('input[type=file]')!;
  const error = host().querySelector('[role=alert]')!;
  expect(error.textContent).toBe(m.library_vndb_file_read_error());
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(error.id);
  expect(preview).not.toHaveBeenCalled();

  await upload();
  expect(host().querySelector('[role=alert]')).toBeNull();
  expect(preview).toHaveBeenCalledTimes(1);
});

test('preview and pagination read only, then one exact edition and independently chosen status are confirmed', async () => {
  const coordinates: number[] = [];
  const review = mock(fixturePort().review);
  const apply = mock(fixturePort().apply);
  const port = fixturePort({
    preview: async (payload, visit) => {
      expect(payload.csv).toBe(csv);
      expect(visit.subject).toBe('reader');
      coordinates.push(payload.after ?? -1);
      if (coordinates.length === 2) return { kind: 'uncertain' };
      return fixturePort().preview(payload, visit);
    },
    review,
    apply,
  });
  await mount(port, session());
  await upload();
  expect(host().textContent).toContain('Quiet Orbit');
  expect(host().textContent).not.toContain('Private source text');
  expect(review).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
  const rows = [...host().querySelectorAll<HTMLElement>('li[aria-labelledby]')];
  expect(rows).toHaveLength(3);
  await click(m.library_goodreads_skip(), rows[1]);
  await chooseEdition(rows[2], editionThree);
  await click(m.library_goodreads_keep_existing(), rows[2]);
  expect(rows[1].textContent).toContain(m.library_goodreads_skipped());
  expect(rows[2].textContent).toContain(m.library_goodreads_retained());
  expect(review).not.toHaveBeenCalled();

  const editions = rows[0].querySelectorAll('input[type="radio"]');
  const options = [editionOne, editionTwo];
  expect([...editions].map((option) => option.getAttribute('aria-label'))).toEqual(
    options.map((id) => 'Quiet Orbit · ' + shortenIdentifier(id, options)),
  );
  await chooseEdition(rows[0], editionOne);
  await chooseSelect(selectTrigger(rows[0]), 'reading');
  await chooseEdition(rows[0], editionTwo);
  const details = rows[0].querySelector<HTMLAnchorElement>(`a[href*="${editionTwo}"]`)!;
  expect(details.getAttribute('href')).toContain(editionTwo);
  expect(details.target).toBe('_blank');
  const status = selectTrigger(rows[0]);
  expect(selectValue(status)).toBe('');
  await chooseSelect(status, 'reading');
  await click(m.library_goodreads_review_choice(), rows[0]);
  expect(review.mock.calls[0]?.[0]).toEqual({ rowToken: 'first-row', targetId: editionTwo, state: 'reading' });
  expect(apply).not.toHaveBeenCalled();
  const navigation = [...host().querySelectorAll<HTMLElement>('nav')].find(
    (nav) => nav.getAttribute('aria-label') === m.library_import_page_navigation(),
  )!;
  await click(m.prq_next(), navigation);
  expect(button(m.library_goodreads_reviewed(), rows[0]).disabled).toBe(true);
  await click(m.library_import_page_retry());
  expect(host().textContent).toContain(m.library_goodreads_duplicate());
  expect(button(m.library_anilist_continue_confirm()).disabled).toBe(false);
  await click(m.library_goodreads_original({ position: 1 }));
  const restored = host().querySelector<HTMLElement>('li[aria-labelledby]')!;
  expect(restored.querySelector<HTMLInputElement>('input:checked')?.value).toBe(editionTwo);
  expect(selectValue(selectTrigger(restored))).toBe('reading');
  expect(review).toHaveBeenCalledTimes(1);
  expect(coordinates).toEqual([-1, 2, 2, -1]);
  expect(apply).not.toHaveBeenCalled();

  await click(m.library_anilist_continue_confirm());
  expect(host().querySelector(`section:not([hidden]) a[href*="${editionTwo}"]`)).not.toBeNull();
  await click(m.library_goodreads_apply());
  expect(apply.mock.calls[0]?.[0]).toEqual({ rows: [{ reviewToken: 'selected-one' }] });
  expect(host().textContent).toContain(m.library_goodreads_applied());
  await click(m.library_anilist_return_review());
  const returned = host().querySelectorAll('li[aria-labelledby]');
  expect(returned[0]?.querySelector('a')?.href).toContain(editionTwo);
  expect(returned[2]?.querySelector('a')?.href).toContain(editionThree);
});

test('an uncertain confirmation freezes the original command until the same retry is acknowledged', async () => {
  const base = fixturePort();
  const status = mock<GoodreadsPort['status']>(async ({ targetId }) => ({
    kind: 'ok',
    value: { targetId, state: 'paused' },
  }));
  const preview = mock(base.preview);
  const apply = mock<GoodreadsPort['apply']>(async (body, visit) =>
    apply.mock.calls.length === 1 ? { kind: 'uncertain' } : base.apply(body, visit),
  );
  await mount(fixturePort({ apply, status, preview }), session());
  await upload();
  const row = host().querySelector<HTMLElement>('li[aria-labelledby]')!;
  await chooseEdition(row, editionTwo);
  await chooseSelect(selectTrigger(row), 'reading');
  await click(m.library_goodreads_review_choice(), row);
  await click(m.library_anilist_continue_confirm());
  await click(m.library_goodreads_apply());
  expect(host().textContent).toContain(m.library_goodreads_apply_uncertain());
  expect(host().querySelector('footer')).toBeNull();
  expect(() => button(m.library_anilist_return_review())).toThrow();
  expect(status).not.toHaveBeenCalled();
  await click(m.library_anilist_retry_command());
  expect(apply.mock.calls.map(([body]) => body)).toEqual([
    { rows: [{ reviewToken: 'selected-one' }] },
    { rows: [{ reviewToken: 'selected-one' }] },
  ]);
  expect(apply.mock.calls[0]?.[0]).toBe(apply.mock.calls[1]?.[0]);
  await awaitVisibleRead(() => host().textContent?.includes('paused') === true);
  expect(status.mock.calls.map(([body]) => body)).toEqual([{ targetId: editionTwo }]);
  expect(preview).toHaveBeenCalledTimes(1);
  expect(host().textContent).toContain(m.library_goodreads_applied());
});

test('replacing a credential retires private rows and ignores a late preview from the old account', async () => {
  let accept!: (value: Awaited<ReturnType<GoodreadsPort['preview']>>) => void;
  const preview = mock<GoodreadsPort['preview']>(
    () =>
      new Promise((resolve) => {
        accept = resolve;
      }),
  );
  const port = fixturePort({ preview });
  const first = session();
  await mount(port, first);
  await upload();
  await mount(port, session('second-reader'));
  await act(async () => accept({ kind: 'ok', value: firstPage }));
  expect(first.controller.signal.aborted).toBe(true);
  expect(host().textContent).not.toContain('Quiet Orbit');
  expect(button(m.library_goodreads_preview()).disabled).toBe(true);
});

test('two source rows cannot confirm the same exact edition together', async () => {
  const first = firstPage.rows[0]!;
  const other = { ...first, ordinal: 3, title: 'A different source title', rowToken: 'other-row' };
  const review = mock(fixturePort().review);
  const preview: GoodreadsPort['preview'] = async () => ({
    kind: 'ok',
    value: { after: -1, next: null, total: 2, rows: [first, other] },
  });
  await mount(fixturePort({ review, preview }), session());
  await upload();

  for (const row of host().querySelectorAll<HTMLElement>('li[aria-labelledby]')) {
    await chooseEdition(row, editionTwo);
    await chooseSelect(selectTrigger(row), 'reading');
    await click(m.library_goodreads_review_choice(), row);
  }
  expect(review).toHaveBeenCalledTimes(1);
  expect(host().textContent).toContain(m.library_goodreads_target_duplicate());
  await click(m.library_anilist_continue_confirm());
  const current = host().querySelector('section:not([hidden]) > h2')?.nextElementSibling?.nextElementSibling;
  expect(current?.querySelectorAll('li')).toHaveLength(1);
});

test('a conflict on retry observes the same page once and offers recovery on read failure', async () => {
  let calls = 0;
  const apply = mock<GoodreadsPort['apply']>(async () =>
    ++calls === 1 ? { kind: 'uncertain' } : { kind: 'refused', status: 409 },
  );
  const existing = firstPage.rows[0]!.candidates[1]!;
  const recovered = {
    ...firstPage,
    rows: firstPage.rows.map((row) =>
      row.ordinal === 0 ? { ...row, candidates: [{ ...existing, existingState: 'reading' }] } : row,
    ),
  };
  let reads = 0;
  const preview = mock<GoodreadsPort['preview']>(async () => {
    reads += 1;
    if (reads === 2) return { kind: 'uncertain' };
    return { kind: 'ok', value: reads === 1 ? firstPage : recovered };
  });
  await mount(fixturePort({ apply, preview }), session());
  await upload();
  const row = host().querySelector<HTMLElement>('li[aria-labelledby]')!;
  await chooseEdition(row, editionTwo);
  await chooseSelect(selectTrigger(row), 'reading');
  await click(m.library_goodreads_review_choice(), row);
  await click(m.library_anilist_continue_confirm());
  await click(m.library_goodreads_apply());
  await click(m.library_anilist_retry_command());
  await awaitVisibleRead(() => reads === 2);
  expect(() => button(m.library_anilist_retry_command())).toThrow();
  expect(host().textContent).toContain(m.library_goodreads_apply_conflict());
  expect(() => button(m.library_anilist_return_review())).toThrow();
  await click(m.library_goodreads_refresh());
  expect(preview.mock.calls.map(([body]) => body.after)).toEqual([-1, -1, -1]);
  const observed = host().querySelector<HTMLElement>('li[aria-labelledby]')!;
  await chooseEdition(observed, editionTwo);
  expect(observed.textContent).toContain(m.library_goodreads_existing({ state: 'Reading' }));
  expect(observed.querySelectorAll('[data-slot="select-trigger"]')).toHaveLength(0);
  expect(button(m.library_anilist_continue_confirm()).disabled).toBe(true);
  expect(apply).toHaveBeenCalledTimes(2);
});

test('the installed transport sends the private source only in the cancellable POST body', async () => {
  const operation = new AbortController();
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, options) => {
      const request = new Request(input, options);
      expect(request.url).toBe('https://kernel.test/v1/libraryImports/goodreads:preview');
      expect(request.method).toBe('POST');
      expect(request.headers.get('Authorization')).toBe('Bearer browser-reader');
      expect(await request.json()).toEqual({ csv, after: -1 });
      operation.abort();
      expect(request.signal.aborted).toBe(true);
      return Response.json(firstPage);
    }) as typeof fetch,
  });
  expect(
    await goodreadsNative(
      client,
      'Bearer browser-reader',
      { kind: 'preview', body: { csv, after: -1 } },
      operation.signal,
    ),
  ).toEqual({
    kind: 'ok',
    value: firstPage,
  });
});

test('an oversized source cannot reach the decoder or the private preview', async () => {
  const preview = mock(fixturePort().preview);
  const file = new window.File(['too big'], 'large.csv', { type: 'text/csv' });
  const read = mock(file.arrayBuffer.bind(file));
  Object.defineProperties(file, {
    size: { value: 2 * 1024 * 1024 + 1 },
    arrayBuffer: { value: read },
  });
  await mount(fixturePort({ preview }), session());
  await upload(file);
  expect(read).not.toHaveBeenCalled();
  expect(preview).not.toHaveBeenCalled();
  expect(host().querySelector('[role=alert]')?.textContent).toBe(m.library_goodreads_file_size());
  expect(host().querySelector('input[type=file]')?.getAttribute('aria-invalid')).toBe('true');
  await upload();
  expect(preview).toHaveBeenCalledTimes(1);
});

test('only a complete matching receipt settles a confirmation and a failed return keeps results readable', async () => {
  const base = fixturePort();
  let attempts = 0;
  let reads = 0;
  const apply = mock<GoodreadsPort['apply']>(async (body, visit) => {
    attempts++;
    if (attempts === 1) return { kind: 'ok', value: { rows: [] } };
    if (attempts === 2)
      return {
        kind: 'ok',
        value: {
          rows: [{ ordinal: 0, targetId: editionOne, state: 'reading', outcome: 'applied' }],
        },
      };
    return base.apply(body, visit);
  });
  await mount(
    fixturePort({
      apply,
      preview: async (body, visit) => (++reads === 2 ? { kind: 'uncertain' } : base.preview(body, visit)),
    }),
    session(),
  );
  await upload();
  const row = host().querySelector<HTMLElement>('li[aria-labelledby]')!;
  await chooseEdition(row, editionTwo);
  await chooseSelect(selectTrigger(row), 'reading');
  await click(m.library_goodreads_review_choice(), row);
  expect(host().textContent).toContain(m.rw_portability_reviewed({ count: 1 }));
  await click(m.library_anilist_continue_confirm());
  await click(m.library_goodreads_apply());
  for (let index = 0; index < 2; index++) {
    expect(host().textContent).toContain(m.library_goodreads_apply_uncertain());
    expect(host().textContent).not.toContain(m.library_goodreads_applied());
    expect(host().querySelector('footer')).toBeNull();
    await click(m.library_anilist_retry_command());
  }
  expect(apply.mock.calls.every(([command]) => command === apply.mock.calls[0]![0])).toBe(true);
  const summary = m.rw_portability_results({ applied: 1, total: 1 });
  expect(host().textContent).toContain(summary);
  await click(m.library_anilist_return_review());
  expect(host().textContent).toContain(summary);
  await click(m.library_import_page_retry());
  expect(host().textContent).not.toContain(summary);
  expect(button(m.library_anilist_continue_confirm()).disabled).toBe(true);
  expect(apply).toHaveBeenCalledTimes(3);
});

test('a refused private preview retires the file and the chooser for this visit', async () => {
  await mount(fixturePort({ preview: async () => ({ kind: 'refused', status: 403 }) }), session());
  await upload();
  expect(host().textContent).toContain(m.library_goodreads_unavailable());
  expect(host().querySelector('input[type=file]')).toBeNull();
  expect(host().querySelector('li[aria-labelledby]')).toBeNull();
});

test('source selection excludes the current provider and unadmitted destinations', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { ImportSourceChoices } = await import('../src/library/personal-list-import/sources');
  const admitted = { goodreads: true, anilist: false, vndb: false, mal: false, bangumi: false };
  const choices = (allowMal: boolean) =>
    renderToStaticMarkup(<ImportSourceChoices current="goodreads" admitted={{ ...admitted, mal: allowMal }} />);
  expect(choices(false)).toBe('');
  const html = choices(true);
  expect(html).toContain('/library/import-mal');
  expect(html).toContain('XML');
  expect(html).not.toContain('import-goodreads');
  expect(html).not.toContain('import-vndb');
  expect(html).not.toContain('import-anilist');
  expect(html).not.toContain('import-bangumi');
});

test('progress never revives a review or maps an ambiguous old source to a unique new row', async () => {
  const { progressFile, compareProgress } = await import('../src/library/personal-goodreads-import/progress-file');
  const repeated = csv + 'No Catalogue Edition,,,,\r\n';
  const evidence = firstPage.rows[0]!;
  const blob = progressFile(
    'reader',
    repeated,
    5,
    new Map<number, Decision>([
      [
        0,
        {
          ...evidence,
          kind: 'reviewed',
          edition: { label: 'Quiet Orbit' },
          targetId: editionTwo,
          stateId: 'reading',
          state: 'Reading',
          token: 'past-approval',
        },
      ],
      [1, { ordinal: 1, title: 'No Catalogue Edition', kind: 'skipped' }],
    ]),
    null,
  );
  const text = await blob.text();
  expect(text).not.toMatch(/past-approval|first-row|Private source text|rowToken|candidates/u);
  const file = new File([text], 'progress.json');
  const reordered = [csv.split('\r\n')[0], ...csv.split('\r\n').slice(1, -1).reverse()].join('\r\n');
  const compared = await compareProgress(file, 'reader', reordered, 4);
  expect(compared.items.map((item) => item.current)).toEqual([3, null]);
  expect(compared.mapped.get(3)?.action).toEqual({ kind: 'match', targetId: editionTwo, stateId: 'reading' });
  expect((await compareProgress(file, 'reader', reordered.replace(',read,', ',to-read,'), 4)).mapped.size).toBe(0);
  await expect(compareProgress(file, 'another-reader', csv, 4)).rejects.toThrow();
});
