import { expect, test } from 'bun:test';
import { documentVersion, type SubjectMap } from '@rezics/document';
import { atlasPath, parseAtlasLink, type AtlasDetail, type AtlasReference } from '@rezics/document/atlas';
import { revisionDocumentImageIds } from '../threads/exact-revision-media';
import { prepareWriting } from '../threads/local-writing-draft';
import { admitWriting, exportWriting } from '../threads/portable-writing';
import { atlasInput, readAtlasInput, readInput } from '../threads/subject-boards/editor-input';
import { atlasBlock } from './atlas-block';
import { makeReference, matchesRelease, openView, releaseQuery, toggleLayer } from './embed-model';

const id = '11111111-1111-4111-8111-111111111111';
const upload = '22222222-2222-4222-8222-222222222222';
const source = {
  postId: '33333333-3333-4333-8333-333333333333',
  revisionId: '44444444-4444-4444-8444-444444444444',
  occurrenceId: 'secret-drawing',
};
const atlas: AtlasDetail = {
  id,
  revision: 3,
  published: 3,
  latest: 4,
  version: 6,
  visibility: 'realm',
  retired: false,
  title: 'Members only',
  description: '',
  ownerId: id,
  realmId: id,
  subjectIds: [],
  source: null,
  updatedAt: '2026-11-01T00:00:00Z',
  editable: true,
  history: [],
  nextHistory: null,
  definition: {
    format: 1,
    start: -2,
    end: 10,
    initial: 1,
    calendar: 'Day',
    branches: ['rain', 'snow'],
    events: [],
    sheets: [
      { key: 'spring', branch: 'rain', source, title: 'Gardens', bindings: [] },
      { key: 'winter', branch: 'snow', source, title: 'Palace', bindings: [{ marker: 'hall', until: 0 }] },
    ],
  },
};
const map: SubjectMap = {
  title: 'Restricted title',
  upload,
  layers: [
    { key: 'rooms', label: 'Rooms', color: '#ffffff', icon: 'home', spoiler: false },
    { key: 'stairs', label: 'Stairs', color: '#ffffff', icon: 'flag', spoiler: false },
    { key: 'ending', label: 'Ending', color: '#ffffff', icon: 'star', spoiler: true },
  ],
  markers: [{ key: 'hall', layer: 'rooms', label: 'Grand Hall', shape: 'point', points: [{ x: 1, y: 2 }] }],
};
const view = {
  id,
  revision: 3,
  sheet: 'winter',
  at: 0,
  branch: 'snow',
  marker: 'hall',
  layers: ['rooms'],
  note: 'Meet here',
} satisfies AtlasReference;

test('a localized shared view keeps zero and pins the actual release, even for a draft editor', () => {
  const origin = 'https://example.test';
  const { revision, note, ...unversioned } = view;
  const pasted = parseAtlasLink(atlasPath('zh-Hant', unversioned), origin)!;
  expect(releaseQuery(pasted)).toEqual({ id, published: true });
  const draft = { ...openView(pasted), note: '  Meet here  ' };
  expect(makeReference(atlas, draft, false, map)).toEqual(view);
  expect(makeReference(atlas, draft, true, map)).toEqual({ ...unversioned, note });
  expect(releaseQuery(view)).toEqual({ id, revision, published: true });
  expect(matchesRelease(pasted, { ...atlas, revision: 4 })).toBe(false);
  expect(matchesRelease(view, { ...atlas, published: 4 })).toBe(true);
  expect(matchesRelease(view, { ...atlas, revision: 4, published: 4 })).toBe(false);
  expect(matchesRelease(view, { ...atlas, retired: true })).toBe(false);
  expect(matchesRelease(view, { ...atlas, visibility: 'private', published: null })).toBe(false);
});

test('the starting sheet follows the branch, and changing layer selection drops the excluded marker', () => {
  const draft = { ...openView(view), sheet: '', layers: undefined };
  expect(makeReference(atlas, draft, false, map)?.sheet).toBe('winter');
  const changed = toggleLayer(draft, map, 'rooms');
  expect(changed.marker).toBe('');
  expect(changed.layers).toEqual(['stairs']);
  expect(toggleLayer(changed, map, 'rooms').layers).toBeUndefined();
  expect(makeReference(atlas, { ...draft, at: '1' }, false, map)).toBeNull();
  expect(makeReference(atlas, { ...draft, at: '-3' }, false, map)).toBeNull();
  expect(makeReference(atlas, { ...draft, layers: ['missing'] }, false, map)).toBeNull();
  expect(makeReference(atlas, { ...draft, sheet: 'spring' }, false, map)).toBeNull();
  expect(makeReference(atlas, draft, false, undefined)).toBeNull();
});

test('the Atlas block round trips through draft repair and portable JSON without carrying any drawing', () => {
  const payload = makeReference(atlas, openView(view), false, map)!;
  const input = atlasInput(payload);
  expect(readInput(input)).toBeNull();
  expect(readAtlasInput({ ...input, inline: true })).toBeNull();
  expect(readAtlasInput({ ...input, version: '2' })).toBeNull();
  expect(readAtlasInput({ ...input, payload: { ...payload, upload } })).toBeNull();
  const { definition, version, fallback } = input;
  const body = {
    version: documentVersion,
    profile: 'blocks' as const,
    doc: {
      type: 'doc',
      content: [{ type: 'extensionBlock', attrs: { id: 'block', definition, version, fallback, payload } }],
    },
  };
  const local = prepareWriting('My post', body);
  const exported = exportWriting(body, 'json');
  expect(local.attachmentRepair).toBe(false);
  expect(exported.repairs.components).toBe(0);
  for (const snapshot of [local.body, admitWriting(exported.content, 'json').body]) {
    expect(atlasBlock(snapshot.doc.content![0]!)).toEqual(view);
    expect(revisionDocumentImageIds([{ availability: 'available', body: snapshot, mediaIds: [upload] }])).toEqual([]);
    for (const secret of [atlas.title, source.postId, source.occurrenceId, map.title, upload, 'Grand Hall'])
      expect(JSON.stringify(snapshot)).not.toContain(secret);
  }
});
