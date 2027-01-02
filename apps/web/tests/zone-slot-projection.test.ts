import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { createFakeKernelFetch } from '../src/kernel/fake.ts';
import fixtures from '../src/kernel/fixtures.json';
import {
  composedZoneAlicePrivateFake,
  composedZoneCollectionFake,
  composedZoneEditorFake,
  composedZoneEmptyFake,
  composedZoneMembersFake,
  composedZonePrivateMountFake,
  composedZoneSparseFake,
  composedZoneWithheldFake,
} from '../src/kernel/fixtures/static-zones';
import { isolatePublicZonePage, receiveZonePage } from '../src/zones/receive';
import { emptyZoneWindow, projectZoneSlots, zoneTypeListTarget } from '../src/zones/slots';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { zoneTopicPage } = await import('../src/feeds/topic-read');
const { readZonePage } = await import('../src/zones/read-page');
const { ZoneComposedPage } = await import('../src/zones/zone-shell');

const zoneId = composedZoneMembersFake.zone.id;
const privateId = composedZonePrivateMountFake.zone.id;
const subjectId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e4';

test('routed Zone TypeList keeps native order, one canonical card and Zone continuation', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const outcome = await readZonePage(client as never, zoneId, { target: { route: '' }, languages: ['en'] });
  expect(outcome.kind).toBe('page');
  if (outcome.kind !== 'page') throw new Error('expected composed page');
  const received = receiveZonePage(outcome.page)!;
  const slots = projectZoneSlots(received, { locale: 'en', zoneId, target: { kind: 'route', route: '' } });
  const body = slots.reads.r0?.body as { subjects: { id: string }[]; next: string | null };
  expect(body.subjects.map((row) => row.id)).toEqual([subjectId]);
  expect(body.next).toBe('next_members-2');
  expect([...slots.readableLists]).toEqual(['books']);
  expect(slots.listHref('books')).toBeUndefined();
  expect(slots.listHref('books', body.next ?? undefined)).toBe(`/en/zones/${zoneId}?cursor=next_members-2`);
  expect(slots.memberHref({ id: subjectId, label: 'The Little Prince' })).toBe(
    `/en/zones/${zoneId}/subjects/${subjectId}`,
  );
  expect(zoneTypeListTarget(received)).toBeUndefined();

  const currentCursor = 'current_members-1';
  const html = renderToStaticMarkup(
    createElement(ZoneComposedPage, {
      page: received,
      visit: { locale: 'en', zoneId, target: { kind: 'route', route: '' }, cursor: currentCursor },
    }),
  );
  expect(html).not.toContain('data-slot="see-all"');
  const via = encodeURIComponent(`/en/zones/${zoneId}?cursor=${currentCursor}&focus=books.${subjectId}`);
  expect(html).toContain(`href="/en/zones/${zoneId}/subjects/${subjectId}?via=${via}"`);
  expect(html).toContain(`href="/en/zones/${zoneId}?cursor=next_members-2"`);
  expect(html).not.toContain('/search/list');
  expect(html.match(new RegExp(subjectId, 'g'))?.length).toBeGreaterThan(0);
});

test('a complete saved Zone feed follows only its current native list and never fills a sparse page from another source', () => {
  const zone = { id: zoneId, route: '', node: 'books' };
  const page = receiveZonePage(composedZoneMembersFake)!;
  const ready = zoneTopicPage(page, zone, undefined, 'en');
  expect(ready).toMatchObject({ state: 'ready', next: 'next_members-2' });
  if (ready.state === 'ready') expect(ready.books.map((row) => row.id)).toEqual([subjectId]);
  for (const source of [composedZoneSparseFake, composedZoneEmptyFake]) {
    const saved = { ...zone, id: source.zone.id };
    expect(zoneTopicPage(receiveZonePage(source)!, saved, undefined, 'en')).toMatchObject({
      state: 'ready',
      books: [],
      next: source.reads.r0.body.next,
    });
  }
  for (const changed of [{ node: 'retired' }, { group: 'shelves' }, { route: 'elsewhere' }, { id: privateId }])
    expect(zoneTopicPage(page, { ...zone, ...changed }, undefined, 'en').state).toBe('denied');
  expect(zoneTopicPage(page, zone, [], 'en').state).toBe('unavailable');
});

test('a failed Zone TypeList continuation retries the same routed window', () => {
  const page = receiveZonePage({
    ...composedZoneMembersFake,
    reads: { r0: { status: 503, body: { code: 'dependency_unavailable' } } },
  })!;
  const visit = { locale: 'en', zoneId, target: { kind: 'route' as const, route: '' }, cursor: 'current-window' };
  expect(projectZoneSlots(page, visit).readableLists.size).toBe(0);
  const html = renderToStaticMarkup(createElement(ZoneComposedPage, { page, visit }));
  expect(html).toContain('data-page-read-state="unavailable"');
  expect(html).toContain(`data-slot="retry" href="/en/zones/${zoneId}?cursor=current-window"`);
  expect(html).not.toContain('data-slot="see-all"');
  expect(html).not.toContain('data-slot="next-page"');
});

test('routed Zone TypeList honors withheld context and invalid targets without leaking fallback facts', () => {
  const fixture = composedZoneMembersFake;
  const row = {
    ...fixture.reads.r0.body.subjects[0]!,
    facts: { 'schema:datePublished': [{ kind: 'time', year: 1998 }] },
  };
  const render = (catalogueContext?: unknown) => {
    const subject = catalogueContext === undefined ? row : { ...row, catalogueContext };
    const page = receiveZonePage({
      ...fixture,
      reads: { r0: { status: 200, body: { subjects: [subject], next: null } } },
    })!;
    const feed = zoneTopicPage(page, { id: zoneId, route: '', node: 'books' }, undefined, 'en');
    if (feed.state !== 'ready') throw new Error('Expected the named Zone list');
    expect(!!feed.books[0]?.withheldTarget).toBe(catalogueContext !== undefined);
    return renderToStaticMarkup(
      createElement(ZoneComposedPage, {
        page,
        visit: { locale: 'en', zoneId, target: { kind: 'route', route: '' } },
      }),
    );
  };

  const omitted = render();
  expect(omitted).toContain('1998');
  expect(omitted).toContain(`href="/en/zones/${zoneId}/subjects/${subjectId}"`);

  const withheld = { version: 1, state: 'withheld', subject: subjectId, target: null, observation: 'revision-8' };
  for (const context of [withheld, { ...withheld, target: { id: zoneId } }]) {
    const html = render(context);
    expect(html).not.toContain(`/subjects/${subjectId}`);
    expect(html).not.toContain('1998');
  }
});

test('routed Zone Members keep the first native occurrence and continue on the Zone URL', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const outcome = await readZonePage(client as never, composedZoneCollectionFake.zone.id, {
    target: { route: '' },
    languages: ['en'],
  });
  expect(outcome.kind).toBe('page');
  if (outcome.kind !== 'page') throw new Error('expected collection page');
  const received = receiveZonePage(outcome.page)!;
  const slots = projectZoneSlots(received, {
    locale: 'en',
    zoneId: composedZoneCollectionFake.zone.id,
    target: { kind: 'route', route: '' },
  });
  const body = slots.reads.r0?.body as { members: { subjectId: string }[]; next: string | null };
  expect(body.members.map((row) => row.subjectId)).toEqual([subjectId]);
  expect(body.next).toBe('next_collection-2');
  expect([...slots.readableLists]).toEqual(['mounted']);
  expect(slots.listHref('mounted')).toBe(`/en/zones/${composedZoneCollectionFake.zone.id}`);
  expect(slots.listHref('mounted', body.next ?? undefined)).toBe(
    `/en/zones/${composedZoneCollectionFake.zone.id}?cursor=next_collection-2`,
  );
  expect(zoneTypeListTarget(received)).toBeUndefined();
});

test('anonymous SSR conceals a private Zone that a session reread can admit', async () => {
  const requests: string[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const actor = request.headers.get('authorization') ?? 'anonymous';
      requests.push(`${actor}:${new URL(request.url).pathname}`);
      return createFakeKernelFetch(fixtures)(request);
    }) as typeof fetch,
  });
  const anonymous = await readZonePage(client as never, privateId, { target: { route: '' } });
  expect(anonymous).toEqual({ kind: 'missing' });
  const bob = await readZonePage(
    client as never,
    privateId,
    { target: { route: '' } },
    { authorization: 'Bearer bob' },
  );
  expect(bob).toEqual({ kind: 'missing' });
  const owner = await readZonePage(
    client as never,
    privateId,
    { target: { route: '' } },
    { authorization: 'Bearer owner', session: true },
  );
  expect(owner.kind).toBe('page');
  if (owner.kind !== 'page') throw new Error('expected owner page');
  expect(isolatePublicZonePage(receiveZonePage(owner.page)!, false).zone.visibility).toBe('private');
  expect(requests).toEqual([
    `anonymous:/v1/zones/${privateId}:readPage`,
    `Bearer bob:/v1/zones/${privateId}:readPage`,
    `Bearer owner:/v1/zones/${privateId}:readPage`,
  ]);
});

test('sparse and empty Zone continuations stay on the Zone reader', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const sparse = await readZonePage(client as never, composedZoneSparseFake.zone.id, {
    target: { route: '' },
    languages: ['en'],
  });
  expect(sparse.kind).toBe('page');
  if (sparse.kind !== 'page') throw new Error('expected sparse page');
  const sparseSlots = projectZoneSlots(receiveZonePage(sparse.page)!, {
    locale: 'en',
    zoneId: composedZoneSparseFake.zone.id,
    target: { kind: 'route', route: '' },
  });
  const sparseBody = sparseSlots.reads.r0?.body as { subjects: unknown[]; next: string | null };
  expect(sparseBody.subjects).toEqual([]);
  expect(sparseBody.next).toBe('next_sparse-2');
  expect(emptyZoneWindow(sparseSlots)).toBe(sparseBody.next);
  const plan = { ...sparseSlots.plan, reads: { ...sparseSlots.plan.reads, r1: sparseSlots.plan.reads.r0! } };
  for (const r1 of [
    { status: 200, body: { subjects: [{ id: subjectId }], next: sparseBody.next } },
    { status: 200, body: { subjects: [], next: 'another-window' } },
    { status: 503, body: null },
  ]) {
    expect(emptyZoneWindow({ ...sparseSlots, plan, reads: { ...sparseSlots.reads, r1 } })).toBeNull();
  }
  expect(sparseSlots.listHref('books', sparseBody.next ?? undefined)).toBe(
    `/en/zones/${composedZoneSparseFake.zone.id}?cursor=next_sparse-2`,
  );

  const empty = await readZonePage(client as never, composedZoneEmptyFake.zone.id, { target: { route: '' } });
  expect(empty.kind).toBe('page');
  if (empty.kind !== 'page') throw new Error('expected empty page');
  const emptyHtml = renderToStaticMarkup(
    createElement(ZoneComposedPage, {
      page: receiveZonePage(empty.page)!,
      visit: { locale: 'en', zoneId: composedZoneEmptyFake.zone.id, target: { kind: 'route', route: '' } },
    }),
  );
  expect(emptyHtml).not.toContain('/search/list');
  expect(emptyHtml).not.toContain('cursor=');
});

test('anonymous isolation drops leaked owner mount facts', () => {
  const received = receiveZonePage(composedZoneMembersFake)!;
  const leaked = {
    ...received,
    reads: {
      ...received.reads,
      owner: { status: 200, body: { ownerId: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e12', mounts: [] } },
    },
  };
  expect(isolatePublicZonePage(leaked, false).reads.owner).toBeUndefined();
  expect(isolatePublicZonePage(leaked, true).reads.owner).toBeUndefined();
});

test('Alice admits a private mount that Bob, banned and anonymous readers cannot see', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const aliceId = composedZoneAlicePrivateFake.zone.id;
  expect(await readZonePage(client as never, aliceId, { target: { route: '' } })).toEqual({ kind: 'missing' });
  expect(
    await readZonePage(client as never, aliceId, { target: { route: '' } }, { authorization: 'Bearer bob' }),
  ).toEqual({ kind: 'missing' });
  expect(
    await readZonePage(client as never, aliceId, { target: { route: '' } }, { authorization: 'Bearer banned' }),
  ).toEqual({ kind: 'missing' });
  const alice = await readZonePage(
    client as never,
    aliceId,
    { target: { route: '' } },
    { authorization: 'Bearer alice', session: true },
  );
  expect(alice.kind).toBe('page');
  if (alice.kind !== 'page') throw new Error('expected Alice private page');
  expect(alice.page.zone.id).toBe(aliceId);
});

test('a suspended credential conceals the current Zone read', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  expect(
    await readZonePage(
      client as never,
      composedZoneMembersFake.zone.id,
      { target: { route: '' } },
      { authorization: 'Bearer suspended' },
    ),
  ).toEqual({ kind: 'missing' });
});

test('an editor and anonymous visitor share the public ordered Zone list', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const editorId = composedZoneEditorFake.zone.id;
  const anonymous = await readZonePage(client as never, editorId, { target: { route: '' } });
  const editor = await readZonePage(
    client as never,
    editorId,
    { target: { route: '' } },
    { authorization: 'Bearer editor', session: true },
  );
  expect(anonymous.kind).toBe('page');
  expect(editor.kind).toBe('page');
  if (anonymous.kind !== 'page' || editor.kind !== 'page') throw new Error('expected public editor list');
  const anonymousSlots = projectZoneSlots(receiveZonePage(anonymous.page)!, {
    locale: 'en',
    zoneId: editorId,
    target: { kind: 'route', route: '' },
  });
  const editorSlots = projectZoneSlots(receiveZonePage(editor.page)!, {
    locale: 'en',
    zoneId: editorId,
    target: { kind: 'route', route: '' },
  });
  expect((anonymousSlots.reads.r0?.body as { subjects: { id: string }[] }).subjects.map((row) => row.id)).toEqual(
    (editorSlots.reads.r0?.body as { subjects: { id: string }[] }).subjects.map((row) => row.id),
  );
});

test('withheld Zone members keep their locators and do not invent summaries', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const withheldId = composedZoneWithheldFake.zone.id;
  const outcome = await readZonePage(client as never, withheldId, { target: { route: '' } });
  expect(outcome.kind).toBe('page');
  if (outcome.kind !== 'page') throw new Error('expected withheld page');
  const slots = projectZoneSlots(receiveZonePage(outcome.page)!, {
    locale: 'en',
    zoneId: withheldId,
    target: { kind: 'route', route: '' },
  });
  const body = slots.reads.r0?.body as { subjects: { id: string; summary: unknown }[] };
  expect(body.subjects).toHaveLength(2);
  expect(body.subjects[1]?.summary).toBeNull();
  expect(body.subjects[0]?.summary).not.toBeNull();
});

test('a public Zone admits its member Subject and conceals a nonmember', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const admitted = await readZonePage(client as never, zoneId, { target: { subject: subjectId }, languages: ['en'] });
  expect(admitted.kind).toBe('page');
  if (admitted.kind !== 'page') throw new Error('expected admitted subject');
  const received = receiveZonePage(admitted.page)!;
  expect(received.subject).toBe(subjectId);
  expect(received.zone.id).toBe(zoneId);
  expect(received.views).toContain('overview');
  expect(
    await readZonePage(client as never, zoneId, {
      target: { subject: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e99' },
    }),
  ).toEqual({ kind: 'missing' });
  expect(
    await readZonePage(client as never, composedZoneSparseFake.zone.id, { target: { subject: subjectId } }),
  ).toEqual({ kind: 'missing' });
});

test('an unusable source-replacement cursor restarts the current Zone read', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: createFakeKernelFetch(fixtures) as typeof fetch,
  });
  const outcome = await readZonePage(client as never, zoneId, { target: { route: '' } }, { cursor: 'stale-source' });
  expect(outcome.kind).toBe('page');
  if (outcome.kind !== 'page') throw new Error('expected restart');
  expect(outcome.page.zone.id).toBe(zoneId);
});
