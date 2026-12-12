import { useEffect, useId, useRef, useState } from 'react';
import { Bookmark, ChevronDown, LockKeyhole, MessageCircle, MessagesSquare, Unlink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { threadLocation } from '../threads/thread-href';
import {
  favoriteNoteLimit,
  parseFavoriteSort,
  type FavoriteCommand,
  type FavoriteEntry,
  type FavoriteSort,
} from './contract';

const controlClass = 'h-auto min-h-11 max-w-full whitespace-normal sm:min-h-9';

export function FavoritesList({
  entries,
  sort,
  loading,
  updating,
  failed,
  hasPrevious,
  hasNext,
  previousIsFirst,
  canUpdate,
  canRemove,
  onSort,
  onPrevious,
  onNext,
  onCommand,
}: {
  entries: FavoriteEntry[];
  sort: FavoriteSort;
  loading: boolean;
  updating: boolean;
  failed: boolean;
  hasPrevious: boolean;
  hasNext: boolean;
  previousIsFirst?: boolean;
  canUpdate: boolean;
  canRemove: boolean;
  onSort: (sort: FavoriteSort) => void;
  onPrevious: () => void;
  onNext: () => void;
  onCommand: (command: FavoriteCommand, onSuccess?: () => void) => void;
}) {
  const sortId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const moving = useRef(false);
  useEffect(() => {
    if (loading || !moving.current) return;
    moving.current = false;
    heading.current?.focus();
  }, [loading, entries]);
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long', timeZone: 'UTC' });
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-4 pb-8 wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <PageHeading ref={heading} tabIndex={-1}>
            {m.favorites_heading()}
          </PageHeading>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
            {m.rw_personal_private()}
          </p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2 text-sm">
          <label htmlFor={sortId}>{m.favorites_sort()}</label>
          <NativeSelect
            id={sortId}
            value={sort}
            className="max-w-full"
            disabled={updating || (loading && entries.length === 0)}
            onChange={(event) => onSort(parseFavoriteSort(event.currentTarget.value))}
          >
            <NativeSelectOption value="manual">{m.favorites_order_manual()}</NativeSelectOption>
            <NativeSelectOption value="newest">{m.favorites_order_newest()}</NativeSelectOption>
            <NativeSelectOption value="oldest">{m.favorites_order_oldest()}</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {m.favorites_action_failed()}
        </p>
      ) : null}
      <div aria-busy={loading || undefined}>
        {entries.length ? (
          <ul className="divide-y divide-border border-y border-border">
            {entries.map((entry, index) => (
              <FavoriteRow
                key={entry.id}
                entry={entry}
                day={
                  sort === 'manual'
                    ? null
                    : index === 0 || entries[index - 1]?.createdAt.slice(0, 10) !== entry.createdAt.slice(0, 10)
                      ? date.format(new Date(entry.createdAt))
                      : ''
                }
                manual={sort === 'manual'}
                busy={loading || updating}
                canUpdate={canUpdate}
                canMove={canUpdate && sort === 'manual' && (hasPrevious || index > 0)}
                canRemove={canRemove}
                onCommand={(command, done) =>
                  onCommand(command, () => {
                    if (command.kind === 'remove' || command.kind === 'move') moving.current = true;
                    done?.();
                  })
                }
              />
            ))}
          </ul>
        ) : loading ? (
          <div role="status" className="space-y-3 border-t py-5">
            <span className="sr-only">{m.candidate_loading()}</span>
            <Skeleton aria-hidden="true" className="h-5 w-3/4 motion-reduce:animate-none" />
            <Skeleton aria-hidden="true" className="h-4 w-2/5 motion-reduce:animate-none" />
          </div>
        ) : (
          <p role="status" className="flex flex-wrap items-center gap-2 border-t py-8 text-sm text-muted-foreground">
            <Bookmark className="size-4" aria-hidden="true" />
            {m.favorites_empty()}
            <a
              href={`/${getLocale()}/discussions`}
              className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
            >
              {m.board_directory_discussion()}
            </a>
          </p>
        )}
      </div>
      {hasPrevious || hasNext ? (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              moving.current = true;
              onPrevious();
            }}
            disabled={!hasPrevious || updating || loading}
            className={controlClass}
          >
            {previousIsFirst ? m.footprint_first() : m.favorites_previous()}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              moving.current = true;
              onNext();
            }}
            disabled={!hasNext || updating || loading}
            className={controlClass}
          >
            {m.favorites_next()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function FavoriteRow({
  entry,
  day,
  manual,
  busy,
  canUpdate,
  canMove,
  canRemove,
  onCommand,
}: {
  entry: FavoriteEntry;
  day: string | null;
  manual: boolean;
  busy: boolean;
  canUpdate: boolean;
  canMove: boolean;
  canRemove: boolean;
  onCommand: (command: FavoriteCommand, onSuccess?: () => void) => void;
}) {
  const dateFormat = new Intl.DateTimeFormat(
    getLocale(),
    manual ? { dateStyle: 'medium', timeZone: 'UTC' } : { timeStyle: 'short', timeZone: 'UTC' },
  );
  const [removing, setRemoving] = useState(false);
  const remove = useRef<HTMLButtonElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const saved = useRef(false);
  useEffect(() => {
    if (!busy && saved.current) {
      saved.current = false;
      if (document.activeElement === document.body) edit.current?.focus();
    }
  }, [busy, entry.note]);
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(entry.note ?? '');
  const note = draft.trim() ? draft : null;
  useEffect(() => {
    if (!canRemove) setRemoving(false);
    if (!canUpdate) {
      setOpen(false);
      setDraft('');
    }
  }, [canUpdate, canRemove]);
  const target = entry.target;
  const Icon = !target ? Unlink : target.postId ? MessageCircle : MessagesSquare;
  const title = target?.title || m.threads_untitled();
  return (
    <li className="min-w-0 space-y-2 py-4">
      {day && (
        <h2 className="pb-2 text-sm font-semibold">
          <time dateTime={entry.createdAt.slice(0, 10)}>{day}</time>
        </h2>
      )}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        <Icon className="mt-1 size-4 text-muted-foreground" aria-hidden="true" />
        {target ? (
          <a
            href={threadLocation(
              getLocale(),
              { id: target.threadId, title: target.title },
              undefined,
              target.postId ?? undefined,
            )}
            className="rounded-sm font-semibold leading-6 wrap-anywhere underline-offset-4 hover:underline focus-visible:underline"
          >
            {target.postId ? m.favorites_post_in({ title }) : title}
          </a>
        ) : (
          <p className="font-medium text-muted-foreground">{m.favorites_content_unavailable()}</p>
        )}
        <p className="col-start-2 text-sm text-muted-foreground tabular-nums sm:col-start-3 sm:pt-0.5">
          <time dateTime={entry.createdAt}>{dateFormat.format(new Date(entry.createdAt))}</time>
          {!manual && ' UTC'}
        </p>
      </div>
      {entry.note === null || (open && canUpdate) ? null : (
        <p className="ms-7 border-s-2 ps-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{entry.note}</p>
      )}
      {(canUpdate || canRemove) && (
        <Collapsible
          className="sm:ms-5"
          open={open && canUpdate}
          onOpenChange={(next) => {
            if (next) {
              setDraft(entry.note ?? '');
              setRemoving(false);
            }
            setOpen(next);
          }}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {canUpdate ? (
              <CollapsibleTrigger
                className={controlClass}
                ref={edit}
                render={<Button variant="ghost" size="sm" />}
                disabled={busy}
              >
                {entry.note === null ? m.favorites_add_note() : m.favorites_edit_note()}
                <ChevronDown aria-hidden="true" />
              </CollapsibleTrigger>
            ) : null}
            {canMove ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                className={controlClass}
                onClick={() => onCommand({ kind: 'move', id: entry.id })}
              >
                {m.favorites_move_first()}
              </Button>
            ) : null}
            {canRemove ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                className={controlClass}
                ref={remove}
                aria-expanded={removing}
                onClick={() => setRemoving(!removing)}
              >
                {m.favorites_remove()}
              </Button>
            ) : null}
          </div>
          {removing && canRemove && (
            <div className="flex flex-wrap items-center gap-2 ps-2 text-sm">
              <p role="status">{m.rw_personal_remove_note()}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={controlClass}
                disabled={busy}
                onClick={() => {
                  setRemoving(false);
                  remove.current?.focus();
                }}
              >
                {m.rw_personal_undo()}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className={controlClass}
                disabled={busy}
                onClick={() => onCommand({ kind: 'remove', id: entry.id })}
              >
                {m.rw_personal_confirm()}
              </Button>
            </div>
          )}
          {canUpdate ? (
            <CollapsibleContent className="pt-3">
              <form
                className="max-w-xl space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (busy) return;
                  onCommand({ kind: 'annotate', id: entry.id, note }, () => {
                    saved.current = true;
                    setOpen(false);
                  });
                }}
              >
                <label htmlFor={noteId} className="text-sm font-medium">
                  {m.favorites_private_note()}
                </label>
                <Textarea
                  id={noteId}
                  value={draft}
                  disabled={busy}
                  maxLength={favoriteNoteLimit}
                  onChange={(event) => setDraft(event.currentTarget.value)}
                />
                <Button type="submit" size="sm" disabled={busy || note === entry.note} className={controlClass}>
                  {m.favorites_save_note()}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className={controlClass}
                  onClick={() => {
                    setOpen(false);
                    edit.current?.focus();
                  }}
                >
                  {m.action_cancel()}
                </Button>
              </form>
            </CollapsibleContent>
          ) : null}
        </Collapsible>
      )}
    </li>
  );
}
