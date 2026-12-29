import { PublicByline } from './public-byline';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { renderBookAtlas } from './atlas';
import { DocumentBody } from '../../document-body';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref, type Locale } from '../../paraglide/runtime.js';
import { readerSessionSource, useReaderVisit } from '../../reader/lifetime';
import { AnonymousSessionContext, sessionQuery, useSession } from '../../session/query';
import { NativeDocumentImage } from '../../threads/document-media';
import { hostedBookHref } from './address';
import { followOpeningReturn } from './chapter-return';
import type { BookCatalogueReturn } from './catalogue-navigation';
import type { HostedBookViewer } from './native-read';
import { OpeningContents } from './opening-contents';
import { OpeningActions } from './reading-actions';
import { readPublicBookOpening, type PublicBookOpeningResult } from './public-opening-read';

export type OpeningOrigin = {
  generation: number;
  chooser: BookCatalogueReturn | null;
  chapterHref: string | undefined;
  contentsHref: (release: string) => string;
};

type OpeningProps = { catalogueId: string; expectedRevisionId?: string | undefined; locale: Locale };

function OpeningRead({
  catalogueId,
  expectedRevisionId,
  locale,
  viewer,
  isCurrent,
  origin,
}: OpeningProps & { viewer: HostedBookViewer; isCurrent: () => boolean; origin: OpeningOrigin | undefined }) {
  const options = { locale };
  const [result, setResult] = useState<PublicBookOpeningResult>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    async function read() {
      if (!isCurrent()) return;
      const response = await readPublicBookOpening({
        data: { catalogueId, locale, viewer, ...(expectedRevisionId ? { expectedRevisionId } : {}) },
        signal: request.signal,
      });
      if (!request.signal.aborted && isCurrent()) setResult(response);
    }
    void read().catch(() => {
      if (!request.signal.aborted && isCurrent()) setResult({ state: 'unavailable' });
    });
    return () => request.abort();
  }, [catalogueId, expectedRevisionId, locale, viewer, isCurrent, attempt]);

  if (!isCurrent()) return null;
  if (!result) return <p role="status">{m.book_reader_loading({}, options)}</p>;
  const guestEntry = viewer.kind === 'anonymous' && !origin && !expectedRevisionId;
  if (result.state !== 'ready') {
    const replaced = expectedRevisionId && result.state === 'changed';
    return (
      <div className="grid justify-items-start gap-3">
        <h1 className="text-2xl font-semibold">{m.arc_reader_book_opening({}, options)}</h1>
        <p role="alert">
          {replaced
            ? m.arc_opening_changed({}, options)
            : result.state === 'unavailable'
              ? m.book_reader_unavailable({}, options)
              : guestEntry && result.state === 'not-found'
                ? m.arc_opening_unavailable({}, options)
                : result.state === 'changed'
                  ? m.book_reader_changed({}, options)
                  : m.book_reader_denied({}, options)}
        </p>
        {replaced ? (
          <a
            className="ui-control inline-flex items-center underline"
            href={hostedBookHref(catalogueId, locale, { view: 'opening' })}
          >
            {m.arc_opening_latest({}, options)}
          </a>
        ) : (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={() => {
              setResult(undefined);
              setAttempt((previous) => previous + 1);
            }}
          >
            {m.book_reader_retry({}, options)}
          </Button>
        )}
      </div>
    );
  }

  const { opening, images, verification } = result;
  const admitted = new Map(images.map((image) => [image.id, image]));
  return (
    <article className="grid min-w-0 gap-6 wrap-anywhere">
      <header className="grid gap-2 border-b pb-5">
        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{m.arc_reader_book_opening({}, options)}</span>
          <OpeningActions
            catalogueId={catalogueId}
            revisionId={opening.revisionId}
            sha256={opening.sha256}
            viewer={viewer}
            verification={verification}
            isCurrent={isCurrent}
            locale={locale}
          />
        </div>
        <h1 className="text-3xl font-semibold text-balance sm:text-4xl" dir="auto">
          {opening.title}
        </h1>
        {opening.byline && (
          <div>
            <PublicByline byline={opening.byline} locale={locale} />
          </div>
        )}
        <dl className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          <dt>{m.own_drafts_licence({}, options)}</dt>
          <dd>
            <bdi>{opening.licence}</bdi>
          </dd>
        </dl>
      </header>
      <DocumentBody
        linkedVideos
        document={opening.body}
        renderExtension={renderBookAtlas}
        locale={locale}
        visitKey={opening.revisionId}
        renderImage={(occurrence) => (
          <NativeDocumentImage
            image={isCurrent() ? (admitted.get(occurrence.mediaId) ?? null) : null}
            occurrence={occurrence}
            alt={occurrence.alt}
            locale={locale}
          />
        )}
      />
      <OpeningContents
        guestEntry={guestEntry}
        hrefForRelease={origin?.contentsHref}
        title={opening.title}
        subjectIds={opening.subjectIds}
        catalogueId={catalogueId}
        revisionId={opening.revisionId}
        viewer={viewer}
        locale={locale}
        isCurrent={isCurrent}
      />
    </article>
  );
}

/** The published opening can precede every chapter. Keep its body out of the route loader and its cache. */
export function PublicBookOpening({
  catalogueId,
  expectedRevisionId,
  locale,
  origin,
}: OpeningProps & { origin?: OpeningOrigin | undefined }) {
  const router = useRouter({ warn: false });
  const client = useQueryClient();
  const session = readerSessionSource(client);
  const anonymous = useContext(AnonymousSessionContext);
  const browser = useSession();
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = session.read();
  const subject = !anonymous && observed?.state === 'signed-in' ? observed.subject : null;
  const viewer = useMemo<HostedBookViewer>(
    () => (subject ? { kind: 'session', subject } : { kind: 'anonymous' }),
    [subject],
  );
  const [restore, setRestore] = useState(0);
  useEffect(() => {
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) setRestore((previous) => previous + 1);
    };
    window.addEventListener('pageshow', show);
    return () => window.removeEventListener('pageshow', show);
  }, []);
  const scope = JSON.stringify([catalogueId, expectedRevisionId, locale, viewer, generation, restore]);
  const visit = useReaderVisit(scope, locale, getLocale);
  const isCurrent = useCallback(
    () => visit.isCurrent() && session.snapshot() === generation,
    [visit, session, generation],
  );
  const unavailable = !anonymous && (browser.state === 'unavailable' || observed?.state === 'unavailable');
  const ready =
    anonymous ||
    (browser.state === 'signed-out' && observed?.state === 'signed-out') ||
    (browser.state === 'signed-in' && !!subject && browser.subject === subject);
  if (!isCurrent()) return null;
  const fromBook = ready && !restore && !expectedRevisionId && origin?.generation === generation ? origin : undefined;
  const backClass = 'ui-control inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:underline';
  return (
    <section className="mx-auto grid max-w-3xl gap-5 px-4 py-8" lang={locale} data-slot="hosted-book-opening">
      <div className="flex flex-wrap items-center gap-x-5">
        {fromBook?.chapterHref ? (
          <a
            href={fromBook.chapterHref}
            className={backClass}
            onClick={(event) => {
              if (!isCurrent()) event.preventDefault();
              else followOpeningReturn(router, event);
            }}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {m.book_reader_return_chapter({}, { locale })}
          </a>
        ) : null}
        <a href={localizeHref('/books', { locale })} className={backClass}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          {m.rw_home_books({}, { locale })}
        </a>
      </div>
      {unavailable ? (
        <div className="grid justify-items-start gap-3">
          <p role="alert">{m.book_reader_unavailable({}, { locale })}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={() => {
              if (isCurrent()) void client.fetchQuery({ ...sessionQuery, staleTime: 0 }).catch(() => {});
            }}
          >
            {m.book_reader_retry({}, { locale })}
          </Button>
        </div>
      ) : ready ? (
        <OpeningRead
          key={scope}
          origin={fromBook}
          catalogueId={catalogueId}
          expectedRevisionId={expectedRevisionId}
          locale={locale}
          viewer={viewer}
          isCurrent={isCurrent}
        />
      ) : (
        <p role="status">{m.book_reader_loading({}, { locale })}</p>
      )}
    </section>
  );
}
