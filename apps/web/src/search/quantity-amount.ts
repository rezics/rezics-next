import { canonicalQuantityDecimal } from '@rezics/filter';
import * as v from 'valibot';

export const quantityAmount = v.pipe(
  v.string(),
  v.check((amount) => canonicalQuantityDecimal(amount) === amount),
);
