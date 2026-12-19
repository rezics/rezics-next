import { parseConversation, type Conversation } from '@rezics/document/conversation';
import { html } from './html.ts';
import { presentation } from './presentation.ts';
import { text } from './text.ts';
import { word } from './word.ts';

export type ConversationFormat = 'json' | 'md' | 'html' | 'txt' | 'jsonl' | 'docx';

/** Only the supplied, reviewed record enters the artifact. No archive metadata or sidecars. */
export function writeConversation(conversation: Conversation, format: ConversationFormat): Uint8Array<ArrayBuffer> {
  parseConversation(conversation);
  const encoder = new TextEncoder();
  switch (format) {
    case 'json':
      return encoder.encode(JSON.stringify(conversation));
    case 'jsonl': {
      const { messages, ...header } = conversation;
      return encoder.encode([header, ...messages].map((row) => JSON.stringify(row)).join('\n') + '\n');
    }
    case 'md':
    case 'txt':
      return encoder.encode(text(presentation(conversation), format === 'md'));
    case 'html':
      return encoder.encode(html(presentation(conversation)));
    case 'docx':
      return word(presentation(conversation));
    default:
      throw new TypeError('Unsupported conversation format.');
  }
}
