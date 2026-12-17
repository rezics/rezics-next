import { locateQuotationRange, quotationSha256 } from '../knowledge/quotation-location';

/** Only a visible paragraph within this published message can supply a quote. */
export async function selectedCitation(body: HTMLElement, address: string) {
  const selection = body.ownerDocument.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return address;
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

export async function reopenCitation(body: HTMLElement, hash: string) {
  const query = hash.split('?')[1];
  if (!query) return true;
  const params = new URLSearchParams(query);
  const block = params.get('block');
  const paragraph = Array.from(body.querySelectorAll<HTMLElement>('p[data-block-id]')).find(
    (p) => p.dataset.blockId === block,
  );
  if (!paragraph || !params.has('offset') || !params.has('length')) return false;
  const location = locateQuotationRange(paragraph, {
    offset: Number(params.get('offset')),
    length: Number(params.get('length')),
  });
  if (!location || (await quotationSha256(location.text)) !== params.get('sha256')) return false;
  if (!body.isConnected || window.location.hash !== hash) return true;
  const selection = body.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(location.range);
  paragraph.scrollIntoView({ block: 'center' });
  return true;
}
