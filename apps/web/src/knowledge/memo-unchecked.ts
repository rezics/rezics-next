import { documentChecklist, schemaForProfile } from '@rezics/document';
import type { EditorPassage } from '@rezics/editor';
import { memoCapturedAt, type MemoDetail, type MemoSummary } from './memo';
import { searchableMemoText } from './memo-selection';

export const taskPageSize = 5;
type Instruction = { number: number; parent?: string; passage?: EditorPassage };

function short(text: string, limit: number) {
  return text.length > limit ? text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '') + '…' : text;
}

// Rebuild positions from this exact saved head. A changed head never inherits an old text range.
export function uncheckedPage(row: MemoSummary, detail: MemoDetail, start: number) {
  if (row.memoId !== detail.memoId || memoCapturedAt(row) !== memoCapturedAt(detail)) return 'missing' as const;
  const visible = searchableMemoText(detail, detail);
  if (visible.state !== 'ready') return 'unsupported' as const;
  const { versionId, revisionId, body } = detail;
  const updated = versionId !== row.versionId || revisionId !== row.revisionId;
  const { open, total } = documentChecklist(body.doc);
  const offset = Math.min(start, Math.floor(Math.max(0, open - 1) / taskPageSize) * taskPageSize);
  const items: Instruction[] = [];
  const doc = schemaForProfile(body.profile).nodeFromJSON(body.doc);
  let number = 0;
  let seen = 0;
  doc.descendants((node, pos) => {
    if (items.length === taskPageSize) return false;
    if (node.type.name !== 'taskItem') return;
    // Count checked siblings too, so completing one of two identical lines keeps the other identifiable.
    number++;
    if (node.attrs.checked === true || seen++ < offset) return;
    const item: Instruction = { number };
    items.push(item);
    const at = doc.resolve(pos);
    for (let depth = at.depth; depth > 0; depth--) {
      const ancestor = at.node(depth);
      if (ancestor.type.name !== 'taskItem') continue;
      const label = ancestor.firstChild;
      if (label) item.parent = short(label.textBetween(0, Math.min(49, label.content.size), ' ', ' '), 48);
      break;
    }
    // Select one contiguous run, including marked words. Never borrow a nested child's instruction.
    node.descendants((child, relative) => {
      if (item.passage || child.type.name === 'taskItem') return false;
      if (!child.isTextblock) return;
      const line = child.textBetween(0, child.content.size, '\n', '\n');
      const first = line.search(/\S/u);
      if (first < 0) return false;
      const end = line.indexOf('\n', first);
      const run = line.slice(first, end < 0 ? undefined : end).trimEnd();
      const text = run.slice(0, 160).replace(/[\uD800-\uDBFF]$/, '');
      const from = pos + 2 + relative + first;
      const after = text.length < run.length || end >= 0 || relative + child.nodeSize < node.content.size ? '…' : '';
      item.passage = { from, to: from + text.length, text, before: '', after };
      return false;
    });
  });
  const title = short(visible.text.trimStart().split('\n', 1)[0] ?? '', 64);
  return { title, updated, versionId, revisionId, items, offset, open, total };
}
