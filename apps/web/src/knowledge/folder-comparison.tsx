import { useNavigate } from '@tanstack/react-router';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ComparedText, comparePassages } from '../studio/manuscript-text-diff';
import { currentClipboard, writeCodeToClipboard } from '../threads/wide-document-copy';
import { folderDifferences } from './folder-differences';
import {
  readEditedPage,
  readFolderOriginal,
  SharedFolder,
  type FolderRecovery,
  type ReviewedFolderPage,
} from './folder-recovery';
import type { FolderSource } from './folder-source';
import { knowledgeControl, KnowledgeDetails, KnowledgeIdentity } from './workspace';

type Props = {
  source: FolderSource;
  recovery: FolderRecovery;
  path: string;
  viewer: string;
  csrfToken: string;
  current: () => boolean;
  back: (choice: 'return' | 'copy' | 'recheck') => void;
};

export function FolderComparison({ source, recovery, path, viewer, csrfToken, current, back }: Props) {
  const navigate = useNavigate();
  const read = recovery.edited.has(path) ? readEditedPage : readFolderOriginal;
  const [page, setPage] = useState<ReviewedFolderPage>();
  const [problem, setProblem] = useState('');
  const [opening, setOpening] = useState(false);
  const start = useRef<HTMLHeadingElement>(null);
  const active = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    let cancelled = false;
    const live = () => !cancelled && current();
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
    void read(recovery, source, path, { viewer, csrfToken }, live).then(
      (result) => {
        if (live()) setPage(result);
      },
      (error) => {
        if (live())
          setProblem(error instanceof SharedFolder ? m.knowledge_folder_shared() : m.knowledge_folder_stale());
      },
    );
    return () => {
      cancelled = true;
      active.current = false;
    };
  }, [read, source, recovery, path, viewer, csrfToken, current]);

  async function open() {
    const live = () => active.current && current();
    if (!page || !live() || opening) return;
    setOpening(true);
    try {
      const fresh = await read(recovery, source, path, { viewer, csrfToken }, live);
      if (!live()) return;
      if (fresh.documentId !== page.documentId || fresh.revisionId !== page.revisionId) throw new Error();
      await navigate({
        to: '/knowledge/notebooks/$notebookId/documents/$documentId',
        params: { notebookId: fresh.notebookId, documentId: fresh.documentId },
      });
    } catch (error) {
      if (!live()) return;
      setPage(undefined);
      setProblem(error instanceof SharedFolder ? m.knowledge_folder_shared() : m.knowledge_folder_stale());
      start.current?.focus();
    } finally {
      if (live()) setOpening(false);
    }
  }

  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={start} tabIndex={-1} className="min-w-0 scroll-mt-20 text-base font-semibold outline-none">
          <bdi>{path}</bdi>
        </h3>
        <Button variant="ghost" className={knowledgeControl} onClick={() => back(problem ? 'recheck' : 'return')}>
          <ChevronLeft aria-hidden />
          {m.notes_transfer_back()}
        </Button>
      </div>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : !page ? (
        <p role="status">{m.knowledge_restore_preparing()}</p>
      ) : (
        <>
          <p>
            <bdi>{recovery.destination.title}</bdi> → <bdi>{page.title}</bdi>
          </p>
          {page.kind === 'original' && (
            <Passages
              saved={page.text}
              local={source.notes.find((note) => note.path === path)!.source}
              current={current}
            />
          )}
          <KnowledgeDetails label={m.knowledge_workspace_notebook_details()}>
            <dl className="space-y-2">
              <KnowledgeIdentity
                label={m.knowledge_private_notebook_id()}
                value={page.notebookId}
                locale={getLocale()}
              />
              <KnowledgeIdentity
                label={m.knowledge_private_document_id()}
                value={page.documentId}
                locale={getLocale()}
              />
              <KnowledgeIdentity
                label={m.knowledge_private_revision()}
                value={page.revisionId}
                locale={getLocale()}
              />
            </dl>
          </KnowledgeDetails>
          <p className="text-muted-foreground">
            {page.kind === 'original' ? m.knowledge_folder_keep_links() : m.knowledge_folder_edited_hint()}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button className={knowledgeControl} disabled={opening} onClick={() => void open()}>
              {page.kind === 'original' ? m.knowledge_folder_open_original() : m.knowledge_folder_open_current()}
            </Button>
            {page.kind === 'original' && (
              <Button className={knowledgeControl} variant="outline" disabled={opening} onClick={() => back('copy')}>
                {m.knowledge_folder_select_copy()}
              </Button>
            )}
          </div>
          {opening && <p role="status">{m.knowledge_restore_preparing()}</p>}
        </>
      )}
    </section>
  );
}

function Passages({ saved, local, current }: { saved: string; local: string; current: () => boolean }) {
  const changes = useMemo(() => folderDifferences(saved, local), [saved, local]);
  const [position, show] = useState(0);
  const difference = changes[position]!;
  const runs = useMemo(() => comparePassages(difference.saved, difference.local, getLocale()), [difference]);
  return (
    <div className="space-y-3 border-y border-border py-2">
      <div className="flex items-center justify-between gap-2">
        <strong aria-live="polite">{m.rwkbblocks_difference({ current: position + 1, total: changes.length })}</strong>
        {changes.length > 1 && (
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              className={knowledgeControl}
              aria-label={m.knowledge_public_compare_previous()}
              disabled={!position}
              onClick={() => show(position - 1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className={knowledgeControl}
              aria-label={m.rwkbblocks_next()}
              disabled={position + 1 === changes.length}
              onClick={() => show(position + 1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {difference.context && (
        <p dir="auto" className="line-clamp-2 text-muted-foreground">
          {difference.context}
        </p>
      )}
      <div key={position} className="grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-6">
        {(
          [
            ['before', m.knowledge_folder_saved_lines(), difference.from, difference.saved],
            ['after', m.knowledge_folder_local_lines(), difference.to, difference.local],
          ] as const
        ).map(([side, label, range, value]) => (
          <section key={side} className="min-w-0 space-y-1">
            <h4 className="font-medium">
              {label} · <bdi>{range}</bdi>
            </h4>
            <div className="max-h-48 overflow-auto" tabIndex={0}>
              {value.trim() ? (
                <ComparedText runs={runs[side]} />
              ) : (
                <span className="text-muted-foreground">{range === '—' ? '—' : m.knowledge_folder_blank()}</span>
              )}
            </div>
          </section>
        ))}
      </div>
      {runs.limited && <p className="text-muted-foreground">{m.knowledge_folder_unmarked()}</p>}
      {difference.local.trim() && <CopyLocal key={`copy-${position}`} text={difference.local} current={current} />}
    </div>
  );
}

function CopyLocal({ text, current }: { text: string; current: () => boolean }) {
  const [status, setStatus] = useState<'pending' | 'copied' | 'failed' | 'unavailable'>();
  async function copy() {
    if (!current()) return;
    setStatus('pending');
    const result = await writeCodeToClipboard(text, currentClipboard());
    if (current()) setStatus(result);
  }
  return (
    <div className="space-y-1">
      <Button
        variant="outline"
        className={knowledgeControl}
        disabled={status === 'pending'}
        onClick={() => void copy()}
      >
        <Copy aria-hidden />
        {m.knowledge_folder_copy_local()}
      </Button>
      {status === 'copied' && <p role="status">{m.resource_id_copied()}</p>}
      {(status === 'failed' || status === 'unavailable') && (
        <>
          <p role="alert">{m.thread_portable_error_copy()}</p>
          <Textarea
            aria-label={m.knowledge_folder_local_lines()}
            readOnly
            value={text}
            onFocus={(e) => e.currentTarget.select()}
            rows={3}
          />
        </>
      )}
    </div>
  );
}
