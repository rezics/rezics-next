import canonicalize from 'canonicalize';
import type { PoolClient } from 'pg';
import { ProblemError } from '../../http/problem-error.ts';
import { parseArchivedProgressSession, type ArchivedProgressSession } from '../copy-archive-format.ts';
import type { ArchiveRecord } from '../library-archive.ts';

type HistoryFacts = Omit<
  ArchivedProgressSession,
  | 'section'
  | 'subject_id_reference'
  | 'version_subject_id_reference'
  | 'revision'
  | 'library_profile_pin'
  | 'last_changed_at'
> & { last_changed_at: string | null };

export type HistoryPreflightMapping = {
  ordinal: number;
  kind: 'session';
  subjectId: string;
  sessionId: string;
};

export function readArchivedHistory(record: ArchiveRecord) {
  try {
    return parseArchivedProgressSession(record, { allowUnknownLastChange: true });
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'invalid_request') return null;
    throw error;
  }
}

export async function readCurrentHistory(
  client: Pick<PoolClient, 'query'>,
  route: number,
  accountId: string,
  sessionId: string,
): Promise<HistoryFacts | null> {
  const result = await client.query<HistoryFacts>(
    `SELECT session_id::text,subject_id::text,version_subject_id::text,
        started_at::text,completed_at::text,last_changed_at::text,
        mode,unit,state,total::text,amount::text,locator,position::text,
        additional_measures,completed_unit_count,episode_completed_count
      FROM library.progress_session
      WHERE route=$1 AND account_id=$2 AND session_id=$3 AND state <> 'retired'`,
    [route, accountId, sessionId],
  );
  return result.rows[0] ?? null;
}

export function historyEvidence(session: HistoryFacts) {
  return {
    sessionId: session.session_id,
    subjectId: session.subject_id,
    editionId: session.version_subject_id,
    startedAt: session.started_at,
    completedAt: session.completed_at,
    lastChangedAt: session.last_changed_at,
    mode: session.mode,
    unit: session.unit,
    total: session.total,
    amount: session.amount,
    additionalMeasures: session.additional_measures ?? null,
  };
}

export type HistoryEvidence = ReturnType<typeof historyEvidence>;

// The instant comparison preserves the six fractional digits used by native recovery and export.
function instant(value: string | null): bigint | null | undefined {
  if (value === null) return null;
  const utc = Date.parse(value);
  const day = value.slice(0, 10);
  const midnight = new Date(`${day}T00:00:00Z`);
  const offset = /[+-](\d{2})(?::\d{2})?$/.exec(value)?.[1];
  if (
    !Number.isFinite(utc) ||
    !Number.isFinite(midnight.valueOf()) ||
    midnight.toISOString().slice(0, 10) !== day ||
    day.startsWith('0000') ||
    (offset !== undefined && Number(offset) > 15)
  )
    return undefined;
  const fraction = /\.(\d{1,6})/.exec(value)?.[1] ?? '';
  return BigInt(utc) * 1000n + BigInt(fraction.padEnd(6, '0').slice(3));
}

export function validHistoryTimeline(source: HistoryFacts, now: number): boolean {
  const start = instant(source.started_at);
  const finish = instant(source.completed_at);
  const changed = instant(source.last_changed_at);
  return (
    typeof start === 'bigint' &&
    typeof changed === 'bigint' &&
    finish !== undefined &&
    changed >= start &&
    changed <= BigInt(now) * 1000n &&
    (source.state === 'completed') === (finish !== null) &&
    (finish === null || (finish >= start && finish <= changed))
  );
}

export function historyDifferences(
  source: HistoryFacts,
  current: HistoryFacts,
  targetSubjectId: string,
  targetEditionId: string | null,
): string[] {
  const fields: string[] = [];
  if (current.subject_id !== targetSubjectId) return ['session-subject'];
  if (current.version_subject_id !== targetEditionId) fields.push('edition');
  if (instant(current.started_at) !== instant(source.started_at)) fields.push('start-time');
  if (instant(current.completed_at) !== instant(source.completed_at)) fields.push('completion-time');
  if (instant(current.last_changed_at) !== instant(source.last_changed_at)) fields.push('last-change-time');
  for (const field of ['state', 'mode', 'unit', 'locator'] as const) {
    if (source[field] !== current[field]) fields.push(field);
  }
  for (const field of ['amount', 'total', 'position'] as const)
    if (decimalValue(source[field]) !== decimalValue(current[field])) fields.push(field);
  if (source.completed_unit_count !== current.completed_unit_count) fields.push('completed-unit-count');
  if (
    source.episode_completed_count !== undefined &&
    source.episode_completed_count !== current.episode_completed_count
  )
    fields.push('episode-completed-count');
  if (
    source.additional_measures !== undefined &&
    canonicalize(source.additional_measures) !== canonicalize(current.additional_measures)
  )
    fields.push('additional-measures');
  return fields;
}

function decimalValue(value: string | null) {
  return value?.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') ?? null;
}
