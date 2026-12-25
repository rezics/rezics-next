export type NarrataMapStatus = 'visited' | 'ending' | 'chapter' | 'group' | 'section' | 'boundary';
export type NarrataMapChoiceStatus = 'taken' | 'available' | 'unavailable';

export interface NarrataMapChoice {
  readonly id: string;
  readonly label: string;
  readonly status?: NarrataMapChoiceStatus;
  readonly target?: string;
}

export interface NarrataMapNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly status?: NarrataMapStatus;
  /** Null marks a chapter withheld by the reader. Other points can have no chapter at all. */
  readonly href?: string | null | undefined;
  readonly enter?: { readonly cluster: number; readonly partition?: number } | null;
  readonly choices?: readonly NarrataMapChoice[] | undefined;
}

export interface NarrataMapEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly label?: string;
  readonly taken?: boolean;
}

export type NarrataMapCoordinates = 'reader' | 'publication';

const pitch = {
  reader: { x: 234, y: 104 },
  // Published positions use steps of 32 across a layer and 64 between layers.
  publication: { x: 234 / 32, y: 132 / 64 },
} satisfies Record<NarrataMapCoordinates, { x: number; y: number }>;

// Publication boundary nodes can live in another cluster frame. Compress only those frame jumps.
const clusterFrameGap = 2 ** 25;

function displayAxis(nodes: readonly NarrataMapNode[], axis: 'x' | 'y', coordinates: NarrataMapCoordinates) {
  const positions = [...new Set(nodes.map((node) => node[axis]))].sort((a, b) => a - b);
  const display = new Map<number, number>();
  let previous = positions[0] ?? 0;
  let offset = 0;
  for (const position of positions) {
    const delta = position - previous;
    offset += coordinates === 'publication' && delta >= clusterFrameGap ? 320 : delta * pitch[coordinates][axis];
    display.set(position, offset);
    previous = position;
  }
  return display;
}

export function mapPositions(nodes: readonly NarrataMapNode[], coordinates: NarrataMapCoordinates) {
  const x = displayAxis(nodes, 'x', coordinates);
  const y = displayAxis(nodes, 'y', coordinates);
  return new Map(nodes.map((node) => [node.id, { x: x.get(node.x)!, y: y.get(node.y)! }]));
}

export function createMapModel(nodes: readonly NarrataMapNode[], edges: readonly NarrataMapEdge[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const incident = new Map<string, NarrataMapEdge[]>();
  const connections: NarrataMapEdge[] = [];
  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    connections.push(edge);
    for (const id of edge.source === edge.target ? [edge.source] : [edge.source, edge.target]) {
      const list = incident.get(id);
      if (list) list.push(edge);
      else incident.set(id, [edge]);
    }
  }
  return { byId, incident, connections };
}

export function nodeDetails(id: string, { byId, incident }: ReturnType<typeof createMapModel>) {
  const node = byId.get(id);
  if (!node) return null;
  const adjacent = new Set<string>();
  const choices: NarrataMapChoice[] = [...(node.choices ?? [])];
  const choiceIds = new Set(choices.map((choice) => choice.id));
  for (const edge of incident.get(id) ?? []) {
    const neighbor = edge.source === id ? edge.target : edge.source;
    if (neighbor !== id) adjacent.add(neighbor);
    if (edge.source !== id || !edge.label || choiceIds.has(edge.id)) continue;
    choices.push({ id: edge.id, label: edge.label, target: edge.target, ...(edge.taken ? { status: 'taken' } : {}) });
  }
  return { node, choices, adjacent: Array.from(adjacent, (neighbor) => byId.get(neighbor)!) };
}
