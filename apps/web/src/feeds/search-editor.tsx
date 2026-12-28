import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { Rss } from 'lucide-react';
import { useContext } from 'react';
import { m } from '../paraglide/messages.js';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { feedPath } from './model';
import { SearchDialog, type SaveProps } from './search-dialog';
import { pendingSearchEdit } from './search-edit-visit';
import { findSearchFeed, searchFeedQuery } from './search-query';

export function SaveSearchFeed({ locale, state, title, criteria, compact, signInHref, onOpen }: SaveProps) {
  const { settings, save, pending, failed, feedSession } = useContext(SidebarContext);
  const router = useRouter({ warn: false });
  const query = searchFeedQuery(state);
  if (!query || pending || failed) return null;
  const saved = findSearchFeed(settings, query);
  const edit = pendingSearchEdit(router, feedSession);
  const label = saved ? m.feeds_topic_open() : edit ? m.feeds_search_update() : m.feeds_search_save();
  const content = (
    <>
      <Rss aria-hidden />
      {!compact && label}
    </>
  );
  const action = {
    className: buttonVariants({ variant: 'outline', size: compact ? 'icon' : 'sm', className: 'ui-control' }),
    title: label,
    'aria-label': label,
  };
  if (saved)
    return (
      <ShellPathLink {...action} onClick={onOpen} path={feedPath(saved.id)} href={'/' + locale + feedPath(saved.id)}>
        {content}
      </ShellPathLink>
    );
  if (!save)
    return signInHref ? (
      <a {...action} href={signInHref} onClick={(event) => event.stopPropagation()}>
        {content}
      </a>
    ) : null;
  return (
    <SearchDialog
      key={query}
      criteria={criteria}
      onOpen={onOpen}
      locale={locale}
      edit={edit}
      query={query}
      name={title || state.query.trim() || m.search_page_title()}
      trigger={
        <Button
          type="button"
          variant="outline"
          size={compact ? 'icon' : 'sm'}
          className="ui-control"
          title={label}
          aria-label={label}
        >
          {content}
        </Button>
      }
    />
  );
}
