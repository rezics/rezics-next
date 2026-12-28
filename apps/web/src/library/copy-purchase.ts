import { m } from '../paraglide/messages.js';
import type { CopyPurchase } from './copies-read';

export function copyPurchaseLabel(purchase: CopyPurchase | undefined) {
  if (purchase === 'purchased') return m.library_copy_purchase_purchased();
  if (purchase === 'other') return m.library_copy_purchase_other();
  return m.library_copy_purchase_unanswered();
}

export function copyPurchaseChoices() {
  return ([null, 'purchased', 'other'] as const).map((value) => ({
    id: value ?? '',
    label: copyPurchaseLabel(value),
  }));
}
