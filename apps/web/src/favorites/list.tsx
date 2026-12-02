import { useId, useState } from 'react';
import { Bookmark, ChevronDown } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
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

const noteLabelClass = 'text-sm font-medium';
const controlClass = 'h-auto min-h-9 max-w-full whitespace-normal';

export function FavoritesList({
  entries,
  sort,
  loading,
  updating,
  failed,
  hasPrevious,
  hasNext,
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
  canUpdate: boolean;
  canRemove: boolean;
  onSort: (sort: FavoriteSort) => void;
  onPrevious: () => void;
  onNext: () => void;
  onCommand: (command: FavoriteCommand, onSuccess?: () => void) => void;
}) {
  const sortId = useId();
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <PageHeading>{m.favorites_heading()}</PageHeading>
        <div className="flex max-w-full flex-wrap items-center gap-2 text-sm">
          <label htmlFor={sortId}>{m.favorites_sort()}</label>
          <NativeSelect
            id={sortId}
            value={sort}
            disabled={updating}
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
                loading={loading}
                busy={loading || updating}
                canUpdate={canUpdate}
                canMove={canUpdate && sort === 'manual' && (hasPrevious || index > 0)}
                canRemove={canRemove}
                onCommand={onCommand}
              />
            ))}
          </ul>
        ) : loading ? (
          <p role="status" className="py-5 text-sm text-muted-foreground">
            {m.candidate_loading()}
          </p>
        ) : (
          <p className="flex items-center gap-2 py-5 text-sm text-muted-foreground">
            <Bookmark className="size-4" aria-hidden="true" />
            {m.favorites_empty()}
          </p>
        )}
      </div>
      {hasPrevious || hasNext ? (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onPrevious}
            disabled={!hasPrevious || updating}
            className={controlClass}
          >
            {m.favorites_previous()}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onNext}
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
  loading,
  busy,
  canUpdate,
  canMove,
  canRemove,
  onCommand,
}: {
  entry: FavoriteEntry;
  loading: boolean;
  busy: boolean;
  canUpdate: boolean;
  canMove: boolean;
  canRemove: boolean;
  onCommand: (command: FavoriteCommand, onSuccess?: () => void) => void;
}) {
  const dateFormat = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' });
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(entry.note ?? '');
  const note = draft.trim() ? draft : null;
  const target = loading ? null : entry.target;
  const title = target?.title || m.threads_untitled();
  return (
    <li className="min-w-0 space-y-3 py-4">
      <div className="space-y-1">
        {target ? (
          <a
            href={threadLocation(
              getLocale(),
              { id: target.threadId, title: target.title },
              undefined,
              target.postId ?? undefined,
            )}
            className="font-medium wrap-anywhere text-primary underline-offset-4 hover:underline"
          >
            {target.postId ? m.favorites_post_in({ title }) : title}
          </a>
        ) : (
          <p className="font-medium text-muted-foreground">
            {loading ? m.favorites_checking_content() : m.favorites_content_unavailable()}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          <time dateTime={entry.createdAt}>{dateFormat.format(new Date(entry.createdAt))}</time>
        </p>
      </div>
      {entry.note === null ? null : <p className="text-sm wrap-anywhere whitespace-pre-wrap">{entry.note}</p>}
      <Collapsible
        open={open && canUpdate}
        onOpenChange={(next) => {
          if (next) setDraft(entry.note ?? '');
          setOpen(next);
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {canUpdate ? (
            <CollapsibleTrigger
              className={controlClass}
              render={<Button variant="outline" size="sm" />}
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
              onClick={() => onCommand({ kind: 'remove', id: entry.id })}
            >
              {m.favorites_remove()}
            </Button>
          ) : null}
        </div>
        {canUpdate ? (
          <CollapsibleContent className="pt-3">
            <form
              className="max-w-xl space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                onCommand({ kind: 'annotate', id: entry.id, note }, () => setOpen(false));
              }}
            >
              <label htmlFor={noteId} className={noteLabelClass}>
                {m.favorites_private_note()}
              </label>
              <Textarea
                id={noteId}
                value={draft}
                maxLength={favoriteNoteLimit}
                onChange={(event) => setDraft(event.currentTarget.value)}
              />
              <Button type="submit" size="sm" disabled={busy || note === entry.note} className={controlClass}>
                {m.favorites_save_note()}
              </Button>
            </form>
          </CollapsibleContent>
        ) : null}
      </Collapsible>
    </li>
  );
}
