import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { shellNavigationLinkClass } from '../shell/navigation-view';
import { ShellPathLink } from '../shell/path-link';
import { feedPath, type FeedDefinition } from './model';
import { useFeed } from './use-feed';

export function FeedShortcuts({ feed }: { feed: FeedDefinition }) {
  const { query, data, enabled } = useFeed(feed, true);
  const path = feedPath(feed.id);
  return (
    <ul className="grid min-w-0 gap-0.5 ps-2">
      {data?.sources.slice(0, 6).map((source) => (
        <li key={source.kind + source.id}>
          <a className={shellNavigationLinkClass} href={source.href} title={source.title}>
            <span className="truncate">{source.title}</span>
          </a>
        </li>
      ))}
      {!enabled || query.isError || data?.partial ? (
        <li className="px-3 text-xs text-muted-foreground">{m.shell_shortcuts_unavailable()}</li>
      ) : !data ? (
        <li className="px-3 text-xs text-muted-foreground" role="status">
          {m.candidate_loading()}
        </li>
      ) : !data.sources.length && !query.hasNextPage ? (
        <li className="px-3 text-xs text-muted-foreground">{m.feeds_no_sources()}</li>
      ) : null}
      {enabled && (query.isError || data?.partial || query.hasNextPage || (data && data.sources.length > 6)) && (
        <li>
          <ShellPathLink
            path={path}
            search={{ view: 'sources' }}
            href={'/' + getLocale() + path + '?view=sources'}
            className={shellNavigationLinkClass}
          >
            {query.isError || data?.partial || !data?.sources.length ? m.feeds_sources() : m.disclosure_show_more()}
          </ShellPathLink>
        </li>
      )}
    </ul>
  );
}
