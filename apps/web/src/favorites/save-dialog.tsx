import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useQuery } from '@tanstack/react-query';
import { RecordAudienceField, useInitialRecordDefault, type RecordAudience } from '../library/record-audience';
import { Bookmark, ExternalLink, Folder } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { LikeAction } from '../threads/like-action';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useOperationAdmission } from '../kernel/exposure';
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
  const resource = 'resource' in save ? save.resource.resourceKind : undefined;
  const render = (row?: ReactNode, editing = false) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={triggerRef}
        className="max-h-[90dvh] min-w-0 max-w-md grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto"
        showCloseButton={false}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>{editing ? m.library_manage_likes() : m.favorites_save_to()}</DialogTitle>
          {!('resource' in save) && (
            <span className="text-sm text-muted-foreground">
              {save.postId ? m.exact_revision_post() : m.conversation_discussion()}
            </span>
          )}
        </div>
        {row}
        <div hidden={editing} className={row ? 'grid min-w-0 gap-3 border-t pt-3' : 'contents'}>
          <DialogDescription className="flex gap-2">
            <span>
              {m.favorites_links_private()} {resource === 'subject' && m.favorites_subject_reference()}{' '}
              {resource === 'collection' && m.favorites_collection_reference()}
            </span>
          </DialogDescription>
          {open &&
            (preview && 'resource' in save ? (
              <PreviewPicker
                preview={preview}
                resourceKey={save.resource.resourceKind + ':' + save.resource.resourceId}
                current={current}
                onOpenChange={onOpenChange}
              />
            ) : (
              <NativePicker save={save} current={current} onOpenChange={onOpenChange} />
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
  if ('resource' in save) return render();
  return (
    <LikeAction
      target={save.postId ? { kind: 'post', id: save.postId } : { kind: 'thread', id: save.threadId }}
      current={current}
      savePanel={{ open, render }}
    />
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
  const [audience, setAudience] = useState<RecordAudience>('private');
  const saved = preview.has(key);
  return (
    <Choices
      page={{ destinations: preview.destinations, loading: false, failed: false, retry: () => {} }}
      destination={destination}
      select={select}
      saved={saved}
      audience={!saved && <RecordAudienceField value={audience} onChange={setAudience} />}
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
  const preferred = useInitialRecordDefault('favorite');
  const [selected, setSelected] = useState<RecordAudience>();
  const audience = selected ?? preferred;
  const canRead = useFavoriteAdmission('states') === 'available';
  const canSave = useFavoriteAdmission('save') === 'available';
  const canRemove = useFavoriteAdmission('remove') === 'available';
  const enabled = !!reader?.csrfToken && canRead && (canSave || canRemove);
  const available = useSaveDestinations(reader, enabled);
  const canCreate = useOperationAdmission('collection.create', undefined, true) === 'available';
  const canChoose = useOperationAdmission('collection.list', undefined, true) === 'available';
  const creating = useRef(false);
  const [destination, select] = useState('');
  useEffect(() => {
    const refresh = () => {
      if (!creating.current || !current() || !reader?.current()) return;
      creating.current = false;
      available.restart();
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [reader, current, available.restart]);
  const excluded = 'resource' in save && save.resource.resourceKind === 'collection' ? save.resource.resourceId : null;
  const page = { ...available, destinations: available.destinations.filter(({ id }) => id !== excluded) };
  const valid =
    enabled &&
    (!destination || (!page.loading && !page.failed && page.destinations.some(({ id }) => id === destination)));
  const command = useMemo<Save>(
    () => ({ ...save, ...(destination ? { collectionId: destination } : {}), ...(audience ? { audience } : {}) }),
    [save, destination, audience],
  );
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'save-dialog', save, destination],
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
  // A late suggestion for new saves must not retire an in-flight removal of an existing link.
  const draft = saved === null ? command : save;
  const visit = useMemo(() => ({ draft, destination, saved }), [draft, destination, saved]);
  const preparing = saved === null && !audience;
  const allowed = valid && !query.isFetching && saved !== undefined && (saved ? canRemove : canSave && !preparing);
  const mutation = useFavoriteCommand(
    reader,
    (action) =>
      allowed && current() && (action.kind === 'remove' ? action.id === saved : saved === null && action === command),
    visit,
  );
  const failed = query.isError || query.data?.kind === 'unavailable';
  let message: string | undefined;
  if (destination && !valid && enabled) {
    if (!page.loading && !page.failed) message = m.favorites_choose_destination();
  } else if (mutation.failed) message = m.favorites_action_failed();
  else if (failed) message = m.favorites_state_failed();
  else if (query.isFetching || preparing) message = m.favorites_checking_content();
  else if (!allowed) message = m.favorites_content_unavailable();
  return (
    <Choices
      page={page}
      audience={
        saved === null && audience ? (
          <RecordAudienceField value={audience} onChange={setSelected} disabled={mutation.busy} />
        ) : undefined
      }
      create={
        canCreate && canChoose && canSave && !mutation.busy && enabled ? (
          <a
            href={`/${getLocale()}/collections/new`}
            target="_blank"
            rel="noopener noreferrer"
            className="ui-control inline-flex items-center gap-1 font-medium text-foreground hover:underline"
            onClick={(event) => {
              if (!reader?.current() || !current()) event.preventDefault();
              else creating.current = true;
            }}
          >
            {m.library_collection_new()}
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span className="sr-only">{m.books_catalogue_new_tab()}</span>
          </a>
        ) : null
      }
      destination={destination}
      select={select}
      saved={valid && !!saved}
      busy={mutation.busy}
      disabled={!allowed}
      message={message}
      retry={valid && failed ? () => void query.refetch() : undefined}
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
  audience,
  create,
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
  audience?: ReactNode;
  create?: ReactNode;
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
    const identify =
      id &&
      (title === m.library_archive_recovery_untitled() ||
        page.destinations.some((other) => other.id !== id && other.title === title));
    const Icon = id ? Folder : Bookmark;
    return (
      <label
        key={id}
        className="flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted has-checked:bg-accent has-checked:font-semibold has-focus-visible:inset-ring-2"
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 wrap-anywhere">
          <bdi>{title}</bdi>
          {identify && (
            <bdi className="block text-xs font-normal text-muted-foreground">
              {shortenIdentifier(
                id,
                page.destinations.map((item) => item.id),
              )}
            </bdi>
          )}
        </span>
        {saved && id === destination && (
          <span className="text-xs font-medium text-muted-foreground">{m.favorites_saved()}</span>
        )}
        <input
          className="size-4 shrink-0 accent-primary"
          aria-label={identify ? title + ' ' + id : title}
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
        {(create || page.destinations.length > 0 || page.previous || page.next || page.failed || page.loading) && (
          <>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t px-3 py-1 text-xs font-medium text-muted-foreground">
              {m.library_nav_collections()} {create}
            </div>
            <div className="max-h-[35dvh] space-y-1 overflow-y-auto">{page.destinations.map(row)}</div>
            {page.loading && !message && (
              <p role="status" className="p-2 text-sm">
                {m.favorites_checking_content()}
              </p>
            )}
            {page.failed && (
              <div role="alert" className="flex flex-wrap items-center gap-2 px-3 text-sm">
                {m.library_collections_read_failed()}
                <Button className="ui-control" variant="ghost" onClick={page.retry}>
                  {m.status_retry()}
                </Button>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              {!page.loading && !page.failed && !page.destinations.length && (page.previous || page.next) && (
                <p role="status" className="w-full px-3 text-sm text-muted-foreground">
                  {m.library_subject_chooser_empty_page()}
                </p>
              )}
              {page.previous && (
                <Button className="ui-control" variant="ghost" onClick={page.previous}>
                  {m.favorites_previous()}
                </Button>
              )}
              {page.next && (
                <Button variant="ghost" className="ui-control ms-auto" onClick={page.next}>
                  {m.favorites_next()}
                </Button>
              )}
            </div>
          </>
        )}
      </fieldset>
      {audience && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm font-medium">
          {m.library_record_visibility()}
          {audience}
        </div>
      )}
      {message && (
        <div role="status" className="text-sm text-muted-foreground">
          {message}
          {retry && (
            <Button className="ui-control" variant="link" onClick={retry} disabled={busy}>
              {m.status_retry()}
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button className="ui-control" type="button" variant="ghost" onClick={cancel} disabled={busy}>
          {m.action_cancel()}
        </Button>
        <Button
          className="ui-control"
          type="button"
          variant={saved ? 'outline' : 'default'}
          disabled={busy || disabled}
          onClick={confirm}
        >
          {saved ? m.favorites_unsave() : m.favorites_save()}
        </Button>
      </div>
    </>
  );
}
