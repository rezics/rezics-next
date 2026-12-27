import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Archive, FolderInput } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { knowledgeControl, KnowledgeDetails, KnowledgeIdentity } from './workspace';
import { folderLimits, readFolder, type FolderSource } from './folder-source';
import { folderPlan } from './folder-plan';
import { folderDestination, FolderTransfer, type FolderDestination, type ImportStatus } from './folder-transfer';
import { FolderReview, PlannedPages } from './folder-review';

type Props = {
  notebookId: string;
  locale: string;
  viewer: string;
  csrfToken: string;
  current: () => boolean;
  subscribeRetirement: (retire: () => void) => () => void;
  refresh: () => void;
};

export function ImportFolder({ notebookId, viewer, csrfToken, current, subscribeRetirement, refresh, locale }: Props) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<FolderSource>();
  const [selected, select] = useState(new Set<string>());
  const [destination, setDestination] = useState<FolderDestination>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [transfer, setTransfer] = useState<FolderTransfer>();
  const [status, setStatus] = useState<ImportStatus>();
  const [progress, setProgress] = useState(0);
  const [retired, setRetired] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const zip = useRef<HTMLInputElement>(null);
  const start = useRef<HTMLDivElement>(null);
  const job = useRef<AbortController | null>(null);
  const lifetime = useRef(0);
  const steps = useMemo(
    () =>
      source && selected.size <= folderLimits.placements
        ? folderPlan(source.notes, selected, m.knowledge_folder_links())
        : [],
    [source, selected],
  );
  const active = !!status && ['writing', 'paused', 'retry'].includes(status);

  useLayoutEffect(() => {
    const retire = () => {
      lifetime.current++;
      job.current?.abort();
      setOpen(false);
      setRetired(true);
      setSource(undefined);
      select(new Set());
      setTransfer(undefined);
      setDestination(undefined);
    };
    const stop = subscribeRetirement(retire);
    return () => {
      lifetime.current++;
      job.current?.abort();
      stop();
    };
  }, [subscribeRetirement]);
  useLayoutEffect(() => {
    if (!active) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
  useLayoutEffect(() => {
    if (!open || (!source && !error)) return;
    start.current?.focus();
    start.current?.scrollIntoView({ block: 'nearest' });
  }, [source, destination, open, error, transfer, active]);

  function clear() {
    job.current?.abort();
    setSource(undefined);
    select(new Set());
    setError('');
    setDestination(undefined);
    setLoading(false);
  }

  function dismiss() {
    setOpen(false);
    if (active) transfer?.pause();
    else {
      clear();
      if (transfer) {
        setTransfer(undefined);
        setStatus(undefined);
        setProgress(0);
        refresh();
      }
    }
  }

  async function inspect(files: FileList | null, archive: boolean) {
    if (!files?.length) return;
    clear();
    const reader = new AbortController();
    job.current = reader;
    setLoading(true);
    try {
      if (files.length > folderLimits.entries) throw new RangeError();
      const result = await readFolder(Array.from(files), archive, reader.signal);
      if (!reader.signal.aborted && current()) setSource(result);
    } catch (e) {
      if (!reader.signal.aborted && current())
        setError(e instanceof RangeError ? m.notes_import_limit() : m.knowledge_restore_invalid());
    } finally {
      if (!reader.signal.aborted) setLoading(false);
    }
  }

  async function review() {
    if (!current()) return;
    const reader = new AbortController();
    job.current = reader;
    setError('');
    setLoading(true);
    const target = await folderDestination(notebookId, { viewer, csrfToken }).catch(() => null);
    if (reader.signal.aborted || !current()) return;
    setLoading(false);
    if (target) setDestination(target);
    else setError(m.knowledge_restore_unavailable());
  }

  function run() {
    if (!current() || !destination || !steps.length || steps.length > folderLimits.placements) return;
    const token = lifetime.current;
    const batch = transfer ?? new FolderTransfer(destination, steps, { viewer, csrfToken });
    setTransfer(batch);
    void batch.run(
      () => token === lifetime.current && current(),
      (next) => {
        setStatus(next);
        setProgress(batch.saved.size);
      },
    );
  }

  if (retired) return null;
  const oversized = selected.size > folderLimits.placements || steps.length > folderLimits.placements;
  const label = m.knowledge_folder_open();
  return (
    <>
      <Button
        ref={opener}
        className={knowledgeControl}
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FolderInput aria-hidden />
        {active ? m.knowledge_folder_resume() : label}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : dismiss())}
        title={label}
        description={<span className="sr-only">{m.notes_import_local()}</span>}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && (
          <div ref={start} tabIndex={-1} className="min-w-0 space-y-3 text-sm outline-none [overflow-wrap:anywhere]">
            {error && <p role="alert">{error}</p>}
            {!source && (
              <>
                <p>{m.notes_import_local()}</p>
                <p className="text-muted-foreground">{m.knowledge_folder_limits()}</p>
                <div className="flex flex-wrap gap-2">
                  <input
                    hidden
                    type="file"
                    multiple
                    ref={folder}
                    {...{ webkitdirectory: '' }}
                    onChange={(e) => {
                      void inspect(e.currentTarget.files, false);
                      e.currentTarget.value = '';
                    }}
                  />
                  <input
                    hidden
                    type="file"
                    accept=".zip"
                    ref={zip}
                    onChange={(e) => {
                      void inspect(e.currentTarget.files, true);
                      e.currentTarget.value = '';
                    }}
                  />
                  <Button className={knowledgeControl} onClick={() => folder.current?.click()}>
                    <FolderInput aria-hidden />
                    {m.knowledge_folder_choose()}
                  </Button>
                  <Button className={knowledgeControl} variant="outline" onClick={() => zip.current?.click()}>
                    <Archive aria-hidden />
                    {m.knowledge_folder_zip()}
                  </Button>
                </div>
              </>
            )}
            {source && !destination && (
              <>
                {!!source.notes.length && <p>{m.knowledge_page_import_literal()}</p>}
                <FolderReview source={source} selected={selected} change={select} />
                <footer className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t border-border bg-popover pt-2 shadow-[0_24px_0_var(--popover)]">
                  {oversized && <p role="alert">{m.knowledge_folder_large({ count: folderLimits.placements })}</p>}
                  <Button
                    className={knowledgeControl}
                    disabled={loading || !steps.length || oversized}
                    onClick={() => void review()}
                  >
                    {m.knowledge_folder_review({ count: selected.size })}
                  </Button>
                  <Button className={knowledgeControl} variant="ghost" onClick={clear}>
                    {m.notes_import_clear()}
                  </Button>
                </footer>
              </>
            )}
            {loading && <p role="status">{m.knowledge_restore_preparing()}</p>}
            {destination && (
              <>
                <h3 className="text-base font-semibold">
                  <bdi>{source?.name}</bdi> → <bdi>{destination.title}</bdi>
                </h3>
                {!transfer && (
                  <>
                    <p>{m.knowledge_folder_scope()}</p>
                    <KnowledgeDetails label={m.knowledge_workspace_notebook_details()}>
                      <dl className="space-y-2">
                        <KnowledgeIdentity
                          locale={locale}
                          label={m.knowledge_private_notebook_id()}
                          value={destination.notebookId}
                        />
                        <KnowledgeIdentity
                          locale={locale}
                          label={m.knowledge_private_subject()}
                          value={destination.subjectId}
                        />
                        <dt>{m.knowledge_private_licence()}</dt>
                        <dd>LicenseRef-rezics-terms</dd>
                      </dl>
                    </KnowledgeDetails>
                  </>
                )}
                {status && (
                  <div role="status" className="space-y-2">
                    <p className="font-medium">
                      {m.knowledge_folder_progress({ saved: progress, total: steps.length })}
                    </p>
                    {status === 'retry' && <p>{m.knowledge_folder_retry()}</p>}
                    {status === 'shared' && <p>{m.knowledge_memo_insert_shared()}</p>}
                    {(status === 'changed' || status === 'stopped') && <p>{m.knowledge_folder_stopped()}</p>}
                    {active && <p>{m.knowledge_folder_pause_hint()}</p>}
                    {status === 'writing' && (
                      <Button className={knowledgeControl} variant="outline" onClick={dismiss}>
                        {m.knowledge_folder_pause()}
                      </Button>
                    )}
                    {(status === 'retry' || status === 'paused') && (
                      <Button className={knowledgeControl} onClick={run}>
                        {status === 'retry' ? m.knowledge_private_retry_exact() : m.knowledge_folder_resume()}
                      </Button>
                    )}
                  </div>
                )}
                <PlannedPages steps={steps} transfer={transfer} status={status} />
                {!transfer && (
                  <div className="flex flex-wrap gap-2">
                    <Button className={knowledgeControl} onClick={run}>
                      {m.knowledge_folder_create({ count: steps.length })}
                    </Button>
                    <Button className={knowledgeControl} variant="ghost" onClick={() => setDestination(undefined)}>
                      {m.notes_transfer_back()}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
