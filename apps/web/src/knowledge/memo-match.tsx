import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleDashed, Text } from 'lucide-react';
import type { EditorPassage } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { MemoSummary } from './memo';
import { firstMatch, nextGroup, preview, step, type Destination, type Preview } from './memo-passages';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export type MemoHit = { versionId: string; revisionId: string; passage: EditorPassage };
type Props = {
  row: MemoSummary;
  query: string;
  operations: Pick<MemoOperations, 'read' | 'can' | 'current'>;
  open: (passage?: EditorPassage) => void;
  disabled: boolean;
  refresh: () => void;
};

export function MemoMatch(props: Props) {
  const { row, query, operations } = props;
  if (!operations.current() || !operations.can('read')) return null;
  return <Inspection key={JSON.stringify([row.memoId, row.versionId, row.revisionId, query])} {...props} />;
}

function Inspection({ row, query, operations, open, disabled, refresh }: Props) {
  const [result, setResult] = useState<Preview>();
  const [request, setRequest] = useState<{ target: Destination; retry: boolean; seek: boolean }>();
  const visit = useRef<AbortController | null>(null);
  useEffect(() => () => visit.current?.abort(), []);
  const allowed = () => operations.current() && operations.can('read');
  const expanded = !!result || !!request;
  const page = typeof result === 'object' && 'passages' in result ? result : undefined;
  const passage = page?.passages[page.index];
  const context = typeof result === 'object' && 'text' in result ? result : passage;

  const forward = useRef<HTMLButtonElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (result && !request) panel.current?.scrollIntoView({ block: 'nearest' });
  }, [result, request]);

  async function inspect(target: Destination, seek = false) {
    if (!allowed()) return;
    if (page && page.cursor === target.cursor) return setResult({ ...page, index: target.index });
    visit.current?.abort();
    const controller = new AbortController();
    visit.current = controller;
    setRequest({ target, seek, retry: false });
    const response = await readWithin(
      (signal) => operations.read({ kind: 'read', memoId: row.memoId, resolveLinks: false }, signal),
      controller.signal,
      20_000,
    ).catch(() => ({ state: 'unavailable' as const }));
    if (controller.signal.aborted || !allowed()) return;
    if (response.state === 'detail') {
      const result = preview(row, response.detail, query, target);
      if (seek && typeof result === 'object' && 'passages' in result) {
        // One requested group only. Keep every hit reachable even when this group has no unfinished task.
        result.index = Math.max(
          0,
          result.passages.findIndex((hit) => hit.location === 'open'),
        );
      }
      setResult(result);
    } else if (response.state === 'missing' || response.state === 'stale') setResult('changed');
    else return setRequest({ target, seek, retry: true });
    setRequest(undefined);
  }

  function toggle() {
    if (!expanded) return void inspect(firstMatch);
    visit.current?.abort();
    setRequest(undefined);
    setResult(undefined);
  }

  const previous = page && step(page, -1);
  const next = page && step(page, 1);
  const count = page && {
    current: String(page.cursor.offset + page.index + 1),
    total: page.count.complete ? String(page.count.seen) : page.count.seen + '+',
  };
  const location = passage?.location;
  const Status = location === 'open' ? CircleDashed : location === 'done' ? CircleCheck : Text;
  const unfinished = page?.passages.findIndex((hit) => hit.location === 'open') ?? -1;
  const more = page && row.checklist?.open && unfinished < 0 ? nextGroup(page) : undefined;
  const excerpt = context && (
    <bdi className="min-w-0 flex-1 whitespace-pre-line wrap-anywhere">
      {location && (
        <span className="mb-1 block text-sm leading-snug" aria-live="polite" aria-atomic="true">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Status aria-hidden className="size-4" />
            {location === 'open'
              ? m.notes_find_task_open()
              : location === 'done'
                ? m.notes_find_task_done()
                : m.notes_find_task_prose()}
          </span>
          {passage?.parentTask && (
            <span className="block text-muted-foreground">
              {m.notes_find_task_parent({ parent: passage.parentTask })}
            </span>
          )}
        </span>
      )}
      {context.before}
      <mark className="rounded-sm bg-primary px-0.5 text-primary-foreground">{context.text}</mark>
      {context.after}
    </bdi>
  );

  return (
    <div ref={panel} className="pb-2 text-sm">
      <div className="flex flex-wrap items-center justify-between">
        <Button type="button" variant="ghost" className={knowledgeControl} aria-expanded={expanded} onClick={toggle}>
          <ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
          {m.notes_find_match()}
        </Button>
        {count && (previous || next) && (
          <div className="flex items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target aria-disabled:cursor-default aria-disabled:opacity-50"
              aria-label={m.editor_workbench_previous_match()}
              disabled={!previous || !!request}
              focusableWhenDisabled
              onClick={() => previous && void inspect(previous)}
            >
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <span role="status" className="tabular-nums">
              <span className="sr-only">{m.editor_workbench_match_count(count)}</span>
              <bdi aria-hidden dir="ltr">
                {count.current} / {count.total}
              </bdi>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target aria-disabled:cursor-default aria-disabled:opacity-50"
              ref={forward}
              aria-label={m.editor_workbench_next_match()}
              disabled={!next || !!request}
              focusableWhenDisabled
              onClick={() => next && void inspect(next)}
            >
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </div>
        )}
      </div>
      {request &&
        (request.retry ? (
          <div className="px-2">
            <p role="alert">{m.knowledge_private_unavailable()}</p>
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              onClick={() => inspect(request.target, request.seek)}
            >
              {m.knowledge_retry()}
            </Button>
          </div>
        ) : (
          <p className="px-2" role="status">
            {m.knowledge_navigation_preparing()}
          </p>
        ))}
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
      {!request &&
        excerpt &&
        (passage && operations.can('revise') ? (
          <button
            ref={selected}
            type="button"
            className="flex w-full items-center gap-2 rounded-lg bg-muted p-3 text-start leading-relaxed hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            disabled={disabled}
            onClick={() => allowed() && operations.can('revise') && open(passage)}
          >
            {excerpt}
            <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </button>
        ) : (
          <p className="rounded-lg bg-muted p-3 leading-relaxed">{excerpt}</p>
        ))}
      {!request && page && location !== 'open' && (unfinished >= 0 || more) && (
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl + ' h-auto max-w-full whitespace-normal py-2'}
          onClick={() => {
            if (!allowed()) return;
            if (more) {
              forward.current?.focus({ preventScroll: true });
              return void inspect(more, true);
            }
            setResult({ ...page, index: unfinished });
            selected.current?.focus({ preventScroll: true });
          }}
        >
          <CircleDashed aria-hidden />
          {more
            ? m.notes_find_task_more()
            : m.notes_find_task_jump({ number: String(page.cursor.offset + unfinished + 1) })}
        </Button>
      )}
    </div>
  );
}
