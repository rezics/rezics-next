import { fromMarkdownWithTasks, type DocumentSnapshot } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { matchesBlockMarkdown } from './editor-block-source.ts';
import { prepareBlockInsertion } from './editor-extension-commands.ts';

export function prepareMarkdownInsertion(editor: Editor, isCurrent: () => boolean) {
  const insert = prepareBlockInsertion(editor, isCurrent, null, { rootCaret: true });
  if (!insert) return null;
  const { selection, doc } = editor.state;
  const block = selection.$from.parent;
  if (block.type.name !== 'paragraph' || block.content.size || !block.attrs.id) return null;
  return {
    number: selection.$from.index(0) + 1,
    current: () =>
      isCurrent() && !editor.isDestroyed && doc === editor.state.doc && selection.eq(editor.state.selection),
    apply(body: DocumentSnapshot) {
      if (!insert(body)) return false;
      // The insertion closes the preceding event. Keep subsequent typing in its own event too.
      if (!editor.isDestroyed) editor.view.dispatch(closeHistory(editor.state.tr));
      return true;
    },
  };
}

// Account for every nonblank source line. A successful CommonMark parse alone can
// consume a reference definition, join lines or close a truncated fence at EOF.
function accountedFor(document: Node, lines: string[]): boolean {
  let line = 0;
  function nextLine() {
    while (line < lines.length && /^[ \t]*$/u.test(lines[line]!)) line++;
    return lines[line++];
  }
  for (let i = 0; i < document.childCount; i++) {
    const block = document.child(i);
    if (block.type.name === 'bulletList' || block.type.name === 'taskList') {
      for (let j = 0; j < block.childCount; j++) {
        const item = block.child(j);
        const bullet = /^[-*+] (.+)$/u.exec(nextLine() ?? '');
        if (!bullet || item.childCount !== 1) return false;
        let text = bullet[1]!;
        if (item.type.name === 'taskItem') {
          const marker = /^\[([ xX])\] /u.exec(text);
          if (!marker || item.attrs.checked !== (marker[1] !== ' ')) return false;
          text = text.slice(marker[0].length);
        }
        if (!matchesBlockMarkdown(item.child(0), text)) return false;
      }
    } else {
      let source = nextLine();
      if (!source) return false;
      if (block.type.name === 'codeBlock') {
        // Compare the complete fence including its exact body and language.
        const start = line - 1;
        line += (block.textContent ? block.textContent.split('\n').length : 0) + 1;
        source = lines.slice(start, line).join('\n');
      }
      if (!matchesBlockMarkdown(block, source)) return false;
    }
  }
  return nextLine() === undefined;
}

const characterLimit = 16_384;
const lineLimit = 256;

export function reviewMarkdown(editor: Editor, source: string): DocumentSnapshot | 'markdownLimit' | 'markdownInvalid' {
  // Bound the allocation before counting code points in the user's selection.
  if (
    source.length > 2 * characterLimit ||
    (source.length > characterLimit && Array.from(source).length > characterLimit)
  )
    return 'markdownLimit';
  const lines = source.split('\n');
  if (lines.length > lineLimit) return 'markdownLimit';
  if (!source.trim() || /[\0\r]/u.test(source)) return 'markdownInvalid';
  try {
    const { body } = fromMarkdownWithTasks(source, 'blocks');
    const parsed = editor.schema.nodeFromJSON(body.doc);
    return accountedFor(parsed, lines) ? body : 'markdownInvalid';
  } catch {
    return 'markdownInvalid';
  }
}
