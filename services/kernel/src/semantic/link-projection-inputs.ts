import type { Envelope } from '../events/log.ts';
import { LINKS_CHANGED, LINK_KEYS_CHANGED, LINKS_VISIBILITY_CHANGED, SUBJECT_MERGED, LINKS_MOVING } from './events.ts';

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
