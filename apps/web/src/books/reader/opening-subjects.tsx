import { Button } from '@rezics/ui/shadcn/button';
import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { readerSessionSource, useReaderVisit } from '../../reader/lifetime';
import { subjectHref } from '../../subject/subject-href';
import { openingSubjectPageSize, readOpeningSubjects, type OpeningSubject } from './opening-subjects-read';

type Props = { subjectIds: readonly string[]; locale: Locale; isCurrent: () => boolean };

export function OpeningSubjects({ subjectIds, locale, isCurrent }: Props) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const revision = useSyncExternalStore(session.subscribe, session.publicReadSnapshot, session.serverSnapshot);
  const scope = JSON.stringify([locale, subjectIds]);
  const visit = useReaderVisit(scope, locale, getLocale);
  const current = useCallback(
    () => visit.isCurrent() && session.publicReadSnapshot() === revision && isCurrent(),
    [visit, session, revision, isCurrent],
  );
  if (!subjectIds.length || subjectIds.length > 128 || !current()) return null;
  return <SubjectLinks key={scope + revision} subjectIds={subjectIds} locale={locale} isCurrent={current} />;
}

function SubjectLinks({ subjectIds, locale, isCurrent }: Props) {
  const [page, setPage] = useState<{ rows: OpeningSubject[]; offset: number; loading: boolean }>({
    rows: [],
    offset: 0,
    loading: true,
  });
  useEffect(() => {
    if (!page.loading || !isCurrent()) return;
    const controller = new AbortController();
    const ids = subjectIds.slice(page.offset, page.offset + openingSubjectPageSize);
    const accept = (rows: OpeningSubject[]) => {
      if (!controller.signal.aborted && isCurrent())
        setPage({ rows: [...page.rows, ...rows], offset: page.offset + ids.length, loading: false });
    };
    void readOpeningSubjects({ data: { locale, subjectIds: ids }, signal: controller.signal }).then(accept, () =>
      accept([]),
    );
    return () => controller.abort();
  }, [page, subjectIds, locale, isCurrent]);

  const more = page.offset < subjectIds.length;
  if (!isCurrent() || (!page.rows.length && (!more || page.offset === 0))) return null;
  return (
    <section className="min-w-0 space-y-2" aria-busy={page.loading}>
      <h2 className="text-sm font-medium">{m.own_drafts_subjects({}, { locale })}</h2>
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
      {more && (
        <Button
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
