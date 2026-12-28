import {
  documentVersion,
  normalizeDocument,
  serializeDocument,
  withDocumentIds,
  type DocumentNode,
} from '@rezics/document';
import type { WeekSource } from './memo-week';

export type WeekPlanInput = {
  note: string;
  chosen: Set<string>;
};

export function planEntries(sources: WeekSource[], caption: (date: string) => string) {
  return sources.flatMap((source, index) => {
    const origin = caption(source.date);
    return source.open.flatMap(({ path, parent, lines }) => {
      const text = lines.join('\n');
      return text.trim() ? [{ source, index, origin, path, parent, text, key: source.id + '/' + path }] : [];
    });
  });
}

type PlanEntry = ReturnType<typeof planEntries>[number];

function paragraph(line: string): DocumentNode {
  return { type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] };
}

// Dates identify source captures. The writer chooses the new memo's wording and save time.
export function composePlan(title: string, note: string, entries: PlanEntry[]) {
  if (!entries.length) return;
  const content: DocumentNode[] = [paragraph(title)];
  let length = title.length;
  let lines = 1;
  function include(text: string) {
    length += text.length + 1;
    if (length > 64_000) return false;
    lines += text.split('\n').length;
    return lines <= 1000;
  }
  if (note) {
    if (!include(note)) return;
    content.push(...note.split('\n').map(paragraph));
  }
  let previous: WeekSource | undefined;
  let list: DocumentNode[] = [];
  for (const { source, origin, text } of entries) {
    if (source !== previous) {
      if (!include(origin)) return;
      list = [];
      content.push(paragraph(origin), { type: 'taskList', content: list });
      previous = source;
    }
    if (!include(text)) return;
    list.push({ type: 'taskItem', attrs: { checked: false }, content: text.split('\n').map(paragraph) });
  }
  try {
    const body = normalizeDocument({
      version: documentVersion,
      profile: 'text',
      doc: withDocumentIds({ type: 'doc', content }),
    });
    if (new TextEncoder().encode(serializeDocument(body)).byteLength <= 2 * 1024 * 1024) return body;
  } catch {
    return;
  }
}
