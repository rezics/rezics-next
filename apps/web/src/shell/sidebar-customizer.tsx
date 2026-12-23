import { useContext, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { ArrowDown, ArrowUp, GripVertical, Plus, Settings2, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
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

function Reorder({ index, length, onMove }: { index: number; length: number; onMove: (to: number) => void }) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_preferences_move_up()}
        disabled={!index}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_preferences_move_down()}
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
    <div className="grid gap-2 rounded-xl border p-3">
      <label className="grid gap-1">
        {m.sidebar_link_name()}
        <Input maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="grid gap-1">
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

export function SidebarCustomizer({ items, pathname }: { items: ShellCommunity[]; pathname: string }) {
  const { settings, busy, save } = useContext(SidebarContext);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [name, setName] = useState('');
  const [expanded, setExpanded] = useState<string>();
  const [error, setError] = useState(false);
  const [original, setOriginal] = useState('');
  const changed = open && original !== JSON.stringify(settings);
  if (!save) return null;
  const patch = (section: SidebarSection, change: Partial<SidebarSection>) =>
    setDraft({ ...draft, sections: draft.sections.map((s) => (s === section ? { ...section, ...change } : s)) });
  const reorder = (from: number, to: number) => setDraft({ ...draft, sections: move(draft.sections, from, to) });
  const choices = new Map(items.map((item) => [itemKey(item), item]));
  const zones = items.filter((item) => item.kind === 'zone');
  const label = (key: string) => (choices.get(key) ?? personalLink(key))?.title ?? m.library_subject_unavailable();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setOriginal(JSON.stringify(settings));
          setDraft(settings);
          setExpanded(undefined);
          setError(false);
          setName('');
        }
        setOpen(next);
      }}
    >
      <DialogTrigger className={`${shellNavigationLinkClass} w-full text-muted-foreground`}>
        <Settings2 aria-hidden className="size-4" />
        {m.sidebar_customize()}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 sm:max-w-xl">
        <DialogTitle>{m.sidebar_customize()}</DialogTitle>
        <div className="min-w-0 overflow-y-auto overscroll-contain px-1">
          <div className="divide-y">
            {draft.sections.map((section, index) => {
              const title = sectionTitle(section);
              const kind = subscription(section.id);
              const custom = section.id.startsWith('custom:');
              const favorite = section.id === 'favorites';
              const keys = favorite ? draft.favorites : section.items;
              const setKeys = (items: string[]) =>
                favorite ? setDraft({ ...draft, favorites: items }) : patch(section, { items });
              return (
                <div
                  key={section.id}
                  role="group"
                  aria-label={title}
                  className="py-1"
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
                      className="cursor-grab p-1 text-muted-foreground"
                    >
                      <GripVertical aria-hidden className="size-4" />
                    </span>
                    <label className="flex min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere">
                      <input
                        type="checkbox"
                        className="size-4 shrink-0 accent-primary"
                        checked={section.visible}
                        onChange={(e) => patch(section, { visible: e.target.checked })}
                      />
                      {title}
                    </label>
                    <Reorder index={index} length={draft.sections.length} onMove={(to) => reorder(index, to)} />
                    {custom && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={m.library_remove()}
                        onClick={() => setDraft({ ...draft, sections: draft.sections.filter((s) => s !== section) })}
                      >
                        <X aria-hidden />
                      </Button>
                    )}
                  </div>
                  <details
                    className="ms-7 pb-1 text-sm"
                    open={expanded === section.id}
                    onToggle={(e) => {
                      const next = e.currentTarget.open;
                      if (next !== (expanded === section.id)) setExpanded(next ? section.id : undefined);
                    }}
                  >
                    <summary className="cursor-pointer py-1 text-muted-foreground">{m.sidebar_options()}</summary>
                    <div className="grid min-w-0 gap-3 py-3">
                      {custom && (
                        <Input
                          aria-label={m.sidebar_section_name()}
                          value={title}
                          maxLength={80}
                          onChange={(e) => patch(section, { title: e.target.value })}
                        />
                      )}
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={section.collapsed}
                          onChange={(e) => patch(section, { collapsed: e.target.checked })}
                        />
                        {m.sidebar_collapsed()}
                      </label>
                      <label className="flex items-center justify-between gap-2">
                        {m.sidebar_show()}
                        <NativeSelect
                          value={section.limit}
                          onChange={(e) => patch(section, { limit: Number(e.target.value) })}
                        >
                          {kind && <option value={0}>{m.sidebar_selected()}</option>}
                          {[3, 6, 12].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </NativeSelect>
                      </label>
                      {(kind === 'zone' || kind === 'realm') && (
                        <label className="grid gap-1">
                          {m.sidebar_browse_zone()}
                          <NativeSelect
                            className="w-full"
                            value={draft.directories[kind] ?? ''}
                            onChange={(e) => {
                              const directories = { ...draft.directories };
                              if (e.target.value) directories[kind] = e.target.value;
                              else delete directories[kind];
                              setDraft({ ...draft, directories });
                            }}
                          >
                            <option value="">{m.sidebar_default_directory()}</option>
                            {draft.directories[kind] && !zones.some((z) => z.id === draft.directories[kind]) && (
                              <option value={draft.directories[kind]}>{m.library_subject_unavailable()}</option>
                            )}
                            {zones.map((z) => (
                              <option key={z.id} value={z.id}>
                                {z.title}
                              </option>
                            ))}
                          </NativeSelect>
                        </label>
                      )}
                      {section.id === 'recent' && <p className="text-muted-foreground">{m.sidebar_recent_hint()}</p>}
                      {keys.map((key, i) => (
                        <div role="group" aria-label={label(key)} className="flex min-w-0 items-center" key={key}>
                          <span className="min-w-0 flex-1 truncate">{label(key)}</span>
                          <Reorder index={i} length={keys.length} onMove={(to) => setKeys(move(keys, i, to))} />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={m.library_remove()}
                            onClick={() => setKeys(keys.filter((k) => k !== key))}
                          >
                            <X aria-hidden />
                          </Button>
                        </div>
                      ))}
                      {(kind || custom) && (
                        <NativeSelect
                          className="w-full"
                          aria-label={m.sidebar_add()}
                          value=""
                          onChange={(e) => {
                            const key = e.target.value;
                            if (key)
                              setDraft({
                                ...draft,
                                hidden: draft.hidden.filter((k) => k !== key),
                                sections: draft.sections.map((s) =>
                                  s === section ? { ...s, items: [...keys, key] } : s,
                                ),
                              });
                          }}
                        >
                          <option value="">{m.sidebar_add()}</option>
                          {items
                            .filter((item) => (custom || item.kind === kind) && !keys.includes(itemKey(item)))
                            .map((item) => (
                              <option key={itemKey(item)} value={itemKey(item)}>
                                {item.title}
                              </option>
                            ))}
                        </NativeSelect>
                      )}
                      {custom && <NewLink pathname={pathname} add={(key) => setKeys([...new Set([...keys, key])])} />}
                      {kind &&
                        items
                          .filter((item) => item.kind === kind)
                          .map((item) => (
                            <label className="flex items-center gap-2 wrap-anywhere" key={itemKey(item)}>
                              <input
                                type="checkbox"
                                checked={!draft.hidden.includes(itemKey(item))}
                                onChange={() => setDraft({ ...draft, hidden: toggleKey(draft.hidden, itemKey(item)) })}
                              />
                              {item.title}
                            </label>
                          ))}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 border-t py-4">
            <Input
              maxLength={80}
              aria-label={m.sidebar_section_name()}
              placeholder={m.sidebar_section_name()}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!name.trim() || draft.sections.length >= 32}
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
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {(error || changed) && (
            <p role="alert" className="w-full text-destructive">
              {m.sidebar_save_error()}
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            className="me-auto"
            onClick={() => setDraft(settings.feeds ? { ...defaultSidebar, feeds: settings.feeds } : defaultSidebar)}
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
              if (await save(draft)) setOpen(false);
              else setError(true);
            }}
          >
            {m.favorites_save()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
