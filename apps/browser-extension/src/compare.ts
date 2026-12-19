import { fromPlainText } from '@rezics/document';
import { parseConversation, type Conversation, type ConversationMessage } from '@rezics/document/conversation';

export function comparison(items: { record: Conversation; message: ConversationMessage }[], notes: string) {
  const records: Conversation = {
    version: 'rezics-conversation-v1',
    title: 'Answer comparison',
    source: 'REZICS Connect',
    excerpt: true,
    edited: true,
    participants: [],
    messages: [],
  };
  // Preserve the two prompts separately. Matching visible text alone cannot prove a shared history.
  for (const [i, { record, message }] of items.entries()) {
    const parent = record.messages.find((m) => m.id === message.parentId);
    const id = (n: string) => 'side' + i + '_' + n;
    const add = (m: ConversationMessage, kind: 'parent' | 'message') => {
      const participant = record.participants.find((p) => p.id === m.participantId)!;
      const participantId = id(kind);
      records.participants.push({ ...participant, id: participantId });
      const { parentId, replyTo, addressedTo, ...rest } = m;
      records.messages.push({
        ...rest,
        id: id(kind),
        participantId,
        ...(kind === 'message' && parent ? { parentId: id('parent') } : {}),
      });
    };
    if (parent) add(parent, 'parent');
    add(message, 'message');
  }
  if (notes.trim()) {
    records.participants.push({ kind: 'human', id: 'reviewer', displayName: 'Reviewer' });
    records.messages.push({ id: 'review', participantId: 'reviewer', body: fromPlainText(notes, 'blocks') });
  }
  return parseConversation(records);
}
