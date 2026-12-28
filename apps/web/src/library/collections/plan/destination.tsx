import type { PresentedReadingDestination } from '@rezics/operations/resource';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight } from 'lucide-react';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { valueLink } from '../../../features/catalogue/value-link';
import { languageName } from '../../../subject/language';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { planCopy } from './copy';

type Available = Extract<PresentedReadingDestination, { state: 'available' }>;
export function chapterDestination(subjectId: string, destination: Available) {
  const { holderId, holderTitle, context, statement, position } = destination;
  const locale = getLocale();
  const chapter = printedChapterPosition(position ?? undefined);
  const label = holderTitle || shortenIdentifier(holderId);
  const query = new URLSearchParams({ context, focus: ['chapter', statement, subjectId, chapter ?? '~'].join(':') });
  return {
    href: subjectViewHref({ id: holderId, label }, locale, 'contents', query.toString()) + '#literary-reader',
    label:
      label +
      (destination.language ? ' · ' + (languageName(destination.language, locale) ?? destination.language) : '') +
      ' · ' +
      (chapter === undefined
        ? m.book_reader_chapter() + ' · ' + shortenIdentifier(statement)
        : m.atlas_reader_chapter({ chapter: position! })),
  };
}

export function ChapterDestination({
  subjectId,
  destination,
}: {
  subjectId?: string | undefined;
  destination?: PresentedReadingDestination | undefined;
}) {
  const locale = getLocale();
  const copy = planCopy[locale];
  if (!destination) return null;
  if (destination.state !== 'available' || !subjectId)
    return <p className="text-sm text-muted-foreground">{copy.missing}</p>;
  const chapter = chapterDestination(subjectId, destination);
  const source = destination.origin;
  const linkClass =
    'ui-touch-target inline-flex min-w-0 items-center gap-1 text-primary underline underline-offset-4 [overflow-wrap:anywhere]';
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm" data-plan-destination="">
      <a className={linkClass} href={chapter.href} target="_blank" rel="noopener noreferrer">
        <bdi>{chapter.label}</bdi>
        <ArrowUpRight aria-hidden className="size-4 shrink-0" />
        <span className="sr-only">{m.books_catalogue_new_tab()}</span>
      </a>
      {source && (
        <a
          className={linkClass}
          target="_blank"
          rel="noopener noreferrer"
          href={valueLink(subjectHref({ id: source.id, label: m.screen_episode_reader_episode() }, locale).href, {
            ...source,
            property: 'rezics:featuresWork',
            context: destination.context,
          })}
        >
          {copy.source}
          <span className="sr-only">{m.books_catalogue_new_tab()}</span>
        </a>
      )}
      {destination.originUnavailable && <span className="text-muted-foreground">{copy.lost}</span>}
    </div>
  );
}
