import type { KernelClient } from '@rezics/client';
import { requestChapterSearch } from '@rezics/client/chapter-discovery';
import { literaryReaderType, PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { chapterPlacementMatch } from '@rezics/composition/chapter-discovery';
import { spoilerLevel } from '../../features/pages/shared';
import { withSubjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import type { Locale } from '../../paraglide/runtime.js';
import { loadSubject, subjectViewHref } from '../../subject/load-subject';
import { bookWorkReturn, parseCanonicalChapterHref } from './address';
import { bookContentsChaptersFragment, chapterRecordFragment } from './book-link';
import { chapterReading, chapterWindow, type ChapterPlacement, type ChapterSeek } from './catalogue-chapters';
import { printedChapterPosition } from './chapter-number';
import { parseChapterPoint } from './chapter-point';
import { nativeBookSelection } from './languages';
import { sameSelection, type BookChapterAddress } from './source';

export type ChapterRecordInput = {
  address: BookChapterAddress;
  subjectId: string | null;
  chapter: number | null;
  workReturn: string | null;
  locale: Locale;
  cursor?: string;
};
export type ChapterRecordResult =
  | { state: 'ready'; href: string; commentsHref: string }
  | { state: 'preparing'; next: string }
  | { state: 'unavailable'; restart?: true }
  | { state: 'unlinked' };

const unavailable = { state: 'unavailable' } as const;
const unlinked = { state: 'unlinked' } as const;

function matchesReading(href: string, { publication, selection }: BookChapterAddress) {
  const reading = parseCanonicalChapterHref(href);
  return (
    reading?.input.catalogueId === publication.id &&
    reading.release === publication.releaseRevisionId &&
    sameSelection(reading.selection, selection)
  );
}

function returnHint(value: string | null) {
  const accepted = bookWorkReturn(value);
  if (!accepted) return;
  const address = new URL(accepted, 'https://rezics.invalid');
  const id = address.pathname.split('/')[3];
  if (address.hash !== chapterRecordFragment) return { holder: id };
  const via = bookWorkReturn(address.searchParams.get('via'));
  if (!via) return { chapter: id };
  const origin = new URL(via, address);
  const focus = origin.searchParams.get('focus');
  if (
    (origin.hash !== '#literary-reader' && origin.hash !== bookContentsChaptersFragment) ||
    origin.searchParams.get('context') !== PAGE_GLOBAL_CONTEXT ||
    origin.searchParams.has('realm') ||
    !focus?.startsWith('chapter:')
  )
    return;
  const point = parseChapterPoint(focus.slice(8));
  if (!point || point.subject !== id) return;
  const holder = focus.split(':')[4] ?? origin.pathname.split('/')[3];
  return { chapter: id, holder, seek: { ...point, subject: holder } };
}

function parentPoint(holder: string, row: { statement: string; position?: string | undefined }) {
  return { subject: holder, statement: row.statement, position: printedChapterPosition(row.position) ?? '~' };
}

/** Only called after Content has disclosed the exact reader selection. */
export async function findReaderChapter(
  client: KernelClient,
  { address, subjectId, chapter, workReturn, locale, cursor }: ChapterRecordInput,
  signal: AbortSignal,
): Promise<ChapterRecordResult> {
  const hint = returnHint(workReturn);
  const holder = subjectId ?? hint?.holder;
  const scope = { context: PAGE_GLOBAL_CONTEXT, locale, cursor: null, spoiler: 0 };

  // A withdrawn origin cannot rule out a different Chapter in the same book.
  async function verify(
    id: string,
    parentId?: string,
    seek?: ChapterSeek,
    confirmedHref?: string,
  ): Promise<ChapterRecordResult | null> {
    const record = await loadSubject(client, id, locale, signal);
    if (record.kind !== 'subject' || record.value.id !== id || record.value.subject.type !== 'schema:Chapter')
      return null;
    const readings = (record.value.subject.statements[chapterReading] ?? []).filter(
      (row) =>
        row.rank !== 'deprecated' &&
        spoilerLevel(row) === 0 &&
        row.property.id === chapterReading &&
        row.property.data_type === 'string' &&
        row.value.type === 'value' &&
        typeof row.value.content === 'string' &&
        (!confirmedHref || row.value.content === confirmedHref) &&
        matchesReading(row.value.content, address),
    );
    if (!readings.length) return null;

    const parents = await chapterWindow(client, { ...scope, id, inverse: true }, signal);
    if (!parents) return unavailable;
    // Hosted discovery checked every membership of this Chapter in the
    // selected holder. Other books can fill the inverse window by themselves.
    const repeated = (rows: ChapterPlacement[]) =>
      rows.some((row) => row.id === parentId && row.statement !== seek?.statement);
    const requested = (row: ChapterPlacement) =>
      (!parentId || row.id === parentId) && (!seek || row.statement === seek.statement);
    const matchingParent = (rows: ChapterPlacement[]) => {
      const unique = confirmedHref
        ? !repeated(parents.items) && !repeated(rows)
        : parents.next === null && parents.items.length === 1;
      return rows.find(
        (row) =>
          requested(row) &&
          readings.some((reading) => chapterPlacementMatch(reading.qualifiers, { statement: row.statement, unique })),
      );
    };
    let parent = matchingParent(parents.items);
    let present = parents.items.some(requested);
    if (!parent && parents.next && seek) {
      const focused = await chapterWindow(client, { ...scope, id, inverse: true, seek }, signal);
      if (!focused) return unavailable;
      present ||= focused.items.some(requested);
      parent = matchingParent(focused.items);
    }
    // A retired placement or an unscoped return can no longer select a
    // particular copy. A visible, explicitly selected copy still binds.
    if (!parent && parentId && (!seek || !present)) return null;
    const context = new URLSearchParams({ context: scope.context });
    const href = subjectViewHref(record.value, locale, 'overview', context.toString());
    const commentsHref = subjectViewHref(record.value, locale, 'discussion', context.toString());
    if (!parent) {
      if (parents.next) return unavailable;
      if (parentId || parents.items.length || !readings.some((row) => chapterPlacementMatch(row.qualifiers, undefined)))
        return unlinked;
      return { state: 'ready', href, commentsHref };
    }

    const book = await loadSubject(client, parent.id, locale, signal);
    if (
      book.kind !== 'subject' ||
      book.value.id !== parent.id ||
      !literaryReaderType(book.value.subject.type, book.value.read.summary?.types)
    )
      return unavailable;
    context.set('focus', ['chapter', parent.statement, id, printedChapterPosition(parent.position) ?? '~'].join(':'));
    const via = subjectViewHref(book.value, locale, 'contents', context.toString()) + '#literary-reader';
    signal.throwIfAborted();
    return {
      state: 'ready',
      href: withSubjectVisitReturn(href, via, locale),
      commentsHref: withSubjectVisitReturn(commentsHref, via, locale),
    };
  }

  // A Chapter return can name a standalone record, or disambiguate repeated placements.
  if (!cursor && hint?.chapter && (!subjectId || !hint.holder || subjectId === hint.holder)) {
    const linked = await verify(hint.chapter, holder, hint.seek);
    if (linked) return linked;
  }
  if (!holder) return unlinked;

  // Seek directly in a long book. Printed positions and hosted ordinals need not agree.
  if (!cursor && chapter !== null) {
    const position = String(chapter);
    const page = await chapterWindow(client, { ...scope, id: holder, inverse: false, seek: { position } }, signal);
    const tied = page?.items.filter((item) => printedChapterPosition(item.position) === position) ?? [];
    // Check the first pair in native order without turning a long tie into a read per Subject.
    for (const row of tied.slice(0, 2)) {
      const linked = await verify(row.id, holder, parentPoint(holder, row));
      if (linked?.state === 'ready') return linked;
    }
  }

  // One bounded native step. Only exhaustion proves a missing record.
  const { publication, selection } = address;
  if (!publication.releaseRevisionId) return unavailable;
  const result = await requestChapterSearch(
    client,
    holder,
    {
      context: scope.context,
      scope: {
        kind: 'hosted',
        catalogueId: publication.id,
        revisionId: publication.releaseRevisionId,
        sourceRevisionId: publication.structureRevisionId,
      },
      exactReading: { occurrenceId: selection.occurrenceId, ...nativeBookSelection(selection) },
      languages: [...new Set([selection.bodyLanguage ?? locale, locale])],
      spoilerThreshold: 0,
      limit: 1,
      ...(cursor && { cursor }),
    },
    signal,
  );
  if (cursor && result.status === 400) return { state: 'unavailable', restart: true };
  const page = result.data;
  if (!page) return unavailable;
  if (!('preparing' in page)) {
    const match = page.items.find((item) => item.hostedHref && matchesReading(item.hostedHref, address));
    if (match) {
      const { placement } = match;
      if (placement.holder !== holder && match.volume?.id !== placement.holder) return unavailable;
      const linked = await verify(
        match.chapter.id,
        placement.holder,
        parentPoint(placement.holder, placement),
        match.hostedHref,
      );
      // A concurrent withdrawal invalidates this observation. Recheck the same
      // native window on retry before concluding that no other reading remains.
      return linked?.state === 'ready' ? linked : unavailable;
    }
    if (page.next === null) return unlinked;
  }
  if (!page.next || page.next === cursor || page.next.length > 8192) return unavailable;
  return { state: 'preparing', next: page.next };
}
