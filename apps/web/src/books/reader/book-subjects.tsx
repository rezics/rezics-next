import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { readerSessionSource, useReaderVisit } from '../../reader/lifetime';
import { subjectHref } from '../../subject/subject-href';
import { bookSubjectPageSize, readBookSubjects, type BookSubject } from '../book-subjects-read';
import { dismissReadingDisclosure } from './reader-workspace';
import type { BookChapterPage } from './source';

type Props = { subjectIds: readonly string[]; locale: Locale; isCurrent: () => boolean; expanded?: boolean };

/** A reference is independent of the bibliographic work through which the reader found the Book. */
export function ChapterManuscriptDetails({
  manuscript,
  locale,
  isCurrent,
}: Pick<Props, 'locale' | 'isCurrent'> & { manuscript: NonNullable<BookChapterPage['manuscript']> }) {
  const [open, setOpen] = useState(false);
  if (!isCurrent()) return null;
  return (
    <div data-book-reader-tools className="mx-auto w-full min-w-0 max-w-3xl space-y-2 py-3">
      <dl className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
        <dt>{m.own_drafts_licence({}, { locale })}</dt>
        <dd className="min-w-0 wrap-anywhere">
          <bdi>{manuscript.licence}</bdi>
        </dd>
      </dl>
      {manuscript.subjectIds.length ? (
        <NativeDisclosure
          label={m.own_drafts_subjects({}, { locale })}
          onKeyDown={dismissReadingDisclosure}
          onToggle={(event) => setOpen(event.currentTarget.open && isCurrent())}
        >
          {open ? (
            <BookSubjects expanded subjectIds={manuscript.subjectIds} locale={locale} isCurrent={isCurrent} />
          ) : null}
        </NativeDisclosure>
      ) : null}
    </div>
  );
}

export function BookSubjects({ subjectIds, locale, isCurrent, expanded = false }: Props) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(session.subscribe, session.publicReadSnapshot, session.serverSnapshot);
  const scope = JSON.stringify([locale, subjectIds]);
  const visit = useReaderVisit(scope, locale, getLocale);
  const current = useCallback(
    () => visit.isCurrent() && session.publicReadSnapshot() === revision && isCurrent(),
    [visit, session, revision, isCurrent],
  );
  if (!subjectIds.length || subjectIds.length > 128 || !current()) return null;
  return (
    <SubjectLinks key={scope + revision} subjectIds={subjectIds} locale={locale} isCurrent={current} expanded={expanded} />
  );
}

function SubjectLinks({ subjectIds, locale, isCurrent, expanded }: Props) {
  const [page, setPage] = useState<{ rows: BookSubject[]; offset: number; loading: boolean }>({
    rows: [],
    offset: 0,
    loading: true,
  });
  useEffect(() => {
    if (!page.loading || !isCurrent()) return;
    const controller = new AbortController();
    const ids = subjectIds.slice(page.offset, page.offset + bookSubjectPageSize);
    const accept = (rows: BookSubject[]) => {
      if (!controller.signal.aborted && isCurrent())
        setPage({ rows: [...page.rows, ...rows], offset: page.offset + ids.length, loading: false });
    };
    void readBookSubjects({ data: { locale, subjectIds: ids }, signal: controller.signal }).then(accept, () =>
      accept([]),
    );
    return () => controller.abort();
  }, [page, subjectIds, locale, isCurrent]);

  const more = page.offset < subjectIds.length;
  if (!isCurrent() || (!expanded && !page.rows.length && (!more || page.offset === 0))) return null;
  return (
    <section className="min-w-0 space-y-2" aria-busy={page.loading}>
      {!expanded ? <h2 className="text-sm font-medium">{m.own_drafts_subjects({}, { locale })}</h2> : null}
      {expanded && !page.rows.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          {page.loading
            ? m.candidate_loading({}, { locale })
            : m.discussion_provenance_details_subject_unavailable({}, { locale })}
        </p>
      ) : null}
      <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-2" aria-live="polite">
        {page.rows.map((subject) => (
          <li key={subject.id} className="min-w-0 wrap-anywhere">
            <a
              className="underline underline-offset-4"
              href={subjectHref(subject, locale).href}
              onClick={(event) => {
                if (!isCurrent()) event.preventDefault();
              }}
            >
              <bdi lang={subject.lang ?? undefined}>{subject.label}</bdi>
            </a>
          </li>
        ))}
      </ul>
      {more && (!page.loading || page.offset > 0) && (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={page.loading}
          onClick={() => {
            if (isCurrent()) setPage({ ...page, loading: true });
          }}
        >
          {m.disclosure_show_more({}, { locale })}
        </Button>
      )}
    </section>
  );
}
