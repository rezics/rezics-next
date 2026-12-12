// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { checkDocument, documentVersion, previewUploads } from '../src/index.ts';
import {
  atlasDefinition,
  atlasPath,
  atlasTarget,
  isAtlasDefinition,
  isAtlasReference,
  isExploration,
  parseAtlasLink,
  type AtlasDefinition,
  type AtlasSheet,
} from '../src/atlas.ts';
const id = '0193f000-0000-7000-8000-000000000010';
const revisionId = '0193f000-0000-7000-8000-000000000011';
const source = { postId: id, revisionId, occurrenceId: 'map 1' };
const city: AtlasSheet = {
  key: 'city',
  title: 'Lantern Bay',
  source,
  bindings: [{ marker: 'pin', target: 'station', to: 'hall' }],
};
const station: AtlasSheet = {
  key: 'hall',
  title: 'Station',
  parent: 'city',
  source: { ...source, occurrenceId: 'interior' },
  bindings: [{ marker: 'exit', target: 'station', to: 'city' }],
};
const atlas: AtlasDefinition = {
  format: 1,
  calendar: 'Bay era',
  start: -42,
  initial: 0,
  end: 120,
  branches: ['Railway'],
  sheets: [city, station],
  events: [{ at: 40, key: 'opening', title: 'Opening', sheet: 'hall', branch: 'Railway' }],
};
test('two portals can form a round trip without turning the structural hierarchy into a loop', () => {
  expect(isAtlasDefinition(atlas)).toBe(true);
  expect(atlasTarget(city.key, 'pin', city.bindings[0])).toBe(atlasTarget(station.key, 'exit', station.bindings[0]));
  expect(atlasTarget(city.key, 'pin')).not.toBe(atlasTarget(station.key, 'pin'));
  expect(atlasTarget('a', 'b:c')).not.toBe(atlasTarget('a_b', 'c'));
  for (const bad of [
    { ...station, parent: 'hall' },
    { ...station, parent: 'ghost' },
    { ...station, bindings: [{ marker: 'exit', to: 'absent' }] },
    { ...station, bindings: [{ marker: 'a' }, { marker: 'a', target: 'b' }] },
    { ...station, from: 80, until: 50 },
    { ...station, source: { ...source, upload: id } },
    { ...station, role: 'manager' },
  ])
    expect(isAtlasDefinition({ ...atlas, sheets: [city, bad] })).toBe(false);
  expect(isAtlasDefinition({ ...atlas, branches: ['Unrelated'] })).toBe(false);
  expect(isAtlasDefinition({ ...atlas, end: 39 })).toBe(false);
  expect(
    isAtlasDefinition({
      ...atlas,
      sheets: [
        city,
        ...Array.from({ length: 8 }, (_, n) => ({
          ...station,
          key: n ? 's' + n : 'hall',
          parent: n > 1 ? 's' + (n - 1) : n ? 'hall' : 'city',
        })),
      ],
    }),
  ).toBe(false);
});
test('an undated event needs an accessible time even when its destination inherits a window', () => {
  const sheets = [{ ...city, from: 40 }, station];
  const event = { ...atlas.events[0]!, at: null, from: 20, until: 40 };
  expect(isAtlasDefinition({ ...atlas, sheets, events: [event] })).toBe(true);
  expect(isAtlasDefinition({ ...atlas, sheets, events: [{ ...event, until: 39 }] })).toBe(false);
  expect(isAtlasDefinition({ ...atlas, sheets, events: [{ ...event, at: 39 }] })).toBe(false);
});
test('an embed selects only a view and cannot borrow an attachment or carry private progress', () => {
  const view = {
    id,
    revision: 2,
    sheet: 'hall',
    at: -1,
    branch: 'Railway',
    marker: 'pin & 1',
    layers: ['station & platform'],
  };
  const block = {
    type: 'extensionBlock',
    attrs: { id: 'visit', definition: atlasDefinition, version: '1', fallback: 'Station', payload: view },
  };
  const snapshot = (node: unknown) => ({
    version: documentVersion,
    profile: 'blocks',
    doc: { type: 'doc', content: [node] },
  });
  expect(checkDocument(snapshot(block))).toBe(true);
  expect(previewUploads(block)).toEqual([]);
  for (const bad of [
    { visited: true },
    { revision: 0 },
    { upload: id },
    { playthroughId: id },
    { layers: ['a', 'a'] },
  ]) {
    const payload = { ...view, ...bad };
    expect(isAtlasReference(payload)).toBe(false);
    expect(checkDocument(snapshot({ ...block, attrs: { ...block.attrs, payload } }))).toBe(false);
  }
  const link = atlasPath('zh-Hant', { ...view, note: 'private note' });
  const origin = 'https://rezics.com';
  expect(parseAtlasLink(link, origin)).toEqual(view);
  for (const bad of [
    'https://example.com' + link,
    link + '&revision=1',
    link + '&account=' + id,
    link.replace('revision=2', 'revision=bad'),
  ])
    expect(parseAtlasLink(bad, origin)).toBeNull();
});
test('a player can keep a note on an unchecked item and start another run independently', () => {
  const row = {
    atlasId: id,
    id: 'default',
    label: '',
    gameVersion: '',
    mod: '',
    save: '',
    profile: '',
    targets: [{ target: 'station', visited: false, note: 'Look here' }],
  };
  const local = { ...row, atlasId: 'post:' + JSON.stringify([id, revisionId, source.occurrenceId]) };
  expect(isExploration({ runs: [row, { ...row, id: revisionId }, local] })).toBe(true);
  for (const runs of [
    [row, row],
    [{ ...row, targets: [...row.targets, ...row.targets] }],
    [{ ...row, owner: id }],
    [{ ...row, label: 'save\0slot' }],
    [{ ...local, atlasId: 'post:[]' }],
  ])
    expect(isExploration({ runs })).toBe(false);
});
