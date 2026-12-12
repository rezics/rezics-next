import { expect, test } from 'bun:test';
import { documentVersion, subjectExtension, type SubjectMap } from '@rezics/document';
import { prepareWriting } from '../local-writing-draft';
import { admitWriting, exportWriting } from '../portable-writing';
import { revisionDocumentImageIds } from '../exact-revision-media';
import {
  initialLayers,
  markerHref,
  markerTarget,
  progressKey,
  readProgress,
  searchMarkers,
  toggleKey,
  writeProgress,
} from './map-reading';
import { mapInput, readInput } from './model';

const subjectId = '11111111-1111-4111-8111-111111111111';
const upload = '22222222-2222-4222-8222-222222222222';
const source = { postId: 'post', revisionId: 'first', occurrenceId: 'scene & station' };
const map: SubjectMap = {
  title: 'Night Train',
  upload,
  layers: [
    { key: 'day', label: 'Locations', color: '#aabbcc', icon: 'pin', spoiler: false },
    { key: 'end', label: 'Ending', color: '#aabbcc', icon: 'flag', spoiler: true },
  ],
  markers: [
    {
      key: 'arrival',
      shape: 'point',
      label: 'Station',
      subjectId,
      points: [{ x: 20, y: 80 }],
      layer: 'day',
      note: 'Platform six',
    },
    { key: 'secret', shape: 'point', label: 'The hidden vault', points: [{ x: 20, y: 80 }], layer: 'end' },
  ],
};

test('search matches a current Subject title, alias and note only in the revealed layers', () => {
  const visible = initialLayers(map);
  const markers = map.markers.filter((marker) => visible.has(marker.layer));
  for (const term of ['STAtion', 'platform', 'ＭＩＲＡ']) {
    expect(searchMarkers(markers, term, () => 'Mira')).toEqual([map.markers[0]!]);
  }
  expect(searchMarkers(markers, 'Mira', () => undefined)).toEqual([]);
  expect(searchMarkers(markers, 'vault', () => undefined)).toEqual([]);
  expect(toggleKey(visible, 'end').has('end')).toBe(true);
  expect(visible.has('end')).toBe(false);
});

test('links to overlapping pins use the exact revision and occurrence without revealing the layer', () => {
  const url = new URL(markerHref(source, 2, 'en'), 'https://example.test');
  expect(url.pathname).toBe('/en/posts/post/revisions/first');
  expect(url.hash).not.toContain('secret');
  expect(markerTarget(source, map, url.hash)).toBe(map.markers[1]!);
  expect(markerTarget({ ...source, occurrenceId: 'other' }, map, url.hash)).toBeUndefined();
  expect(markerTarget(source, map, markerHref(source, 3, 'en').slice(url.pathname.length))).toBeUndefined();
  expect(initialLayers(map).has('end')).toBe(false);
});

test('progress cannot cross readers, revisions or map occurrences, and stores no authored text', () => {
  const key = progressKey(source, 'reader');
  expect(progressKey(source, 'other')).not.toBe(key);
  expect(progressKey({ ...source, revisionId: 'second' }, 'reader')).not.toBe(key);
  expect(progressKey({ ...source, occurrenceId: 'other' }, 'reader')).not.toBe(key);
  const visited = new Set(['secret']);
  expect(writeProgress(map, visited)).toBe('01');
  expect(readProgress(map, '01')).toEqual(visited);
  for (const value of ['1', '10x', '2a', null]) expect(readProgress(map, value).size).toBe(0);
});

test('a map survives draft repair without borrowing an attachment from another revision', () => {
  const { definition, version, fallback } = mapInput(map);
  const body = {
    version: documentVersion,
    profile: 'blocks' as const,
    doc: {
      type: 'doc',
      content: [{ type: 'extensionBlock', attrs: { id: 'map', definition, version, fallback, payload: map } }],
    },
  };
  const revision = { availability: 'available', body, mediaIds: [upload] };
  expect(revisionDocumentImageIds([revision])).toEqual([upload]);
  expect(revisionDocumentImageIds([{ ...revision, mediaIds: [subjectId] }])).toEqual([]);
  expect(revisionDocumentImageIds([{ ...revision, availability: 'removed' }])).toEqual([]);
  expect(readInput({ ...mapInput(map), inline: true })).toBeNull();
  const { upload: _, ...layout } = map;
  const local = prepareWriting('Title', body);
  const portable = exportWriting(body, 'json');
  expect(local.attachmentRepair).toBe(true);
  expect(portable.repairs.attachments).toBe(1);
  for (const snapshot of [local.body, admitWriting(portable.content, 'json').body]) {
    expect(subjectExtension(snapshot.doc.content![0]!)).toEqual(layout);
  }
});
