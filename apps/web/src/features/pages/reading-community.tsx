import {
  ArrowUpRight,
  ChevronRight,
  CircleHelp,
  LibraryBig,
  MessageCircleQuestionIcon,
  MessagesSquare,
  Quote,
  Star,
} from 'lucide-react';
import { useContext, useId } from 'react';
import { ReadingDomainContext } from './reading-overview';
import { formatCount } from '../count';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { subjectUrlForView } from '../../subject/subject-href';
import { threadLocation } from '../../threads/thread-href';
import { communityWindowCount, type CommunityRegion, type SubjectCommunity } from './subject-community';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { viewNavigationHref, type ViewNavigation } from './view-tabs';

const destinations = [
  { view: 'discussion', Icon: MessagesSquare, tone: 'fill-brand/15 text-brand' },
  { view: 'reviews', Icon: Quote, tone: 'fill-amber-500/15 text-amber-600 dark:text-amber-400' },
  { view: 'lists', Icon: LibraryBig, tone: 'fill-teal-500/15 text-teal-700 dark:text-teal-400' },
] as const;

export function readingCommunityDestinations(hasReviewSection: boolean) {
  return destinations.filter(({ view }) => !hasReviewSection || view !== 'reviews');
}

function previewThreads(region: CommunityRegion | undefined) {
  if (region?.state !== 'ready' || region.request?.cursor) return [];
  const seen = new Set<string>();
  return region.threads.filter((thread) => {
    if (seen.has(thread.id)) return false;
    seen.add(thread.id);
    return true;
  });
}

export function ReadingCommunity({
  community,
  queryKey,
  hasReviewSection = false,
  book = false,
  ...navigation
}: ViewNavigation & {
  community?: SubjectCommunity | undefined;
  queryKey?: readonly unknown[] | undefined;
  hasReviewSection?: boolean;
  book?: boolean;
}) {
  const { tabs, labels, locale } = navigation;
  const heading = useId();
  const literary = useContext(ReadingDomainContext) === 'book';
  const descriptor = JSON.stringify([navigation.base, navigation.realm, locale, community?.contextId, community?.now]);
  const reading = useSubjectCommunityReading({
    source: community?.sourceKey ?? descriptor,
    descriptor,
    reader: community?.reader ?? null,
    queryKey: queryKey ?? community?.queryKey,
  });
  const links = readingCommunityDestinations(hasReviewSection).flatMap((destination) => {
    const tab = tabs.find(({ view }) => view === destination.view);
    if (!tab) return [];
    const region =
      destination.view === 'lists' || !reading.available
        ? undefined
        : community?.regions[destination.view === 'reviews' ? 'review' : 'discussion'];
    const threads = previewThreads(region);
    const count =
      book && destination.view !== 'lists'
        ? region?.state === 'ready' && !region.request?.cursor
          ? communityWindowCount(threads.length, region.next, region.reviewTotal)
          : undefined
        : (tab.count ?? (threads.length ? { value: threads.length, relation: 'lower_bound' as const } : undefined));
    const preview = threads.find((thread) => thread.title?.trim());
    return [{ ...destination, count, preview }];
  });
  // A Realm on Questions chooses a publication place. Never infer that choice from a scoped reading.
  const discussion = community?.regions.discussion;
  const questionsHref =
    reading.available &&
    discussion?.state === 'ready' &&
    discussion.context.place.kind === 'global' &&
    !navigation.realm &&
    navigation.base.startsWith(`/${locale}/subjects/${discussion.context.subjectId}/`)
      ? subjectUrlForView({ href: navigation.base }, 'questions')
      : undefined;
  if (!links.length && !(book && questionsHref)) return null;
  const questionsLabel = m.subject_questions({}, { locale: locale as never });
  const questions =
    !book && questionsHref ? (
      <a
        href={questionsHref}
        className="inline-flex ui-touch-target min-h-9 max-w-full items-center gap-2 rounded-sm text-sm font-medium wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <CircleHelp aria-hidden="true" className="size-4 shrink-0" />
        {questionsLabel}
      </a>
    ) : null;
  const bookLinks = [
    ...links.map(({ view, Icon, tone, count }) => ({
      view,
      href: viewNavigationHref(navigation, view),
      label: labels.names[view],
      Mark: view === 'reviews' ? Star : Icon,
      tone,
      count,
    })),
    ...(questionsHref
      ? [
          {
            view: 'questions',
            href: questionsHref,
            label: questionsLabel,
            Mark: MessageCircleQuestionIcon,
            tone: 'fill-violet-500/15 text-violet-600 dark:text-violet-400',
            count: undefined,
          },
        ]
      : []),
  ];
  return (
    <nav
      data-slot="reading-community"
      aria-labelledby={heading}
      className="@container min-w-0 border-y border-border py-6 sm:py-8"
    >
      <h2
        id={heading}
        className={cn('text-2xl font-semibold tracking-tight sm:text-3xl', literary && 'font-work-title')}
      >
        {book
          ? m.subject_book_community_join({}, { locale: locale as never })
          : m.subject_community_join({}, { locale: locale as never })}
      </h2>
      {book ? (
        <ul className="mt-4 grid gap-y-1 @lg:grid-cols-[repeat(auto-fit,minmax(0,1fr))] @lg:gap-5 sm:mt-7">
          {bookLinks.map(({ view, href, label, Mark, tone, count }) => (
            <li key={view} className="min-w-0">
              <a
                href={href}
                data-view={view}
                className="group flex h-full min-h-18 min-w-0 items-center gap-4 rounded-md py-2 text-foreground hover:no-underline focus-visible:outline-2 focus-visible:outline-ring sm:gap-5"
              >
                <Mark aria-hidden="true" className={cn('size-12 shrink-0 sm:size-[4.5rem]', tone)} strokeWidth={1.4} />
                <span className="min-w-0">
                  {count && (
                    <span
                      data-slot="book-community-count"
                      className="block font-work-title text-4xl leading-none tabular-nums wrap-anywhere sm:text-6xl"
                    >
                      {formatCount(count, locale)}
                    </span>
                  )}
                  <span
                    className={cn(
                      'flex items-center gap-1.5 font-medium wrap-anywhere group-hover:underline group-hover:underline-offset-4',
                      count ? 'text-sm' : 'text-lg sm:text-xl',
                    )}
                  >
                    {label}
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-4 grid divide-y divide-border @lg:grid-cols-[repeat(auto-fit,minmax(0,1fr))] @lg:gap-6 @lg:divide-y-0">
          {links.map(({ view, Icon, count, preview }) => (
            <li key={view} className="min-w-0 py-2">
              <a
                href={viewNavigationHref(navigation, view)}
                data-view={view}
                className="group flex min-h-10 items-center gap-2.5 rounded-sm font-semibold text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Icon aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 wrap-anywhere">{labels.names[view]}</span>
                {count && (
                  <span className="text-sm font-normal text-muted-foreground tabular-nums">
                    {formatCount(count, locale)}
                  </span>
                )}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </a>
              {view === 'discussion' && questions}
              {preview && (
                <a
                  href={threadLocation(locale, preview)}
                  className="group flex items-baseline gap-1.5 rounded-sm py-1.5 ps-7.5 text-sm leading-relaxed text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="line-clamp-2 wrap-anywhere">{preview.title}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 self-center rtl:-rotate-90" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
