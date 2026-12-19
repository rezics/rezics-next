import type { Conversation } from '@rezics/document/conversation';
export function downloadConversation(conversation: Conversation) {
  const file = new Blob([JSON.stringify(conversation, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'conversation.json';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
