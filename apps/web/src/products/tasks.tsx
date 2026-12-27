import { useRouter } from '@tanstack/react-router';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  BookCopy,
  CalendarClock,
  FilePenLine,
  Library,
  LockKeyhole,
  MessagesSquare,
  Newspaper,
  Rss,
  Users,
  UserRoundCheck,
} from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { directoryCopy } from './copy';

function task(
  path: `/${string}`,
  label: (input: Record<string, never>, options: { locale: Locale }) => string,
  Icon: typeof BookOpen,
  search?: Record<string, string>,
) {
  const address = search ? path + '?' + new URLSearchParams(search) : path;
  return { address, path, search, label, Icon };
}

const groups = {
  reading: [
    task('/books', m.rw_home_books, BookOpen),
    task('/library/continue', m.library_continue, BookOpenCheck),
    task('/library/continue', m.book_reader_bookmarks, BookMarked, { section: 'bookmarks' }),
    task('/library', m.library_heading, Library),
    task('/library/copies', m.library_copy_heading, BookCopy),
    task('/library/loans', m.library_loans_heading, CalendarClock),
  ],
  community: [
    task('/discussions', m.board_directory_discussion, MessagesSquare),
    task('/realms/directory', m.realm_directory_heading, Users),
    task('/feeds', m.feeds_title, Rss),
    task('/library/following', m.library_following_heading, UserRoundCheck),
    task('/drafts', m.own_drafts_title, FilePenLine),
    task('/library/logs', m.library_my_logs_heading, Newspaper),
  ],
} as const;

export const taskGroups = ['reading', 'community'] as const;

export function taskAddresses(locale: Locale) {
  return taskGroups.flatMap((group) =>
    groups[group].map(({ address, label }) => ({ value: address, label: label({}, { locale }) })),
  );
}

export function TaskLinks({ locale, guest }: { locale: Locale; guest: boolean }) {
  const router = useRouter();
  const copy = directoryCopy[locale];
  return (
    <div className="grid min-w-0 gap-x-8 gap-y-5 @min-[44rem]:grid-cols-2">
      {taskGroups.map((group) => (
        <section key={group} aria-labelledby={group} className="min-w-0 border-t pt-5">
          <h2
            id={group}
            tabIndex={-1}
            className="scroll-mt-[calc(var(--shell-header-height)+1rem)] text-xl font-semibold tracking-tight"
          >
            {copy[group]}
          </h2>
          <ul className="mt-2 grid min-w-0 gap-x-3 @min-[30rem]:grid-cols-2">
            {groups[group].map(({ address, path, search, label, Icon }) => (
              <li key={address} className="min-w-0">
                <ShellPathLink
                  path={path}
                  search={search}
                  href={localizeHref(address, { locale })}
                  data-history-return-key={address}
                  onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
                  className="group flex min-h-11 items-center gap-2 rounded-lg px-1.5 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground"
                >
                  <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 underline-offset-4 group-hover:underline">{label({}, { locale })}</span>
                  {guest && isSignedInPath(path) && (
                    <span className="shrink-0 text-muted-foreground" title={copy.signIn}>
                      <LockKeyhole aria-hidden className="size-3.5" />
                      <span className="sr-only">{copy.signIn}</span>
                    </span>
                  )}
                  <ArrowRight aria-hidden className="ms-auto size-3.5 shrink-0 text-muted-foreground" />
                </ShellPathLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
