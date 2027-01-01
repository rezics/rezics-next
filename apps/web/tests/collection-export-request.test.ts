import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import recordedSubject from '../src/kernel/recorded/subject.json';
import { loadEditableCollectionPage } from '../src/library/collections/reader/collection-load';
import type { SessionEnv } from '../src/session/client';
import { loadSubject } from '../src/subject/load-subject';
import {
  captureCollectionExport,
  CollectionExportAttempt,
  finishCollectionExport,
  validateCollectionExportCapture,
} from '../src/library/collections/reader/collection-export-request';

mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://rezics.com' } }));
const { loadCollectionExport } = await import('../src/library/collections/reader/collection-export-read');
const context = { origin: 'https://rezics.com', locale: 'en' } as const;
const request = new Request('https://rezics.com/collections/list');
const members = ['one', 'two'].map((id) => ({
  id,
  target: { family: 'subject', id: 'same-subject' },
  subjectId: 'same-subject',
  note: `Note ${id}`,
  addedAt: '',
  subject: { id: 'same-subject', label: 'Book', type: 'schema:Book' },
}));
function native(initial: unknown[] = members) {
  const calls: URL[] = [];
  const state = { denyAt: Infinity, next: null as string | null, revision: 1, members: initial };
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url);
      expect(url.searchParams.get('view')).toBe('FULL');
      if (calls.length >= state.denyAt) return Response.json({ code: 'not_found' }, { status: 404 });
      return Response.json(
        url.pathname.endsWith('/members')
          ? { members: state.members, next: state.next }
          : {
              collection: {
                id: 'list',
                ...curatedCollectionFields(),
                title: 'List',
                description: null,
                visibility: 'public',
                curatorAccountId: 'curator',
                curator: null,
                revision: state.revision,
                memberCount: members.length,
                createdAt: '',
                updatedAt: '',
              },
            },
      );
    },
  });
  const page = () => loadEditableCollectionPage(client, request, {}, { id: 'list' }, 'anonymous');
  return { client, state, calls, page };
}

test('the delivered file bounds its name and escapes literal markup without changing curator notes', async () => {
  const source = native();
  source.state.members = members.map((row) => ({ ...row, note: '</script> 和 <标题>' }));
  const page = { ...(await source.page()), id: '../<script>\\'.repeat(100) };
  const capture = captureCollectionExport(page)!;
  const result = await finishCollectionExport(capture, context, async () => page);
  if (result.state !== 'complete') throw new Error('Expected complete export');
  expect(result.file.filename).toMatch(/^collection-[a-zA-Z0-9_-]{1,80}\.jsonld$/);
  expect(result.file.mediaType).toBe('application/ld+json');
  expect(result.file.text).not.toContain('<');
  expect(JSON.parse(result.file.text).itemListElement[0].description).toBe('</script> 和 <标题>');
  expect(
    await finishCollectionExport(capture, { ...context, origin: 'https://rezics.com/path' }, async () => page),
  ).toEqual({ state: 'unavailable' });
});

test('native completion revalidates FULL reads and retains occurrence notes, duplicates and order', async () => {
  const source = native();
  const capture = captureCollectionExport(await source.page())!;
  const result = await loadCollectionExport(source.client, request, {}, capture, context);
  expect(result.state).toBe('complete');
  if (result.state !== 'complete') throw new Error('Expected complete export');
  const file = JSON.parse(result.file.text);
  expect(
    file.itemListElement.map((item: { identifier: string; description: string }) => [
      item.identifier,
      item.description,
    ]),
  ).toEqual([
    ['one', 'Note one'],
    ['two', 'Note two'],
  ]);
  expect(file.itemListElement[0].url).toBe(file.itemListElement[1].url);
  expect(source.calls).toHaveLength(6); // displayed read, capture read, terminal read; each header + members
  expect(
    source.calls
      .filter((url) => url.pathname.endsWith('/members'))
      .every((url) => url.searchParams.get('limit') === '100'),
  ).toBe(true);
});

test('export follows the current Post route for each occurrence and refuses a withdrawn reply', async () => {
  const target = { family: 'post', id: '01a17a3b-09b4-77c2-ab59-12340efeb733' };
  const threadId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b2';
  const replies = members.map(({ id, note, addedAt }) => ({
    id,
    note,
    addedAt,
    target,
    subjectId: null,
    resource: { ...target, threadId, title: 'Discussion' },
  }));
  const source = native([members[0], ...replies.map((item) => ({ ...item, id: 'reply-' + item.id }))]);
  const capture = captureCollectionExport(await source.page())!;
  const result = await loadCollectionExport(source.client, request, {}, capture, context);
  if (result.state !== 'complete') throw new Error('Expected a mixed export');
  const items = JSON.parse(result.file.text).itemListElement;
  const url = `https://rezics.com/en/threads/${threadId}?post=${target.id}#post-${target.id}`;
  expect(items.slice(1)).toMatchObject([
    { identifier: 'reply-one', description: 'Note one', url },
    { identifier: 'reply-two', description: 'Note two', url },
  ]);
  source.state.members = [members[0]];
  expect(await loadCollectionExport(source.client, request, {}, capture, context)).toEqual({ state: 'changed' });
});

test('Markdown checklist uses terminal public Edition links in occurrence order with literal titles', async () => {
  const source = native();
  const first = {
    ...members[0]!,
    target: { family: 'subject', id: 'edition-first' },
    subjectId: 'edition-first',
    subject: { id: 'edition-first', label: 'Ed. [2] *hard*\nNext', type: 'schema:Book' },
  };
  source.state.members = [
    first,
    {
      ...members[1]!,
      target: { family: 'subject', id: 'edition-other' },
      subjectId: 'edition-other',
      subject: { id: 'edition-other', label: 'Other', type: 'schema:Book' },
    },
    { ...first, id: 'repeat' },
  ];
  const page = await source.page();
  const capture = captureCollectionExport(page)!;
  const result = await loadCollectionExport(source.client, request, {}, capture, context, 'markdown');
  expect(result).toEqual({
    state: 'complete',
    file: {
      filename: 'collection-list.md',
      mediaType: 'text/markdown',
      text: [
        String.raw`- [ ] [Ed\. \[2\] \*hard\* Next](<https://rezics.com/en/subjects/edition-first/ed-2-hard-next>)`,
        '- [ ] [Other](<https://rezics.com/en/subjects/edition-other/other>)',
        String.raw`- [ ] [Ed\. \[2\] \*hard\* Next](<https://rezics.com/en/subjects/edition-first/ed-2-hard-next>)`,
      ].join('\n'),
    },
  });
  expect(source.calls).toHaveLength(6);

  const read = mock(async () => page);
  const sessionCapture = {
    ...capture,
    provenance: { ...capture.provenance, mode: 'session' as const, viewerId: 'viewer' },
  };
  expect(await finishCollectionExport(sessionCapture, context, read, 'markdown')).toEqual({ state: 'unavailable' });
  expect(read).not.toHaveBeenCalled();

  for (const format of ['item-list', 'markdown'] as const) {
    let reads = 0;
    const terminalUnlisted = async () => (++reads === 1 ? page : { ...page, publicExport: false });
    expect(await finishCollectionExport(capture, context, terminalUnlisted, format)).toEqual({
      state: 'unavailable',
    });
    expect(reads).toBe(2);
  }
});

test('saved public ItemList and Markdown Edition links recover the current localized Overview after a rename', async () => {
  const source = native();
  const id = '0193c000-0000-7000-8000-000000000001';
  const locale = 'fr';
  const subject = { id, label: 'Reviews', type: 'bf:Instance' };
  source.state.members = members.map((member) => ({
    ...member,
    target: { family: 'subject', id },
    subjectId: id,
    subject,
  }));
  const capture = captureCollectionExport(await source.page())!;
  const exportContext = { ...context, locale } as const;
  const itemList = await loadCollectionExport(source.client, request, {}, capture, exportContext);
  const markdown = await loadCollectionExport(source.client, request, {}, capture, exportContext, 'markdown');
  if (itemList.state !== 'complete' || markdown.state !== 'complete') throw new Error('Expected both saved exports');

  const savedHref = `${context.origin}/${locale}/subjects/${id}`;
  const items = JSON.parse(itemList.file.text).itemListElement;
  const lines = markdown.file.text.split('\n');
  expect(items).toEqual([
    { '@type': 'ListItem', identifier: 'one', position: 1, name: 'Reviews', description: 'Note one', url: savedHref },
    { '@type': 'ListItem', identifier: 'two', position: 2, name: 'Reviews', description: 'Note two', url: savedHref },
  ]);
  expect(lines).toEqual([`- [ ] [Reviews](<${savedHref}>)`, `- [ ] [Reviews](<${savedHref}>)`]);

  // Follow the saved links through the same anonymous Subject read as the ID-only route.
  let withdrawn = false;
  const reader = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      expect(request.headers.get('authorization')).toBeNull();
      expect(new URL(request.url).pathname).toBe(`/v1/subjects/${id}`);
      if (withdrawn) return Response.json({ code: 'not_found' }, { status: 404 });
      return Response.json({
        ...recordedSubject,
        subject: {
          ...recordedSubject.subject,
          id,
          type: subject.type,
          labels: { en: 'Different English Title', fr: 'The City Reader, 2nd Edition' },
        },
        summary: { ...recordedSubject.summary, types: ['bf:Instance'] },
      });
    },
  });
  const links = [items[1].url as string, lines[1]!.match(/<([^>]+)>/)![1]!];
  for (const href of links) {
    const [, savedLocale, , savedId] = new URL(href).pathname.split('/');
    expect(savedLocale).toBe(locale);
    const result = await loadSubject(reader, savedId!, savedLocale as typeof locale);
    expect(result).toMatchObject({
      kind: 'subject',
      value: { id, href: `/${locale}/subjects/${id}/the-city-reader-2nd-edition` },
    });
  }
  withdrawn = true;
  for (const href of links) {
    const [, savedLocale, , savedId] = new URL(href).pathname.split('/');
    expect(await loadSubject(reader, savedId!, savedLocale as typeof locale)).toEqual({ kind: 'missing' });
  }
});

test('malformed and noncanonical captured addresses return unavailable before native reads', async () => {
  const source = native();
  const capture = captureCollectionExport(await source.page())!;
  source.calls.length = 0;

  const requests = [
    '{',
    JSON.stringify(['page', 'list', null, false]),
    `${JSON.stringify(['page', 'list', null, false, []])} `,
  ];
  for (const requestAddress of requests) {
    const validated = validateCollectionExportCapture({
      ...capture,
      provenance: { ...capture.provenance, request: requestAddress },
    });
    expect(await loadCollectionExport(source.client, request, {}, validated, context)).toEqual({
      state: 'unavailable',
    });
  }
  expect(source.calls).toHaveLength(0);
});

test('terminal native denial, changed population and revision never deliver a file; larger reads refuse', async () => {
  const source = native();
  const capture = captureCollectionExport(await source.page())!;
  source.state.denyAt = 5;
  expect(await loadCollectionExport(source.client, request, {}, capture, context)).toEqual({ state: 'unavailable' });
  source.state.denyAt = Infinity;
  source.state.members = [...members].reverse();
  expect(await loadCollectionExport(source.client, request, {}, capture, context)).toEqual({ state: 'changed' });
  source.state.members = members;
  source.state.revision++;
  expect(await loadCollectionExport(source.client, request, {}, capture, context)).toEqual({ state: 'changed' });
  source.state.next = 'later';
  expect(captureCollectionExport(await source.page())).toBeNull();
});

test('cancelled deliveries cannot finish and retry keeps its detached capture after source mutation', async () => {
  const source = native();
  const capture = captureCollectionExport(await source.page())!;
  const attempt = new CollectionExportAttempt(capture);
  let settle!: (value: Awaited<ReturnType<typeof finishCollectionExport>>) => void;
  const pending = attempt.run(
    async () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  attempt.cancel();
  settle({ state: 'complete', file: { filename: 'old', mediaType: 'application/ld+json', text: 'old' } });
  expect(await pending).toEqual({ state: 'cancelled' });
  capture.provenance.viewerId = 'replaced';
  const seen: unknown[] = [];
  expect(
    await attempt.run(async (retained) => {
      seen.push(retained);
      throw new Error('transport');
    }),
  ).toEqual({ state: 'unavailable' });
  await attempt.run(async (retained) => {
    seen.push(retained);
    return { state: 'unavailable' };
  });
  expect(seen[0]).toEqual(seen[1]);
  expect((seen[0] as typeof capture).provenance.viewerId).toBeNull();
});

test('curated filters and invalid captures refuse instead of falling back to an unfiltered population', async () => {
  const source = native();
  const page = await source.page();
  const capture = captureCollectionExport(page)!;
  expect(captureCollectionExport({ ...page, filter: { and: [] } })).toBeNull();
  expect(() => validateCollectionExportCapture({ ...capture, filter: { and: [] } })).toThrow();
  expect(() =>
    validateCollectionExportCapture({ ...capture, population: [capture.population[0], capture.population[0]] }),
  ).toThrow();
  expect(captureCollectionExport({ ...page, provenance: undefined })).toBeNull();
});

test('native logical zero exports empty without writes and refuses stale or invented identities', async () => {
  const source = native();
  const curated = await source.page();
  expect(captureCollectionExport({ ...curated, revision: 0 })).toBeNull();
  expect(() => validateCollectionExportCapture({ ...captureCollectionExport(curated), revision: 0 })).toThrow();
  const collection = {
    id: 'logical-everything',
    curatorAccountId: 'owner',
    membershipKind: 'dynamic',
    builtinKind: 'everything',
    builtin: { kind: 'everything' },
    revision: 0,
    title: null,
    description: null,
    visibility: 'private',
  };
  let status = 200;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const req = new Request(input, init);
      expect(req.headers.get('authorization')).toBe('Bearer owner-token');
      const path = new URL(req.url).pathname;
      if (path === '/v1/viewerActions') return Response.json({ resources: [] });
      expect(req.method).toBe('GET');
      if (path.endsWith('/members'))
        return Response.json(status === 200 ? { members: [], next: null } : {}, { status });
      if (path.includes('/follows/')) return Response.json({ follow: { state: 'unfollowed' } });
      return Response.json({ collection });
    },
  });
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'unused',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => ({
          status: 'active',
          subject: 'owner',
          accessToken: 'owner-token',
          csrfToken: null,
        }),
      }),
    },
  } as unknown as SessionEnv;
  const request = new Request('https://rezics.com/collections/logical-everything', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });
  const page = await loadEditableCollectionPage(client, request, env, { id: collection.id });
  const capture = captureCollectionExport(page);
  expect(capture).not.toBeNull();
  if (!capture) throw new Error('Expected logical export capture');
  expect(validateCollectionExportCapture(capture)).toEqual(capture);
  const result = await loadCollectionExport(client, request, env, capture, context);
  expect(result.state).toBe('complete');
  if (result.state !== 'complete') throw new Error('Expected empty export');
  expect(JSON.parse(result.file.text)).toMatchObject({ numberOfItems: 0, itemListElement: [] });
  const members = ['second', 'first'].map((id) => ({
    id: 'invented-occurrence',
    note: 'Invented note',
    subject: {
      id,
      label: id,
      type: 'schema:Book',
      types: ['schema:Book'],
      cover: null,
    },
  }));
  const populated = { ...page, members };
  const unique = captureCollectionExport(populated)!;
  const exported = await finishCollectionExport(unique, context, async () => populated);
  if (exported.state !== 'complete') throw new Error('Expected subject export');
  const items = JSON.parse(exported.file.text).itemListElement;
  expect(items.map((item: { url: string }) => item.url)).toEqual([
    'https://rezics.com/en/subjects/second/second',
    'https://rezics.com/en/subjects/first/first',
  ]);
  expect(items.every((item: object) => !('identifier' in item) && !('description' in item) && !('name' in item))).toBe(
    true,
  );
  expect(captureCollectionExport({ ...populated, members: [members[0]!, members[0]!] })).toBeNull();
  expect(captureCollectionExport({ ...page, provenance: { ...page.provenance!, viewerId: 'foreign' } })).toBeNull();
  expect(
    captureCollectionExport({ ...page, provenance: { ...page.provenance!, logicalBuiltin: undefined } }),
  ).toBeNull();
  collection.revision = 1;
  expect(await loadCollectionExport(client, request, env, capture, context)).toEqual({ state: 'changed' });
  status = 503;
  expect(await loadCollectionExport(client, request, env, capture, context)).toEqual({ state: 'changed' });
});

test('paged owner export withholds all bytes until 101 links, verification and the final first page agree', async () => {
  const { BuiltinPreparation } = await import('../src/library/collections/reader/collection-export-pages');
  const job = new BuiltinPreparation();
  const links = Array.from({ length: 101 }, (_, index) => ({
    id: String(index),
    url: 'https://rezics.com/subjects/' + index,
  }));
  const first = { state: 'page' as const, links: links.slice(0, 100), next: 'collect' };
  const last = { state: 'page' as const, links: links.slice(100), next: null };
  expect(job.accept(first)).toBe('more');
  job.pause();
  expect(job.cursor).toBe('collect');
  expect(() => job.file()).toThrow();
  expect(job.accept(last)).toBe('more');
  expect(job.accept({ ...first, next: 'verify' })).toBe('more');
  job.pause();
  expect(job.cursor).toBeNull();
  expect(job.accept({ ...first, next: 'new scan' })).toBe('more');
  expect(job.accept(last)).toBe('more');
  expect(() => job.file()).toThrow();
  expect(job.accept(first)).toBe('complete');
  const document = JSON.parse(await job.file().text());
  expect(document.numberOfItems).toBe(101);
  expect(document.itemListElement).toEqual(links.map(({ url }, i) => ({ '@type': 'ListItem', position: i + 1, url })));
});

test('later duplicate, changed terminal link and late first-page drift never expose a partial download', async () => {
  const { BuiltinPreparation } = await import('../src/library/collections/reader/collection-export-pages');
  const first = { state: 'page' as const, links: [{ id: 'one', url: 'https://rezics.com/one' }], next: 'next' };
  const last = { state: 'page' as const, links: [{ id: 'two', url: 'https://rezics.com/two' }], next: null };
  type Window = typeof first | typeof last;
  const scenarios: [Window[], Window][] = [
    [[first], { ...first, next: null }],
    [[first, last, first], { ...last, links: [{ id: 'two', url: 'https://rezics.com/changed' }] }],
    [[first, last, first, last], { ...last, next: 'next' }],
  ];
  for (const [windows, changed] of scenarios) {
    const job = new BuiltinPreparation();
    for (const page of windows) expect(job.accept(page)).toBe('more');
    expect(job.accept(changed)).toBe('changed');
    expect(() => job.file()).toThrow();
  }
});
