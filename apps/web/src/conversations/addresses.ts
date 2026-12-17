import type { ConversationMessage, PublishedConversation } from '@rezics/document/conversation';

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

/** Parent history determines branch selection. A reply alone never includes the replied-to turn. */
export function branchIds(messages: readonly ConversationMessage[], leafId: string) {
  const history = new Set([leafId]);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (history.has(message.id) && message.parentId) history.add(message.parentId);
  }
  return messages.filter((message) => history.has(message.id)).map((message) => message.id);
}
