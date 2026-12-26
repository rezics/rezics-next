import {
  ArrowDownRight,
  BookOpen,
  ChevronRight,
  LayoutGrid,
  LibraryBig,
  MessagesSquare,
  Rss,
  Users,
} from 'lucide-react';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { publicCollectionDirectoryHref } from '../../search/contracts/collection-directory';
import { feedPostByline } from '../feed/card-attribution';
import { feedCardLabel, feedSubjectAbout } from '../feed/card-presentation';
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
  const router = useRouter({ warn: false });
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (router && nav.current?.getClientRects().length) restoreHistoryReturnFocus(router, 'home-explore', nav.current);
  }, [router, following]);
  const links = following
    ? [
        { href: `/${locale}/library/following`, label: m.home_manage_follows({}, options), Icon: Users },
        { href: `/${locale}/feeds`, label: m.feeds_title({}, options), Icon: Rss },
      ]
    : [
        { href: `/${locale}/discover`, label: m.discover_by_type({}, options), Icon: LayoutGrid },
        { href: `/${locale}/books`, label: m.rw_home_books({}, options), Icon: BookOpen },
        { href: publicCollectionDirectoryHref(locale), label: m.library_collections({}, options), Icon: LibraryBig },
        { href: `/${locale}/discussions`, label: m.board_directory_discussion({}, options), Icon: MessagesSquare },
      ];
  const heading = following ? m.feeds_sources({}, options) : m.rw_home_explore({}, options);
  return (
    <nav
      aria-label={heading}
      ref={nav}
      data-home-explore={compact ? 'compact' : 'wide'}
      className={compact ? 'pt-1 @min-[40rem]/community-feed:hidden' : 'hidden @min-[40rem]/community-feed:block'}
    >
      {!compact && <h2 className="flex min-h-11 items-center px-3 text-base font-semibold">{heading}</h2>}
      <ul className={compact ? 'flex min-w-0 flex-wrap items-center justify-between gap-x-1' : 'grid min-w-0 gap-1'}>
        {links.map(({ href, label, Icon }) => (
          <li key={href} className="min-w-0">
            <a
              href={href}
              data-history-return-key={href}
              onClick={(event) => {
                if (!router || !rememberHistoryReturnFocus(router, 'home-explore', event)) return;
                event.preventDefault();
                void router.navigate({ href });
              }}
              className={cn(
                'flex min-h-11 min-w-0 items-center rounded-md text-sm font-medium wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                compact ? 'gap-1 px-1 @max-[26rem]/community-feed:[&_svg]:hidden' : 'gap-3 px-3 py-1',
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
          const about = feedSubjectAbout(item);
          const unnamed = about && 'label' in item.summary && !item.summary.label?.value.trim();
          const title = unnamed ? about.text || m.inbox_notice_open_subject({}, options) : homeFeedTitle(item, locale);
          const language = unnamed
            ? about.language
            : 'label' in item.summary
              ? item.summary.label?.language
              : undefined;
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
                      : (feedPostByline(item, locale) ?? feedCardLabel(item, locale))}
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
