import { checkDocument, documentTextOutsideSpoilers, type DocumentNode } from '@rezics/document';
import { graphemePrefix, graphemes, readingBoundary } from '../threads/prose-prefix';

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

function windowAround(
  text: string,
  start: number,
  end: number,
  before: number,
  after: number,
  prior = false,
  later = false,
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
  const first = cutLeft && parts.containing(0);
  const last = cutRight && parts.containing(window.length - 1);
  const from = first && first.segment.length <= start - left ? first.segment.length : 0;
  const to = last && last.index >= end - left ? last.index : window.length;
  return {
    before: (cutLeft ? '…' : '') + window.slice(from, start - left),
    match: text.slice(start, end),
    after: window.slice(end - left, to).trimEnd() + (cutRight ? '…' : ''),
  };
}

// Search only a checked opening. Definitions can belong to concealed references.
// Keep the native text-run boundaries even when a query itself contains whitespace.
export function issuePassage(body: unknown, pattern: RegExp | null) {
  if (!checkDocument(body)) return { detail: '', excerpt: null };
  const content = body.doc.content?.filter((block) => block.type !== 'footnoteDefinition') ?? [];
  const runs = documentTextOutsideSpoilers({ ...body, doc: { ...body.doc, content } });
  let detail = '';
  for (const [index, source] of runs.entries()) {
    const text = searchable(source).trim();
    if (!text) continue;
    const prior = index > 0 || interrupted(body.doc, 0);
    const later = index + 1 < runs.length || interrupted(body.doc, -1);
    if (!detail) {
      const preview = graphemePrefix(text, 160);
      detail = (prior ? '…' : '') + preview + (preview.length < text.length || later ? '…' : '');
    }
    if (!pattern) break;
    const hit = pattern.exec(text);
    if (!hit) continue;
    const start = hit.index;
    const end = start + hit[0].length;
    const excerpt = windowAround(text, start, end, 240, 320, prior, later);
    return { detail: '', excerpt };
  }
  return { detail, excerpt: null };
}

type Passage = NonNullable<ReturnType<typeof issuePassage>['excerpt']>;

export function compactPassage({ before, match, after }: Passage) {
  return windowAround(before + match + after, before.length, before.length + match.length, 48, 64);
}
