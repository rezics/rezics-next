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
import type { HostedOutlineWindowNative } from './hosted-contract';
import { outlineChapters, type DraftChapter, type OutlinePosition } from './outline-chapters';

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

function destinations(structure: BookStructure) {
  const chapters: Destination[] = [];
  const parts = new Map<string, string>();
  for (const { placement, ancestors } of bookTocRows(structure)) {
    const { occurrenceId: id, title, target } = placement;
    if (target.kind === 'part') parts.set(id, title);
    else
      chapters.push({
        id,
        title,
        number: chapters.length + 1,
        path: ancestors.map((part) => parts.get(part)).join(' / '),
      });
  }
  return chapters;
}

export function destinationLabel(chapter: Destination) {
  return (chapter.number ? chapter.number + '. ' : '') + chapter.title;
}

function destination({ occurrenceId, title, path, number }: DraftChapter): Destination {
  return { id: occurrenceId, title, path, number };
}

/** Share captions for visible references, never a picker's cursor. Every list owns its own position. */
export function chapterDestinations(outline: ChoiceOutline) {
  const complete = 'placements' in outline ? destinations(outline) : undefined;
  let active = outline;
  let added: Destination | undefined;
  const listeners = new Map<() => void, readonly string[]>();
  let labels = new Map<string, Destination>(complete?.map((chapter) => [chapter.id, chapter]));
  let total = complete?.length;

  function remember(rows: Destination[]) {
    const next = new Map<string, Destination>();
    for (const ids of listeners.values()) {
      for (const id of ids) {
        const previous = labels.get(id);
        if (previous) next.set(id, previous);
      }
    }
    for (const chapter of rows) next.set(chapter.id, chapter);
    if (added) {
      added = next.get(added.id) ?? added;
      next.set(added.id, added);
    }
    labels = next;
    for (const notify of [...listeners.keys()]) notify();
  }

  return {
    get outline() {
      return active;
    },
    complete,
    get added() {
      return added;
    },
    append({ title, revisionId, occurrenceId }: { title: string; revisionId: string; occurrenceId: string }) {
      if (!('native' in active)) return;
      active = { ...active, revision: revisionId };
      added = { title, id: occurrenceId, path: '', number: total === undefined ? 0 : ++total };
      remember([]);
    },
    observe(revision: string, items: DraftChapter[]) {
      if (!complete && revision === active.revision) remember(items.map(destination));
    },
    async page(cursor: string | null, signal: AbortSignal, position?: OutlinePosition) {
      const outline = active;
      if (!('native' in outline)) throw new Error('The outline is already complete');
      const revision = {
        catalogueId: outline.catalogueId,
        revisionId: outline.revision,
        kind: 'structure' as const,
        sourceRevisionId: null,
      };
      const result = await outline.native.readOutlineWindow({ revision, cursor }, signal);
      signal.throwIfAborted();
      if (outline !== active || !result.ok) throw new Error('Outline unavailable');
      const page = outlineChapters(outline, result.value, position);
      return { ...page, items: page.items.map(destination) };
    },
    rememberPage({
      items,
      position,
      nextCursor,
    }: {
      items: Destination[];
      position?: OutlinePosition;
      nextCursor: string | null;
    }) {
      if (!nextCursor && position) total = position.number;
      remember(items);
    },
    subscribe(notify: () => void, ids: readonly string[]) {
      listeners.set(notify, ids);
      return () => {
        listeners.delete(notify);
      };
    },
    labels: () => labels,
  };
}
