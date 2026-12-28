import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDown, ArrowUp, Pin, Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { directoryCopy } from './copy';
import { directoryMatcher } from './find';
import { shortcutCopy } from './shortcut-copy';
import ShortcutLinks, { resolveShortcuts, shortcutTargets } from './shortcut-links';
import { shortcutLimit, useProductShortcuts } from './shortcut-store';

type Store = ReturnType<typeof useProductShortcuts>;

function EditShortcuts({ locale, store, close }: { locale: Locale; store: Store; close: () => void }) {
  const [original] = useState(store.raw);
  const [selected, setSelected] = useState(() => resolveShortcuts(locale, store.selection));
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const copy = shortcutCopy[locale];
  const available = shortcutTargets(locale, directoryMatcher(query.trim())).filter(
    (item) => !selected.some(({ address }) => address === item.address),
  );
  const full = selected.length === shortcutLimit;

  function move(index: number, by: number) {
    const next = [...selected];
    const [current] = next.splice(index, 1);
    if (!current) return;
    next.splice(index + by, 0, current);
    setSelected(next);
  }

  function save() {
    const result = store.save(
      selected.map(({ address }) => address),
      original,
    );
    if (result === 'saved') close();
    else setError(copy[result]);
  }

  return (
    <div className="flex max-h-[max(23rem,min(60dvh,36rem))] min-w-0 flex-col gap-3 pt-1">
      <ol className="grid min-w-0 shrink-0 gap-0.5 empty:hidden">
        {selected.map(({ address, Icon, label }, index) => (
          <li key={address} className="flex min-w-0 items-center gap-1">
            <Icon aria-hidden className="me-1 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{label}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={m.editor_preferences_move_up() + ' · ' + label}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={m.editor_preferences_move_down() + ' · ' + label}
              disabled={index === selected.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={m.library_remove() + ' · ' + label}
              onClick={() => setSelected(selected.filter((item) => item.address !== address))}
            >
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      {full ? (
        <p className="text-sm text-muted-foreground">{copy.full}</p>
      ) : (
        <>
          <Input
            ref={search}
            type="search"
            maxLength={80}
            value={query}
            aria-label={directoryCopy[locale].find}
            placeholder={directoryCopy[locale].find}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="grid max-h-[min(38dvh,20rem)] min-h-24 min-w-0 overflow-y-auto overscroll-contain">
            {!available.length && <p className="py-2 text-sm text-muted-foreground">{directoryCopy[locale].noMatch}</p>}
            {available.map((item) => (
              <button
                type="button"
                key={item.address}
                className="flex min-h-11 min-w-0 items-center gap-3 rounded-md px-2 py-1 text-start text-sm hover:bg-muted focus-visible:-outline-offset-2"
                aria-label={m.correction_add() + ' · ' + item.label}
                onClick={() => {
                  setSelected([...selected, item]);
                  setQuery('');
                  if (query) search.current?.focus();
                }}
              >
                <item.Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
                <Plus aria-hidden className="size-4 shrink-0" />
              </button>
            ))}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t pt-3">
        <span role="status" className="me-auto text-sm text-muted-foreground tabular-nums">
          {selected.length} / {shortcutLimit}
        </span>
        <Button type="button" variant="ghost" className="ui-control" onClick={close}>
          {m.editor_cancel()}
        </Button>
        <Button type="button" className="ui-control" onClick={save}>
          {m.knowledge_memo_save()}
        </Button>
      </div>
    </div>
  );
}

function Shortcuts({ locale, store }: { locale: Locale; store: Store }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const copy = shortcutCopy[locale];
  return (
    <div className={store.selection.length ? 'flex w-full min-w-0 flex-wrap items-center gap-2' : 'contents'}>
      <Button
        ref={opener}
        type="button"
        variant="ghost"
        className="ui-control gap-1.5 px-1.5"
        onClick={() => setOpen(true)}
      >
        <Pin aria-hidden />
        {copy.title}
      </Button>
      <ShortcutLinks locale={locale} guest={store.guest} selection={store.selection} />
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={copy.title}
        description={copy.scope}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
      >
        {open && <EditShortcuts locale={locale} store={store} close={() => setOpen(false)} />}
      </ResponsiveDialog>
    </div>
  );
}

export function ProductShortcuts({ locale }: { locale: Locale }) {
  const store = useProductShortcuts();
  return store.key ? <Shortcuts key={store.key} locale={locale} store={store} /> : null;
}
