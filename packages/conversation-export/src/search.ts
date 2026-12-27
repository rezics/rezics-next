import { documentTextWithoutSpoilers } from '@rezics/document';
import type { Conversation, ConversationMessage } from '@rezics/document/conversation';

export type ArchiveFilter = { query: string; phrase: string; day: string };
export type ArchiveHit = { index: number; turn?: number };

function localDay(timestamp: string) {
  const date = new Date(timestamp);
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function archiveText(message: ConversationMessage) {
  return documentTextWithoutSpoilers(message.body).trim().replace(/\s+/g, ' ');
}

export function archivePattern(phrase: string) {
  const words = phrase.trim().replace(/\s+/g, ' ');
  return words ? new RegExp(RegExp.escape(words), 'iu') : undefined;
}

/** One readConversations result. A date always means the message's day on this device. */
export function findArchiveTurns(
  items: readonly { conversation: Conversation }[],
  { query, phrase, day }: ArchiveFilter,
) {
  const term = query.trim().toLowerCase();
  const pattern = archivePattern(phrase);
  const hits: ArchiveHit[] = [];
  items.forEach(({ conversation: { title, source, messages } }, index) => {
    if (term && !title.toLowerCase().includes(term) && !source?.toLowerCase().includes(term)) return;
    if (!pattern && !day) {
      hits.push({ index });
      return;
    }
    messages.forEach((message, turn) => {
      if (day && (!message.createdAt || localDay(message.createdAt) !== day)) return;
      if (!pattern || pattern.test(archiveText(message))) hits.push({ index, turn });
    });
  });
  return hits;
}

/** Resolve repeated literal occurrences only in the opened turn. Offsets refer to archiveText. */
export function archiveOccurrences(message: ConversationMessage, phrase: string) {
  const pattern = archivePattern(phrase);
  if (!pattern) return;
  const text = archiveText(message);
  const search = new RegExp(pattern.source, 'giu');
  const length = phrase.trim().replace(/\s+/g, ' ').length;
  const offsets = new Uint32Array(Math.floor(text.length / length));
  let count = 0;
  for (let match = search.exec(text); match; match = search.exec(text)) offsets[count++] = match.index;
  if (count) return { text, length, offsets: offsets.subarray(0, count) };
}
