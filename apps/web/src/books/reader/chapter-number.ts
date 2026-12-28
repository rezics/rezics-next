import type { BookChapterPage } from './source';

export type ChapterOrder = { originChapter?: number };

/** A chapter's ordinal counts earlier chapters across part boundaries, including unavailable slots. */
export function previousChapterOrder({
  items,
  nextCursor,
  originChapter,
}: ChapterOrder & { items: readonly unknown[]; nextCursor: string | null }): ChapterOrder {
  if (originChapter === undefined || !Number.isSafeInteger(originChapter)) return {};
  // This first page is nearest-first. Reject contradictory ranks without affecting chapter navigation.
  const counted = items.length + 1;
  if (nextCursor === null && originChapter !== counted) return {};
  if (nextCursor !== null && (!items.length || originChapter <= counted)) return {};
  return { originChapter };
}

export function hostedChapterNumber(page: BookChapterPage & ChapterOrder) {
  const chapter = page.originChapter;
  return chapter !== undefined && Number.isSafeInteger(chapter) && chapter > 0 ? chapter : undefined;
}

/** Compare decimal ordinals without converting an edition's labels to floating point. */
export function printedChapterPosition(raw?: string) {
  const match = raw?.match(/^([+-]?)([0-9]+)(?:[.]([0-9]+))?$/);
  if (!match) return;
  const integer = match[2]!.replace(/^0+(?=[0-9])/, '');
  const fraction = match[3]?.replace(/0+$/, '');
  const sign = match[1] === '-' && (integer !== '0' || fraction) ? '-' : '';
  return sign + integer + (fraction ? '.' + fraction : '');
}

/** Only reader input may include the current chapter label or fullwidth decimal characters. */
export function enteredChapterPosition(raw: string, limit: number, label: (chapter: string) => string) {
  const input = raw.trim();
  const [prefix = '', suffix = ''] = label('#')
    .split('#')
    .map((part) => part.trim());
  const number =
    input.startsWith(prefix) && input.endsWith(suffix)
      ? input.slice(prefix.length, input.length - suffix.length).trim()
      : input;
  // A field maxlength could silently truncate a pasted label to a different chapter.
  if (number.length > limit) return;
  return printedChapterPosition(
    number.replace(/[０-９＋－．]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0)),
  );
}
