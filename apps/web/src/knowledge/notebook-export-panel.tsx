import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronLeft, ChevronRight, Download, FolderOutput, Link2 } from 'lucide-react';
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

type Step = 'select' | 'review' | 'manual';
export function ExportNotebook(props: Props) {
  const [step, describe] = useState<Step>('select');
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
        onClick={() => {
          describe('select');
          setOpen(true);
        }}
      >
        <FolderOutput aria-hidden />
        {m.knowledge_out_open()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.knowledge_out_open()}
        description={
          step === 'manual'
            ? m.knowledge_out_manual()
            : step === 'review'
              ? m.knowledge_out_loss()
              : m.knowledge_out_scope({ limit: selectionLimit })
        }
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && (
          <ExportSession
            key={attempt}
            {...props}
            describe={describe}
            close={close}
            restart={() => restart(attempt + 1)}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

type TextPages = Awaited<ReturnType<typeof prepareArchive>>['pages'];

function MarkdownPages({ pages, back }: { pages: TextPages; back: () => void }) {
  const [index, setIndex] = useState(0);
  const source = useRef<HTMLTextAreaElement>(null);
  const path = useRef<HTMLHeadingElement>(null);
  const page = pages[index]!;
  useLayoutEffect(() => {
    path.current?.focus();
  }, []);
  return (
    <div className="min-w-0 space-y-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" className={knowledgeControl} onClick={back}>
          <ChevronLeft aria-hidden className="rtl:rotate-180" />
          {m.notes_transfer_back()}
        </Button>
        {pages.length > 1 && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className={knowledgeControl}
              disabled={index === 0}
              aria-label={m.knowledge_out_before()}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <span className="tabular-nums">
              {index + 1} / {pages.length}
            </span>
            <Button
              variant="outline"
              className={knowledgeControl}
              disabled={index === pages.length - 1}
              aria-label={m.knowledge_out_next()}
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </div>
        )}
      </div>
      <h3 ref={path} tabIndex={-1} aria-live="polite" className="font-medium wrap-anywhere">
        <bdi dir="ltr">{page.path}</bdi>
      </h3>
      <Textarea
        key={page.path}
        ref={source}
        aria-label={page.path}
        readOnly
        spellCheck={false}
        value={page.markdown}
        className="field-sizing-fixed h-[28dvh] min-h-28 font-mono text-sm"
      />

      <Button
        className={knowledgeControl}
        onClick={() => {
          source.current?.focus();
          source.current?.select();
          source.current?.scrollIntoView({ block: 'nearest' });
        }}
      >
        {m.notes_visitor_select()}
      </Button>
    </div>
  );
}

function ExportSession(props: Props & { describe: (step: Step) => void; close: () => void; restart: () => void }) {
  const { read, current, notebookId, locale, binding } = props;
  const [reading, setReading] = useState<KnowledgeOutlineReading>();
  const [title, setTitle] = useState('');
  const [issue, setIssue] = useState<ExportProblem['issue']>();
  const [selected, select] = useState(new Set<string>());
  const [progress, setProgress] = useState<number>();
  const [review, setReview] = useState<ExportReview>();
  const [text, setText] = useState<TextPages>();
  const manual = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returnToReview = useRef(false);
  const download = useRef<HTMLParagraphElement>(null);
  const [requested, setRequested] = useState(false);
  const { describe } = props;
  useLayoutEffect(() => {
    describe(text ? 'manual' : review ? 'review' : 'select');
    if (!text && review && !returnToReview.current) {
      (requested ? download : heading).current?.focus();
    }
  }, [describe, review, text, requested]);
  useLayoutEffect(() => {
    if (!text && returnToReview.current) {
      returnToReview.current = false;
      manual.current?.focus();
    }
  }, [text]);
  const controller = useRef<AbortController | null>(null);
  function fail(error: unknown) {
    setText(undefined);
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
  async function run(action: 'review' | 'download' | 'text') {
    const signal = controller.current?.signal;
    if (!reading || !signal || signal.aborted || !current() || progress !== undefined) return;
    try {
      const entries = orderedSelection(reading.getSnapshot(), selected);
      setProgress(0);
      const result = await prepareArchive({ ...props, signal }, title, entries, setProgress, review);
      if (signal.aborted || !current()) return;
      if (action === 'text') setText(result.pages);
      if (action === 'download') {
        try {
          downloadLocalBlob(result.file, result.review.name);
          setRequested(true);
        } catch {
          setRequested(false);
          setText(result.pages);
        }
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
  if (text)
    return (
      <MarkdownPages
        pages={text}
        back={() => {
          returnToReview.current = true;
          setText(undefined);
        }}
      />
    );
  return (
    <div className="min-w-0 space-y-4 text-sm">
      <h3 ref={heading} tabIndex={-1} className="flex flex-wrap justify-between gap-x-3 font-medium wrap-anywhere">
        <bdi>{review?.name ?? title}</bdi>
        {review && (
          <span className="font-normal text-muted-foreground">
            {m.knowledge_out_files({ count: review.rows.length })}
          </span>
        )}
      </h3>
      {review ? (
        <div className="space-y-3">
          <ol className="max-h-[38dvh] divide-y overflow-y-auto">
            {review.rows.map(({ path, excerpt, omitted, links, structure }) => (
              <li className="space-y-1 py-2 wrap-anywhere" key={path}>
                <bdi className="font-medium">{path}</bdi>
                {excerpt && (
                  <p className="truncate text-muted-foreground" dir="auto">
                    {excerpt}
                  </p>
                )}
                {(structure.headings > 0 || structure.tasks > 0 || structure.code > 0) && (
                  <p>{m.knowledge_out_structure(structure)}</p>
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
          {requested && (
            <p ref={download} tabIndex={-1} role="status">
              {m.knowledge_out_sent()}
            </p>
          )}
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
        {review && (
          <Button ref={manual} variant="outline" className={knowledgeControl} onClick={() => void run('text')}>
            {m.knowledge_out_view()}
          </Button>
        )}
        <Button
          className={knowledgeControl}
          disabled={!selected.size}
          onClick={() => void run(review ? 'download' : 'review')}
        >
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
