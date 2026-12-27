import type { DocumentSnapshot } from '@rezics/document';
import { FileDropzone } from '@rezics/ui/file-dropzone';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ChevronRight, FileUp } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { portableWritingLimits } from '../threads/portable-writing';
import {
  notebookPageLimit,
  readPageFiles,
  reviewNotebookPage,
  type NotebookPage,
  type PageFile,
} from './notebook-markdown';
import { knowledgeControl, KnowledgeDetails } from './workspace';

type Props = {
  locale: string;
  existingTitle: string | undefined;
  insert: (body: DocumentSnapshot, title: string) => void;
};

export function ImportNotebookPage(props: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="outline"
        className={knowledgeControl}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FileUp aria-hidden />
        {m.knowledge_page_import_open()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.knowledge_page_import_open()}
        description={<span className="sr-only">{m.knowledge_page_import_choose()}</span>}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && <PageChooser {...props} />}
      </ResponsiveDialog>
    </>
  );
}

function issue(file: PageFile) {
  if ('source' in file) return null;
  switch (file.issue) {
    case 'size':
      return m.thread_portable_error_size({ bytes: portableWritingLimits.fileBytes });
    case 'empty':
      return m.notes_import_empty();
    case 'invalid':
      return m.knowledge_page_import_invalid();
    case 'expanded':
      return m.knowledge_page_import_expanded();
  }
}

function FileName({ file }: { file: PageFile }) {
  return (
    <span className="font-medium">
      <span className="me-2 tabular-nums text-muted-foreground">{file.number}.</span>
      <bdi>{file.name}</bdi>
    </span>
  );
}

function PageChooser({ locale, existingTitle, insert }: Props) {
  const [files, setFiles] = useState<PageFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<{ file: PageFile & { source: string }; page: NotebookPage }>();
  const [literal, setLiteral] = useState(false);
  const job = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const previous = useRef<number | undefined>(undefined);
  const replacing = useRef(false);
  useLayoutEffect(() => () => job.current?.abort(), []);
  useLayoutEffect(() => {
    const focus = review
      ? back.current
      : list.current?.querySelector<HTMLElement>(
          replacing.current ? 'input[type=file]' : `[data-page="${previous.current}"]`,
        );
    replacing.current = false;
    focus?.focus();
    focus?.scrollIntoView({ block: 'nearest' });
  }, [review, files]);

  function inspect(file: PageFile) {
    if (!('source' in file)) return;
    previous.current = file.number;
    const page = reviewNotebookPage(file, existingTitle);
    if (!page) {
      setFiles((rows) =>
        rows.map((row) => (row === file ? { number: file.number, name: file.name, issue: 'expanded' } : row)),
      );
      return;
    }
    setLiteral(!page.formatted);
    setReview({ file, page });
  }

  async function choose(selection: FileList | null) {
    if (!selection?.length) return;
    job.current?.abort();
    previous.current = undefined;
    setFiles([]);
    setError('');
    if (selection.length > notebookPageLimit) {
      setLoading(false);
      setError(m.knowledge_page_import_limit({ count: notebookPageLimit }));
      return;
    }
    const controller = new AbortController();
    job.current = controller;
    setLoading(true);
    try {
      const rows = await readPageFiles(Array.from(selection), controller.signal);
      if (controller.signal.aborted) return;
      previous.current = rows.find((file) => 'source' in file)?.number;
      setFiles(rows);
      if (rows.length === 1) inspect(rows[0]!);
    } catch {
      if (!controller.signal.aborted) setError(m.thread_portable_error_read());
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  if (!review)
    return (
      <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]" ref={list}>
        {!files.length ? (
          <>
            <p>{m.knowledge_page_import_scope({ count: notebookPageLimit })}</p>
            <FileDropzone
              multiple
              accept=".md,.markdown"
              aria-label={m.notes_import_choose()}
              help={m.knowledge_page_import_choose()}
              dropErrors={{
                singleFile: m.library_import_file_drop_one(),
                unsupportedType: m.knowledge_page_import_invalid(),
              }}
              onChange={(event) => {
                void choose(event.currentTarget.files);
                event.currentTarget.value = '';
              }}
            />
          </>
        ) : (
          <Button
            type="button"
            className={knowledgeControl}
            variant="outline"
            onClick={() => {
              previous.current = undefined;
              replacing.current = true;
              setFiles([]);
            }}
          >
            {m.notes_import_clear()}
          </Button>
        )}
        {error && <p role="alert">{error}</p>}
        {loading && <p role="status">{m.thread_portable_reading()}</p>}
        {!!files.length && (
          <ul className="divide-y divide-border border-y border-border">
            {files.map((file) => (
              <li key={file.number}>
                {'source' in file ? (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-1 py-3 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                    data-page={file.number}
                    onClick={() => inspect(file)}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <FileName file={file} />
                      <bdi className="line-clamp-2 text-muted-foreground">{file.source.trimStart().slice(0, 220)}</bdi>
                    </span>
                    <ChevronRight className="size-4 shrink-0" aria-hidden />
                  </button>
                ) : (
                  <div className="space-y-1 py-3">
                    <FileName file={file} />
                    <p role="alert">{issue(file)}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );

  const { file, page } = review;
  const body = literal ? page.literal : page.formatted!;
  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-x-2">
        <Button
          ref={back}
          type="button"
          variant="ghost"
          className={knowledgeControl}
          onClick={() => setReview(undefined)}
        >
          <ArrowLeft aria-hidden />
          {m.notes_transfer_back()}
        </Button>
        <FileName file={file} />
      </div>
      {page.formatted && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={literal ? 'outline' : 'default'}
            className={knowledgeControl}
            aria-pressed={!literal}
            onClick={() => setLiteral(false)}
          >
            {m.editor_preferences_rich()}
          </Button>
          <Button
            type="button"
            variant={literal ? 'default' : 'outline'}
            className={knowledgeControl}
            aria-pressed={literal}
            onClick={() => setLiteral(true)}
          >
            {m.knowledge_page_import_source()}
          </Button>
        </div>
      )}
      {!page.formatted && (
        <p role="status" className="font-medium">
          {m.knowledge_page_import_fallback()}
        </p>
      )}
      {literal ? (
        <p>{m.knowledge_page_import_literal()}</p>
      ) : (
        page.removed && (
          <div>
            <p>{m.knowledge_page_import_removed()}</p>
            <KnowledgeDetails label={m.knowledge_page_import_original()}>
              <pre tabIndex={0} className="max-h-40 overflow-auto whitespace-pre-wrap text-xs" dir="auto">
                {file.source}
              </pre>
            </KnowledgeDetails>
          </div>
        )
      )}
      <div
        key={String(literal)}
        tabIndex={0}
        className="max-h-[28dvh] sm:max-h-[40dvh] space-y-2 overflow-auto border-s-2 border-primary ps-3 pe-2"
      >
        <h3 className="text-xl font-semibold" dir="auto">
          <span className="sr-only">{m.knowledge_private_document_title()} </span>
          {page.title}
        </h3>
        {literal ? (
          <pre className="whitespace-pre-wrap text-sm" dir="auto">
            {file.source}
          </pre>
        ) : (
          <DocumentBody document={body} locale={locale} className="space-y-2 leading-relaxed" />
        )}
      </div>
      <p>{m.knowledge_memo_insert_access()}</p>
      <Button type="button" className={knowledgeControl} onClick={() => insert(body, page.title)}>
        {m.knowledge_memo_insert_confirm()}
      </Button>
    </div>
  );
}
