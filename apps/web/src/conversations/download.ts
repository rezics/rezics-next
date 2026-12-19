import type { Conversation } from '@rezics/document/conversation';
import { writeConversation, type ConversationFormat } from '@rezics/conversation-export';

export function downloadConversation(conversation: Conversation, format: ConversationFormat = 'json') {
  const file = new Blob([writeConversation(conversation, format)], {
    type: format === 'json' ? 'application/json' : 'application/octet-stream',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'conversation.' + format;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
