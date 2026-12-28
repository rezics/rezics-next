import { expect, test } from 'bun:test';
import { documentVersion, subjectExtension, type SubjectMap } from '@rezics/document';
import { prepareWriting } from '../local-writing-draft';
import { admitWriting, exportWriting } from '../portable-writing';
import { revisionDocumentImageIds } from '../exact-revision-media';
import {
  linkedMapView,
  mapChecks,
  markerGroups,
  markerHref,
  searchMarkers,
  toggleKey,
  visibleMarkers,
} from './map-reading';
import { mapInput, readInput } from './editor-input';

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

test('search matches a current Subject title, alias and note', () => {
  for (const term of ['STAtion', 'platform', 'ＭＩＲＡ']) {
    expect(searchMarkers(map.markers, term, () => 'Mira')).toEqual([map.markers[0]!]);
  }
  expect(searchMarkers(map.markers, 'Mira', () => undefined)).toEqual([]);
});

test('the selected station anchors a group until zoom separates its two entrances', () => {
  const [station] = visibleMarkers(map, new Set(['day']));
  const tram = { ...station!, key: 'tram', points: [{ x: 1020, y: 80 }] };
  const entrances = [station!, tram];
  expect(markerGroups(entrances, 'tram', 320, 200)).toEqual([[tram, station]]);
  expect(markerGroups(entrances, 'tram', 640, 400)).toEqual([[tram], [station]]);
});

test('links to overlapping pins use the exact revision and occurrence without revealing the layer', () => {
  const url = new URL(markerHref(source, 2, 'en'), 'https://example.test');
  expect(url.pathname).toBe('/en/posts/post/revisions/first');
  expect(url.hash).not.toContain('secret');
  expect(linkedMapView({ ...source, occurrenceId: 'other' }, map, url.hash)).toBeUndefined();
  expect(linkedMapView(source, map, markerHref(source, 3, 'en').slice(url.pathname.length))).toBeUndefined();
  const linked = linkedMapView(source, map, url.hash)!;
  expect(linked.selection).toBe('secret');
  const revealed = toggleKey(linked.layers, 'end');
  expect(linked.layers).toEqual(new Set(['day']));
  expect(revealed).toEqual(new Set(['day', 'end']));
  const privateNotes = new Map([['secret', 'missed train']]);
  for (const { layers, expected } of [
    { layers: linked.layers, expected: [] },
    { layers: revealed, expected: [map.markers[1]!] },
  ]) {
    const markers = visibleMarkers(map, layers);
    const { notes } = mapChecks(markers, new Set(), undefined, privateNotes);
    expect(notes.size).toBe(expected.length);
    for (const term of ['vault', 'missed train']) {
      expect(searchMarkers(markers, term, () => undefined, notes)).toEqual(expected);
    }
  }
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
