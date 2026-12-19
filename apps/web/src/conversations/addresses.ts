import type { PublishedConversation } from '@rezics/document/conversation';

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
