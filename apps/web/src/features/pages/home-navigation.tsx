import { ArrowDownRight, BookOpen, ChevronRight, LibraryBig, MessagesSquare, Rss, Users } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { publicCollectionDirectoryHref } from '../../search/contracts/collection-directory';
import { feedCardKind, feedCardKindLabel } from '../feed/card-presentation';
import { homeFeedDestination, homeFeedTitle } from './home-feed-destination';
import type { FeedItem } from './home-feed-read';

/** Keep discovery and personal source management in the same responsive navigation slot. */
export function HomeExplore({
  locale,
  compact = false,
  following = false,
}: {
  locale: string;
  compact?: boolean;
  following?: boolean;
}) {
  const options = { locale: locale as Locale };
  const links = following
    ? [
        { href: `/${locale}/library/following`, label: m.home_manage_follows({}, options), Icon: Users },
        { href: `/${locale}/feeds`, label: m.feeds_title({}, options), Icon: Rss },
      ]
    : [
        { href: `/${locale}/books`, label: m.rw_home_books({}, options), Icon: BookOpen },
        { href: publicCollectionDirectoryHref(locale), label: m.library_collections({}, options), Icon: LibraryBig },
        { href: `/${locale}/discussions`, label: m.board_directory_discussion({}, options), Icon: MessagesSquare },
      ];
  const heading = following ? m.home_feed_following({}, options) : m.rw_home_explore({}, options);
  return (
    <nav
      aria-label={heading}
      data-home-explore={compact ? 'compact' : 'wide'}
      className={compact ? 'pt-1 @min-[40rem]/community-feed:hidden' : 'hidden @min-[40rem]/community-feed:block'}
    >
      {!compact && <h2 className="flex min-h-11 items-center px-3 text-base font-semibold">{heading}</h2>}
      <ul className={compact ? 'flex min-w-0 flex-wrap items-center justify-between gap-x-1' : 'grid min-w-0 gap-1'}>
        {links.map(({ href, label, Icon }) => (
          <li key={href} className="min-w-0">
            <a
              href={href}
              className={cn(
                'flex min-h-10 min-w-0 items-center rounded-md text-sm font-medium wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                compact ? 'gap-1 px-1' : 'gap-3 px-3 py-1',
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              {label}
              {!compact && <ChevronRight aria-hidden className="ms-auto size-4 shrink-0 text-muted-foreground" />}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Jump to the actual row. Never persist an item ID or a private title in the URL or browser history. */
export function HomePageOutline({
  items,
  inactive,
  boundary,
  locale,
}: {
  items: readonly FeedItem[];
  inactive?: boolean;
  boundary: RefObject<HTMLElement | null>;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const heading = m.rw_home_further_down({}, options);
  const entries = items
    .slice(1)
    .filter((item) => homeFeedDestination(item, locale))
    .slice(0, 5);
  if (entries.length < 2) return null;
  return (
    <nav
      aria-label={heading}
      inert={inactive}
      data-home-outline
      className="hidden border-t border-border/60 pt-4 @min-[40rem]/community-feed:block"
    >
      <h2 className="px-3 pb-2 text-sm font-semibold">{heading}</h2>
      <ul className="grid min-w-0 gap-1">
        {entries.map((item) => {
          const title = homeFeedTitle(item, locale);
          const language = 'label' in item.summary ? item.summary.label?.language : undefined;
          return (
            <li key={item.id} className="min-w-0">
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full min-w-0 justify-between gap-2 rounded-md px-3 py-2 text-start whitespace-normal"
                onClick={() => {
                  const rows = boundary.current?.querySelectorAll<HTMLElement>('[data-feed-id]');
                  const row = rows && Array.from(rows).find((row) => row.dataset.feedId === item.id);
                  row?.querySelector<HTMLElement>('[data-slot="list-row-link"]')?.focus({ preventScroll: true });
                  row?.scrollIntoView?.({ block: 'start' });
                }}
              >
                <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                  <span className="text-xs font-normal text-muted-foreground">
                    {item.source === 'continue'
                      ? m.home_continue_heading({}, options)
                      : feedCardKindLabel(feedCardKind(item), locale)}
                  </span>
                  <bdi className="line-clamp-2 leading-snug" lang={language}>
                    {title}
                  </bdi>
                </span>
                <ArrowDownRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
