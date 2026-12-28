import type { Conversation } from '@rezics/document/conversation';
import { writeConversation, type ConversationFormat } from '@rezics/conversation-export';

export function downloadConversation(
  conversation: Conversation,
  format: ConversationFormat = 'json',
  side?: 'A' | 'B',
) {
  const type =
    format === 'txt' ? 'text/plain;charset=utf-8' : format === 'json' ? 'application/json' : 'application/octet-stream';
  const file = new Blob([writeConversation(conversation, format)], { type });
  downloadFile(file, (side ? 'conversation-' + side : 'conversation') + '.' + format);
}

export function downloadFile(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  try {
    a.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
