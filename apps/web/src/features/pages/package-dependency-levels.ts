import type { ConnectionGraph } from './subject-connections';

export const requiredDependency = 'rezics:requires';
export type DependencyEntry = { id: string; label: string; statement: string; version?: string | undefined };

/** The native graph has no qualifiers. Retain a version only for the same disclosed root statement. */
export function dependencyLevels(id: string, graph: ConnectionGraph, preview: DependencyEntry[]) {
  const nodes = new Map(graph.nodes.filter((node) => node.summary?.id === node.id).map((node) => [node.id, node]));
  const levels = new Map<string, DependencyEntry[]>();
  if (!nodes.has(id)) return levels;
  for (const edge of graph.edges) {
    const target = nodes.get(edge.to);
    if (edge.property !== requiredDependency || !target?.label || !nodes.has(edge.from)) continue;
    const entries = levels.get(edge.from) ?? [];
    entries.push({
      id: target.id,
      label: target.label,
      statement: edge.statement,
      version:
        edge.from === id
          ? preview.find((row) => row.statement === edge.statement && row.id === edge.to)?.version
          : undefined,
    });
    levels.set(edge.from, entries);
  }
  return levels;
}
