import { pickText } from '@rezics/composition/display';

/** UI language fallback is explicit; authored value languages are never changed by this guide. */
export function definitionText(values: Record<string, string> | undefined, locale: string) {
  return pickText(values ?? {}, locale);
}
