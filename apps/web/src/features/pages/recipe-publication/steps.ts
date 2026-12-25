import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import { stepLocator } from '../../../subject/step-locator';

export type Instruction = { locator: string; ordinal: number; text: string; language: string };

/** Match DocumentBody's identified text blocks. Blank lines, notes, headings and hidden material are not steps. */
export function instructionBlocks(document: DocumentSnapshot, language: string) {
  const blocks = new Map<string, Instruction>();
  function collect(node: DocumentNode) {
    if (
      node.type === 'footnoteDefinition' ||
      node.attrs?.conceal ||
      node.marks?.some((mark) => mark.type === 'spoiler')
    )
      return;
    if (node.type === 'paragraph') {
      const id = node.attrs?.id;
      if (typeof id !== 'string') return;
      const locator = stepLocator(`step:${language}:${id}`);
      if (
        !locator ||
        node.content?.some((part) => part.attrs?.conceal || part.marks?.some((mark) => mark.type === 'spoiler'))
      )
        return;
      const text = (node.content ?? [])
        .map((part) => (part.type === 'hardBreak' ? '\n' : (part.text ?? '')))
        .join('')
        .trim();
      if (text) blocks.set(id, { locator, ordinal: blocks.size + 1, text, language });
      return;
    }
    if (['doc', 'orderedList', 'bulletList', 'listItem', 'taskList', 'taskItem'].includes(node.type))
      node.content?.forEach(collect);
  }
  collect(document.doc);
  return blocks;
}
