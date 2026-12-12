import { ArrowLeft, List } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime';
import type { playReadingLinks } from './reading-address';

const back =
  'inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 text-sm font-medium text-muted-foreground wrap-anywhere hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9';

export function PlaybackFrame({
  links,
  locale,
  children,
}: {
  links: ReturnType<typeof playReadingLinks>;
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid min-w-0 max-w-5xl grid-cols-1 gap-4 py-3 sm:py-5" lang={locale}>
      <nav
        aria-label={m.book_reader_navigation({}, { locale })}
        className="mx-auto flex w-full min-w-0 max-w-3xl flex-wrap items-center justify-between gap-x-4 border-b pb-1"
      >
        {links.chapter ? (
          <a href={links.chapter} className={back}>
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            {m.book_reader_return_chapter({}, { locale })}
          </a>
        ) : null}
        <a href={links.contents} className={back}>
          <List aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_contents({}, { locale })}
        </a>
      </nav>
      {children}
    </div>
  );
}
