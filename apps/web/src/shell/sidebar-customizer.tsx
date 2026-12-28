import { useContext, useId, useRef, useState } from 'react';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Menu } from '@rezics/ui/menu';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ArrowDown, ArrowUp, SlidersHorizontal, GripVertical, Plus, Settings2, Star, StarOff, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { feedLimitReached, toggleFeedPin, type PinnableFeed } from '../feeds/model';
import { arrangeSources, sidebarFeeds } from '../feeds/sidebar';
import type { ShellCommunity } from './community-navigation';
import { SidebarContext } from './sidebar-controls';
import {
  defaultSidebar,
  itemKey,
  linkKey,
  move,
  personalLink,
  sectionTitle,
  subscription,
  toggleKey,
  type SidebarSection,
} from './sidebar-model';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';

function Reorder({
  index,
  length,
  name,
  onMove,
}: {
  index: number;
  length: number;
  name: string;
  onMove: (to: number) => void;
}) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_preferences_move_up() + ' · ' + name}
        title={m.editor_preferences_move_up()}
        className="ui-touch-target"
        disabled={!index}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_preferences_move_down() + ' · ' + name}
        title={m.editor_preferences_move_down()}
        className="ui-touch-target"
        disabled={index === length - 1}
        onClick={() => onMove(index + 1)}
      >
        <ArrowDown aria-hidden />
      </Button>
    </>
  );
}

function NewLink({ pathname, add }: { pathname: string; add: (key: string) => void }) {
  const [title, setTitle] = useState('');
  const [path, setPath] = useState(pathname);
  const key = linkKey(title, path);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 border-t pt-3">
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {m.sidebar_link_name()}
        <Input maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {m.sidebar_path()}
        <Input dir="ltr" value={path} maxLength={400} onChange={(e) => setPath(e.target.value)} />
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={!key}
        onClick={() => {
          if (key) {
            add(key);
            setTitle('');
          }
        }}
      >
        <Plus aria-hidden />
        {m.sidebar_add_link()}
      </Button>
    </div>
  );
}

export function SidebarCustomizer({
  items,
  pathname,
  inline = false,
}: {
  items: ShellCommunity[];
  pathname: string;
  inline?: boolean;
}) {
  const { settings, busy, save } = useContext(SidebarContext);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [name, setName] = useState('');
  const [expanded, setExpanded] = useState<string>();
  const [reset, setReset] = useState(false);
  const [error, setError] = useState(false);
  const [original, setOriginal] = useState('');
  const starHelp = useId();
  const focusAfterChange = useRef<string | null>(null);
  function restoreFocus(key: string, node: HTMLElement | null) {
    if (!node || focusAfterChange.current !== key) return;
    focusAfterChange.current = null;
    node.focus();
  }
  const changed = open && original !== JSON.stringify(settings);
  if (!save) return null;
  const feeds = sidebarFeeds(draft);
  const unplaced = [...feeds.entries()].filter(([id]) => !draft.sections.some((s) => s.id === id));
  const atCapacity = (feed: PinnableFeed) =>
    'sources' in feed && feedLimitReached(draft) && !draft.feeds?.some((item) => item.id === feed.id);
  function changePin(feed: PinnableFeed) {
    const updated = toggleFeedPin(draft, feed);
    const next = sidebarFeeds(updated);
    setDraft({ ...updated, sections: arrangeSources(updated.sections, next) });
  }
  const patch = (section: SidebarSection, change: Partial<SidebarSection>) =>
    setDraft({ ...draft, sections: draft.sections.map((s) => (s === section ? { ...section, ...change } : s)) });
  const reorder = (from: number, to: number) => setDraft({ ...draft, sections: move(draft.sections, from, to) });
  const choices = new Map(items.map((item) => [itemKey(item), item]));
  for (const item of items) {
    if (item.kind === 'actor' || item.kind === 'organization') {
      const key = 'subject:' + item.id;
      if (!choices.has(key)) choices.set(key, item);
    }
  }
  const zones = items.filter((item) => item.kind === 'zone');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setReset(false);
          setOriginal(JSON.stringify(settings));
          setDraft({ ...settings, sections: arrangeSources(settings.sections, sidebarFeeds(settings)) });
          setExpanded(undefined);
          setError(false);
          setName('');
        }
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={inline ? <Button variant="outline" type="button" /> : undefined}
        className={inline ? undefined : `${shellNavigationLinkClass} w-full text-muted-foreground`}
      >
        <Settings2 aria-hidden className="size-4" />
        {m.sidebar_customize()}
      </DialogTrigger>
      <DialogContent className="max-h-[94dvh] data-nested:ring-[100vmax] data-nested:ring-black/80 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-2 p-4 sm:p-6 sm:max-w-xl">
        <DialogTitle className="pe-9">{m.sidebar_customize()}</DialogTitle>
        <fieldset disabled={busy} className="min-w-0 overflow-y-auto overscroll-contain px-1">
          <p className="py-2 text-muted-foreground">{m.sidebar_hint()}</p>
          {unplaced.length > 0 && (
            <Menu
              title={m.feeds_pin()}
              trigger={
                <Button type="button" variant="outline" className="mb-3" disabled={busy}>
                  <Plus aria-hidden />
                  {m.feeds_pin()}
                </Button>
              }
              entries={unplaced.map(([id, feed]) => ({
                type: 'item',
                label: feed.title,
                disabled: busy || atCapacity(feed),
                onSelect: () => {
                  if (busy || feed.pinned || atCapacity(feed)) return;
                  if (unplaced.length === 1) focusAfterChange.current = id;
                  changePin(feed);
                },
              }))}
            />
          )}
          <div className="divide-y border-t">
            {draft.sections.map((section, index) => {
              const feed = feeds.get(section.id);
              const title =
                section.id === 'zones' ? m.sidebar_followed_zones() : (feed?.title ?? sectionTitle(section));
              const kind = subscription(section.id);
              const custom = section.id.startsWith('custom:');
              const favorite = section.id === 'favorites';
              const keys = favorite ? draft.favorites : section.items;
              const manageStars = favorite && keys.length > 0;
              const available =
                expanded === section.id && (kind || custom)
                  ? items.filter((item) => (custom || item.kind === kind) && !keys.includes(itemKey(item)))
                  : [];
              const setKeys = (items: string[]) =>
                favorite ? setDraft({ ...draft, favorites: items }) : patch(section, { items });
              const optionsLabel = manageStars ? m.sidebar_star_manage() : m.sidebar_options() + ' · ' + title;
              const optionsButton = (!feed || 'sources' in feed) && (
                <DialogTrigger
                  render={
                    <Button
                      type="button"
                      variant={manageStars ? 'outline' : 'ghost'}
                      size={manageStars ? 'sm' : 'icon-sm'}
                      className={
                        manageStars
                          ? 'ui-touch-target mb-3 h-auto w-full gap-2 whitespace-normal py-2'
                          : 'ui-touch-target'
                      }
                      aria-label={optionsLabel}
                      title={m.sidebar_options()}
                    />
                  }
                >
                  <SlidersHorizontal aria-hidden className="shrink-0" />
                  {manageStars && m.sidebar_star_manage()}
                </DialogTrigger>
              );
              const rows = keys.map((key, i) => {
                const link = personalLink(key);
                const name = (choices.get(key) ?? link)?.title ?? m.library_subject_unavailable();
                const remove = favorite ? m.sidebar_unstar() : m.library_remove();
                return (
                  <div
                    role="group"
                    aria-label={name}
                    className="flex min-w-0 items-center"
                    key={key}
                    tabIndex={-1}
                    ref={(node) => restoreFocus(`${section.id}/${key}`, node)}
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {name}
                      {link && (
                        <span dir="ltr" className="block text-xs text-muted-foreground">
                          {link.path}
                        </span>
                      )}
                    </span>
                    <Reorder
                      name={name}
                      index={i}
                      length={keys.length}
                      onMove={(to) => {
                        if (to === 0 || to === keys.length - 1) focusAfterChange.current = `${section.id}/${key}`;
                        setKeys(move(keys, i, to));
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={remove + ' · ' + name}
                      title={remove}
                      onClick={() => {
                        const next = keys[i + 1] ?? keys[i - 1];
                        focusAfterChange.current = next ? `${section.id}/${next}` : section.id;
                        setKeys(keys.filter((k) => k !== key));
                      }}
                    >
                      {favorite ? <StarOff aria-hidden /> : <X aria-hidden />}
                    </Button>
                  </div>
                );
              });
              return (
                <Dialog
                  key={section.id}
                  open={expanded === section.id}
                  onOpenChange={(next) => setExpanded(next ? section.id : undefined)}
                >
                  <div
                    role="group"
                    aria-label={title}
                    className="focus-within:bg-muted/20"
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('application/x-rezics-section')) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('application/x-rezics-section');
                      if (id) {
                        e.preventDefault();
                        reorder(
                          draft.sections.findIndex((s) => s.id === id),
                          index,
                        );
                      }
                    }}
                  >
                    <div className="flex min-h-11 items-center gap-1">
                      <span
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData('application/x-rezics-section', section.id)}
                        className="hidden sm:block cursor-grab p-1 text-muted-foreground"
                      >
                        <GripVertical aria-hidden className="size-4" />
                      </span>
                      <label className="flex min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere">
                        <Checkbox
                          ref={(node) => restoreFocus(section.id, node)}
                          aria-describedby={favorite ? starHelp : undefined}
                          checked={section.visible}
                          disabled={feed && atCapacity(feed)}
                          title={feed && atCapacity(feed) ? m.feeds_limit() : undefined}
                          onCheckedChange={(visible) => (feed ? changePin(feed) : patch(section, { visible }))}
                        />
                        {title}
                      </label>
                      <Reorder
                        name={title}
                        index={index}
                        length={draft.sections.length}
                        onMove={(to) => reorder(index, to)}
                      />
                      {!manageStars && optionsButton}
                    </div>
                    {favorite && (
                      <p id={starHelp} className="flex items-start gap-2 pb-2 text-sm text-muted-foreground">
                        <Star className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {m.sidebar_star_help()}
                      </p>
                    )}
                    {manageStars && optionsButton}
                    <DialogContent className="grid-cols-[minmax(0,1fr)] gap-3 sm:max-w-xl">
                      <DialogTitle>{optionsLabel}</DialogTitle>
                      {favorite && rows}
                      {custom && (
                        <Input
                          aria-label={m.sidebar_section_name()}
                          value={title}
                          maxLength={80}
                          onChange={(e) => patch(section, { title: e.target.value })}
                        />
                      )}
                      <label className="flex items-center gap-2">
                        <Checkbox
                          checked={section.collapsed}
                          onCheckedChange={(collapsed) => patch(section, { collapsed })}
                        />
                        {m.sidebar_collapsed()}
                      </label>
                      <label className="flex flex-wrap items-center justify-between gap-2">
                        {m.sidebar_show()}
                        <ChoiceField
                          aria-label={m.sidebar_show()}
                          disabled={busy}
                          className="w-fit"
                          value={String(section.limit)}
                          onValueChange={(value) => patch(section, { limit: Number(value) })}
                          items={[
                            ...(kind ? [{ value: '0', label: m.sidebar_selected() }] : []),
                            ...['3', '6', '12'].map((value) => ({ value, label: value })),
                          ]}
                        />
                      </label>
                      {(kind === 'zone' || kind === 'realm') && (
                        <ChoiceField
                          label={m.sidebar_browse_zone()}
                          disabled={busy}
                          value={draft.directories[kind] ?? ''}
                          onValueChange={(value) => {
                            const directories = { ...draft.directories };
                            if (value) directories[kind] = value;
                            else delete directories[kind];
                            setDraft({ ...draft, directories });
                          }}
                          items={[
                            { value: '', label: m.sidebar_default_directory() },
                            ...(draft.directories[kind] && !zones.some((z) => z.id === draft.directories[kind])
                              ? [{ value: draft.directories[kind], label: m.library_subject_unavailable() }]
                              : []),
                            ...zones.map((z) => ({ value: z.id, label: z.title })),
                          ]}
                        />
                      )}
                      {section.id === 'recent' && <p className="text-muted-foreground">{m.sidebar_recent_hint()}</p>}
                      {!favorite && rows}
                      {(kind || custom) && (
                        <Menu
                          title={m.sidebar_add()}
                          trigger={
                            <Button type="button" variant="outline" disabled={busy || !available.length}>
                              <Plus aria-hidden />
                              {m.sidebar_add()}
                            </Button>
                          }
                          entries={available.map((item) => ({
                            type: 'item',
                            label: item.title,
                            onSelect: () => {
                              const key = itemKey(item);
                              if (available.length === 1) focusAfterChange.current = `${section.id}/${key}`;
                              setDraft({
                                ...draft,
                                hidden: draft.hidden.filter((k) => k !== key),
                                sections: draft.sections.map((s) =>
                                  s === section ? { ...s, items: [...keys, key] } : s,
                                ),
                              });
                            },
                          }))}
                        />
                      )}
                      {custom && <NewLink pathname={pathname} add={(key) => setKeys([...new Set([...keys, key])])} />}
                      {kind && items.some((item) => item.kind === kind) && (
                        <p className="font-medium">{m.sidebar_show_here()}</p>
                      )}
                      {kind &&
                        items
                          .filter((item) => item.kind === kind)
                          .map((item) => (
                            <label className="flex min-h-9 items-center gap-2 wrap-anywhere" key={itemKey(item)}>
                              <Checkbox
                                checked={!draft.hidden.includes(itemKey(item))}
                                onCheckedChange={() =>
                                  setDraft({ ...draft, hidden: toggleKey(draft.hidden, itemKey(item)) })
                                }
                              />
                              {item.title}
                            </label>
                          ))}
                      {custom && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="justify-self-start h-auto max-w-full whitespace-normal text-destructive wrap-anywhere"
                          onClick={() => {
                            setExpanded(undefined);
                            setDraft({ ...draft, sections: draft.sections.filter((s) => s !== section) });
                          }}
                        >
                          <X aria-hidden />
                          {m.library_remove()} · {title}
                        </Button>
                      )}
                    </DialogContent>
                  </div>
                </Dialog>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t py-4">
            <Input
              className="flex-1 basis-36"
              maxLength={80}
              aria-label={m.sidebar_section_name()}
              placeholder={m.sidebar_section_name()}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!name.trim() || draft.sections.filter((s) => !s.id.startsWith('feed:')).length >= 32}
              onClick={() => {
                const id = 'custom:' + crypto.randomUUID();
                setExpanded(id);
                setDraft({
                  ...draft,
                  sections: [
                    ...draft.sections,
                    {
                      id,
                      title: name.trim(),
                      visible: true,
                      collapsed: false,
                      limit: 6,
                      items: [],
                    },
                  ],
                });
                setName('');
              }}
            >
              <Plus aria-hidden />
              {m.sidebar_new()}
            </Button>
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {reset && !changed && !error && (
            <p role="status" className="w-full text-muted-foreground">
              {m.sidebar_reset_hint()}
            </p>
          )}
          {(error || changed) && (
            <p role="alert" className="w-full text-destructive">
              {changed ? m.sidebar_conflict() : m.sidebar_save_error()}
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            className="me-auto"
            disabled={changed || busy}
            onClick={() => {
              setReset(true);
              setError(false);
              setExpanded(undefined);
              setDraft({
                ...settings,
                ...defaultSidebar,
                sections: arrangeSources(defaultSidebar.sections, sidebarFeeds(settings)),
              });
            }}
          >
            {m.editor_preferences_reset()}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
            {m.action_cancel()}
          </Button>
          <Button
            type="button"
            disabled={busy || changed || draft.sections.some((s) => s.id.startsWith('custom:') && !s.title?.trim())}
            onClick={async () => {
              if (await save(draft, 'inline')) setOpen(false);
              else setError(true);
            }}
          >
            {m.library_subject_save()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
