import type { Chapter, Outcome, TrialAddress } from '@rezics/narrata';

type Edge = { id: string; outcome: Outcome };
export type Passage = {
  address: TrialAddress;
  options: Edge[];
  next?: Passage;
  blank?: boolean;
};

// Keep stable coordinates and transitions only. A chapter with no decisions still has one passage.
export function passages(occurrenceId: string, chapter: Chapter) {
  const points: Passage[] = chapter.choices.map(({ choicePointId, options }) => ({
    address: { occurrenceId, choicePointId },
    options: options.map(({ id, outcome }) => ({ id, outcome })),
  }));
  const last = (chapter.offsets.at(-1) ?? -1) + 1;
  const tail = chapter.blocks.slice(last);
  points.push({
    address: { occurrenceId, ...(typeof tail[0]?.attrs?.id === 'string' && { markerId: tail[0].attrs.id }) },
    options: [],
    blank: !tail.some((block) => block.type !== 'paragraph' || block.content?.length),
  });
  for (let i = 1; i < points.length; i++) points[i - 1]!.next = points[i]!;
  return points;
}

export type Graph = Map<string, Passage[]>;

// Least fixed point. A call can return to its own caller only if BOTH the callee
// and the rest of this chapter can return. A recursive cycle alone proves neither.
function returnable(graph: Graph) {
  const returns = new Set<Passage>();
  const dependents = new Map<Passage, { point: Passage; other?: Passage }[]>();
  function depend(on: Passage, point: Passage, other?: Passage) {
    const group = dependents.get(on) ?? [];
    group.push(other ? { point, other } : { point });
    dependents.set(on, group);
  }
  for (const chapter of graph.values()) {
    for (const point of chapter) {
      if (!point.next) {
        returns.add(point);
        continue;
      }
      for (const { outcome } of point.options) {
        if (outcome.kind === 'return') returns.add(point);
        if (outcome.kind === 'continue') depend(point.next, point);
        if (outcome.kind === 'goto' || outcome.kind === 'call') {
          const target = graph.get(outcome.occurrenceId)?.[0];
          if (!target) continue;
          if (outcome.kind === 'goto') depend(target, point);
          else {
            depend(target, point, point.next);
            depend(point.next, point, target);
          }
        }
      }
    }
  }
  for (const ready of returns)
    for (const { point, other } of dependents.get(ready) ?? []) if (!other || returns.has(other)) returns.add(point);
  return returns;
}

/** All conditions are treated as possible. Only absence from this set proves there is no structural path. */
export function reachable(graph: Graph, first: string) {
  const entry = graph.get(first)?.[0];
  const reached = new Set<Passage>();
  if (!entry) return reached;
  const returns = returnable(graph);
  reached.add(entry);
  for (const point of reached) {
    for (const { outcome } of point.options) {
      if (outcome.kind === 'continue') reached.add(point.next!);
      if ('occurrenceId' in outcome) {
        const target = graph.get(outcome.occurrenceId)?.[0];
        if (!target) continue;
        reached.add(target);
        if (outcome.kind === 'call' && returns.has(target)) reached.add(point.next!);
      }
    }
  }
  return reached;
}
