import type { DocumentNode } from '@rezics/document';
import type { AgentHandoffContext, AgentHandoffProposal } from '@rezics/operations/agent-handoff';
import { compareIndexedBlocks } from '../../knowledge/block-comparison';
import { quotationLengthLimit, quotationSha256, type QuotationSelector } from '../../knowledge/quotation-location';
import type { PassageBookmarkChapter } from './passage-bookmarks';
import type { ReaderContext } from './reader-selection';
import { visiblePassageNodes } from './visible-passages';

export type ChangeContext = Extract<AgentHandoffContext, { kind: 'reader-change' }>;
export type ChangeAnswer = Extract<AgentHandoffProposal, { kind: 'reader-change' }>;
type Edition = { chapter: PassageBookmarkChapter; doc: DocumentNode };
type Passage = { block: string; position: number };
type Pair = {
  state: 'pair';
  context: ChangeContext;
  reordered: boolean;
  partial: boolean;
  clipped: boolean;
  count: number;
  index: number;
};
export type ChapterChanges = Pair | { state: 'uncertain' | 'empty' };
const uncertain = { state: 'uncertain' } as const;

// The native document check guarantees unique IDs. Count visible passages exactly as Notes does,
// but compare only wholly visible text with a one-to-one correspondence to browser offsets.
function prefix(doc: DocumentNode, anchor: string, quote: boolean) {
  const prior = new Map<string, Passage>();
  let position = 0;
  let partial = false;
  for (const { id, node, topLevel } of visiblePassageNodes(doc)) {
    position++;
    // Nested prose can live in a closed footnote or another conditional surface.
    if (!topLevel) {
      if (id === anchor) return;
      partial = true;
      continue;
    }
    if (id === anchor && !quote) return { prior, partial };
    if (id !== anchor && quote) continue;
    const plain =
      (node.type === 'paragraph' || node.type === 'heading') &&
      node.content?.every(
        (child) =>
          child.type === 'text' && !child.attrs?.conceal && !child.marks?.some((mark) => mark.type === 'spoiler'),
      );
    const block = plain ? node.content!.map((child) => child.text).join('') : '';
    if (!block.trim() || !block.isWellFormed() || /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(block)) {
      if (id === anchor) return;
      partial = true;
      continue;
    }
    if (id === anchor) return { prior, partial, selected: { block, position } };
    prior.set(id, { block, position });
  }
}

function excerpt(chapter: PassageBookmarkChapter, passage: number, offset: number, text: string): ReaderContext {
  return {
    kind: 'reader',
    chapter: { ...chapter, bodyLanguage: chapter.bodyLanguage ?? null },
    position: { passage, offset, through: offset + text.length },
    text,
  };
}

async function selectedPair(
  before: PassageBookmarkChapter,
  after: PassageBookmarkChapter,
  left: Passage,
  right: Passage,
  quote: QuotationSelector,
): Promise<ChapterChanges> {
  const { offset, length, sha256 } = quote;
  const text = left.block.slice(offset, offset + length);
  if (text.length !== length || !text.trim() || !text.isWellFormed() || (await quotationSha256(text)) !== sha256)
    return uncertain;
  let at = offset;
  let revised = text;
  if (left.block !== right.block) {
    at = right.block.indexOf(text);
    if (at >= 0) {
      // Follow the exact unique quote only within the same stable paragraph.
      if (
        left.block.indexOf(text) !== offset ||
        left.block.lastIndexOf(text) !== offset ||
        right.block.lastIndexOf(text) !== at
      )
        return uncertain;
    } else {
      // Only a deliberately selected whole paragraph supplies both structural boundaries.
      // Keep its final word and punctuation as an additional fence against an appended ending.
      const end = /[\p{L}\p{N}\p{M}]+[^\p{L}\p{N}\p{M}]*$/u.exec(text)?.[0];
      if (
        text !== left.block ||
        !end ||
        right.block.length > quotationLengthLimit ||
        !right.block.endsWith(end) ||
        right.block.indexOf(end) !== right.block.length - end.length ||
        left.block.indexOf(end) !== left.block.length - end.length
      )
        return uncertain;
      const sentences = new Intl.Segmenter(before.bodyLanguage, { granularity: 'sentence' });
      if (Array.from(sentences.segment(right.block)).length !== Array.from(sentences.segment(text)).length)
        return uncertain;
      at = 0;
      revised = right.block;
    }
  }
  return {
    state: 'pair',
    count: 1,
    index: 0,
    partial: false,
    clipped: false,
    reordered: false,
    context: {
      kind: 'reader-change',
      earlier: excerpt(before, left.position, offset, text),
      current: excerpt(after, right.position, at, revised),
    },
  };
}

// A bookmark identifies a block start. Never cross that boundary in either edition.
// New or missing IDs might be moves across that boundary. Do not even return their text to Web.
export async function compareChapterPlace(
  before: Edition,
  after: Edition,
  anchor: string | undefined,
  index: number,
  quote?: QuotationSelector,
): Promise<ChapterChanges> {
  if (!anchor) return { state: 'empty' };
  const a = prefix(before.doc, anchor, !!quote);
  const b = prefix(after.doc, anchor, !!quote);
  if (!a || !b) return uncertain;
  if (quote) {
    return a.selected && b.selected && !index
      ? selectedPair(before.chapter, after.chapter, a.selected, b.selected, quote)
      : uncertain;
  }
  if (!a.prior.size && !a.partial) return { state: 'empty' };
  const { pairs } = compareIndexedBlocks(a.prior, b.prior);
  const shared = pairs.filter((pair) => pair.left && pair.right);
  const changed = shared.filter((pair) => pair.reordered || pair.change === 'changed');
  // Start at the most recent difference, or recap the last paired passage if none changed.
  const pair = changed.length ? changed[changed.length - 1 - index] : index ? undefined : shared.at(-1);
  if (!pair?.left || !pair.right) return uncertain;
  const { left, right } = pair;
  let pivot = 0;
  const common = Math.min(left.block.length, right.block.length);
  while (pivot < common && left.block[pivot] === right.block[pivot]) pivot++;
  let start = Math.min(
    Math.max(0, pivot - 64),
    Math.max(0, Math.max(left.block.length, right.block.length) - quotationLengthLimit),
  );
  if (start && /[\udc00-\udfff]/u.test(left.block[start]!)) start--;
  function window(block: string) {
    const text = block.slice(start, start + quotationLengthLimit);
    return text.isWellFormed() ? text : text.slice(0, -1);
  }
  const earlier = window(left.block);
  const current = window(right.block);
  if (!earlier.trim() || !current.trim() || (earlier === current && pair.change === 'changed')) return uncertain;
  return {
    state: 'pair',
    context: {
      kind: 'reader-change',
      earlier: excerpt(before.chapter, left.position, start, earlier),
      current: excerpt(after.chapter, right.position, start, current),
    },
    reordered: pair.reordered,
    partial: a.partial || b.partial || shared.length !== pairs.length,
    clipped: earlier !== left.block || current !== right.block,
    count: changed.length || 1,
    index,
  };
}
