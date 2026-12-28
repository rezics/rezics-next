import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AccountSync, useSyncEnabled } from '../../account-sync';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { QueueOwner } from './chapter-queue';
import { type ReadingPick, samePick } from './reading-order';
import {
  deviceOrders,
  keepChapters,
  orderNameKey,
  orderNameLimit,
  readingOrderSync,
  reopen,
  savedOrderLimit,
  type SavedOrder,
  type SavedOrders,
} from './reading-order-device';
import { deviceOrderCopy } from './reading-order-device-copy';
import { syncedReadingCopy } from './reading-sync-copy';

const control = {
  type: 'button',
  size: 'sm',
  variant: 'outline',
  className: 'ui-control-sm h-auto max-w-full whitespace-normal wrap-anywhere',
} as const;
type Edit = { kind: 'open' | 'rename' | 'remove' | 'replace'; row: SavedOrder };
type Status = 'storage' | 'conflict' | 'unavailable' | 'saved' | 'deleted';

export function ReadingOrderSaves({
  owner,
  locale,
  close,
  open,
  recheck,
  finalFocus,
}: {
  owner: QueueOwner;
  locale: Locale;
  close: () => void;
  open: (items: ReadingPick[], name: string) => void;
  recheck: () => void;
  finalFocus: () => HTMLElement | false;
}) {
  const { items, mode } = owner.order;
  const adapter = useMemo(
    () => readingOrderSync(owner.viewer, locale, mode === 'review' ? items : undefined),
    [owner.viewer, locale, mode, items],
  );
  const enabled = useSyncEnabled(owner.viewer, 'reading-orders');
  const copy = enabled ? { ...deviceOrderCopy[locale], ...syncedReadingCopy[locale] } : deviceOrderCopy[locale];
  const options = { locale };
  const request = useRef<AbortController | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState<SavedOrders>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>();
  const [edit, setEdit] = useState<Edit>();
  const [name, setName] = useState('');
  const [rename, setRename] = useState('');
  const [revision, changed] = useReducer((n: number) => n + 1, 0);
  const seen = useRef(0);
  const incoming = revision !== seen.current;
  const keeping = mode === 'review' && !!items.length;
  const label = (edit?.kind === 'rename' ? rename : name).trim();
  const duplicate = saved?.rows.some(
    (row) => (edit?.kind !== 'rename' || edit.row.id !== row.id) && orderNameKey(label) === orderNameKey(row.name),
  );
  const unavailable = status === 'storage' || status === 'conflict';
  const full = saved && saved.rows.length >= savedOrderLimit;
  const peers = identityPeers(
    saved?.rows ?? [],
    (row) => row.id,
    (row) => [row.name],
  );
  function displayName(row: SavedOrder) {
    const same = peers.get(row.id);
    return same ? row.name + ' · ' + shortenIdentifier(row.id, same) : row.name;
  }

  function focus() {
    const node = root.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'start' });
  }
  useLayoutEffect(() => {
    const field = root.current?.querySelector('input');
    if (edit?.kind === 'rename' && field) field.focus();
    else focus();
  }, [edit]);

  function begin(value?: Edit) {
    setStatus(undefined);
    setEdit(value);
    setRename(value?.kind === 'rename' ? value.row.name : '');
  }
  function cancelEdit() {
    begin();
    if (unavailable) changed();
  }
  async function run(action: 'reload' | 'save' | Edit['kind'], row?: SavedOrder) {
    if (request.current || !owner.current() || (action !== 'reload' && (incoming || unavailable))) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const active = () => request.current === controller && !signal.aborted && owner.current();
    setBusy(true);
    setStatus(undefined);
    try {
      let next: SavedOrders | undefined;
      if (action !== 'reload' && action !== 'open') {
        if (!saved) return;
        if (action === 'remove' && row) next = { ...saved, rows: saved.rows.filter((item) => item !== row) };
        if (action === 'rename' && row && label && !duplicate)
          next = { ...saved, rows: saved.rows.map((item) => (item === row ? { ...row, name: label } : item)) };
        if (action === 'replace' || action === 'save') {
          if (!keeping || (action === 'save' && (!label || duplicate || full))) return;
          const chapters = await keepChapters(items, owner.viewer, locale, signal, active);
          if (!active()) return;
          if (!chapters) {
            recheck();
            setStatus('unavailable');
            return;
          }
          next = {
            ...saved,
            rows: [
              { id: row?.id ?? crypto.randomUUID(), name: row?.name ?? label, chapters },
              ...saved.rows.filter((item) => item !== row),
            ],
          };
        }
        if (!next) return;
      }
      const result = await deviceOrders(owner.viewer, signal, active, next);
      if (!active()) return;
      if (result.state !== 'ready' || (action === 'open' && result.saved.version !== saved?.version)) {
        setStatus(result.state === 'unavailable' ? 'storage' : 'conflict');
        return;
      }
      if (action === 'open' && row) {
        request.current = null;
        open(reopen(row), displayName(row));
        return;
      }
      setSaved(result.saved);
      if (action === 'reload' && edit) {
        const latest = result.saved.rows.find((row) => row.id === edit.row.id);
        if (
          !latest ||
          latest.name !== edit.row.name ||
          JSON.stringify(latest.chapters) !== JSON.stringify(edit.row.chapters)
        ) {
          setStatus('conflict');
        } else {
          setEdit({ ...edit, row: latest });
        }
        return;
      }
      begin();
      if (action === 'save') setName('');
      if (next) setStatus(action === 'remove' ? 'deleted' : 'saved');
    } finally {
      if (active()) {
        request.current = null;
        setBusy(false);
        if (action !== 'reload') focus();
      }
    }
  }
  useLayoutEffect(() => {
    void run('reload');
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    // A remote change must not dismiss an unfinished rename or silently change a removal target.
    if (!incoming || busy) return;
    seen.current = revision;
    void run('reload');
  }, [revision, incoming, busy]);

  const actions = {
    open: copy.open,
    rename: m.library_label_rename({}, options),
    remove: m.library_remove({}, options),
    replace: copy.replace,
  };
  const field = (
    <label className="grid min-w-0 flex-[1_1_9rem] gap-1 font-medium">
      {copy.name}
      <Input
        autoComplete="off"
        dir="auto"
        maxLength={orderNameLimit}
        value={edit ? rename : name}
        aria-invalid={!!duplicate}
        className="bg-background"
        onChange={(event) => {
          (edit ? setRename : setName)(event.target.value);
          if (!unavailable) setStatus(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (label && !duplicate) void run(edit ? 'rename' : 'save', edit?.row);
          }
        }}
      />
      {duplicate && <span role="alert">{copy.duplicate}</span>}
    </label>
  );
  const contents = (
    <div ref={root} tabIndex={-1} className="min-w-0 space-y-2 wrap-anywhere focus-visible:outline-ring">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DialogTitle className="font-semibold">
          {copy.list}
          {saved && (
            <>
              {' '}
              · {saved.rows.length}/{savedOrderLimit}
            </>
          )}
        </DialogTitle>
        <Button {...control} variant="ghost" disabled={busy} onClick={close}>
          {m.library_destination_close({}, options)}
        </Button>
      </div>
      <p className="text-muted-foreground">{copy.scope}</p>
      <AccountSync key={owner.viewer} adapter={adapter} onApplied={changed} />
      {busy && <p role="status">{m.gaprelease_checking({}, options)}</p>}
      {status && (
        <p role="status" className="font-medium">
          {copy[status]}
        </p>
      )}
      {unavailable && !edit ? (
        <Button {...control} disabled={busy} onClick={() => void run('reload')}>
          {m.library_progress_index_refresh({}, options)}
        </Button>
      ) : (
        saved && (
          <fieldset disabled={busy} className="min-w-0 space-y-2">
            {edit ? (
              <>
                <p className="font-semibold">
                  <bdi>{displayName(edit.row)}</bdi> · {copy.chapters} {edit.row.chapters.length}
                  {edit.kind === 'replace' && <> → {items.length}</>}
                </p>
                {edit.kind === 'rename' ? (
                  field
                ) : (
                  <p>{edit.kind === 'open' ? copy.switch : edit.kind === 'remove' ? copy.remove : copy.overwrite}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    {...control}
                    variant={edit.kind === 'remove' ? 'destructive' : 'default'}
                    disabled={
                      incoming ||
                      unavailable ||
                      (edit.kind === 'rename' && (!label || duplicate || edit.row.name === label))
                    }
                    onClick={() => void run(edit.kind, edit.row)}
                  >
                    {actions[edit.kind]}
                  </Button>
                  <Button {...control} variant="ghost" onClick={cancelEdit}>
                    {m.action_cancel({}, options)}
                  </Button>
                </div>
              </>
            ) : (
              <>
                {keeping && !full && (
                  <div className="flex flex-wrap items-end gap-2">
                    {field}
                    <Button
                      {...control}
                      variant="default"
                      disabled={!label || duplicate}
                      onClick={() => void run('save')}
                    >
                      {copy.save}
                    </Button>
                  </div>
                )}
                {!keeping && !saved.rows.length && <p>{copy.empty}</p>}
                {!!saved.rows.length && (
                  <ul className="divide-y">
                    {saved.rows.map((row) => {
                      const same =
                        row.chapters.length === items.length &&
                        reopen(row).every((entry, index) => samePick(entry, items[index]!));
                      return (
                        <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                          <div className="min-w-0">
                            <bdi className="font-medium">{displayName(row)}</bdi>
                            <span className="text-muted-foreground">
                              {' '}
                              · {copy.chapters} {row.chapters.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(['open', 'rename', 'replace', 'remove'] as const).map((kind) =>
                              kind === 'replace' && (!keeping || same) ? null : (
                                <Button
                                  {...control}
                                  key={kind}
                                  variant={kind === 'open' ? 'outline' : 'ghost'}
                                  onClick={() =>
                                    kind === 'open' && (!items.length || same)
                                      ? void run('open', row)
                                      : begin({ kind, row })
                                  }
                                >
                                  {actions[kind]}
                                  <span className="sr-only"> · {displayName(row)}</span>
                                </Button>
                              ),
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </fieldset>
        )
      )}
    </div>
  );
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (next || busy) return;
        if (edit) cancelEdit();
        else close();
      }}
    >
      <DialogContent
        initialFocus={root}
        finalFocus={finalFocus}
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto sm:max-w-xl"
      >
        {contents}
      </DialogContent>
    </Dialog>
  );
}
