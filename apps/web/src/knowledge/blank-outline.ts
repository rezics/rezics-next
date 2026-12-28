import {
  documentVersion,
  normalizeDocument,
  withDocumentIds,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import type { PageExcerpt } from './extract-page';

export type Prompt = {
  label: string;
  level: number | undefined;
  parent: number | undefined;
  depth: number;
  selected: boolean;
  answer: string;
};
export type Outline = {
  rows: Prompt[];
  step: 'choose' | 'edit' | 'preview';
  preview?: DocumentSnapshot;
};

// Read only the visible first line, never a continuation, a mark or an attribute.
// A colon starts a filled field. A question ends at its question mark.
function label(node: DocumentNode | undefined) {
  if (node?.type !== 'heading' && node?.type !== 'paragraph') return;
  let text = '';
  for (const part of node.content ?? []) {
    if (part.type === 'hardBreak') break;
    if (part.type !== 'text') return;
    text += part.text;
  }
  const phrase = text.split(/[:：\r\n]|(?<=[?？])/u, 1)[0]!.trim();
  if (!phrase || phrase.length > 160 || /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u.test(phrase)) return;
  return phrase.replace(/\s+/gu, ' ');
}

// Only called with the admitted section. Refuse an ambiguous tree rather than reparenting children.
export function outlineRows(excerpt: PageExcerpt): Prompt[] | undefined {
  if (excerpt.selection || excerpt.body.doc.content?.[0]?.type !== 'heading') return;
  return promptRows(excerpt.body.doc, true);
}

// Memos supply a new date heading. Keep task ancestry independent of surrounding prose.
export function checklistRows(doc: DocumentNode, total: number) {
  if (total > 64) return;
  const rows = promptRows(doc, false);
  // Refuse tasks inside quotes or other containers whose context we would lose.
  if (rows?.length === total && rows.every((row) => row.depth <= 5)) return rows;
}

function promptRows(doc: DocumentNode, includeHeadings: boolean) {
  const rows: Prompt[] = [];
  const headings: number[] = [];
  function append(node: DocumentNode | undefined, parent?: number, level?: number) {
    const phrase = label(node);
    if (!phrase || rows.length >= 64) return;
    const depth = parent === undefined ? 0 : rows[parent]!.depth + 1;
    return rows.push({ label: phrase, level, parent, depth, selected: false, answer: '' }) - 1;
  }
  function tasks(list: DocumentNode, parent?: number): boolean {
    for (const item of list.content ?? []) {
      const index = append(item.content?.[0], parent);
      if (index === undefined) return false;
      for (const child of item.content ?? []) {
        if (child.type === 'taskList' && !tasks(child, index)) return false;
      }
    }
    return true;
  }
  for (const block of doc.content ?? []) {
    if (includeHeadings && block.type === 'heading') {
      const level = Number(block.attrs?.level);
      while (headings.length && rows[headings.at(-1)!]!.level! >= level) headings.pop();
      const index = append(block, headings.at(-1), level);
      if (index === undefined) return;
      headings.push(index);
    } else if (block.type === 'taskList' && !tasks(block, headings.at(-1))) return;
  }
  return rows;
}

export function choosePrompt(rows: Prompt[], index: number, selected: boolean) {
  const next = rows.slice();
  for (let i = index; i < rows.length; i++) {
    const row = rows[i]!;
    if (i !== index && row.depth <= rows[index]!.depth) break;
    if (i === index || !selected) next[i] = { ...row, selected };
  }
  return next;
}

function paragraph(text: string): DocumentNode {
  const content: DocumentNode[] = [];
  for (const line of text.split('\n')) {
    if (line) content.push({ type: 'text', text: line });
    content.push({ type: 'hardBreak' });
  }
  content.pop();
  return { type: 'paragraph', content };
}

export function promptBlocks(rows: Prompt[], includeAnswers: boolean) {
  const content: DocumentNode[] = [];
  const containers = new Map<number, DocumentNode[]>();
  for (const [index, row] of rows.entries()) {
    if (!row.selected) continue;
    const parent = row.parent === undefined ? content : containers.get(row.parent);
    if (!parent) return;
    if (row.level) {
      content.push(
        { type: 'heading', attrs: { level: row.level }, content: [{ type: 'text', text: row.label }] },
        paragraph(row.answer),
      );
      containers.set(index, content);
    } else {
      if (parent.at(-1)?.type !== 'taskList') parent.push({ type: 'taskList', content: [] });
      const item = [paragraph(row.label)];
      if (includeAnswers) item.push(paragraph(row.answer));
      parent.at(-1)!.content!.push({ type: 'taskItem', attrs: { checked: false }, content: item });
      containers.set(index, item);
    }
  }
  return content;
}

export function outlineBody(rows: Prompt[]) {
  const content = promptBlocks(rows, true);
  if (!content?.length) return;
  try {
    return normalizeDocument({
      version: documentVersion,
      profile: 'blocks',
      doc: withDocumentIds({ type: 'doc', content }),
    });
  } catch {
    return;
  }
}
