/** A portable first line in the occurrence's curator note. Unknown formats remain ordinary prose. */
export type ReadingTarget = { day: string; chapter: string; prompt: string };

export function readingTarget(note: string | undefined | null): ReadingTarget | undefined {
  if (!note?.startsWith('[readalong ')) return;
  const match = /^\[readalong (\d{4}-\d{2}-\d{2})\] ([^\r\n]+)(?:\r?\n([\s\S]*))?$/.exec(note);
  if (!match) return;
  const [, day, chapter, prompt = ''] = match;
  if (!day || day.startsWith('0000') || !chapter?.trim()) return;
  const date = new Date(day);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return;
  return { day, chapter, prompt };
}

export function readingNote({ day, chapter, prompt }: ReadingTarget) {
  return `[readalong ${day}] ${chapter}${prompt ? '\n' + prompt : ''}`;
}

export function notePreview(note: string) {
  const target = readingTarget(note);
  return target ? `${target.day} · ${target.chapter}` : note;
}

export function readingDate(day: string, locale: string) {
  return new Date(day).toLocaleDateString(locale, { timeZone: 'UTC', dateStyle: 'medium' });
}
