const DECIMAL_LIMIT = 127;

type DecimalParts = { negative: boolean; digits: string; point: number };

function decimalParts(input: string): DecimalParts | undefined {
  if (typeof input !== 'string' || input.length > DECIMAL_LIMIT) return undefined;
  const match = /^([+-]?)([0-9]+)(?:\.([0-9]+))?(?:e([+-]?[0-9]+))?$/i.exec(input);
  if (!match || match[0].length !== input.length) return undefined;
  const whole = match[2]!;
  const raw = whole + (match[3] ?? '');
  const significant = raw.replace(/^0+/, '');
  if (!significant) return { negative: false, digits: '', point: 0 };
  const point = whole.length + Number(match[4] ?? 0) - (raw.length - significant.length);
  if (!Number.isSafeInteger(point)) return undefined;
  return { negative: match[1] === '-', digits: significant.replace(/0+$/, ''), point };
}

function spellDecimal(parts: DecimalParts): string | undefined {
  const { negative, digits, point } = parts;
  if (!digits) return '0';
  if (Math.abs(point) > DECIMAL_LIMIT) return undefined;
  const body =
    point <= 0
      ? `0.${'0'.repeat(-point)}${digits}`
      : point < digits.length
        ? `${digits.slice(0, point)}.${digits.slice(point)}`
        : digits.padEnd(point, '0');
  const decimal = negative ? `-${body}` : body;
  return decimal.length <= DECIMAL_LIMIT ? decimal : undefined;
}

/** Canonical spelling of a native decimal amount. Native quantities use plain decimal text. */
export function canonicalQuantityDecimal(input: unknown): string | undefined {
  if (typeof input !== 'string' || /e/i.test(input)) return undefined;
  const parts = decimalParts(input);
  return parts && spellDecimal(parts);
}

/** Convert a text field's decimal or exponent notation to the bounded native spelling. */
export function quantityDecimalFromInput(input: string): string | undefined {
  if (input.length > DECIMAL_LIMIT) return undefined;
  const normalized = input
    .replace(/^([+-]?)\.(?=[0-9])/, (_, sign: string) => `${sign}0.`)
    .replace(/([0-9])\.(?=e|$)/i, '$1');
  const parts = decimalParts(normalized);
  return parts && spellDecimal(parts);
}

/** Compare decimals without passing the significant digits through a JavaScript number. */
export function compareDecimals(left: string, right: string): number | undefined {
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (!a || !b) return undefined;
  if (a.negative !== b.negative) return a.negative ? -1 : 1;
  let order = 0;
  if (!a.digits || !b.digits) order = Math.sign(a.digits.length - b.digits.length);
  else if (a.point !== b.point) order = Math.sign(a.point - b.point);
  else if (a.digits !== b.digits) order = a.digits < b.digits ? -1 : 1;
  return a.negative && order !== 0 ? -order : order;
}
