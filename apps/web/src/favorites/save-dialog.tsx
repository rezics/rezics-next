import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Folder, LockKeyhole } from 'lucide-react';
import { createContext, useContext, useId, useMemo, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import type { FavoriteCommand, FavoriteStates } from './contract';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
} from './current';
import { useSaveDestinations } from './destinations';

type Save = Extract<FavoriteCommand, { kind: 'save' }>;
type Destination = { id: string; title: string };
type Preview = { destinations: Destination[]; has(key: string): boolean; toggle(key: string): void };
export const SavedPagesContext = createContext<Preview | null>(null);

type Visit = {
  save: Save;
  current: () => boolean;
  onOpenChange: (open: boolean) => void;
};
type Page = {
  destinations: Destination[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  next?: (() => void) | undefined;
  previous?: (() => void) | undefined;
};

function membership(states: FavoriteStates | undefined, save: Save) {
  if (!states || states.collectionId !== save.collectionId) return;
  if ('resource' in save) {
    const row = states.resource;
    return row?.resourceId === save.resource.resourceId && row.resourceKind === save.resource.resourceKind
      ? row.favoriteId
      : undefined;
  }
  if (states.threadId !== save.threadId) return;
  return save.postId
    ? (states.posts.find((row) => row.postId === save.postId)?.favoriteId ?? null)
    : states.threadFavoriteId;
}

export function SaveDialog({
  open,
  triggerRef,
  save,
  current,
  onOpenChange,
}: Visit & { open: boolean; triggerRef: RefObject<HTMLButtonElement | null> }) {
  const preview = useContext(SavedPagesContext);
  const collection = 'resource' in save && save.resource.resourceKind === 'collection';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <DialogContent
          finalFocus={triggerRef}
          className="max-h-[90dvh] max-w-md gap-3 overflow-y-auto"
          showCloseButton={false}
        >
          <DialogTitle>{m.favorites_save_to()}</DialogTitle>
          <DialogDescription className="flex gap-2">
            <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {m.favorites_links_private()} {collection && m.favorites_collection_reference()}
            </span>
          </DialogDescription>
          {preview && 'resource' in save ? (
            <PreviewPicker
              preview={preview}
              resourceKey={save.resource.resourceKind + ':' + save.resource.resourceId}
              current={current}
              onOpenChange={onOpenChange}
            />
          ) : (
            <NativePicker save={save} current={current} onOpenChange={onOpenChange} />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function PreviewPicker({
  preview,
  resourceKey,
  current,
  onOpenChange,
}: Omit<Visit, 'save'> & { preview: Preview; resourceKey: string }) {
  const [destination, select] = useState('');
  const key = JSON.stringify([destination, resourceKey]);
  return (
    <Choices
      page={{ destinations: preview.destinations, loading: false, failed: false, retry: () => {} }}
      destination={destination}
      select={select}
      saved={preview.has(key)}
      busy={false}
      disabled={false}
      cancel={() => onOpenChange(false)}
      confirm={() => {
        if (!current()) return;
        preview.toggle(key);
        onOpenChange(false);
      }}
    />
  );
}

/** Read only the selected destination. Every change uses a fresh owner and source observation. */
function NativePicker({ save, current, onOpenChange }: Visit) {
  const reader = useFavoritesReader();
  const canRead = useFavoriteAdmission('states') === 'available';
  const canSave = useFavoriteAdmission('save') === 'available';
  const canRemove = useFavoriteAdmission('remove') === 'available';
  const enabled = !!reader?.csrfToken && canRead && (canSave || canRemove);
  const available = useSaveDestinations(reader, enabled);
  const [destination, select] = useState('');
  const excluded = 'resource' in save && save.resource.resourceKind === 'collection' ? save.resource.resourceId : null;
  const page = { ...available, destinations: available.destinations.filter(({ id }) => id !== excluded) };
  const valid =
    enabled &&
    (!destination || (!page.loading && !page.failed && page.destinations.some(({ id }) => id === destination)));
  const command = useMemo<Save>(
    () => (destination ? { ...save, collectionId: destination } : save),
    [save, destination],
  );
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'save-dialog', command],
    enabled: valid,
    queryFn: ({ signal }) => {
      const request = { subject: reader!.subject, ...(destination ? { collectionId: destination } : {}) };
      return readCurrentFavorites(
        reader!,
        'resource' in command
          ? { ...request, kind: 'resource', resource: command.resource }
          : { ...request, kind: 'states', threadId: command.threadId, postIds: command.postId ? [command.postId] : [] },
        signal,
      );
    },
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const saved = membership(!query.isError && query.data?.kind === 'states' ? query.data.states : undefined, command);
  const visit = useMemo(() => ({ command, saved }), [command, saved]);
  const allowed = valid && !query.isFetching && saved !== undefined && (saved ? canRemove : canSave);
  const mutation = useFavoriteCommand(
    reader,
    (action) =>
      allowed && current() && (action.kind === 'remove' ? action.id === saved : saved === null && action === command),
    visit,
  );
  const failed = query.isError || query.data?.kind === 'unavailable';
  const message = mutation.failed
    ? m.favorites_action_failed()
    : failed
      ? m.favorites_state_failed()
      : query.isFetching
        ? m.favorites_checking_content()
        : !allowed
          ? m.favorites_content_unavailable()
          : undefined;
  return (
    <Choices
      page={page}
      destination={destination}
      select={select}
      saved={!!saved}
      busy={mutation.busy}
      disabled={!allowed}
      message={message}
      retry={failed ? () => void query.refetch() : undefined}
      cancel={() => onOpenChange(false)}
      confirm={() => {
        if (!allowed || !current() || mutation.busy) return;
        void mutation.run(saved ? { kind: 'remove', id: saved } : command, () => onOpenChange(false));
      }}
    />
  );
}

function Choices({
  page,
  destination,
  select,
  saved,
  busy,
  disabled,
  message,
  retry,
  cancel,
  confirm,
}: {
  page: Page;
  destination: string;
  select: (id: string) => void;
  saved: boolean;
  busy: boolean;
  disabled: boolean;
  message?: string | undefined;
  retry?: (() => void) | undefined;
  cancel: () => void;
  confirm: () => void;
}) {
  const group = useId();
  const row = ({ id, title }: Destination) => {
    const Icon = id ? Folder : Bookmark;
    return (
      <label
        key={id}
        className="flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted has-checked:bg-accent has-focus-visible:ring-2"
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium wrap-anywhere">{title}</span>
        <input
          className="size-4 accent-primary"
          type="radio"
          name={group}
          value={id}
          checked={id === destination}
          onChange={() => select(id)}
        />
      </label>
    );
  };
  return (
    <>
      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">{m.favorites_save_to()}</legend>
        {row({ id: '', title: m.favorites_heading() })}
        {(page.destinations.length > 0 || page.previous || page.next || page.failed || page.loading) && (
          <>
            <div className="mt-2 border-t px-3 py-2 text-xs font-medium text-muted-foreground">
              {m.library_nav_collections()}
            </div>
            <div className="max-h-[35dvh] space-y-1 overflow-y-auto">{page.destinations.map(row)}</div>
            {page.loading && (
              <p role="status" className="p-2 text-sm">
                {m.favorites_checking_content()}
              </p>
            )}
            {page.failed && (
              <Button variant="ghost" onClick={page.retry}>
                {m.status_retry()}
              </Button>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              {page.previous && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    select('');
                    page.previous?.();
                  }}
                >
                  {m.favorites_previous()}
                </Button>
              )}
              {page.next && (
                <Button
                  variant="ghost"
                  className="ms-auto"
                  onClick={() => {
                    select('');
                    page.next?.();
                  }}
                >
                  {m.favorites_next()}
                </Button>
              )}
            </div>
          </>
        )}
      </fieldset>
      {message && (
        <div role="status" className="text-sm text-muted-foreground">
          {message}
          {retry && (
            <Button variant="link" onClick={retry} disabled={busy}>
              {m.status_retry()}
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
        <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>
          {m.action_cancel()}
        </Button>
        <Button type="button" variant={saved ? 'outline' : 'default'} disabled={busy || disabled} onClick={confirm}>
          {saved ? m.favorites_unsave() : m.favorites_save()}
        </Button>
      </div>
    </>
  );
}
