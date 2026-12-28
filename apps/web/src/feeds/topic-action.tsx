import { isSidebarSettings, type SidebarSettings } from '@rezics/client';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { useNavigate } from '@tanstack/react-router';
import { Rss } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, type MouseEventHandler } from 'react';
import { m } from '../paraglide/messages.js';
import { topicFeedName, topicName } from './interest-label';
import { getLocale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { feedLimitReached, feedPath, removeBookShelfPin, removeFeedPreferences } from './model';
import { topicKey, type ListSelection, type SavedList } from './topics';

export function TopicAction({
  topic,
  source,
  listTitle,
  edit,
  compact,
  signInHref,
  onOpen,
}: {
  topic: ListSelection;
  source: string;
  listTitle?: string | undefined;
  edit?: SavedList;
  compact?: boolean;
  signInHref?: string | undefined;
  onOpen?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const { settings, busy, save } = useContext(SidebarContext);
  const saved = ('terms' in topic ? settings.topicFeeds : settings.zoneFeeds)?.find(
    (feed) => topicKey(feed) === topicKey(topic),
  );
  const [open, setOpen] = useState(false);
  const restore = useRef(false);
  const opener = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (open || !restore.current || !opener.current) return;
    // The save button disappears. Let the modal release its focus trap before focusing its replacement.
    const target = opener.current.querySelector('a');
    const frame = requestAnimationFrame(() => {
      restore.current = false;
      if (target?.isConnected) target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, saved?.id]);
  const label = edit ? m.feeds_edit() : 'terms' in topic ? m.feeds_tune_new() : m.feeds_zone_save();
  const action = {
    className: buttonVariants({
      variant: compact ? 'outline' : 'ghost',
      size: compact ? 'icon' : 'sm',
      className: 'ui-control',
    }),
    title: label,
    'aria-label': label,
  };
  if (saved && !edit && !open) {
    const path = feedPath(saved.id);
    return (
      <span ref={opener}>
        <ShellPathLink
          onClick={onOpen}
          path={path}
          href={'/' + getLocale() + path}
          className={action.className}
          title={m.feeds_topic_open()}
          aria-label={m.feeds_topic_open()}
        >
          <Rss className="size-4" aria-hidden />
          {!compact && m.feeds_topic_open()}
        </ShellPathLink>
      </span>
    );
  }
  const content = (
    <>
      {!edit && <Rss aria-hidden />}
      {!compact && label}
    </>
  );
  if (!save)
    return signInHref ? (
      <a href={signInHref} {...action}>
        {content}
      </a>
    ) : null;
  return (
    <Dialog open={open} onOpenChange={(value) => !busy && setOpen(value)}>
      <DialogTrigger
        render={
          <Button
            variant={compact ? 'outline' : 'ghost'}
            size={compact ? 'icon' : 'sm'}
            className="ui-control"
            aria-label={label}
            title={label}
          />
        }
      >
        {content}
      </DialogTrigger>
      {open && (
        <TopicForm
          topic={topic}
          source={source}
          listTitle={listTitle}
          edit={edit}
          close={(saved) => {
            restore.current = !edit && !!saved;
            setOpen(false);
          }}
        />
      )}
    </Dialog>
  );
}

function saveListFeed(settings: SidebarSettings, feed: SavedList, remove: boolean, tab: boolean): SidebarSettings {
  const { id } = feed;
  function update<T extends SavedList>(saved: T[], value: T) {
    const index = saved.findIndex((item) => item.id === id);
    if (remove) return saved.filter((item) => item.id !== id);
    return index < 0 ? [...saved, value] : saved.map((item) => (item.id === id ? value : item));
  }
  const next = { ...settings };
  if ('terms' in feed) next.topicFeeds = update(settings.topicFeeds ?? [], feed);
  else next.zoneFeeds = update(settings.zoneFeeds ?? [], feed);
  if (remove) return removeFeedPreferences(removeBookShelfPin(next, id), id);
  const tabs = settings.feedTabs ?? ['home', 'following'];
  if (tab && !tabs.includes(id)) next.feedTabs = [...tabs, id];
  if (!tab && tabs.includes(id)) return removeFeedPreferences(next, id);
  return next;
}

function TopicForm({
  topic,
  source,
  listTitle,
  edit,
  close,
}: {
  topic: ListSelection;
  source: string;
  listTitle: string | undefined;
  edit: SavedList | undefined;
  close: (saved?: boolean) => void;
}) {
  const { settings, busy, save } = useContext(SidebarContext);
  const navigate = useNavigate();
  const [id] = useState(() => edit?.id ?? crypto.randomUUID());
  const [original] = useState(() => JSON.stringify(edit));
  const [name, setName] = useState(
    () =>
      edit?.title ?? ('terms' in topic ? topicFeedName(topic, listTitle || source) : [...source].slice(0, 80).join('')),
  );
  const [pinned, setPinned] = useState(edit?.pinned ?? false);
  const [tab, setTab] = useState(!edit || !!settings.feedTabs?.includes(edit.id));
  const [remove, setRemove] = useState(false);
  const [failed, setFailed] = useState(false);
  const saved = ('terms' in topic ? settings.topicFeeds : settings.zoneFeeds) ?? [];
  const stale = original !== JSON.stringify(saved.find((item) => item.id === id || topicKey(item) === topicKey(topic)));
  const full = !edit && feedLimitReached(settings);
  const feed: SavedList = { ...topic, id, title: name.trim(), pinned };
  const next = saveListFeed(settings, feed, remove, tab);
  const valid = isSidebarSettings(next);
  const locked = busy || full || stale || !valid;
  async function commit() {
    if (locked || !save) return;
    if (!(await save(next, 'inline'))) return setFailed(true);
    close(true);
    if (remove) void navigate({ to: '/feeds', replace: true });
  }
  return (
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" showCloseButton={!busy}>
      <DialogTitle className="pe-8">
        {remove
          ? m.library_collection_delete()
          : edit
            ? m.feeds_edit()
            : 'terms' in topic
              ? m.feeds_tune_new()
              : m.feeds_zone_save()}
      </DialogTitle>
      <DialogDescription className="wrap-anywhere">
        {remove ? (
          'terms' in topic ? (
            m.feeds_delete_confirm({ name: edit!.title })
          ) : (
            m.feeds_zone_delete({ name: edit!.title })
          )
        ) : 'terms' in topic ? (
          <>
            {source} · <bdi>{topicName(topic)}</bdi>
          </>
        ) : (
          <bdi>{source}</bdi>
        )}
      </DialogDescription>
      {!remove && (
        <>
          <label className="grid min-w-0 gap-2 font-medium">
            {m.library_label_name()}
            <Input
              autoFocus
              maxLength={80}
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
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
      {(failed || full || stale || (!valid && !!name.trim())) && (
        <p role="alert">
          {stale ? m.feeds_changed() : full ? m.feeds_limit() : !valid ? m.feeds_topic_space() : m.sidebar_save_error()}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {edit && !remove && (
          <Button variant="ghost" disabled={busy || stale} className="me-auto" onClick={() => setRemove(true)}>
            {m.library_collection_delete()}
          </Button>
        )}
        <Button variant="outline" onClick={() => (remove ? setRemove(false) : close())} disabled={busy}>
          {m.action_cancel()}
        </Button>
        <Button variant={remove ? 'destructive' : 'default'} disabled={locked} onClick={() => void commit()}>
          {busy ? m.library_collection_save_pending() : remove ? m.library_collection_delete() : m.library_copy_save()}
        </Button>
      </div>
    </DialogContent>
  );
}
