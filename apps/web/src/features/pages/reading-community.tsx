import { cn } from '@rezics/ui/utils';
import { useRouter } from '@tanstack/react-router';
import { ChevronRight, LibraryBig, MessageCircleQuestionIcon, MessagesSquare, Quote } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { subjectUrlForView } from '../../subject/subject-href';
import { threadLocation } from '../../threads/thread-href';
import { formatCount } from '../count';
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
  linksOnly = false,
  ...navigation
}: ViewNavigation & {
  community?: SubjectCommunity | undefined;
  queryKey?: readonly unknown[] | undefined;
  hasReviewSection?: boolean;
  linksOnly?: boolean;
}) {
  const { tabs, labels, locale } = navigation;
  const router = useRouter({ warn: false });
  const regionRef = useRef<HTMLElement>(null);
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
      community && destination.view !== 'lists'
        ? region?.state === 'ready' && !region.request?.cursor
          ? communityWindowCount(threads.length, region.next, region.reviewTotal)
          : undefined
        : tab.count;
    const preview = linksOnly ? undefined : threads.find((thread) => thread.title?.trim());
    return [
      {
        ...destination,
        href: viewNavigationHref(navigation, destination.view),
        label: labels.names[destination.view],
        count,
        preview,
      },
    ];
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
  const entries = [
    ...links,
    ...(questionsHref
      ? [
          {
            view: 'questions',
            label: m.subject_questions({}, { locale: locale as never }),
            href: questionsHref,
            Icon: MessageCircleQuestionIcon,
            tone: 'fill-violet-500/15 text-violet-600 dark:text-violet-400',
            count: undefined,
            preview: undefined,
          },
        ]
      : []),
  ];

  const owner = community?.reader ?? undefined;
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (router && region) {
      restoreHistoryReturnFocus(router, 'subject-community', region, owner, (key) =>
        Array.from(region.querySelectorAll<HTMLAnchorElement>('a[href]')).find((a) => a.getAttribute('href') === key),
      );
    }
  }, [router, owner, descriptor, reading.available]);

  if (!entries.length) return null;
  return (
    <nav
      ref={regionRef}
      data-slot="reading-community"
      aria-label={m.subject_community_join({}, { locale: locale as never })}
      className="@container min-w-0 border-y border-border py-2"
      onClickCapture={(event) => {
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
        if (router && link)
          rememberHistoryReturnFocus(router, 'subject-community', event, owner, {
            link,
            key: link.getAttribute('href')!,
          });
      }}
    >
      <ul className="flex min-w-0 flex-wrap items-start gap-x-6 @lg:gap-x-10">
        {entries.map(({ view, href, label, count, Icon, tone, preview }) => (
          <li key={view} className={cn('min-w-0 max-w-full', preview && 'basis-full @lg:basis-60 @lg:grow')}>
            <a
              href={href}
              data-view={view}
              className="flex min-h-11 w-fit max-w-full items-center gap-2 rounded-sm font-semibold text-foreground hover:text-destination focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Icon aria-hidden="true" className={cn('size-5 shrink-0', tone)} strokeWidth={1.75} />
              <span className="min-w-0 wrap-anywhere">{label}</span>
              {count && (
                <span data-slot="count" className="text-sm font-normal text-muted-foreground tabular-nums">
                  {formatCount(count, locale)}
                </span>
              )}
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </a>
            {preview && (
              <a
                href={threadLocation(locale, preview)}
                className="flex min-h-11 w-fit max-w-full items-center rounded-sm ps-7 pb-2 text-sm leading-relaxed wrap-anywhere text-destination focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span dir="auto" className="line-clamp-2 min-w-0">
                  {preview.title}
                </span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
