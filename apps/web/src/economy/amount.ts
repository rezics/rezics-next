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
