import { invertedEffects } from '@codemirror/commands';
import { EditorSelection, StateEffect, type EditorState } from '@codemirror/state';
import { lineAnchor, type Place } from './manuscript-navigation.ts';
import { reviewTransaction } from './markdown-buffer.ts';
import type { MoveReview } from './scene-move.ts';

// CodeMirror sees one replacement. Back and Forward need the two ranges
// within it, including when Undo or Redo exchanges the ranges again.
type Swap = { from: number; middle: number; later: number; end: number };
export const exchanged = StateEffect.define<Swap>();
export const sceneHistory = invertedEffects.of((transaction) =>
  transaction.effects.flatMap((effect) => {
    if (!effect.is(exchanged)) return [];
    const { from, middle, later, end } = effect.value;
    return [exchanged.of({ from, middle: later, later: middle, end })];
  }),
);

function relocate(position: number, { from, middle, later, end }: Swap) {
  if (position < from || position > end) return position;
  if (position >= middle) return position - middle + from;
  // Blank lines left between scenes at unterminated EOF stay at the join.
  if (position > end - (later - from)) return position + later - middle;
  return position + later - from;
}

function selectionAfter(selection: EditorSelection, swap: Swap) {
  const { anchor, head } = selection.main;
  return EditorSelection.single(relocate(anchor, swap), relocate(head, swap));
}

export function movePlace(place: Place, swap: Swap) {
  place.selection = selectionAfter(place.selection, swap);
  place.scroll = undefined;
  if (place.preview) place.preview.at = relocate(place.preview.at, swap);
}

export function moveTransaction(state: EditorState, source: string, review: Exclude<MoveReview, string>) {
  const revision = review.proposal;
  if (typeof revision === 'string') return null;
  const { doc, selection } = state;
  const from = lineAnchor(doc, revision.line);
  const middle = lineAnchor(doc, revision.middle);
  const later = from + revision.offset;
  const end = doc.line(revision.line + revision.count - 1).to;
  const swap = { from, middle, later, end };
  const up = review.direction === 'up';
  const inside = selection.main.from >= (up ? middle : from) && selection.main.to <= (up ? end : middle - 1);
  const text = source.slice(0, revision.start) + revision.insert + source.slice(revision.end);
  return reviewTransaction(
    state,
    { text, revisions: [revision] },
    {
      selection: inside ? selectionAfter(selection, swap) : EditorSelection.single(up ? from : later),
      effect: exchanged.of(swap),
    },
  );
}
