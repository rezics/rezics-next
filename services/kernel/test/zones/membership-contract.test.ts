import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { capture, costOf } from '../support/growth.ts';
import { membershipFixture, starter, type Collection } from './membership-fixture.ts';

let f: Awaited<ReturnType<typeof membershipFixture>>;
beforeAll(async () => {
  f = await membershipFixture();
});
afterAll(async () => {
  await f?.close();
});

test('Zone membership is the deduplicated saved-scope and mounted-Collection union intersected with current access', async () => {
  const a = await f.subject('Overlap');
  const b = await f.subject('Second book');
  const c = await f.subject('Collection-only game', 'schema:VideoGame');
  const scopeOnly = await f.subject('Saved-scope-only book');
  const outside = await f.subject('Outside every source', 'schema:VideoGame');
  const withheld = await f.subject('Withheld');
  const first = await f.collection();
  const second = await f.collection();
  for (const id of [a, a, c, withheld]) await f.add(first.id, id);
  for (const id of [a, b, c]) await f.add(second.id, id);
  await f.suppress(withheld);
  const z = await f.zone([first.id, second.id], ['book/all', 'book/before-2000']);
  const ids = await f.all(z.id);
  expect(ids).toContain(a);
  expect(ids).toContain(b);
  expect(ids).toContain(c);
  expect(ids).toContain(scopeOnly);
  expect(ids).not.toContain(outside);
  expect(ids).not.toContain(withheld);
  expect(ids.length).toBe(new Set(ids).size);
  // A fresh public read must not broaden subject rights through Zone ownership.
  expect((await f.request('POST', `/v1/zones/${z.id}:readPage`, { target: { subject: withheld } }, true)).status).toBe(
    404,
  );
});

test('private, deleted and withheld sources reveal no Zone data or counts', async () => {
  for (const mutation of ['private', 'deleted', 'withheld'] as const) {
    const source = await f.collection(`SECRET-MOUNT-${mutation}`);
    const ids = await Promise.all(Array.from({ length: 5 }, (_, i) => f.subject(`SECRET-SUBJECT-${mutation}-${i}`)));
    for (const id of ids) await f.add(source.id, id);
    await f.prepareSource(source.id);
    const z = await f.zone([source.id]);
    const issued = await f.page(z.id, null, 1);
    expect(issued.next).not.toBeNull();
    const observed = await f.json<{ collection: Collection }>(await f.request('GET', `/v1/collections/${source.id}`));
    let current = observed.collection;
    if (mutation === 'private') current = await f.visibility(current, 'private');
    if (mutation === 'deleted') {
      expect((await f.request('DELETE', `/v1/collections/${source.id}?revision=${current.revision}`)).status).toBe(204);
    }
    if (mutation === 'withheld') for (const id of ids) await f.suppress(id);
    if (mutation === 'withheld') {
      expect(await f.all(z.id, issued.next, 1)).toEqual([]);
    } else {
      const query = new URLSearchParams({ limit: '1', cursor: issued.next! });
      const stale = await f.json(await f.request('GET', `/v1/zones/${z.id}/subjects?${query}`, undefined, true), 409);
      expect(stale).toMatchObject({ code: 'stale_cursor' });
    }
    expect(await f.all(z.id, null, 1)).toEqual([]);
    const mounts = await f.json<{ collections: Collection[] }>(
      await f.request('GET', `/v1/zones/${z.id}/collections`, undefined, true),
    );
    if (mutation !== 'withheld') {
      expect(mounts.collections).toEqual([]);
      expect(JSON.stringify(mounts)).not.toContain(source.id);
      expect(JSON.stringify(mounts)).not.toContain(source.title);
      const metadata = await f.json(await f.request('GET', `/v1/zones/${z.id}`, undefined, true));
      expect(JSON.stringify(metadata)).not.toContain(source.id);
      expect(JSON.stringify(metadata)).not.toContain(source.title);
    }
    const shell = await f.json<Record<string, unknown>>(
      await f.request('POST', `/v1/zones/${z.id}:readPage`, { target: { route: '' } }, true),
    );
    expect(JSON.stringify(shell)).not.toContain('SECRET-SUBJECT');
    if (mutation !== 'withheld') expect(JSON.stringify(shell)).not.toContain(source.title);
    const absent = await f.request('POST', `/v1/zones/${z.id}:readPage`, { target: { subject: newId(0x6c41) } }, true);
    const hidden = await f.request('POST', `/v1/zones/${z.id}:readPage`, { target: { subject: ids[0]! } }, true);
    expect(hidden.status).toBe(404);
    expect(absent.status).toBe(404);
    const stable = async (response: Response) => {
      const { request_id: _request, ...problem } = (await response.json()) as Record<string, unknown>;
      return problem;
    };
    expect(await stable(hidden)).toEqual(await stable(absent));
    if (mutation === 'private') {
      await f.visibility(current, 'public');
      await f.prepareSource(source.id);
      expect(await f.all(z.id)).toEqual([...ids].sort());
    }
    if (mutation === 'withheld') {
      for (const id of ids)
        await f.json(await f.request('POST', `/v1/subjects/${id}:restore`, { reason: 'Reversed notice' }));
      expect(await f.all(z.id)).toEqual([...ids].sort());
    }
  }
});

test('a current Collection member opens its mounted Zone Subject page', async () => {
  const source = await f.collection();
  const member = await f.subject('Mounted Zone member');
  await f.add(source.id, member);
  await f.prepareSource(source.id);
  const z = await f.zone([source.id]);
  await f.expectSubjectPage(z.id, member);
});

test('Zone union traversal has bounded examined candidates and makes progress across empty filtered windows', async () => {
  const source = await f.collection();
  const z = await f.zone([source.id]);
  const hidden: string[] = [];
  for (let i = 0; i < 600; i++) {
    const id = await f.subject(`Filtered ${i}`);
    hidden.push(id);
    await f.add(source.id, id);
  }
  const tail = await f.subject('Visible tail');
  await f.add(source.id, tail);
  // Issue before revocation, then remove current subject eligibility for an entire candidate window.
  const issued = await f.page(z.id, null, 1);
  expect(issued.next).not.toBeNull();
  for (const id of [...hidden, tail]) await f.suppress(id);
  const measured = await capture(f.db, () => f.page(z.id, issued.next, 1));
  expect(measured.value.subjects).toEqual([]);
  expect(measured.value.next).not.toBeNull();
  // Shared rows includes rows removed by filters. Provider examined-key counters remain an adapter dependency.
  expect(costOf(measured.capture).rows).toBeLessThanOrEqual(32 * 256 * 32);
  expect(await f.all(z.id, measured.value.next, 1)).toEqual([]);
  await f.json(await f.request('POST', `/v1/subjects/${tail}:restore`, { reason: 'Restored within policy' }));
  expect(await f.all(z.id, null, 1)).toEqual([tail]);
}, 180_000);

test('Zone cursors bind viewer Zone and query and direct targets require membership', async () => {
  const source = await f.collection();
  for (let i = 0; i < 3; i++) await f.add(source.id, await f.subject());
  const a = await f.zone([source.id]);
  const b = await f.zone([]);
  const first = await f.page(a.id, null, 1);
  expect(first.next).not.toBeNull();
  const query = `limit=1&cursor=${encodeURIComponent(first.next!)}`;
  for (const [id, publicRead] of [
    [b.id, true],
    [a.id, false],
  ] as const) {
    const response = await f.request('GET', `/v1/zones/${id}/subjects?${query}`, undefined, publicRead);
    expect([400, 409]).toContain(response.status);
  }
  const outside = await f.subject('Outside scope');
  expect((await f.request('POST', `/v1/zones/${a.id}:readPage`, { target: { subject: outside } }, true)).status).toBe(
    404,
  );
});

test('unsupported saved scope is rejected at admission before enumeration', async () => {
  const result = await f.request('POST', '/v1/zones', {
    configuration: { ...starter, primaryLanguage: 'en', scope: ['unknown/unindexed'] },
    mounts: [],
    visibility: 'public',
  });
  expect(result.status).toBe(400);
  const problem = (await result.json()) as { code: string };
  expect(problem.code).toBe('invalid_request');
});

test('native built-in Collection membership uses Commerce common reader and hides private fact values', async () => {
  // First require the real Zone API: absent dynamic code must never mask its HTTP red.
  await f.zone([]);
  const id = await f.subject('Built-in member');
  await f.json(await f.request('POST', '/v1/platform/exposure/personal_library:open'));
  await f.json(await f.request('PUT', `/v1/libraryEntries/${id}`, { state: 'in_progress' }), 201);
  const list = await f.json<{ collections: Collection[] }>(
    await f.request('GET', `/v1/collections?curatorAccountId=${f.owner}`),
  );
  const dynamic = list.collections.filter((row) => row.membershipKind === 'dynamic');
  expect(
    dynamic.length,
    'Commerce dependency: createCollectionReads common built-in identity/members adapter',
  ).toBeGreaterThan(0);
  // A built-in is selected by actual owner membership, never by a curated stand-in or fabricated resource ID.
  let mounted = false;
  for (const candidate of dynamic) {
    const members = await f.json<{ members: { subjectId: string }[] }>(
      await f.request('GET', `/v1/collections/${candidate.id}/members`),
    );
    if (!members.members.some((row) => row.subjectId === id)) continue;
    const published = await f.visibility(candidate, 'public');
    const z = await f.zone([published.id]);
    expect(await f.all(z.id)).toContain(id);
    const before = await f.page(z.id);
    await f.json(
      await f.request('POST', '/v1/copies', { subjectId: id, status: 'owned', note: 'SECRET-PRIVATE-COPY-VALUE' }),
      201,
    );
    const after = await f.page(z.id);
    expect(after.subjects).toEqual(before.subjects);
    expect(JSON.stringify(after)).not.toContain('SECRET-PRIVATE-COPY-VALUE');
    expect(JSON.stringify(after)).not.toContain('in_progress');
    const publicSource = await f.json<{ collection: Collection }>(
      await f.request('GET', `/v1/collections/${candidate.id}`, undefined, true),
    );
    expect(publicSource.collection).not.toHaveProperty('memberCount');
    expect(JSON.stringify(publicSource)).not.toContain('SECRET-PRIVATE-COPY-VALUE');
    expect(JSON.stringify(publicSource)).not.toContain('in_progress');
    const mounts = await f.json(await f.request('GET', `/v1/zones/${z.id}/collections`, undefined, true));
    expect(JSON.stringify(mounts)).not.toContain('SECRET-PRIVATE-COPY-VALUE');
    expect(JSON.stringify(mounts)).not.toContain('in_progress');
    mounted = true;
    break;
  }
  expect(mounted, 'Commerce dependency: built-in unique subject membership').toBe(true);
});

test('private Zone metadata navigation and target reads are indistinguishable from unknown', async () => {
  const source = await f.collection('SECRET-ZONE-SOURCE');
  const z = await f.zone([source.id], [], 'private');
  const unknown = newId(0x6c41);
  for (const suffix of ['', '/subjects', '/collections', ':readPage']) {
    const method = suffix === ':readPage' ? 'POST' : 'GET';
    const body = method === 'POST' ? { target: { route: '' } } : undefined;
    const hidden = await f.request(method, `/v1/zones/${z.id}${suffix}`, body, true);
    const missing = await f.request(method, `/v1/zones/${unknown}${suffix}`, body, true);
    expect(hidden.status).toBe(404);
    expect(missing.status).toBe(404);
    const stable = async (response: Response) => {
      const { request_id: _request, ...problem } = (await response.json()) as Record<string, unknown>;
      return problem;
    };
    expect(await stable(hidden)).toEqual(await stable(missing));
  }
});

test('revoking a real private Collection read grant invalidates already issued Zone access', async () => {
  const source = await f.collection('PRIVATE-GRANTED-MOUNT', 'private');
  const z = await f.zone([source.id]);
  for (let n = 0; n < 4; n++) await f.add(source.id, await f.subject(`Granted ${n}`));
  const input = {
    resource: { route: routeOf(source.id)!, id: source.id },
    subject: { kind: 'account', id: f.viewer },
    actions: ['collection:read'],
    valid: '(,)',
  };
  await f.json(await f.request('POST', '/v1/grants', input), 201);
  await f.json(await f.request('GET', `/v1/collections/${source.id}`, undefined, 'viewer'));
  const first = await f.page(z.id, null, 1, 'viewer');
  expect(first.subjects).toHaveLength(1);
  expect(first.next).not.toBeNull();
  await f.json(await f.request('POST', '/v1/grants:revoke', input));
  expect((await f.request('GET', `/v1/collections/${source.id}`, undefined, 'viewer')).status).toBe(404);
  const continued = await f.request(
    'GET',
    `/v1/zones/${z.id}/subjects?limit=1&cursor=${encodeURIComponent(first.next!)}`,
    undefined,
    'viewer',
  );
  expect(continued.status).toBe(409);
  expect(((await continued.json()) as { code: string }).code).toBe('stale_cursor');
  const restarted = await f.page(z.id, null, 1, 'viewer');
  expect(restarted.subjects).toEqual([]);
  const metadata = await f.json<{ collections: Collection[] }>(
    await f.request('GET', `/v1/zones/${z.id}/collections`, undefined, 'viewer'),
  );
  expect(metadata.collections).toEqual([]);
  expect(JSON.stringify(metadata)).not.toContain(source.title);
});

test('a deleted mounted Collection can be restored within policy without retaining stale access', async () => {
  const source = await f.collection();
  const z = await f.zone([source.id]);
  const id = await f.subject('Restorable source subject');
  await f.add(source.id, id);
  const current = (await f.json<{ collection: Collection }>(await f.request('GET', `/v1/collections/${source.id}`)))
    .collection;
  expect((await f.request('DELETE', `/v1/collections/${source.id}?revision=${current.revision}`)).status).toBe(204);
  expect(await f.all(z.id)).toEqual([]);
  // Honest Commerce owner dependency: no raw state update stands in for its restoration command.
  await f.json(await f.request('POST', `/v1/collections/${source.id}:restore`, {}));
  expect(await f.all(z.id)).toEqual([id]);
});

test('Zone pages use canonical subject-ID order across source and occurrence orders', async () => {
  // Require the native route before expensive setup or any missing owner-adapter assertion.
  const left = await f.collection();
  const right = await f.collection();
  const z = await f.zone([right.id, left.id]);
  const ids: string[] = [];
  for (let n = 0; n < 25; n++) ids.push(await f.subject(`Canonical order ${n}`));
  ids.sort();
  // Both source order and ordinary curated occurrence order disagree with the common order.
  for (const id of [...ids].reverse()) await f.add(left.id, id);
  for (const id of [...ids.slice(12), ...ids.slice(0, 12)]) {
    await f.add(right.id, id);
    await f.add(right.id, id);
  }
  const emitted: string[] = [];
  const tokens = new Set<string>();
  let cursor: string | null = null;
  let exhausted = false;
  for (let step = 0; step < 1024; step++) {
    const page = await f.page(z.id, cursor, 3);
    for (const { id } of page.subjects) {
      const previous = emitted.at(-1);
      if (previous !== undefined) expect(id > previous).toBe(true);
      emitted.push(id);
    }
    if (page.next === null) {
      exhausted = true;
      break;
    }
    expect(page.next).not.toBe(cursor);
    expect(tokens.has(page.next)).toBe(false);
    tokens.add(page.next);
    cursor = page.next;
  }
  expect(exhausted).toBe(true);
  expect(emitted).toEqual(ids);
  // The Zone must not normalize stored occurrences, notes or order as a deduplication shortcut.
  const stored = await f.json<{ members: { subjectId: string; note: string }[] }>(
    await f.request('GET', `/v1/collections/${left.id}/members?limit=100`),
  );
  expect(stored.members.map((row) => row.subjectId)).toEqual([...ids].reverse());
  expect(stored.members.every((row) => row.note === 'PRIVATE-OCCURRENCE-NOTE')).toBe(true);
});

test('definitively filtered Zone prefixes advance without skipping a later eligible canonical group', async () => {
  const source = await f.collection();
  const z = await f.zone([source.id]);
  const ids: string[] = [];
  for (let n = 0; n < 300; n++) ids.push(await f.subject(`Settled denied prefix ${n}`));
  ids.sort();
  // Append the greatest canonical ID first: occurrence order cannot drive the union watermark.
  for (const id of [...ids].reverse()) await f.add(source.id, id);
  const tail = ids.at(-1)!;
  for (const id of ids.slice(0, -1)) await f.suppress(id);
  const emitted: string[] = [];
  let cursor: string | null = null;
  const tokens = new Set<string>();
  let exhausted = false;
  for (let step = 0; step < 1024; step++) {
    const page = await f.page(z.id, cursor, 1);
    emitted.push(...page.subjects.map((row) => row.id));
    if (page.next === null) {
      exhausted = true;
      break;
    }
    // Even an empty successful response must represent actual prefix/phase progress.
    expect(page.next).not.toBe(cursor);
    expect(tokens.has(page.next)).toBe(false);
    tokens.add(page.next);
    cursor = page.next;
  }
  expect(exhausted).toBe(true);
  expect(emitted).toEqual([tail]);
  await f.json(await f.request('POST', `/v1/zones/${z.id}:readPage`, { target: { subject: tail } }, true));
}, 180_000);
