import { memoizedValue } from '../memoized.ts';
import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  LINKS_CHANGED,
  LINK_KEYS_CHANGED,
  LINKS_VISIBILITY_CHANGED,
  SUBJECT_MERGED,
  LINKS_MOVING,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
} from './events.ts';
import type { RelationSourceEvent } from './relation-publication.ts';
import { subjectBirthOriginal } from './subject-birth-original.ts';

function linkProjectionInputs(): ReadonlySet<string> {
  return memoizedValue(
    linkProjectionInputs,
    () => new Set([LINKS_CHANGED, LINK_KEYS_CHANGED, LINKS_VISIBILITY_CHANGED, SUBJECT_MERGED, LINKS_MOVING]),
  );
}

/** Shared by the projection worker and its current local read witness. */
export function linksUnaffected(envelopes: readonly Envelope[]): boolean {
  const inputs = linkProjectionInputs();
  return envelopes.every(({ events }) => events.every(({ type }) => !inputs.has(type)));
}

/** A public Detail reads the holder's own outgoing edges. A different
 * original can share a home and a target without changing that holder.
 * The caller proves a complete native suffix and rechecks disclosure.
 * This proof cannot advance a checkpoint or cover a session component. */
export function detailLinksUnaffected(subject: string, envelopes: readonly Envelope[]): boolean {
  return envelopes.every((envelope) => {
    if (linksUnaffected([envelope])) return true;
    const original = subjectBirthOriginal(envelope);
    if (!original || original.subject === subject || envelope.events.length !== 3) return false;
    const [, links, dependencies] = envelope.events;
    if (links?.type !== LINKS_CHANGED || dependencies?.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED) return false;
    const data = links.data as RelationSourceEvent;
    if (data.subject !== original.subject || data.revision !== 1 || data.security_revision !== 0) return false;
    const footprint = relationRelayFootprint(envelope);
    return footprint?.ordinary === true && !footprint.subjects.has(subject);
  });
}

export function mayHaveMinimizedRelationPublication(envelope: Envelope): boolean {
  return envelope.events.some(({ type }) => type === 'com.rezics.history.minimized.v1');
}

/** Only addressable relation deltas can participate in out-of-order dispatch. */
export function relationRelayFootprint(envelope: Envelope) {
  if (mayHaveMinimizedRelationPublication(envelope)) return;
  const inputs = linkProjectionInputs();
  const subjects = new Set<string>();
  let marked = false;
  let ordinary = false;
  let relation = true;
  for (const event of envelope.events) {
    if (!inputs.has(event.type)) continue;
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
