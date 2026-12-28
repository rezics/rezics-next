import { readingTarget } from '@rezics/operations/resource';
import { collectionStoryMembers } from './collection-stories';

const discussion = '01a17a3b-09b4-77bf-a24b-1234ebeab5b2/01a17a3b-09b4-77c0-86c5-123438ddb82b';
const readings = [
  `[readalong 2028-02-22 ${discussion}] Chapter 2\r\nWhich details recur?\r\nBring a question.`,
  '[readalong 2028-02-22] Chapter 2\nTry the same passage with another translation.',
  '[readalong 2028-02-23] Chapter 3',
  '[readalong 2028-02-24] Chapter 4',
  '[readalong 2028-02-25] Chapter 5',
  '[readalong 2028-02-26] Chapter 6',
  '[readalong 2028-02-27] Chapter 7',
  '[readalong 2028-02-29] Closing discussion',
  '[readalong 2028-02-30] Check this date',
  'Optional reading after the last discussion.',
];

export function readingShiftMembers() {
  return Array.from({ length: 100 + readings.length }, (_, index) => ({
    ...structuredClone(collectionStoryMembers[0]!),
    id: '01a17a3b-6e78-73b5-9efd-f4cc07' + String(index).padStart(6, '0'),
    note:
      readings[index - 100] ??
      `[readalong ${new Date(Date.UTC(2018, 0, index + 1)).toISOString().slice(0, 10)}] Reading ${index + 1}`,
  }));
}

export function readingShiftPage<T extends { note: string | null }>(members: T[], query: URLSearchParams) {
  const start = query.get('readingFrom');
  const cursor = query.get('cursor');
  if (!start)
    return cursor
      ? { status: 200, members: members.slice(100), next: null }
      : { status: 200, members: members.slice(0, 100), next: 'winter' };
  const dated = members
    .flatMap((member) => {
      const target = readingTarget(member.note);
      return target && target.day >= start ? [{ member, day: target.day }] : [];
    })
    .sort((a, b) => a.day.localeCompare(b.day));
  return { status: 200, members: dated.map((item) => item.member), next: null };
}
