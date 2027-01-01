import { registerTrash } from '../command/trash.ts';
import type { PoolClient, QueryResultRow } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { Entry, EntryInput, ProviderEntry, ProviderInput, Scope } from './contract.ts';
import entryRead from './entry-read.sql';
import timelineRead from './timeline-read.sql';
import totalsRead from './totals-read.sql';
import entryInsert from './entry-insert.sql';
import originRead from './origin-read.sql';
import entryReplace from './entry-replace.sql';
import entryDelete from './entry-delete.sql';
import providersRead from './providers-read.sql';
import providerUpsert from './provider-upsert.sql';
import providerDelete from './provider-delete.sql';
import ownerLock from './owner-lock.sql';

export type Owner = { route: number; accountId: string };
export type Db = Pick<PoolClient, 'query'>;

const roleKeys = ['targetId', 'deviceId', 'softwareId', 'platformId'] as const;
export const scopeKey = (scope: Scope) =>
  [...roleKeys.map((role) => scope[role] ?? ''), scope.progressSessionId ?? ''].join('/');
export const roleIds = (scope: Scope) => roleKeys.flatMap((role) => scope[role] ?? []);

export function requireId(id: string) {
  if (routeOf(id) === null || id === '00000000-0000-0000-0000-000000000000') throw new ProblemError('invalid_request');
}

export function iso(value: string): string {
  const time = new Date(value);
  if (
    !Number.isFinite(time.valueOf()) ||
    value.startsWith('0000') ||
    time.toISOString().slice(0, 19) !== value.slice(0, 19)
  )
    throw new ProblemError('invalid_request');
  return time.toISOString();
}

export function normalizeEntry(input: EntryInput): EntryInput {
  for (const id of roleIds(input)) requireId(id);
  if (input.progressSessionId) requireId(input.progressSessionId);
  if (input.day) iso(`${input.day}T00:00:00Z`);
  if (Boolean(input.startedAt) !== Boolean(input.endedAt) || (input.startedAt && input.day))
    throw new ProblemError('invalid_request');
  if (!input.startedAt || !input.endedAt) {
    if (input.originId || (!input.day && input.durationSeconds === undefined))
      throw new ProblemError('invalid_request');
    return input;
  }
  const startedAt = iso(input.startedAt);
  const endedAt = iso(input.endedAt);
  const elapsedMs = Date.parse(endedAt) - Date.parse(startedAt);
  if (
    elapsedMs <= 0 ||
    elapsedMs > 2678400000 ||
    (input.durationSeconds !== undefined && input.durationSeconds * 1000 > elapsedMs)
  )
    throw new ProblemError('invalid_request');
  return { ...input, startedAt, endedAt, durationSeconds: input.durationSeconds ?? Math.floor(elapsedMs / 1000) };
}

export function normalizeProvider(input: ProviderInput): ProviderInput {
  requireId(input.targetId);
  if (
    Buffer.byteLength(input.sourceAccount) > 128 ||
    Buffer.byteLength(input.externalTitle) > 128 ||
    !input.sourceAccount.trim() ||
    !input.externalTitle.trim()
  )
    throw new ProblemError('invalid_request');
  return { ...input, observedAt: iso(input.observedAt) };
}

type EntryRow = {
  id: string;
  target_id: string;
  device_id: string | null;
  software_id: string | null;
  platform_id: string | null;
  progress_session_id: string | null;
  started_at: Date | null;
  ended_at: Date | null;
  reported_day: string | null;
  duration_seconds: number | null;
  recorded_at: Date;
  measurement: Entry['measurement'];
  revision: number;
};
type ScopeRow = EntryRow & { sort_at: string };
type ProviderRow = {
  id: string;
  target_id: string;
  provider: ProviderEntry['provider'];
  source_account: string;
  external_title: string;
  window: ProviderEntry['window'];
  observed_at: Date;
  duration_seconds: string;
};

export function presentEntry(row: EntryRow, visible: ReadonlySet<string>, showProgress: boolean): Entry {
  return {
    id: row.id,
    revision: row.revision,
    measurement: row.measurement,
    recordedAt: row.recorded_at.toISOString(),
    ...(visible.has(row.target_id) ? { targetId: row.target_id } : {}),
    ...(row.device_id && visible.has(row.device_id) ? { deviceId: row.device_id } : {}),
    ...(row.software_id && visible.has(row.software_id) ? { softwareId: row.software_id } : {}),
    ...(row.platform_id && visible.has(row.platform_id) ? { platformId: row.platform_id } : {}),
    ...(showProgress && row.progress_session_id && visible.has(row.target_id)
      ? { progressSessionId: row.progress_session_id }
      : {}),
    ...(row.started_at && row.ended_at
      ? { startedAt: row.started_at.toISOString(), endedAt: row.ended_at.toISOString() }
      : {}),
    ...(row.reported_day ? { day: row.reported_day } : {}),
    ...(row.duration_seconds === null ? {} : { durationSeconds: row.duration_seconds }),
  };
}

function presentProvider(row: ProviderRow): ProviderEntry {
  return {
    id: row.id,
    targetId: row.target_id,
    provider: row.provider,
    sourceAccount: row.source_account,
    externalTitle: row.external_title,
    window: row.window,
    observedAt: row.observed_at.toISOString(),
    durationSeconds: Number(row.duration_seconds),
  };
}

export function idsOf(row: EntryRow): string[] {
  return [row.target_id, row.device_id, row.software_id, row.platform_id].filter((id) => id !== null);
}

function point<R extends QueryResultRow>(db: Db, sql: string, owner: Owner, parameters: unknown[] = []) {
  return db.query<R>(sql, [owner.route, owner.accountId, ...parameters]).then(({ rows }) => rows);
}

export async function lockOwner(db: Db, owner: Owner) {
  await db.query(ownerLock.sql, [owner.accountId]);
}

export function readEntry(db: Db, owner: Owner, id: string) {
  return point<EntryRow>(db, entryRead.sql, owner, [id]);
}

export function readTimeline(
  db: Db,
  owner: Owner,
  key: string,
  from: string | undefined,
  before: string | undefined,
  after: string[],
  limit: number,
) {
  return point<ScopeRow>(db, timelineRead.sql, owner, [
    key,
    from ?? '-infinity',
    before ?? 'infinity',
    ...after,
    limit,
  ]);
}

export function readTotals(db: Db, owner: Owner, key: string, fromDay?: string, beforeDay?: string) {
  return point<{ measurement: Entry['measurement']; entries: string; measuredEntries: string; seconds: string }>(
    db,
    totalsRead.sql,
    owner,
    [key, fromDay ?? '-infinity', beforeDay ?? '-infinity'],
  );
}

function entryOperands(input: EntryInput) {
  return [
    input.targetId,
    input.deviceId ?? null,
    input.softwareId ?? null,
    input.platformId ?? null,
    input.progressSessionId ?? null,
    input.startedAt ?? null,
    input.endedAt ?? null,
    input.day ?? null,
    input.durationSeconds ?? null,
  ];
}

export async function insertEntry(db: Db, owner: Owner, id: string, input: EntryInput, now: string) {
  const rows = await point<{ id: string; revision: number }>(db, entryInsert.sql, owner, [
    id,
    ...entryOperands(input),
    input.originId ? 'process_elapsed' : 'reported',
    input.originId ?? null,
    now,
  ]);
  return rows[0];
}

export async function existingOrigin(db: Db, owner: Owner, id: string) {
  return (await point<{ id: string; revision: number }>(db, originRead.sql, owner, [id]))[0];
}

export async function replaceEntry(db: Db, owner: Owner, id: string, input: EntryInput, revision: number) {
  const rows = await point<{ id: string; revision: number }>(db, entryReplace.sql, owner, [
    id,
    ...entryOperands(input),
    revision,
  ]);
  return rows[0];
}

export async function deleteEntry(db: Db, owner: Owner, id: string, revision: number) {
  const row = await entryDelete.run(db, { route: owner.route, account: owner.accountId, id, revision });
  if (!row?.deletion_id) return;
  await registerTrash(db, {
    route: owner.route,
    ownerId: owner.accountId,
    kind: 'footprint_entry',
    id,
    deletionId: row.deletion_id,
  });
  return { id, revision };
}

export async function readProviders(db: Db, owner: Owner, targetId: string, after: string, limit: number) {
  const rows = await point<ProviderRow>(db, providersRead.sql, owner, [targetId, after, limit]);
  return rows.map(presentProvider);
}

export async function upsertProvider(db: Db, owner: Owner, id: string, input: ProviderInput) {
  const rows = await point<{ id: string }>(db, providerUpsert.sql, owner, [
    id,
    input.targetId,
    input.provider,
    input.sourceAccount,
    input.externalTitle,
    input.window,
    input.observedAt,
    input.durationSeconds,
  ]);
  return rows[0];
}

export async function deleteProvider(db: Db, owner: Owner, id: string, observedAt: string) {
  const row = await providerDelete.run(db, {
    route: owner.route,
    account: owner.accountId,
    id,
    observed: new Date(observedAt),
  });
  if (!row?.deletion_id) return;
  await registerTrash(db, {
    route: owner.route,
    ownerId: owner.accountId,
    kind: 'footprint_provider_total',
    id,
    deletionId: row.deletion_id,
  });
  return { id };
}
