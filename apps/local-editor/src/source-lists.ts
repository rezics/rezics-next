import { isolateHistory } from '@codemirror/commands';
import { defineLanguageFacet, Language, languageDataProp, syntaxTree } from '@codemirror/language';
import { StateField, type EditorState } from '@codemirror/state';
import { keymap, type EditorView } from '@codemirror/view';
import { parser } from '@lezer/markdown';
import { lineCount } from './line-count.ts';
import { textSize } from './text-window.ts';

const data = defineLanguageFacet();
const markdown = parser.configure({
  props: [languageDataProp.add({ Document: data })],
  parseBlock: [
    {
      // Preview strips a leading BOM. Keep its source offset without hiding
      // the first list marker or, more importantly, an opening code fence.
      name: 'ByteOrderMark',
      before: 'IndentedCode',
      parse(context, line) {
        if (context.lineStart !== 0 || line.pos !== 0 || line.next !== 0xfeff) return false;
        line.basePos = 1;
        line.pos = line.skipSpace(1);
        line.indent = line.countIndent(line.pos, 1);
        line.next = line.text.charCodeAt(line.pos);
        if (line.pos < line.text.length) return false;
        context.nextLine();
        return true;
      },
    },
  ],
});

// A shortcut reference can make [x] a link anywhere in the manuscript.
// Decline ambiguous edits without resolving references on each keystroke.
const references = StateField.define(lineCount((line) => /\[[ \t]*[xX][ \t]*\]:/u.test(line), 4));

// A page can start inside a fence or lose its reference definitions.
// Leave the page literal when we cannot establish its opening context.
export function canReadTasks(state: EditorState, from: number, to: number) {
  if (!from && to === state.doc.length) return true;
  if (state.field(references) || state.doc.lineAt(from).from !== from) return false;
  const tree = syntaxTree(state);
  if (tree.length <= from) return false;
  let node = tree.resolve(from, 1);
  while (node.parent) {
    if (node.from < from && (node.name === 'FencedCode' || node.name === 'CodeBlock')) return false;
    node = node.parent;
  }
  return true;
}

function itemAtCaret(state: EditorState) {
  const { main, ranges } = state.selection;
  if (state.readOnly || !main.empty || ranges.length !== 1) return;
  const line = state.doc.lineAt(main.head);
  if (line.length > textSize) return;
  const bom = Number(line.number === 1 && line.text.startsWith('\uFEFF'));
  const match = /^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+)/u.exec(line.text.slice(bom));
  if (!match) return;
  const indent = match[1]!;
  const marker = match[2]!;
  const start = line.from + bom;
  const mark = syntaxTree(state).resolve(start + indent.length, 1);
  if (mark.name !== 'ListMark' || mark.parent?.name !== 'ListItem' || mark.nextSibling?.name !== 'Paragraph') return;

  const body = line.text.slice(bom + match[0].length);
  const task = marker.length === 1 && /^\[([ xX\t])\]([ \t]+)/u.exec(body);
  // Bracket text on numbered items and encoded or unsupported markers
  // stay literal, even when they look like checkboxes after decoding.
  if (task && state.field(references)) return;
  if (!task && /^(?:\\?\[|&(?:#|lbrack;|lsqb;))/u.test(body)) return;
  const end = start + match[0].length + (task ? task[0].length : 0);
  return {
    start,
    end,
    empty: end === line.to,
    marker,
    indent,
    gap: match[3]!,
    task: task ? { at: start + match[0].length + 1, checked: /[xX]/u.test(task[1]!), gap: task[2]! } : null,
  };
}

function taskAtCaret(state: EditorState) {
  const item = itemAtCaret(state);
  return item && !item.empty ? item.task : null;
}

export function activeTask(state: EditorState) {
  return taskAtCaret(state)?.checked ?? null;
}

export function toggleTask(view: EditorView) {
  if (view.composing) return false;
  const { state } = view;
  const task = taskAtCaret(state);
  if (!task) return false;
  view.dispatch({
    changes: { from: task.at, to: task.at + 1, insert: task.checked ? ' ' : 'x' },
    selection: state.selection,
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  });
  return true;
}

function continueList(view: EditorView) {
  if (view.composing) return false;
  const { state } = view;
  const item = itemAtCaret(state);
  const at = state.selection.main.head;
  if (!item || at < item.end || (at === item.end && !item.empty)) return false;
  const { start, marker, indent, gap, task, empty } = item;
  let next = marker;
  if (!empty && marker.length > 1) {
    const number = marker.slice(0, -1);
    const increment = String(Number(number) + 1).padStart(number.length, '0');
    if (increment.length > 9) return false;
    next = increment + marker.slice(-1);
  }
  const from = empty ? start : at;
  const insert = empty ? '' : '\n' + indent + next + gap + (task ? '[ ]' + task.gap : '');
  view.dispatch({
    changes: { from, to: at, insert },
    selection: { anchor: from + insert.length },
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  });
  return true;
}

export const sourceLists = [
  new Language(data, markdown),
  references,
  keymap.of([
    { key: 'Enter', run: continueList },
    { key: 'Mod-Shift-Enter', run: toggleTask, preventDefault: true },
  ]),
];
