import { chooseLabel } from '../semantic/language.ts';
import { sortName } from '../semantic/title-sort-key.ts';

export const SHELF_TITLE_KEY_POLICY = 'semantic-sort-name-v2';
const KEY_CODEPOINT_LIMIT = 256;

/** Undefined is an unfiltered visit. An invalid filter must never widen that visit. */
export function shelfTitleMatch({ titlePrefix, titleContains, orderBy }: Record<string, unknown>) {
  if (titlePrefix === undefined && titleContains === undefined) return undefined;
  if (orderBy !== 'title' || (titlePrefix !== undefined && titleContains !== undefined)) return null;
  const raw = titlePrefix === undefined ? titleContains : titlePrefix;
  if (typeof raw !== 'string' || raw.length > 128 || /[\p{Cc}\p{Cs}]/u.test(raw)) return null;
  const term = sortName(raw.trim());
  if (!term || [...term].length > KEY_CODEPOINT_LIMIT) return null;
  return titlePrefix === undefined ? { titleContains: term } : { titlePrefix: term };
}

/** Index all widths, probe only the widest available one. Include the generation in the GIN intersection. */
export function shelfTitleFragments(generation: string, text: string, probe = false) {
  const points = [...text];
  const width = Math.min(3, points.length);
  const fragments = new Set([generation]);
  for (let size = probe ? width : 1; size <= width && size > 0; size++) {
    for (let i = 0; i <= points.length - size; i++) {
      fragments.add(points.slice(i, i + size).join(''));
    }
  }
  return [...fragments];
}

export type ShelfTitleKey =
  | { coverage: 'labelled'; language: string; bytes: Uint8Array; normalized: string }
  | { coverage: 'missing'; language: string | null; bytes: null };

/** Derive only from labels already disclosed by Semantic, using its existing language-selection rule. */
export function shelfTitleKey(
  labels: Readonly<Record<string, string>>,
  languages: readonly string[],
  originalLanguage?: string | null,
): ShelfTitleKey {
  const label = chooseLabel(labels, languages, originalLanguage);
  if (!label || label.value.length === 0)
    return { coverage: 'missing', language: label?.language ?? null, bytes: null };
  const normalized = sortName(label.value);
  const prefix = [...normalized].slice(0, KEY_CODEPOINT_LIMIT).join('');
  return { coverage: 'labelled', language: label.language, bytes: Buffer.from(prefix, 'utf8'), normalized };
}
