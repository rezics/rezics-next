import { documentTextWithoutSpoilers, fromPlainText, type DocumentNode } from '@rezics/document';
import { branchIds, type Conversation, type ConversationMessage } from '@rezics/document/conversation';
import type { ArchiveFilter } from '@rezics/conversation-export';
import type { Imported } from './archive.worker';

export type PickedTurn = { index: number; turn: number; side?: 'A' | 'B' };
export type ArchivePick = PickedTurn &
  ArchiveFilter & {
    page: number;
    position: number;
  };

function concealed(node: DocumentNode): boolean {
  return !!(
    node.attrs?.conceal ||
    node.marks?.some((mark) => mark.type === 'spoiler') ||
    node.content?.some(concealed)
  );
}

// A comparison cannot vouch for text that was never shown. Flatten only affected
// bodies before literal replacements, including when aliases are turned off.
export function withoutConcealed(source: Conversation, messageIds: string[]): Conversation {
  const selected = new Set(messageIds);
  let changed = false;
  let linesLeft = 20000;
  const messages = source.messages.map((message) => {
    if (!selected.has(message.id) || !concealed(message.body.doc)) return message;
    changed = true;
    const text = documentTextWithoutSpoilers(message.body);
    // Bound paragraph expansion as in the transcript reader, even for a code block.
    linesLeft -= text.split('\n', linesLeft + 2).length - 1;
    if (linesLeft < 0) throw new RangeError('Too many lines for a plain text copy.');
    return { ...message, body: fromPlainText(text) };
  });
  return changed ? { ...source, messages, edited: true } : source;
}

export function archiveAnswer({ conversation, currentId, media, warnings }: Imported, turn: number) {
  const { messages, participants, title, source, edited, excerpt } = conversation;
  const message = messages[turn]!;
  const positions = new Map(messages.map(({ id }, i) => [id, i]));
  const speakers = new Map(participants.map((speaker) => [speaker.id, speaker]));
  const path = branchIds(messages, message.id).map((id) => positions.get(id)!);
  const prompt = path.findLast((i) => i !== turn && speakers.get(messages[i]!.participantId)?.kind === 'human');
  function describe(item: ConversationMessage, index: number) {
    return {
      turn: index,
      speaker: speakers.get(item.participantId)!.displayName,
      text: documentTextWithoutSpoilers(item.body),
      omitted: concealed(item.body.doc),
      attachments: item.attachments?.map((link) => link.title) ?? [],
      references: item.references?.length ?? 0,
    };
  }
  return {
    ...describe(message, turn),
    title,
    source,
    edited,
    excerpt,
    media,
    warnings,
    path,
    date: message.createdAt,
    agent: speakers.get(message.participantId)!.kind === 'agent',
    model: message.generation?.sourceModelName,
    provenance: message.generation?.provenance,
    current: currentId ? branchIds(messages, currentId).includes(message.id) : undefined,
    prompt: prompt === undefined ? undefined : describe(messages[prompt]!, prompt),
    reply: message.replyTo ? positions.get(message.replyTo) : undefined,
  };
}

export type ArchiveAnswer = ReturnType<typeof archiveAnswer>;
