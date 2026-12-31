import type { HostedChapterWindowPage, HostedChapterWindowRequest } from './hosted-contract';
import type { DraftChapter } from './outline-chapters';

export type ChapterRange = Pick<HostedChapterWindowPage, 'chapterCount' | 'firstChapter' | 'lastChapter'> & {
  items: DraftChapter[];
};
export type ChapterQuery = HostedChapterWindowRequest['query'];
export type Direction = 'earlier' | 'later';

export function chapterRange(page: HostedChapterWindowPage): ChapterRange {
  const { firstChapter, lastChapter, chapterCount } = page;
  return {
    firstChapter,
    lastChapter,
    chapterCount,
    items: page.items.map(({ parts, selectedLanguage, ...row }) => ({
      ...row,
      language: selectedLanguage ?? null,
      path: parts.join(' / '),
    })),
  };
}

/** Only a complete number is an address. A title such as “Crossing 521” stays a title. */
export function chapterAddress(text: string) {
  const match = /^(?:(?:第|#)\s*)?(\d+)\s*(?:章[节節]?|[节節])?$/.exec(text.normalize('NFKC').trim());
  return match ? Number(match[1]) : undefined;
}

const retained = 100;
const pageSize = 20;

/** Check the largest possible eviction before a read. Sparse title matches can occupy
 * many more ranks than rows, so keep coverage separately from the retained titles. */
export function retiringChapters(range: ChapterRange, direction: Direction) {
  const count = range.items.length + pageSize - retained;
  if (count <= 0) return;
  const edge = direction === 'earlier' ? range.items.slice(-count) : range.items.slice(0, count);
  return edge.map((item) => item.occurrenceId);
}

export function extendChapters(current: ChapterRange, page: ChapterRange, direction: Direction): ChapterRange {
  const [before, after] = direction === 'earlier' ? [page, current] : [current, page];
  const items = [...before.items, ...after.items];
  if (
    before.chapterCount !== after.chapterCount ||
    before.lastChapter + 1 !== after.firstChapter ||
    new Set(items.map((row) => row.occurrenceId)).size !== items.length
  )
    throw new Error('Inconsistent chapter range');
  let firstChapter = before.firstChapter;
  let lastChapter = after.lastChapter;
  if (items.length > retained) {
    if (direction === 'earlier') {
      items.splice(retained);
      lastChapter = items.at(-1)!.number;
    } else {
      items.splice(0, items.length - retained);
      firstChapter = items[0]!.number;
    }
  }
  return { chapterCount: current.chapterCount, firstChapter, lastChapter, items };
}
