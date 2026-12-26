import type { SidebarSettings } from '@rezics/client';
import { useRouter } from '@tanstack/react-router';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ArrowDown, ArrowUp, ListPlus, Plus, X } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import type { FeedStream } from '../features/pages/home-feed-read';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { move } from '../shell/sidebar-model';
import { feedPath, feedsFor, homeFeedTabLink } from './model';

const defaults = ['home', 'following'];
type Tab = { id: string; title: string; stream?: FeedStream };
export type NewMix = { focus: string | undefined; reviewed: boolean };
export type SelectHomeFeed = (stream: FeedStream, tabId?: string, created?: NewMix) => void;

const tabClass =
  'relative ui-control max-w-48 px-2 text-base text-muted-foreground focus-visible:ring-inset data-active:font-semibold data-active:text-foreground data-active:after:absolute data-active:after:inset-x-2 data-active:after:bottom-0 data-active:after:h-0.5 data-active:after:bg-primary sm:px-3';

export function homeTabNames(settings: SidebarSettings, locale: string, draft?: Pick<Tab, 'id' | 'title'>) {
  const options = { locale: locale as Locale };
  const mixes: Tab[] = [...(settings.feedMixes ?? [])];
  if (draft?.title && draft.id !== 'home') {
    const index = mixes.findIndex((mix) => mix.id === draft.id);
    mixes[index < 0 ? mixes.length : index] = draft;
  }
  const tabs: Tab[] = [
    { id: 'home', title: m.feeds_tabs_for_you({}, options), stream: 'home' },
    { id: 'following', title: m.home_feed_following({}, options), stream: 'following' },
    ...mixes,
    ...(settings.topicFeeds ?? []),
    ...(settings.zoneFeeds ?? []),
    ...(settings.searchFeeds ?? []),
    ...feedsFor(settings),
  ];
  // Equal names are allowed, including a personal feed named after a built-in stream.
  const seen = new Map<string, number>();
  return tabs.map((tab) => {
    const position = (seen.get(tab.title) ?? 0) + 1;
    seen.set(tab.title, position);
    return position === 1 ? tab : { ...tab, title: tab.title + ' · ' + position.toLocaleString(locale) };
  });
}

export function FeedNavigation({
  locale,
  active,
  onSelect,
  busy,
  pendingStream,
}: {
  locale: string;
  active: string;
  onSelect?: SelectHomeFeed;
  busy?: boolean;
  pendingStream?: FeedStream | undefined;
}) {
  const options = { locale: locale as Locale };
  const { settings, failed, retry, save } = useContext(SidebarContext);
  const router = useRouter({ warn: false });
  const names = homeTabNames(settings, locale);
  const ids = settings.feedTabs ?? defaults;
  const bar = useRef<HTMLDivElement>(null);
  const order = ids.join(',');
  useLayoutEffect(() => {
    const rail = bar.current;
    const selected = rail?.querySelector<HTMLElement>('[data-active]');
    if (!rail || !selected) return;
    const track = rail.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.left < track.left || item.right > track.right)
      rail.scrollBy?.({ left: item.left - track.left - (track.width - item.width) / 2 });
  }, [active, order]);

  function open(tab: Tab) {
    if (tab.stream && onSelect) return onSelect(tab.stream, tab.id);
    const href = tab.stream ? homeFeedTabLink(locale, tab.id).href : `/${locale}${feedPath(tab.id)}`;
    if (router) void router.navigate({ href });
    else window.location.assign(href);
  }

  // A deep link or Back may reopen a hidden mix. Keep its identity visible just for that visit.
  const shown = onSelect && !ids.includes(active) ? [...ids, active] : ids;
  return (
    <nav aria-label={m.nav_home({}, options)} className="flex min-w-0 max-w-full flex-[1_1_16rem] items-center gap-1">
      <div
        ref={bar}
        className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:thin]"
      >
        {shown.map((id) => {
          const tab = names.find((candidate) => candidate.id === id);
          if (!tab) return null;
          const selected = active === id;
          const stream = tab.stream;
          const title = <bdi className="truncate">{tab.title}</bdi>;
          const disabled = busy && (!pendingStream || pendingStream === tab.stream);
          return stream && onSelect ? (
            <Button
              key={id}
              variant="ghost"
              className={tabClass}
              data-active={selected || undefined}
              title={tab.title}
              aria-pressed={selected}
              aria-disabled={disabled}
              onClick={() => !disabled && onSelect(stream, id)}
            >
              {title}
            </Button>
          ) : (
            <ShellPathLink
              key={id}
              className={cn(buttonVariants({ variant: 'ghost' }), tabClass)}
              data-active={selected || undefined}
              aria-current={selected ? 'page' : undefined}
              title={tab.title}
              {...(tab.stream
                ? homeFeedTabLink(locale, id)
                : { path: feedPath(id), href: `/${locale}${feedPath(id)}` })}
            >
              {title}
            </ShellPathLink>
          );
        })}
      </div>
      {failed ? (
        <Button variant="ghost" size="sm" onClick={retry}>
          {m.library_follow_retry()}
        </Button>
      ) : save ? (
        <TabEditor
          tabs={names}
          ids={ids}
          afterSave={(next) => {
            if ((onSelect || ids.includes(active)) && !next.includes(active))
              open(names.find((tab) => tab.id === next[0])!);
          }}
        />
      ) : null}
    </nav>
  );
}

function TabEditor({ tabs, ids, afterSave }: { tabs: Tab[]; ids: string[]; afterSave: (ids: string[]) => void }) {
  const { settings, save, busy } = useContext(SidebarContext);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(ids);
  const [original, setOriginal] = useState('');
  const [error, setError] = useState(false);
  const conflict = open && original !== JSON.stringify(settings);
  const available = tabs.filter(({ id }) => !draft.includes(id));
  const list = useRef<HTMLOListElement>(null);
  const focus = useRef<{ index: number; direction?: 'up' | 'down' } | null>(null);
  useLayoutEffect(() => {
    if (focus.current === null) return;
    const { index, direction } = focus.current;
    const row = list.current?.children.item(index);
    const target = direction && row?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]:not(:disabled)`);
    (target ?? row?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    focus.current = null;
  }, [draft]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setDraft(ids);
          setOriginal(JSON.stringify(settings));
          setError(false);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="ui-control text-muted-foreground"
            aria-label={m.feeds_tabs_manage()}
            title={m.feeds_tabs_manage()}
          />
        }
      >
        <ListPlus aria-hidden />
      </DialogTrigger>
      <DialogContent className="max-h-[94dvh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-2 p-4 sm:max-w-lg sm:p-6">
        <header className="grid gap-2">
          <DialogTitle className="pe-9">{m.feeds_tabs_manage()}</DialogTitle>
          <DialogDescription>{m.feeds_tabs_hint()}</DialogDescription>
        </header>
        <fieldset className="min-w-0 overflow-y-auto overscroll-contain px-1" disabled={busy || conflict}>
          <ol ref={list} className="divide-y border-y">
            {draft.map((id, index) => {
              const tab = tabs.find((candidate) => candidate.id === id);
              if (!tab) return null;
              const label = (action: string) => action + ' · ' + tab.title;
              function reorder(to: number, direction?: 'up' | 'down') {
                focus.current = { index: to, ...(direction && { direction }) };
                setDraft(move(draft, index, to));
              }
              return (
                <li key={id} className="flex items-center gap-1 py-2">
                  <div className="grid min-w-0 flex-1 justify-items-start">
                    <bdi className="font-medium wrap-anywhere">{tab.title}</bdi>
                    {index === 0 ? (
                      <span className="text-xs text-muted-foreground">{m.sort_default()}</span>
                    ) : (
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto min-h-7 px-0 text-start text-xs whitespace-normal"
                        aria-label={label(m.feeds_tabs_default())}
                        onClick={() => reorder(0)}
                      >
                        {m.feeds_tabs_default()}
                      </Button>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    title={m.editor_preferences_move_up()}
                    aria-label={label(m.editor_preferences_move_up())}
                    data-move="up"
                    disabled={index === 0}
                    onClick={() => reorder(index - 1, 'up')}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    title={m.editor_preferences_move_down()}
                    aria-label={label(m.editor_preferences_move_down())}
                    data-move="down"
                    disabled={index === draft.length - 1}
                    onClick={() => reorder(index + 1, 'down')}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    title={m.feeds_tabs_hide()}
                    aria-label={label(m.feeds_tabs_hide())}
                    disabled={draft.length === 1}
                    onClick={() => {
                      focus.current = { index: Math.min(index, draft.length - 2) };
                      setDraft(draft.filter((key) => key !== id));
                    }}
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ol>
          {available.length > 0 && <h3 className="pt-4 pb-1 font-medium">{m.feeds_tabs_add()}</h3>}
          {available.map((tab) => (
            <Button
              key={tab.id}
              variant="ghost"
              className="ui-control h-auto w-full justify-start py-2 text-start whitespace-normal"
              onClick={() => {
                focus.current = { index: draft.length };
                setDraft([...draft, tab.id]);
              }}
            >
              <Plus aria-hidden />
              <bdi className="min-w-0 wrap-anywhere">{tab.title}</bdi>
            </Button>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {(error || conflict) && (
            <p className="w-full text-destructive" role="alert">
              {conflict ? m.sidebar_conflict() : m.sidebar_save_error()}
            </p>
          )}
          <Button
            variant="ghost"
            className="me-auto h-auto min-h-9 max-w-full px-1 whitespace-normal"
            disabled={busy || conflict}
            onClick={() => setDraft(defaults)}
          >
            {m.editor_preferences_reset()}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              {m.action_cancel()}
            </Button>
            <Button
              disabled={busy || conflict || !save || draft.join(',') === ids.join(',')}
              onClick={async () => {
                const next = { ...settings };
                if (draft.join(',') === defaults.join(',')) delete next.feedTabs;
                else next.feedTabs = draft;
                if (!(await save?.(next, 'inline'))) return setError(true);
                setOpen(false);
                afterSave(draft);
              }}
            >
              {m.library_subject_save()}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
