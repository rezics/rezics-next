import { ArrowLeft, List } from 'lucide-react';
import type { ReactNode } from 'react';
import { ReadingLink } from '../books/reader/reading-link';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime';
import type { playReadingLinks } from './reading-address';

const back =
  'inline-flex ui-control min-w-0 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function PlaybackFrame({
  links,
  locale,
  chapterTitle,
  chapterLanguage,
  children,
}: {
  links: ReturnType<typeof playReadingLinks>;
  locale: Locale;
  chapterTitle?: string | undefined;
  chapterLanguage?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div
      className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:gap-4 sm:px-6 sm:pt-[calc(env(safe-area-inset-top)+1.25rem)]"
      lang={locale}
    >
      <nav
        aria-label={m.book_reader_navigation({}, { locale })}
        className="mx-auto flex w-full min-w-0 max-w-3xl items-center justify-between gap-x-4 border-b pb-1"
      >
        {links.chapter ? (
          <ReadingLink href={links.chapter} className={back} title={chapterTitle}>
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            <span className={chapterTitle ? 'sr-only' : 'min-w-0 wrap-anywhere'}>
              {m.book_reader_return_chapter({}, { locale })}
            </span>
            {chapterTitle && (
              <bdi lang={chapterLanguage} className="min-w-0 line-clamp-2 wrap-anywhere text-foreground">
                {chapterTitle}
              </bdi>
            )}
          </ReadingLink>
        ) : null}
        <ReadingLink href={links.contents} className={back + ' shrink-0'}>
          <List aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_contents({}, { locale })}
        </ReadingLink>
      </nav>
      {children}
    </div>
  );
}
