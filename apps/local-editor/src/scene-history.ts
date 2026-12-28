import { invertedEffects } from '@codemirror/commands';
import { EditorSelection, StateEffect, type EditorState } from '@codemirror/state';
import { lineAnchor, type Place } from './manuscript-navigation.ts';
import { reviewTransaction } from './markdown-buffer.ts';
import type { MoveReview } from './scene-move.ts';

// CodeMirror sees one replacement. Back and Forward need the two ranges
// within it, including when Undo or Redo exchanges the ranges again.
type Swap = { from: number; middle: number; later: number; end: number; limit: number };
export const exchanged = StateEffect.define<Swap>();
export const sceneHistory = invertedEffects.of((transaction) =>
  transaction.effects.flatMap((effect) => {
    if (!effect.is(exchanged)) return [];
    const { middle, later } = effect.value;
    return [exchanged.of({ ...effect.value, middle: later, later: middle })];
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
  const { anchor, head, from, to } = selection.main;
  if (from < to) {
    if (to <= swap.from || from >= swap.limit || (from <= swap.from && to >= swap.limit)) return selection;
    // A remembered selection can straddle the cut. Its ends would surround
    // unrelated text after the move, so return to the active end alone.
    if (from < swap.from || to > swap.limit || (from < swap.middle && to > swap.middle)) {
      return EditorSelection.single(relocate(head, swap));
    }
  }
  // A range ending at column one can include the last break of a
  // section. Only a cursor at that position belongs to the next one.
  const start = relocate(from, swap);
  let finish = relocate(to, swap);
  if (from < to && from >= swap.from) {
    if (to === swap.middle) finish = swap.limit;
    else if (from >= swap.middle && to === swap.end + 1) finish = swap.later;
  }
  return anchor <= head ? EditorSelection.single(start, finish) : EditorSelection.single(finish, start);
}

export function movePlace(place: Place, swap: Swap) {
  place.selection = selectionAfter(place.selection, swap);
  place.scroll = undefined;
  if (place.preview) {
    place.preview.at = relocate(place.preview.at, swap);
    if (place.preview.heading !== undefined) place.preview.heading = relocate(place.preview.heading, swap);
  }
}

export function moveTransaction(state: EditorState, source: string, review: Exclude<MoveReview, string>) {
  const revision = review.proposal;
  if (typeof revision === 'string') return null;
  const { doc, selection } = state;
  const from = lineAnchor(doc, revision.line);
  const middle = lineAnchor(doc, revision.middle);
  const later = from + revision.offset;
  const end = doc.line(revision.line + revision.count - 1).to;
  const limit = Math.min(doc.length, end + 1);
  const swap = { from, middle, later, end, limit };
  const up = review.direction === 'up';
  const range = selection.main;
  const inside = up
    ? range.from >= middle && range.from <= end && range.to <= limit
    : range.from >= from && range.from < middle && range.to <= middle;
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
