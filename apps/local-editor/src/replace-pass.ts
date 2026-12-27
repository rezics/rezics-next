import { isolateHistory } from '@codemirror/commands';
import { EditorSelection, type EditorState, type Transaction } from '@codemirror/state';
import { markdownSource } from './markdown-buffer.ts';
import { queryLimit, PassageSearch } from './passage-search.ts';

export const choiceLimit = 1_000;
const fileLimit = 16 * 1024 * 1024;

export function literal(value: string) {
  // In Unicode mode only unpaired surrogates match this range.
  return value.length <= queryLimit && !/[\r\n\uD800-\uDFFF]/u.test(value);
}

export type Proposal = {
  transaction: Transaction;
  search: PassageSearch;
  after: PassageSearch;
  changes: { from: number; mapped: number }[];
  skipped: number;
};

// The caller keeps offsets from one completed search, in source order. A
// draft edit invalidates the entire set, even if the same words still fit.
export function proposeReplacement(
  state: EditorState,
  search: PassageSearch,
  offsets: readonly number[],
  insert: string,
): Proposal | string {
  if (search.doc !== state.doc || state.readOnly) return 'The draft changed. Reopen Find.';
  if (!literal(insert) || !insert || !offsets.length || offsets.length > choiceLimit)
    return 'Check the replacement and selection.';

  const changes = [];
  let previousEnd = 0;
  let work = 0;
  if (!Intl.Segmenter) return 'This editor cannot check character boundaries. Use Go to Source to edit manually.';
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  for (const from of offsets) {
    const to = from + search.query.length;
    if (from < previousEnd || to > state.doc.length) return 'Check the selection again.';
    previousEnd = to;
    if (state.doc.sliceString(from, to) === insert) continue;

    // CodeMirror applies each change to its line. Bound repeated copies of
    // a very long paragraph as well as the number of changes.
    const line = state.doc.lineAt(from);
    work += line.length;
    if (work > fileLimit) return 'Choose fewer matches in long paragraphs.';
    const clusters = segmenter.segment(line.text);
    const start = from - line.from;
    const end = to - line.from;
    if (clusters.containing(start)?.index !== start || (to < line.to && clusters.containing(end)?.index !== end))
      return 'Match cuts a character on line ' + line.number + '. Select the whole character or skip this match.';
    changes.push({ from, to, insert });
  }

  const first = changes[0];
  if (!first) return 'These matches already have that spelling.';
  const transaction = state.update({
    changes,
    selection: EditorSelection.single(first.from, first.from + insert.length),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.replace',
  });
  if (
    transaction.newDoc.length > fileLimit ||
    new TextEncoder().encode(markdownSource(transaction.state)).length > fileLimit
  )
    return 'The result exceeds 16 MB. Shorten the replacement or choose fewer matches.';
  // Read both snippets from immutable documents. If two matches share a
  // sentence, each preview must show the other replacement too.
  return {
    transaction,
    search,
    after: new PassageSearch(transaction.newDoc, insert, true),
    changes: changes.map(({ from }, index) => ({ from, mapped: from + index * (insert.length - search.query.length) })),
    skipped: offsets.length - changes.length,
  };
}
