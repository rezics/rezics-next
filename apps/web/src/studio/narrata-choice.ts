import { documentText, type DocumentSnapshot } from '@rezics/document';
import type { DocumentExtensionOccurrence } from '@rezics/editor';
import {
  choiceDefinition,
  isChoice,
  newChoiceId,
  newOptionId,
  readChoice,
  type Choice,
  type ChoiceOption,
} from '@rezics/narrata';
import { passageLabel } from '../passage-label';
import { bookTocRows } from './book-toc';
import type { BookStructure } from './contract';
import type { HostedOutlineWindowNative, HostedOutlineWindowPage } from './hosted-contract';

export type ChoiceOutline =
  | BookStructure
  | {
      catalogueId: string;
      revision: string;
      native: HostedOutlineWindowNative;
    };

export function editorChoice({ inline, id, definition, version, payload }: DocumentExtensionOccurrence) {
  return !inline && id && definition === choiceDefinition && version === '1' && isChoice(payload) ? payload : null;
}

export function newOption(): ChoiceOption {
  return { id: newOptionId(), label: '', outcome: { kind: 'continue' } };
}

export function newChoice(): Choice {
  return { choicePointId: newChoiceId(), options: [newOption(), newOption()] };
}

/** Optional text lives only in this body language. Changing it keeps the original executable identities. */
export function choiceValue(choice: Choice): Choice {
  return {
    ...choice,
    options: choice.options.map(({ label, reply, disabledReason, ...option }) => ({
      ...option,
      label: label.trim(),
      ...(reply?.trim() ? { reply: reply.trim() } : {}),
      ...(disabledReason?.trim() ? { disabledReason: disabledReason.trim() } : {}),
    })),
  };
}

export function choiceAnchors(body: DocumentSnapshot, markerId: string) {
  const blocks = body.doc.content ?? [];
  const index = blocks.findIndex((node) => node.attrs?.id === markerId);
  if (index < 0) return null;
  return {
    after: String(blocks[index - 1]?.attrs?.id ?? ''),
    anchors: blocks.flatMap((node, position) => {
      const id = node.attrs?.id;
      if (typeof id !== 'string' || id === markerId) return [];
      const text =
        readChoice(node)
          ?.options.map((o) => o.label)
          .join(' / ') ?? documentText({ ...body, doc: { type: 'doc', content: [node] } });
      return [
        {
          id,
          position: position + 1,
          blank: node.type === 'paragraph' && !node.content?.length,
          text: passageLabel(text.trim().replace(/\s+/g, ' ')),
        },
      ];
    }),
  };
}

export type Destination = { id: string; number: number; title: string; path: string };
export type ChapterIndex = {
  chapters: Destination[];
  parts: Map<string, string>;
  count: number;
  next: string | null;
  cursors: Set<string>;
};

/** A partial author stream never becomes a replacement outline. Keep only titles and stable addresses. */
export function chapterIndex(outline: ChoiceOutline): ChapterIndex {
  const index: ChapterIndex = { chapters: [], parts: new Map(), count: 0, next: null, cursors: new Set() };
  if ('placements' in outline) {
    for (const { placement } of bookTocRows(outline)) {
      const { occurrenceId, parentOccurrenceId, title, target } = placement;
      append(index, target.kind, occurrenceId, parentOccurrenceId, title);
    }
  }
  return index;
}

function append(index: ChapterIndex, kind: 'part' | 'chapter', id: string, parentId: string | null, title?: string) {
  const path = (parentId && index.parts.get(parentId)) || '';
  if (kind === 'part') {
    if (title) index.parts.set(id, path ? path + ' / ' + title : title);
  } else {
    index.count++;
    if (title) index.chapters.push({ id, number: index.count, path, title });
  }
}

export function appendChapterPage(previous: ChapterIndex, page: HostedOutlineWindowPage): ChapterIndex {
  const index = {
    ...previous,
    chapters: [...previous.chapters],
    parts: new Map(previous.parts),
    next: page.nextCursor,
    cursors: new Set(previous.cursors),
  };
  if (index.next) index.cursors.add(index.next);
  for (const item of page.items) {
    append(
      index,
      item.kind,
      item.occurrenceId,
      item.parentId,
      item.availability === 'available' ? item.title : undefined,
    );
  }
  return index;
}
