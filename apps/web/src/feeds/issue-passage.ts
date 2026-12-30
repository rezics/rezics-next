import { readingBoundary } from '@rezics/ui/utils';
import { checkDocument, documentTextOutsideSpoilers, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { graphemePrefix, graphemes } from '../threads/prose-prefix';

export function searchable(text: string) {
  return text.normalize('NFC').replace(/\s+/gu, ' ');
}

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });

// The run helper omits empty runs. A spoiler at either edge still interrupts the quotation.
function interrupted(node: DocumentNode | undefined, edge: 0 | -1): boolean {
  while (node) {
    if (node.type === 'footnoteDefinition' || node.attrs?.conceal || node.marks?.some((m) => m.type === 'spoiler'))
      return true;
    if (node.type === 'text') return false;
    node = node.content?.at(edge);
  }
  return true;
}

// A preceding paragraph is an omission, but the new paragraph can start with
// a complete sentence (for example “Correction.”). Keep it in the wider excerpt.
type Edge = 'paragraph' | 'interrupted' | undefined;

function* visibleRuns(body: DocumentSnapshot) {
  const blocks = body.doc.content ?? [];
  for (const [index, block] of blocks.entries()) {
    if (block.type === 'footnoteDefinition') continue;
    const runs = documentTextOutsideSpoilers({ ...body, doc: { ...body.doc, content: [block] } });
    for (const [i, source] of runs.entries()) {
      const prior: Edge = i || interrupted(block, 0) ? 'interrupted' : index ? 'paragraph' : undefined;
      const later: Edge =
        i + 1 < runs.length || interrupted(block, -1)
          ? 'interrupted'
          : index + 1 < blocks.length
            ? 'paragraph'
            : undefined;
      yield { source, prior, later };
    }
  }
}

function windowAround(
  text: string,
  start: number,
  end: number,
  before: number,
  after: number,
  prior?: Edge,
  later?: Edge,
) {
  let left = Math.max(0, start - before);
  if (left && text[left - 1] !== ' ') {
    const space = text.slice(left, left + 12).indexOf(' ');
    if (space >= 0) left += space + 1;
  }
  const boundary = left && graphemes.segment(text).containing(left);
  if (boundary && boundary.index < left) left = boundary.index + boundary.segment.length;
  const tail = text.slice(end);
  const right = graphemePrefix(tail, readingBoundary(tail, after));
  const cutLeft = prior || left > 0;
  const cutRight = later || right.length < tail.length;
  const window = text.slice(left, end + right.length);
  // Drop a detached sentence fragment beside an omission when the hit survives intact.
  const parts = sentences.segment(window);
  const first = (left > 0 || prior === 'interrupted') && parts.containing(0);
  const last = (right.length < tail.length || later === 'interrupted') && parts.containing(window.length - 1);
  const from = first && first.segment.length <= start - left ? first.segment.length : 0;
  const to = last && last.index >= end - left ? last.index : window.length;
  return {
    before: (cutLeft ? '…' : '') + window.slice(from, start - left),
    match: text.slice(start, end),
    after: window.slice(end - left, to).trimEnd() + (cutRight ? '…' : ''),
  };
}

export type PassagePlace = { threadId: string; revisionId: string; position: number };
export const placeLimit = 16;

// Search only a checked opening. Definitions can belong to concealed references.
// Keep the native text-run boundaries even when a query itself contains whitespace.
export function issuePassage(body: unknown, pattern: RegExp | null, position = 1) {
  if (!checkDocument(body)) return { detail: '', excerpt: null };
  let detail = '';
  let count = 0;
  let excerpt: ReturnType<typeof windowAround> | undefined;
  const literal = pattern && new RegExp(pattern.source, 'giu');
  for (const { source, prior, later } of visibleRuns(body)) {
    const text = searchable(source).trim();
    if (!text) continue;
    if (!detail) {
      const preview = graphemePrefix(text, 160);
      detail = (prior ? '…' : '') + preview + (preview.length < text.length || later ? '…' : '');
    }
    if (!literal) break;
    // Count without retaining a list of offsets. Only segment the chosen window.
    for (const hit of text.matchAll(literal)) {
      if (++count !== position) continue;
      const segments = graphemes.segment(text);
      const start = segments.containing(hit.index)!.index;
      const last = segments.containing(hit.index + hit[0].length - 1)!;
      const end = last.index + last.segment.length;
      // A single grapheme may have arbitrarily many combining marks.
      if (end - start > 256) {
        excerpt = { before: '…', match: hit[0], after: '…' };
      } else {
        excerpt = windowAround(text, start, end, 240, 320, prior, later);
      }
    }
  }
  return excerpt ? { detail: '', excerpt: { ...excerpt, position, count } } : { detail, excerpt: null };
}

type Passage = NonNullable<ReturnType<typeof issuePassage>['excerpt']>;

export function compactPassage({ before, match, after }: Passage) {
  return windowAround(before + match + after, before.length, before.length + match.length, 48, 64);
}
