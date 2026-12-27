import { documentTextWithoutSpoilers } from '@rezics/document';
import { readConversations, type ReadOptions } from '@rezics/conversation-export';
import {
  branchIds,
  parseConversation,
  projectConversation,
  type Conversation,
  type ConversationSelection,
} from '@rezics/document/conversation';
import { archiveAnswer, withoutConcealed, type ArchiveAnswer, type PickedTurn } from './archive-answer';
import { transcriptFile, type TranscriptLabels } from './transcript-file';
import { passageLabel } from '../passage-label';

export type Imported = {
  conversation: Conversation;
  currentId?: string;
  warnings: string[];
  media: number;
};

export type ArchiveRow = {
  position: number;
  turn: number;
  current?: boolean;
  index: number;
  title: string;
  source?: string;
  count: number;
  excerpt: { before: string; match?: string; after?: string };
  date?: string;
};

export type ArchivePage = {
  query: string;
  phrase: string;
  page: number;
  total: number;
  pages: number;
  rows: ArchiveRow[];
};

export type ArchiveRequest =
  | { kind: 'read'; files: File[]; options: ReadOptions }
  | { kind: 'page'; query: string; phrase: string; page: number }
  | { kind: 'open'; position: number }
  | { kind: 'compare'; first: PickedTurn; second: PickedTurn }
  | { kind: 'review'; index: number; turns: number[] }
  | { kind: 'transcript'; conversation: Conversation; selection: ConversationSelection; labels: TranscriptLabels }
  | { kind: 'preview'; conversation: Conversation; selection: ConversationSelection; visibleOnly?: boolean };

export type ArchiveResult =
  | { kind: 'list'; page: ArchivePage; warnings: string[] }
  | { kind: 'comparison'; answers: [ArchiveAnswer, ArchiveAnswer] }
  | { kind: 'item'; item: Imported; position: number; warnings: string[]; review?: { index: number; turns: number[] } }
  | { kind: 'preview'; conversation: Conversation }
  | { kind: 'transcript'; text: string; numbers: string }
  | { kind: 'failed' };

// Keep original bytes and unselected records out of React. Only one page of
// summaries, two visible exchanges or one chosen native record crosses the boundary.
let items: Imported[] = [];
let warnings: string[] = [];
type Hit = { index: number; turn?: number };
let filter: { term: string; phrase: string; hits: Hit[] } | undefined;

function visibleText(turn: Conversation['messages'][number]) {
  return documentTextWithoutSpoilers(turn.body).trim().replace(/\s+/g, ' ');
}

// Keep the matched words in context even when both ends of a long message are identical.
function excerpt(text: string, pattern: RegExp | undefined) {
  const match = pattern?.exec(text);
  if (!match) return { before: passageLabel(text) };
  const start = Math.max(0, match.index - 32);
  const end = match.index + match[0].length;
  return {
    before: (start ? '…' : '') + text.slice(start, match.index).replace(/^[\uDC00-\uDFFF]/u, ''),
    match: match[0],
    after: text.slice(end, end + 48).replace(/[\uD800-\uDBFF]$/u, '') + (end + 48 < text.length ? '…' : ''),
  };
}

function page(query: string, phrase: string, page: number): ArchivePage {
  const size = 12;
  const term = query.trim().toLowerCase();
  const words = phrase.trim().replace(/\s+/g, ' ');
  const pattern = words ? new RegExp(RegExp.escape(words), 'iu') : undefined;
  // Cache positions, never a second copy of the archive's text. A repeated
  // phrase in one message is one result. Siblings are separate decisions.
  if (filter?.term !== term || filter.phrase !== words) {
    const hits: Hit[] = [];
    items.forEach(({ conversation: { title, source, messages } }, index) => {
      if (term && !title.toLowerCase().includes(term) && !source?.toLowerCase().includes(term)) return;
      if (!pattern) {
        hits.push({ index });
        return;
      }
      messages.forEach((message, turn) => {
        if (pattern.test(visibleText(message))) hits.push({ index, turn });
      });
    });
    filter = { term, phrase: words, hits };
  }
  const total = filter.hits.length;
  const start = (page - 1) * size;
  const rows = filter.hits.slice(start, start + size).map(({ index, turn: matched }, offset) => {
    const {
      conversation: { title, source, messages },
      currentId,
    } = items[index]!;
    // Resolve the default excerpt only for the displayed page.
    const target = matched ?? messages.findIndex((message) => message.id === currentId);
    const turn = Math.max(0, target);
    const message = messages[turn]!;
    return {
      position: start + offset,
      index,
      turn,
      title,
      count: messages.length,
      excerpt: excerpt(visibleText(message), pattern),
      ...(currentId && { current: !pattern || branchIds(messages, currentId).includes(message.id) }),
      ...(source && { source }),
      ...(message.createdAt && { date: message.createdAt }),
    };
  });
  return { query, phrase: words, page, total, pages: Math.ceil(total / size), rows };
}

async function respond(request: ArchiveRequest): Promise<ArchiveResult> {
  switch (request.kind) {
    case 'read': {
      const result = await readConversations(request.files, request.options);
      filter = undefined;
      warnings = result.warnings;
      items = result.items.map(({ media, ...item }) => ({ ...item, media: media?.length ?? 0 }));
      if (items.length === 1) return { kind: 'item', item: items[0]!, position: 0, warnings };
      return { kind: 'list', page: page('', '', 1), warnings };
    }
    case 'page':
      return { kind: 'list', page: page(request.query, request.phrase, request.page), warnings };
    case 'open': {
      const hit = filter?.hits[request.position];
      const item = hit && items[hit.index];
      return item ? { kind: 'item', item, position: request.position, warnings } : { kind: 'failed' };
    }
    case 'compare': {
      const { first, second } = request;
      if (first.index === second.index) return { kind: 'failed' };
      return {
        kind: 'comparison',
        answers: [archiveAnswer(items[first.index]!, first.turn), archiveAnswer(items[second.index]!, second.turn)],
      };
    }
    case 'review':
      return {
        kind: 'item',
        item: items[request.index]!,
        position: 0,
        review: { index: request.index, turns: request.turns },
        warnings,
      };
    case 'transcript':
      return { kind: 'transcript', ...transcriptFile(request.conversation, request.selection, request.labels) };
    case 'preview': {
      const { selection } = request;
      const conversation = request.visibleOnly
        ? withoutConcealed(request.conversation, selection.messageIds)
        : request.conversation;
      // Native round trips keep even silent addressees when no projection was requested.
      const whole =
        !selection.anonymous &&
        !selection.replacements?.length &&
        selection.messageIds.length === conversation.messages.length &&
        selection.messageIds.every((id, index) => conversation.messages[index]!.id === id);
      const reviewed = whole
        ? parseConversation({ ...conversation, title: selection.title, ...(selection.edited && { edited: true }) })
        : projectConversation(conversation, selection);
      return { kind: 'preview', conversation: reviewed };
    }
  }
}

self.onmessage = async ({ data }: MessageEvent<ArchiveRequest>) => {
  try {
    self.postMessage(await respond(data));
  } catch {
    self.postMessage({ kind: 'failed' });
  }
};
