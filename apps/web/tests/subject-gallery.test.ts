import { expect, test } from 'bun:test';
import { bundledRelease as definitions } from '@rezics/definitions/bundled';
import { memberDelivery, watchChoices } from '../src/features/catalogue/subject-gallery/delivery';
import { projectSubjectGallery } from '../src/features/catalogue/subject-gallery/model';
import type { Stmt } from '../src/features/pages/shared';
import type { Subject } from '../src/subject/read-contract';

const image = 'rezics:galleryImage';
const video = 'rezics:galleryVideo';
const mediaId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const watch = 'https://www.youtube.com/watch?v=M7lc1UVf-VE';
const game = 'schema:VideoGame';
const id = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const artwork = 'rezics:galleryArtwork';
const related = { [id]: { type: 'rezics:VideoWork', labels: { en: 'Observatory Signal' } } };

const snak = (id: string, data_type: string, content: unknown) => ({
  property: { id, data_type },
  value: { type: 'value', content },
});
const stmt = (
  id: string,
  property: string,
  datatype: string,
  content: unknown,
  qualifiers: Stmt['qualifiers'] = [],
): Stmt => ({
  id,
  rank: 'normal',
  ...snak(property, datatype, content),
  qualifiers,
  references:
    property === 'rezics:watchUrl'
      ? [{ parts: [snak('schema:url', 'url', 'https://production.example/credits')] }]
      : [],
});
function subject(type: string, statements: Record<string, Stmt[]>) {
  return { type, statements } as unknown as Subject;
}
const reader = { spoilerLevel: 0, suitability: 'blur' } as const;
const screenshot = stmt('screenshot', image, 'media', mediaId, [
  snak('rezics:galleryImagePurpose', 'string', 'screenshot'),
  snak('schema:position', 'string', '2'),
]);
const trailer = stmt('trailer', video, 'wikibase-item', id, [
  snak('rezics:galleryVideoPurpose', 'string', 'trailer'),
  snak('schema:position', 'string', '1'),
  snak('rezics:galleryCaption', 'monolingualtext', { language: 'en', text: 'Observatory Signal trailer' }),
  snak('rezics:galleryCredit', 'string', 'Example credit'),
]);

test('every released gallery video holder shares the explicit projection while unrelated subjects stay empty', () => {
  const holders = Object.keys(definitions.types).filter((type) => definitions.types[type]?.properties.includes(video));
  for (const type of new Set([game, 'schema:Movie', 'schema:SoftwareApplication', 'schema:Book', ...holders])) {
    const entries = projectSubjectGallery({
      subject: subject(type, {
        [image]: [screenshot],
        [video]: [trailer],
        'schema:image': [stmt('cover', 'schema:image', 'media', mediaId)],
      }),
      definitions,
      related,
      locale: 'en',
      reader,
    });
    if (type === 'schema:Book') expect(entries).toMatchObject([]);
    else
      expect(entries).toMatchObject([
        {
          id: 'trailer',
          kind: 'work',
          medium: 'video',
          purpose: 'trailer',
          target: { id, type: 'rezics:VideoWork', label: 'Observatory Signal' },
          title: 'Observatory Signal trailer',
          credit: 'Example credit',
        },
        { id: 'screenshot', kind: 'image', purpose: 'screenshot', mediaId, statement: screenshot },
      ]);
  }
});

test('a restricted, deprecated, unbound or invalid entry contributes nothing to the selector', () => {
  const hidden = {
    ...trailer,
    qualifiers: [...trailer.qualifiers, snak('rezics:spoilerLevel', 'quantity', { amount: '2', unit: '1' })],
  };
  const invalidSpoiler = {
    ...screenshot,
    qualifiers: [...screenshot.qualifiers, snak('rezics:spoilerLevel', 'quantity', { amount: '2', unit: 'wrong' })],
  };
  const input = {
    subject: subject(game, {
      [image]: [invalidSpoiler, stmt('missing-media-id', image, 'media', 'invalid')],
      [video]: [
        hidden,
        { ...trailer, id: 'deprecated', rank: 'deprecated' },
        stmt('bad-role', video, 'wikibase-item', id, [snak('rezics:galleryVideoPurpose', 'string', 'screenshot')]),
        stmt('missing', video, 'wikibase-item', mediaId),
      ],
    }),
    definitions,
    related,
    locale: 'en',
    reader,
  };
  expect(projectSubjectGallery(input)).toEqual([]);
  expect(projectSubjectGallery({ ...input, reader: { ...reader, spoilerLevel: 2 } }).map((entry) => entry.id)).toEqual([
    'trailer',
  ]);
  expect(projectSubjectGallery({ ...input, definitions: undefined })).toEqual([]);
});

test('repeated membership keeps both statement positions and an independent artwork requires the right target', () => {
  const artworkEntry = stmt('art', artwork, 'wikibase-item', mediaId);
  const repeat = stmt('repeat', video, 'wikibase-item', id, [
    snak('schema:position', 'string', '2'),
    snak('wdt:P642', 'wikibase-item', id),
  ]);
  const input = {
    subject: subject(game, { [video]: [repeat, trailer], [artwork]: [artworkEntry] }),
    definitions,
    reader,
    locale: 'en',
  };
  expect(projectSubjectGallery({ ...input, related: {} })).toEqual([]);
  expect(
    projectSubjectGallery({ ...input, related: { ...related, [mediaId]: related[id]! } }).map((row) => row.id),
  ).toEqual(['trailer', 'repeat']);
  const result = projectSubjectGallery({
    ...input,
    related: { ...related, [mediaId]: { type: 'rezics:CreativeAsset', labels: { en: 'Artwork' } } },
  });
  expect(result.map((row) => row.id)).toEqual(['trailer', 'repeat', 'art']);
  expect(result[0]).toMatchObject({ placement: { target: id } });
  expect(result[1]).toMatchObject({ placement: { target: id, key: id } });
});

test('only a matching video and Context can supply cited watch statements', () => {
  const property = 'rezics:watchUrl';
  const url = 'https://vimeo.com/123456';
  const context = '00000000-0000-8000-8000-000000000000';
  const item = {
    ...subject('rezics:VideoWork', {
      'schema:url': [stmt('homepage', 'schema:url', 'url', 'https://official.example/')],
      [property]: [
        stmt('youtube', property, 'url', watch),
        stmt('same', property, 'url', 'https://youtu.be/M7lc1UVf-VE?tracking=1'),
        stmt('provider', property, 'url', url),
        { ...stmt('uncited', property, 'url', 'https://example.com/unverified'), references: [] },
        stmt('invalid', property, 'url', 'https://user:password@bad.example/v'),
        stmt('unsafe', property, 'url', 'javascript:alert(1)'),
      ],
    }),
    id,
    context,
  };
  const member = { id, type: 'rezics:VideoWork', context, spoilerLevel: 0 } as const;
  expect(watchChoices(item, 0)).toEqual([
    { statement: 'youtube', source: { provider: 'youtube', id: 'M7lc1UVf-VE' } },
    { statement: 'same', source: { provider: 'youtube', id: 'M7lc1UVf-VE' } },
    { statement: 'provider', source: { provider: 'external', href: url } },
  ]);
  expect(memberDelivery(item, { ...member, context: mediaId })).toBeNull();
  expect(memberDelivery(item, { ...member, id: mediaId })).toBeNull();
  expect(memberDelivery({ ...item, statements: {} }, member)).toEqual({ kind: 'video', choices: [] });
});

test('an explicitly featured demo keeps its own position alongside an earlier use of the same video', () => {
  const demo = {
    ...stmt('demo', video, 'wikibase-item', id, [
      snak('schema:position', 'string', '3'),
      snak('rezics:galleryVideoPurpose', 'string', 'demo'),
    ]),
    rank: 'preferred',
  };
  const entries = projectSubjectGallery({
    subject: subject('rezics:SoftwareRelease', { [video]: [demo, trailer] }),
    definitions,
    related,
    locale: 'en',
    reader,
  });
  expect(entries.map((entry) => entry.id)).toEqual(['trailer', 'demo']);
  expect(entries.find((entry) => entry.featured)).toMatchObject({ id: 'demo', purpose: 'demo' });
});
