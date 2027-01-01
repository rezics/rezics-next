import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ArchiveRestore, ChevronDown, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { createBrowserSettingsAmbient } from './adapters/ambient';
import { withManagedReadDeadline } from './managed-read-deadline';
import { useSettingsLiveness, type SettingsSessionOwner } from './settings-session-owner';
import type { Preview, TrashRequest, TrashPage, TrashRow } from './trash-actions';
import { trashKind } from './trash-kinds';

type Selection = { verb: 'restore' | 'clear' | 'return' | 'empty'; rows: TrashRow[] };
type Request = TrashRequest extends infer U
  ? U extends TrashRequest
    ? Omit<U, 'accountId' | 'viewer'>
    : never
  : never;

export function TrashPanel({
  owner,
  retainedFor,
  requested = 0,
}: {
  owner: SettingsSessionOwner;
  retainedFor?: string;
  requested?: number;
}) {
  const [open, setOpen] = useState(false);
  const staff = retainedFor !== undefined;
  const panel = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    const element = panel.current;
    if (!requested || staff || !element || !owner.isCurrent()) return;
    // Let the native toggle mount the same list as an explicit opening of the summary.
    element.open = true;
    const frame = requestAnimationFrame(() => {
      if (!element.isConnected || !element.open || !owner.isCurrent() || element.closest('[hidden], [inert]')) return;
      const summary = element.querySelector('summary');
      const focus = element.ownerDocument.activeElement;
      if (
        focus &&
        focus !== element.ownerDocument.body &&
        focus !== summary &&
        focus.id !== 'main-content' &&
        !focus.matches('a[href$="#trash"]')
      )
        return;
      summary?.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [requested, staff, owner]);
  if (!owner.subject || !owner.isCurrent()) return null;
  return (
    <NativeDisclosure
      id={staff ? undefined : 'trash'}
      ref={panel}
      label={
        <>
          {staff ? (
            <ArchiveRestore aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <Trash2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          )}
          {staff ? m.trash_retained() : m.trash_title()}
          <ChevronDown aria-hidden className="ms-auto size-4 shrink-0 group-open/disclosure:rotate-180" />
        </>
      }
      className="scroll-mt-20 border-t pt-2 [&>summary]:flex [&>summary]:min-h-11 [&>summary]:items-center [&>summary]:gap-2"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && (
        <Contents
          key={retainedFor ?? owner.subject}
          owner={owner}
          viewer={owner.subject}
          accountId={retainedFor ?? owner.subject}
          staff={staff}
          requested={requested}
          onInitialRead={() => {
            const element = panel.current;
            if (!requested || staff || !element || !element.open || !owner.isCurrent()) return;
            const summary = element.querySelector('summary');
            const bounds = element.getBoundingClientRect();
            if (
              summary === element.ownerDocument.activeElement &&
              bounds.top > 0 &&
              bounds.top < window.innerHeight &&
              bounds.bottom > window.innerHeight
            )
              element.scrollIntoView({ block: 'start' });
          }}
        />
      )}
    </NativeDisclosure>
  );
}

function Contents({
  owner,
  viewer,
  accountId,
  staff,
  requested,
  onInitialRead,
}: {
  owner: SettingsSessionOwner;
  viewer: string;
  accountId: string;
  staff: boolean;
  requested: number;
  onInitialRead: () => void;
}) {
  const current = useSettingsLiveness(owner.isCurrent);
  const [ambient] = useState(() => createBrowserSettingsAmbient());
  const [page, setPage] = useState<TrashPage>();
  const [pages, setPages] = useState(() => firstCursorPage());
  const first = pages.at(-1)?.cursor === undefined;
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview & { ticket: string }>();
  const [confirm, setConfirm] = useState<Selection>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const positioned = useRef(false);
  const visit = useRef(requested);
  useLayoutEffect(() => {
    if (positioned.current || busy || (!page && !message)) return;
    positioned.current = true;
    onInitialRead();
  }, [busy, page, message, onInitialRead]);
  const date = (value: string) =>
    new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  const pageRequest = (cursor: string | null): Request => ({ verb: staff ? 'retained' : 'list', cursor });

  async function run(action: Request | Selection, destinations?: CursorPage[]) {
    if (!current() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const alive = () => !controller.signal.aborted && current() && request.current === controller;
    setBusy(true);
    setMessage('');
    setPreview(undefined);
    let completed = 0;
    const send = async (data: Request) => {
      if (!alive()) throw new Error('Viewer changed');
      const { trashAction } = await import('./trash-actions');
      return withManagedReadDeadline(
        (signal) =>
          owner.guard((token) =>
            trashAction({
              headers: { 'X-CSRF-Token': token },
              data: { ...data, viewer, accountId },
              signal,
            }),
          ),
        controller.signal,
        ambient.timer,
      );
    };
    try {
      if (action.verb === 'preview') {
        const reply = await send(action);
        if (!alive()) return;
        if (reply.state === 'preview') setPreview({ ...reply, ticket: action.ticket });
        else setMessage(m.trash_preview_hidden());
        return;
      }
      let changed = 0;
      if ('rows' in action) {
        let rows = action.rows;
        let cursor = action.verb === 'empty' ? page?.cursor : null;
        // Follow only the confirmed snapshot. New deletions and new recoveries have new tickets.
        for (;;) {
          for (const row of rows) {
            const identity = { ticket: row.ticket, key: ambient.id() };
            const reply = await send(
              action.verb === 'return'
                ? { ...identity, verb: 'return', reason }
                : { ...identity, verb: action.verb === 'restore' ? 'restore' : 'clear' },
            );
            if (reply.state === 'ok') completed++;
            else if (reply.state === 'changed') changed++;
            else throw new Error('Refresh required');
            if (!alive()) return;
            setMessage(m.trash_count({ count: completed }));
          }
          if (!cursor) break;
          const next = await send(pageRequest(cursor));
          if (next.state !== 'page' || next.cursor === cursor) throw new Error('Invalid continuation');
          rows = next.items;
          cursor = next.cursor;
        }
        if (!alive()) return;
        setConfirm(undefined);
        setReason('');
      }
      const cursor = 'cursor' in action ? action.cursor : null;
      const result = await send(pageRequest(cursor));
      if (!alive()) return;
      if (result.state !== 'page') throw new Error('Unavailable');
      setPage(result);
      setPages(destinations ?? firstCursorPage(cursor ?? undefined));
      setSelected([]);
      setMessage(
        changed ? m.trash_partial({ count: completed }) : completed ? m.trash_count({ count: completed }) : '',
      );
    } catch {
      if (alive()) {
        if ('rows' in action || 'cursor' in action) {
          setPage(undefined);
          setSelected([]);
          setConfirm(undefined);
          setReason('');
        }
        setMessage(completed ? m.trash_partial({ count: completed }) : m.trash_failed());
      }
    } finally {
      if (alive()) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  useLayoutEffect(() => {
    void run(pageRequest(null));
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (visit.current === requested) return;
    visit.current = requested;
    // A receipt can point to a list already open on the page. Preserve any review the reader started there.
    if (requested && !staff && !busy && !preview && !confirm && !selected.length) void run(pageRequest(null));
  }, [requested]);
  useLayoutEffect(() => {
    if (confirm) dialog.current?.focus();
  }, [confirm]);
  useLayoutEffect(() => {
    if (!page || staff || !page.items.length) return;
    const remaining = Math.min(...page.items.map((item) => Date.parse(item.restoreUntil))) - ambient.now();
    const handle = ambient.timer.schedule(
      () => {
        setPreview(undefined);
        setConfirm(undefined);
        setSelected([]);
        setPage(
          (previous) =>
            previous && {
              ...previous,
              items: previous.items.filter((row) => Date.parse(row.restoreUntil) > ambient.now()),
            },
        );
      },
      Math.max(0, remaining),
    );
    return () => handle.cancel();
  }, [page, staff, ambient]);

  const picked = page?.items.filter((row) => selected.includes(row.ticket)) ?? [];
  const disabled = busy || !!confirm;
  const prompt =
    confirm?.verb === 'restore'
      ? m.trash_restore_help()
      : confirm?.verb === 'return'
        ? m.trash_return_help()
        : m.trash_clear_help();
  const label = (verb: Selection['verb']) =>
    verb === 'restore'
      ? m.trash_restore()
      : verb === 'return'
        ? m.trash_return()
        : verb === 'empty'
          ? m.trash_empty_all()
          : m.trash_clear();
  const choose = (verb: Selection['verb'], rows: TrashRow[]) => (
    <Button
      key={verb}
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || !rows.length}
      onClick={() => {
        setMessage('');
        setConfirm({ verb, rows });
      }}
    >
      {label(verb)}
    </Button>
  );
  return (
    <div className="grid min-w-0 gap-3 pb-3 text-sm" aria-busy={busy}>
      <p className="text-muted-foreground">{staff ? m.trash_staff_help() : m.trash_help()}</p>
      <div className="flex flex-wrap items-center gap-2">
        {(first || !page) && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => void run(pageRequest(null))}
          >
            {first ? m.trash_refresh() : m.trash_first()}
          </Button>
        )}
        {!staff && page?.items.length !== 0 && first && page && choose('empty', page.items)}
        {!staff && picked.length > 0 && (
          <>
            {choose('restore', picked)}
            {choose('clear', picked)}
          </>
        )}
      </div>
      {confirm && (
        <div
          className="grid min-w-0 gap-2 rounded-md border p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          tabIndex={-1}
          ref={dialog}
          role="group"
          aria-label={label(confirm.verb)}
        >
          <strong>
            {label(confirm.verb)}
            {confirm.verb !== 'empty' && ' (' + confirm.rows.length + ')'}
          </strong>
          {confirm.rows.length === 1 && confirm.verb !== 'empty' && (
            <span className="wrap-anywhere">
              {trashKind(confirm.rows[0]!.kind)} · {date(confirm.rows[0]!.deletedAt)}
            </span>
          )}
          <p>{prompt}</p>
          {staff && (
            <label className="grid gap-1">
              {m.trash_reason()}
              <textarea
                className="w-full rounded-md border bg-background p-2"
                required
                maxLength={512}
                rows={3}
                disabled={busy}
                value={reason}
                onChange={(e) => setReason(e.currentTarget.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || (staff && !reason.trim())} onClick={() => void run(confirm)}>
              {label(confirm.verb)}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setConfirm(undefined);
                setReason('');
              }}
            >
              {m.action_cancel()}
            </Button>
          </div>
        </div>
      )}
      <div role="status" className="empty:hidden">
        {message || (busy ? m.trash_loading() : '')}
      </div>
      {page && !page.items.length && !page.cursor && <p>{m.trash_empty()}</p>}
      <ul className="min-w-0 divide-y">
        {page?.items.map((row) => (
          <li key={row.ticket} className="grid min-w-0 gap-2 py-3">
            <div className="flex items-start gap-3">
              {!staff && (
                <Checkbox
                  className="mt-1"
                  disabled={disabled}
                  aria-label={trashKind(row.kind) + ' ' + date(row.deletedAt)}
                  checked={selected.includes(row.ticket)}
                  onCheckedChange={(checked) =>
                    setSelected((ids) => (checked ? [...ids, row.ticket] : ids.filter((id) => id !== row.ticket)))
                  }
                />
              )}
              <div className="grid min-w-0 gap-1">
                <span className="font-medium wrap-anywhere">{trashKind(row.kind)}</span>
                {staff && <code className="text-xs wrap-anywhere">{row.reference}</code>}
                <span className="text-xs text-muted-foreground">{m.trash_deleted({ date: date(row.deletedAt) })}</span>
                {!staff && <span className="text-xs">{m.trash_deadline({ date: date(row.restoreUntil) })}</span>}
              </div>
            </div>
            {preview?.ticket === row.ticket && (
              <div className="max-h-60 overflow-y-auto rounded-md bg-muted p-3 whitespace-pre-wrap wrap-anywhere">
                <strong dir="auto">{preview.title}</strong>
                {preview.text && <p dir="auto">{preview.text}</p>}
                {preview.public && <p className="mt-2 text-xs">{m.trash_restore_help()}</p>}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {staff ? (
                choose('return', [row])
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={disabled}
                    onClick={() =>
                      preview?.ticket === row.ticket
                        ? setPreview(undefined)
                        : void run({ verb: 'preview', ticket: row.ticket })
                    }
                  >
                    {preview?.ticket === row.ticket ? m.trash_hide() : m.trash_preview()}
                  </Button>
                  {choose('restore', [row])}
                  {choose('clear', [row])}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {page && (
        <VisitedPageNavigation
          {...cursorPageNavigation(
            pages,
            page.cursor,
            (target) => void run(pageRequest(target.at(-1)?.cursor ?? null), target),
          )}
          section={staff ? m.trash_retained() : m.trash_title()}
          busy={disabled}
        />
      )}
    </div>
  );
}
