import type { DocumentSnapshot } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, Slice, type Mark } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { compactIdentityTransaction } from './editor-compact-transaction.ts';
import { reviewedPassage } from './editor-section-range.ts';

export type PassageEdit = {
  readonly focusTarget: HTMLElement;
  readonly parts: readonly string[];
  current(): boolean;
  /** One-based parts, in any order. Omitted parts stay in place. */
  replace(proposals: readonly { part: number; text: string }[]): boolean;
};

export type PassageEditReader = (
  reviewed: DocumentSnapshot,
) => PassageEdit | 'missing' | 'unsupported' | 'limit' | null;

type Run = { from: number; to: number; marks: readonly Mark[]; text: string };
const partLimit = 20;
const textLimit = 4000;
const plain = (text: string) => text.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(text);

/** Keep coordinates, marks and everything outside the explicit range in the mounted editor. */
export function preparePassageEdit(
  editor: Editor,
  ownsSnapshot: () => boolean,
  flush: () => void,
): ReturnType<PassageEditReader> {
  const { doc, selection } = editor.state;
  if (selection.empty) return 'missing';
  const range = reviewedPassage(editor.state);
  if (typeof range === 'string') return range;
  // Two positions separate adjacent root text blocks. Reject oversized selections before copying any text.
  const blocksBetween = range.last - range.first;
  if (blocksBetween >= partLimit || selection.to - selection.from > textLimit + 2 * blocksBetween) return 'limit';
  const runs: Run[] = [];
  let refused: 'unsupported' | 'limit' | undefined;
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (refused) return false;
    if (node.type.name === 'paragraph' || node.type.name === 'heading') return true;
    if (!node.isText || node.marks.some((mark) => mark.type.name === 'spoiler' || mark.type.name === 'link')) {
      refused = 'unsupported';
      return false;
    }
    if (runs.length === partLimit) {
      refused = 'limit';
      return false;
    }
    const from = Math.max(selection.from, pos);
    const to = Math.min(selection.to, pos + node.nodeSize);
    const text = node.text!.slice(from - pos, to - pos);
    if (!plain(text)) refused = 'unsupported';
    else runs.push({ from, to, text, marks: node.marks });
    return false;
  });
  if (refused) return refused;
  if (!runs.some((run) => run.text.trim())) return 'missing';
  const current = () => ownsSnapshot() && editor.state.doc === doc && selection.eq(editor.state.selection);
  return {
    focusTarget: editor.view.dom,
    parts: runs.map((run) => run.text),
    current,
    replace(proposals) {
      if (!current() || !proposals.length || proposals.length > runs.length) return false;
      const replacements = new Map<number, string>();
      for (const { part, text } of proposals) {
        if (
          !Number.isInteger(part) ||
          part < 1 ||
          part > runs.length ||
          replacements.has(part) ||
          typeof text !== 'string' ||
          text.length > textLimit ||
          !text.trim() ||
          !plain(text)
        )
          return false;
        replacements.set(part, text);
      }
      const length = runs.reduce((size, run, index) => size + (replacements.get(index + 1) ?? run.text).length, 0);
      if (length > textLimit) return false;
      const steps: ReplaceStep[] = [];
      for (let i = runs.length - 1; i >= 0; i--) {
        const run = runs[i]!;
        const text = replacements.get(i + 1);
        if (text === undefined || text === run.text) continue;
        const insert = new Slice(Fragment.from(editor.schema.text(text, run.marks)), 0, 0);
        steps.push(new ReplaceStep(run.from, run.to, insert));
      }
      if (!steps.length) return false;
      const change = compactIdentityTransaction(editor.state, steps);
      if (!change?.docChanged || !current()) return false;
      // An edge replacement belongs inside the new selection, including for a backwards drag.
      const from = selection.from;
      const to = from + length + 2 * blocksBetween;
      const backwards = selection.anchor > selection.head;
      change.setSelection(TextSelection.create(change.doc, backwards ? to : from, backwards ? from : to));
      change.setMeta('documentAutoLink', true);
      editor.view.dispatch(closeHistory(change).scrollIntoView());
      if (editor.state.doc === doc) return false;
      editor.view.dispatch(closeHistory(editor.state.tr));
      flush();
      if (!editor.isDestroyed && editor.isEditable) editor.view.focus();
      return true;
    },
  };
}
