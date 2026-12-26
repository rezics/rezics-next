import { lazy, Suspense } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { ShellPathLink } from '../../shell/path-link';
import { hostedBookHref } from '../reader/address';

const ContinueReading = lazy(async () => ({
  default: (await import('../../library/hosted-checkpoint-books')).HostedCheckpointBooks,
}));

const destination =
  'ui-touch-target inline-flex shrink-0 items-center py-2 text-muted-foreground hover:text-foreground hover:underline underline-offset-4';

/** Catalogue navigation on an authored Zone belongs to its own disclosed routes. */
export function BooksZoneBar({ builtin = false }: { builtin?: boolean }) {
  const locale = getLocale();
  const session = useSession();
  return (
    <div className="min-w-0">
      <nav
        aria-label={m.rw_home_books()}
        className="flex min-w-0 items-center gap-x-3 overflow-x-auto border-b text-sm font-medium whitespace-nowrap sm:gap-x-6"
      >
        {builtin && (
          <span aria-current="page" className="-mb-px border-b-2 border-foreground py-3 font-semibold">
            {m.rw_shell_discover()}
          </span>
        )}
        <ShellPathLink path="/feeds/books" href={`/${locale}/feeds/books`} className={destination}>
          {m.feeds_updates()}
        </ShellPathLink>
        {builtin && (
          <a href="#book-catalogue-types" className={destination}>
            {m.books_discovery_catalogue()}
          </a>
        )}
        <ShellPathLink
          path="/library"
          href={`/${locale}/library`}
          className={destination}
          aria-label={session.state === 'signed-out' ? m.library_sign_in() : undefined}
        >
          {m.nav_library()}
        </ShellPathLink>
        <ShellPathLink path="/feeds" href={`/${locale}/feeds`} className={destination}>
          {m.feeds_title()}
        </ShellPathLink>
      </nav>
      {session.state === 'signed-in' && (
        <Suspense fallback={null}>
          <ContinueReading preview="books" locale={locale} bookHref={hostedBookHref} />
        </Suspense>
      )}
    </div>
  );
}
