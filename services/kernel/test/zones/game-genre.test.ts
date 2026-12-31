import { expect, test } from 'bun:test';
import {
  planReads,
  platformRegistry,
  walkStructuralContent,
  type CompositionDocument,
  type ZoneConfiguration,
} from '@rezics/composition';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { statementRelationSlot } from '@rezics/definitions/contract';
import visualNovels from '../../../../packages/definitions/presentation/visual-novel/zone.json';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { coveredGameList } from '../../src/zones/game-scope.ts';
import { advanceZoneUnion, initialUnionPosition, revalidateZoneUnion } from '../../src/zones/union.ts';
import type { ZoneMembership } from '../../src/zones/membership.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

test('only an exact pinned disjunct can delegate a Game list, retaining the narrower publication cut', () => {
  const sources = { revision: '1', releaseDigest: bundledDigest, scopes: visualNovels.scope, mounts: [] };
  const type = { type: { in: ['wd:Q20631656'] } };
  const selected = { saved: 'visual-novel/releases' };
  const early = { saved: 'visual-novel/before-2000' };
  const list = { and: [type, selected] };
  expect(coveredGameList(sources, type, bundledRelease)).toEqual(selected);
  expect(coveredGameList({ ...sources, scopes: [early.saved] }, list, bundledRelease)).toEqual(early);
  expect(coveredGameList(sources, { and: [type, early] }, bundledRelease)).toEqual({ and: [type, early] });
  expect(coveredGameList({ ...sources, scopes: ['game/releases'] }, list, bundledRelease)).toEqual(list);
  expect(coveredGameList({ ...sources, scopes: ['game/releases'] }, type, bundledRelease)).toEqual(type);
  expect(coveredGameList({ ...sources, scopes: ['visual-novel/all'] }, list, bundledRelease)).toBeUndefined();
  expect(coveredGameList({ ...sources, mounts: [crypto.randomUUID()] }, list, bundledRelease)).toBeUndefined();
  expect(coveredGameList(sources, { and: [type, selected, early] }, bundledRelease)).toBeUndefined();
  const edited = { ...bundledRelease, filters: { ...bundledRelease.filters, [selected.saved]: { filter: type } } };
  expect(coveredGameList(sources, list, edited)).toBeUndefined();
});

test('a retained release window loses withdrawn membership on a fresh closing batch', async () => {
  const ids = ['a', 'b', 'c'];
  const observations: string[][] = [];
  const unexpected = async (): Promise<never> => {
    throw new Error('Individual lookups cannot settle a batch');
  };
  const membership: ZoneMembership = {
    basis: 'window',
    order: 'id',
    prefixAvailable: () => true,
    contains: unexpected,
    streams: [
      {
        basis: 'release',
        member: unexpected,
        async prefix() {
          return { rows: ids.map((id) => ({ id, key: [id] as const, source: 0 })), covered: ['c'], exhausted: true };
        },
        async observe(keys, closing) {
          observations.push([...keys]);
          return async (id) => ({ value: id === 'b' || (id === 'c' && !closing) });
        },
      },
    ],
  };
  const { position } = await advanceZoneUnion(membership, initialUnionPosition(membership.basis), 2, () => 256);
  expect(position.rows.map(({ id }) => id)).toEqual(['b', 'c']);
  expect(await revalidateZoneUnion(membership, position)).toBe(false);
  expect(position.rows.map(({ id }) => id)).toEqual(['b']);
  expect(observations).toEqual([ids, ['b', 'c']]);
});

test('the visual novel Zone follows a reviewed Game and its releases across sparse pages and reclassification', async () => {
  const fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    coldPublicationDeadline: Date.now() + 160_000,
  });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced', 'zone_sources']);
    const genre = await fixture.reviewedGameGenre();
    const game = await fixture.createSubject('schema:VideoGame', 'Branching story');
    const other = await fixture.createSubject('schema:VideoGame', 'Strategy game');
    const fact = discoveryStatement('schema:genre', genre);
    const adoption = await fixture.adopt(game, fact);
    const edition = async (name: string, target: string) => {
      const release = await fixture.createSubject('wd:Q20631656', name);
      const link = await fixture.adopt(release, discoveryStatement('schema:exampleOfWork', target));
      return { ...release, revision: link.revision };
    };
    const unrelated = await edition('A strategy release', other.id);
    const related = await edition('B branching release', game.id);
    await fixture.catchUp([{ ...game, revision: adoption.revision }, other, unrelated, related]);
    const configuration: ZoneConfiguration = { ...structuredClone(visualNovels), primaryLanguage: 'en' };
    const releases = configuration.pages.find(({ route }) => route === 'releases')!;
    const list = [...walkStructuralContent(platformRegistry, releases.document.content)].find(
      ({ props }) => props.id === 'releases',
    )!;
    list.props.limit = 1;
    await fixture.grant('editor', ['zone:create'], GLOBAL_CONTEXT);
    async function publish(configuration: ZoneConfiguration) {
      const created = await fixture.request(
        'editor',
        'POST',
        '/v1/zones',
        {
          configuration,
          mounts: [],
          visibility: 'private',
        },
        discoveryKey(),
      );
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const { id, revision } = created.body.zone as { id: string; revision: string };
      const url = '/v1/zones/' + id;
      const published = await fixture.request(
        'editor',
        'POST',
        url + ':publish',
        { visibility: 'public' },
        {
          ...discoveryKey(),
          'if-match': '"' + revision + '"',
        },
      );
      expect(published.status, JSON.stringify(published.body)).toBe(200);
      return url;
    }
    const url = await publish(configuration);
    const read = (target: { route: string } | { subject: string }, cursor?: string) =>
      fixture.request(
        'anonymous',
        'POST',
        url + ':readPage' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
        {
          target,
          languages: ['en'],
        },
      );
    async function page(route: string, cursor?: string) {
      const response = await read({ route }, cursor);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const plan = planReads(platformRegistry, response.body.document as CompositionDocument, { subject: null });
      const reads = response.body.reads as Record<
        string,
        { status: number; body: { subjects: { id: string }[]; next: string | null } }
      >;
      const slot = reads[plan.nodes[route || 'works']!]!;
      expect(slot.status).toBe(200);
      return slot.body;
    }
    expect((await page('')).subjects.map(({ id }) => id)).toEqual([game.id]);
    const first = await page('releases');
    expect(first.subjects).toEqual([]);
    expect(first.next).toEqual(expect.any(String));
    expect((await read({ route: '' }, first.next!)).status).toBe(400);
    const next = await page('releases', first.next!);
    expect(next.subjects.map(({ id }) => id)).toEqual([related.id]);
    expect(next.next).toBeNull();
    expect((await read({ subject: related.id })).status).toBe(200);
    expect((await read({ subject: unrelated.id })).status).toBe(404);
    expect((await read({ subject: other.id })).status).toBe(404);

    const early = await publish({ ...configuration, scope: ['visual-novel/before-2000'] });
    const direct = (subject: string) =>
      fixture.request('anonymous', 'POST', early + ':readPage', {
        target: { subject },
      });
    expect((await direct(related.id)).status).toBe(404);
    const year = (value: number) =>
      discoveryStatement('schema:datePublished', {
        time: '+' + value + '-00-00T00:00:00Z',
        precision: 9,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      });
    await fixture.adopt(related, year(1999));
    expect((await direct(related.id)).status).toBe(200);
    const later = await edition('C branching release', game.id);
    await fixture.adopt(later, year(2000));
    expect((await direct(later.id)).status).toBe(404);

    // Without waiting for another index pass, the direct predicate follows the corrected selection.
    const property = 'schema:genre';
    const withdrawn = await fixture.request(
      'acceptor',
      'POST',
      '/v1/subjects/' + game.id + ':adopt',
      {
        context: GLOBAL_CONTEXT,
        property,
        ...statementRelationSlot(property, bundledRelease.properties[property]?.relation, fact, (id) => id === genre),
        mode: 'replace',
        selection: [],
        expected_head: adoption.adoptionHead,
      },
      discoveryKey(),
    );
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    for (const subject of [game.id, related.id]) expect((await read({ subject })).status).toBe(404);
    expect((await fixture.read(game)).status).toBe(200);
  } finally {
    await fixture.close();
  }
}, 210_000);
