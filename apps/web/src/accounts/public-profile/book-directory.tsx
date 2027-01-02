import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { useAdmittedWindow } from '../../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../../shell/history-return-focus';
import { authorHref, type ProfileAuthor } from './book-credits';
import type { BookCredits } from './book-credits-read';
import { PublicAccountState } from './state';

const linkStyle =
  'inline-flex ui-control max-w-full items-center gap-2 text-sm font-medium wrap-anywhere hover:underline underline-offset-4';

export function literaryOrigin(params: URLSearchParams, locale: string) {
  const values = params.getAll('via');
  const origin = values.length === 1 && subjectVisitReturn(values[0], locale);
  return origin && origin.startsWith('/' + locale + '/subjects/') && origin.endsWith('#literary-reader')
    ? origin
    : undefined;
}

export function WorkReturn({ via }: { via: string }) {
  return (
    <a className={linkStyle} href={via}>
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      {m.literary_visit_return()}
    </a>
  );
}

type Visit = { author: ProfileAuthor; locale: string; via: string | undefined };

export function AuthorBooksLink({ author, locale, via }: Visit) {
  const router = useRouter();
  const origin = useRef<HTMLAnchorElement>(null);
  const href = authorHref(locale, author.handle, via, author.id);
  useEffect(() => {
    if (origin.current)
      restoreHistoryReturnFocus(router, 'book-relations', origin.current, author.account, (key) =>
        key === author.id ? (origin.current ?? undefined) : undefined,
      );
  }, [router, author.account, author.id]);
  return (
    <a
      ref={origin}
      className={buttonVariants({
        variant: 'outline',
        size: 'sm',
        className: 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere',
      })}
      href={href}
      data-history-return-key={author.id}
      onClick={(event) => {
        if (!rememberHistoryReturnFocus(router, 'book-relations', event, author.account)) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      <BookOpen aria-hidden className="size-4 shrink-0" />
      {m.profile_books_link()}
    </a>
  );
}

/** The owner and specific assertion must survive a new public read before a return can focus it. */
export function BookDirectory({
  author,
  locale,
  via,
  credits,
  revision,
  cursor,
}: Visit & { credits: BookCredits; revision?: number | undefined; cursor: string | null }) {
  const router = useRouter();
  const root = useRef<HTMLElement>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const owner = JSON.stringify([author.account, author.id, locale]);
  const page = (cursor?: string) => authorHref(locale, author.handle, via, author.id, cursor);
  const retry = () => void router.invalidate();
  const { trail, pending, cycle } = useAdmittedWindow(
    JSON.stringify([owner, via]),
    cursor ?? undefined,
    credits.state === 'ready' ? credits.next : null,
    credits.state === 'ready' ? 'ready' : credits.state === 'denied' ? 'reset' : 'pending',
    'profile-books',
    credits.state === 'ready' && !credits.books.length && !withdrawn
      ? (target) => void router.navigate({ href: page(target), replace: true })
      : undefined,
  );

  useEffect(() => {
    const section = root.current;
    if (!section) return;
    restoreHistoryReturnFocus(router, 'book-directory', section, owner, (key) => {
      if (key.startsWith('next/')) {
        const next = section.querySelector<HTMLAnchorElement>('a[rel="next"]');
        return next?.getAttribute('href') === page(key.slice(5)) ? next : (section.querySelector('h1') ?? undefined);
      }
      const match = Array.from(section.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]')).find(
        (link) => link.dataset.historyReturnKey === key,
      );
      if (match) return match;
      if (credits.state === 'ready') setWithdrawn(true);
      return section.querySelector('h1') ?? undefined;
    });
  }, [router, owner, credits]);
  const navigate = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!rememberHistoryReturnFocus(router, 'book-directory', event, owner)) return;
    event.preventDefault();
    void router.navigate({ href: event.currentTarget.getAttribute('href')! });
  };
  const populated = credits.state === 'ready' && credits.books.length > 0;
  return (
    <section ref={root} className="mx-auto grid w-full max-w-2xl min-w-0 gap-5 py-4" data-slot="profile-books">
      <nav className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <a className={linkStyle} href={authorHref(locale, author.handle, via)}>
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          <bdi>@{author.handle}</bdi>
        </a>
        {via && <WorkReturn via={via} />}
      </nav>
      <header className="grid gap-2">
        <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">
          {populated ? m.profile_books_by({ name: author.label }) : m.profile_books_link()}
        </h1>
        {populated && <p className="text-sm text-muted-foreground">{m.profile_books_scope()}</p>}
        {withdrawn && (
          <p role="status" className="text-sm">
            {m.profile_books_changed()}
          </p>
        )}
      </header>
      {credits.state === 'ready' ? (
        <>
          {credits.partial && (
            <p role="status" className="text-sm">
              {m.profile_books_partial()}
            </p>
          )}
          {!credits.books.length ? (
            <p role="status">
              {pending
                ? m.public_account_preparing()
                : cycle
                  ? m.public_account_cursor_expired()
                  : credits.next
                    ? m.public_read_sparse()
                    : m.subject_relation_empty_page()}
            </p>
          ) : (
            <ol className="-mx-2 divide-y divide-border">
              {credits.books.map((book) => {
                const title = book.label || m.subject_value_unlabelled();
                const same = credits.books.filter((row) => row.label === book.label);
                const repeated = same.some((row) => row.id === book.id && row.statement !== book.statement);
                const detail = repeated
                  ? shortenIdentifier(
                      book.statement,
                      same.map((row) => row.statement),
                    )
                  : same.length > 1 || !book.label
                    ? shortenIdentifier(
                        book.id,
                        same.map((row) => row.id),
                      )
                    : null;
                const href = subjectHref({ id: book.id, label: title }, locale).href;
                return (
                  <li key={book.statement}>
                    <a
                      className="group flex min-h-14 items-center gap-3 rounded-sm px-2 py-3 hover:bg-accent focus:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      data-history-return-key={book.statement + '/' + book.id}
                      href={href}
                      onClick={navigate}
                    >
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        <bdi className="font-medium underline-offset-4 group-hover:underline">{title}</bdi>
                        {book.description && (
                          <span
                            lang={book.description.language}
                            className="mt-0.5 line-clamp-2 text-sm text-muted-foreground"
                          >
                            {book.description.value}
                          </span>
                        )}
                        {detail && <bdi className="block text-sm text-muted-foreground">{detail}</bdi>}
                      </span>
                      {book.year && <span className="text-sm text-muted-foreground tabular-nums">{book.year}</span>}
                      <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      ) : (
        <PublicAccountState
          state={credits.state}
          retryAt={credits.retryAt}
          check={{ owner, receipt: revision ?? credits, read: retry }}
          retry={retry}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {credits.state === 'ready' && cursor !== '' ? (
          <VisitedPageNavigation
            current={cursor ?? undefined}
            trail={trail}
            offered={pending || cycle ? null : credits.next}
            locale={locale}
            section={m.profile_books_link()}
            href={page}
            onMove={({ href, trigger }, target) => {
              if (!target || !rememberHistoryReturnTarget(router, 'book-directory', 'next/' + target, owner, trigger))
                return false;
              void router.navigate({ href });
            }}
          />
        ) : cursor !== null ? (
          <a className={linkStyle} href={page()}>
            {m.public_account_start_again()}
          </a>
        ) : null}
        {credits.state === 'ready' && credits.partial && !pending && (
          <Button className="ui-control" variant="outline" onClick={retry}>
            {m.public_account_retry()}
          </Button>
        )}
      </div>
    </section>
  );
}
