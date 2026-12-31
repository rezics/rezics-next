import { randomUUID } from 'node:crypto';

/** A locator or purge commit has no payload consumers. Never copy the account into a new event. */
export function erasureEvent() {
  return { type: 'com.rezics.content.erasure-advanced.v1', data: { marker: randomUUID() } };
}

/** The existing Content projector namespace is only for replaying mechanical
 * resource pages. These commands never acquire an actor basis or account grants. */
export const contentProjector = { kind: 'account' as const, id: '00000000-0000-4000-8000-000000000001' };
