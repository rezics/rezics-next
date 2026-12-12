import { referenceBlocks } from './reference-model';
import type { KnowledgePublicDocument } from './public-read';

const excluded = '[hidden], [inert], [aria-hidden="true"], button, .document-spoiler, [data-slot="document-footnotes"]';

function excerpt(block: HTMLElement) {
  const document = block.ownerDocument;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node && text.length <= 96; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest(excluded) ||
      !parent.getClientRects().length ||
      document.defaultView?.getComputedStyle(parent).visibility !== 'visible'
    ) {
      text += ' ';
      continue;
    }
    text += node.nodeValue ?? '';
  }
  const visible = text.trim().replace(/\s+/g, ' ');
  return visible.length > 96 ? visible.slice(0, 96) + '…' : visible;
}

/** Only the primary reading body supplies targets. Inspected references have their own document identities. */
export function blockCitationOptions(region: HTMLElement, document: KnowledgePublicDocument) {
  const body = region.querySelector<HTMLElement>('[data-slot="document-body"]');
  const options: { id: string; label: string }[] = [];
  if (!body) return options;
  const admitted = new Set(referenceBlocks(document.body));
  for (const block of body.querySelectorAll<HTMLElement>(':is(p,h1,h2,h3,h4,h5,h6,pre)[data-block-id]')) {
    const id = block.dataset.blockId;
    if (!id || id.length > 256 || !admitted.has(id) || block.closest(excluded)) continue;
    const label = excerpt(block);
    if (label) options.push({ id, label });
  }
  return options;
}
