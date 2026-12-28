import type { DocumentNode } from '@rezics/document';
import { projectConversation, type Conversation, type ConversationSelection } from '@rezics/document/conversation';

// Offsets refer to the final string, including its generated headings. A pasted
// heading in a message must never be interpreted as the start of another turn.
export type TranscriptFile = {
  text: string;
  turns: { start: number; source: number; speaker: string; bodyStart: number; bodyEnd: number }[];
};

export type TranscriptLabels = {
  parent: string;
  reply: string;
  edited: string;
  excerpt: string;
  omitted: string;
  spoiler: string;
};

// Only body text crosses this boundary. Never serialize a node, a mark or a link target.
// Footnote labels have already been renumbered by the anonymous projection.
function visibleText(node: DocumentNode, hidden: string): string {
  if (node.attrs?.conceal || node.marks?.some((mark) => mark.type === 'spoiler')) return hidden;
  const parts = node.content?.map((child) => visibleText(child, hidden)) ?? [];
  switch (node.type) {
    case 'text':
      return node.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'horizontalRule':
      return '---';
    case 'paragraph':
    case 'heading':
    case 'codeBlock':
    case 'ruby':
      return parts.join('');
    case 'footnoteReference':
      return '[^' + String(node.attrs?.label) + ']';
    case 'footnoteDefinition':
      return '[^' + String(node.attrs?.label) + '] ' + parts.join('\n');
    case 'tableRow':
      return parts.join('\t');
    case 'bulletList':
      return parts.map((part) => '• ' + part).join('\n');
    case 'orderedList':
      return parts.map((part, i) => Number(node.attrs?.start ?? 1) + i + '. ' + part).join('\n');
    case 'taskItem':
      return (node.attrs?.checked ? '[x] ' : '[ ] ') + parts.join('\n');
    default:
      return parts.join('\n');
  }
}

export function transcriptFile(
  source: Conversation,
  selection: ConversationSelection,
  labels: TranscriptLabels,
): TranscriptFile {
  // Exclude draft-only fields before redaction. An empty replacement for a private model
  // or title must not invalidate an otherwise usable transcript.
  const input: Conversation = {
    version: source.version,
    title: 'TXT',
    participants: source.participants.map(({ id, kind }) => ({ id, kind, displayName: kind })),
    messages: source.messages.map(({ id, participantId, parentId, replyTo, body }) => ({
      id,
      participantId,
      body,
      ...(parentId && { parentId }),
      ...(replyTo && { replyTo }),
    })),
    ...(source.edited && { edited: true }),
    ...(source.excerpt && { excerpt: true }),
  };
  // The native projection requires a nonempty title. Choose a single character
  // that cannot match a literal rule. The title never enters the file.
  const terms = new Set(selection.replacements?.map(({ find }) => find));
  let code = 65;
  while (terms.has(String.fromCharCode(code))) code++;
  const copy = projectConversation(input, { ...selection, title: String.fromCharCode(code), anonymous: true });
  const selected = new Set(selection.messageIds);
  const positions = source.messages.flatMap(({ id }, index) => (selected.has(id) ? [index] : []));
  const speakers = new Map(copy.participants.map((speaker) => [speaker.id, speaker.displayName]));
  const numbers = new Map(copy.messages.map((message, index) => [message.id, index + 1]));
  const omitted = '[' + labels.omitted + ']';
  const edge = (id?: string) => (id ? '#' + numbers.get(id) : omitted);
  const turns: TranscriptFile['turns'] = [];
  const info = [copy.excerpt && labels.excerpt, copy.edited && labels.edited].filter(Boolean);
  let text = info.length ? info.join(' · ') + '\n\n' : '';
  for (const [index, message] of copy.messages.entries()) {
    const original = source.messages[positions[index]!]!;
    const speaker = speakers.get(message.participantId)!;
    const heading = ['#' + (index + 1), speaker];
    if (original.parentId) heading.push(labels.parent + ' ' + edge(message.parentId));
    if (original.replyTo) heading.push(labels.reply + ' ' + edge(message.replyTo));
    const body = visibleText(message.body.doc, '[' + labels.spoiler + ' · ' + labels.omitted + ']');
    if (index) text += '\n';
    const start = text.length;
    text += heading.join(' · ') + '\n';
    const bodyStart = text.length;
    text += body.trim() ? body : omitted;
    turns.push({ speaker, start, source: positions[index]! + 1, bodyStart, bodyEnd: text.length });
    text += '\n';
  }
  return { text, turns };
}
