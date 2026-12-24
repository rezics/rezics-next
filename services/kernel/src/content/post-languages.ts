import { canonicalLanguageKey } from '@rezics/definitions/language';
import { hasDocumentContent, type DocumentSnapshot } from '@rezics/document';
import { InvalidDocumentError } from './document.ts';

export type TranslationInput = { sourceLanguage: string; language: string; title?: string };
export type TranslationPin = { language: string; revisionId: string; sourceRevisionId: string };
export type PostLanguages = {
  sourceLanguage: string;
  sourceRevisionId: string;
  choices: TranslationPin[];
};
export type PostTranslation = TranslationPin & { title?: string; body: DocumentSnapshot };

export const translationLimit = 32;

// A new source never republishes a translation. Keep only pointers to separately
// disclosed revisions. A different language for the original starts a new set.
export function reviseOriginal(previous: PostLanguages | null, revisionId: string, original: DocumentSnapshot) {
  if (!previous) return null;
  const declared = original.doc.attrs?.lang;
  if (declared && canonicalLanguageKey(declared) !== previous.sourceLanguage) return null;
  return { ...previous, sourceRevisionId: revisionId };
}

export function publishTranslation(
  previous: PostLanguages | null,
  head: string,
  revisionId: string,
  original: DocumentSnapshot,
  input: TranslationInput,
  body: DocumentSnapshot,
  opening: boolean,
) {
  const { sourceLanguage, language, title } = input;
  if (
    !sourceLanguage ||
    canonicalLanguageKey(sourceLanguage) !== sourceLanguage ||
    !language ||
    canonicalLanguageKey(language) !== language ||
    language === sourceLanguage ||
    (previous && previous.sourceLanguage !== sourceLanguage) ||
    (original.doc.attrs?.lang && canonicalLanguageKey(original.doc.attrs.lang) !== sourceLanguage) ||
    (body.doc.attrs?.lang && canonicalLanguageKey(body.doc.attrs.lang) !== language) ||
    body.profile !== 'text' ||
    !hasDocumentContent(body) ||
    (title !== undefined && (!opening || !title.trim() || [...title].length > 1024))
  )
    throw new InvalidDocumentError('Invalid translation');

  const choices = previous?.choices.filter((choice) => choice.language !== language) ?? [];
  if (choices.length >= translationLimit) throw new InvalidDocumentError('Too many Post languages');
  const sourceRevisionId = previous?.sourceRevisionId ?? head;
  const pin = { language, revisionId, sourceRevisionId };
  return {
    translations: { sourceLanguage, sourceRevisionId, choices: [...choices, pin] },
    translation: { ...pin, ...(title ? { title } : {}), body },
  };
}
