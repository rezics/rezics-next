import { isPositiveUnits } from './address';

// Keep only the last locale and precision. Never retain an amount or draft.
let last: ReturnType<typeof amountFormats> | undefined;

function amountFormats(locale: string) {
  const whole = new Intl.NumberFormat(locale);
  const parts = whole.formatToParts(10000.1);
  let tail: { scale: number; denominator: bigint; digits: Intl.NumberFormat } | undefined;
  return {
    locale,
    whole,
    decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
    group: parts.find((part) => part.type === 'group')?.value,
    fraction(scale: number) {
      if (!tail || tail.scale !== scale) {
        tail = {
          scale,
          denominator: 10n ** BigInt(scale),
          digits: new Intl.NumberFormat(locale, { minimumIntegerDigits: scale, useGrouping: false }),
        };
      }
      return tail;
    },
  };
}

function formatsFor(locale: string) {
  if (!last || last.locale !== locale) last = amountFormats(locale);
  return last;
}

/** Format ledger minor units without a floating-point round trip, including the pending balance. */
export function formatEconomyAmount(locale: string, units: string, scale = 0): string {
  const signed = BigInt(units);
  const formats = formatsFor(locale);
  if (scale === 0) return formats.whole.format(signed);
  const { denominator, digits } = formats.fraction(scale);
  const absolute = signed < 0n ? -signed : signed;
  const whole = absolute / denominator;
  const fraction = digits.format(absolute % denominator);
  const parts = formats.whole.formatToParts(signed < 0n ? (whole === 0n ? -0 : -whole) : whole);
  const lastNumber = parts.findLastIndex((part) => part.type === 'integer');
  return parts
    .map((part, index) => (index === lastNumber ? part.value + formats.decimal + fraction : part.value))
    .join('');
}

// Accept the same decimal separator the reader sees. Never round, truncate or interpret grouping.
export function parseEconomyAmount(locale: string, value: string, scale: number) {
  const [whole, fraction, extra] = value.trim().split(formatsFor(locale).decimal);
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
  const { group } = formatsFor(locale);
  const amount = formatEconomyAmount(locale, units, scale);
  return group ? amount.replaceAll(group, '') : amount;
}

export function assetAmount(locale: string, currency: { assetId: string; scale: number }, amount: string) {
  return `${formatEconomyAmount(locale, amount, currency.scale)} ${currency.assetId}`;
}
