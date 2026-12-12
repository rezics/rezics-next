import { submittedReason } from '../../report/submission';
import { m } from '../../paraglide/messages.js';
import { workbenchReadKey, type WorkbenchSearch } from '../workbench-queue/scope';
import type { WorkbenchCase } from '../workbench-queue/read';

export type WorkbenchTriagePresence = 'present' | 'absent' | 'unavailable';
export function workbenchTriageIdentity(page: {
  search: WorkbenchSearch;
  readKey?: string;
  generation?: string;
}): string {
  return `${page.readKey ?? workbenchReadKey(page.search)}\n${page.generation ?? ''}`;
}

export function workbenchTriageType(kind: WorkbenchCase['kind']): string {
  return kind === 'appeal' ? m.moderation_workbench_triage_appeal() : m.moderation_workbench_triage_report();
}

export function workbenchTriageTargetKind(kind: WorkbenchCase['target']['kind']): string {
  if (kind === 'post') return m.reporter_status_post();
  if (kind === 'thread') return m.reporter_status_thread();
  if (kind === 'board') return m.reporter_status_board();
  if (kind === 'realm') return m.reporter_status_realm();
  return m.moderation_workbench_triage_target_subject();
}

export function workbenchTriageReason(reason: string | null): { value: string; presence: WorkbenchTriagePresence } {
  if (reason === null || reason.trim() === '')
    return { value: m.moderation_workbench_triage_reason_unavailable(), presence: 'unavailable' };
  return { value: submittedReason(reason), presence: 'present' };
}

export function workbenchTriageOutcome(outcome: WorkbenchCase['outcome'] | string): {
  value: string;
  presence: WorkbenchTriagePresence;
} {
  if (outcome === 'actioned') return { value: m.moderation_actioned(), presence: 'present' };
  if (outcome === 'dismissed') return { value: m.moderation_dismissed(), presence: 'present' };
  if (outcome === 'withdrawn') return { value: m.reporter_status_withdrawn(), presence: 'present' };
  if (outcome === null) return { value: m.reporter_status_pending(), presence: 'absent' };
  return { value: m.moderation_workbench_triage_outcome_unavailable(), presence: 'unavailable' };
}

export function workbenchTriageTime(createdAt: string, locale: string): { iso: string; readable: string } | null {
  if (!createdAt.trim() || !Number.isFinite(Date.parse(createdAt))) return null;
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    return {
      iso: createdAt,
      readable:
        new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'UTC',
        }).format(date) + ' UTC',
    };
  } catch {
    return null;
  }
}
