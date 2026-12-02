import { expect, test } from 'bun:test';
import type { Release } from '@rezics/definitions';
import { projectSubjectGallery } from '../src/features/catalogue/subject-gallery/model';
import type { Stmt } from '../src/features/pages/shared';
import type { Subject } from '../src/subject/read-contract';

const image = 'rezics:galleryImage';
const video = 'rezics:galleryVideo';
const mediaId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const watch = 'https://www.youtube.com/watch?v=M7lc1UVf-VE';
const game = 'schema:VideoGame';
const definitions = {
  types: {
    [game]: { properties: [image, video] },
    'schema:Movie': { properties: [image, video] },
    'schema:SoftwareApplication': { properties: [image, video] },
    'schema:Book': { properties: ['schema:image'] },
  },
  properties: { [image]: { datatype: 'media' }, [video]: { datatype: 'url' } },
} as unknown as Pick<Release, 'types' | 'properties'>;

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
  references: [],
});
function subject(type: string, statements: Record<string, Stmt[]>) {
  return { type, statements } as unknown as Subject;
}
const reader = { spoilerLevel: 0, suitability: 'blur' } as const;
const screenshot = stmt('screenshot', image, 'media', mediaId, [
  snak('rezics:galleryImagePurpose', 'string', 'screenshot'),
  snak('schema:position', 'string', '2'),
]);
const trailer = stmt('trailer', video, 'url', watch, [
  snak('rezics:galleryVideoPurpose', 'string', 'trailer'),
  snak('schema:position', 'string', '1'),
  snak('rezics:galleryCaption', 'monolingualtext', { language: 'en', text: 'Observatory Signal trailer' }),
  snak('rezics:galleryCredit', 'string', 'Example credit'),
]);

test('admitted Game, Screen and Software profiles share the same explicit Gallery projection', () => {
  for (const type of [game, 'schema:Movie', 'schema:SoftwareApplication', 'schema:Book']) {
    const entries = projectSubjectGallery({
      subject: subject(type, {
        [image]: [screenshot],
        [video]: [trailer, stmt('duplicate', video, 'url', 'https://youtu.be/M7lc1UVf-VE?si=tracking')],
        'schema:image': [stmt('cover', 'schema:image', 'media', mediaId)],
      }),
      definitions,
      locale: 'en',
      reader,
    });
    if (type === 'schema:Book') expect(entries).toEqual([]);
    else
      expect(entries).toEqual([
        {
          id: 'trailer',
          kind: 'video',
          purpose: 'trailer',
          source: { provider: 'youtube', id: 'M7lc1UVf-VE' },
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
        stmt('bad-role', video, 'url', watch, [snak('rezics:galleryVideoPurpose', 'string', 'screenshot')]),
        stmt('credential-url', video, 'url', 'https://user:secret@example.test/video.mp4'),
        stmt('unsafe-scheme', video, 'url', 'javascript:alert(1)'),
      ],
    }),
    definitions,
    locale: 'en',
    reader,
  };
  expect(projectSubjectGallery(input)).toEqual([]);
  expect(projectSubjectGallery({ ...input, reader: { ...reader, spoilerLevel: 2 } }).map((entry) => entry.id)).toEqual([
    'trailer',
  ]);
  expect(projectSubjectGallery({ ...input, definitions: undefined })).toEqual([]);
});

test('an admitted HTTPS video from another provider remains available as an outbound action', () => {
  const href = 'https://vimeo.com/123456';
  expect(
    projectSubjectGallery({
      subject: subject(game, { [video]: [stmt('external', video, 'url', href)] }),
      definitions,
      locale: 'en',
      reader,
    }),
  ).toEqual([{ id: 'external', kind: 'video', source: { provider: 'external', href } }]);
});
