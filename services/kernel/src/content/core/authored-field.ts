import { CONTENT_AUTHORED_LANGUAGE_MAX, type ContentAuthoredFieldInput } from '../contract/index.ts';

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/u;

export function admitAuthoredLanguage(language: unknown): language is string {
  if (
    typeof language !== 'string' ||
    language.length < 1 ||
    language.length > CONTENT_AUTHORED_LANGUAGE_MAX ||
    CONTROL_CHARACTERS.test(language)
  )
    return false;
  try {
    new Intl.Locale(language);
    return true;
  } catch {
    return false;
  }
}

export function admitAuthoredRevision(revision: unknown): revision is number {
  return typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 1;
}

export function admitAuthoredFieldInput(input: ContentAuthoredFieldInput): string | null {
  if (!admitAuthoredLanguage(input.language)) return 'Invalid authored document language';
  if (!admitAuthoredRevision(input.revision))
    return 'Authored revision must be a positive safe integer allocated by semantic';
  return null;
}
