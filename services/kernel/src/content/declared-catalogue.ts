import { Type } from 'typebox';
import { CONTENT_EVENTS } from './events.ts';
import { HOSTED_CHAPTER_EVENTS } from './hosted-chapters-events.ts';
import { REPORT_LOCATOR_EVENTS } from './report-locator-events.ts';
import { REVISION_DISCLOSURE_EVENTS } from './revision-disclosure-events.ts';

/** Content's event catalogue as a declared value. Locator events belong on the same surface as
 * thread, media and moderation events; the composition root evaluates this once at start. */
export function contentDeclaredEvents() {
  return Object.freeze({
    ...CONTENT_EVENTS(),
    ...HOSTED_CHAPTER_EVENTS,
    ...REPORT_LOCATOR_EVENTS,
    ...REVISION_DISCLOSURE_EVENTS,
    'com.rezics.content.discussion.answer-policy.changed.v1': Type.Object({}, { additionalProperties: false }),
    'com.rezics.content.thread.reply-lock.changed.v1': Type.Object({}, { additionalProperties: false }),
  });
}
