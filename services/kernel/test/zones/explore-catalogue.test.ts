import { expect, test } from 'bun:test';
import { planReads, platformRegistry } from '@rezics/composition';
import { bookAuthor, bookSparse, seriesVolumes } from '../../../../apps/web/src/kernel/fixtures/book-showcase.ts';
import { exploreZoneConfiguration } from '../../../../apps/web/src/zones/examples/explore.ts';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';

type BookHit = { id: string; type: string; labels: { en: string } };
type Target = { route: string } | { subject: string };

function status(response: HttpResponse, expected: number, step: string) {
  expect(response.status, `${step}: ${JSON.stringify(response.body)}`).toBe(expected);
  return response.body;
}

test('an admitted reader browses the private Explore book catalogue and opens only its member works', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  try {
    const configuration = exploreZoneConfiguration();
    expect(configuration.scope).toEqual(['book/all']);
    await fixture.grantAccount('alice', ['zone:create', 'gate:search', 'gate:search_advanced'], GLOBAL_CONTEXT);
    const created = await fixture.request(
      'alice',
      'POST',
      '/v1/zones',
      { configuration, mounts: [], visibility: 'private' },
      discoveryKey(),
    );
    const zone = status(created, 201, 'Create private Explore').zone as { id: string };
    const read = (target: Target, actor: 'alice' | 'bob' | 'anonymous' = 'alice', cursor?: string) =>
      fixture.request(
        actor,
        'POST',
        `/v1/zones/${zone.id}:readPage${cursor ? '?' + new URLSearchParams({ cursor }) : ''}`,
        { target, languages: ['en'] },
      );
    // The Zone owner can use static navigation before the source grant. Other viewers cannot discover the Zone.
    status(await read({ route: 'communities' }), 200, 'Read private navigation');
    expect(status(await read({ route: '' }), 403, 'Source gate is closed for Alice').code).toBe('platform_closed');
    for (const viewer of ['anonymous', 'bob'] as const)
      expect(status(await read({ route: '' }, viewer), 404, 'Conceal private Explore').code).toBe('not_found');
    await fixture.grantAccount('alice', ['gate:zone_sources'], GLOBAL_CONTEXT);

    // Import only existing catalogue titles. Every row below must carry its newly issued native Subject ID.
    const titles = [...seriesVolumes.map((work) => work.labels.en!), bookSparse.label];
    const records = new Map<string, string>();
    for (const title of titles) {
      const response = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type: 'schema:Book', labels: { en: title } },
        discoveryKey(),
      );
      const subject = status(response, 201, `Create ${title}`).subject as { id: string };
      records.set(subject.id, title);
    }
    const author = status(
      await fixture.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type: 'schema:Person', labels: { en: bookAuthor.label } },
        discoveryKey(),
      ),
      201,
      'Create a readable nonmember',
    ).subject as { id: string };
    status(await fixture.request('alice', 'GET', `/v1/subjects/${author.id}`), 200, 'Read author in the catalogue');

    // Wait for the independently served catalogue to disclose all five books in its actual name order.
    const catalogueDeadline = Date.now() + 90_000;
    let catalogue: BookHit[];
    for (;;) {
      const result = await fixture.request('alice', 'POST', '/v1/subjects:search', {
        filter: { type: { in: ['schema:Book'] } },
        sort: 'name',
        limit: 12,
        languages: ['en'],
      });
      if (result.status === 200) {
        catalogue = result.body.subjects as BookHit[];
        if (catalogue.length === titles.length && catalogue.every((hit) => records.get(hit.id) === hit.labels.en))
          break;
      } else {
        expect(result.status, JSON.stringify(result.body)).toBe(503);
        expect(['index_not_ready', 'semantic_not_ready']).toContain(String(result.body.code));
      }
      if (Date.now() >= catalogueDeadline)
        throw new Error(`Native catalogue did not disclose the seeded books: ${JSON.stringify(result.body)}`);
      await Bun.sleep(500);
    }
    expect(new Set(catalogue.map((hit) => hit.id))).toEqual(new Set(records.keys()));

    async function settle(target: Target) {
      const deadline = Date.now() + 45_000;
      const seen = new Set<string>();
      let cursor: string | undefined;
      for (;;) {
        const result = await read(target, 'alice', cursor);
        if (result.status !== 202 && result.status !== 503) return result;
        expect(result.headers.get('cache-control')).toBe('private, no-store');
        if (Date.now() >= deadline)
          throw new Error(
            `Explore did not finish ${JSON.stringify(target)}: HTTP ${result.status} ${JSON.stringify(result.body)}`,
          );
        if (result.status === 503) {
          expect(result.body.code).toBe('semantic_not_ready');
          expect(result.headers.get('retry-after')).toBe('1');
          await Bun.sleep(1000);
        } else {
          expect(Object.keys(result.body)).toEqual(['next']);
          const next = result.body.next;
          expect(typeof next).toBe('string');
          expect(seen.has(next as string)).toBe(false);
          expect(seen.size).toBeLessThan(32);
          seen.add(next as string);
          cursor = next as string;
        }
      }
    }

    for (const [route, limit] of [
      ['', 4],
      ['works', 12],
    ] as const) {
      const document = configuration.pages.find((page) => page.route === route)!.document;
      const key = planReads(platformRegistry, document, { subject: null }).nodes.books!;
      const page = status(await settle({ route }), 200, `Read Explore ${route || 'home'}`);
      expect(page.document).toEqual(document);
      expect(page.zone).toMatchObject({ id: zone.id, visibility: 'private' });
      const reads = page.reads as Record<string, { status: number; body: { subjects: BookHit[] } }>;
      expect(Object.keys(reads)).toEqual([key]);
      expect(reads[key]!.status).toBe(200);
      const rows = reads[key]!.body.subjects;
      expect(rows.map(({ id }) => id)).toEqual(catalogue.slice(0, limit).map(({ id }) => id));
      for (const row of rows) expect(row).toMatchObject({ type: 'schema:Book', labels: { en: records.get(row.id) } });
    }
    const work = catalogue[0]!;
    const detail = status(await settle({ subject: work.id }), 200, 'Open listed work inside Explore');
    expect(detail.subject).toBe(work.id);
    expect(detail.views).toContain('overview');
    expect(status(await settle({ subject: author.id }), 404, 'Exclude an unrelated, readable author').code).toBe(
      'not_found',
    );
    expect(status(await read({ route: 'works' }, 'anonymous'), 404, 'Keep private list concealed').code).toBe(
      'not_found',
    );
  } finally {
    await fixture.close();
  }
}, 360_000);
