import { expect, test } from 'bun:test';
import { mapDefinition, type SubjectMap } from '@rezics/document';
import { atlasDefinition, atlasView } from '@rezics/document/atlas';
import { gallerySearch, newSearch, viewSearch, parseAtlasPost } from './address';
import { mapBlocks } from './source-model';

const postId = '0193f000-0000-7000-8000-000000000010';
const revisionId = '0193f000-0000-7000-8000-000000000012';
const origin = 'https://rezics.com';
const link = '/zh-Hant/posts/' + postId + '/revisions/' + revisionId;
test('invalid authorship, scope and historical parameters never silently choose public or current', () => {
  expect(newSearch({ postId })).toEqual({ invalid: '1' });
  expect(gallerySearch({ scope: 'realm' })).toEqual({ invalid: '1' });
  expect(gallerySearch({ scope: 'public', realmId: postId })).toEqual({ invalid: '1' });
  expect(gallerySearch({ realmId: postId })).toEqual({ realmId: postId, scope: 'realm' });
  for (const revision of ['0', '1.0', '02', '-4', 'what', ''])
    expect(viewSearch({ revision })).toEqual({ invalid: '1' });
  expect(atlasView(postId, viewSearch({ revision: '2', at: '0' }))).toEqual({ id: postId, revision: 2, at: 0 });
  const main = 'https://main.example.test';
  const worlds = 'https://worlds.example.test';
  const hash = '#map=first&marker=2';
  expect(parseAtlasPost(main + link + hash, worlds, main)).toEqual({ postId, revisionId, hash });
  expect(parseAtlasPost(main + link + '?historyReturn=private#translation', worlds, main)).toEqual({
    postId,
    revisionId,
  });
  for (const suffix of ['#marker=2', '#map=first', hash + '&marker=1', hash + '&map=second'])
    expect(parseAtlasPost(main + link + suffix, worlds, main)).toBeNull();
  expect(parseAtlasPost(main + link, worlds)).toBeNull();
  expect(parseAtlasPost('https://other.test' + link, origin)).toBeNull();
  expect(parseAtlasPost('/posts/' + postId, origin)).toBeNull();
});
test('a sheet resolves its own map and never copies an adjacent reference or a concealed branch', () => {
  const payload: SubjectMap = {
    title: 'A',
    layers: [{ key: 'station', label: 'Stations', color: '#aabbcc', icon: 'pin', spoiler: false }],
    markers: [{ key: 'm', layer: 'station', shape: 'point', label: 'Hall', points: [{ x: 44, y: 44 }] }],
  };
  const block = (id: string, definition = mapDefinition) => ({
    type: 'extensionBlock',
    attrs: { id, definition, version: '1', payload, fallback: 'A' },
  });
  const doc = {
    type: 'doc',
    content: [
      block('embedded', atlasDefinition),
      block('first'),
      { type: 'wrapper', attrs: { conceal: true }, content: [block('spoiler')] },
      block('second'),
    ],
  };
  const source = { postId, revisionId };
  expect(mapBlocks(doc, source).map((row) => row.source.occurrenceId)).toEqual(['first', 'second']);
  expect(mapBlocks(doc, source, 'second')).toEqual([{ source: { ...source, occurrenceId: 'second' }, map: payload }]);
  expect(mapBlocks(doc, source, 'spoiler')).toEqual([]);
  expect(mapBlocks(doc, source, 'missing')).toEqual([]);
});
