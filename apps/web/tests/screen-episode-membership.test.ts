import { expect, mock, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Release } from '@rezics/definitions';
import definitions from '../src/kernel/recorded/definitions-release.json';

mock.module('cloudflare:workers', () => ({ env: {} }));

const {
  episodeJourneyFromCreate,
  episodeMembershipAdmission,
  locateCreatedChild,
  markEpisodeLinked,
  membershipCreateStatement,
  screenSeriesId,
  seriesEpisodeEntry,
  seriesPartsHref,
} = await import('../src/features/catalogue/screen-episode-membership.ts');
type CreatedReader = import('../src/features/catalogue/create-subject').CreatedReader;

const release = definitions.release as Release;
const series = '00000000-0000-4000-8000-000000000301';
const episode = '00000000-0000-4000-8000-000000000302';
const ready: CreatedReader = { state: 'ready', href: `/en/subjects/${episode}/pilot` };

test('series context ignores unrelated route text and series and seasons accept episodes', () => {
  expect(screenSeriesId('not-a-uuid')).toBeUndefined();
  expect(screenSeriesId(series)).toBe(series);
  expect(seriesEpisodeEntry(release, 'schema:TVSeries')).toBe(true);
  expect(seriesEpisodeEntry(release, 'schema:TVSeason')).toBe(true);
  expect(seriesEpisodeEntry(release, 'schema:Movie')).toBe(false);
  expect(episodeMembershipAdmission(release, 'schema:TVSeries')).toEqual({
    property: 'schema:isPartOf',
    admitted: true,
    positionAdmitted: true,
    seriesAdmitted: true,
  });
});

test('seasons attach only to series and special episode positions survive creation', () => {
  const membership = { target: series, position: 'Special 0.5' };
  expect(membershipCreateStatement(release, 'schema:TVSeries', membership, 'schema:TVSeason')?.property.id).toBe(
    'schema:isPartOf',
  );
  expect(membershipCreateStatement(release, 'schema:TVSeason', membership, 'schema:TVSeason')).toBeUndefined();
  expect(membershipCreateStatement(release, 'schema:TVSeason', membership)?.qualifiers).toMatchObject([
    { value: { content: 'Special 0.5' } },
  ]);
});

test('episode positions require an admitted qualifier in the active release', () => {
  const withoutPosition = structuredClone(release);
  const membership = withoutPosition.properties['schema:isPartOf']!;
  membership.qualifiers = membership.qualifiers.filter((property) => property !== 'schema:position');
  expect(episodeMembershipAdmission(withoutPosition, 'schema:TVSeries').positionAdmitted).toBe(false);
  expect(episodeMembershipAdmission(bundledRelease, 'schema:TVSeries')).toEqual({
    property: 'schema:isPartOf',
    admitted: true,
    positionAdmitted: true,
    seriesAdmitted: true,
  });
  expect(
    membershipCreateStatement(withoutPosition, 'schema:TVSeries', { target: series, position: '2' })?.qualifiers,
  ).toEqual([]);
  expect(
    membershipCreateStatement(bundledRelease, 'schema:TVSeries', { target: series, position: '2' })?.qualifiers,
  ).toEqual([{ property: { id: 'schema:position' }, value: { type: 'value', content: '2' } }]);
});

test('confirmed admitted membership may enter create; omitted membership and unread stay unlinked', () => {
  expect(membershipCreateStatement(release, 'schema:TVSeries', undefined)).toBeUndefined();
  expect(
    membershipCreateStatement(release, 'schema:TVSeries', { target: 'not-a-uuid', position: '1' }),
  ).toBeUndefined();
  const included = membershipCreateStatement(release, 'schema:TVSeries', { target: series, position: 'S2.5' });
  expect(included).toMatchObject({
    property: { id: 'schema:isPartOf' },
    value: { type: 'value', content: series },
    qualifiers: [{ property: { id: 'schema:position' }, value: { type: 'value', content: 'S2.5' } }],
  });
  expect(
    episodeJourneyFromCreate(
      { ok: true, id: episode, reader: { state: 'unavailable' } },
      { target: series, position: '' },
      false,
    ),
  ).toEqual({ stage: 'unread', id: episode });
  expect(
    episodeJourneyFromCreate({ ok: true, id: episode, reader: ready }, { target: series, position: '' }, false),
  ).toEqual({ stage: 'unlinked', id: episode, reader: ready });
  expect(
    episodeJourneyFromCreate({ ok: true, id: episode, reader: ready }, { target: series, position: '' }, true),
  ).toEqual({
    stage: 'created',
    id: episode,
    reader: ready,
  });
  expect(markEpisodeLinked({ stage: 'unread', id: episode })).toEqual({ stage: 'unread', id: episode });
  expect(markEpisodeLinked({ stage: 'unlinked', id: episode, reader: ready })).toEqual({
    stage: 'linked',
    id: episode,
    reader: ready,
  });
});

test('return highlights a child on the current page and otherwise locates its identity', () => {
  expect(seriesPartsHref({ id: series, label: 'Night Watch' }, 'en', episode)).toBe(
    `/en/subjects/${series}/night-watch/work-parts?child=${episode}`,
  );
  const onPage = { holder: episode, statementId: 's1', summary: { id: episode }, related: {} } as never;
  const other = { holder: series, statementId: 's1', summary: { id: series }, related: {} } as never;
  expect(locateCreatedChild([onPage], episode)?.holder).toBe(episode);
  expect(locateCreatedChild([other], episode)).toBeUndefined();
});
