import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../../search/visited-pages';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { CollectionAdmission } from '../reader/collection-current-admission';
import type { CollectionDestination } from '../reader/collection-read';
import { appendPlanEntry, planLists, reviewPlanList } from './commands';
import { planLimit, type PlanEntry } from './contract';
import { planCopy } from './copy';

export type ComparisonPlan = {
  labels: string[];
  assignment: string;
  editions: { id: string; label: string }[];
  verify: () => Promise<boolean>;
};
type Page = NonNullable<Awaited<ReturnType<typeof planLists>>>;
type Run = {
  target: CollectionDestination;
  order: number[];
  added: number;
  pending?: string;
  stale?: 'waiting' | 'retry';
};

export function AppendPlan({
  viewer,
  plan,
  comparison,
  admission,
  disabled,
}: {
  viewer: string;
  plan: PlanEntry[];
  comparison: ComparisonPlan;
  admission: CollectionAdmission;
  disabled: boolean;
}) {
  const locale = getLocale();
  const copy = planCopy[locale];
  const router = useRouter();
  const opener = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [page, setPage] = useState<Page & { pages: CursorPage[] }>();
  const [run, setRun] = useState<Run>();
  const [error, setError] = useState('');
  const permitted = () =>
    admission.current('collection.list') &&
    admission.current('collection.get') &&
    admission.current('collection_member.create');
  useVisibleRead(run, open && !busy && run?.stale === 'waiting' && permitted() ? 0 : null, () => {
    if (run?.stale === 'waiting' && permitted()) review(run.target.id);
  });
  if (!permitted()) return null;
  const done = run && run.added === run.order.length;
  function token() {
    const csrf = admission.csrf('collection_member.create');
    if (!csrf || !permitted()) throw new Error('Plan visit ended');
    return { 'X-CSRF-Token': csrf };
  }
  async function perform(action: () => Promise<void>) {
    if (lock.current || !permitted()) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch {
      if (admission.retained()) setError(m.error_message());
    } finally {
      lock.current = false;
      if (admission.retained()) {
        setBusy(false);
        requestAnimationFrame(() => status.current?.focus());
      }
    }
  }

  function browse(pages: CursorPage[] = firstCursorPage()) {
    const cursor = pages.at(-1)?.cursor ?? null;
    void perform(async () => {
      setPage(undefined);
      const result = await planLists({ data: { viewer, title: title.trim(), cursor }, headers: token() });
      if (!permitted()) return;
      if (!result) setError(m.library_collections_read_failed());
      else setPage({ ...result, pages });
    });
  }

  function review(collectionId: string) {
    void perform(async () => {
      // A refusal or a recovered append permits one destination read. Keep a failed read deliberate.
      if (run?.stale === 'waiting') setRun({ ...run, stale: 'retry' });
      const target = await reviewPlanList({ data: { viewer, collectionId }, headers: token() });
      if (!permitted()) return;
      if (!target || target.id !== collectionId) {
        setError(copy.changed);
        return;
      }
      setRun({ target, order: run?.order ?? plan.map((_, i) => i), added: run?.added ?? 0 });
    });
  }

  async function append(start: Run) {
    let current = start;
    if (!current.pending && !(await comparison.verify())) {
      if (admission.retained()) setError(copy.changed);
      return;
    }
    while (current.added < current.order.length && permitted()) {
      const { target, added, order, pending } = current;
      // Position owns the key, including an intentional second copy of exactly the same placement.
      const key = pending ?? crypto.randomUUID();
      const headers = token();
      const entry = plan[order[added]!]!;
      setRun({ ...current, pending: key });
      const result = await appendPlanEntry({
        data: { viewer, collectionId: target.id, revision: target.revision, entry, idempotencyKey: key },
        headers,
      });
      if (!admission.retained()) return;
      if (!result.ok || !result.revision) {
        // A refusal before receipt lookup cannot prove that the original request failed.
        if (
          !result.ok &&
          result.reason !== 'unavailable' &&
          (!pending || result.reason === 'conflict' || result.reason === 'full')
        ) {
          setRun({ target, order, added, stale: result.reason === 'conflict' ? 'waiting' : 'retry' });
          setError(result.reason === 'full' ? m.library_collection_full() : copy.changed);
        }
        return;
      }
      current = { target: { ...target, revision: result.revision }, order, added: added + 1 };
      setRun(current);
      // Retry settles only the uncertain step. Review the untouched suffix before starting more writes.
      if (pending && current.added < order.length) {
        setRun({ ...current, stale: 'waiting' });
        return;
      }
    }
  }
  const ids = page?.lists.map((item) => item.id);
  const peers = identityPeers(
    plan,
    (item) => item.destination.statement,
    (_item, index) => [comparison.labels[index]],
  );
  const href = run ? '/' + locale + '/collections/' + run.target.id : '';
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="ui-control max-w-full whitespace-normal"
        disabled={disabled}
        ref={opener}
        aria-haspopup={done ? undefined : 'dialog'}
        aria-expanded={open}
        onClick={() => {
          if (done) {
            void router.navigate({ href });
            return;
          }
          setOpen(true);
          if (!run) browse();
        }}
      >
        {done ? copy.open : copy.append}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!lock.current) setOpen(next);
        }}
        title={copy.append}
        description={copy.appendScope}
        closeLabel={m.library_entry_reading_close()}
        finalFocus={() => opener.current ?? false}
      >
        <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
          {!run && (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                browse();
              }}
            >
              <Input
                className="ui-control min-w-0"
                type="search"
                value={title}
                disabled={busy}
                maxLength={200}
                placeholder={m.library_collections_prefix()}
                aria-label={m.library_collections_search()}
                onChange={(e) => {
                  setTitle(e.currentTarget.value);
                  setPage(undefined);
                  setError('');
                }}
              />
              <Button className="ui-control" type="submit" disabled={busy}>
                {m.search_submit()}
              </Button>
            </form>
          )}
          <div ref={status} tabIndex={-1} className="space-y-1 rounded-sm focus-visible:outline-offset-2">
            {run && (
              <p className="font-medium">
                <bdi>{run.target.title}</bdi> · <code className="text-xs">{shortenIdentifier(run.target.id, ids)}</code>
              </p>
            )}
            <div role="status" className="text-muted-foreground">
              {run && (
                <p>
                  {run.added || run.pending
                    ? m.library_collection_paste_added() + ' · ' + run.added + ' / ' + run.order.length
                    : m.library_collection_selection_count({ count: run.order.length })}
                </p>
              )}
              {busy && (run?.pending ? m.library_collection_save_pending() : m.discovery_loading())}
              {!run && page?.lists.length === 0 && copy.noList}
            </div>
            {error && <p role="alert">{error}</p>}
            {!busy && run?.pending && <p role="alert">{m.collection_save_unknown_help()}</p>}
          </div>
          {!run && page && (
            <>
              <ul className="divide-y">
                {page.lists.map((item) => (
                  <li key={item.id}>
                    <Button
                      className="ui-control w-full h-auto justify-between gap-2 py-2 text-start whitespace-normal"
                      variant="ghost"
                      disabled={busy}
                      type="button"
                      onClick={() => review(item.id)}
                    >
                      <bdi>{item.title}</bdi>
                      <code className="text-xs text-muted-foreground">{shortenIdentifier(item.id, ids)}</code>
                    </Button>
                  </li>
                ))}
              </ul>
              <VisitedPageNavigation
                section={m.library_collections_search()}
                busy={busy}
                {...cursorPageNavigation(page.pages, page.next, browse)}
              />
            </>
          )}
          {run && (
            <>
              <div className="flex flex-wrap gap-2">
                {done || run.stale === 'waiting' ? null : run.stale ? (
                  <Button
                    type="button"
                    className="ui-control h-auto max-w-full whitespace-normal py-2"
                    disabled={busy}
                    onClick={() => review(run.target.id)}
                  >
                    {copy.reviewRest}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className="ui-control h-auto max-w-full whitespace-normal py-2"
                    disabled={busy}
                    onClick={() => perform(() => append(run))}
                  >
                    {run.pending && !busy
                      ? m.library_collection_add_retry_action()
                      : run.added
                        ? copy.addRest
                        : copy.appendConfirm}
                  </Button>
                )}
                {!run.pending && !run.added && (
                  <Button
                    type="button"
                    className="ui-control"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setRun(undefined);
                      setError('');
                    }}
                  >
                    {m.library_collection_cancel()}
                  </Button>
                )}
                {done ? (
                  <Button
                    type="button"
                    className="ui-control"
                    disabled={busy}
                    onClick={() => void router.navigate({ href })}
                  >
                    {copy.open}
                  </Button>
                ) : (
                  (run.added > 0 || run.pending) &&
                  !busy && (
                    <a
                      className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.open}
                      <span className="sr-only">{m.books_catalogue_new_tab()}</span>
                    </a>
                  )
                )}
              </div>
              <ol className="divide-y">
                {run.order.map((i, index) => (
                  <li key={index} className="flex min-w-0 items-center gap-3 py-2">
                    <span className="text-muted-foreground tabular-nums">{index + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <bdi>{comparison.labels[i]}</bdi>
                      {peers.has(plan[i]!.destination.statement) && (
                        <span className="block text-xs text-muted-foreground">
                          {m.catalogue_statement_id()} ·{' '}
                          {shortenIdentifier(plan[i]!.destination.statement, peers.get(plan[i]!.destination.statement))}
                        </span>
                      )}
                    </div>
                    {index < run.added ? (
                      <span>{m.library_collection_paste_added()}</span>
                    ) : run.pending && index === run.added ? (
                      <span>{busy ? '…' : m.collection_save_unknown()}</span>
                    ) : (
                      !run.added &&
                      !run.pending &&
                      !run.stale &&
                      (index >= plan.length ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="ui-control max-w-[42%] h-auto py-2 whitespace-normal"
                          aria-label={m.library_remove() + ' · ' + (index + 1) + ' · ' + comparison.labels[i]}
                          disabled={busy}
                          onClick={() => setRun({ ...run, order: run.order.filter((_, j) => j !== index) })}
                        >
                          {m.library_remove()}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          className="ui-control max-w-[42%] h-auto py-2 whitespace-normal"
                          aria-label={copy.repeatStep + ' · ' + (index + 1) + ' · ' + comparison.labels[i]}
                          disabled={busy || run.order.length >= planLimit}
                          onClick={() => setRun({ ...run, order: [...run.order, i] })}
                        >
                          {copy.repeatStep}
                        </Button>
                      ))
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
