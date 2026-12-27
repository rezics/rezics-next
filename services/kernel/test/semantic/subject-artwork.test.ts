import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { artworkChoices, coverChoices, type ArtworkChoice } from '../../src/semantic/subject-artwork.ts';
import { createSharedSummaryCoverFixture } from './support/shared-summary-cover-fixture.ts';

function image(media: string, role?: string, rank: ArtworkChoice['statement']['rank'] = 'normal'): ArtworkChoice {
  return {
    id: media,
    property: role === 'gallery' ? 'rezics:galleryImage' : 'schema:image',
    statement: {
      rank,
      value: { type: 'value', content: media },
      qualifiers:
        role && role !== 'gallery' ? [{ property: 'rezics:imageRole', value: { type: 'value', content: role } }] : [],
    },
  };
}

test('a long gallery cannot displace the adopted role crops or expose a spoiler', () => {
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
  expect(coverChoices(input)).toEqual([ordinary]);
  const choices = artworkChoices(bundledRelease, 'schema:VideoGame', input);
  expect(choices.map(({ media }) => media)).toEqual([
    'face',
    'face',
    'wide',
    'ordinary',
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
  ]);
  const late = image('lantern', 'gallery');
  late.id = 'last-statement';
  const long = [...input, late];
  const pinned = artworkChoices(bundledRelease, 'schema:VideoGame', long, { statement: late.id });
  expect(pinned.filter((item) => item.role === 'gallery').map((item) => item.media)).toEqual([
    'lantern',
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
  ]);
  expect(artworkChoices(bundledRelease, 'schema:VideoGame', long, { media: 'lantern' }).map((item) => item.id)).toEqual(
    [late.id],
  );
  expect(
    artworkChoices(bundledRelease, 'schema:VideoGame', long, { statement: spoiler.id }).some(
      (item) => item.id === spoiler.id,
    ),
  ).toBeFalse();
  expect(artworkChoices(bundledRelease, 'schema:VideoGame', long, { media: 'spoiler' })).toEqual([]);
  const intentional = image('new', 'cover');
  expect(coverChoices([...input, intentional])).toEqual([ordinary, intentional]);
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
        part('rezics:imageAspectRatio', '1:1'),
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
    const crop = async (ratio: string, x: string) => {
      const response = await f.editorRequest(path, {
        statement: {
          ...statement,
          qualifiers: [
            part('rezics:imageRole', 'cover'),
            part('rezics:imageAspectRatio', ratio),
            part('rezics:imageFocusX', x),
          ],
        },
      });
      expect(response.status).toBe(201);
      return (await response.json()).candidate;
    };
    const portrait = await crop('5:7', '28');
    const wide = await crop('16:9', '76');
    expect((await read()).artwork).toHaveLength(1);
    await f.select(id, 'schema:image', [
      { candidate, rank: 'normal' },
      { candidate: avatar, rank: 'preferred' },
      { candidate: wide, rank: 'normal' },
      { candidate: portrait, rank: 'normal' },
    ]);
    const before = await read();
    expect(before.original).toBe(id);
    expect(before.summary.cover.media).toBe(media);
    expect(before.summary.cover).toMatchObject({ statement: portrait, aspectRatio: 5 / 7, focalPoint: { x: 0.28 } });
    expect(before.artwork).toHaveLength(4);
    expect(before.artwork).toContainEqual(
      expect.objectContaining({
        role: 'avatar',
        cover: expect.objectContaining({
          statement: avatar,
          aspectRatio: 1,
          focalPoint: { x: 0.2, y: 0.35 },
          zoom: 175,
        }),
      }),
    );
    expect((await f.shared([id], [], undefined, 16 / 9)).get(id)?.cover).toMatchObject({
      media,
      statement: wide,
      aspectRatio: 16 / 9,
      focalPoint: { x: 0.76 },
    });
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
