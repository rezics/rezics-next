import { useRouter } from '@tanstack/react-router';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import type { FeedStream } from '../features/pages/home-feed-read';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { browserSessionOwner } from '../session/browser-state';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { move } from '../shell/sidebar-model';
import { feedPath, homeFeedTabLink, sourceLabel } from './model';
import { defaultHomeTabs, homeTabNames, type Tab } from './home-tab-names';

export type NewMix = { focus: string | undefined; reviewed: boolean };
export type SelectHomeFeed = (stream: FeedStream, tabId?: string, created?: NewMix) => void;

const tabStyle =
  'relative h-11 min-w-0 shrink-0 snap-start rounded-none px-0 text-base text-muted-foreground hover:bg-transparent hover:text-foreground focus-visible:ring-inset data-active:font-semibold data-active:text-foreground data-active:after:absolute data-active:after:inset-x-0 data-active:after:bottom-0 data-active:after:h-0.5 data-active:after:bg-foreground';

function plainTitle(tab: Tab) {
  return tab.suffix ? tab.title.slice(0, -tab.suffix.length) : tab.title;
}

function tabOwner() {
  return String(browserSessionOwner.getSnapshot().revision);
}

// Browser focus can leave just a fraction of the last tab inside a snapping strip.
function revealTab(rail: HTMLElement, tab: HTMLElement) {
  const track = rail.getBoundingClientRect();
  const item = tab.getBoundingClientRect();
  if (item.left < track.left - 1 || item.right > track.right + 1)
    rail.scrollBy?.({ left: item.left - track.left - (track.width - item.width) / 2 });
}

export function useFeedTabs({
  locale,
  active,
  onSelect,
  busy,
  pendingStream,
}: {
  locale: string;
  active: string;
  onSelect?: SelectHomeFeed | undefined;
  busy?: boolean;
  pendingStream?: FeedStream | undefined;
}) {
  const options = { locale: locale as Locale };
  const { settings, pending, failed, save } = useContext(SidebarContext);
  const router = useRouter({ warn: false });
  const names = homeTabNames(settings, locale);
  const ids = settings.feedTabs ?? defaultHomeTabs;
  // A deep link or Back may reopen a hidden mix. Keep its identity visible just for that visit.
  const shown = !ids.includes(active) ? [...ids, active] : ids;
  const byId = new Map(names.map((tab) => [tab.id, tab]));
  const tabs = shown.map((id) => byId.get(id)).filter((tab) => !!tab);
  function choice(tab: Tab) {
    if (!tab.suffix) return tab.title;
    const title = plainTitle(tab) + tab.suffix.replaceAll(' ', '\u00a0');
    return sourceName(tab) + ' · ' + title;
  }

  function sourceName(tab: Tab) {
    if (tab.stream) return byId.get(tab.stream)!.title;
    if (tab.sources?.length === 1) return sourceLabel(tab.sources[0]!);
    if (settings.searchFeeds?.some(({ id }) => id === tab.id)) return m.search_heading({}, options);
    if (settings.zoneFeeds?.some(({ id }) => id === tab.id)) return m.following_kind_zone({}, options);
    if (settings.topicFeeds?.some(({ id }) => id === tab.id)) return m.feeds_topic_feeds({}, options);
    return m.feeds_activity({}, options);
  }

  function open(tab: Tab) {
    if (tab.stream && onSelect) return onSelect(tab.stream, tab.id);
    const href = tab.stream ? homeFeedTabLink(locale, tab.id).href : `/${locale}${feedPath(tab.id)}`;
    if (router) void router.navigate({ href });
    else window.location.assign(href);
  }

  const blocked = (tab: Tab) => !!(tab.stream && onSelect && busy && (!pendingStream || pendingStream === tab.stream));
  return {
    locale,
    active,
    onSelect,
    router,
    pending,
    names,
    tabs,
    ids,
    byId,
    choice,
    open,
    blocked,
    editable: !!save,
    canChoose: !!save || failed || tabs.some((tab) => !defaultHomeTabs.includes(tab.id)),
  };
}

export type FeedTabs = ReturnType<typeof useFeedTabs>;

export function FeedNavigation({
  model,
  ready,
  refreshable,
}: {
  model: FeedTabs;
  ready: boolean;
  refreshable?: boolean | undefined;
}) {
  const { locale, active, onSelect, router, pending, tabs, blocked } = model;
  const custom = tabs.some((tab) => !defaultHomeTabs.includes(tab.id));
  const tabClass = cn(tabStyle, custom ? 'max-w-[min(13rem,70%)] gap-0' : 'max-w-[min(12rem,60%)]');
  const bar = useRef<HTMLDivElement>(null);
  const order = tabs.map((tab) => tab.id).join(',');
  useLayoutEffect(() => {
    const rail = bar.current;
    const selected = rail?.querySelector<HTMLElement>('[data-active]');
    if (!rail || !selected) return;
    revealTab(rail, selected);
    if (typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(() => revealTab(rail, rail.querySelector<HTMLElement>(':focus') ?? selected));
    resize.observe(rail);
    return () => resize.disconnect();
  }, [active, order]);

  useLayoutEffect(() => {
    const nav = bar.current?.closest<HTMLElement>('[data-feed-bar]');
    if (!router || !nav || pending || !ready) return;
    restoreHistoryReturnFocus(
      router,
      'home-tabs',
      nav,
      tabOwner(),
      (key) => nav.querySelector<HTMLElement>(key === 'all' ? '[data-feed-picker]' : '[data-active]') ?? undefined,
    );
  }, [router, pending, ready, active, order]);

  return (
    <nav aria-label={m.nav_home({}, { locale: locale as Locale })} className="min-w-0">
      <div
        ref={bar}
        onFocus={(event) => revealTab(event.currentTarget, event.target)}
        className="flex min-w-0 snap-x snap-proximity items-center gap-5 overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
      >
        {tabs.map((tab) => {
          const { id, suffix } = tab;
          const selected = active === id;
          const stream = tab.stream;
          const title = (
            <>
              <bdi className="truncate">{plainTitle(tab)}</bdi>
              {suffix && <span className="shrink-0 whitespace-pre tabular-nums">{suffix}</span>}
            </>
          );
          const disabled = blocked(tab);
          return stream && onSelect ? (
            <Button
              key={id}
              variant="ghost"
              className={tabClass}
              data-active={selected || undefined}
              title={tab.title}
              aria-pressed={selected}
              aria-description={selected && refreshable ? m.feeds_reading_refresh() : undefined}
              aria-disabled={disabled}
              onClick={() => {
                if (disabled) return;
                if (!selected && router) rememberHistoryReturnTarget(router, 'home-tabs', 'active', tabOwner());
                onSelect(stream, id);
              }}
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
              data-history-return-key="active"
              onClick={(event) => {
                if (!selected && router) rememberHistoryReturnFocus(router, 'home-tabs', event, tabOwner());
              }}
              {...(tab.stream
                ? homeFeedTabLink(locale, id)
                : { path: feedPath(id), href: `/${locale}${feedPath(id)}` })}
            >
              {title}
            </ShellPathLink>
          );
        })}
      </div>
    </nav>
  );
}

/** Switch by full name or save and open one feed without entering the reorder editor. */
export function FeedPicker({ model, visible, close }: { model: FeedTabs; visible: boolean; close: () => void }) {
  const { settings, save, busy, failed, retry } = useContext(SidebarContext);
  const { names, tabs, active, ids, byId, router, choice, open, blocked } = model;
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const manage = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  useLayoutEffect(() => {
    if (editing) section.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    else if (restore.current) manage.current?.focus();
    restore.current = false;
  }, [editing]);

  function choose(tab: Tab) {
    close();
    if (tab.id === active) return;
    if (router) rememberHistoryReturnTarget(router, 'home-tabs', 'all', tabOwner());
    open(tab);
  }

  // Preserve a draft across sheet tabs without building the whole picker on every filter change.
  if (!visible && !editing) return null;
  const available = save ? names.filter(({ id }) => !ids.includes(id)) : [];
  function row(tab: Tab, add: boolean) {
    const name = choice(tab);
    return (
      <Button
        key={tab.id}
        variant="ghost"
        className="ui-control h-auto min-h-11 w-full justify-between gap-2 rounded-md px-3 py-2 text-start whitespace-normal"
        disabled={busy || blocked(tab)}
        aria-current={!add && tab.id === active ? 'page' : undefined}
        aria-label={add ? m.feeds_tabs_add() + ' · ' + name : name}
        onClick={async () => {
          if (add) {
            setError(false);
            if (!(await save?.({ ...settings, feedTabs: [...ids, tab.id] }, 'inline'))) return setError(true);
            if (!section.current || section.current.closest('[hidden], [inert]')) return;
          }
          choose(tab);
        }}
      >
        <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
        {add ? <Plus aria-hidden className="text-muted-foreground" /> : tab.id === active && <Check aria-hidden />}
      </Button>
    );
  }

  return (
    <div ref={section} className="flex min-h-0 grow flex-col gap-2 p-3">
      {editing ? (
        <TabEditor
          tabs={names}
          ids={ids}
          cancel={() => {
            restore.current = true;
            setEditing(false);
          }}
          afterSave={(next) => {
            if ((model.onSelect || ids.includes(active)) && !next.includes(active)) choose(byId.get(next[0]!)!);
            else close();
          }}
        />
      ) : (
        <>
          <div className="min-h-0 grow overflow-y-auto overscroll-contain">
            {available.map((tab) => row(tab, true))}
            {available.length > 0 && (
              <h3 className="mt-1 border-t px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                {m.feeds_tabs_all()}
              </h3>
            )}
            {tabs.filter((tab) => ids.includes(tab.id)).map((tab) => row(tab, false))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {m.sidebar_save_error()}
            </p>
          )}
          {failed ? (
            <Button variant="outline" onClick={retry}>
              {m.library_follow_retry()}
            </Button>
          ) : (
            save && (
              <Button
                ref={manage}
                variant="outline"
                className="ui-control shrink-0"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                {m.feeds_tabs_manage()}
              </Button>
            )
          )}
        </>
      )}
    </div>
  );
}

function TabEditor({
  tabs,
  ids,
  cancel,
  afterSave,
}: {
  tabs: Tab[];
  ids: string[];
  cancel: () => void;
  afterSave: (ids: string[]) => void;
}) {
  const { settings, save, busy } = useContext(SidebarContext);
  const [draft, setDraft] = useState(ids);
  const [original] = useState(() => JSON.stringify(settings));
  const [error, setError] = useState(false);
  const conflict = original !== JSON.stringify(settings);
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
    <>
      <h3 className="font-semibold">{m.feeds_tabs_manage()}</h3>
      <fieldset
        data-feed-tab-editor
        className="min-h-0 min-w-0 grow overflow-y-auto overscroll-contain px-1"
        disabled={busy || conflict}
      >
        <p className="pb-2 text-sm text-muted-foreground">{m.feeds_tabs_hint()}</p>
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
                    <span className="text-xs text-muted-foreground">{m.feeds_tabs_first()}</span>
                  ) : (
                    <Button
                      variant="link"
                      size="sm"
                      className="ui-control-sm h-auto max-w-full px-0 text-start text-xs whitespace-normal"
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
                  className="ui-touch-target"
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
                  className="ui-touch-target"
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
                  className="ui-touch-target"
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
        <Button
          variant="ghost"
          className="ui-control mt-2 h-auto max-w-full whitespace-normal"
          onClick={() => {
            focus.current = { index: 0 };
            setDraft([...defaultHomeTabs]);
          }}
        >
          {m.editor_preferences_reset()}
        </Button>
      </fieldset>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-2">
        {(error || conflict) && (
          <p className="w-full text-destructive" role="alert">
            {conflict ? m.sidebar_conflict() : m.sidebar_save_error()}
          </p>
        )}
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={cancel}>
            {m.action_cancel()}
          </Button>
          <Button
            disabled={busy || conflict || !save || draft.join(',') === ids.join(',')}
            onClick={async () => {
              const next = { ...settings };
              if (draft.join(',') === defaultHomeTabs.join(',')) delete next.feedTabs;
              else next.feedTabs = draft;
              if (!(await save?.(next, 'inline'))) return setError(true);
              if (list.current && !list.current.closest('[hidden], [inert]')) afterSave(draft);
            }}
          >
            {m.library_subject_save()}
          </Button>
        </div>
      </div>
    </>
  );
}
