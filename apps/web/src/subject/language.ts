import { subjectOriginalLanguage, subjectTitleValues } from '@rezics/composition';
import type { Subject } from './read-contract.ts';

/** The property whose values are language codes. */
export const LANGUAGE_PROPERTY = 'schema:inLanguage';
export const LANGUAGE_CODE = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The language a subject was first written in. */
export function originalLanguage(subject: Subject): string | undefined {
  return subjectOriginalLanguage(subject.statements);
}

/** The title the subject was first written under, with its language, when it has one. */
export function originalTitle(subject: Subject): { text: string; lang: string } | undefined {
  const lang = originalLanguage(subject);
  if (lang === undefined) return undefined;
  const label = Object.hasOwn(subject.labels, lang) ? subject.labels[lang] : undefined;
  if (label) return { text: label, lang };
  for (const content of subjectTitleValues(subject.statements, 'schema:name')) {
    if (record(content) && content.language === lang && typeof content.text === 'string' && content.text)
      return { text: content.text, lang };
  }
}

/** The name of a language the reader did not ask for, in the reader's language; undefined for their own. */
export function foreignLanguageName(lang: string | null | undefined, locale: string): string | undefined {
  if (!lang || lang === locale) return undefined;
  const primary = (tag: string) => tag.split('-')[0];
  // The unqualified language (`zh` for a `zh-Hans` reader) is theirs too.
  if (lang === primary(locale)) return undefined;
  return languageName(lang, locale);
}

/** A language's name in the reader's language; a code the platform has no name for has none. */
export function languageName(code: string, locale: string): string | undefined {
  if (!LANGUAGE_CODE.test(code)) return undefined;
  try {
    return new Intl.DisplayNames([locale], { type: 'language', fallback: 'none' }).of(code) ?? undefined;
  } catch {
    return undefined;
  }
}
