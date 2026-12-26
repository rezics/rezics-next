import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { ListChecks } from 'lucide-react';
import { ShellPathLink } from '../shell/path-link';
import { feedPath, type FeedDefinition } from './model';
import { useFeed } from './use-feed';

export function FeedShortcuts({ feed, limit }: { feed: FeedDefinition; limit: number }) {
  const { unavailable: failed, data: reading, enabled, next } = useFeed(feed, 'shortcuts');
  const data = reading?.pages[0];
  const unavailable = failed || data?.partial || data?.stalled;
  const path = feedPath(feed.id);
  return (
    <ul className="grid min-w-0 gap-0.5 ps-2">
      {data?.sources.slice(0, limit).map((source) => (
        <li key={source.kind + source.id}>
          <a className={shellNavigationLinkClass} href={source.href} title={source.title}>
            <span className="truncate">{source.title}</span>
          </a>
        </li>
      ))}
      {!enabled || unavailable ? (
        <li className="px-3 text-xs text-muted-foreground">{m.shell_shortcuts_unavailable()}</li>
      ) : !data ? (
        <li className="px-3 text-xs text-muted-foreground" role="status">
          {m.candidate_loading()}
        </li>
      ) : !data.sources.length && !next ? (
        <li className="px-3 text-xs text-muted-foreground">{m.feeds_no_sources()}</li>
      ) : null}
      {enabled && (
        <li>
          <ShellPathLink
            path={path}
            search={{ view: 'sources' }}
            href={'/' + getLocale() + path + '?view=sources'}
            className={`${shellNavigationLinkClass} text-muted-foreground`}
          >
            <ListChecks aria-hidden className="size-4 shrink-0" />
            {m.sources_open_detail()}
          </ShellPathLink>
        </li>
      )}
    </ul>
  );
}
