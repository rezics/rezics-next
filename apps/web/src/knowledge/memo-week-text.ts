import { documentParagraphs, type DocumentNode } from '@rezics/document';
import type { MemoDetail } from './memo';

export type WeekTaskLabels = { done: string; open: string };

export type WeekTask = { path: string; lines: string[]; parent: string };
type Branch = { path: string; children: number; item?: WeekTask };

// A weekly account can describe a checklist. It must never instantiate one.
export function weekPassage(detail: MemoDetail, labels?: WeekTaskLabels, open?: WeekTask[]) {
  const { body } = detail;
  if (body.profile !== 'text') return null;

  const parts: { text: string; tasks: boolean }[] = [];
  const paragraphs = documentParagraphs(body);
  let cursor = 0;
  let tasks = false;
  const prefixes = new Map<string, string>();
  function visit(node: DocumentNode, parent: Branch): boolean {
    if (node.attrs?.conceal === true || node.marks?.some((mark) => mark.type === 'spoiler')) return false;
    switch (node.type) {
      case 'taskItem': {
        if (!labels) return false;
        tasks = true;
        const first = node.content?.[0];
        if (first?.type !== 'paragraph' || typeof first.attrs?.id !== 'string') return false;
        const path = (parent.path ? parent.path + '.' : '') + ++parent.children;
        const status = node.attrs?.checked === true ? labels.done : labels.open;
        prefixes.set(first.attrs.id, path + ' · ' + status + ' — ');
        // Preserve the occurrence even for identical children. Parent wording stays in the picker.
        const item: WeekTask = { path, lines: [], parent: parent.item?.lines[0] ?? '' };
        if (node.attrs?.checked !== true) open?.push(item);
        parent = { path, children: 0, item };
        break;
      }
      case 'paragraph':
      case 'heading':
      case 'codeBlock': {
        // A continuation can come after a nested list. Keep its original parent.
        if (open && parent.item) parent.item.lines.push(paragraphs[cursor]!.text);
        cursor++;
        const id = node.attrs?.id;
        if (parent.path && typeof id === 'string' && !prefixes.has(id)) prefixes.set(id, parent.path + ' ↳ ');
        break;
      }
      case 'doc':
      case 'taskList':
      case 'blockquote':
      case 'bulletList':
      case 'orderedList':
      case 'listItem':
      case 'hardBreak':
      case 'text':
        break;
      default:
        return false;
    }
    return (node.content ?? []).every((child) => visit(child, parent));
  }

  // Each top-level block is indivisible. Keep every child and continuation in its own list.
  const root = { path: '', children: 0 };
  let spaces: string[] = [];
  if (body.doc.attrs?.conceal === true || body.doc.marks?.some((mark) => mark.type === 'spoiler')) return null;
  for (const block of body.doc.content ?? []) {
    const start = cursor;
    tasks = false;
    if (!visit(block, root)) return null;
    const text = paragraphs
      .slice(start, cursor)
      .map(({ id, text }) => (prefixes.get(id) ?? '') + text)
      .join('\n');
    if (text.includes('\r') || text.includes('\0') || /[\uD800-\uDFFF]/u.test(text)) return null;
    if (!text.trim()) {
      spaces.push(text);
      continue;
    }
    parts.push({ text: [...spaces, text].join('\n'), tasks });
    spaces = [];
  }
  const last = parts.at(-1);
  if (!last || cursor !== paragraphs.length) return null;
  if (spaces.length) last.text += '\n' + spaces.join('\n');
  return parts;
}
