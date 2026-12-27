import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Download, FolderOutput, Link2 } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { knowledgeControl } from './workspace';
import { knowledgeNavigationRoot, type KnowledgeNavigationReader } from './navigation-model';
import { KnowledgeOutlineReading } from './navigation-reading';
import { KnowledgeOutlineRows } from './navigation-page';
import {
  ExportProblem,
  orderedSelection,
  prepareArchive,
  privateOwner,
  selectionLimit,
  type ExportReview,
  type ExportVisit,
} from './notebook-export';

type Props = ExportVisit & {
  read: KnowledgeNavigationReader;
  subscribeRetirement: (retire: () => void) => () => void;
  binding: string;
  locale: string;
};

export function ExportNotebook(props: Props) {
  const [open, setOpen] = useState(false);
  const [attempt, restart] = useState(0);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useLayoutEffect(() => props.subscribeRetirement(() => setOpen(false)), [props.subscribeRetirement]);
  return (
    <>
      <Button
        ref={opener}
        variant="outline"
        className={knowledgeControl}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FolderOutput aria-hidden />
        {m.knowledge_out_open()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.knowledge_out_open()}
        description={m.knowledge_out_scope({ limit: selectionLimit })}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && <ExportSession key={attempt} {...props} close={close} restart={() => restart(attempt + 1)} />}
      </ResponsiveDialog>
    </>
  );
}

function ExportSession(props: Props & { close: () => void; restart: () => void }) {
  const { read, current, notebookId, locale, binding } = props;
  const [reading, setReading] = useState<KnowledgeOutlineReading>();
  const [title, setTitle] = useState('');
  const [issue, setIssue] = useState<ExportProblem['issue']>();
  const [selected, select] = useState(new Set<string>());
  const [progress, setProgress] = useState<number>();
  const [review, setReview] = useState<ExportReview>();
  const [requested, setRequested] = useState(false);
  const controller = useRef<AbortController | null>(null);
  function fail(error: unknown) {
    setIssue(error instanceof ExportProblem ? error.issue : 'unavailable');
    setReview(undefined);
    setTitle('');
    select(new Set());
    setReading(undefined);
  }
  useLayoutEffect(() => {
    const job = new AbortController();
    controller.current = job;
    const { signal } = job;
    const root = knowledgeNavigationRoot({ kind: 'outline', notebookId, parentPlacementId: null });
    const outline = new KnowledgeOutlineReading(read, root, false, current);
    const stop = outline.subscribe(() => {
      const state = outline.getSnapshot().branches.get(null)?.state;
      if (state === 'changed' || state === 'retired' || state === 'signed-out' || state === 'denied') {
        job.abort();
        fail(new ExportProblem(state === 'changed' ? 'changed' : 'unavailable'));
      }
    });
    void privateOwner({ ...props, signal })
      .then((name) => {
        if (signal.aborted || !current()) return;
        setTitle(name);
        setReading(outline);
        void outline.open();
      })
      .catch((error) => {
        if (!signal.aborted) fail(error);
      });
    return () => {
      job.abort();
      stop();
      outline.retire();
    };
  }, [read, current, notebookId]);
  async function run() {
    const signal = controller.current?.signal;
    if (!reading || !signal || signal.aborted || !current() || progress !== undefined) return;
    try {
      const entries = orderedSelection(reading.getSnapshot(), selected);
      setProgress(0);
      const result = await prepareArchive({ ...props, signal }, title, entries, setProgress, review);
      if (signal.aborted || !current()) return;
      if (review) {
        downloadLocalBlob(result.file, result.review.name);
        setRequested(true);
      }
      setReview(result.review);
      setProgress(undefined);
    } catch (error) {
      if (!signal.aborted) fail(error);
    }
  }
  const cancel = (
    <Button
      variant="outline"
      className={knowledgeControl}
      onClick={() => {
        controller.current?.abort();
        props.close();
      }}
    >
      {m.action_cancel()}
    </Button>
  );
  if (issue)
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm">
          {issue === 'changed'
            ? m.knowledge_out_changed()
            : issue === 'shared'
              ? m.knowledge_out_shared()
              : issue === 'size'
                ? m.knowledge_out_size()
                : m.knowledge_out_unavailable()}
        </p>
        <Button className={knowledgeControl} onClick={props.restart}>
          {m.knowledge_folder_recheck()}
        </Button>
      </div>
    );
  if (!reading || progress !== undefined)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm">
          {progress === undefined
            ? m.knowledge_out_check()
            : m.knowledge_out_progress({ done: progress, total: selected.size })}
        </p>
        {cancel}
      </div>
    );
  return (
    <div className="min-w-0 space-y-4 text-sm">
      <h3 className="font-medium wrap-anywhere">
        <bdi>{review?.name ?? title}</bdi>
      </h3>
      {review ? (
        <div className="space-y-3">
          <p>{m.knowledge_out_loss()}</p>
          <ol className="max-h-[38dvh] divide-y overflow-y-auto">
            {review.rows.map(({ path, excerpt, omitted, links }) => (
              <li className="space-y-1 py-2 wrap-anywhere" key={path}>
                <bdi className="font-medium">{path}</bdi>
                {excerpt && (
                  <p className="truncate text-muted-foreground" dir="auto">
                    {excerpt}
                  </p>
                )}
                {(links.length > 0 || omitted > 0) && (
                  <p className="text-muted-foreground">{m.knowledge_out_counts({ links: links.length, omitted })}</p>
                )}
                {[...new Set(links)].map((link) => (
                  <div className="flex items-start gap-2 text-muted-foreground" key={link}>
                    <Link2 aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <bdi>{link}</bdi>
                  </div>
                ))}
              </li>
            ))}
          </ol>
          {requested && <p role="status">{m.knowledge_out_sent()}</p>}
        </div>
      ) : (
        <div className="max-h-[48dvh] overflow-y-auto p-1">
          <KnowledgeOutlineRows
            reading={reading}
            locale={locale}
            binding={binding}
            embedded
            canCreateChild={false}
            chooseNote={(id, label) => (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 ps-1">
                <Checkbox
                  checked={selected.has(id)}
                  disabled={selected.size >= selectionLimit && !selected.has(id)}
                  onCheckedChange={(checked) => {
                    const next = new Set(selected);
                    if (checked && next.size < selectionLimit) next.add(id);
                    else next.delete(id);
                    select(next);
                  }}
                />
                <bdi className="min-w-0 wrap-anywhere">{label}</bdi>
              </label>
            )}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {review ? (
          <Button
            variant="outline"
            className={knowledgeControl}
            onClick={() => {
              setRequested(false);
              setReview(undefined);
            }}
          >
            {m.knowledge_out_edit()}
          </Button>
        ) : (
          cancel
        )}
        <Button className={knowledgeControl} disabled={!selected.size} onClick={() => void run()}>
          {review ? (
            <>
              <Download aria-hidden />
              {m.knowledge_out_download()}
            </>
          ) : (
            m.knowledge_folder_review({ count: selected.size })
          )}
        </Button>
      </div>
    </div>
  );
}
