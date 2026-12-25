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

type TextRun = { block: HTMLElement; text: string };

export function normalizeChapterFindText(value: string): string {
  return value.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase();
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
  let run: { block: HTMLElement; fragments: string[] } | undefined;
  const finish = () => {
    if (!run) return;
    const value = run.fragments.join('');
    const text = preserveCase ? value.replace(/\s+/gu, ' ').trim() : normalizeChapterFindText(value);
    if (text) runs.push({ block: run.block, text });
    run = undefined;
  };
  const append = (block: HTMLElement, text: string) => {
    if (!run || run.block !== block) {
      finish();
      run = { block, fragments: [] };
    }
    run.fragments.push(text);
  };
  const stack: { node: Node; block?: HTMLElement }[] = [{ node: body }];
  while (stack.length) {
    const { node, block } = stack.pop()!;
    if (node.nodeType === node.TEXT_NODE && block) append(block, node.nodeValue ?? '');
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
    if (element.tagName === 'BR' && anchor) append(anchor, ' ');
    for (let child = element.lastChild; child; child = child.previousSibling) {
      stack.push(anchor ? { node: child, block: anchor } : { node: child });
    }
  }
  finish();
  return runs;
}

export function matchChapterFindBlocks(runs: readonly TextRun[], query: string): HTMLElement[] {
  if (!query) return [];
  const matches = new Set<HTMLElement>();
  for (const { block, text } of runs) {
    if (text.includes(query)) matches.add(block);
  }
  return [...matches];
}

export function isVisibleChapterBlock(body: HTMLElement, block: HTMLElement): boolean {
  if (!block.isConnected || !body.contains(block)) return false;
  for (let element: HTMLElement | null = block; element; element = element.parentElement) {
    if (excludedFromFind(element)) return false;
    if (element === body) break;
  }
  return true;
}

export function canJumpToChapterFindBlock(body: HTMLElement, block: HTMLElement, query: string): boolean {
  return (
    isVisibleChapterBlock(body, block) && matchChapterFindBlocks(readChapterFindText(block), query).includes(block)
  );
}
