import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDown, ArrowUp, LockKeyhole, Pin, Plus, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { AccountSync, syncChanged } from '../account-sync';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { directoryCopy } from './copy';
import { shortcutCopy } from './shortcut-copy';
import ShortcutLinks from './shortcut-links';
import { shortcutLimit, type useProductShortcuts, writeShortcuts } from './shortcut-store';
import { useShortcutAdapter } from './shortcut-sync';
import { resolveShortcuts, shortcutNeedsSignIn, shortcutTargets } from './shortcut-targets';
import { taskHint, type DirectoryTask } from './tasks';

type Store = ReturnType<typeof useProductShortcuts>;

type EditorProps = { locale: Locale; store: Store; initialQuery: string };

function ShortcutLabel({
  item,
  locale,
  guest,
  details,
}: {
  item: DirectoryTask;
  locale: Locale;
  guest: boolean;
  details?: boolean;
}) {
  const hint = details && taskHint(item);
  return (
    <span className="min-w-0 flex-1 text-sm wrap-anywhere">
      <span className="font-medium">{item.label}</span>
      {guest && shortcutNeedsSignIn(item) && (
        <span className="ms-1.5 inline-flex items-center gap-1 align-middle text-xs text-muted-foreground">
          <LockKeyhole className="size-3.5" aria-hidden />
          <span className={details ? undefined : 'sr-only'}>{directoryCopy[locale].signIn}</span>
        </span>
      )}
      {hint && <span className="block text-xs/5 text-muted-foreground">{hint}</span>}
    </span>
  );
}

function EditShortcuts({ locale, store, initialQuery, close }: EditorProps & { close: () => void }) {
  const [original] = useState(store.raw);
  const [selected, setSelected] = useState(() => resolveShortcuts(locale, store.selection));
  const [query, setQuery] = useState(initialQuery);
  const [unavailable] = useState(store.invalid || selected.length !== store.selection.length);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const search = useRef<HTMLInputElement>(null);
  const copy = shortcutCopy[locale];
  const saveButton = useRef<HTMLButtonElement>(null);
  const matches = shortcutTargets(locale, query.trim());
  const available = matches.filter((item) => !selected.some(({ address }) => address === item.address));
  const full = selected.length === shortcutLimit;
  const previousCount = useRef(selected.length);
  useLayoutEffect(() => {
    if (previousCount.current === selected.length) return;
    previousCount.current = selected.length;
    // The Add or Remove button disappeared. A full menu replaces the search field, too.
    (full ? saveButton : search).current?.focus();
  }, [selected.length, full]);

  function move(index: number, by: number) {
    const next = [...selected];
    const [current] = next.splice(index, 1);
    if (!current) return;
    next.splice(index + by, 0, current);
    setSelected(next);
  }

  const warning = store.raw === undefined ? copy.blocked : original !== store.raw ? copy.changed : error;

  async function save() {
    if (pending.current || original === undefined) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    try {
      const saved = await writeShortcuts(
        store.member,
        selected.map(({ address }) => address),
        (raw) => raw === original,
        controller.signal,
      );
      if (!saved) {
        setError(copy.changed);
        return;
      }
      if (store.owner) syncChanged(store.owner, 'shortcuts');
      close();
    } catch {
      if (!controller.signal.aborted) setError(copy.blocked);
    } finally {
      pending.current = null;
      setSaving(false);
    }
  }

  return (
    <div className="flex max-h-[max(23rem,min(60dvh,36rem))] min-w-0 flex-col gap-3 pt-1">
      <ol className="grid min-w-0 shrink-0 gap-0.5 empty:hidden">
        {selected.map((item, index) => (
          <li key={item.address} className="flex min-w-0 items-center gap-1">
            <item.Icon aria-hidden className="me-1 size-4 shrink-0 text-muted-foreground" />
            <ShortcutLabel item={item} locale={locale} guest={store.guest} />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={m.editor_preferences_move_up() + ' · ' + item.label}
              focusableWhenDisabled
              disabled={saving || index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={m.editor_preferences_move_down() + ' · ' + item.label}
              focusableWhenDisabled
              disabled={saving || index === selected.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              disabled={saving}
              aria-label={m.library_remove() + ' · ' + item.label}
              onClick={() => setSelected(selected.filter((other) => other.address !== item.address))}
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
            {!available.length && (
              <p role="status" className="py-2 text-sm text-muted-foreground">
                {matches.length ? copy.pinned : directoryCopy[locale].noMatch}
              </p>
            )}
            {available.map((item) => (
              <button
                type="button"
                key={item.address}
                className="flex min-h-11 min-w-0 items-center gap-3 rounded-md px-2 py-1 text-start text-sm hover:bg-muted focus-visible:-outline-offset-2"
                disabled={saving}
                onClick={() => {
                  setSelected([...selected, item]);
                  setQuery('');
                }}
              >
                <item.Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="sr-only">{m.correction_add()} · </span>
                <ShortcutLabel item={item} locale={locale} guest={store.guest} details={!!query.trim()} />
                <Plus aria-hidden className="size-4 shrink-0" />
              </button>
            ))}
          </div>
        </>
      )}
      {unavailable && !warning && (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.repair}
        </p>
      )}
      {warning && (
        <p role="alert" className="text-sm text-destructive">
          {warning}
        </p>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t pt-3">
        <span role="status" className="me-auto text-sm text-muted-foreground tabular-nums">
          {selected.length} / {shortcutLimit}
        </span>
        <Button type="button" variant="ghost" className="ui-control" onClick={close}>
          {m.editor_cancel()}
        </Button>
        <Button
          type="button"
          className="ui-control"
          ref={saveButton}
          disabled={saving || original === undefined || store.raw !== original}
          onClick={save}
        >
          {m.knowledge_memo_save()}
        </Button>
      </div>
    </div>
  );
}

export function ProductShortcuts({ locale, store, initialQuery }: EditorProps) {
  const [open, setOpen] = useState(false);
  const adapter = useShortcutAdapter(store.owner, locale);
  const opener = useRef<HTMLButtonElement>(null);
  const copy = shortcutCopy[locale];
  return (
    <div
      className={
        !initialQuery && store.selection.length ? 'flex w-full min-w-0 flex-wrap items-center gap-2' : 'contents'
      }
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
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
        {adapter && <AccountSync adapter={adapter} adjacentLabel />}
      </div>
      {!initialQuery && <ShortcutLinks locale={locale} guest={store.guest} selection={store.selection} />}
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={copy.title}
        description={store.guest ? copy.guest : copy.scope}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
      >
        {open && (
          <EditShortcuts locale={locale} store={store} initialQuery={initialQuery} close={() => setOpen(false)} />
        )}
      </ResponsiveDialog>
    </div>
  );
}
