import { expect, test } from 'bun:test';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { routeOf } from '../../src/route/route.ts';
import { publishBookOriginals } from './support/book-composition.ts';

test('Book Search enforces current per-reader resource denial', async () => {
  const started = Date.now();
  const { fixture, published, createSubject, waitForPublication, database } = await publishBookOriginals(
    started + 600_000,
    180_000,
    { searchWorker: 'owned-child' },
  );
  try {
    const deadline = Math.min(started + 600_000, Date.now() + 120_000);
    const title = 'Additional catalogue title';
    const label = `${title} — controlled discovery test case`;
    const extra = await createSubject('schema:Book', title);
    expect(await waitForPublication([extra.id], deadline)).toEqual(published);
    const search = (viewer: 'alice' | 'bob') =>
      fixture.request(viewer, 'POST', '/v1/subjects:search', {
        text: title,
        filter: { type: { in: ['schema:Book'] } },
        languages: ['en'],
      });
    async function ready(read: () => Promise<HttpResponse>) {
      for (;;) {
        const response = await read();
        if (
          response.status !== 503 ||
          !['index_not_ready', 'semantic_not_ready'].includes(String(response.body.code)) ||
          Date.now() >= deadline
        )
          return response;
        await Bun.sleep(250);
      }
    }
    const visible = (response: Awaited<ReturnType<typeof search>>) => {
      expect(response.status).toBe(200);
      expect(response.body.subjects).toEqual([expect.objectContaining({ id: extra.id, labels: { en: label } })]);
      expect(response.body.next).toBeNull();
    };
    for (const viewer of ['alice', 'bob'] as const) {
      const detail = await ready(() => fixture.read(extra, viewer));
      expect(detail.status).toBe(200);
      expect(detail.body.subject).toMatchObject({ id: extra.id, labels: { en: label } });
      visible(await ready(() => search(viewer)));
    }
    await database.admin.query(
      `INSERT INTO access.resource_denial
       (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
       VALUES ($1, $2, $3, '', 'subject:read', 'resource', '(,)'::tstzrange, $4)`,
      [routeOf(extra.id), extra.id, fixture.personas.alice.accountId, crypto.randomUUID()],
    );
    const deniedDetail = await ready(() => fixture.read(extra, 'alice'));
    expect(deniedDetail.status).toBe(404);
    expect(deniedDetail.body.code).toBe('not_found');
    const unaffectedDetail = await ready(() => fixture.read(extra, 'bob'));
    expect(unaffectedDetail.status).toBe(200);
    expect(unaffectedDetail.body.subject).toMatchObject({ id: extra.id, labels: { en: label } });
    const [deniedSearch, unaffectedSearch] = await Promise.all([
      ready(() => search('alice')),
      ready(() => search('bob')),
    ]);
    visible(unaffectedSearch);
    expect(deniedSearch.headers.get('cache-control')).toBe('private, no-store');
    expect(deniedSearch.status).toBe(200);
    expect(deniedSearch.body.subjects).toEqual([]);
    expect(deniedSearch.body.next).toBeNull();
  } finally {
    await fixture.close(Date.now() + 180_000);
  }
}, 780_000);
