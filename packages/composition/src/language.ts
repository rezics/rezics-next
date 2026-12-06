// SPDX-License-Identifier: Apache-2.0
function primarySubtag(tag: string): string {
  const dash = tag.indexOf('-');
  return (dash === -1 ? tag : tag.slice(0, dash)).toLowerCase();
}

function sameLanguageTag(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function matchingLanguage(available: Set<string>, preferred: string): string | undefined {
  if (available.has(preferred)) return preferred;
  return [...available].filter((tag) => sameLanguageTag(tag, preferred)).sort()[0];
}

/** Traditional-script Chinese: the script subtag or one of the regions that write it. */
function traditional(tag: string): boolean {
  return /-(?:Hant|TW|HK|MO)(?:-|$)/i.test(tag);
}

/**
 * The reader's fallback list: the locale, its primary language, the other scripts of that language in a fixed order
 * (zh-Hans reads zh-Hant, zh-Hant reads zh-Hans), then English.
 */
export function localeChain(locale: string): string[] {
  const primary = primarySubtag(locale);
  const chain = [locale];
  if (!sameLanguageTag(primary, locale)) chain.push(primary);
  if (primary === 'zh') {
    const scripts = traditional(locale) ? ['zh-Hant', 'zh-Hans'] : ['zh-Hans', 'zh-Hant'];
    for (const script of scripts) if (!chain.some((tag) => sameLanguageTag(tag, script))) chain.push(script);
  }
  if (!chain.some((tag) => sameLanguageTag(tag, 'en'))) chain.push('en');
  return chain;
}

/**
 * The language to read from among `languages`. Walks `localeChain(locale)`, offers other regions or scripts of the
 * reader's language and then `original` (the language the subject was first written in) before English, and ends
 * with the first language in code-unit order.
 */
export function pickLanguage(languages: Iterable<string>, locale: string, original?: string): string | undefined {
  const available = new Set(languages);
  if (available.size === 0) return undefined;
  const chain = localeChain(locale);
  const primary = primarySubtag(locale);
  const english = primary === 'en' ? [] : ['en'];
  const lead = primary === 'en' ? chain : chain.slice(0, -1);
  const related = [...available]
    .filter((tag) => primarySubtag(tag) === primary && !chain.some((preferred) => sameLanguageTag(preferred, tag)))
    .sort();
  const origins =
    original === undefined
      ? []
      : [
          original,
          primarySubtag(original),
          ...[...available].filter((tag) => primarySubtag(tag) === primarySubtag(original)).sort(),
        ];
  for (const tag of [...lead, ...related, ...origins, ...english]) {
    const match = matchingLanguage(available, tag);
    if (match !== undefined) return match;
  }
  return [...available].sort()[0];
}

/** `pickLanguage` over the entries that hold text, with the chosen text and its language. */
export function pickText(
  value: string | Record<string, string>,
  locale: string,
  original?: string,
): { text: string; lang: string | null } {
  if (typeof value === 'string') return { text: value, lang: null };
  const lang = pickLanguage(
    Object.keys(value).filter((tag) => value[tag]),
    locale,
    original,
  );
  if (lang === undefined) return { text: '', lang: null };
  return { text: value[lang] ?? '', lang };
}

function languageRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Effective value statements for Subject address labels and original titles. */
export function subjectTitleValues(statements: unknown, property: 'schema:name' | 'schema:inLanguage'): unknown[] {
  const rows = languageRecord(statements) && Object.hasOwn(statements, property) ? statements[property] : undefined;
  if (!Array.isArray(rows)) return [];
  // A withheld value cannot take precedence over a readable statement.
  const ranked = rows.filter((row): row is Record<string, unknown> => languageRecord(row) && row.value !== undefined);
  const preferred = ranked.filter(({ rank }) => rank === 'preferred');
  const selected = preferred.length ? preferred : ranked.filter(({ rank }) => rank === 'normal');
  return selected.flatMap(({ value }) => (languageRecord(value) && value.type === 'value' ? [value.content] : []));
}

const originalLanguageCode = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;

/** The original title's language takes precedence over the effective inLanguage values. */
export function subjectOriginalLanguage(statements: unknown): string | undefined {
  for (const value of subjectTitleValues(statements, 'schema:name')) {
    if (languageRecord(value) && typeof value.language === 'string' && originalLanguageCode.test(value.language))
      return value.language;
  }
  for (const value of subjectTitleValues(statements, 'schema:inLanguage')) {
    if (typeof value === 'string' && originalLanguageCode.test(value)) return value;
  }
}

export type SubjectOverviewAddress = {
  id: string;
  labels: Record<string, string>;
  originalLanguage?: string;
};
export type SubjectOverviewAddressRequest = { slug: string; locale: string; unlabelled: string };
