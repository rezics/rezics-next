import { ResourceIdentifier } from '../resource-identifier';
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
    case 'realm_rule':
      return m.report_realm_rule();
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

/** A receipt links to the report itself. Copying it must never navigate or select the reported item. */
export function ReportMarker({ id, peers }: { id: string; peers?: readonly string[] }) {
  return <ResourceIdentifier value={id} peers={peers} label={m.reporter_status_report_id()} />;
}
