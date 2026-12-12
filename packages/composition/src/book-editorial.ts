// SPDX-License-Identifier: Apache-2.0
import * as Type from './schema-builders.ts';
import type { CompositionNode, CompositionViolationCode } from './registry.ts';
import { localizedText, NODE_ID, plainText, subjectId } from './strings.ts';

export const BOOK_GUIDE_LIMITS = { chapters: 4, classics: 3 } as const;
export const BOOK_EDITORIAL_LIMITS = {
  featured: 5,
  daily: 31,
  themed: 2,
  guide: BOOK_GUIDE_LIMITS.chapters + BOOK_GUIDE_LIMITS.classics,
} as const;
export type BookEditorialSection = keyof typeof BOOK_EDITORIAL_LIMITS;
export type BookEditorialEntry = {
  id: string;
  note: Record<string, string>;
  workId?: string;
  collectionId?: string;
  /** Hosted chapter occurrence within the exact catalogue, never an outline index. */
  chapterId?: string;
  catalogueId?: string;
  day?: string;
};
export type BookEditorialProps = { id: string; section: BookEditorialSection; entries: BookEditorialEntry[] };
export type BookEditorialRead = Pick<BookEditorialProps, 'section' | 'entries'> & {
  kind: 'bookEditorial';
  limit: number;
};

const entry = Type.Object(
  {
    id: plainText({ maxLength: 64 }),
    note: localizedText({ maxLength: 280 }),
    workId: Type.Optional(subjectId()),
    collectionId: Type.Optional(subjectId()),
    chapterId: Type.Optional(subjectId()),
    catalogueId: Type.Optional(subjectId()),
    day: Type.Optional(plainText({ maxLength: 10 })),
  },
  { additionalProperties: false },
);

export const bookEditorialComponent = {
  type: 'BookEditorial',
  props: Type.Object(
    {
      section: Type.Union([
        Type.Literal('featured'),
        Type.Literal('daily'),
        Type.Literal('themed'),
        Type.Literal('guide'),
      ]),
      entries: Type.Array(entry, { maxItems: BOOK_EDITORIAL_LIMITS.daily }),
    },
    { additionalProperties: false },
  ),
  read(props: CompositionNode['props']): BookEditorialRead {
    const { section, entries } = props as BookEditorialProps;
    return { kind: 'bookEditorial', section, entries, limit: section === 'daily' ? 1 : entries.length };
  },
};

function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Complements the registry's closed schema. Share days across all slots of one page. */
export function validateBookEditorial(
  props: Record<string, unknown>,
  pointer: string,
  add: (pointer: string, code: CompositionViolationCode) => void,
  days = new Set<string>(),
): void {
  const { section, entries } = props;
  if (typeof section !== 'string' || !Object.hasOwn(BOOK_EDITORIAL_LIMITS, section) || !Array.isArray(entries)) return;
  if (entries.length > BOOK_EDITORIAL_LIMITS[section as BookEditorialSection]) add(`${pointer}/entries`, 'limit');
  const ids = new Set<string>();
  const works = new Set<string>();
  let chapters = 0;
  let classics = 0;
  for (const [index, item] of entries.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const path = `${pointer}/entries/${index}`;
    if (typeof item.id !== 'string' || !NODE_ID.test(item.id)) add(`${path}/id`, 'invalid');
    else if (ids.has(item.id)) add(`${path}/id`, 'duplicate');
    else ids.add(item.id);
    const note = item.note;
    if (
      !note ||
      typeof note !== 'object' ||
      Array.isArray(note) ||
      !Object.keys(note).length ||
      Object.values(note).some((text) => typeof text !== 'string' || !text.trim())
    )
      add(`${path}/note`, 'invalid');

    if (section === 'daily') {
      if (!validDay(item.day)) add(`${path}/day`, 'invalid');
      else if (days.has(item.day)) add(`${path}/day`, 'duplicate');
      else days.add(item.day);
    } else if (item.day !== undefined) add(`${path}/day`, 'invalid');

    if (section === 'themed') {
      if (item.collectionId === undefined) add(`${path}/collectionId`, 'invalid');
      if (item.workId !== undefined) add(`${path}/workId`, 'invalid');
    } else {
      if (item.workId === undefined) add(`${path}/workId`, 'invalid');
      if (section === 'featured') {
        if (works.has(item.workId)) add(`${path}/workId`, 'duplicate');
        works.add(item.workId);
      } else if (item.collectionId !== undefined) add(`${path}/collectionId`, 'invalid');
    }
    if (section === 'guide') {
      if (item.chapterId !== undefined) {
        if (item.catalogueId === undefined) add(`${path}/catalogueId`, 'invalid');
        if (++chapters > BOOK_GUIDE_LIMITS.chapters) add(path, 'limit');
      } else {
        if (item.catalogueId !== undefined) add(`${path}/chapterId`, 'invalid');
        if (++classics > BOOK_GUIDE_LIMITS.classics) add(path, 'limit');
      }
    } else {
      if (item.chapterId !== undefined) add(`${path}/chapterId`, 'invalid');
      if (item.catalogueId !== undefined) add(`${path}/catalogueId`, 'invalid');
    }
  }
}

/** Only the server supplies the observation. Candidates still require scoped target authorization. */
export function selectBookEditorial(
  read: Pick<BookEditorialRead, 'section' | 'entries'>,
  now: Date,
): BookEditorialEntry[] {
  if (read.section !== 'daily') return read.entries;
  const day = now.toISOString().slice(0, 10);
  const matches = read.entries.filter((entry) => entry.day === day);
  return matches.length === 1 ? matches : [];
}
