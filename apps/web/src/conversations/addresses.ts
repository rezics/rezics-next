import type { PublishedConversation } from '@rezics/document/conversation';
import * as v from 'valibot';

// Published IDs use random UUIDs independent of the account partition.
export const uuid = v.pipe(v.string(), v.uuid());

export const roleFilter = v.picklist(['about', 'generatedBy', 'participant', 'application']);

type PublicAddress = Pick<PublishedConversation, 'id' | 'revisionId'>;

export function readingHref(locale: string, source: PublicAddress, messageId?: string) {
  const location = '/' + encodeURIComponent(locale) + '/conversations/' + encodeURIComponent(source.id);
  const revision = '?revisionId=' + encodeURIComponent(source.revisionId);
  return location + revision + (messageId ? '#message-' + encodeURIComponent(messageId) : '');
}
export function studioHref(locale: string, draftId?: string) {
  return (
    '/' +
    encodeURIComponent(locale) +
    '/studio/conversations' +
    (draftId ? '?draftId=' + encodeURIComponent(draftId) : '')
  );
}
export function forkHref(locale: string, source: PublicAddress, messageId: string) {
  return studioHref(locale) + '?' + new URLSearchParams({ fork: source.id, revisionId: source.revisionId, messageId });
}

export { branchIds } from '@rezics/document/conversation';
