import { isSidebarSettings } from '@rezics/client';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { Pencil, Rss } from 'lucide-react';
import { useContext, useState, type MouseEvent, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { isGeneralSearchPath } from '../search/search-address';
import type { SearchLoaderDeps } from '../search/search-params';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { feedLimitReached, feedPath } from './model';
import { findSearchFeed, readSearchFeedQuery, saveSearchFeed, searchFeedQuery, type SearchFeed } from './search-query';

// Carry the edit through Search refinements only. No private feed identifier enters shared links or history.
const edits = new WeakMap<AnyRouter, { session: object; feed: SearchFeed }>();

export function editSearchFeed(router: AnyRouter, session: object, feed: SearchFeed, href: string) {
  const edit = { session, feed };
  edits.set(router, edit);
  const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    if (edits.get(router) === edit && isGeneralSearchPath(toLocation.pathname)) return;
    if (edits.get(router) === edit) edits.delete(router);
    stop();
  });
  void router.navigate({ href });
}

type SaveProps = {
  locale: string;
  state: SearchLoaderDeps;
  title?: string | undefined;
  criteria?: ReactNode;
  compact?: boolean;
  signInHref?: string | undefined;
  onOpen?: ((target: MouseEvent<HTMLAnchorElement> | string) => void) | undefined;
};

export function SaveSearchFeed({ locale, state, title, criteria, compact, signInHref, onOpen }: SaveProps) {
  const { settings, save, pending, failed, feedSession } = useContext(SidebarContext);
  const router = useRouter({ warn: false });
  const query = searchFeedQuery(state);
  if (!query || pending || failed) return null;
  const saved = findSearchFeed(settings, query);
  const pendingEdit = router && edits.get(router);
  const edit = pendingEdit && pendingEdit.session === feedSession ? pendingEdit.feed : undefined;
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

export function ManageSearchFeed({ feed, locale }: { feed: SearchFeed; locale: string }) {
  const { save } = useContext(SidebarContext);
  if (!save) return null;
  return (
    <SearchDialog
      locale={locale}
      edit={feed}
      query={feed.query}
      trigger={
        <Button type="button" variant="outline" size="sm" className="ui-control">
          <Pencil aria-hidden />
          {m.feeds_edit()}
        </Button>
      }
    />
  );
}

type EditorProps = Pick<SaveProps, 'onOpen' | 'criteria'> & {
  locale: string;
  edit?: SearchFeed | undefined;
  query: string;
  name?: string;
};

function SearchDialog({ trigger, ...props }: EditorProps & { trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const { busy } = useContext(SidebarContext);
  return (
    <Dialog open={open} onOpenChange={(value) => !busy && setOpen(value)}>
      <DialogTrigger render={trigger} />
      {open && <SearchForm {...props} close={() => setOpen(false)} />}
    </Dialog>
  );
}

function SearchForm({ locale, edit, query, name, criteria, close, onOpen }: EditorProps & { close(): void }) {
  const router = useRouter();
  const { settings, busy, save } = useContext(SidebarContext);
  const [id] = useState(() => edit?.id ?? crypto.randomUUID());
  const [before] = useState(() => JSON.stringify(settings));
  const [title, setTitle] = useState(() => edit?.title ?? [...(name ?? '')].slice(0, 80).join(''));
  const [pinned, setPinned] = useState(edit?.pinned ?? false);
  const [tab, setTab] = useState(!edit || !!settings.feedTabs?.includes(id));
  const [remove, setRemove] = useState(false);
  const [failed, setFailed] = useState(false);
  const update = !!edit && query !== edit.query;
  const stored = settings.searchFeeds?.find((item) => item.id === id);
  const stale =
    before !== JSON.stringify(settings) ||
    (!!edit &&
      (!stored || edit.query !== stored.query || edit.pinned !== stored.pinned || edit.title !== stored.title));
  const full = !edit && feedLimitReached(settings);
  const next = saveSearchFeed(settings, id, remove ? undefined : { id, title: title.trim(), pinned, query }, tab);
  const invalid = !remove && !readSearchFeedQuery(query);
  const valid = isSidebarSettings(next);
  const locked = busy || full || stale || invalid || !valid;
  const verb = remove ? m.library_collection_delete() : update ? m.feeds_search_update() : m.library_copy_save();

  async function commit() {
    if (locked || !save) return;
    const visit = router.state.location;
    if (!(await save(next, 'inline'))) return setFailed(true);
    if (router.state.location !== visit) return;
    close();
    if (remove) void router.navigate({ href: '/' + locale + '/feeds', replace: true });
    else if (!edit || update) {
      const href = '/' + locale + feedPath(id);
      onOpen?.(href);
      void router.navigate({ href });
    }
  }

  return (
    <DialogContent
      className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-md"
      showCloseButton={!busy}
    >
      <DialogTitle className="pe-8">
        {remove || update ? verb : edit ? m.feeds_edit() : m.feeds_search_save()}
      </DialogTitle>
      <DialogDescription className="wrap-anywhere">
        {remove
          ? m.feeds_delete_confirm({ name: edit!.title })
          : update
            ? m.feeds_search_replace({ feed: edit.title, search: name! })
            : m.feeds_search_private()}
      </DialogDescription>
      {!remove && criteria}
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void commit();
        }}
      >
        {!remove && (
          <>
            <label className="grid min-w-0 gap-2 font-medium">
              {m.library_label_name()}
              <Input
                autoFocus
                maxLength={80}
                value={title}
                disabled={busy}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={tab} onCheckedChange={setTab} disabled={busy} />
              {m.feeds_topic_tab()}
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={pinned} onCheckedChange={setPinned} disabled={busy} />
              {m.feeds_pin()}
            </label>
          </>
        )}
        {(failed || full || stale || invalid || (!valid && !!title.trim())) && (
          <p role="alert" className="text-sm text-destructive">
            {stale
              ? m.sidebar_conflict()
              : full
                ? m.feeds_limit()
                : invalid
                  ? m.feeds_search_invalid()
                  : !valid
                    ? m.feeds_topic_space()
                    : m.sidebar_save_error()}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {edit && !remove && !update && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy || stale}
              className="me-auto"
              onClick={() => setRemove(true)}
            >
              {m.library_collection_delete()}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => (remove ? setRemove(false) : close())} disabled={busy}>
            {m.action_cancel()}
          </Button>
          <Button type="submit" variant={remove ? 'destructive' : 'default'} disabled={locked}>
            {busy ? m.library_collection_save_pending() : verb}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
