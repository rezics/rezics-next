import { randomUUID } from 'node:crypto';

/** A terminal maintenance commit cannot mint another copy of the erased owner or a personal cursor. */
export function erasureEvent() {
  return { type: 'com.rezics.library.erasure-advanced.v1', data: { marker: randomUUID() } };
}
