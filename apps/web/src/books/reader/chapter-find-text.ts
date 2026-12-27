const excluded = [
  '[hidden]',
  '[inert]',
  '[aria-hidden="true"]',
  '.document-spoiler',
  '.sr-only',
  '[data-slot="document-footnotes"]',
  '[data-slot="subject-map"]',
  'details:not([open])',
  'button',
  'summary',
  'input',
  'select',
  'textarea',
  'script',
  'style',
].join(',');

type Fragment = { node: Text; start: number };
type TextRun = { block: HTMLElement; text: string; raw: string; fragments: Fragment[]; offsets?: Uint32Array | null };

function fold(value: string) {
  return value.normalize('NFC').replace(/\s+/gu, ' ').toLowerCase();
}

export function normalizeChapterFindText(value: string): string {
  return fold(value).trim();
}

function excludedFromFind(element: HTMLElement) {
  if (element.matches(excluded)) return true;
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  return (
    style?.display === 'none' ||
    style?.visibility === 'hidden' ||
    style?.visibility === 'collapse' ||
    style?.opacity === '0' ||
    style?.getPropertyValue('content-visibility') === 'hidden'
  );
}

/** Search the live reader projection. Stable block IDs alone do not make concealed text searchable. */
export function readChapterFindText(body: HTMLElement, preserveCase = false): TextRun[] {
  const runs: TextRun[] = [];
  let run: { block: HTMLElement; raw: string; fragments: Fragment[] } | undefined;
  const finish = () => {
    if (!run) return;
    const text = preserveCase ? run.raw.replace(/\s+/gu, ' ').trim() : fold(run.raw);
    if (text.trim()) runs.push({ ...run, text });
    run = undefined;
  };
  const append = (block: HTMLElement, node?: Text) => {
    if (!run || run.block !== block) {
      finish();
      run = { block, fragments: [], raw: '' };
    }
    if (node) run.fragments.push({ node, start: run.raw.length });
    run.raw += node?.data ?? ' ';
  };
  const stack: { node: Node; block?: HTMLElement }[] = [{ node: body }];
  while (stack.length) {
    const { node, block } = stack.pop()!;
    if (node.nodeType === node.TEXT_NODE && block) append(block, node as Text);
    if (node.nodeType !== node.ELEMENT_NODE) continue;
    const element = node as HTMLElement;
    // Ruby annotations do not split a phrase in the base text.
    if (element.tagName === 'RT' || element.tagName === 'RP') continue;
    if (excludedFromFind(element)) {
      // A concealed or independent region breaks a phrase even inside the same paragraph.
      finish();
      continue;
    }
    const anchor = element.getAttribute('data-block-id') ? element : block;
    if (anchor !== block) finish();
    if (element.tagName === 'BR' && anchor) append(anchor);
    for (let child = element.lastChild; child; child = child.previousSibling) {
      stack.push(anchor ? { node: child, block: anchor } : { node: child });
    }
  }
  finish();
  return runs;
}

export function isVisibleChapterBlock(body: HTMLElement, block: HTMLElement): boolean {
  if (!block.isConnected || !body.contains(block)) return false;
  for (let element: HTMLElement | null = block; element; element = element.parentElement) {
    if (excludedFromFind(element)) return false;
    if (element === body) break;
  }
  return true;
}

// Map a folded UTF-16 offset back to the original text only for a displayed result.
// A composed accent can span adjacent inline elements. A single space can stand for several nodes.
function sourceOffsets(run: TextRun) {
  if (run.offsets !== undefined) return run.offsets;
  if (run.raw.length === run.text.length && run.raw.normalize('NFC') === run.raw && !/\s{2}/u.test(run.raw)) {
    run.offsets = null;
    return null;
  }
  const offsets = new Uint32Array(run.text.length + 1);
  let position = 0;
  let space = false;
  for (const { segment, index } of new Intl.Segmenter().segment(run.raw)) {
    const folded = fold(segment);
    if (folded === ' ' && space) continue;
    space = folded === ' ';
    offsets.fill(index, position, position + folded.length);
    position += folded.length;
  }
  offsets[position] = run.raw.length;
  run.offsets = offsets;
  return offsets;
}

export type ChapterHit = { run: TextRun; start: number; end: number };

/** Count every non-overlapping occurrence, keeping a seek point every 64 hits within a run. */
export function chapterMatches(runs: readonly TextRun[], query: string) {
  const steps: { run: TextRun; ordinal: number; offset: number }[] = [];
  let count = 0;
  if (query) {
    for (const run of runs) {
      let ordinal = 0;
      let offset = run.text.indexOf(query);
      while (offset !== -1) {
        if (ordinal++ % 64 === 0) steps.push({ run, ordinal: count, offset });
        count++;
        offset = run.text.indexOf(query, offset + query.length);
      }
    }
  }
  function at(index: number): ChapterHit {
    let low = 0;
    let high = steps.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (steps[mid]!.ordinal <= index) low = mid;
      else high = mid;
    }
    const { run, ordinal, offset } = steps[low]!;
    let start = offset;
    for (let i = ordinal; i < index; i++) start = run.text.indexOf(query, start + query.length);
    let end = start + query.length;
    const offsets = sourceOffsets(run);
    if (!offsets) return { run, start, end };
    while (end < run.text.length && offsets[end] === offsets[end - 1]) end++;
    return { run, start: offsets[start]!, end: offsets[end]! };
  }
  return { count, at };
}

export function chapterExcerpt({ run: { raw }, start, end }: ChapterHit) {
  const segments = new Intl.Segmenter().segment(raw);
  const left = segments.containing(Math.max(0, start - 28))?.index ?? 0;
  const right = segments.containing(end + 35)?.index ?? raw.length;
  return {
    before: (left ? '…' : '') + raw.slice(left, start),
    match: raw.slice(start, end).replace(/\s+/gu, ' '),
    after: raw.slice(end, right) + (right < raw.length ? '…' : ''),
  };
}

/** Separate ranges keep ruby annotations outside the highlight and leave the reader's selection alone. */
export function chapterHitRanges(body: HTMLElement, { run, start, end }: ChapterHit) {
  if (!isVisibleChapterBlock(body, run.block)) return [];
  const ranges: Range[] = [];
  for (const { node, start: offset } of run.fragments) {
    if (offset >= end) break;
    if (offset + node.length <= start || !node.length) continue;
    if (!node.parentElement || !isVisibleChapterBlock(run.block, node.parentElement)) return [];
    const range = body.ownerDocument.createRange();
    range.setStart(node, Math.max(0, start - offset));
    range.setEnd(node, Math.min(node.length, end - offset));
    ranges.push(range);
  }
  return ranges;
}
