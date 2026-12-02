import { expect, test } from 'bun:test';
import { layoutNarrataMap, mapNodeSize } from './map-layout';
import type { NarrataMapEdge, NarrataMapNode } from './map-model';

const chapter = (id: string, x: number, y = 0): NarrataMapNode => ({ id, x, y, title: id });
const connections = (pairs: readonly (readonly [string, string])[]): NarrataMapEdge[] =>
  pairs.map(([source, target], index) => ({ id: String(index), source, target }));

test('converging branches advance through their longest predecessor path', () => {
  const nodes = [
    chapter('entry', 0),
    chapter('short', 1, 1),
    chapter('long', 1, 0),
    chapter('detour', 2),
    chapter('merge', 3),
  ];
  const edges = connections([
    ['entry', 'short'],
    ['entry', 'long'],
    ['long', 'detour'],
    ['short', 'merge'],
    ['detour', 'merge'],
    ['merge', 'entry'],
    ['merge', 'merge'],
  ]);
  const layout = layoutNarrataMap(nodes, edges, 'reader');

  expect(layout.get('entry')!.x).toBe(0);
  expect(layout.get('short')!.x).toBe(284);
  expect(layout.get('long')!.x).toBe(284);
  expect(layout.get('long')!.y).toBeLessThan(layout.get('short')!.y);
  expect(layout.get('detour')!.x).toBe(568);
  expect(layout.get('merge')!.x).toBe(852);
  expect(layoutNarrataMap(nodes.toReversed(), edges.toReversed(), 'reader')).toEqual(layout);
});

test('published coordinate order selects a stable seed when every passage is in a cycle', () => {
  const nodes = [chapter('end', 0, 30), chapter('entry', 2, 10), chapter('middle', 1, 20)];
  const edges = connections([
    ['entry', 'middle'],
    ['middle', 'end'],
    ['end', 'entry'],
    ['end', 'end'],
    ['end', 'missing'],
  ]);

  expect(layoutNarrataMap(nodes, edges, 'publication')).toEqual(
    new Map([
      ['entry', { x: 0, y: 0 }],
      ['middle', { x: 284, y: 0 }],
      ['end', { x: 568, y: 0 }],
    ]),
  );
});

test('separate sections of a publication pack close together without overlapping boundary cards', () => {
  const pairs = Array.from(
    { length: 32 },
    (_, index) =>
      [
        chapter('chapter-' + index, index * 32),
        { ...chapter('boundary-' + index, 2 ** 25 * (index + 1)), status: 'boundary' as const },
      ] as const,
  );
  const edges = connections(pairs.map(([source, target]) => [source.id, target.id]));
  const layout = layoutNarrataMap(pairs.flat(), edges, 'publication');
  const positions = [...layout.values()];

  expect(layout.size).toBe(64);
  expect(Math.max(...positions.map(({ x }) => x)) + mapNodeSize.width).toBeLessThan(2500);
  expect(Math.max(...positions.map(({ y }) => y)) + mapNodeSize.height).toBeLessThan(1250);
  for (const [index, point] of positions.entries()) {
    expect(
      positions
        .slice(index + 1)
        .every(
          (other) =>
            Math.abs(point.x - other.x) >= mapNodeSize.width || Math.abs(point.y - other.y) >= mapNodeSize.height,
        ),
    ).toBe(true);
  }
  for (const { source, target } of edges) {
    expect(layout.get(source)!.y).toBe(layout.get(target)!.y);
    expect(layout.get(target)!.x - layout.get(source)!.x).toBe(284);
  }
});

test('shortcuts keep a deep section in a compact set of layers', () => {
  const nodes = Array.from({ length: 12 }, (_, index) => chapter(String(index), index));
  const edges = connections([...nodes.slice(1).map((node, index) => [nodes[index]!.id, node.id] as const), ['0', '6']]);
  const layout = layoutNarrataMap(nodes, edges, 'reader');
  const positions = [...layout.values()];

  expect(layout.get('0')!.x).toBe(0);
  expect(layout.get('6')!.x).toBe(284);
  expect(Math.max(...positions.map(({ x }) => x))).toBe(284 * 6);
  expect(new Set(positions.map(({ x, y }) => `${x}/${y}`)).size).toBe(nodes.length);
});
