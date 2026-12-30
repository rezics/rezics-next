import { randomUUID } from 'node:crypto';

/** A locator or purge commit has no payload consumers. Never copy the account into a new event. */
export function erasureEvent() {
  return { type: 'com.rezics.community.erasure-advanced.v1', data: { marker: randomUUID() } };
}
