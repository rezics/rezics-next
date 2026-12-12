import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function submittedReason(reason: string): string {
  switch (reason) {
    case 'off_topic':
      return m.report_off_topic();
    case 'inappropriate':
      return m.report_inappropriate();
    case 'spam':
      return m.report_spam();
    case 'illegal':
      return m.report_illegal();
    case 'other':
      return m.report_other();
    default:
      return reason;
  }
}

export function ReportTime({ instant }: { instant: string }) {
  if (!Number.isFinite(Date.parse(instant))) return m.moderation_workbench_triage_time_unavailable();
  return (
    <time className="tabular-nums" dateTime={instant}>
      {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(
        new Date(instant),
      )}{' '}
      UTC
    </time>
  );
}
