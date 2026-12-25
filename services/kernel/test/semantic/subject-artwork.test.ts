import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { artworkChoices, coverChoice, type ArtworkChoice } from '../../src/semantic/subject-artwork.ts';
import { createSharedSummaryCoverFixture } from './support/shared-summary-cover-fixture.ts';

function image(media: string, role?: string, rank: ArtworkChoice['statement']['rank'] = 'normal'): ArtworkChoice {
  return {
    id: media,
    property: 'schema:image',
    statement: {
      rank,
      value: { type: 'value', content: media },
      qualifiers: role ? [{ property: 'rezics:imageRole', value: { type: 'value', content: role } }] : [],
    },
  };
}

test('artwork keeps the cover separate, excludes spoilers and reserves space for each role', () => {
  const ordinary = image('ordinary');
  const spoiler = image('spoiler', 'cover', 'preferred');
  spoiler.statement.qualifiers!.push({
    property: 'rezics:spoilerLevel',
    value: { type: 'value', content: { amount: '+1', unit: '1' } },
  });
  const input = [
    spoiler,
    image('retired', 'cover', 'deprecated'),
    image('face', 'avatar', 'preferred'),
    ordinary,
    ...Array.from({ length: 10 }, (_, i) => image(String(i), 'gallery')),
    image('face', 'icon'),
    image('wide', 'banner'),
  ];
  expect(coverChoice(input)).toBe(ordinary);
  const choices = artworkChoices(bundledRelease, 'schema:Book', input);
  expect(choices.map(({ role }) => role)).toEqual([
    'avatar',
    'cover',
    'gallery',
    'icon',
    'banner',
    'gallery',
    'gallery',
  ]);
  expect(choices.map(({ media }) => media)).toEqual(['face', 'ordinary', '0', 'face', 'wide', '1', '2']);
  const late = image('lantern', 'gallery');
  late.id = 'last-statement';
  const long = [...input, late];
  const pinned = artworkChoices(bundledRelease, 'schema:Book', long, { statement: late.id });
  expect(pinned[0]?.media).toBe('lantern');
  expect(pinned.length).toBeLessThanOrEqual(7);
  expect(artworkChoices(bundledRelease, 'schema:Book', long, { media: 'lantern' }).map((item) => item.id)).toEqual([
    late.id,
  ]);
  expect(
    artworkChoices(bundledRelease, 'schema:Book', long, { statement: spoiler.id }).some(
      (item) => item.id === spoiler.id,
    ),
  ).toBeFalse();
  expect(artworkChoices(bundledRelease, 'schema:Book', long, { media: 'spoiler' })).toEqual([]);
  const intentional = image('new', 'cover');
  expect(coverChoice([...input, intentional])).toBe(intentional);
});

test('only selected Subject images can be reused in cited role proposals, and withdrawal removes all crops', async () => {
  const f = await createSharedSummaryCoverFixture();
  try {
    const record = await f.seedCover(undefined, 'rezics:CreativeAsset');
    const { id, media, candidate } = record;
    const part = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
    const statement = {
      ...part('schema:image', media),
      qualifiers: [
        part('rezics:imageRole', 'avatar'),
        part('rezics:imageFocusX', '20'),
        part('rezics:imageFocusY', '35'),
        part('rezics:imageZoom', '175'),
      ],
      references: [{ parts: [part('schema:url', 'https://catalogue.example.test/licensed')] }],
    };
    const uri = '/v1/subjects/previews?ids=' + id;
    const read = async () => {
      const response = await f.editorRequest(uri + ',' + id);
      expect(response.status).toBe(200);
      const { previews } = await response.json();
      expect(previews).toHaveLength(1);
      return previews[0];
    };
    expect((await f.editorRequest(uri + ',' + id + '&artworkStatement=' + candidate)).status).toBe(400);
    const path = '/v1/subjects/' + id + '/candidates';
    const other = await f.create('rezics:CreativeAsset');
    const gallery = { ...part('rezics:galleryImage', media), references: statement.references };
    expect((await f.editorRequest('/v1/subjects/' + other.id + '/candidates', { statement: gallery })).status).toBe(
      400,
    );
    expect((await f.editorRequest(path, { statement: gallery })).status).toBe(201);
    expect((await f.editorRequest('/v1/subjects/' + other.id + '/candidates', { statement })).status).toBe(400);
    const nested = { ...statement, references: [{ parts: [part('schema:image', media)] }] };
    expect((await f.editorRequest(path, { statement: nested })).status).toBe(400);
    const proposed = await f.editorRequest(path, { statement });
    expect(proposed.status).toBe(201);
    const avatar = (await proposed.json()).candidate;
    expect((await read()).artwork).toHaveLength(1);
    await f.select(id, 'schema:image', [
      { candidate, rank: 'normal' },
      { candidate: avatar, rank: 'preferred' },
    ]);
    const before = await read();
    expect(before.original).toBe(id);
    expect(before.summary.cover.media).toBe(media);
    expect(before.artwork).toEqual([
      { role: 'avatar', cover: { ...before.summary.cover, focalPoint: { x: 0.2, y: 0.35 } }, zoom: 175 },
      { role: 'cover', cover: before.summary.cover },
    ]);
    expect((await f.takeDown(record, 'cover')).status).toBe(200);
    const exact = await f.editorRequest(uri + '&artworkStatement=' + candidate);
    expect((await exact.json()).previews[0].artwork).toEqual([]);
    const after = await read();
    expect(after.summary.cover).toBeNull();
    expect(after.artwork).toEqual([]);
    expect((await f.editorRequest(path, { statement: gallery })).status).toBe(400);
    expect((await f.editorRequest(path, { statement })).status).toBe(400);
    expect((await f.editorRequest('/v1/subjects/previews?ids=' + Array(33).fill(id).join(','))).status).toBe(400);
  } finally {
    await f.close();
  }
}, 180_000);
