import type { DocumentNode, DocumentSnapshot } from '@rezics/document';

/** A bounded plain excerpt has no clipped links or spoiler text. The complete rich document stays intact. */
export function documentExcerpt(
  document: DocumentSnapshot,
  limit = 420,
  { maxParagraphs = 2, paragraphSeparator = ' ', plain = false } = {},
): { text: string; complete: boolean } {
  // One complete code point past the limit lets segmentation see a joining mark, even across text nodes.
  const probeLimit = limit + 2;
  let text = '';
  let complete = true;
  let paragraphs = 0;
  function visit(node: DocumentNode): void {
    if (text.length >= probeLimit || paragraphs > maxParagraphs) {
      complete = false;
      return;
    }
    if (node.marks?.some((mark) => mark.type === 'spoiler')) {
      complete = false;
      return;
    }
    if (plain && node.marks?.length) complete = false;
    if (node.type === 'text') {
      const content = node.text ?? '';
      const remaining = probeLimit - text.length;
      text += content.slice(0, remaining);
      if (content.length > remaining) complete = false;
      return;
    }
    if (node.type === 'paragraph') {
      paragraphs += 1;
      if (paragraphs > maxParagraphs) {
        complete = false;
        return;
      }
      if (text) text += paragraphSeparator;
    } else if (node.type === 'hardBreak') text += paragraphSeparator === ' ' ? ' ' : '\n';
    else if (node.type !== 'doc') {
      complete = false;
      return;
    }
    const children = node.content ?? [];
    for (const [index, child] of children.entries()) {
      visit(child);
      if (text.length >= probeLimit || paragraphs > maxParagraphs) {
        if (index < children.length - 1) complete = false;
        break;
      }
    }
  }
  visit(document.doc);
  // A sliced supplementary mark must not look like a separate, unpaired surrogate to the segmenter.
  text = text.replace(/[\uD800-\uDBFF]$/, '');
  let end = 0;
  for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (index + segment.length > limit) break;
    end = index + segment.length;
  }
  return { text: text.slice(0, end).trim(), complete: complete && end === text.length };
}
