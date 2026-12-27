import { locateQuotationRange, quotationSha256 } from '../knowledge/quotation-location';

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

/** Return a verified range. Only the still-current visit may select it or move the viewport. */
export async function citationRange(body: HTMLElement, hash: string) {
  const params = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
  const block = params.get('block');
  const offset = params.get('offset');
  const length = params.get('length');
  if (params.size !== 4 || !block || !offset || !/^\d+$/.test(offset) || !length || !/^\d+$/.test(length)) return null;
  const paragraph = Array.from(body.querySelectorAll<HTMLElement>('p[data-block-id]')).find(
    (p) => p.dataset.blockId === block,
  );
  if (!paragraph) return null;
  const location = locateQuotationRange(paragraph, { offset: Number(offset), length: Number(length) });
  if (!location || (await quotationSha256(location.text)) !== params.get('sha256')) return null;
  return location.range.toString() === location.text ? location.range : null;
}
