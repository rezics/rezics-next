import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { moderationControl } from '../presentation';
import { loadModerationReports, prepareModerationReportRead, type ReportReadInput } from '../reports-read';
import { workbenchTriageOutcome } from '../workbench-triage';
import type { WorkbenchCase } from './read';

export function RelatedReports({
  cases,
  input,
  isCurrent,
  caseLink,
}: {
  cases: readonly WorkbenchCase[];
  input: ReportReadInput;
  isCurrent?: () => boolean;
  caseLink: (item: WorkbenchCase) => ReactNode;
}) {
  const client = useContext(QueryClientContext);
  const [state, setState] = useState<'closed' | 'loading' | 'ready' | 'unavailable'>('closed');
  const activeRead = useRef<AbortController | null>(null);
  const panel = useId();
  useEffect(() => () => activeRead.current?.abort(), []);

  async function toggle() {
    if (!client || isCurrent?.() === false) return;
    if (state !== 'closed') {
      activeRead.current?.abort();
      activeRead.current = null;
      setState('closed');
      return;
    }
    const anchor = cases[0];
    if (!anchor || activeRead.current) return;
    const attempt = new AbortController();
    activeRead.current = attempt;
    setState('loading');
    const current = () => activeRead.current === attempt && !attempt.signal.aborted && isCurrent?.() !== false;
    try {
      const page = await prepareModerationReportRead(
        client,
        input,
        (data) => loadModerationReports({ data, signal: attempt.signal }),
        attempt.signal,
      );
      if (!current()) return;
      const selected = page.reports[0];
      const readable =
        page.state === 'ready' &&
        page.inspection?.currentState === 'available' &&
        selected?.id === anchor.id &&
        selected.target.kind === anchor.target.kind &&
        selected.target.id === anchor.target.id &&
        (!input.boardId || page.inspection.destination?.boardId === input.boardId);
      setState(readable ? 'ready' : 'unavailable');
    } catch {
      if (current()) setState('unavailable');
    } finally {
      if (activeRead.current === attempt) activeRead.current = null;
      attempt.abort();
    }
  }

  const open = state !== 'closed' && isCurrent?.() !== false;
  return (
    <div className="min-w-0 rounded-lg border p-3">
      <Button
        type="button"
        variant="ghost"
        className={moderationControl}
        aria-expanded={open}
        aria-controls={panel}
        disabled={!client || isCurrent?.() === false}
        onClick={() => void toggle()}
      >
        {open ? m.moderation_workbench_related_close() : m.moderation_workbench_related_reports({ count: cases.length })}
      </Button>
      <div id={panel} hidden={!open} className="mt-2 min-w-0">
        {open && state === 'loading' ? <p role="status">{m.moderation_queue_loading()}</p> : null}
        {open && state === 'unavailable' ? <p role="status">{m.moderation_target_unavailable()}</p> : null}
        {open && state === 'ready' ? (
          <ul className="divide-y text-sm">
            {cases.map((item) => (
              <li key={item.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0 space-y-1">
                  <p>{workbenchTriageOutcome(item.outcome).value}</p>
                  {item.reporterId ? (
                    <p className="text-muted-foreground">
                      {m.moderation_workbench_related_reporter()} <code dir="ltr">{item.reporterId}</code>
                    </p>
                  ) : (
                    <p className="text-muted-foreground">{m.moderation_workbench_related_reporter_unavailable()}</p>
                  )}
                </div>
                {caseLink(item)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
