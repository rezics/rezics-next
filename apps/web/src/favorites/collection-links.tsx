import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LockKeyholeIcon } from 'lucide-react';
import { useContext, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { FavoriteEntry } from './contract';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
  type FavoritesReader,
} from './current';
import { LinkVisibility } from './link-visibility';
import { favoriteHref } from './destination';
import { SavedPagesContext } from './menu';

type Destination = { collectionId: string; collectionTitle: string; isCurrent: () => boolean };

/** Only the hydrated curator's detail visit reads this separate, private list. */
export function CollectionSavedLinks({ owner, ...destination }: Destination & { owner: string }) {
  const preview = useContext(SavedPagesContext);
  const reader = useFavoritesReader();
  const admission = useFavoriteAdmission('list');
  if (
    preview ||
    admission !== 'available' ||
    !reader ||
    reader.subject !== owner ||
    !reader.current() ||
    !destination.isCurrent()
  )
    return null;
  return (
    <CurrentLinks
      key={JSON.stringify([reader.id, destination.collectionId, getLocale()])}
      reader={reader}
      {...destination}
    />
  );
}

function CurrentLinks({ reader, collectionId, collectionTitle, isCurrent }: Destination & { reader: FavoritesReader }) {
  const client = useQueryClient();
  const canUpdate = useFavoriteAdmission('update') === 'available' && !!reader.csrfToken;
  const canRemove = useFavoriteAdmission('remove') === 'available' && !!reader.csrfToken;
  const details = useRef<HTMLDetailsElement>(null);
  const [navigation, setNavigation] = useState<{ cursor?: string }>();
  const cursor = navigation?.cursor;
  const [removing, setRemoving] = useState<{ visit: object; entry: FavoriteEntry }>();
  const visit = useMemo(() => ({}), [reader, cursor, canRemove, canUpdate]);
  const queryKey = [...favoritesKey, reader.id, 'collection', getLocale(), collectionId, cursor];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      readCurrentFavorites(
        reader,
        { kind: 'list', subject: reader.subject, sort: 'newest', collectionId, ...(cursor ? { cursor } : {}) },
        signal,
      ),
    enabled: reader.current() && isCurrent(),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const result = query.data;
  const page =
    !query.isError && result?.kind === 'list' && result.page.collectionId === collectionId ? result.page : null;
  const command = useFavoriteCommand(
    reader,
    (action, expected) => {
      const current = client.getQueryState(queryKey);
      return (
        ((action.kind === 'remove' && canRemove) ||
          (action.kind === 'visibility' && canUpdate && (expected?.target || action.audience === 'private'))) &&
        isCurrent() &&
        current?.status === 'success' &&
        current.fetchStatus === 'idle' &&
        !current.isInvalidated &&
        current.data === result &&
        !!page?.entries.some((entry) => entry === expected && entry.id === action.id)
      );
    },
    visit,
  );
  if (!isCurrent() || !reader.current() || result?.kind === 'closed' || result?.kind === 'missing') return null;
  const failed = query.isError || result?.kind === 'unavailable';
  if (!failed && !page && !(navigation && query.isPending)) return null;
  if (!cursor && page?.entries.length === 0) return null;
  const busy = command.busy || query.isFetching;
  const next = page?.nextCursor;
  function focusSummary() {
    details.current?.querySelector('summary')?.focus();
  }
  function changePage(value?: string) {
    if (busy || !isCurrent() || !reader.current()) return;
    setRemoving(undefined);
    setNavigation(value ? { cursor: value } : {});
    focusSummary();
  }

  return (
    <NativeDisclosure ref={details} label={m.favorites_collection_links()} aria-busy={busy}>
      <p className="flex items-center gap-2 text-muted-foreground">
        <LockKeyholeIcon className="size-4 shrink-0" aria-hidden />
        {m.favorites_links_private()}
      </p>
      {failed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status">{m.favorites_state_failed()}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (reader.current() && isCurrent()) void query.refetch();
            }}
          >
            {m.library_collections_retry()}
          </Button>
        </div>
      ) : page ? (
        <ul className="mt-2 divide-y">
          {page.entries.map((entry) => {
            const { target } = entry;
            const title =
              target?.title || (target && 'threadId' in target ? m.threads_untitled() : m.subject_value_unlabelled());
            const label = !target
              ? m.favorites_content_unavailable()
              : 'postId' in target && target.postId
                ? m.favorites_post_in({ title })
                : title;
            const confirming = removing?.visit === visit && removing.entry === entry;
            return (
              <li key={entry.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2">
                {target ? (
                  <a
                    href={favoriteHref(getLocale(), target)}
                    className="min-w-0 flex-1 basis-44 font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:underline"
                  >
                    {label}
                  </a>
                ) : (
                  <span className="flex-1 text-muted-foreground">{label}</span>
                )}
                <LinkVisibility
                  entry={entry}
                  title={label}
                  destination={m.favorites_destination_collection({ title: collectionTitle || collectionId })}
                  busy={busy || confirming}
                  onChange={
                    canUpdate
                      ? (audience) => void command.run({ kind: 'visibility', id: entry.id, audience }, undefined, entry)
                      : undefined
                  }
                />
                {canRemove ? (
                  <div className="ms-auto flex flex-wrap items-center gap-2">
                    {confirming && (
                      <p role="status" className="basis-full text-sm">
                        {m.rw_personal_remove_note()}
                      </p>
                    )}
                    <Button
                      size="sm"
                      type="button"
                      variant="ghost"
                      className="ui-control-sm"
                      aria-expanded={confirming}
                      disabled={busy}
                      onClick={() => setRemoving(confirming ? undefined : { visit, entry })}
                    >
                      {confirming ? m.rw_personal_undo() : m.favorites_remove()}
                      <span className="sr-only"> {label}</span>
                    </Button>
                    {confirming ? (
                      <Button
                        size="sm"
                        type="button"
                        variant="destructive"
                        className="ui-control-sm"
                        disabled={busy}
                        onClick={() =>
                          void command.run(
                            { kind: 'remove', id: entry.id },
                            () => {
                              setRemoving(undefined);
                              if (cursor && page.entries.length === 1 && !next) setNavigation({});
                              focusSummary();
                            },
                            entry,
                          )
                        }
                      >
                        {m.rw_personal_confirm()}
                        <span className="sr-only"> {label}</span>
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p role="status">{m.candidate_loading()}</p>
      )}
      {command.failed ? <p role="alert">{m.favorites_action_failed()}</p> : null}
      {cursor || next ? (
        <nav className="mt-2 flex flex-wrap gap-2" aria-label={m.favorites_collection_links()}>
          {cursor ? (
            <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={() => changePage()}>
              {m.footprint_first()}
            </Button>
          ) : null}
          {next ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => changePage(next)}
            >
              {m.favorites_next()}
            </Button>
          ) : null}
        </nav>
      ) : null}
    </NativeDisclosure>
  );
}
