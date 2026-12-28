import { useLayoutEffect, useMemo, useRef, useState, useId } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ImportAction as Button, ImportCheck } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { useLibraryWorkspaceAdmission } from '../application';
import { ExistingLabelPicker } from '../existing-label-picker';
import type { VndbVisit } from '../personal-list-import/visit';
import type { LibraryLabelSummary } from '../subject-labels.ts';
import type { Decisions } from './decisions';
import { GOODREADS_PAGE_SIZE as size } from './limits';
import { useGoodreadsPort } from './port';
import type { Receipt, SourceEvidence } from './progress-file';
import { assignLabel, reviewLabels, type LabelRow } from './shelf-labels';

const operations = [
  'library_import_goodreads.preview',
  'library_label.list',
  'library_label.assignment_list',
  'library_label.assign',
] as const;
type Props = {
  source: SourceEvidence;
  decisions: Decisions;
  visit: VndbVisit;
  lock: (busy: boolean) => void;
  disabled: boolean;
};

function status(row: LabelRow) {
  switch (row.status) {
    case 'add':
      return m.library_selected_labels_add();
    case 'assigned':
      return m.library_selected_labels_assigned();
    case 'present':
      return m.library_selected_labels_present();
    case 'failed':
      return m.library_selected_labels_read_failed();
    case 'capacity':
      return m.library_subject_label_restore_capacity();
    case 'changed':
      return m.library_selected_labels_conflict();
    case 'unknown':
      return m.library_selected_labels_unknown();
    case 'verify':
      return m.library_label_unconfirmed();
    case 'unsent':
      return m.library_selection_not_attempted();
  }
}

function edition(item: Receipt, source: SourceEvidence) {
  const author = source.author(item);
  return (
    <span className="grid min-w-0 flex-1 gap-1 text-sm wrap-anywhere">
      <span>
        {m.rwimportjump_position({ position: item.ordinal + 1 })} · <bdi>{item.title}</bdi>
      </span>
      <span className="text-muted-foreground">
        {author && (
          <>
            <bdi>{author}</bdi> ·{' '}
          </>
        )}
        {item.title !== item.edition.label && (
          <>
            <bdi>{item.edition.label}</bdi> ·{' '}
          </>
        )}
        {item.state}
      </span>
    </span>
  );
}

export function CustomShelves({ source, decisions, visit, disabled, lock }: Props) {
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const receipts = useMemo(
    () =>
      [...decisions.values()]
        .filter(
          (item): item is Receipt =>
            (item.kind === 'applied' || item.kind === 'retained') && source.shelves.has(item.ordinal),
        )
        .sort((a, b) => a.ordinal - b.ordinal),
    [decisions, source],
  );
  const current = () =>
    visit.current() && store.read() === value && store.headers(visit.subject)?.['x-csrf-token'] === visit.csrfToken;
  if (!receipts.length || value.subject !== visit.subject || !value.allowed.every(Boolean) || !current()) return null;
  function close() {
    if (!pending.current) setOpen(false);
  }
  function processing(active: boolean) {
    pending.current = active;
    lock(active);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      onOpenChangeComplete={(next) => {
        if (!next && current()) trigger.current?.scrollIntoView({ block: 'nearest' });
      }}
    >
      <DialogTrigger
        ref={trigger}
        className="scroll-my-24"
        render={<Button type="button" variant="outline" disabled={disabled} />}
      >
        {m.library_goodreads_shelf_open()}
      </DialogTrigger>
      {open && (
        <ShelfChoices key={value.dispatch.join('-')} {...{ source, receipts, visit, current, close, processing }} />
      )}
    </Dialog>
  );
}

function ShelfChoices({
  source,
  receipts,
  visit,
  current,
  close,
  processing,
}: {
  source: SourceEvidence;
  receipts: Receipt[];
  visit: VndbVisit;
  current: () => boolean;
  close: () => void;
  processing: (active: boolean) => void;
}) {
  const port = useGoodreadsPort();
  const id = useId();
  const live = useRef(false);
  const working = useRef(false);
  const release = useRef(processing);
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [query, search] = useState('');
  const [page, move] = useState(1);
  const [shelf, choose] = useState('');
  const [label, pick] = useState<LibraryLabelSummary | null>(null);
  const [selected, select] = useState<Receipt[]>([]);
  const [review, show] = useState<LabelRow[]>();
  const [done, finish] = useState(false);
  const [failed, fail] = useState(false);
  const names = useMemo(() => {
    const groups = new Map<string, number>();
    for (const item of receipts)
      for (const name of source.shelves.get(item.ordinal)!) groups.set(name, (groups.get(name) ?? 0) + 1);
    return [...groups];
  }, [source, receipts]);
  const matches = names.filter(([name]) => name.toLowerCase().includes(query.toLowerCase()));
  const eligible = receipts.filter((item) => source.shelves.get(item.ordinal)!.includes(shelf));
  const start = (page - 1) * size;
  const pages = Math.ceil((shelf ? eligible : matches).length / size);
  const ready = review?.filter((row) => row.status === 'add') ?? [];
  const retry = review?.find((row) => row.status === 'unknown' || row.status === 'verify');
  const active = () => live.current && current();

  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (working.current) release.current(false);
    };
  }, []);
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [shelf, page, !!review, done]);

  function changeShelf(name: string) {
    choose(name);
    select([]);
    pick(null);
    move(1);
  }

  async function run(mode: 'review' | 'apply' | 'retry') {
    if (working.current || !active() || !shelf || !label || !selected.length) return;
    working.current = true;
    processing(true);
    setBusy(true);
    fail(false);
    const ctx = { source, shelf, label, visit, port, current: active };
    try {
      if (mode === 'review') {
        const rows = await reviewLabels(ctx, selected);
        if (active() && rows.length) show(rows);
        else if (active()) fail(true);
        return;
      }
      if (!review) return;
      // Stop at the first unresolved assignment. Retrying it never sends the remaining rows.
      const results = review.map((row) => (row.status === 'add' ? { ...row, status: 'unsent' as const } : row));
      for (const row of mode === 'retry' ? (retry ? [retry] : []) : ready) {
        if (!active()) return;
        const result = await assignLabel(ctx, row);
        if (!active()) return;
        results[review.indexOf(row)] = result;
        show([...results]);
        if (result.status !== 'assigned' && result.status !== 'present') break;
      }
      finish(true);
    } catch {
      if (active()) fail(true);
    } finally {
      working.current = false;
      if (live.current) {
        processing(false);
        setBusy(false);
      }
    }
  }

  const pager = (
    <CataloguePageNavigation
      page={page}
      pages={pages}
      onPageChange={move}
      disabled={busy}
      labels={{
        navigation: m.library_goodreads_shelves(),
        previous: m.library_import_previous_page(),
        next: m.library_next_page(),
        page: (number) => m.library_import_numbered_page({ number }),
      }}
    />
  );
  const reference = (item: Receipt) => (
    <ResourceIdentifier
      label={m.content_edition_id()}
      value={item.targetId}
      preview={item.edition.preview}
      peers={selected.map((item) => item.targetId)}
    />
  );
  return (
    <DialogContent
      showCloseButton={false}
      className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto p-4 wrap-anywhere sm:max-w-xl sm:p-6"
    >
      <div className="space-y-1">
        <DialogTitle ref={heading} tabIndex={-1} className="outline-none">
          {done
            ? m.library_selected_labels_results()
            : review
              ? m.library_anilist_labels_reviewed()
              : m.library_goodreads_shelf_open()}
        </DialogTitle>
        <DialogDescription>
          {review ? m.library_goodreads_shelf_scope() : m.library_goodreads_shelf_help()}
        </DialogDescription>
      </div>
      {!shelf ? (
        <div className="space-y-2">
          {names.length > size && (
            <Input
              aria-label={m.library_goodreads_shelves()}
              placeholder={m.library_goodreads_shelves()}
              type="search"
              value={query}
              onChange={(event) => {
                search(event.target.value);
                move(1);
              }}
            />
          )}
          <ul className="divide-y border-y">
            {matches.slice(start, start + size).map(([name, count]) => (
              <li key={name}>
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control h-auto w-full justify-between gap-3 px-1 py-2 text-start whitespace-normal"
                  onClick={() => changeShelf(name)}
                >
                  <bdi className="min-w-0 whitespace-pre-wrap wrap-anywhere">{name}</bdi>
                  <span className="text-muted-foreground tabular-nums">{count}</span>
                </Button>
              </li>
            ))}
          </ul>
          {!matches.length && <p role="status">{m.library_goodreads_shelf_empty()}</p>}
          {pager}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium whitespace-pre-wrap">
              {m.library_goodreads_shelves()} · <bdi>{shelf}</bdi>
            </span>
            {!review && (
              <Button type="button" variant="link" disabled={busy} onClick={() => changeShelf('')}>
                {m.library_goodreads_shelf_change()}
              </Button>
            )}
            {review && label && (
              <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                <span>
                  → <bdi>{label.name}</bdi>
                </span>
                <ResourceIdentifier label={m.library_anilist_labels_native_label()} value={label.id} />
              </span>
            )}
          </div>
          {review ? (
            <ul className="divide-y border-y">
              {review.map((row) => (
                <li key={row.item.ordinal} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-x-2">
                    {edition(row.item, source)}
                    {reference(row.item)}
                  </div>
                  <p className="font-medium">{status(row)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
              <ExistingLabelPicker selectedId={label?.id ?? ''} selectedLabel={label} onChange={pick} />
              {label && (
                <>
                  <p role="status">
                    {m.library_archive_recovery_selection_count({ count: selected.length, maximum: size })}
                  </p>
                  <ul className="divide-y border-y">
                    {eligible.slice(start, start + size).map((item) => {
                      const checked = selected.includes(item);
                      return (
                        <li key={item.ordinal} className="flex flex-wrap items-center gap-2 py-2">
                          <div className="min-w-0 flex-1 basis-40">
                            <ImportCheck
                              id={id + item.ordinal}
                              checked={checked}
                              disabled={
                                !checked &&
                                (selected.length >= size || selected.some((other) => other.targetId === item.targetId))
                              }
                              label={edition(item, source)}
                              onToggle={(on) =>
                                select(on ? [...selected, item] : selected.filter((other) => other !== item))
                              }
                            />
                          </div>
                          {reference(item)}
                        </li>
                      );
                    })}
                  </ul>
                  {pager}
                </>
              )}
            </fieldset>
          )}
        </>
      )}
      {failed && <p role="alert">{m.library_selected_labels_read_failed()}</p>}
      {busy && <p role="status">{m.library_selected_labels_rechecking()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {shelf && label && !review && (
          <Button type="button" disabled={busy || !selected.length} onClick={() => run('review')}>
            {m.library_anilist_labels_review()}
          </Button>
        )}
        {review && !done && ready.length > 0 && (
          <Button type="button" disabled={busy} onClick={() => run('apply')}>
            {m.library_selected_labels_apply()} · {ready.length}
          </Button>
        )}
        {retry && (
          <Button type="button" disabled={busy} onClick={() => run('retry')}>
            {retry.status === 'unknown' ? m.library_selected_labels_retry() : m.library_anilist_labels_read()}
          </Button>
        )}
        {review && !retry && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              show(undefined);
              finish(false);
              fail(false);
            }}
          >
            {m.library_menu_back()}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={busy} onClick={close}>
          {m.library_destination_close()}
        </Button>
      </div>
    </DialogContent>
  );
}
