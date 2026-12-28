import type { BookCandidate, ReadingSession } from '@rezics/client/reading-shelf';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { MouseEventHandler, ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import { subjectHref } from '../../subject/subject-href';
import { progressRecord } from '../activity/progress/progress-label';
import { SubjectCover, rowRatio } from '../subject-row';

const link = 'font-medium underline-offset-4 hover:underline';
export const titleOf = (book: BookCandidate) => book.title || m.subject_value_unlabelled();

export function languageOf(book: BookCandidate) {
  const locale = getLocale();
  return (
    book.languages?.map((code) => languageName(code, locale) ?? code).join(' / ') || m.book_reader_language_unknown()
  );
}

function status(book: BookCandidate) {
  if (!book.entryKnown) return m.library_insights_unknown();
  switch (book.state) {
    case 'planned':
      return m.library_state_planned();
    case 'in_progress':
      return m.library_state_in_progress();
    case 'completed':
      return m.library_state_completed();
    case 'paused':
      return m.library_state_paused();
    case 'dropped':
      return m.library_state_dropped();
    case null:
      return m.library_entry_review_absent();
    default:
      return book.state;
  }
}

function Reading({
  session,
  peers,
  visit,
}: {
  session: ReadingSession;
  peers: ReadingSession[];
  visit: MouseEventHandler<HTMLAnchorElement>;
}) {
  const locale = getLocale();
  const recorded = session.completedAt ?? session.startedAt;
  const active = session.state === 'active';
  const label = active
    ? m.library_progress_state_active()
    : session.state === 'completed'
      ? m.library_progress_state_completed()
      : m.library_progress_state_abandoned();
  const when = session.completedAt ? m.library_diary_recorded_completion() : m.library_diary_recorded_start();
  const similar = peers.filter((other) => other.state === session.state);
  const version =
    session.versionSubjectId && session.versionSubjectId !== session.subjectId
      ? (session.versionTitle ?? m.library_subject_unavailable())
      : null;
  return (
    <li>
      <a
        href={session.canOpen ? `/${locale}/library/progress/${session.id}` : undefined}
        onClick={session.canOpen ? visit : undefined}
        className={`${link} inline-flex min-h-8 flex-wrap items-center gap-x-2`}
      >
        <span>{label}</span>
        {active && <span className="tabular-nums">{progressRecord(session, locale).text}</span>}
        {version && <bdi>{version}</bdi>}
        <span className="text-xs font-normal text-muted-foreground">
          {when} · <time dateTime={recorded}>{new Date(recorded).toLocaleDateString(locale, { timeZone: 'UTC' })}</time>
          {similar.length > 1 &&
            ' · ' +
              shortenIdentifier(
                session.id,
                similar.map((row) => row.id),
              )}
        </span>
      </a>
    </li>
  );
}

export function BookRow({
  book,
  visit,
  detail,
  reference,
  showSubjectId,
  children,
}: {
  book: BookCandidate;
  visit: MouseEventHandler<HTMLAnchorElement>;
  detail?: string;
  reference?: string | undefined;
  showSubjectId?: boolean;
  children: ReactNode;
}) {
  const locale = getLocale();
  const title = titleOf(book);
  const subject = { id: book.subjectId, label: title, cover: book.cover, type: book.type, types: [book.type] };
  const copies = book.holdings;
  const history = book.sessions;
  const unknown = m.library_insights_unknown();
  return (
    <div className="flex min-w-0 items-start gap-3 py-4 sm:gap-4">
      <SubjectCover subject={subject} ratio={rowRatio([subject])} size="xs" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <a
            className={`${link} text-base font-semibold`}
            data-saved-source=""
            href={detail ?? subjectHref(subject, locale).href}
            onClick={visit}
          >
            <bdi>{title}</bdi>
            {reference && (
              <span className="text-xs font-normal whitespace-nowrap text-muted-foreground"> · {reference}</span>
            )}
          </a>
          <span className="text-sm font-medium">{status(book)}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          {book.type === 'schema:Book' ? m.library_books_work() : m.library_books_edition()} · {languageOf(book)}
          {book.characterCount !== null &&
            ' · ' + m.book_overview_characters({ count: book.characterCount.toLocaleString(locale) })}
          {showSubjectId && <bdi className="block wrap-anywhere font-mono text-xs">{book.subjectId}</bdi>}
        </p>
        <div className="flex flex-wrap gap-x-4 text-sm">
          <a
            className={`${link} inline-flex min-h-8 items-center`}
            onClick={visit}
            href={`/${locale}/library/copies?subjectId=${book.subjectId}&status=owned`}
          >
            {m.library_books_owned()} · {copies ? copies.length + (book.holdingsNext ? '+' : '') : unknown}
          </a>
          <a
            className={`${link} inline-flex min-h-8 items-center`}
            onClick={visit}
            href={`/${locale}/library/progress?subjectId=${book.subjectId}`}
          >
            {m.library_progress_heading()} · {history ? history.length + (book.sessionsNext ? '+' : '') : unknown}
          </a>
        </div>
        {!!copies?.length && (
          <ul className="flex flex-wrap gap-x-4 text-sm">
            {copies.map((copy) => (
              <li key={copy.id}>
                <a
                  className={`${link} inline-flex min-h-8 items-center gap-1.5`}
                  onClick={visit}
                  href={`/${locale}/library/copies/${copy.id}`}
                >
                  <bdi lang={copy.kindLabelLanguage}>{copy.kindLabel ?? copy.kind}</bdi>
                  {copies.length > 1 && (
                    <span className="text-xs text-muted-foreground">
                      {shortenIdentifier(
                        copy.id,
                        copies.map((row) => row.id),
                      )}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        )}
        {!!history?.length && (
          <ul className="text-sm">
            {history.map((session) => (
              <Reading key={session.id} session={session} peers={history} visit={visit} />
            ))}
          </ul>
        )}
        {children}
      </div>
    </div>
  );
}
