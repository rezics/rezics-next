import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { BookSubjects } from './book-subjects';
import { contentsEstimate } from './estimates';
import { hostedBookHref } from './address';
import { followOpeningReturn } from './chapter-return';
import type { HostedBookViewer } from './native-read';
import { readOpeningContents, type OpeningContentsResult } from './opening-contents-read';

export function OpeningContents({
  catalogueId,
  title,
  subjectIds,
  revisionId,
  viewer,
  locale,
  isCurrent,
  hrefForRelease,
  guestEntry,
}: {
  hrefForRelease?: ((release: string) => string) | undefined;
  guestEntry: boolean;
  catalogueId: string;
  title: string;
  subjectIds: readonly string[];
  revisionId: string;
  viewer: HostedBookViewer;
  locale: Locale;
  isCurrent: () => boolean;
}) {
  const router = useRouter({ warn: false });
  const request = useMemo(
    () => ({ data: { catalogueId, revisionId, viewer, locale }, isCurrent }),
    [catalogueId, revisionId, viewer, locale, isCurrent],
  );
  const [attempt, setAttempt] = useState(0);
  const [observation, setObservation] = useState<{
    request: typeof request;
    result: OpeningContentsResult;
    attempt: number;
  }>();
  useEffect(() => {
    if (!request.isCurrent()) return;
    const controller = new AbortController();
    const { signal } = controller;
    function accept(result: OpeningContentsResult) {
      if (!signal.aborted && request.isCurrent()) setObservation({ request, result, attempt });
    }
    void readOpeningContents({ data: request.data, signal }).then(accept, () => accept({ unavailable: true }));
    return () => controller.abort();
  }, [request, attempt]);

  if (!isCurrent()) return null;
  const link = observation?.request === request ? observation.result : null;
  const independent = guestEntry && subjectIds.length === 0;
  const first = independent && link && 'release' in link ? link.firstChapter : undefined;
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isCurrent()) event.preventDefault();
    else if (independent) followOpeningReturn(router, event);
  };
  const related =
    link && 'release' in link && link.observation
      ? viewer.kind === 'session'
        ? { ...link.observation, catalogueId, revisionId, release: link.release, title, reader: viewer.subject, locale }
        : { signInTo: hostedBookHref(catalogueId, locale, { view: 'opening', openingRevision: revisionId }) }
      : undefined;
  return (
    <>
      {link &&
        ('unavailable' in link ? (
          <div className="grid justify-items-start gap-2" aria-busy={observation?.attempt !== attempt}>
            <p role="status" className="text-sm text-muted-foreground">
              {m.studio_book_outline_unavailable({}, { locale })}
            </p>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={observation?.attempt !== attempt}
              onClick={() => {
                if (request.isCurrent()) setAttempt(attempt + 1);
              }}
            >
              {m.arc_opening_retry_contents({}, { locale })}
            </Button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            {first && (
              <a
                href={first.href}
                className={buttonVariants({
                  className:
                    'ui-control h-auto min-w-0 max-w-full gap-1 py-2 text-start whitespace-normal wrap-anywhere',
                })}
                onClick={follow}
              >
                <span>
                  {m.book_reader_open_chapter({}, { locale })} · <bdi>{first.title}</bdi>
                </span>
              </a>
            )}
            <a
              href={
                hrefForRelease?.(link.release) ??
                hostedBookHref(catalogueId, locale, { view: 'contents', release: link.release })
              }
              className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
              onClick={follow}
            >
              {m.book_reader_contents({}, { locale })}
            </a>
            {link.observation && (
              <span className="text-sm text-muted-foreground">
                {m.book_reader_here({}, { locale })} · {contentsEstimate(link.observation.estimates, locale)}
              </span>
            )}
          </div>
        ))}
      {subjectIds.length > 0 && (
        <BookSubjects subjectIds={subjectIds} locale={locale} isCurrent={isCurrent} estimate={related} />
      )}
    </>
  );
}
