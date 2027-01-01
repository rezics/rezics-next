import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Archive, FolderInput } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { knowledgeControl, KnowledgeDetails, KnowledgeIdentity } from './workspace';
import { folderLimits, readFolder, returningFolder, type FolderSource } from './folder-source';
import { folderPlan } from './folder-plan';
import { folderDestination, FolderTransfer, type FolderDestination, type ImportStatus } from './folder-transfer';
import { prepareFolderRecord, readFolderRecord, withReceipts, type FolderRecord } from './folder-record';
import { FolderComparison } from './folder-comparison';
import {
  checkFolderPages,
  currentFolderTargets,
  recoverFolder,
  SharedFolder,
  type FolderCheck,
  type FolderReadWindow,
  type FolderRecovery,
} from './folder-recovery';
import { RecordPicker, RecordDownload, RecoverySummary } from './folder-return';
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

type Check = { scan: FolderCheck; window: FolderReadWindow; source: FolderSource; keepSelection: boolean };

export function ImportFolder({ notebookId, viewer, csrfToken, current, subscribeRetirement, refresh, locale }: Props) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<FolderSource>();
  const [recovery, setRecovery] = useState<FolderRecovery>();
  const [comparison, compare] = useState<{ path: string; trigger: HTMLButtonElement }>();
  const [record, setRecord] = useState<FolderRecord>();
  const [checking, setChecking] = useState('');
  const [scanning, setScanning] = useState<AbortController>();
  const [paused, setPaused] = useState<Check & { examined: number; interrupted: boolean }>();
  const [blocked, setBlocked] = useState(false);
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
  const plan = useMemo(
    () => (source ? folderPlan(source.notes, selected, m.knowledge_folder_links(), recovery) : []),
    [source, selected, recovery],
  );
  const steps = plan.slice(0, folderLimits.placements);
  const later = plan.length - steps.length;
  const active = !!status && ['writing', 'paused', 'retry'].includes(status);

  useLayoutEffect(() => {
    const retire = () => {
      lifetime.current++;
      job.current?.abort();
      setOpen(false);
      setRetired(true);
      compare(undefined);
      setSource(undefined);
      setPaused(undefined);
      setRecord(undefined);
      setRecovery(undefined);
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
    if (!open || loading || (!source && !error)) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused !== start.current && !focused.matches(':disabled')) return;
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, [source, destination, open, error, transfer, active, recovery, loading]);

  function clear() {
    compare(undefined);
    job.current?.abort();
    setSource(undefined);
    setRecord(undefined);
    setRecovery(undefined);
    setChecking('');
    setScanning(undefined);
    setPaused(undefined);
    setBlocked(false);
    select(new Set());
    setError('');
    setDestination(undefined);
    setLoading(false);
  }

  function endVisit() {
    setOpen(false);
    clear();
    if (transfer) {
      setTransfer(undefined);
      setStatus(undefined);
      setProgress(0);
      refresh();
    }
  }

  function dismiss() {
    if (!active) return endVisit();
    setOpen(false);
    transfer?.pause();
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

  // A completed batch can verify the remainder of the same selection. Never create the next batch here.
  const remaining = !!(open && transfer && record && status === 'done' && later > 0);
  useVisibleRead(transfer, remaining ? 0 : null, () => {
    if (transfer && record) void check(withReceipts(record, transfer.saved));
  });

  async function check(input?: File | FolderRecord) {
    if (!current() || !source || loading) return;
    const reader = input ? new AbortController() : job.current;
    if (!reader || reader.signal.aborted) return;
    if (input) job.current?.abort();
    job.current = reader;
    const live = () => !reader.signal.aborted && current();
    const pause = new AbortController();
    setScanning(pause);
    setPaused(undefined);
    setLoading(true);
    setError('');
    setBlocked(true);
    try {
      let attempt: Check | undefined = paused;
      if (input) {
        const index = input instanceof File ? await readFolderRecord(input, viewer, notebookId) : input;
        if (!live()) return;
        const updated = returningFolder(source, index.files);
        const window = { scope: reader.signal, pause: pause.signal };
        const scan = recoverFolder(
          index,
          updated,
          { viewer, csrfToken },
          live,
          (count) => {
            if (live()) setChecking(m.knowledge_folder_progress_check({ count, total: index.pages.length }));
          },
          undefined,
          window,
        );
        attempt = { scan, window, source: updated, keepSelection: !(input instanceof File) };
      }
      if (!attempt) throw new Error();
      const { scan, window } = attempt;
      window.pause = pause.signal;
      const step = await checkFolderPages(scan, window, live);
      if (!live()) return;
      if (!step.done) {
        setPaused({ ...attempt, ...step.value });
        return;
      }
      const result = step.value;
      setSource(attempt.source);
      setRecovery(result);
      setBlocked(false);
      select(new Set(attempt.keepSelection ? [...selected].filter((path) => !result.findings.has(path)) : []));
      setRecord(undefined);
      setTransfer(undefined);
      setProgress(0);
      setStatus(undefined);
      setDestination(undefined);
      if (transfer) refresh();
    } catch (e) {
      if (live()) {
        if (!transfer && input instanceof File) {
          setRecovery(undefined);
          select(new Set());
        }
        setError(e instanceof SharedFolder ? m.knowledge_folder_shared() : m.knowledge_folder_invalid());
      }
    } finally {
      if (live()) {
        setScanning(undefined);
        setLoading(false);
        setChecking('');
      }
    }
  }

  async function review() {
    if (!current() || !source || loading || blocked) return;
    const reader = new AbortController();
    job.current = reader;
    setError('');
    setLoading(true);
    try {
      const target = await folderDestination(notebookId, { viewer, csrfToken });
      if (reader.signal.aborted || !current()) return;
      if (!target) throw new Error();
      if (!target.unshared) {
        if (recovery) setBlocked(true);
        setError(m.knowledge_folder_shared());
        return;
      }
      if (
        recovery &&
        (target.subjectId !== recovery.record.subjectId ||
          target.structureRevisionId !== recovery.destination.structureRevisionId ||
          !(await currentFolderTargets(
            recovery,
            steps,
            { viewer, csrfToken },
            () => !reader.signal.aborted && current(),
          )))
      ) {
        if (reader.signal.aborted || !current()) return;
        void check(recovery.record);
        return;
      }
      const next = await prepareFolderRecord(target, viewer, source, steps, recovery?.record);
      if (reader.signal.aborted || !current()) return;
      setRecord(next);
      setDestination(target);
    } catch (e) {
      if (!reader.signal.aborted && current())
        setError(e instanceof RangeError ? m.notes_import_limit() : m.knowledge_restore_unavailable());
    } finally {
      if (!reader.signal.aborted && current()) setLoading(false);
    }
  }

  function run() {
    if (!current() || !destination || !steps.length || steps.length > folderLimits.placements) return;
    const token = lifetime.current;
    const batch = transfer ?? new FolderTransfer(destination, steps, { viewer, csrfToken }, recovery?.verified);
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

  const allSaved =
    status === 'done' &&
    later === 0 &&
    source?.notes.every(({ path }) => transfer?.saved.has(path) || recovery?.verified.has(path));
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
          <div
            ref={start}
            tabIndex={-1}
            className="min-w-0 scroll-mt-20 space-y-3 text-sm outline-none [overflow-wrap:anywhere]"
          >
            {error && <p role="alert">{error}</p>}
            {scanning && (
              <Button className={knowledgeControl} variant="outline" onClick={() => scanning.abort()}>
                {m.knowledge_folder_pause()}
              </Button>
            )}
            {paused && (
              <div className="space-y-2">
                <p role="status">{m.knowledge_folder_scan({ count: paused.examined })}</p>
                <Button className={knowledgeControl} onClick={() => void check()}>
                  {paused.interrupted ? m.knowledge_navigation_retry() : m.knowledge_folder_continue()}
                </Button>
              </div>
            )}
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
            {source && recovery && comparison && (
              <FolderComparison
                path={comparison.path}
                current={current}
                viewer={viewer}
                csrfToken={csrfToken}
                source={source}
                recovery={recovery}
                back={(choice) => {
                  compare(undefined);
                  if (choice === 'recheck') {
                    void check(recovery.record);
                    return;
                  }
                  if (choice === 'copy') select(new Set([...selected, comparison.path]));
                  const { trigger } = comparison;
                  requestAnimationFrame(() => {
                    if (trigger.isConnected) {
                      trigger.focus({ preventScroll: true });
                      trigger.scrollIntoView({ block: 'center' });
                    }
                  });
                }}
              />
            )}
            {source && !destination && (
              <div hidden={!!comparison} className="space-y-3">
                {!!source.notes.length && !recovery && <p>{m.knowledge_page_import_literal()}</p>}
                {loading && <p role="status">{checking || m.knowledge_restore_preparing()}</p>}
                <div className="flex flex-wrap gap-2">
                  {!scanning && !paused && (!recovery || blocked) && (
                    <RecordPicker disabled={loading} load={(file) => void check(file)} />
                  )}
                  {recovery && blocked && !paused && !loading && (
                    <Button
                      variant="ghost"
                      className={knowledgeControl}
                      disabled={loading}
                      onClick={() => void check(recovery.record)}
                    >
                      {m.knowledge_folder_recheck()}
                    </Button>
                  )}
                </div>
                {recovery && !blocked && (
                  <>
                    <RecoverySummary recovery={recovery} />
                    <RecordDownload
                      compact
                      record={recovery.record}
                      transfer={undefined}
                      failed={() => setError(m.knowledge_restore_unavailable())}
                    />
                  </>
                )}
                <fieldset hidden={blocked && !!recovery} disabled={loading || blocked} className="min-w-0 space-y-2">
                  <FolderReview
                    source={source}
                    selected={selected}
                    change={(next) => {
                      if (!loading && !blocked) select(next);
                    }}
                    recovery={recovery}
                    compare={(path, trigger) => compare({ path, trigger })}
                  />
                </fieldset>
                <footer className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t border-border bg-popover pt-2 shadow-[0_24px_0_var(--popover)]">
                  {later > 0 && <p className="w-full">{m.knowledge_folder_large({ count: steps.length, later })}</p>}
                  {!!steps.length && !blocked && (
                    <Button className={knowledgeControl} disabled={loading} onClick={() => void review()}>
                      {m.knowledge_folder_review({ count: selected.size })}
                    </Button>
                  )}
                  <Button className={knowledgeControl} variant="ghost" onClick={clear}>
                    {m.notes_import_clear()}
                  </Button>
                </footer>
              </div>
            )}
            {loading && (!source || destination) && <p role="status">{checking || m.knowledge_restore_preparing()}</p>}
            {destination && (
              <>
                <h3 className="text-base font-semibold">
                  <bdi>{source?.name}</bdi> → <bdi>{destination.title}</bdi>
                </h3>
                {!transfer && (
                  <>
                    <p>{m.knowledge_folder_scope()}</p>
                    {later > 0 && <p>{m.knowledge_folder_large({ count: steps.length, later })}</p>}
                    {recovery && <RecoverySummary recovery={recovery} />}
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
                {record && status !== 'writing' && (
                  <RecordDownload
                    record={record}
                    transfer={transfer}
                    failed={() => setError(m.knowledge_restore_unavailable())}
                  />
                )}
                {(status === 'paused' || status === 'retry') && (
                  <Button className={knowledgeControl} variant="ghost" onClick={endVisit}>
                    {m.knowledge_folder_end()}
                  </Button>
                )}
                {record && transfer && !active && !paused && (!remaining || error) && (
                  <Button
                    disabled={loading}
                    className={knowledgeControl}
                    variant={allSaved ? 'ghost' : 'default'}
                    onClick={() => void check(withReceipts(record, transfer.saved))}
                  >
                    {allSaved ? m.knowledge_folder_recheck() : m.knowledge_folder_next()}
                  </Button>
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
