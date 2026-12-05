// Compare decimal values independently of their spelling before projecting to a Search double.
function decimalIdentity(input: string): string | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(input);
  if (!match) return null;
  const digits = (match[2]! + (match[3] ?? '')).replace(/^0+/, '');
  if (!digits) return '0';
  const significant = digits.replace(/0+$/, '');
  const exponent = Number(match[4] ?? 0) - (match[3]?.length ?? 0) + digits.length - significant.length;
  if (!Number.isSafeInteger(exponent)) return null;
  return `${match[1] === '-' ? '-' : ''}${significant}e${exponent}`;
}

function pointQuantityIdentity(amount: string, content: Readonly<Record<string, unknown>>): string | null {
  const identity = decimalIdentity(amount);
  if (identity === null) return null;
  for (const key of ['lowerBound', 'upperBound'] as const) {
    const bound = content[key];
    if (bound !== undefined && (typeof bound !== 'string' || decimalIdentity(bound) !== identity)) return null;
  }
  return identity;
}

export function isPointQuantity(amount: string, content: Readonly<Record<string, unknown>>): boolean {
  return pointQuantityIdentity(amount, content) !== null;
}

export function searchQuantityFacet(amount: string, unit: string, content: Readonly<Record<string, unknown>>) {
  const value = Number(amount);
  const unproven = { kind: 'quantity-unproven' as const, unit };
  if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) return unproven;
  const identity = pointQuantityIdentity(amount, content);
  if (identity === null || identity !== decimalIdentity(String(value))) return unproven;
  // Search JSON serializes either numeric zero as 0. Keep the projected value equal to its wire form.
  return { kind: 'quantity' as const, amount: value === 0 ? 0 : value, unit };
}
