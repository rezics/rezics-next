import { ACCOUNT_CONTEXT_LIMITS, type AccountBiography } from './contract/discovery.ts';

/** The native read supplies at most 1025 code points, before any foreign hydration. */
export function accountBiography(value: string | null | undefined): AccountBiography {
  if (value === undefined) return { state: 'unavailable' };
  if (!value) return { state: 'absent' };
  let text = '',
    bytes = 0;
  for (const character of value) {
    const size = Buffer.byteLength(character);
    if (bytes + size > ACCOUNT_CONTEXT_LIMITS.biographyBytes) return { state: 'available', text, truncated: true };
    text += character;
    bytes += size;
  }
  return { state: 'available', text, truncated: false };
}
