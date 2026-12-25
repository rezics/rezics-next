import type { NarrataMapCoordinates, NarrataMapEdge, NarrataMapNode } from './map-model';

export const mapNodeSize = { width: 180, height: 68 };

const rankPitch = 284;
const rowPitch = 104;
const componentGap = { x: 104, y: 80 };
type Point = { x: number; y: number };

export function layoutNarrataMap(
  nodes: readonly NarrataMapNode[],
  edges: readonly Pick<NarrataMapEdge, 'source' | 'target'>[],
  coordinates: NarrataMapCoordinates,
): Map<string, Point> {
  const positions = new Map<string, Point>();
  if (nodes.length === 0) return positions;

  // Publication coordinates progress down the page. Reader coordinates already progress across it.
  const [primary, secondary] = coordinates === 'publication' ? (['y', 'x'] as const) : (['x', 'y'] as const);
  const ordered = [...nodes].sort(
    (a, b) =>
      Number(a.status === 'boundary') - Number(b.status === 'boundary') ||
      a[primary] - b[primary] ||
      a[secondary] - b[secondary] ||
      (a.id < b.id ? -1 : Number(a.id > b.id)),
  );
  const order = new Map(ordered.map(({ id }, index) => [id, index]));
  const outgoing = new Map(ordered.map(({ id }) => [id, new Set<string>()]));
  const incoming = new Map(ordered.map(({ id }) => [id, new Set<string>()]));
  for (const { source, target } of edges) {
    if (source === target || !outgoing.has(source) || !incoming.has(target)) continue;
    outgoing.get(source)!.add(target);
    incoming.get(target)!.add(source);
  }

  const remaining = new Set(order.keys());
  const components = [];
  for (const { id } of ordered) {
    if (!remaining.delete(id)) continue;
    const members = [id];
    // Treat edges as undirected when separating independent pieces of the map.
    for (const member of members) {
      for (const neighbors of [outgoing.get(member)!, incoming.get(member)!]) {
        for (const next of neighbors) if (remaining.delete(next)) members.push(next);
      }
    }
    members.sort((a, b) => order.get(a)! - order.get(b)!);
    components.push(placeComponent(members, outgoing, incoming, order));
  }

  // Pack additional components into shelves. Many small chapter/portal pairs should not form one tall column.
  const largest = Math.max(...components.map(({ width }) => width));
  const area = components.reduce(
    (sum, { width, height }) => sum + (width + componentGap.x) * (height + componentGap.y),
    0,
  );
  const shelfWidth = Math.max(largest, Math.sqrt(area * 2));
  let left = 0;
  let top = 0;
  let shelfHeight = 0;
  for (const { points, width, height } of components) {
    if (left > 0 && left + width > shelfWidth) {
      top += shelfHeight + componentGap.y;
      left = 0;
      shelfHeight = 0;
    }
    for (const [id, { x, y }] of points) positions.set(id, { x: x + left, y: y + top });
    left += width + componentGap.x;
    shelfHeight = Math.max(shelfHeight, height);
  }
  return positions;
}

function placeComponent(
  members: readonly string[],
  outgoing: ReadonlyMap<string, ReadonlySet<string>>,
  incoming: ReadonlyMap<string, ReadonlySet<string>>,
  order: ReadonlyMap<string, number>,
) {
  const active = new Set<string>();
  const completed = new Set<string>();
  const forward = new Map<string, string[]>();
  const finishOrder: string[] = [];

  function visit(id: string) {
    if (completed.has(id)) return;
    active.add(id);
    const targets = [...outgoing.get(id)!].sort((a, b) => order.get(a)! - order.get(b)!);
    const preserved = [];
    for (const target of targets) {
      // Return paths remain visible as edges. They do not pull the next passage back to an earlier layer.
      if (active.has(target)) continue;
      preserved.push(target);
      visit(target);
    }
    forward.set(id, preserved);
    active.delete(id);
    completed.add(id);
    finishOrder.push(id);
  }

  for (const id of members) if (!incoming.get(id)!.size) visit(id);
  for (const id of members) visit(id);

  let ranks = new Map<string, number>();
  for (const id of finishOrder.reverse()) {
    const rank = ranks.get(id) ?? 0;
    ranks.set(id, rank);
    for (const next of forward.get(id)!) ranks.set(next, Math.max(ranks.get(next) ?? 0, rank + 1));
  }
  // Large sections often include shortcuts past several passages. Use breadth-first layers for those sections
  // so a long optional detour does not stretch the whole map. Shorter maps keep their merge nodes after all branches.
  if (Math.max(...ranks.values()) >= 7) {
    const roots = members.filter((id) => ranks.get(id) === 0);
    const compact = new Map(roots.map((id) => [id, 0]));
    for (const id of roots) {
      for (const next of forward.get(id)!) {
        if (compact.has(next)) continue;
        compact.set(next, compact.get(id)! + 1);
        roots.push(next);
      }
    }
    ranks = compact;
  }

  const layers: string[][] = [];
  for (const id of members) (layers[ranks.get(id)!] ??= []).push(id);
  const maxRows = Math.max(...layers.map((layer) => layer.length));

  const rows = new Map<string, number>();
  function setRows(layer: readonly string[]) {
    const center = (maxRows - layer.length) / 2;
    for (const [index, id] of layer.entries()) rows.set(id, center + index);
  }
  function align(layer: string[], groups: ReadonlyMap<string, ReadonlySet<string>>, direction: 1 | -1) {
    const scores = new Map<string, number>();
    for (const id of layer) {
      const rank = ranks.get(id)!;
      let sum = 0;
      let count = 0;
      for (const other of groups.get(id)!) {
        if ((ranks.get(other)! - rank) * direction <= 0) continue;
        sum += rows.get(other)!;
        count++;
      }
      scores.set(id, count ? sum / count : rows.get(id)!);
    }
    layer.sort((a, b) => scores.get(a)! - scores.get(b)! || order.get(a)! - order.get(b)!);
    setRows(layer);
  }

  for (const layer of layers) setRows(layer);
  // Sweep toward predecessors and successors to align branches through shared passages.
  for (const layer of layers) align(layer, incoming, -1);
  for (const layer of [...layers].reverse()) align(layer, outgoing, 1);
  return {
    points: members.map((id) => [id, { x: ranks.get(id)! * rankPitch, y: rows.get(id)! * rowPitch }] as const),
    width: (layers.length - 1) * rankPitch + mapNodeSize.width,
    height: (maxRows - 1) * rowPitch + mapNodeSize.height,
  };
}

// Keep the order of the computed branches. A phone has room for two short names across,
// but almost none for five successive ranks side by side.
export function readingLayout(layout: ReadonlyMap<string, Point>, available: number, overview: boolean) {
  const points = Array.from(layout.values());
  const ranks = 1 + Math.max(0, ...points.map(({ x }) => x / rankPitch));
  const rows = 1 + Math.max(0, ...points.map(({ y }) => y / rowPitch));
  const minWidth = overview ? 112 : 154;
  const across = 44 + ranks * minWidth + (ranks - 1) * 40;
  const vertical = ranks > 1 && (available < 780 || (ranks <= 6 && available < across));
  const columns = vertical ? rows : ranks;
  const gap = vertical ? 14 : 40;
  const room = available - (vertical ? 48 : 44) - gap * (columns - 1);
  const width = Math.min(columns === 1 ? 300 : 196, Math.max(minWidth, Math.floor(room / columns)));
  const height = overview ? 52 : vertical ? 76 : 96;
  const positions = new Map<string, Point>();
  for (const [id, point] of layout) {
    const rank = point.x / rankPitch;
    const row = point.y / rowPitch;
    positions.set(id, {
      x: (vertical ? row : rank) * (width + gap),
      y: (vertical ? rank : row) * (height + (vertical ? 32 : 42)),
    });
  }
  const contentHeight = (vertical ? ranks - 1 : rows - 1) * (height + (vertical ? 32 : 42)) + height;
  return { positions, size: { width, height }, vertical, contentHeight };
}
