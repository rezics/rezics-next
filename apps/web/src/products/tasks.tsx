import { cn } from '@rezics/ui/utils';
import { useRouter } from '@tanstack/react-router';
import {
  ArrowRight,
  Milestone,
  BookHeart,
  BookOpenText,
  ListChecks,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  BookCopy,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  FilePenLine,
  Files,
  FileText,
  Library,
  LockKeyhole,
  MessagesSquare,
  Newspaper,
  NotebookPen,
  NotebookTabs,
  Rss,
  Star,
  Table2,
  Users,
  UserRoundCheck,
  MailOpen,
  ListOrdered,
} from 'lucide-react';
import { storyTaskNames } from '../features/catalogue/subject-comparison/story-names';
import { planCopy } from '../library/reading-plan';
import { discoveryNames } from '../library/fic/discovery/entry';
import { ficEntryCopy } from '../library/fic/entry-copy';
import { actionTerms, readingPlanNames, storyTerms } from './story-terms';
import { tableFileActions } from '../knowledge/table/file-actions';
import { memoViewCopy } from '../knowledge/memo-views-copy';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { productName, productPaths } from '../shell/product-navigation';
import { directoryCopy } from './copy';
import { directoryMatcher, matchingProducts, Pinned, startAddress } from './find';

export const taskGroups = ['writing', 'reading', 'community'] as const;
type Group = (typeof taskGroups)[number];

function task(
  path: `/${string}`,
  label: string,
  Icon: typeof BookOpen,
  options: {
    search?: Record<string, string>;
    via?: string;
    next?: string;
    terms?: string;
    privateAction?: boolean;
  } = {},
) {
  return { address: startAddress(path, options.search), path, label, Icon, ...options };
}

// A second line names the action inside the destination. Only stable starts belong in a URL.
function tasks(locale: Locale) {
  const o = { locale };
  const notes = productName('notes', locale);
  return {
    writing: [
      task('/knowledge/new', m.knowledge_private_create_kind({}, o), NotebookPen, {
        search: { destination: 'notebook' },
        via: notes,
        privateAction: true,
        terms: 'blank page first draft',
      }),
      task(productPaths.notes, m.rw_knowledge_notebooks({}, o), NotebookTabs, {
        search: { view: 'notebooks' },
        privateAction: true,
        next: m.knowledge_body_open({}, o),
        terms: m.knowledge_private_default_notebook({}, o),
      }),
      task(productPaths.notes, m.notes_daily_journal({}, o), CalendarDays, {
        search: { view: 'journal' },
        via: notes,
        privateAction: true,
        next: m.notes_week_review({}, o),
        terms: 'memo diary ' + actionTerms(locale, 'journal'),
      }),
      task(productPaths.notes, memoViewCopy(locale).tasks, ListChecks, {
        search: { view: 'tasks' },
        via: notes,
        privateAction: true,
        terms: 'memo checklist todo to-do ' + actionTerms(locale, 'tasks'),
      }),
      task(productPaths.notes, m.notes_form_title({}, o), FileText, {
        search: { view: 'templates' },
        via: notes,
        terms: 'memo daily focus meeting project brief book reading journal',
      }),
      task(productPaths.notes, tableFileActions[locale].name, Table2, {
        terms: 'spreadsheet',
        next: tableFileActions[locale].board,
        via: notes,
        search: { view: 'table' },
      }),
      task('/knowledge/series', m.knowledge_series_title({}, o), Files, { terms: 'published notes series' }),
      task('/drafts', m.own_drafts_title({}, o), FilePenLine),
      task('/my/pages', m.blog_bridge_desk({}, o), Newspaper, { terms: 'publisher team articles categories' }),
      task('/my/pages/new', m.blog_bridge_create({}, o), FilePenLine, {
        search: { blog: '1' },
        terms: 'publish posts',
      }),
      task('/my/pages/new', m.blog_bridge_page({}, o), FileText, { terms: 'publisher' }),
    ],
    reading: [
      task('/books', m.rw_home_books({}, o), BookOpen),
      task('/library/continue', m.library_continue({}, o), BookOpenCheck, {
        next: m.library_hosted_title({}, o) + ' · ' + m.chapterqueue_title({}, o),
      }),
      task('/library/continue', m.book_reader_bookmarks({}, o), BookMarked, {
        search: { section: 'bookmarks' },
        next: [m.study_title({}, o), m.study_log_title({}, o), m.library_report_title({}, o)].join(' · '),
        terms: actionTerms(locale, 'study'),
      }),
      task('/library', m.library_heading({}, o), Library),
      task(productPaths.lists, planCopy[locale].plan, ListChecks, {
        search: { view: 'plan' },
        via: productName('lists', locale),
        next: planCopy[locale].pick,
        terms: readingPlanNames(locale) + ' ' + storyTerms[locale].plan,
      }),
      task('/library/insights', m.library_insights_title({}, o), ChartColumn, {
        next: m.library_insights_year({}, o),
        terms: storyTerms[locale].year,
      }),
      task('/library/ratings', m.library_my_ratings_heading({}, o), Star),
      task('/library/copies', m.library_copy_heading({}, o), BookCopy, {
        next: m.library_scan_check({}, o) + ' · ' + m.library_walk_check({}, o),
        terms: actionTerms(locale, 'copies'),
      }),
      task('/library/loans', m.library_loans_heading({}, o), CalendarClock, {
        next: m.library_loans_lent({}, o) + ' · ' + m.library_loans_borrowed({}, o),
        terms: actionTerms(locale, 'loans'),
      }),
      task(productPaths.compare, storyTaskNames[locale].find, BookHeart, {
        search: { story: 'find' },
        via: productName('compare', locale),
        terms: storyTerms[locale].find,
      }),
      task(productPaths.compare, storyTaskNames[locale].routes, Milestone, {
        search: { story: 'routes' },
        via: productName('compare', locale),
        terms: storyTerms[locale].routes,
      }),
      task(productPaths.lists, 'Fic · ' + ficEntryCopy[locale].task, BookOpenText, {
        search: { view: 'fic' },
        via: productName('lists', locale),
        next: [ficEntryCopy[locale].shelf, ficEntryCopy[locale].find, ficEntryCopy[locale].year].join(' · '),
        terms: [
          'REZICS Fic fanfic',
          ficEntryCopy[locale].terms,
          discoveryNames[locale].find,
          discoveryNames[locale].year,
          storyTerms[locale].fic,
        ].join(' '),
      }),
      task('/collections/mine', m.collection_lists_mine({}, o), ListOrdered),
    ],
    community: [
      task('/discussions', m.board_directory_discussion({}, o), MessagesSquare),
      task('/realms/directory', m.realm_directory_heading({}, o), Users),
      task('/feeds', m.feeds_title({}, o), Rss),
      task('/feeds/updates', m.feeds_author_updates_title({}, o), MailOpen, {
        next: m.feeds_queue_title({}, o),
        terms: 'subscriptions',
      }),
      task('/library/following', m.library_following_heading({}, o), UserRoundCheck),
      task('/library/logs', m.library_my_logs_heading({}, o), Newspaper),
    ],
  };
}

export function taskAddresses(locale: Locale) {
  const all = tasks(locale);
  return taskGroups.flatMap((group) => all[group].map(({ address, label }) => ({ value: address, label })));
}

function taskSections(locale: Locale, matches: ReturnType<typeof directoryMatcher>) {
  const all = tasks(locale);
  const english = locale === 'en' ? all : tasks('en');
  return taskGroups
    .map((group) => ({
      group,
      rows: all[group].filter(({ address, label, next, via, terms }) => {
        const alias = english[group].find((entry) => entry.address === address);
        return matches(
          directoryCopy[locale][group],
          label,
          next,
          via,
          terms,
          directoryCopy.en[group],
          alias?.label,
          alias?.via,
          alias?.next,
          alias?.terms,
        );
      }),
    }))
    .filter(({ rows }) => rows.length > 0);
}

export function directoryChoices(locale: Locale, query: string) {
  const matches = directoryMatcher(query);
  const products = matchingProducts(locale, matches, !!query);
  const sections = taskSections(locale, matches);
  // A direct action beats a passing mention in a product description. Keep named products first.
  const tasksFirst =
    !!query &&
    !products.some(({ product, heading }) =>
      matches(productName(product, locale), productName(product, 'en'), heading),
    );
  const firstTask = sections[0]?.rows[0]?.address;
  const firstProduct = products[0] && productPaths[products[0].product];
  const firstAddress = tasksFirst && firstTask ? firstTask : (firstProduct ?? firstTask);
  return { matches, products, sections, tasksFirst, firstAddress };
}

export type DirectoryTask = ReturnType<typeof task>;

export function taskHint({ via, next }: Pick<DirectoryTask, 'via' | 'next'>) {
  return via && next ? via + ' · ' + next : via || next;
}

export function TaskLinks({
  locale,
  guest,
  sections,
  filtered,
  pinned,
}: {
  locale: Locale;
  guest: boolean;
  filtered: boolean;
  pinned: string[];
  sections: { group: Group; rows: DirectoryTask[] }[];
}) {
  const router = useRouter();
  const copy = directoryCopy[locale];
  if (!sections.length) return null;
  return (
    <div
      className={cn(
        'grid min-w-0 gap-x-7 gap-y-5',
        sections.length === 3 && '@min-[46rem]:grid-cols-3',
        sections.length === 2 && '@min-[46rem]:grid-cols-2',
      )}
    >
      {sections.map(({ group, rows }) => (
        <section key={group} aria-labelledby={group} className="min-w-0 border-t pt-5">
          <h2
            id={group}
            tabIndex={-1}
            className="scroll-mt-[calc(var(--shell-header-height)+1rem)] text-xl font-semibold tracking-tight"
          >
            {copy[group]}
          </h2>
          <ul
            className={cn(
              'mt-2 grid min-w-0 gap-x-3 @min-[30rem]:grid-cols-2',
              sections.length > 1 && '@min-[46rem]:grid-cols-1',
            )}
          >
            {rows.map((entry) => {
              const { address, path, search, label, privateAction, Icon } = entry;
              const hint = taskHint(entry);
              const signIn = guest && (privateAction || isSignedInPath(path));
              const destination = localizeHref(address, { locale });
              return (
                <li key={address} className="min-w-0">
                  <ShellPathLink
                    path={signIn ? undefined : path}
                    search={signIn ? undefined : search}
                    href={signIn ? websiteSignInHref(destination) : destination}
                    data-history-return-key={address}
                    onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
                    className="group flex min-h-11 items-center gap-2 rounded-lg px-1.5 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground"
                  >
                    <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="underline-offset-4 group-hover:underline">{label}</span>
                      {pinned.includes(address) && <Pinned locale={locale} />}
                      {signIn && (
                        <span
                          className="ms-1.5 inline-flex items-center gap-1 align-middle text-xs font-normal text-muted-foreground"
                          title={copy.signIn}
                        >
                          <LockKeyhole aria-hidden className="inline size-3.5" />
                          <span className={filtered ? undefined : 'sr-only'}>{copy.signIn}</span>
                        </span>
                      )}
                      {hint && (
                        <span
                          className={cn(
                            'block font-normal text-muted-foreground',
                            filtered ? 'mt-1 text-sm/5' : 'text-xs/5',
                          )}
                        >
                          {hint}
                        </span>
                      )}
                    </span>
                    <ArrowRight aria-hidden className="ms-auto size-3.5 shrink-0 text-muted-foreground" />
                  </ShellPathLink>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
