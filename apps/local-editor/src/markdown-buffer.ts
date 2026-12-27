import type { ReviewedDraft } from './reviewed-draft.ts';
import { history, invertedEffects, isolateHistory } from '@codemirror/commands';
import {
  EditorState,
  Facet,
  MapMode,
  RangeSet,
  RangeValue,
  StateEffect,
  StateField,
  type EditorSelection,
  type Range,
  type Text,
} from '@codemirror/state';

export function fullPreview(doc: Text) {
  return doc.length <= 256_000 && doc.lines <= 4_000;
}

const preferredBreak = Facet.define<string, string>({ combine: (values) => values[0] ?? '\n' });

class LineEnding extends RangeValue {
  override startSide = 1;
  override endSide = 1;
  override point = true;
  override mapMode = MapMode.TrackAfter;

  constructor(readonly separator: string) {
    super();
  }
}

const restoreEndings = StateEffect.define<readonly Range<LineEnding>[]>({
  map(endings, changes) {
    return endings.flatMap(({ from, value }) => {
      const mapped = changes.mapPos(from, 1, MapMode.TrackAfter);
      return mapped === null ? [] : [value.range(mapped)];
    });
  },
});

const originalEndings = StateField.define<RangeSet<LineEnding>>({
  create: () => RangeSet.empty,
  update(endings, transaction) {
    let mapped = endings.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(restoreEndings)) mapped = mapped.update({ add: effect.value, sort: true });
    }
    return mapped;
  },
});

const restoreDeletedEndings = invertedEffects.of((transaction) => {
  const endings = transaction.startState.field(originalEndings);
  const deleted: Range<LineEnding>[] = [];
  if (endings.size) {
    transaction.changes.iterChangedRanges((from, to) => {
      endings.between(from, to, (position, _, value) => {
        if (position >= from && position < to) deleted.push(value.range(position));
      });
    });
  }
  return deleted.length ? [restoreEndings.of(deleted)] : [];
});

function collectEndings(source: string, preferred: string, differing: Range<LineEnding>[], start: number) {
  const separators = /\r\n|\r|\n/g;
  let removed = 0;
  for (const match of source.matchAll(separators)) {
    const separator = match[0];
    const at = start + match.index - removed;
    if (separator !== preferred) differing.push(new LineEnding(separator).range(at));
    removed += separator.length - 1;
  }

  return source.length - removed;
}

export function markdownBuffer(source: string) {
  const preferred = source.match(/\r\n|\r|\n/)?.[0] ?? '\n';
  const differing: Range<LineEnding>[] = [];
  collectEndings(source, preferred, differing, 0);
  return [
    preferredBreak.of(preferred),
    originalEndings.init(() => RangeSet.of(differing)),
    history(),
    restoreDeletedEndings,
  ];
}

export function markdownSource(state: EditorState): string {
  const preferred = state.facet(preferredBreak);
  const endings = state.field(originalEndings).iter();
  if (!endings.value) return state.doc.sliceString(0, state.doc.length, preferred);

  const output: string[] = [];
  const lines = state.doc.iterLines();
  let position = 0;
  let previousSeparator = '';
  for (let index = 1; index <= state.doc.lines; index++) {
    const line = lines.next().value;
    output.push(line);
    if (index === state.doc.lines) break;
    position += line.length;

    let separator = preferred;
    if (endings.value && endings.from === position) {
      separator = endings.value.separator;
      endings.next();
    }
    // Joining two empty breaks must not turn a bare CR followed by LF into one CRLF.
    if (line === '' && previousSeparator === '\r' && separator === '\n') separator = '\r\n';
    output.push(separator);
    previousSeparator = separator;
    position++;
  }
  return output.join('');
}

// Map whole raw lines, including a possible BOM, to CodeMirror's single-unit
// breaks. Inserted ending effects use the coordinates after all replacements.
export function reviewTransaction(
  state: EditorState,
  draft: Pick<ReviewedDraft, 'text' | 'revisions'>,
  move?: { selection: EditorSelection; effect: StateEffect<unknown> },
) {
  const at = (line: number) => (line > state.doc.lines ? state.doc.length : state.doc.line(line).from);
  const preferred = state.facet(preferredBreak);
  const differing: Range<LineEnding>[] = [];
  let delta = 0;
  const changes = draft.revisions.map(({ line, count, insert }) => {
    const from = at(line);
    const to = at(line + count);
    delta += collectEndings(insert, preferred, differing, from + delta) - (to - from);
    return { from, to, insert };
  });
  const transaction = state.update({
    changes,
    selection: move?.selection,
    effects: move ? [restoreEndings.of(differing), move.effect] : restoreEndings.of(differing),
    annotations: isolateHistory.of('full'),
  });
  return markdownSource(transaction.state) === draft.text ? transaction : null;
}
