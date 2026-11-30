const LANGUAGE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;
export const MAX_HIT_LANGUAGES = 8;

export function supportedHitLanguage(tag: string) {
  return tag.length <= 35 && LANGUAGE.test(tag);
}

/** Translate negotiated HTTP ranges into the optional bounded Search operand. */
export function preferredHitLanguages(ranges: readonly string[]): string[] | undefined {
  const selected = new Map<string, string>();
  for (const range of ranges) {
    const key = range.toLowerCase();
    if (supportedHitLanguage(range) && !selected.has(key)) selected.set(key, range);
    if (selected.size === MAX_HIT_LANGUAGES) break;
  }
  return selected.size ? [...selected.values()] : undefined;
}
