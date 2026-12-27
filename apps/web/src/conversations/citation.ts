import { locateQuotationRange, quotationLengthLimit, quotationSha256 } from '../knowledge/quotation-location';

/** Only a visible paragraph within this published message can supply a quote. */
export async function selectedCitation(body: HTMLElement, address: string) {
  const selection = body.ownerDocument.getSelection();
  if (selection?.rangeCount !== 1 || selection.isCollapsed) return address;
  const range = selection.getRangeAt(0);
  const paragraph = range.startContainer.parentElement?.closest('p[data-block-id]');
  if (!(paragraph instanceof HTMLElement) || !body.contains(paragraph) || !paragraph.contains(range.endContainer))
    return address;
  const block = paragraph.dataset.blockId;
  if (!block) return address;
  const prefix = paragraph.ownerDocument.createRange();
  prefix.selectNodeContents(paragraph);
  prefix.setEnd(range.startContainer, range.startOffset);
  const offset = prefix.toString().length;
  const length = range.toString().length;
  const location = locateQuotationRange(paragraph, { offset, length });
  if (!location || location.text !== range.toString()) return address;
  const sha256 = await quotationSha256(location.text);
  return (
    location.text +
    '\n' +
    address +
    '?' +
    new URLSearchParams({ block, offset: String(offset), length: String(length), sha256 })
  );
}

/** A copyable location never includes the selected text. The reader still verifies its digest. */
export function messageFragment(hash: string): string | undefined {
  const message = /^#message-[\w-]{1,80}(?=\?|$)/.exec(hash)?.[0];
  if (!message || message === hash) return message;
  const location = quotation(hash);
  if (!location) return;
  const { block, offset, length, sha256 } = location;
  return message + '?' + new URLSearchParams({ block, offset: String(offset), length: String(length), sha256 });
}

function quotation(hash: string) {
  if (hash.length > 4096 || !hash.includes('?')) return;
  const params = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
  const block = params.get('block');
  const start = params.get('offset');
  const size = params.get('length');
  const sha256 = params.get('sha256');
  if (
    params.size !== 4 ||
    !block ||
    block.length > 256 ||
    /[\u0000-\u001f\u007f]/u.test(block) ||
    !start ||
    !/^\d+$/.test(start) ||
    !size ||
    !/^\d+$/.test(size) ||
    !sha256 ||
    !/^[0-9a-f]{64}$/.test(sha256)
  )
    return;
  const offset = Number(start);
  const length = Number(size);
  if (!Number.isSafeInteger(offset) || length < 1 || length > quotationLengthLimit) return;
  return { block, offset, length, sha256 };
}

/** Return a verified range. Only the still-current visit may select it or move the viewport. */
export async function citationRange(body: HTMLElement, hash: string) {
  const selector = quotation(hash);
  if (!selector) return null;
  const { block, offset, length, sha256 } = selector;
  const paragraph = Array.from(body.querySelectorAll<HTMLElement>('p[data-block-id]')).find(
    (p) => p.dataset.blockId === block,
  );
  if (!paragraph) return null;
  const location = locateQuotationRange(paragraph, { offset, length });
  if (!location || (await quotationSha256(location.text)) !== sha256) return null;
  return location.range.toString() === location.text ? location.range : null;
}
