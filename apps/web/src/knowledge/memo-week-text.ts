import { documentChecklist, documentParagraphs, type DocumentNode } from '@rezics/document';
import type { MemoDetail } from './memo';
import { savedMemoText } from './memo-selection';

export type WeekTaskLabels = { done: string; open: string };

type Branch = { path: string; children: number };

// A weekly account can describe a checklist. It must never instantiate one.
export function weekPassage(detail: MemoDetail, labels?: WeekTaskLabels) {
  const { body } = detail;
  if (!labels || !documentChecklist(body.doc).total) {
    const passage = savedMemoText(detail, detail);
    return passage.state === 'ready' ? { text: passage.text, tasks: false } : null;
  }
  if (body.profile !== 'text') return null;

  const { done, open } = labels;
  const prefixes = new Map<string, string>();
  function visit(node: DocumentNode, parent: Branch): boolean {
    if (node.attrs?.conceal === true || node.marks?.some((mark) => mark.type === 'spoiler')) return false;
    switch (node.type) {
      case 'taskItem': {
        const first = node.content?.[0];
        if (first?.type !== 'paragraph' || typeof first.attrs?.id !== 'string') return false;
        const path = (parent.path ? parent.path + '.' : '') + ++parent.children;
        const status = node.attrs?.checked === true ? done : open;
        prefixes.set(first.attrs.id, path + ' · ' + status + ' — ');
        parent = { path, children: 0 };
        break;
      }
      case 'paragraph':
      case 'heading':
      case 'codeBlock': {
        // A continuation can come after a nested list. Keep its original parent.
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

  if (!visit(body.doc, { path: '', children: 0 })) return null;
  const text = documentParagraphs(body)
    .map(({ id, text }) => (prefixes.get(id) ?? '') + text)
    .join('\n');
  if (text.includes('\r') || text.includes('\0') || /[\uD800-\uDFFF]/u.test(text)) return null;
  return { text, tasks: true };
}
