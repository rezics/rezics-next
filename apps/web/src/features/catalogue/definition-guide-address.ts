import { guideCompareValue } from './definition-guide-comparison';
import type { GuideAddress } from './definition-guide';

export const guideIdentifierLimit = 4_194_304;

export function guideAddress(value: unknown): GuideAddress {
  const input = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const result: GuideAddress = {};
  for (const key of ['type', 'property', 'release', 'returnTo', 'compare'] as const) {
    if (input[key] !== undefined) {
      const limit =
        key === 'returnTo'
          ? 2048
          : key === 'compare'
            ? 32
            : key === 'type' || key === 'property'
              ? guideIdentifierLimit
              : 256;
      if (typeof input[key] !== 'string' || input[key].length > limit) throw new Error('Invalid guide address');
      if (key === 'compare') {
        if (input[key] === guideCompareValue) result.compare = guideCompareValue;
        continue;
      }
      result[key] = input[key];
    }
  }
  return result;
}
