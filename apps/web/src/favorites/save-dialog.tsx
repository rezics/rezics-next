import { useContinuousList } from '@rezics/ui/hooks/use-continuous-list';
import { FolderPlus } from 'lucide-react';
import { toast } from '@rezics/ui/toaster';
import type { CollectionTarget } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { LikeAction } from '../threads/like-action';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { privateReaderFingerprint } from '../moderation/private-reader-origin';
import { visibilityLabel } from '../library/collection-visibility-field';
import { useOperationAdmission } from '../kernel/exposure';
import { useFavoritesReader } from './current';
import { useSaveDestinations } from './destinations';
import { placeResource } from './transport';

type Page = ReturnType<typeof useSaveDestinations>;
type List = Page['destinations'][number];
export const SavedPagesContext = createContext<{
  destinations: List[];
  saved: ReadonlyMap<string, 'private' | 'public'>;
  change(key: string, audience?: 'private' | 'public'): void;
  add(list: string, target: CollectionTarget): void;
} | null>(null);
type PlacementFailure = 'changed' | 'closed' | 'full' | 'uncertain';
type Visit = { target: CollectionTarget; current: () => boolean; onOpenChange: (open: boolean) => void };

export function AddToCollection({
  target,
  source,
  current,
  disabled = false,
  compact = false,
}: Omit<Visit, 'onOpenChange'> & { source: string; disabled?: boolean; compact?: boolean }) {
  const [open, setOpen] = useState<boolean>();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={trigger}
        variant="ghost"
        size="sm"
        type="button"
        className={compact ? 'ui-control-sm px-2 sm:px-3' : 'ui-control-sm col-span-2'}
        aria-label={m.favorites_save_to()}
        title={m.favorites_save_to()}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          if (current()) setOpen(true);
        }}
      >
        <FolderPlus aria-hidden />
        {!compact && m.favorites_save_to()}
      </Button>
      {open !== undefined && (
        <SaveDialog
          source={source}
          open={open}
          onOpenChange={setOpen}
          target={target}
          current={current}
          triggerRef={trigger}
        />
      )}
    </>
  );
}

export function SaveDialog({
  source,
  triggerRef,
  open,
  ...visit
}: Visit & { source?: string | undefined; triggerRef: RefObject<HTMLButtonElement | null>; open: boolean }) {
  const fixture = useContext(SavedPagesContext);
  const preview = visit.target.family === 'thread' || visit.target.family === 'post' ? null : fixture;
  const { target, current, onOpenChange } = visit;
  const [busy, setBusy] = useState(false);
  const render = (like?: ReactNode, editing = false) => (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent
        finalFocus={triggerRef}
        className="max-h-[90dvh] min-w-0 max-w-md grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto"
        showCloseButton={false}
      >
        <DialogTitle>{editing ? m.library_manage_likes() : m.favorites_save_to()}</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {source && <bdi className="line-clamp-3 font-medium text-foreground">{source}</bdi>}
          {!editing && m.favorites_choose_destination()}
        </DialogDescription>
        <div hidden={editing}>
          {open &&
            (preview ? (
              <Choices
                page={{
                  destinations: preview.destinations,
                  loading: false,
                  failed: false,
                  retry: () => {},
                }}
                busy={false}
                cancel={() => onOpenChange(false)}
                submit={(list) => {
                  if (current()) {
                    preview.add(list.id, target);
                    onOpenChange(false);
                  }
                }}
              />
            ) : (
              <Picker {...visit} busy={busy} setBusy={setBusy} />
            ))}
        </div>
        {!busy && like}
      </DialogContent>
    </Dialog>
  );
  if (preview || (target.family !== 'thread' && target.family !== 'post')) return render();
  return <LikeAction target={{ kind: target.family, id: target.id }} current={current} savePanel={{ open, render }} />;
}

function Picker({
  target,
  current,
  onOpenChange,
  busy,
  setBusy,
}: Visit & { busy: boolean; setBusy: (value: boolean) => void }) {
  const reader = useFavoritesReader();
  const admitted = useOperationAdmission('collection_member.create', undefined, true) === 'available';
  const canCreate = useOperationAdmission('collection.create', undefined, true) === 'available';
  const page = useSaveDestinations(reader, admitted);
  const creating = useRef(false);
  useEffect(() => {
    function refresh() {
      if (creating.current && reader?.current() && current()) {
        creating.current = false;
        page.restart();
      }
    }
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [reader, current, page]);
  const pending = useRef(false);
  const retry = useRef<string | null>(null);
  const [error, setError] = useState<PlacementFailure>();
  async function submit(list: List) {
    if (pending.current || !admitted || !reader?.csrfToken || !reader.current() || !current()) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const csrfFingerprint = await privateReaderFingerprint(reader.csrfToken);
      if (!reader.current() || !current()) return;
      const result = await placeResource({
        headers: { 'x-csrf-token': reader.csrfToken },
        data: {
          target,
          subject: reader.subject,
          csrfFingerprint,
          collectionId: list.id,
          expectedVisibility: list.visibility,
          idempotencyKey: (retry.current ??= crypto.randomUUID()),
        },
      });
      if (!reader.current() || !current()) return;
      if (result === 'added') {
        toast.add({ title: m.library_subject_collection_added() });
        onOpenChange(false);
        return;
      }
      if (result === 'changed' || result === 'closed' || result === 'full') {
        retry.current = null;
        page.restart();
        setError(result);
      } else setError('uncertain');
    } catch {
      if (reader.current() && current()) setError('uncertain');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Choices
      create={
        canCreate
          ? () => {
              creating.current = true;
            }
          : undefined
      }
      page={{
        ...page,
        destinations: page.destinations.filter((list) => target.family !== 'collection' || list.id !== target.id),
      }}
      busy={busy}
      error={error}
      cancel={() => onOpenChange(false)}
      submit={submit}
    />
  );
}

function Choices({
  page,
  busy,
  error,
  cancel,
  submit,
  create,
}: {
  create?: (() => void) | undefined;
  page: Pick<Page, 'destinations' | 'loading' | 'failed' | 'retry' | 'next' | 'append'>;
  busy: boolean;
  error?: PlacementFailure | undefined;
  cancel: () => void;
  submit: (list: List) => void;
}) {
  const [choice, select] = useState<List>();
  const region = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const enabled = !busy && error !== 'uncertain' && !page.failed && !page.loading;
  function append() {
    const list = region.current;
    // The picker scrolls inside the dialog. Its own edge can still be far below the visible rows.
    if (enabled && list && list.scrollHeight - list.scrollTop - list.clientHeight <= 96) page.append?.();
  }
  useContinuousList({
    region,
    edge,
    enabled,
    automatic: true,
    next: page.next,
    onNext: append,
    rowAttribute: 'data-list-id',
  });
  const titles = new Set<string>();
  const ambiguous = new Set([m.library_archive_recovery_untitled()]);
  for (const { title } of page.destinations) {
    if (titles.has(title)) ambiguous.add(title);
    titles.add(title);
  }
  const ids = page.destinations.map((row) => row.id);
  function identifier(list: List) {
    return ambiguous.has(list.title) ? <bdi className="ms-1 text-xs">{shortenIdentifier(list.id, ids)}</bdi> : null;
  }
  const selected = page.destinations.find((row) => row === choice);
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <fieldset disabled={busy || error === 'uncertain'} className="min-w-0">
        <legend className="sr-only">{m.library_subject_chooser_heading()}</legend>
        <div ref={region} onScroll={append} className="max-h-[35dvh] overflow-y-auto">
          {page.destinations.map((list) => (
            <label
              data-list-id={list.id}
              key={list.id}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-muted has-checked:bg-accent has-focus-visible:inset-ring-2"
            >
              <input
                type="radio"
                name="collection"
                checked={selected === list}
                onChange={() => select(list)}
                className="size-4 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <bdi>{list.title}</bdi>
                {identifier(list)}
              </span>
              <span className="text-muted-foreground">{visibilityLabel(list.visibility)}</span>
            </label>
          ))}
          <div ref={edge} aria-hidden className="h-px" />
        </div>
        {page.loading ? (
          <p role="status">{m.favorites_checking_content()}</p>
        ) : page.failed ? (
          <p role="alert">
            {m.library_collections_read_failed()}{' '}
            <Button variant="link" onClick={page.retry}>
              {m.status_retry()}
            </Button>
          </p>
        ) : !page.next && !page.destinations.length ? (
          <p>{m.library_subject_chooser_empty_page()}</p>
        ) : null}
      </fieldset>
      {selected && (
        <p role="status" className="border-t pt-3 wrap-anywhere">
          <strong>
            <bdi>{selected.title}</bdi>
            {identifier(selected)} · {visibilityLabel(selected.visibility)}
          </strong>
          <br />
          {selected.visibility === 'public'
            ? m.library_visibility_public_note()
            : selected.visibility === 'unlisted'
              ? m.library_visibility_unlisted_note()
              : null}
        </p>
      )}
      {error && (
        <p role="alert">
          {error === 'full'
            ? m.library_collection_full()
            : error === 'changed'
              ? m.library_subject_add_destination_changed()
              : m.favorites_action_failed()}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!selected && create && (
          <a
            href={'/' + getLocale() + '/collections/new'}
            onClick={create}
            target="_blank"
            rel="noopener noreferrer"
            className="me-auto underline"
          >
            {m.library_collection_new()}
            <span className="sr-only">{m.books_catalogue_new_tab()}</span>
          </a>
        )}
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          {m.action_cancel()}
        </Button>
        {selected && (
          <Button disabled={busy} onClick={() => selected && submit(selected)}>
            {error === 'uncertain' ? m.library_collection_add_retry_action() : m.library_subject_add_confirm()}
          </Button>
        )}
      </div>
    </div>
  );
}
