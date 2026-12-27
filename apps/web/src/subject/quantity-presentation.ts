import { m } from '../paraglide/messages.js';
import { byte, quantityPresentation, type QuantityUnitLabels } from './native-quantity';
export { quantityPresentation, quantityUnitLabel, unitSymbols, type QuantityUnitLabels } from './native-quantity';

/** Localize whole file sizes only. Fractional or bounded amounts keep their full lexical precision. */
export function quantityText(
  property: string,
  content: unknown,
  related: QuantityUnitLabels,
  locale: string,
  omitPlus = false,
) {
  const quantity = quantityPresentation(content, related, locale);
  if (!quantity) return null;
  if (
    property === 'wdt:P3575' &&
    content &&
    typeof content === 'object' &&
    'unit' in content &&
    content.unit === byte &&
    /^\+\d+$/u.test(quantity.numbers)
  )
    return new Intl.NumberFormat(locale, { style: 'unit', unit: 'byte', unitDisplay: 'long' }).format(
      BigInt(quantity.numbers),
    );
  const unit = quantity.unitLabel ?? m.quantity_unit_unavailable({}, { locale: locale as never });
  const amount = omitPlus ? quantity.numbers.replace(/^\+/u, '') : quantity.numbers;
  return unit ? `${amount} ${unit}` : amount;
}
