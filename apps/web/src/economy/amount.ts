import { isPositiveUnits } from './address';

/** Format ledger minor units without a floating-point round trip, including the pending balance. */
export function formatEconomyAmount(locale: string, units: string, scale = 0): string {
  const signed = BigInt(units);
  const formatter = new Intl.NumberFormat(locale);
  if (scale === 0) return formatter.format(signed);
  const denominator = 10n ** BigInt(scale);
  const absolute = signed < 0n ? -signed : signed;
  const whole = absolute / denominator;
  const fraction = new Intl.NumberFormat(locale, {
    minimumIntegerDigits: scale,
    useGrouping: false,
  }).format(absolute % denominator);
  const decimal = formatter.formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
  const parts = formatter.formatToParts(signed < 0n ? (whole === 0n ? -0 : -whole) : whole);
  const lastNumber = parts.findLastIndex((part) => part.type === 'integer');
  return parts.map((part, index) => (index === lastNumber ? part.value + decimal + fraction : part.value)).join('');
}

// Accept the same decimal separator the reader sees. Never round, truncate or interpret grouping.
export function parseEconomyAmount(locale: string, value: string, scale: number) {
  const separator =
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
  const [whole, fraction, extra] = value.trim().split(separator);
  if (
    !whole ||
    !/^[0-9]+$/.test(whole) ||
    extra !== undefined ||
    (fraction !== undefined && (!/^[0-9]+$/.test(fraction) || fraction.length > scale))
  )
    return null;
  const units = (whole + (fraction ?? '').padEnd(scale, '0')).replace(/^0+/, '');
  return isPositiveUnits(units) ? units : null;
}

/** A decimal draft uses the locale separator and no groups. */
export function economyAmountInput(locale: string, units: string, scale: number) {
  const group = new Intl.NumberFormat(locale).formatToParts(10000).find((part) => part.type === 'group')?.value;
  const amount = formatEconomyAmount(locale, units, scale);
  return group ? amount.replaceAll(group, '') : amount;
}

export function assetAmount(locale: string, currency: { assetId: string; scale: number }, amount: string) {
  return `${formatEconomyAmount(locale, amount, currency.scale)} ${currency.assetId}`;
}
