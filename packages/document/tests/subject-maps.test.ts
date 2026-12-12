// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  checkDocument,
  documentPhotoAlts,
  documentVersion,
  isSubjectMap,
  mapDefinition,
  parseStoredDocument,
  previewUploads,
  replacePreviewUploads,
  serializeDocument,
  subjectExtension,
  type DocumentNode,
  type DocumentSnapshot,
  type SubjectMap,
} from '../src/index.ts';

const upload = '11111111-1111-4111-8111-111111111111';
const subjectId = '22222222-2222-4222-8222-222222222222';
const a = { x: 0, y: 10000 };
const b = { x: 10000, y: 0 };
const map: SubjectMap = {
  title: 'Night train',
  upload,
  layers: [{ key: 'night', label: 'After dark', color: '#274f80', icon: 'flag', spoiler: true }],
  markers: [
    { key: 'a', layer: 'night', shape: 'point', subjectId, points: [a] },
    { key: 'b', layer: 'night', shape: 'path', subjectId, points: [a, b] },
    { key: 'c', layer: 'night', shape: 'area', label: 'Port', points: [a, b, { x: 0, y: 0 }] },
  ],
};
function snapshot(payload: unknown, type = 'extensionBlock'): DocumentSnapshot {
  const node: DocumentNode = {
    type,
    attrs: { id: 'drawing', definition: mapDefinition, version: '1', payload, fallback: map.title },
  };
  return { version: documentVersion, profile: 'blocks', doc: { type: 'doc', content: [node] } };
}

test('one Post attachment survives canonical storage and can be removed independently of the marker index', () => {
  const stored = parseStoredDocument(serializeDocument(snapshot(map)))!;
  const block = stored.doc.content![0]!;
  expect(subjectExtension(block)).toEqual(map);
  expect([...documentPhotoAlts(stored.doc, false).keys()]).toEqual([upload]);
  const stripped = replacePreviewUploads(block, () => null);
  const { upload: _, ...layout } = map;
  expect(subjectExtension(stripped)).toEqual(layout);
  expect(previewUploads(stripped)).toEqual([]);
  expect(previewUploads(replacePreviewUploads(block, () => subjectId))).toEqual([subjectId]);
  expect(previewUploads(block)).toEqual([upload]);
});

test('document admission rejects broken references, unsafe extras and ambiguous positions', () => {
  const [point, path, area] = map.markers;
  for (const invalid of [
    { ...map, upload: 'https://example.org/image' },
    { ...map, layers: [...map.layers, ...map.layers] },
    { ...map, title: ' ' },
    { ...map, markers: [point, point] },
    ...[
      { ...point, layer: 'other' },
      { ...point, url: 'https://example.org' },
      { ...point, points: [a, b] },
      { ...point, points: [{ x: -1, y: 90 }] },
      { ...point, points: [{ x: 1.2, y: 3 }] },
      { ...path, points: [b, b] },
      { ...area, points: [a, b, { x: 5000, y: 5000 }] },
      { ...area, label: ' ' },
    ].map((marker) => ({ ...map, markers: [marker] })),
  ])
    expect(checkDocument(snapshot(invalid))).toBe(false);
});

test('map vertex budget covers the whole drawing', () => {
  const markers = Array.from({ length: 16 }, (_, i) => ({
    ...map.markers[1],
    key: String(i),
    points: Array.from({ length: 64 }, (_, x) => ({ x, y: i })),
  }));
  expect(isSubjectMap({ ...map, markers })).toBe(true);
  expect(isSubjectMap({ ...map, markers: [...markers, map.markers[0]] })).toBe(false);
});
