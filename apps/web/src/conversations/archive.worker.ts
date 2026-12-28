import {
  archivePattern,
  archiveText,
  findArchiveTurns,
  readConversations,
  type ArchiveHit,
  type ArchiveFilter,
  type ReadOptions,
} from '@rezics/conversation-export';
import {
  branchIds,
  parseConversation,
  projectConversation,
  type Conversation,
  type ConversationSelection,
} from '@rezics/document/conversation';
import { archiveAnswer, withoutConcealed, type ArchiveAnswer, type PickedTurn } from './archive-answer';
import { transcriptFile, type TranscriptFile, type TranscriptLabels } from './transcript-file';
import { archiveExcerpt } from './archive-occurrence';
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
  repeated: boolean;
  excerpt: { before: string; match?: string; after?: string };
  date?: string;
};

export type ArchivePage = ArchiveFilter & {
  page: number;
  total: number;
  pages: number;
  rows: ArchiveRow[];
};

export type ArchiveRequest =
  | { kind: 'read'; files: File[]; options: ReadOptions }
  | ({ kind: 'page'; page: number } & ArchiveFilter)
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
  | ({ kind: 'transcript' } & TranscriptFile)
  | { kind: 'failed' };

// Keep original bytes and unselected records out of React. Only one page of
// summaries, two visible exchanges or one chosen native record crosses the boundary.
let items: Imported[] = [];
let warnings: string[] = [];
let filter: (ArchiveFilter & { hits: ArchiveHit[] }) | undefined;

function page({ query, phrase, day }: ArchiveFilter, page: number): ArchivePage {
  const size = 12;
  const words = phrase.trim().replace(/\s+/g, ' ');
  const pattern = archivePattern(words);
  if (filter?.query !== query || filter.phrase !== words || filter.day !== day) {
    filter = { query, phrase: words, day, hits: findArchiveTurns(items, { query, phrase: words, day }) };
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
    const text = archiveText(message);
    const match = pattern?.exec(text);
    return {
      position: start + offset,
      index,
      turn,
      title,
      count: messages.length,
      excerpt: match ? archiveExcerpt(text, match.index, match[0].length) : { before: passageLabel(text) },
      repeated: !!(match && pattern?.test(text.slice(match.index + match[0].length))),
      ...(currentId && { current: matched === undefined || branchIds(messages, currentId).includes(message.id) }),
      ...(source && { source }),
      ...(message.createdAt && { date: message.createdAt }),
    };
  });
  return { query, phrase: words, day, page, total, pages: Math.ceil(total / size), rows };
}

async function respond(request: ArchiveRequest): Promise<ArchiveResult> {
  switch (request.kind) {
    case 'read': {
      const result = await readConversations(request.files, request.options);
      filter = undefined;
      warnings = result.warnings;
      items = result.items.map(({ media, ...item }) => ({ ...item, media: media?.length ?? 0 }));
      if (items.length === 1) return { kind: 'item', item: items[0]!, position: 0, warnings };
      return { kind: 'list', page: page({ query: '', phrase: '', day: '' }, 1), warnings };
    }
    case 'page':
      return { kind: 'list', page: page(request, request.page), warnings };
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
