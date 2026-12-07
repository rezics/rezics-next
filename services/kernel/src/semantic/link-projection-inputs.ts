import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LINKS_CHANGED, LINK_KEYS_CHANGED, LINKS_VISIBILITY_CHANGED, SUBJECT_MERGED, LINKS_MOVING } from './events.ts';
import type { RelationSourceEvent } from './relation-publication.ts';

const linkProjectionInputs: ReadonlySet<string> = new Set([
  LINKS_CHANGED,
  LINK_KEYS_CHANGED,
  LINKS_VISIBILITY_CHANGED,
  SUBJECT_MERGED,
  LINKS_MOVING,
]);

/** Shared by the projection worker and its current local read witness. */
export function linksUnaffected(envelopes: readonly Envelope[]): boolean {
  return envelopes.every(({ events }) => events.every(({ type }) => !linkProjectionInputs.has(type)));
}

export function mayHaveMinimizedRelationPublication(envelope: Envelope): boolean {
  return envelope.events.some(({ type }) => type === 'com.rezics.history.minimized.v1');
}

/** Only addressable relation deltas can participate in out-of-order dispatch. */
export function relationRelayFootprint(envelope: Envelope) {
  if (mayHaveMinimizedRelationPublication(envelope)) return;
  const subjects = new Set<string>();
  let marked = false;
  let ordinary = false;
  let relation = true;
  for (const event of envelope.events) {
    if (!linkProjectionInputs.has(event.type)) continue;
    if (event.type !== LINKS_CHANGED) return;
    const data = event.data as RelationSourceEvent;
    const route = routeOf(data.subject);
    if (route === null || partitionOf(route) !== envelope.partition) return;
    subjects.add(data.subject);
    if (data.context_repair) marked = true;
    else ordinary = true;
    for (const change of data.changes) {
      if (change.relation !== true) relation = false;
      if (change.target === null) continue;
      if (routeOf(change.target) === null) return;
      subjects.add(change.target);
    }
  }
  return { subjects, marked: marked && !ordinary, ordinary: ordinary && !marked && relation };
}
