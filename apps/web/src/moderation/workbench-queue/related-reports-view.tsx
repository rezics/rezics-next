import { ResourceIdentifier } from '../../resource-identifier';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { moderationControl } from '../presentation';
import { preparePrivateReaderRead } from '../private-reader-lifetime';
import { workbenchTriageOutcome } from '../workbench-triage';
import { loadWorkbenchRelatedReports } from './read';
import type { RelatedReportSummary } from './related-reports';
import { workbenchReadKey, type WorkbenchSearch } from './scope';

type RelatedReportsState =
  | { kind: 'closed' | 'loading' | 'unavailable' | 'denied' | 'empty' }
  | { kind: 'ready'; cases: RelatedReportSummary[] };

export function RelatedReports({
  reportId,
  search,
  isCurrent,
  caseLink,
}: {
  reportId: string;
  search: WorkbenchSearch;
  isCurrent?: () => boolean;
  caseLink: (id: string) => ReactNode;
}) {
  const client = useContext(QueryClientContext);
  const [state, setState] = useState<RelatedReportsState>({ kind: 'closed' });
  const activeRead = useRef<AbortController | null>(null);
  const panel = useId();
  useEffect(() => () => activeRead.current?.abort(), []);

  async function toggle(retry = false) {
    if (!client || isCurrent?.() === false) return;
    if (!retry && state.kind !== 'closed') {
      activeRead.current?.abort();
      activeRead.current = null;
      setState({ kind: 'closed' });
      return;
    }
    if (activeRead.current) return;
    const attempt = new AbortController();
    activeRead.current = attempt;
    setState({ kind: 'loading' });
    const current = () => activeRead.current === attempt && !attempt.signal.aborted && isCurrent?.() !== false;
    try {
      const response = await preparePrivateReaderRead(
        client,
        JSON.stringify([workbenchReadKey(search), reportId]),
        () => loadWorkbenchRelatedReports({ data: { search, reportId }, signal: attempt.signal }),
        attempt.signal,
      );
      if (!current()) return;
      if (response.readerBinding.retired || !response.readerOrigin) {
        setState({ kind: 'denied' });
        return;
      }
      setState(
        response.cases[0]?.id === reportId && response.cases.length > 1
          ? { kind: 'ready', cases: response.cases }
          : { kind: 'empty' },
      );
    } catch {
      if (current()) setState({ kind: 'unavailable' });
    } finally {
      if (activeRead.current === attempt) activeRead.current = null;
      attempt.abort();
    }
  }

  const open = state.kind !== 'closed' && isCurrent?.() !== false;
  return (
    <div className="min-w-0">
      <Button
        type="button"
        variant="ghost"
        className={moderationControl}
        data-workbench-related-activator={encodeURIComponent(reportId)}
        aria-expanded={open}
        aria-controls={panel}
        disabled={!client || isCurrent?.() === false}
        onClick={() => void toggle()}
      >
        {open ? m.moderation_workbench_related_close() : m.moderation_workbench_related_reports()}
      </Button>
      <div id={panel} hidden={!open} className="mt-2 min-w-0">
        {open && state.kind === 'loading' ? <p role="status">{m.moderation_queue_loading()}</p> : null}
        {open && state.kind === 'denied' ? <p role="status">{m.moderation_queue_read_denied()}</p> : null}
        {open && state.kind === 'unavailable' ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert">{m.moderation_queue_error()}</p>
            <Button type="button" variant="outline" className={moderationControl} onClick={() => void toggle(true)}>
              {m.moderation_queue_retry()}
            </Button>
          </div>
        ) : null}
        {open && state.kind === 'empty' ? <p role="status">{m.moderation_workbench_related_empty()}</p> : null}
        {open && state.kind === 'ready' ? (
          <ul className="divide-y text-sm">
            {state.cases.map((summary) => (
              <li key={summary.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0 space-y-1">
                  <p>{workbenchTriageOutcome(summary.outcome).value}</p>
                  <p>
                    {m.moderation_queue_details_report_id()}{' '}
                    <ResourceIdentifier
                      label={m.moderation_queue_details_report_id()}
                      value={summary.id}
                      peers={state.cases.map((item) => item.id)}
                    />
                  </p>
                  {summary.reporterId ? (
                    <p className="text-muted-foreground">
                      {m.moderation_workbench_related_reporter()}{' '}
                      <ResourceIdentifier
                        label={m.moderation_workbench_related_reporter()}
                        value={summary.reporterId}
                        peers={state.cases.flatMap((item) => (item.reporterId ? [item.reporterId] : []))}
                      />
                    </p>
                  ) : null}
                </div>
                {summary.id === reportId ? null : caseLink(summary.id)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
