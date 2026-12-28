import { checkDocument, documentTextOutsideSpoilers } from '@rezics/document';
import { graphemePrefix, graphemes, readingBoundary } from '../threads/prose-prefix';

export function searchable(text: string) {
  return text.normalize('NFC').replace(/\s+/gu, ' ');
}

function windowAround(text: string, start: number, end: number, before: number, after: number) {
  let left = Math.max(0, start - before);
  if (left && text[left - 1] !== ' ') {
    const space = text.slice(left, left + 12).indexOf(' ');
    if (space >= 0) left += space + 1;
  }
  const boundary = left && graphemes.segment(text).containing(left);
  if (boundary && boundary.index < left) left = boundary.index + boundary.segment.length;
  const tail = text.slice(end);
  const right = graphemePrefix(tail, readingBoundary(tail, after));
  return {
    before: (left ? '…' : '') + text.slice(left, start),
    match: text.slice(start, end),
    after: right + (right.length < tail.length ? '…' : ''),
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
    if (!detail) {
      const preview = graphemePrefix(text, 160);
      detail = preview + (preview.length < text.length || index + 1 < runs.length ? '…' : '');
    }
    if (!pattern) break;
    const hit = pattern.exec(text);
    if (!hit) continue;
    const start = hit.index;
    const end = start + hit[0].length;
    const excerpt = windowAround(text, start, end, 240, 320);
    if (index && !excerpt.before.startsWith('…')) excerpt.before = '…' + excerpt.before;
    if (index + 1 < runs.length && !excerpt.after.endsWith('…')) excerpt.after += '…';
    return { detail: '', excerpt };
  }
  return { detail, excerpt: null };
}

type Passage = NonNullable<ReturnType<typeof issuePassage>['excerpt']>;

export function compactPassage({ before, match, after }: Passage) {
  return windowAround(before + match + after, before.length, before.length + match.length, 48, 64);
}
