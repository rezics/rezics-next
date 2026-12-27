import { ArrowRight, Feather } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { manuscriptBookLink, manuscriptDraftLink } from './book-toc';
import { hostedBookNative } from './hosted-actions';
import { sameHostedViewer, type HostedOwnerBook, type HostedOwnerInventory } from './hosted-contract';
import { hostedOwnerBookHref, type HostedInventoryVisit } from './hosted-inventory';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptItem } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import { manuscriptReturn, type ManuscriptReturn } from './manuscript-return';
import { workbenchCopy } from './workbench-copy';
import { writingDeskCopy } from './writing-desk-copy';

type Destination = {
  book: HostedOwnerBook;
  address: ManuscriptReturn;
  chapter?: ManuscriptItem | undefined;
  peers?: string[] | undefined;
  remembered: boolean;
};

/** Resolve at most one book and one header page. Never fetch prose or infer an author-wide order. */
async function destination(
  page: HostedOwnerInventory,
  locale: Locale,
  signal: AbortSignal,
): Promise<Destination | null> {
  const { viewer, items } = page;
  const hint = manuscriptReturn(viewer).read();
  let book = items.find((item) => (hint ? item.catalogueId === hint.catalogueId : item.threadId === null));
  if (!book && hint) {
    const exact = await hostedBookNative.readOwn(viewer.accountId, hint.catalogueId, signal, viewer);
    if (!exact.ok) {
      if (exact.error.kind === 'unavailable') throw new Error();
      return null;
    }
    if (!sameHostedViewer(exact.value.viewer, viewer) || exact.value.item.catalogueId !== hint.catalogueId) return null;
    book = exact.value.item;
  }
  if (!book || book.threadId !== null || signal.aborted) return null;
  const { catalogueId } = book;
  if (hint?.documentId === catalogueId) return { book, address: hint, remembered: true };

  const headers = await manuscriptNative.listDocuments(
    { catalogueId, locale, expectedViewer: viewer, cursor: null },
    signal,
  );
  if (!headers.ok) {
    if (hint && headers.error.kind === 'unavailable') throw new Error();
    return null;
  }
  const rows = headers.value.items;
  if (rows.some((row) => row.catalogueId !== catalogueId || row.documentId === catalogueId)) return null;
  const chapter = hint ? rows.find((row) => row.documentId === hint.documentId) : rows[0];
  if (!chapter && !headers.value.nextCursor) return null;
  const documentId = hint?.documentId ?? chapter?.documentId;
  if (!documentId) return null;
  const peers = chapter
    ? rows
        .filter((row) => row.title.trim().normalize() === chapter.title.trim().normalize())
        .map((row) => row.documentId)
    : [];
  return {
    book,
    address: hint ?? { catalogueId, documentId, placement: null },
    chapter,
    peers,
    remembered: Boolean(hint),
  };
}

export function ManuscriptResume({
  visit,
  page,
  locale,
}: {
  visit: HostedInventoryVisit;
  page: HostedOwnerInventory;
  locale: Locale;
}) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ page: HostedOwnerInventory; value: Destination | 'failed' | null }>();
  useEffect(() => {
    const request = new AbortController();
    if (!visit.isCurrent()) return;
    void destination(page, locale, request.signal)
      .catch(() => 'failed' as const)
      .then((value) => {
        if (!request.signal.aborted && visit.isCurrent()) setResult({ page, value });
      });
    return () => request.abort();
  }, [visit, page, locale, attempt]);
  const resultForPage = result?.page === page && visit.isCurrent() ? result.value : null;
  if (!resultForPage) return null;
  const copy = writingDeskCopy[locale];
  const options = { locale };
  if (resultForPage === 'failed')
    return (
      <div className="studio-action-row">
        <p role="status" className="studio-help">
          {copy.unavailable}
        </p>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => {
            setResult(undefined);
            retry((n) => n + 1);
          }}
        >
          {m.studio_books_retry({}, options)}
        </Button>
      </div>
    );
  const { address, chapter, book, peers, remembered } = resultForPage;
  const { placement, documentId } = address;
  const opening = documentId === book.catalogueId;
  const moved = placement && placement.revisionId !== book.headRevisionId;
  const href = localizeHref(hostedOwnerBookHref(book, page.viewer), options);
  const label = remembered ? copy.last : copy.recent;
  const bookTitle =
    book.title?.trim() || m.studio_books_open({ id: new Date(book.createdAt).toLocaleString(locale) }, options);
  return (
    <section aria-label={label} className="studio-return">
      <div className="grid min-w-0 gap-1">
        <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Feather aria-hidden className="size-4 shrink-0" />
          {label}
        </p>
        <h2 className="font-work-title text-2xl leading-tight font-semibold wrap-anywhere">
          <bdi>{opening ? bookTitle : chapter?.title.trim() || workbenchCopy[locale].chapter}</bdi>
          {peers && peers.length > 1 && (
            <bdi className="ms-2 font-mono text-xs text-muted-foreground">{shortenIdentifier(documentId, peers)}</bdi>
          )}
        </h2>
        <p className="studio-help">
          {opening ? manuscriptCopy[locale].opening : <bdi>{bookTitle}</bdi>}
          {chapter && (
            <>
              {' '}
              ·{' '}
              <time dateTime={chapter.updatedAt}>
                {new Date(chapter.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
            </>
          )}
        </p>
        {moved && (
          <p className="studio-help">
            {copy.changed}{' '}
            <ShellPathLink {...manuscriptBookLink(href)} className="underline">
              {m.studio_book_outline_heading({}, options)}
            </ShellPathLink>
          </p>
        )}
      </div>
      <ShellPathLink
        {...manuscriptDraftLink(href, documentId, moved ? null : placement)}
        className={buttonVariants({ className: 'ui-control' })}
        onClick={(event) => {
          if (!visit.isCurrent()) event.preventDefault();
        }}
      >
        {m.rw_studio_resume({}, options)}
        <ArrowRight aria-hidden className="rtl:rotate-180" />
      </ShellPathLink>
    </section>
  );
}
