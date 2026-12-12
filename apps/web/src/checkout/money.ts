import { decodeRecordedMoneyUnit, decimalParts } from '@rezics/money';
import { stripeRecordedMoneyUnits } from './money-schema';
import { m } from '../paraglide/messages.js';

// Adopted documented currency vocabulary, used only for placement. Exponents always come from recorded metadata.
const displayCurrencies = new Set([
  'usd',
  'eur',
  'cad',
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
  'isk',
  'ugx',
  'huf',
  'twd',
]);

/** Exact signed recorded money. Intl chooses symbols, grouping and digits, never the unit or divisor. */
export function formatMinorAmount(
  locale: string,
  currency: string,
  minor: number,
  unit?: unknown,
  presentation: 'evidence' | 'summary' | 'summary-with-code' = 'evidence',
): string | null {
  if (!Number.isSafeInteger(minor) || typeof currency !== 'string' || !/^[a-z]{3}$/i.test(currency)) return null;
  const messageOptions = { locale: locale as never };
  const code = currency.toUpperCase();
  const reading = decodeRecordedMoneyUnit(unit, stripeRecordedMoneyUnits);
  if (reading.kind !== 'known')
    return m.money_raw_minor_unknown_unit({ amount: String(minor), currency: code }, messageOptions);
  if (!displayCurrencies.has(currency.toLowerCase()))
    return m.money_raw_minor_recorded_unit(
      {
        amount: String(minor),
        currency: code,
        exponent: String(reading.unit.exponent),
      },
      messageOptions,
    );
  const parts = decimalParts(minor, reading.unit.exponent);
  if (!parts.ok) return null;
  try {
    const { negative, whole, fraction, exponent } = parts.value;
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    });
    const signedWhole = negative ? (whole === 0n ? -0 : -whole) : whole;
    const localizedFraction = exponent
      ? new Intl.NumberFormat(locale, {
          useGrouping: false,
          minimumIntegerDigits: exponent,
          maximumFractionDigits: 0,
        }).format(fraction)
      : '';
    const display = formatter
      .formatToParts(signedWhole)
      .map((part) => (part.type === 'fraction' ? localizedFraction : part.value))
      .join('');
    if (presentation === 'summary-with-code') return display.includes(code) ? display : `${display} ${code}`;
    if (presentation === 'summary') return display;
    return m.money_formatted_recorded_minor(
      {
        display,
        amount: String(minor),
        currency: code,
        exponent: String(exponent),
      },
      messageOptions,
    );
  } catch {
    return null;
  }
}
