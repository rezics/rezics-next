import { Type as t } from 'typebox';
import { createReadingReport, readingReportReader, ReadingReportError } from '../reading-report.ts';
import { invalid } from './library-requests.ts';
import { AgentError, closed, id, tool, type AgentContext } from './runtime.ts';

function restart(): never {
  throw new AgentError('Discard this partial report. Start the same year and metric again without a cursor.', {
    code: 'goal_report_changed',
    next: 'restart_selection',
  });
}

// One private, activity-only SDK accumulator per dispatcher. Neither rows nor native cursors leave the host.
export function goalProgressTool(context: AgentContext) {
  let visit:
    | { year: number; metric: string; cursor: string; expires: number; report: ReturnType<typeof createReadingReport> }
    | undefined;
  let busy = false;
  return tool(
    'library_yearly_goal_progress',
    'Check one book metric over the whole reported finish year. Continue with next as cursor and the same year and metric in this live session until complete. Cancel a pending report with its cursor and cancel true. Amounts cover logged values only. Retain null, missing and unsupported coverage.',
    t.Object(
      {
        year: t.Integer({ minimum: 1, maximum: 9999 }),
        metric: t.Enum(['books', 'pages', 'seconds'] as const),
        cursor: t.Optional(id),
        cancel: t.Optional(t.Literal(true)),
      },
      closed,
    ),
    async ({ year, metric, cursor, cancel }) => {
      if (busy)
        throw new AgentError('Wait for the current report request to finish.', {
          code: 'goal_report_busy',
          next: 'retry_same_request',
        });
      if (visit && visit.expires <= Date.now()) visit = undefined;
      if (cursor && (!visit || visit.cursor !== cursor || visit.year !== year || visit.metric !== metric)) restart();
      if (cancel) {
        if (!cursor || !visit) invalid('Supply the cursor for the pending goal report.');
        visit = undefined;
        return { state: 'cancelled', next: null };
      }
      if (!cursor) visit = undefined;
      const report = visit?.report ?? createReadingReport({ year });
      busy = true;
      try {
        const complete = await report.step(readingReportReader(context.kernel()), AbortSignal.timeout(30_000));
        const selected = { year, metric, examined: report.examined };
        if (!complete) {
          const next = crypto.randomUUID();
          visit = { year, metric, cursor: next, report, expires: Date.now() + 15 * 60_000 };
          return { ...selected, state: 'pending', next, expiresAt: new Date(visit.expires).toISOString() };
        }
        visit = undefined;
        const [series] = complete.series;
        return {
          ...selected,
          state: 'complete',
          next: null,
          reportRevision: complete.revision,
          amount: series[metric],
          books: series.books,
          unsupported: series.unsupported,
          ...(metric === 'pages' && { missingPages: series.missingPages }),
          ...(metric === 'seconds' && { missingSeconds: series.missingSeconds }),
        };
      } catch (error) {
        if (error instanceof ReadingReportError && error.reason !== 'unavailable') {
          visit = undefined;
          if (error.reason === 'changed') restart();
          throw new AgentError('Check access to this reader’s private report.', {
            code: 'access_required',
            next: 'check_access',
          });
        }
        throw new AgentError('Report unavailable. Retry the same page without changing a target.', {
          code: 'goal_report_unavailable',
          next: 'retry_same_request',
          retryable: true,
        });
      } finally {
        busy = false;
      }
    },
    { access: 'private', operations: ['library_reading_insights.report'] },
  );
}
