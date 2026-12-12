import { expect, test } from 'bun:test';
import { isSubjectMap, mapVertexLimit, type SubjectMap } from '@rezics/document';
import {
  addLayer,
  addMarker,
  editMarker,
  nextPoint,
  openMap,
  placePoint,
  removeLayer,
  selectMarker,
  stepDraft,
  updateDraft,
  type MapHistory,
} from './map-workshop-model';

const map: SubjectMap = {
  title: 'The harbor',
  upload: '11111111-1111-4111-8111-111111111111',
  layers: [{ key: 'places', label: 'Places', color: '#0d9488', icon: 'pin', spoiler: false }],
  markers: [],
};

test('a blank map tap creates a pin, and moving it cannot add a second point or affect a neighboring occurrence', () => {
  const first = placePoint(openMap(map), { x: 0, y: 10000 });
  const named = editMarker(first, { ...first.map.markers[0]!, label: 'Quay' });
  const second = placePoint(selectMarker(named), { x: 0, y: 10000 });
  const point = { x: 8500, y: 1100 };
  expect(placePoint(second, point)).toBe(second);
  const moved = placePoint({ ...second, placement: 0 }, point);
  expect(moved.map.markers[0]).toBe(named.map.markers[0]!);
  expect(moved.map.markers[1]!.points).toEqual([point]);
  expect(moved.placement).toBeNull();
  expect(map.markers).toHaveLength(0);
});

test('keyboard placement, vertex correction and undo preserve the Subject and drawing mode', () => {
  const start = addMarker(openMap(map), 'area');
  let draft = editMarker(start, {
    ...start.map.markers[0]!,
    subjectId: '22222222-2222-4222-8222-222222222222',
  });
  for (let i = 0; i < 3; i++) draft = placePoint(draft, nextPoint(draft.map.markers[0]!));
  expect(isSubjectMap(draft.map)).toBe(true);
  const original = { ...draft, placement: 1 };
  const changed = placePoint(original, { x: 100, y: 100 });
  const history = updateDraft({ current: original, undo: [], redo: [] }, changed);
  const undo = stepDraft(history, 'undo');
  expect(undo.current).toBe(original);
  expect(stepDraft(undo, 'redo').current).toBe(changed);
  expect(changed.map.markers[0]!.points[1]).toEqual({ x: 100, y: 100 });
  expect(changed.map.markers[0]!.subjectId).toBe(draft.map.markers[0]!.subjectId);
});

test('a used layer can only be removed after its markers have moved', () => {
  const start = openMap(map);
  expect(removeLayer(start)).toBe(start);
  const route = addLayer(start, 'Routes');
  const drawing = addMarker(route, 'path');
  expect(removeLayer(drawing)).toBe(drawing);
  const moved = editMarker(drawing, { ...drawing.map.markers[0]!, layer: 'places' });
  const after = removeLayer({ ...selectMarker(moved), layer: route.layer });
  expect(after.map.layers).toEqual(map.layers);
  expect(after.map.markers[0]!.layer).toBe('places');
});

test('typing in one field undoes in a single step, and new edits discard only the redo branch', () => {
  const current = openMap(map);
  let state: MapHistory = { current, undo: [], redo: [] };
  for (const title of ['A', 'At', 'Atlas']) state = updateDraft(state, { ...current, map: { ...map, title } }, 'title');
  const back = stepDraft(state, 'undo');
  expect(back.current).toBe(current);
  const branched = updateDraft(back, addMarker(current, 'point'));
  expect(branched.redo).toEqual([]);
  expect(branched.undo).toEqual([current]);
});

test('a full path accepts vertex corrections but no extra positions', () => {
  let draft = addMarker(openMap(map), 'path');
  for (let index = 0; index < mapVertexLimit; index++) draft = placePoint(draft, { x: index, y: 0 });
  const stopped = { ...draft, placement: 'append' as const };
  expect(placePoint(stopped, { x: 200, y: 300 })).toBe(stopped);
  const moved = placePoint({ ...draft, placement: 0 }, { x: 200, y: 300 });
  expect(moved.map.markers[0]!.points).toHaveLength(mapVertexLimit);
  expect(moved.map.markers[0]!.points[0]).toEqual({ x: 200, y: 300 });
});
