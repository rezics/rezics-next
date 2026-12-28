import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { QueueOwner } from './chapter-queue';
import { type ReadingPick, samePick } from './reading-order';
import {
  deviceOrders,
  keepChapters,
  orderNameKey,
  orderNameLimit,
  reopen,
  savedOrderLimit,
  type SavedOrder,
  type SavedOrders,
} from './reading-order-device';
import { deviceOrderCopy } from './reading-order-device-copy';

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
}: {
  owner: QueueOwner;
  locale: Locale;
  close: () => void;
  open: (items: ReadingPick[], name: string) => void;
  recheck: () => void;
}) {
  const copy = deviceOrderCopy[locale];
  const options = { locale };
  const request = useRef<AbortController | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState<SavedOrders>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>();
  const [edit, setEdit] = useState<Edit>();
  const [name, setName] = useState('');
  const [rename, setRename] = useState('');
  const { items, mode } = owner.order;
  const keeping = mode === 'review' && !!items.length;
  const label = (edit?.kind === 'rename' ? rename : name).trim();
  const duplicate = saved?.rows.some(
    (row) => (edit?.kind !== 'rename' || edit.row !== row) && orderNameKey(label) === orderNameKey(row.name),
  );
  const unavailable = status === 'storage' || status === 'conflict';
  const full = saved && saved.rows.length >= savedOrderLimit;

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
  async function run(action: 'reload' | 'save' | Edit['kind'], row?: SavedOrder) {
    if (request.current || !owner.current()) return;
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
            rows: [{ name: row?.name ?? label, chapters }, ...saved.rows.filter((item) => item !== row)],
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
        open(reopen(row), row.name);
        return;
      }
      setSaved(result.saved);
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
          setStatus(undefined);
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
  return (
    <div
      ref={root}
      tabIndex={-1}
      className="basis-full scroll-my-28 space-y-2 border-y py-2 focus-visible:outline-ring"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) {
          event.preventDefault();
          if (edit && !unavailable) begin();
          else close();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {copy.list}
          {saved && (
            <>
              {' '}
              · {saved.rows.length}/{savedOrderLimit}
            </>
          )}
        </h3>
        <Button {...control} variant="ghost" disabled={busy} onClick={close}>
          {m.library_destination_close({}, options)}
        </Button>
      </div>
      <p className="text-muted-foreground">{copy.scope}</p>
      {busy && <p role="status">{m.gaprelease_checking({}, options)}</p>}
      {status && (
        <p role="status" className="font-medium">
          {copy[status]}
        </p>
      )}
      {unavailable ? (
        <Button {...control} disabled={busy} onClick={() => void run('reload')}>
          {m.library_progress_index_refresh({}, options)}
        </Button>
      ) : (
        saved && (
          <fieldset disabled={busy} className="min-w-0 space-y-2">
            {edit ? (
              <>
                <p className="font-semibold">
                  <bdi>{edit.row.name}</bdi> · {copy.chapters} {edit.row.chapters.length}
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
                    disabled={edit.kind === 'rename' && (!label || duplicate || edit.row.name === label)}
                    onClick={() => void run(edit.kind, edit.row)}
                  >
                    {actions[edit.kind]}
                  </Button>
                  <Button {...control} variant="ghost" onClick={() => begin()}>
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
                        <li key={row.name} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                          <div className="min-w-0">
                            <bdi className="font-medium">{row.name}</bdi>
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
                                  <span className="sr-only"> · {row.name}</span>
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
}
