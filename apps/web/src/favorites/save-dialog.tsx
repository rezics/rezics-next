import { useContinuousList } from '@rezics/ui/hooks/use-continuous-list';
import { FolderPlus } from 'lucide-react';
import { toast } from '@rezics/ui/toaster';
import type { CollectionTarget } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { LikeAction } from '../threads/like-action';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { privateReaderFingerprint } from '../moderation/private-reader-origin';
import { visibilityLabel } from '../library/collection-visibility-field';
import { useOperationAdmission } from '../kernel/exposure';
import { useFavoritesReader, type FavoritesReader } from './current';
import { useSaveDestinations } from './destinations';
import { placeResource } from './transport';

type Page = ReturnType<typeof useSaveDestinations>;
type List = Page['destinations'][number];
type Choice = List & { distinction?: string };
type Placements = {
  confirmed: ReadonlySet<string> | undefined;
  added: (list: Choice) => void;
};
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
  const reader = useFavoritesReader();
  const scope = JSON.stringify([reader?.id, target.family, target.id]);
  const [placed, setPlaced] = useState<{ scope: string; ids: Set<string> }>();
  const notice = useRef<string | null>(null);
  useLayoutEffect(
    () => () => {
      if (notice.current) toast.close(notice.current);
      notice.current = null;
    },
    [scope],
  );
  // Confirm only successful additions in this visit. A receipt cannot establish the total in the collection.
  const confirmed = placed?.scope === scope ? placed.ids : undefined;
  function added(list: Choice) {
    if (!current()) return;
    setPlaced({ scope, ids: new Set(confirmed).add(list.id) });
    if (notice.current) toast.close(notice.current);
    notice.current = toast.add({
      type: 'success',
      title: m.library_subject_collection_added(),
      description: (
        <>
          <bdi>{list.title}</bdi>
          {list.distinction && <bdi> {list.distinction}</bdi>} · {visibilityLabel(list.visibility)}
        </>
      ),
    });
    onOpenChange(false);
  }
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
                confirmed={confirmed}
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
                    added(list);
                  }
                }}
              />
            ) : (
              <Picker
                key={scope}
                {...visit}
                reader={reader}
                confirmed={confirmed}
                added={added}
                busy={busy}
                setBusy={setBusy}
              />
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
  reader,
  confirmed,
  added,
}: Visit & Placements & { reader: FavoritesReader | null; busy: boolean; setBusy: (value: boolean) => void }) {
  const admitted = useOperationAdmission('collection_member.create', undefined, true) === 'available';
  const canCreate = useOperationAdmission('collection.create', undefined, true) === 'available';
  const page = useSaveDestinations(reader, admitted, target.family === 'subject' ? target.id : undefined);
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
  async function submit(list: Choice) {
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
        added(list);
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
      confirmed={confirmed}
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
  confirmed,
}: {
  confirmed: Placements['confirmed'];
  create?: (() => void) | undefined;
  page: Pick<Page, 'destinations' | 'loading' | 'failed' | 'retry' | 'next' | 'append'>;
  busy: boolean;
  error?: PlacementFailure | undefined;
  cancel: () => void;
  submit: (list: Choice) => void;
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
  const peers = identityPeers(
    page.destinations,
    (row) => row.id,
    (row) => [row.title, row.visibility],
  );
  function distinction(list: List) {
    const matches = peers.get(list.id);
    return matches || list.title === m.library_archive_recovery_untitled()
      ? shortenIdentifier(list.id, matches)
      : undefined;
  }
  function identifier(list: List) {
    const label = distinction(list);
    return label ? (
      <bdi dir="ltr" className="ms-1 font-mono text-xs text-muted-foreground">
        {label}
      </bdi>
    ) : null;
  }
  const included = (list: List) => list.included || confirmed?.has(list.id);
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
                {included(list) && (
                  <span className="block text-xs text-muted-foreground">
                    {list.included ? m.library_subject_chooser_included() : m.favorites_added_here()}
                  </span>
                )}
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
          <p>{m.favorites_destinations_empty()}</p>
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
              : m.library_visibility_private_note()}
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
          <Button
            disabled={busy}
            onClick={() => {
              const label = distinction(selected);
              submit(label ? { ...selected, distinction: label } : selected);
            }}
          >
            {error === 'uncertain'
              ? m.library_collection_add_retry_action()
              : included(selected)
                ? m.library_subject_chooser_repeat()
                : m.library_subject_add_confirm()}
          </Button>
        )}
      </div>
    </div>
  );
}
