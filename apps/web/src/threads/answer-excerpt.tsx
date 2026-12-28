import type { comparePassages } from '../studio/manuscript-text-diff';
import type { Hit } from './answer-text';
import { graphemes } from './prose-prefix';

type Alignment = ReturnType<typeof comparePassages>;
type Range = { start: number; end: number };
type Edit = [Range, Range];

// The manuscript reader emits matching runs on both sides, with an optional gap before
// each match. An insertion or deletion has a zero-width range on one side.
export function alignedEdits({ before, after, limited }: Alignment) {
  const edits: Edit[] = [];
  if (limited) return edits;
  let a = 0,
    b = 0,
    i = 0,
    j = 0;
  while (i < before.length || j < after.length) {
    const startA = a,
      startB = b;
    while (before[i]?.changed) a += before[i++]!.text.length;
    while (after[j]?.changed) b += after[j++]!.text.length;
    if (a !== startA || b !== startB)
      edits.push([
        { start: startA, end: a },
        { start: startB, end: b },
      ]);
    a += before[i++]?.text.length ?? 0;
    b += after[j++]?.text.length ?? 0;
  }
  return edits;
}

function opposite(hit: Hit, edits: Edit[]) {
  let shift = 0;
  for (const edit of edits) {
    const here = edit[hit.side],
      there = edit[hit.side === 0 ? 1 : 0];
    if (hit.start < here.start) break;
    if (hit.start < here.end) return there.start;
    shift = there.end - here.end;
  }
  return hit.start + shift;
}

// Beyond the alignment cap, use only a unique adjacent literal for context. Do not
// infer correspondence from equal offsets in a rewritten block.
function nearby(source: string, other: string, hit: Hit) {
  const prefix = source.slice(Math.max(0, hit.start - 48), hit.start);
  const suffix = source.slice(hit.end, hit.end + 48);
  for (const anchor of [prefix, suffix]) {
    if (anchor.trim().length < 12) continue;
    const at = other.indexOf(anchor);
    if (at >= 0 && other.lastIndexOf(anchor) === at && source.indexOf(anchor) === source.lastIndexOf(anchor))
      return at + (anchor === prefix ? anchor.length : 0);
  }
}

export function excerptFocus(side: 0 | 1, result: Alignment, edits: Edit[], edit: number, hit?: Hit) {
  if (!hit) {
    if (!result.limited) return Math.max(0, (edits[edit]?.[side].start ?? 0) - (edits.length < 2 ? 48 : 0));
    // The unaligned display retains the untouched prefix, if any, in a separate run.
    return result.before.length > 1 ? result.before[0]!.text.length : 0;
  }
  if (side === hit.side) return hit.start;
  if (!result.limited) return opposite(hit, edits);
  const { left, right } = hit.pair;
  return nearby(
    side === 0 ? (right?.block ?? '') : (left?.block ?? ''),
    side === 0 ? (left?.block ?? '') : (right?.block ?? ''),
    hit,
  );
}

export function AnswerExcerpt({
  text,
  runs,
  focus,
  match,
  fullContext,
}: {
  fullContext: boolean;
  text: string;
  runs: Alignment['before'];
  focus: number;
  match?: Range | undefined;
}) {
  const segments = graphemes.segment(text);
  const boundary = (offset: number) => segments.containing(Math.max(0, offset))?.index ?? text.length;
  const start = boundary(focus - (fullContext ? 0 : 60));
  const end = boundary(
    fullContext ? start + 420 : Math.min(start + 420, Math.max(focus + 76, (match?.end ?? focus) + 56)),
  );
  const from = match && boundary(match.start);
  const to = match && boundary(match.end - 1) + (segments.containing(match.end - 1)?.segment.length ?? 0);
  let cursor = 0;
  return (
    <p dir="auto" className="text-base leading-6 whitespace-pre-wrap wrap-anywhere">
      {start > 0 && '…'}
      {runs.map((run, i) => {
        const a = Math.max(start, cursor);
        cursor += run.text.length;
        const b = Math.min(end, cursor);
        if (a >= b) return null;
        const content =
          from !== undefined && to !== undefined && from < b && to > a ? (
            <>
              {text.slice(a, Math.max(a, from))}
              <mark className="bg-foreground text-background font-bold">
                {text.slice(Math.max(a, from), Math.min(b, to))}
              </mark>
              {text.slice(Math.min(b, to), b)}
            </>
          ) : (
            text.slice(a, b)
          );
        return (
          <span
            key={i}
            className={run.changed ? 'bg-muted font-bold underline decoration-2 underline-offset-4' : undefined}
          >
            {content}
          </span>
        );
      })}
      {end < text.length && '…'}
    </p>
  );
}
