import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { changeSavedAudience } from '../library/saved-record-actions';
import {
  audienceLabel,
  RecordAudienceField,
  useInitialRecordDefault,
  type RecordAudience,
} from '../library/record-audience';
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
type Preview = {
  destinations: Destination[];
  saved: ReadonlyMap<string, RecordAudience>;
  change(key: string, audience?: RecordAudience): void;
};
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
  source,
  open,
  triggerRef,
  save,
  current,
  onOpenChange,
}: Visit & { source?: string; open: boolean; triggerRef: RefObject<HTMLButtonElement | null> }) {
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
        {source && (
          <p dir="auto" className="line-clamp-3 text-sm font-medium wrap-anywhere">
            {source}
          </p>
        )}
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

type Copies = NonNullable<FavoriteStates['copies']>;
type Copy = NonNullable<Copies['selected']>;

function PreviewPicker({
  preview,
  resourceKey,
  current,
  onOpenChange,
}: Omit<Visit, 'save'> & { preview: Preview; resourceKey: string }) {
  const [destination, select] = useState('');
  const key = (id: string) => JSON.stringify([id, resourceKey]);
  const [audience, setAudience] = useState<RecordAudience>('private');
  const copies = new Map<string, Copy>();
  for (const id of ['', ...preview.destinations.map((item) => item.id)]) {
    const value = preview.saved.get(key(id));
    if (value) copies.set(id, { id: key(id), audience: value });
  }
  const saved = copies.get(destination);
  const change = (next?: RecordAudience) => {
    if (!current()) return;
    preview.change(key(destination), next);
    if (!saved || !next) onOpenChange(false);
  };
  return (
    <Choices
      page={{ destinations: preview.destinations, loading: false, failed: false, retry: () => {} }}
      destination={destination}
      select={select}
      copies={copies}
      edit={change}
      audience={!saved && <RecordAudienceField value={audience} onChange={setAudience} />}
      busy={false}
      disabled={false}
      cancel={() => onOpenChange(false)}
      confirm={() => change(saved ? undefined : audience)}
    />
  );
}

function placement(row: Copies['entries'][number]) {
  return row.destination?.kind === 'collection' ? row.destination.id : row.destination ? '' : 'missing:' + row.id;
}

function readCopies(states: FavoriteStates | undefined, save: Save) {
  const copies = states?.copies;
  if (!copies || membership(states, save) !== (copies.selected?.id ?? null)) return;
  return copies;
}

function NativePicker(props: Visit) {
  const reader = useFavoritesReader();
  return <CurrentPicker key={JSON.stringify([reader?.id, props.save])} {...props} reader={reader} />;
}

function CurrentPicker({
  save,
  current,
  onOpenChange,
  reader,
}: Visit & { reader: ReturnType<typeof useFavoritesReader> }) {
  const client = useQueryClient();
  const preferred = useInitialRecordDefault('favorite');
  const [selected, setSelected] = useState<RecordAudience>();
  const audience = selected ?? preferred;
  const canRead = useFavoriteAdmission('states') === 'available';
  const canSave = useFavoriteAdmission('save') === 'available';
  const canUpdate = useFavoriteAdmission('update') === 'available';
  const canRemove = useFavoriteAdmission('remove') === 'available';
  const enabled = !!reader?.csrfToken && canRead && (canSave || canRemove || canUpdate);
  const available = useSaveDestinations(reader, enabled);
  const canCreate = useOperationAdmission('collection.create', undefined, true) === 'available';
  const canChoose = useOperationAdmission('collection.list', undefined, true) === 'available';
  const creating = useRef(false);
  const [destination, select] = useState('');
  const [cursor, setCursor] = useState('first');
  const [outcome, report] = useState<{ id: string; value: RecordAudience } | 'failed'>();
  const [saving, setSaving] = useState(false);
  const flight = useRef(false);
  const choose = (id: string) => {
    select(id);
    report(undefined);
  };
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
  const missing = destination.startsWith('missing:');
  const command = useMemo<Save>(
    () => ({
      ...save,
      ...(destination && !missing ? { collectionId: destination } : {}),
      ...(audience ? { audience } : {}),
    }),
    [save, destination, missing, audience],
  );
  // One owner read covers the target even when a saved collection is outside the chooser page.
  const query = useQuery({
    queryKey: [...favoritesKey, reader?.id, 'save-dialog', save, command.collectionId, cursor],
    enabled,
    queryFn: async ({ signal }) => {
      const request = {
        subject: reader!.subject,
        copies: cursor,
        ...(command.collectionId ? { collectionId: command.collectionId } : {}),
      };
      const result = await readCurrentFavorites(
        reader!,
        'resource' in command
          ? { ...request, kind: 'resource', resource: command.resource }
          : { ...request, kind: 'states', threadId: command.threadId, postIds: command.postId ? [command.postId] : [] },
        signal,
      );
      return result.kind === 'states' ? (readCopies(result.states, command) ?? null) : result.kind;
    },
    placeholderData: (prior) => prior,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const data = enabled && !query.isError && typeof query.data === 'object' ? query.data : null;
  const copies = new Map<string, Copy>();
  const destinations: Destination[] = [];
  for (const row of data?.entries ?? []) {
    const id = placement(row);
    copies.set(id, row);
    if (id)
      destinations.push({
        id,
        title:
          row.destination?.kind === 'collection'
            ? row.destination.title || m.library_archive_recovery_untitled()
            : m.favorites_destination_unavailable() + ' · ' + row.id,
      });
  }
  if (!query.isPlaceholderData && data?.selected) copies.set(command.collectionId ?? '', data.selected);
  const page = {
    ...available,
    destinations: [
      ...destinations,
      ...available.destinations.filter(({ id }) => id !== excluded && !destinations.some((item) => item.id === id)),
    ],
  };
  const valid = enabled && (!destination || page.destinations.some(({ id }) => id === destination));
  const saved = copies.get(destination);
  const ready = valid && !!data && !query.isFetching && !query.isPlaceholderData;
  const visit = useMemo(() => ({ save, destination, id: saved?.id }), [save, destination, saved?.id]);
  const preparing = !saved && !audience;
  const allowed = ready && !saving && (saved ? canRemove : !missing && canSave && !preparing);
  const mutation = useFavoriteCommand(
    reader,
    (action) =>
      allowed && current() && (action.kind === 'remove' ? action.id === saved?.id : !saved && action === command),
    visit,
  );
  const busy = mutation.busy || saving;
  async function edit(value: RecordAudience) {
    if (
      !saved ||
      !canUpdate ||
      !ready ||
      busy ||
      flight.current ||
      !reader?.csrfToken ||
      !reader.current() ||
      !current() ||
      (missing && value === 'public')
    )
      return;
    flight.current = true;
    setSaving(true);
    report(undefined);
    try {
      await changeSavedAudience({
        headers: { 'x-csrf-token': reader.csrfToken },
        data: {
          id: saved.id,
          kind: 'favorites',
          audience: value,
          idempotencyKey: crypto.randomUUID(),
          expectedReader: reader.subject,
          expectedCredential: reader.csrfToken,
        },
      }).catch(() => false);
      if (!reader.current() || !current()) return;
      void client.invalidateQueries({ queryKey: ['saved-records'] });
      // A lost receipt can still mean success. Confirm this exact copy from the current owner view.
      const latest = await query.refetch();
      if (!reader.current() || !current()) return;
      const result = latest.isSuccess && typeof latest.data === 'object' ? latest.data : null;
      const actual = missing ? result?.entries.find((row) => row.id === saved.id) : result?.selected;
      report(actual?.id === saved.id && actual.audience === value ? { id: saved.id, value } : 'failed');
    } finally {
      flight.current = false;
      setSaving(false);
    }
  }
  const failed = query.isError || query.data === 'unavailable' || query.data === 'missing' || query.data === null;
  let message: string | undefined;
  if (failed) message = m.favorites_state_failed();
  else if (query.isFetching || (data && preparing)) message = m.favorites_checking_content();
  else if (!valid && destination && enabled) {
    if (!page.loading && !page.failed) message = m.favorites_choose_destination();
  } else if (mutation.failed || outcome === 'failed') message = m.favorites_action_failed();
  else if (outcome && outcome.id === saved?.id && outcome.value === saved.audience)
    message = m.settings_saved() + ' · ' + audienceLabel(outcome.value);
  else if (!ready || (!saved && !allowed)) message = m.favorites_content_unavailable();
  function go(next: string) {
    choose('');
    setCursor(next);
  }
  return (
    <Choices
      page={page}
      copies={copies}
      edit={ready && canUpdate && (!missing || saved?.audience === 'public') ? edit : undefined}
      copyPages={
        data && (cursor !== 'first' || data.next) ? (
          <div className="flex flex-wrap items-center gap-2 px-3 text-xs">
            {m.favorites_saved()}
            {cursor !== 'first' && (
              <Button className="ui-control" variant="ghost" onClick={() => go('first')}>
                {m.library_entries_first_page()}
              </Button>
            )}
            {data.next && (
              <Button className="ui-control" variant="ghost" onClick={() => go(data.next!)}>
                {m.favorites_next()}
              </Button>
            )}
          </div>
        ) : null
      }
      audience={
        !saved && ready && audience && canSave ? (
          <RecordAudienceField value={audience} onChange={setSelected} disabled={busy} />
        ) : undefined
      }
      create={
        canCreate && canChoose && canSave && !busy && enabled ? (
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
      select={choose}
      busy={busy}
      disabled={!allowed}
      message={message}
      retry={
        enabled && failed
          ? () => (cursor !== 'first' || (destination && query.data === 'missing') ? go('first') : void query.refetch())
          : undefined
      }
      cancel={() => onOpenChange(false)}
      confirm={() => {
        if (!allowed || !current() || mutation.busy) return;
        void mutation.run(saved ? { kind: 'remove', id: saved.id } : command, () => onOpenChange(false));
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
  copies,
  edit,
  copyPages,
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
  copies: Map<string, Copy>;
  edit?: ((value: RecordAudience) => void) | undefined;
  copyPages?: ReactNode;
  busy: boolean;
  disabled: boolean;
  message?: string | undefined;
  retry?: (() => void) | undefined;
  cancel: () => void;
  confirm: () => void;
}) {
  const group = useId();
  const selectedRow = useRef<HTMLInputElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (!restore.current || busy || !message) return;
    restore.current = false;
    selectedRow.current?.focus({ preventScroll: true });
  }, [busy, message]);
  const saved = copies.get(destination);
  const [removal, markRemoval] = useState<Copy>();
  const removing = saved && removal?.id === saved.id && removal.audience === saved.audience;
  const [draft, setDraft] = useState<{ id: string; value: RecordAudience }>();
  const change = saved && edit && draft?.id === saved.id && draft.value !== saved.audience ? draft.value : undefined;
  const identifyById = (id: string, title: string) =>
    id &&
    (title === m.library_archive_recovery_untitled() ||
      page.destinations.some((other) => other.id !== id && other.title === title));
  const shortId = (id: string) =>
    shortenIdentifier(
      id,
      page.destinations.map((item) => item.id),
    );
  const selectedTitle = destination
    ? page.destinations.find((row) => row.id === destination)?.title
    : m.favorites_heading();
  const row = ({ id, title }: Destination) => {
    const identify = identifyById(id, title);
    const Icon = id ? Folder : Bookmark;
    const copy = copies.get(id);
    const description = group + '-' + id;
    return (
      <label
        key={id}
        className="flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted has-checked:bg-accent has-checked:font-semibold has-focus-visible:inset-ring-2"
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 wrap-anywhere">
          <bdi>{title}</bdi>
          {identify && <bdi className="block text-xs font-normal text-muted-foreground">{shortId(id)}</bdi>}
        </span>
        {copy && (
          <span id={description} className="max-w-[45%] shrink-0 text-end text-xs font-medium text-muted-foreground">
            {m.favorites_saved()} · {audienceLabel(copy.audience)}
          </span>
        )}
        <input
          className="size-4 shrink-0 accent-primary"
          aria-label={identify ? title + ' ' + id : title}
          ref={id === destination ? selectedRow : undefined}
          aria-describedby={copy ? description : undefined}
          type="radio"
          name={group}
          value={id}
          checked={id === destination}
          onChange={() => {
            setDraft(undefined);
            markRemoval(undefined);
            select(id);
          }}
        />
      </label>
    );
  };
  return (
    <>
      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">{m.favorites_save_to()}</legend>
        {row({ id: '', title: m.favorites_heading() })}
        {copyPages}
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
      {removing && (
        <p role="status" className="border-t pt-3 text-sm wrap-anywhere">
          <span className="mb-1 block font-medium">
            <bdi>{selectedTitle}</bdi>
            {selectedTitle && identifyById(destination, selectedTitle) && (
              <>
                {' '}
                · <bdi>{shortId(destination)}</bdi>
              </>
            )}
            {' · '}
            {audienceLabel(saved.audience)}
          </span>
          {m.rw_personal_remove_note()}
        </p>
      )}
      {!removing && (audience || (saved && edit)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm font-medium">
          {m.library_record_visibility()}
          {saved && edit ? (
            <RecordAudienceField
              value={change ?? saved.audience}
              onChange={(value) => setDraft({ id: saved.id, value })}
              disabled={busy}
            />
          ) : (
            audience
          )}
        </div>
      )}
      {!removing && copies.size > (saved ? 1 : 0) ? (
        <p className="text-xs text-muted-foreground">{m.favorites_link_visibility()}</p>
      ) : null}
      {message && !change && (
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
        {saved && !change && (
          <Button
            className="ui-control me-auto"
            type="button"
            variant="outline"
            disabled={busy || disabled}
            aria-expanded={!!removing}
            onClick={() => markRemoval(removing ? undefined : saved)}
          >
            {removing ? m.rw_personal_undo() : m.favorites_unsave()}
          </Button>
        )}
        <Button className="ui-control" type="button" variant="ghost" onClick={cancel} disabled={busy}>
          {m.action_cancel()}
        </Button>
        {removing ? (
          <Button
            className="ui-control"
            type="button"
            variant="destructive"
            disabled={busy || disabled}
            onClick={confirm}
          >
            {m.rw_personal_confirm()}
          </Button>
        ) : change && edit ? (
          <Button
            className="ui-control"
            type="button"
            disabled={busy}
            onClick={() => {
              restore.current = true;
              setDraft(undefined);
              edit(change);
            }}
          >
            {m.settings_privacy_save_choice()}
          </Button>
        ) : !saved ? (
          <Button className="ui-control" type="button" disabled={busy || disabled} onClick={confirm}>
            {m.favorites_save()}
          </Button>
        ) : null}
      </div>
    </>
  );
}
