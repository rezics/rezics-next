import { documentChecklist, schemaForProfile } from '@rezics/document';
import { findSnapshotPassages, type EditorPassage } from '@rezics/editor';
import type { MemoDetail, MemoSummary } from './memo';
import { searchableMemoText } from './memo-selection';

type Context = Pick<EditorPassage, 'before' | 'text' | 'after'>;
type Passage = EditorPassage & { location?: 'open' | 'done' | 'prose'; parentTask?: string };
type Cursor = { start: number; offset: number; previous?: Cursor };
export type Destination = { cursor: Cursor; index: number; count: { seen: number; complete: boolean } };
export const firstMatch: Destination = {
  cursor: { start: 0, offset: 0 },
  index: 0,
  count: { seen: 0, complete: false },
};
export type MatchPage = Destination & {
  passages: Passage[];
  next: number | null;
};
export type Preview = MatchPage | Context | 'changed' | 'unsupported';

const pageSize = 12;

// Keep only positions for earlier batches. Re-read the saved head in either direction.
export function step(page: MatchPage, by: -1 | 1): Destination | undefined {
  const { index, passages, cursor, count } = page;
  if (index + by < 0) return cursor.previous && { cursor: cursor.previous, index: pageSize - 1, count };
  if (index + by < passages.length) return { cursor, index: index + by, count };
  return nextGroup(page);
}

export function nextGroup(page: MatchPage): Destination | undefined {
  const { cursor, passages, next, count } = page;
  if (next === null) return;
  return { cursor: { start: next, offset: cursor.offset + passages.length, previous: cursor }, index: 0, count };
}

// Match the private projection in Kernel memos/organization.ts. Only exact editor runs can take a selection.
export function preview(row: MemoSummary, detail: MemoDetail, query: string, target: Destination): Preview {
  const saved = searchableMemoText(row, detail);
  if (saved.state !== 'ready') return saved.state === 'stale' ? 'changed' : 'unsupported';
  const phrase = query.trim().replace(/\s+/gu, ' ');
  const term = phrase.toLowerCase();
  const visible = saved.text.trim().replace(/\s+/gu, ' ');
  const folded = visible.toLowerCase();
  const index = folded.indexOf(term);
  if (!term || index < 0) return 'changed';

  const { cursor } = target;
  const { passages: matches, next } = findSnapshotPassages(detail.body, phrase, cursor.start, pageSize);
  const passages: Passage[] = matches;
  if (passages[target.index] && passages.every((hit) => hit.text.toLowerCase() === term)) {
    describePassages(detail, passages);
    const seen = cursor.offset + passages.length;
    const count = seen > target.count.seen ? { seen, complete: next === null } : target.count;
    return { ...target, passages, next, count };
  }

  // A phrase can bridge paragraphs, repeated whitespace or a case expansion.
  const line = folded.length === visible.length ? visible : folded;
  const end = index + term.length;
  return {
    before: index > 48 ? '…' + line.slice(index - 48, index).replace(/^[\uDC00-\uDFFF]/, '') : line.slice(0, index),
    text: line.slice(index, end),
    after: end + 60 < line.length ? line.slice(end, end + 60).replace(/[\uD800-\uDBFF]$/, '') + '…' : line.slice(end),
  };
}

function describePassages(detail: MemoDetail, passages: Passage[]) {
  const hasTasks = documentChecklist(detail.body.doc).total > 0;
  if (!hasTasks && passages.every((hit) => hit.before)) return;
  const doc = schemaForProfile(detail.body.profile).nodeFromJSON(detail.body.doc);
  for (const hit of passages) {
    if (hasTasks) {
      const position = doc.resolve(hit.from);
      hit.location = 'prose';
      // The closest task owns the words. Its parent supplies context only.
      for (let depth = position.depth; depth > 0; depth--) {
        const item = position.node(depth);
        if (item.type.name !== 'taskItem') continue;
        if (hit.location === 'prose') {
          hit.location = item.attrs.checked === true ? 'done' : 'open';
          continue;
        }
        const title = item.firstChild;
        if (title) {
          const end = Math.min(title.content.size, 48);
          const label = title.textBetween(0, end, ' ', ' ');
          hit.parentTask = end < title.content.size ? label.replace(/[\uD800-\uDBFF]$/, '') + '…' : label;
        }
        break;
      }
      if (hit.location !== 'prose') continue;
      // A preceding checkbox is not a heading for a paragraph outside the list.
      const parent = position.depth - 1;
      const index = position.index(parent);
      if (!index || !position.node(parent).child(index - 1).isTextblock) continue;
    }
    // The same line can repeat verbatim under different headings.
    if (hit.before) continue;
    const previous = doc
      .textBetween(Math.max(0, hit.from - 50), hit.from, '\n', '\n')
      .trimEnd()
      .split('\n')
      .at(-1);
    if (previous) {
      const prefix = previous.length > 48 ? '…' + previous.slice(-48) : previous;
      hit.before = prefix.replace(/^(…?)[\uDC00-\uDFFF]/, '$1') + '\n';
    }
  }
}
