import { expect, test } from 'bun:test';
import type { SubjectMap } from '@rezics/document';
import { atlasPath, atlasTarget, parseAtlasLink, type AtlasDefinition, type AtlasSheet } from '@rezics/document/atlas';
import { markLocations, visibleLocation } from './exploration-locations';
import { mapChecks, searchMarkers } from '../threads/subject-boards/map-reading';
import { compareAtlasViews } from './studio-compare-model';
import { sheetChoices, sourcePath } from './source-model';
import {
  ascend,
  atlasIndex,
  disclosed,
  eventVisit,
  firstVisit,
  follow,
  mapView,
  passageClues,
  sharedDate,
  sharedPlace,
  sheetMap,
  viewReference,
  visitSheet,
  type ReadingContext,
} from './reader-model';

const id = '11111111-1111-4111-8111-111111111111';
const source = {
  postId: '22222222-2222-4222-8222-222222222222',
  revisionId: '33333333-3333-4333-8333-333333333333',
  occurrenceId: 'map',
};
const station: AtlasSheet = {
  key: 'station',
  title: 'Station',
  source,
  bindings: [
    { marker: 'stairs', to: 'platform', target: 'exit' },
    { marker: 'gate', target: 'exit', from: 0, until: 4, branch: 'Train' },
    { marker: 'vault', chapter: 3, choice: 'option:left', spoiler: true },
  ],
};
const platform: AtlasSheet = {
  key: 'platform',
  parent: 'station',
  title: 'Platform',
  floor: 'B1',
  source: { ...source, occurrenceId: 'lower' },
  bindings: [{ marker: 'lift', to: 'station', target: 'exit' }],
};
const atlas: AtlasDefinition = {
  format: 1,
  start: -10,
  end: 10,
  initial: 0,
  calendar: 'Arrival',
  branches: ['Train', 'Ferry'],
  sheets: [station, platform],
  events: [
    { key: 'ending', at: 8, sheet: 'station', marker: 'vault', title: 'The secret' },
    { key: 'last', at: 4, sheet: 'station', marker: 'gate', title: 'Last call', from: 0, until: 4 },
    { key: 'boat', at: -2, sheet: 'platform', title: 'Sailing', branch: 'Ferry' },
    { key: 'lift', at: -5, sheet: 'platform', marker: 'lift', title: 'Lift opens' },
    { key: 'friend', at: 7, sheet: 'station', title: 'An ally', spoiler: true },
  ],
};
const map: SubjectMap = {
  title: 'Platforms',
  layers: [
    { key: 'main', label: 'Station', color: '#123456', icon: 'pin', spoiler: false },
    { key: 'exit', label: 'Exits', color: '#234567', icon: 'flag', spoiler: false },
    { key: 'late', label: 'Ending', color: '#345678', icon: 'star', spoiler: true },
  ],
  markers: [
    { key: 'stairs', layer: 'main', shape: 'point', points: [{ x: 5, y: 10 }], label: 'Stairs' },
    { key: 'gate', layer: 'exit', shape: 'point', points: [{ x: 5, y: 10 }], label: 'Gate' },
    { key: 'vault', layer: 'late', shape: 'point', points: [{ x: 5, y: 10 }], label: 'Treasure', subjectId: id },
  ],
};
const closed: ReadingContext = { revealed: new Set() };

test('private targets resolve shared entrances at their own dates without revealing story gates or hidden layers', () => {
  const later = { ...platform, from: 3, branch: 'Ferry' };
  const story = { ...atlas, sheets: [station, later] };
  expect(markLocations(story, 'shared:exit').map(({ sheet, ...item }) => [sheet.key, item])).toEqual([
    ['station', { marker: 'stairs', at: 0, branch: 'Train' }],
    ['station', { marker: 'gate', at: 0, branch: 'Train' }],
    ['platform', { marker: 'lift', at: 3, branch: 'Ferry' }],
  ]);
  expect(markLocations(story, atlasTarget('station', 'stairs'))).toEqual([]);
  expect(markLocations(story, atlasTarget('station', 'vault'))).toEqual([]);
  expect(markLocations({ ...story, sheets: [{ ...station, spoiler: true }, later] }, 'shared:exit')).toEqual([]);
  expect(visibleLocation(map, 'vault')).toBeUndefined();
  expect(visibleLocation(map, 'private words')).toBeUndefined();
  expect(visibleLocation(map, 'gate')?.index).toBe(1);
});

test('undated events keep the current time, respect the marker window and follow dated entries', () => {
  const entry = { key: 'memory', title: 'A memory', sheet: 'station', marker: 'gate', at: null };
  const story = { ...atlas, events: [entry, ...atlas.events] };
  const visit = firstVisit(story, { id, at: 3, sheet: 'platform' });
  const index = atlasIndex(story, visit, closed);
  expect(index.events.at(-1)).toEqual(entry);
  expect(eventVisit(visit, entry)).toMatchObject({ at: 3, sheet: 'station', selection: 'gate' });
  expect(atlasIndex(story, { ...visit, at: 5 }, closed).events).not.toContain(entry);
  expect(atlasIndex(story, { ...visit, branch: 'Ferry' }, closed).events).not.toContain(entry);
});

test('a jump to a descendant of a hidden sheet withholds both sheets and their events until the matching reveal', () => {
  const locked = { ...station, chapter: 3, choice: 'option:left' };
  const gated = { ...atlas, sheets: [locked, platform] };
  const visit = firstVisit(gated, { id, sheet: 'platform', marker: 'lift' });
  const chapter = { ...closed, chapter: 3 };
  for (const context of [closed, chapter, { ...closed, choices: new Set(['option:left']) }]) {
    const index = atlasIndex(gated, visit, context);
    expect(index.gates.get(visit.sheet)).toBe(locked);
    expect(index.visible).toEqual([]);
    expect(index.events).toEqual([]);
  }
  const reached = { ...chapter, choices: new Set(['option:left']) };
  expect(atlasIndex(gated, visit, reached).visible).toEqual([locked, platform]);
  expect(atlasIndex(gated, visit, { revealed: new Set([locked]) }).visible).toEqual([locked, platform]);
  expect(disclosed({ ...locked, spoiler: true }, reached)).toBe(false);
});

test('an exact marker link cannot open either its binding or the native spoiler layer, even after the chapter', () => {
  const visit = firstVisit(atlas, { id, sheet: station.key, marker: 'vault', layers: ['main', 'late', 'absent'] });
  const context = { ...closed, chapter: 5, choices: new Set(['option:left']) };
  const page = sheetMap(station, map, visit, context);
  expect(page.view.layers).toEqual(new Set(['main']));
  expect(page.prompt).toBe(station.bindings[2]!);
  expect(page.map.markers.some((item) => item.subjectId)).toBe(false);
  expect(searchMarkers(page.map.markers, 'treasure', () => undefined)).toEqual([]);
  expect(atlasIndex(atlas, visit, context).events.some((event) => event.marker === 'vault')).toBe(false);
  const revealed = { ...context, revealed: new Set([page.prompt!]) };
  const next = sheetMap(station, map, visit, revealed);
  expect(next.closed?.key).toBe('late');
  expect(next.view.layers.has('late')).toBe(false);
  expect(passageClues(next, context.choices)).toEqual([]);
  const opened = sheetMap(station, map, { ...visit, layers: new Set(['late']) }, revealed);
  expect(opened.closed).toBeUndefined();
  expect(passageClues(opened, context.choices).map((marker) => marker.label)).toEqual(['Treasure']);
  expect(passageClues(opened, new Set(['option:right']))).toEqual([]);
  expect(passageClues(opened, undefined)).toEqual([]);

  // Replaying the reveal admits the event but does not switch the source layer on.
  const fresh = { at: 8, through: 8, chapter: 5, branch: 'Train', rehearsal: false };
  const scene = { visit, context: revealed, address: { layers: ['main'] } };
  const pair = compareAtlasViews(atlas, scene, fresh, { ...fresh, rehearsal: true })!;
  const vault = { kind: 'reveal', owner: 'marker' } as const;
  expect(pair.events().find(({ event }) => event.key === 'ending')).toMatchObject({ before: vault, after: undefined });
  expect(pair.markers(station, map).find(({ marker }) => marker.key === 'vault')).toMatchObject({
    before: vault,
    after: 'layer',
  });
});

test('calendar windows include both endpoints, respect branches and never use a stale link to guess a marker', () => {
  for (const at of [-1, 0, 4, 5]) {
    const visit = firstVisit(atlas, { id, at, sheet: 'station', marker: 'gate' });
    const index = atlasIndex(atlas, visit, closed);
    const open = at === 0 || at === 4;
    expect(index.events.map((event) => event.key)).toEqual(open ? ['lift', 'last'] : ['lift']);
    expect(index.concealed.map((event) => event.key)).toEqual(['friend']);
    expect(sheetMap(station, map, visit, closed).missing).toBe(!open);
  }
  const boat = firstVisit(atlas, { id, branch: 'Ferry', sheet: 'station', marker: 'gate' });
  expect(atlasIndex(atlas, boat, closed).events.map((event) => event.key)).toEqual(['lift', 'boat']);
  expect(sheetMap(station, map, boat, closed).missing).toBe(true);
  for (const stale of [{ branch: 'Gone' }, { at: 11 }]) {
    const visit = firstVisit(atlas, { id, sheet: 'station', marker: 'gate', ...stale });
    expect(atlas.sheets.some((sheet) => sheet.key === visit.sheet)).toBe(false);
    expect(visit.selection).toBeNull();
  }
});

test('an event focuses its marker and date, a breadcrumb restores filters and pan, and portal loops stay bounded', () => {
  const start = firstVisit(atlas, { id, at: 1, sheet: 'station', marker: 'stairs' });
  start.layers = new Set(['main']);
  start.query = 'Stairs';
  start.hide = true;
  start.position.current = { zoom: 4, center: { x: 0.3, y: 0.6 }, selected: 'stairs' };
  const beforeJump = structuredClone(start);
  const event = atlasIndex(atlas, start, closed).events[0]!;
  const next = eventVisit(start, event);
  expect(next).toMatchObject({ sheet: 'platform', selection: 'lift', at: -5, query: '', hide: false, layers: null });
  expect(next.position.current).toBeNull();
  const trail = follow([start], next);
  expect(ascend(trail, 'station')).toEqual([beforeJump]);
  let loop = trail;
  for (let i = 0; i < 90; i++) {
    const page = loop.at(-1)!;
    const sheet = atlas.sheets.find((item) => item.key === page.sheet)!;
    loop = follow(loop, visitSheet(page, sheet.bindings[0]!.to!));
  }
  expect(loop.length).toBe(64);
  expect(loop.at(-2)?.sheet).toBe('station');
});

test('a shared view pins the release and ordinary layers but never carries private filters or spoiler decisions', () => {
  const visit = firstVisit(atlas, { id, sheet: 'station', marker: 'vault', at: -3, note: 'Private draft' });
  visit.query = 'My secret';
  visit.hide = true;
  visit.layers = new Set(['main', 'late']);
  const ref = viewReference(id, 7, visit, map);
  expect(ref).toEqual({
    id,
    revision: 7,
    sheet: 'station',
    at: -3,
    branch: 'Train',
    layers: ['main'],
    marker: 'vault',
  });
  const origin = 'https://example.test';
  const parsed = parseAtlasLink(atlasPath('en', ref), origin);
  expect(parsed).toEqual(ref);
  const recipient = firstVisit(atlas, parsed!);
  expect(mapView(recipient, map).layers.has('late')).toBe(false);
  expect(sheetMap(station, map, recipient, closed).prompt?.marker).toBe('vault');
  expect(sharedPlace(atlas, ref, map).marker).toBeUndefined();
});

test('a Post round trip keeps the exact occurrence and native ordinal without moving a reveal to the other reader', () => {
  const first = { source: platform.source, map, image: null };
  const second = { source, map, image: null };
  const before = '/en/posts/' + source.postId + '/revisions/' + source.revisionId;
  const href = sourcePath(second, [station], 'gate', 'en');
  expect(href).toBe(before + '#map=map&marker=2');
  const [choice] = sheetChoices([first, second], new URL(href, 'https://main.example.test').hash);
  expect(choice?.source).toEqual(source);
  expect(choice?.marker?.key).toBe('gate');
  expect(sheetChoices([first], '#map=map&marker=2')).toEqual([]);
  expect(sheetChoices([second], '#map=map&marker=4')).toEqual([]);
  expect(sheetChoices([second], '#map=map&marker=3')[0]).toMatchObject({ marker: undefined, hidden: true });
  expect(sourcePath(second, [{ ...station, bindings: [] }], 'vault', 'en')).toBe(before);
  expect(sourcePath(second, [{ ...station, bindings: [{ marker: 'gate', choice: 'left' }] }], 'gate', 'en')).toBe(
    before,
  );
  expect(sourcePath(second, [{ ...platform, chapter: 4 }, station], 'gate', 'en')).toBe(before);
  expect(sourcePath(second, [station], 'gate', 'en', { spoiler: true })).toBe(before);
});

test('a dated place limits related events and reveal prompts until the reader chooses the full timeline', () => {
  const now = { key: 'now', title: 'Arrival', sheet: 'station', marker: 'gate', at: 0 };
  const memory = { ...now, key: 'memory', title: 'A memory', at: null };
  const story = { ...atlas, events: [...atlas.events, now, memory] };
  const place = { id, revision: 7, sheet: 'station', marker: 'gate' };
  const ref = { ...place, at: 0 };
  const visit = firstVisit(story, ref);
  const through = sharedDate(story, ref);
  expect(sharedPlace(story, ref, map).marker?.label).toBe('Gate');
  const limited = atlasIndex(story, visit, closed, through);
  expect(limited.events.map((event) => event.key)).toEqual(['lift', 'now']);
  expect(limited.concealed).toEqual([]);
  expect(limited.blocked(memory)).toEqual({ kind: 'limit', through: undefined });
  expect(limited.target('platform', 'lift')).toBe(limited.target('station', 'gate'));
  const transfer = atlasTarget(station.key, 'stairs', station.bindings[0]);
  expect(limited.byPlace.get(transfer)?.map((event) => event.key)).toEqual(['lift', 'now']);
  const full = atlasIndex(story, visit, closed);
  expect(full.events.map((event) => event.key)).toEqual(['lift', 'now', 'last', 'memory']);
  expect(full.concealed.map((event) => event.key)).toEqual(['friend']);
  expect(full.blocked(memory)).toBeUndefined();
  expect(full.blocked(full.concealed[0]!)).toMatchObject({ kind: 'reveal', owner: 'event' });
  expect(full.blocked(story.events.find((event) => event.key === 'ending')!)).toMatchObject({
    kind: 'reveal',
    owner: 'marker',
  });
  expect(full.byPlace.get(transfer)?.map((event) => event.key)).toEqual(['lift', 'now', 'last', 'memory']);
  // Gallery and Library addresses do not select a calendar date.
  expect(sharedDate(story, { id, revision: 7 })).toBeUndefined();
  expect(sharedDate(story, place)).toBeUndefined();
});

test('a share preview rechecks ancestors and native layers even after the sender saw a label', () => {
  const link = { id, revision: 7, sheet: 'platform', marker: 'lift', at: -5 };
  const gated = { ...atlas, sheets: [{ ...station, chapter: 3 }, platform] };
  expect(sharedPlace(gated, link, map).sheet).toBeUndefined();
  const native = { ...atlas, sheets: [{ ...station, bindings: [] }] };
  expect(sharedPlace(native, { ...link, sheet: 'station', marker: 'vault' }, map).marker).toBeUndefined();
});

test('two appearances count once and the same objective follows a reader across floors', () => {
  const markerTarget = (key: string) =>
    atlasTarget(
      station.key,
      key,
      station.bindings.find((b) => b.marker === key),
    );
  const lift = atlasTarget(platform.key, 'lift', platform.bindings[0]);
  const progress = mapChecks(map.markers, new Set([lift]), markerTarget, new Map([[lift, 'Return at noon']]));
  expect(progress.checked).toEqual(new Set(['stairs', 'gate']));
  expect(searchMarkers(map.markers, 'NOON', () => undefined, progress.notes).map((pin) => pin.key)).toEqual([
    'stairs',
    'gate',
  ]);
  expect(searchMarkers(map.markers, 'NOON', () => undefined)).toEqual([]);
  expect(progress.count).toBe(1);
  expect(progress.total).toBe(2);
  expect(atlasTarget(platform.key, 'vault')).not.toBe(markerTarget('vault'));
});

test('floor links, default sheets and event jumps inherit the entire building’s dates and branch', () => {
  const city = { ...station, from: 0, branch: 'Train' };
  const floor = { ...platform, parent: 'lobby' };
  const lobby = { ...platform, key: 'lobby', parent: city.key };
  const fallback = { ...station, key: 'harbor', bindings: [] };
  const world = { ...atlas, sheets: [city, floor, lobby, fallback] };
  for (const state of [
    { branch: 'Ferry', at: 0 },
    { branch: 'Train', at: -1 },
  ]) {
    const direct = firstVisit(world, { id, ...state, sheet: floor.key });
    expect(atlasIndex(world, direct, closed).available).toEqual([fallback]);
    expect(firstVisit(world, { id, ...state }).sheet).toBe('harbor');
  }
  const current = atlasIndex(world, { branch: 'Train', at: 0 }, closed);
  expect(current.available).toContain(floor);
  expect(current.events.some((event) => event.key === 'lift')).toBe(false);
});
