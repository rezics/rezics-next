import { documentTextWithoutSpoilers } from '@rezics/document';
import { readConversations, type ReadOptions } from '@rezics/conversation-export';
import {
  parseConversation,
  projectConversation,
  type Conversation,
  type ConversationSelection,
} from '@rezics/document/conversation';
import { transcriptFile, type TranscriptLabels } from './transcript-file';
import { passageLabel } from '../passage-label';

export type Imported = {
  conversation: Conversation;
  currentId?: string;
  warnings: string[];
  media: number;
};

type Row = {
  index: number;
  title: string;
  source?: string;
  count: number;
  excerpt: string;
  date?: string;
};

export type ArchivePage = {
  query: string;
  page: number;
  total: number;
  pages: number;
  rows: Row[];
};

export type ArchiveRequest =
  | { kind: 'read'; files: File[]; options: ReadOptions }
  | { kind: 'page'; query: string; page: number }
  | { kind: 'open'; index: number }
  | { kind: 'transcript'; conversation: Conversation; selection: ConversationSelection; labels: TranscriptLabels }
  | { kind: 'preview'; conversation: Conversation; selection: ConversationSelection };

export type ArchiveResult =
  | { kind: 'list'; page: ArchivePage; warnings: string[] }
  | { kind: 'item'; item: Imported; index: number; warnings: string[] }
  | { kind: 'preview'; conversation: Conversation }
  | { kind: 'transcript'; text: string; numbers: string }
  | { kind: 'failed' };

// Keep original bytes and unselected records out of React. Only one page of
// summaries or a single chosen native record crosses the worker boundary.
let items: Imported[] = [];
let warnings: string[] = [];
let filter: { term: string; indices: number[] } | undefined;
function page(query: string, page: number): ArchivePage {
  const size = 12;
  const term = query.trim().toLowerCase();
  const rows: Row[] = [];
  if (filter?.term !== term) {
    const indices: number[] = [];
    items.forEach(({ conversation: { title, source } }, index) => {
      if (!term || title.toLowerCase().includes(term) || source?.toLowerCase().includes(term)) indices.push(index);
    });
    filter = { term, indices };
  }
  const total = filter.indices.length;
  for (const index of filter.indices.slice((page - 1) * size, page * size)) {
    const { conversation, currentId } = items[index]!;
    const { title, source, messages } = conversation;
    const turn = messages.find((m) => m.id === currentId) ?? messages[0]!;
    const text = documentTextWithoutSpoilers(turn.body).trim().replace(/\s+/g, ' ');
    rows.push({
      index,
      title,
      count: messages.length,
      excerpt: passageLabel(text),
      ...(source && { source }),
      ...(turn.createdAt && { date: turn.createdAt }),
    });
  }
  return { query, page, total, pages: Math.ceil(total / size), rows };
}

async function respond(request: ArchiveRequest): Promise<ArchiveResult> {
  switch (request.kind) {
    case 'read': {
      const result = await readConversations(request.files, request.options);
      filter = undefined;
      warnings = result.warnings;
      items = result.items.map(({ media, ...item }) => ({ ...item, media: media?.length ?? 0 }));
      if (items.length === 1) return { kind: 'item', item: items[0]!, index: 0, warnings };
      return { kind: 'list', page: page('', 1), warnings };
    }
    case 'page':
      return { kind: 'list', page: page(request.query, request.page), warnings };
    case 'open': {
      const item = items[request.index];
      return item ? { kind: 'item', item, index: request.index, warnings } : { kind: 'failed' };
    }
    case 'transcript':
      return { kind: 'transcript', ...transcriptFile(request.conversation, request.selection, request.labels) };
    case 'preview': {
      const { conversation, selection } = request;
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
