import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { findSnapshotPassages, type EditorPassage } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { MemoDetail, MemoSummary } from './memo';
import { savedMemoText } from './memo-selection';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export type MemoHit = { versionId: string; revisionId: string; passage: EditorPassage };
type Context = Pick<EditorPassage, 'before' | 'text' | 'after'>;
type Preview = { context: Context; passage?: EditorPassage } | 'retry' | 'changed' | 'unsupported';

// Match the private projection in Kernel memos/organization.ts. Only exact editor runs can take a selection.
function preview(row: MemoSummary, detail: MemoDetail, query: string): Preview {
  const saved = savedMemoText(row, detail);
  if (saved.state !== 'ready') return saved.state === 'stale' ? 'changed' : 'unsupported';
  const phrase = query.trim().replace(/\s+/gu, ' ');
  const term = phrase.toLowerCase();
  const visible = saved.text.trim().replace(/\s+/gu, ' ');
  const folded = visible.toLowerCase();
  const index = folded.indexOf(term);
  if (index < 0) return 'changed';
  const [passage] = findSnapshotPassages(detail.body, phrase, 0, 1).passages;
  if (passage?.text.toLowerCase() === term) return { context: passage, passage };

  // A phrase can bridge paragraphs, repeated whitespace or a case expansion.
  const line = folded.length === visible.length ? visible : folded;
  const end = index + term.length;
  return {
    context: {
      before: index > 48 ? '…' + line.slice(index - 48, index).replace(/^[\uDC00-\uDFFF]/, '') : line.slice(0, index),
      text: line.slice(index, end),
      after: end + 60 < line.length ? line.slice(end, end + 60).replace(/[\uD800-\uDBFF]$/, '') + '…' : line.slice(end),
    },
  };
}

export function MemoMatch({
  row,
  query,
  operations,
  open,
  disabled,
  refresh,
}: {
  row: MemoSummary;
  query: string;
  operations: Pick<MemoOperations, 'read' | 'can' | 'current'>;
  open: (passage?: EditorPassage) => void;
  disabled: boolean;
  refresh: () => void;
}) {
  const [result, setResult] = useState<Preview | 'reading'>();
  const visit = useRef<AbortController | null>(null);
  useEffect(() => () => visit.current?.abort(), []);
  async function inspect() {
    if (!operations.current() || !operations.can('read')) return;
    visit.current?.abort();
    if (result && result !== 'retry') return setResult(undefined);
    const controller = new AbortController();
    visit.current = controller;
    setResult('reading');
    const response = await readWithin(
      (signal) => operations.read({ kind: 'read', memoId: row.memoId, resolveLinks: false }, signal),
      controller.signal,
      20_000,
    ).catch(() => ({ state: 'unavailable' as const }));
    if (!operations.current() || controller.signal.aborted) return;
    if (response.state !== 'detail')
      return setResult(response.state === 'missing' || response.state === 'stale' ? 'changed' : 'retry');
    setResult(preview(row, response.detail, query));
  }
  return (
    <div className="pb-2 text-sm">
      <Button type="button" variant="ghost" className={knowledgeControl} aria-expanded={!!result} onClick={inspect}>
        <ChevronDown aria-hidden className={result ? 'rotate-180' : ''} />
        {result === 'retry' ? m.knowledge_retry() : m.notes_find_match()}
      </Button>
      {result === 'reading' && (
        <p className="px-2" role="status">
          {m.knowledge_navigation_preparing()}
        </p>
      )}
      {result === 'retry' && (
        <p className="px-2" role="alert">
          {m.knowledge_private_unavailable()}
        </p>
      )}
      {result === 'unsupported' && (
        <p className="px-2" role="status">
          {m.notes_find_inspect()}
        </p>
      )}
      {result === 'changed' && (
        <div className="px-2">
          <p role="alert">{m.knowledge_memo_stale()}</p>
          <Button type="button" variant="outline" className={knowledgeControl} onClick={refresh}>
            {m.notes_workspace_refresh()}
          </Button>
        </div>
      )}
      {typeof result === 'object' && (
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg bg-muted p-3 text-start leading-relaxed hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          disabled={disabled}
          onClick={() => open(operations.can('revise') ? result.passage : undefined)}
        >
          <bdi className="min-w-0 flex-1">
            {result.context.before}
            <mark className="rounded-sm bg-primary px-0.5 text-primary-foreground">{result.context.text}</mark>
            {result.context.after}
          </bdi>
          <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
        </button>
      )}
    </div>
  );
}
