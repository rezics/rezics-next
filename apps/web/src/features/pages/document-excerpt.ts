import { checkDocument, documentProse, type DocumentNode, type DocumentSnapshot } from '@rezics/document';

function concealed(node: DocumentNode): boolean {
  return node.attrs?.conceal === true || !!node.marks?.some((mark) => mark.type === 'spoiler');
}

/** Public discussion text comes from visible writing, never captions, alt text or extension fallbacks. */
export function publicPostText(post: { availability?: string; body?: unknown }): string {
  if (post.availability !== 'available' || !checkDocument(post.body)) return '';
  return authoredText(post.body);
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** A bounded opening comes from the admitted Post, with a separate version inside a spoiler gate. */
export function discussionOpening(body: DocumentSnapshot, reveal = false) {
  let text = '';
  let visible = false;
  let omitted = false;
  for (const run of documentProse(body)) {
    if ((!reveal && run.spoiler) || run.subjectId) {
      text += '…';
      omitted = true;
    } else {
      text += run.text;
      visible ||= !!run.text.trim();
    }
    if (text.length > 2048) break;
  }
  if (!visible) return { text: '', complete: !omitted };
  const excerpt = graphemePrefix(text, 2048);
  return { text: excerpt.trim(), complete: excerpt.length === text.length && !omitted };
}

function graphemePrefix(text: string, limit: number) {
  if (text.length <= limit) return text;
  let end = 0;
  for (const { index, segment } of graphemes.segment(text)) {
    if (index + segment.length > limit) break;
    end = index + segment.length;
  }
  return text.slice(0, end);
}

function authoredText(body: DocumentSnapshot): string {
  const parts: string[] = [];
  function visit(node: DocumentNode): void {
    if (concealed(node)) {
      parts.push(' ');
      return;
    }
    if (node.type === 'text') {
      parts.push(node.text ?? '');
      return;
    }
    // A footnote may belong only to a concealed reference.
    if (node.type === 'footnoteDefinition') return;
    if (node.type === 'hardBreak') parts.push('\n');
    else if (!node.content) parts.push(' ');
    else {
      for (const child of node.content) visit(child);
      if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock') parts.push('\n');
    }
  }
  visit(body.doc);
  return parts.join('').trim();
}

/** A bounded plain excerpt has no clipped links or spoiler text. The complete rich document stays intact. */
export function documentExcerpt(
  document: DocumentSnapshot,
  limit = 420,
  { maxParagraphs = 2, paragraphSeparator = ' ', plain = false, gallery = false } = {},
): { text: string; complete: boolean } {
  // One complete code point past the limit lets segmentation see a joining mark, even across text nodes.
  const probeLimit = limit + 2;
  let text = '';
  let complete = true;
  let paragraphs = 0;
  // Omitted inline content separates visible words, even when the author supplied no spaces.
  let pendingSpace = false;
  function visit(node: DocumentNode): void {
    if (text.length >= probeLimit || paragraphs > maxParagraphs) {
      complete = false;
      return;
    }
    if (concealed(node)) {
      pendingSpace = true;
      complete = false;
      return;
    }
    if (gallery && node.type === 'image') return;
    if (plain && node.marks?.length) complete = false;
    if (node.type === 'text') {
      const content = node.text ?? '';
      if (pendingSpace && text && content && !/\s$/u.test(text) && !/^\s/u.test(content)) text += ' ';
      pendingSpace = false;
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
      pendingSpace = true;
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
  const excerpt = graphemePrefix(text, limit);
  return { text: excerpt.trim(), complete: complete && excerpt.length === text.length };
}
