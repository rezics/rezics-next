import { ArrowUpRight, ChevronRight, LibraryBig, MessagesSquare, Quote } from 'lucide-react';
import { useId } from 'react';
import { formatCount } from '../count';
import { m } from '../../paraglide/messages.js';
import { threadLocation } from '../../threads/thread-href';
import type { CommunityRegion, SubjectCommunity } from './subject-community';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { viewNavigationHref, type ViewNavigation } from './view-tabs';

const destinations = [
  { view: 'discussion', Icon: MessagesSquare },
  { view: 'reviews', Icon: Quote },
  { view: 'lists', Icon: LibraryBig },
] as const;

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
  ...navigation
}: ViewNavigation & {
  community?: SubjectCommunity | undefined;
  queryKey?: readonly unknown[] | undefined;
  hasReviewSection?: boolean;
}) {
  const { tabs, labels, locale } = navigation;
  const heading = useId();
  const descriptor = JSON.stringify([navigation.base, navigation.realm, locale, community?.contextId, community?.now]);
  const reading = useSubjectCommunityReading({
    source: community?.sourceKey ?? descriptor,
    descriptor,
    reader: community?.reader ?? null,
    queryKey: queryKey ?? community?.queryKey,
  });
  const links = destinations.flatMap((destination) => {
    if (hasReviewSection && destination.view === 'reviews') return [];
    const tab = tabs.find(({ view }) => view === destination.view);
    if (!tab) return [];
    const region =
      destination.view === 'lists' || !reading.available
        ? undefined
        : community?.regions[destination.view === 'reviews' ? 'review' : 'discussion'];
    const threads = previewThreads(region);
    const count =
      tab.count ?? (threads.length ? { value: threads.length, relation: 'lower_bound' as const } : undefined);
    const preview = threads.find((thread) => thread.title?.trim());
    return [{ ...destination, count, preview }];
  });
  if (!links.length) return null;
  return (
    <nav
      data-slot="reading-community"
      aria-labelledby={heading}
      className="@container min-w-0 border-y border-border py-6 sm:py-8"
    >
      <h2 id={heading} className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {m.subject_community_join({}, { locale: locale as never })}
      </h2>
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
    </nav>
  );
}
