import { expect, test } from 'bun:test';
import { mapNodeSize } from './map-layout';
import {
  harborLightsChapter,
  harborLightsCounts,
  harborLightsMap,
  stormHiddenEndingTitle,
  stormSignalTitle,
} from './harbor-lights-map-fixture';

test('the atlas drills to the same 1,000 chapters as the dense map', () => {
  const work = harborLightsMap({ kind: 'work' }, 'en');
  const dense = harborLightsMap({ kind: 'every' }, 'en');
  const chapters = new Set(dense.nodes.map(({ id }) => id));
  expect(chapters.size).toBe(1000);
  expect(dense.edges.length).toBeGreaterThan(1800);
  expect(dense.edges.every(({ source, target }) => chapters.has(source) && chapters.has(target))).toBe(true);
  const tiles = new Set();
  for (const group of work.nodes) {
    const cluster = group.enter!.cluster;
    const sections = harborLightsMap({ kind: 'group', group: cluster }, 'en').nodes;
    for (const section of sections) {
      const tile = harborLightsMap({ kind: 'section', group: cluster, section: section.enter!.partition! }, 'en');
      const local = tile.nodes.filter(({ status }) => status !== 'boundary');
      expect(local).toHaveLength(25);
      for (const node of local) tiles.add(node.id);
    }
  }
  expect(tiles).toEqual(chapters);
  expect(harborLightsCounts.sections).toBe(40);
});

test('the whole-book view keeps every chapter inside its district', () => {
  const { groups, nodes, positions } = harborLightsMap({ kind: 'every' }, 'en');
  expect(groups).toHaveLength(8);
  expect(new Set(Array.from(positions!.values(), ({ x, y }) => `${x}/${y}`)).size).toBe(nodes.length);
  for (const group of groups!) {
    const district = group.id.replace('district-', 'storm-') + '-';
    const chapters = nodes.filter(({ id }) => id.startsWith(district));
    expect(chapters).toHaveLength(125);
    for (const { id } of chapters) {
      const { x, y } = positions!.get(id)!;
      expect(x).toBeGreaterThan(group.x);
      expect(x + mapNodeSize.width).toBeLessThan(group.x + group.width);
      expect(y).toBeGreaterThan(group.y);
      expect(y + mapNodeSize.height).toBeLessThan(group.y + group.height);
    }
  }
});

test('the convergence, loop and withheld routes stay consistent between both projections', () => {
  const all = harborLightsMap({ kind: 'section', group: 0, section: 0 }, 'en');
  const checkpoint = all.nodes.find((node) => node.title === stormSignalTitle[0])!;
  expect(all.edges.some(({ source, target }) => source === checkpoint.id && target === checkpoint.id)).toBe(true);
  expect(
    new Set(all.edges.filter(({ target }) => target === checkpoint.id).map(({ source }) => source)).size,
  ).toBeGreaterThan(3);
  const sealed = all.nodes.find((node) => node.title === stormHiddenEndingTitle[0])!;
  expect(sealed.href).toBeUndefined();
  const saved = harborLightsMap({ kind: 'revealed' }, 'en');
  const revealed = new Set(saved.nodes.map(({ id }) => id));
  expect(saved.nodes.filter(({ status }) => status === 'ending')).toHaveLength(1);
  expect(revealed.has(sealed.id)).toBe(false);
  expect(saved.edges.every(({ source, target, taken }) => revealed.has(source) && revealed.has(target) && taken)).toBe(
    true,
  );
  expect(harborLightsChapter(sealed.id, 'en', { kind: 'every' })).toBeNull();
  const unvisited = all.nodes.find(({ id, href }) => id === 'storm-1-1-7' && href)!;
  expect(harborLightsChapter(unvisited.id, 'en', { kind: 'revealed' })).toBeNull();
});
