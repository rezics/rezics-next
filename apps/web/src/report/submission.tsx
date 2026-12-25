import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function reportTargetKind(kind: 'account' | 'board' | 'manuscript' | 'thread' | 'post' | 'subject' | 'realm') {
  return {
    account: m.public_account_heading,
    board: m.reporter_status_board,
    manuscript: m.reporter_status_manuscript,
    thread: m.reporter_status_thread,
    post: m.reporter_status_post,
    subject: m.reporter_status_subject,
    realm: m.reporter_status_realm,
  }[kind]();
}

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

/** Match the tail of the reporter's receipt, never a target or account identifier. */
export function ReportMarker({ id }: { id: string }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1 text-sm text-muted-foreground">
      {m.reporter_status_report_id()}{' '}
      <bdi dir="ltr" className="font-mono text-foreground">
        …{id.slice(-8)}
      </bdi>
    </span>
  );
}
