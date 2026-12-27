import { readingTarget } from '@rezics/operations/resource';

export { readingTarget, readingNote, type ReadingTarget } from '@rezics/operations/resource';

export function notePreview(note: string) {
  const target = readingTarget(note);
  return target ? `${target.day} · ${target.chapter}` : note;
}

export function readingDate(day: string, locale: string) {
  return new Date(day).toLocaleDateString(locale, { timeZone: 'UTC', dateStyle: 'medium' });
}
