import { sameResource, type CollectionTarget } from '@rezics/operations/resource';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { toast } from '@rezics/ui/toaster';
import { Bookmark, RefreshCw } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { audienceLabel, type RecordAudience } from '../library/record-audience';
import type { FavoriteEntry, FavoriteStates } from './contract';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../paraglide/messages.js';
import { readCurrentFavorites, useFavoriteAdmission, useFavoriteCommand } from './current';
import { useFavoritesReader, type FavoritesReader } from './reader';
import { useFavoriteState } from './state';

function destination(audience?: RecordAudience) {
  return audience ? [m.favorites_heading(), audienceLabel(audience)].join(' · ') : m.favorites_heading();
}

export function announceSavedLink(removed: boolean, source?: string, audience?: RecordAudience) {
  const name = source?.trim();
  return toast.add(
    removed
      ? { title: m.favorites_removed() }
      : {
          title: name ? (
            <span className="line-clamp-2">
              {m.favorites_saved()} · <bdi>{name}</bdi>
            </span>
          ) : (
            m.favorites_saved()
          ),
          description: destination(audience),
          type: 'success',
        },
  );
}

export function BookmarkIcon({ saved }: { saved: boolean | undefined }) {
  return saved === undefined ? (
    <RefreshCw aria-hidden />
  ) : (
    <Bookmark aria-hidden fill={saved ? 'currentColor' : 'none'} />
  );
}

// An unavailable batch still owns its controls. Only a confirmed absence allows saving.
export type BookmarkBatch = {
  favorite: FavoriteStates['favorite'] | undefined;
  refreshing: boolean;
  recheck: () => void;
};

export function useBookmark(
  target: CollectionTarget,
  current: () => boolean,
  {
    source,
    batch,
    readState = true,
    triggerRef,
  }: {
    source?: string | undefined;
    batch?: BookmarkBatch | undefined;
    readState?: boolean | undefined;
    triggerRef: RefObject<HTMLButtonElement | null>;
  },
) {
  const { reader } = useFavoritesReader();
  const read = useFavoriteAdmission('states') === 'available';
  const list = useFavoriteAdmission('list') === 'available';
  const save = useFavoriteAdmission('save') === 'available';
  const remove = useFavoriteAdmission('remove') === 'available';
  const query = useFavoriteState(reader, target, readState && read && !batch);
  const result = query.data;
  const favorite = batch
    ? batch.favorite
    : !query.isError && result?.kind === 'states'
      ? result.states.favorite
      : undefined;
  const id = favorite === null ? null : favorite?.id || undefined;
  const visit = useMemo(() => ({}), [target.family, target.subjectOwner, target.id, reader, id, read, remove, list]);
  const [checked, setChecked] = useState<object>();
  const [confirmation, setConfirmation] = useState<{ visit: object; follow: boolean } | null>(null);
  const mutation = useFavoriteCommand(
    reader,
    (command) =>
      current() &&
      read &&
      (command.kind === 'remove'
        ? remove && id === command.id && (command.expectedNote === null || list)
        : command.kind === 'save' && save && id === null),
    visit,
    () =>
      setConfirmation((open) =>
        confirmation && confirmation !== open ? open : { visit, follow: open?.visit === visit },
      ),
  );
  useEffect(() => {
    if (mutation.failed) {
      setConfirmation(null);
      toast.add({ title: m.favorites_action_failed() });
    }
  }, [mutation.failed]);
  const refreshing = batch ? batch.refreshing : query.isFetching;
  const disabled = refreshing || mutation.busy;
  // Save can return an existing public link. Only the same ID in the refreshed owner read proves its audience.
  const receipt = useRef<{ notice: string; id: string | undefined } | null>(null);
  const scope = useMemo(() => ({}), [reader, target.family, target.subjectOwner, target.id, read, source]);
  const active = useRef(scope);
  useLayoutEffect(() => {
    active.current = scope;
    return () => {
      active.current = {};
      if (receipt.current) toast.close(receipt.current.notice);
      receipt.current = null;
    };
  }, [scope]);
  useEffect(() => {
    if (!receipt.current || !favorite || favorite.id !== receipt.current.id || !current() || !reader?.current()) return;
    if (favorite.audience !== 'private' && favorite.audience !== 'public') return;
    toast.update(receipt.current.notice, { description: destination(favorite.audience) });
    receipt.current.id = undefined;
  }, [favorite, reader, current]);
  function announceChange(savedId?: string) {
    if (!current() || !reader?.current() || active.current !== scope) return;
    if (receipt.current) toast.close(receipt.current.notice);
    receipt.current = { notice: announceSavedLink(!!id, source), id: savedId };
  }
  const checkLabel = refreshing
    ? m.favorites_checking_saved()
    : checked === visit
      ? m.favorites_check_saved_again()
      : m.favorites_check_saved();
  const label = id === undefined ? checkLabel : id ? m.favorites_saved() : m.favorites_save();
  return {
    label,
    saved: id === undefined ? undefined : !!id,
    available: !!reader?.csrfToken && read && (id ? remove : save),
    disabled,
    confirmation:
      confirmation?.visit === visit && id && remove && read && reader?.current() && current() ? (
        <RemovalReview
          follow={confirmation.follow ? confirmation : undefined}
          triggerRef={triggerRef}
          reader={reader}
          target={target}
          id={id}
          source={source}
          audience={favorite?.audience}
          canRead={list}
          disabled={disabled}
          current={current}
          close={(missing) => {
            setConfirmation(null);
            if (!missing || !reader.current() || !current() || active.current !== scope) return;
            if (batch) batch.recheck();
            else void query.refetch();
          }}
          confirm={(expectedNote) => {
            void mutation.run({ kind: 'remove', id, expectedNote }, () => {
              setConfirmation(null);
              announceChange();
            });
          }}
        />
      ) : null,
    toggle: () => {
      if (disabled || !read || active.current !== scope || !reader?.current() || !current()) return;
      if (id === undefined) {
        // Keep retry feedback on the action itself, including inside a modal menu.
        setChecked(visit);
        if (batch) batch.recheck();
        else void query.refetch();
        return;
      }
      void mutation.run(id ? { kind: 'remove', id, expectedNote: null } : { kind: 'save', target }, announceChange);
    },
  };
}

// Keep the owner's private value out of menu labels, state probes, query keys and the shared cache.
function RemovalReview({
  follow,
  triggerRef,
  reader,
  target,
  id,
  source,
  audience,
  canRead,
  disabled,
  current,
  close,
  confirm,
}: {
  follow: object | undefined;
  triggerRef: RefObject<HTMLButtonElement | null>;
  reader: FavoritesReader;
  target: CollectionTarget;
  id: string;
  source: string | undefined;
  audience: RecordAudience | undefined;
  canRead: boolean;
  disabled: boolean;
  current: () => boolean;
  close: (missing: boolean) => void;
  confirm: (note: string | null) => void;
}) {
  const [review, setReview] = useState<Pick<FavoriteEntry, 'note' | 'audience'> | 'loading' | 'failed' | 'missing'>();
  const [turn, setTurn] = useState(follow);
  if (turn !== follow) {
    setTurn(follow);
    setReview(undefined);
  }
  const request = useRef<AbortController | null>(null);
  const note = useRef<HTMLDivElement>(null);
  const reload = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (typeof review === 'object') note.current?.focus();
    if (review === 'failed') reload.current?.focus();
    if (review === 'missing') cancel.current?.focus();
  }, [review]);
  async function load() {
    if (!canRead || disabled || request.current || !current() || !reader.current()) return;
    const controller = new AbortController();
    request.current = controller;
    setReview('loading');
    try {
      const result = await readCurrentFavorites(
        reader,
        { subject: reader.subject, kind: 'review', id },
        controller.signal,
      );
      if (controller.signal.aborted || !current() || !reader.current()) return;
      if (result.kind !== 'list') {
        setReview(result.kind === 'unavailable' ? 'failed' : 'missing');
        return;
      }
      const entry = result.page.entries[0];
      setReview(
        entry?.id === id && entry.target && sameResource(entry.target, target)
          ? { note: entry.note, audience: entry.audience }
          : 'missing',
      );
    } catch {
      if (!controller.signal.aborted && current() && reader.current()) setReview('failed');
    } finally {
      request.current = null;
    }
  }
  // The first disclosure is deliberate. Keep comparing only this note while the same dialog stays open.
  const checking = !!follow && review === undefined;
  useVisibleRead(follow, checking && canRead && !disabled ? 0 : null, () => void load());
  const observation = typeof review === 'object' ? review : undefined;
  const missing = !canRead || review === 'missing';
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) close(review === 'missing');
      }}
    >
      <AlertDialogContent finalFocus={triggerRef} className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
        <AlertDialogHeader className="min-w-0">
          <AlertDialogTitle>{observation ? m.rw_personal_confirm() : m.favorites_unsave_link()}</AlertDialogTitle>
          <AlertDialogDescription className="min-w-0 wrap-anywhere">
            {source && <bdi className="mb-2 line-clamp-3 text-foreground">{source}</bdi>}
            <span className="mb-1 block font-medium text-foreground">
              {destination(observation?.audience ?? audience)}
            </span>
            <span role="status">
              {missing
                ? m.favorites_review_unavailable()
                : review === 'failed'
                  ? m.favorites_review_failed()
                  : checking || review === 'loading'
                    ? m.candidate_loading()
                    : observation
                      ? observation.note === null
                        ? m.favorites_remove_only()
                        : m.rw_personal_remove_note()
                      : m.favorites_removal_conflict()}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {observation && (
          <div
            ref={note}
            tabIndex={0}
            className="max-h-[35dvh] min-w-0 space-y-1 overflow-auto rounded-xl bg-muted p-3 text-sm focus-visible:outline"
          >
            <p className="font-medium">{m.favorites_private_note()}</p>
            <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
              {observation.note ?? m.favorites_note_cleared()}
            </p>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} className="ui-control">
            {m.action_cancel()}
          </AlertDialogCancel>
          {observation ? (
            <AlertDialogAction
              className="ui-control"
              variant="destructive"
              disabled={disabled}
              onClick={() => {
                if (current() && reader.current()) confirm(observation.note);
              }}
            >
              {m.favorites_remove()}
            </AlertDialogAction>
          ) : (
            !missing &&
            !checking && (
              <AlertDialogAction
                ref={reload}
                className="ui-control"
                disabled={disabled || review === 'loading'}
                onClick={() => void load()}
              >
                {review === 'failed' ? m.favorites_reload_note() : m.favorites_review_note()}
              </AlertDialogAction>
            )
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
