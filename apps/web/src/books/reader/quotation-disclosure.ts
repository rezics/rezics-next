import type { QuotationSelector } from '../../knowledge/quotation-location';

export type FollowQuotation = () => Promise<'opened' | 'retired' | 'unavailable'>;
type Disclosure = {
  control: HTMLElement;
  offer: (target: QuotationSelector, follow: FollowQuotation) => boolean;
};

// Only a disclosure in the exact admitted block can offer to resume a device quotation.
// Hidden text never participates in search or in a quotation match.
const disclosures = new WeakMap<HTMLElement, Disclosure>();

export function registerQuotationDisclosure(control: HTMLElement, offer: Disclosure['offer']) {
  const block = control.closest<HTMLElement>('[data-block-id]');
  if (!block) return;
  const entry = { control, offer };
  disclosures.set(block, entry);
  return () => {
    if (disclosures.get(block) === entry) disclosures.delete(block);
  };
}

export function offerQuotationDisclosure(block: HTMLElement, target: QuotationSelector, follow: FollowQuotation) {
  const entry = disclosures.get(block);
  if (!entry || !block.contains(entry.control) || !entry.control.getClientRects().length) return;
  return entry.offer(target, follow) ? entry.control : undefined;
}
