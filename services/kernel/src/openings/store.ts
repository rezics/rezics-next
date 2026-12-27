import type { Pool } from 'pg';
import {
  OPENING_REQUEST_LIMIT,
  isOpeningDefinition,
  isOpeningIntent,
  type OpeningDefinition,
  type OpeningIntent,
  type OpeningRound,
} from '@rezics/openings';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { jsonArrayParameter, jsonObjectParameter } from '../database/json.ts';
import { nativeSourceQuery, nativeQueryValues } from '../database/native-source-query.ts';
import { partitionReadClients } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import getSql from './head.sql';
import lockSql from './lock.sql';
import createSql from './create.sql';
import advanceSql from './advance.sql';
import subjectsSql from './index-subjects.sql';
import participantSql from './participant.sql';
import poolSql from './pool.sql';
import countSql from './count.sql';
import expireSql from './expire.sql';
import changeSql from './change-intents.sql';

export type OpeningConfig = {
  pool: Pool;
  clock: () => Date;
  tokens: KeyRing;
  publicSubjects: (ids: string[], deadline: number) => Promise<ReadonlySet<string>>;
};

export type Round = OpeningRound & { noticeAt: number };
export type StoredVenue = {
  id: string;
  owner_id: string | null;
  version: number;
  listed: boolean;
  retired: boolean;
  definition: OpeningDefinition;
  current_round: Round | null;
};
export type Venue = StoredVenue & { owner_id: string };
export function hasOwner<T extends StoredVenue>(row: T): row is T & Venue {
  return row.owner_id !== null;
}
export type Participant = {
  account_id: string;
  intent_id: string;
  preferences: OpeningIntent;
  submitted_at: number;
  excluded: number[];
  available: string[] | null;
  invited: string | null;
  accepted: boolean | null;
  booking: string | null;
};

export function invalid(): never {
  throw new ProblemError('invalid_request');
}
export function missing(): never {
  throw new ProblemError('not_found');
}
export function conflict(detail?: string): never {
  throw new ProblemError('conflict', detail ? { detail } : {});
}
export function requireReader(actor: AccountActor) {
  if (actor.kind !== 'account' || !actor.scopes.includes('opening:read')) throw new ProblemError('forbidden');
}

export function subjectIds(value: Pick<OpeningDefinition, 'activities'>): string[] {
  return [...new Set(value.activities.flatMap((a) => (a.subjectId ? [a.subjectId] : [])))];
}

export async function publicIds(config: Pick<OpeningConfig, 'publicSubjects'>, ids: string[], deadline: number) {
  const allowed = new Set<string>();
  const distinct = [...new Set(ids.filter((id) => routeOf(id) !== null))];
  for (let i = 0; i < distinct.length; i += 100) {
    for (const id of await config.publicSubjects(distinct.slice(i, i + 100), deadline)) allowed.add(id);
  }
  return allowed;
}

export async function activeAccounts(db: AccessClient, accounts: (string | null)[]) {
  const ids = [...new Set(accounts.filter((id): id is string => id !== null))];
  const active = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const keys = ids.slice(i, i + 100);
    await partitionReadClients(db, [...new Set(keys.map((id) => partitionOf(routeOf(id) ?? missing())))]);
    for (const row of await readNativeAccountStates(db, keys)) {
      if (row.state === 'active' && !row.fenced) active.add(row.id);
    }
  }
  return active;
}

export async function venue(db: AccessClient, id: string, lock = false) {
  if (routeOf(id) !== 0) missing();
  const sql = lock ? lockSql : getSql;
  const head = (await db.query<StoredVenue>(sql.sql, nativeQueryValues(sql, { id }))).rows[0];
  if (!head || !hasOwner(head) || !(await activeAccounts(db, [head.owner_id])).has(head.owner_id)) missing();
  if (!isOpeningDefinition(head.definition)) throw new Error('Invalid stored opening definition');
  return head;
}

export async function publish(db: AccessClient, head: Venue, create: boolean, refreshSubjects: boolean) {
  const { id, listed, owner_id, version, retired, current_round } = head;
  const definition = jsonObjectParameter(head.definition);
  if (create) await nativeSourceQuery(db, createSql, { id, listed, owner_id, definition });
  else {
    const params = {
      id,
      listed,
      definition,
      version,
      retired,
      current_round: current_round ? jsonObjectParameter(current_round) : null,
    };
    const result = await db.query(advanceSql.sql, nativeQueryValues(advanceSql, params));
    if (result.rowCount !== 1) conflict();
    head.version++;
  }
  if (refreshSubjects)
    await nativeSourceQuery(db, subjectsSql, { id, subjects: listed && !retired ? subjectIds(head.definition) : [] });
}

function participant(row: Participant) {
  if (!isOpeningIntent(row.preferences)) throw new Error('Invalid stored opening request');
  return row;
}

export async function own(db: AccessClient, id: string, account_id: string) {
  const row = (await db.query<Participant>(participantSql.sql, nativeQueryValues(participantSql, { id, account_id })))
    .rows[0];
  return row ? participant(row) : undefined;
}

export function current(row: Participant, now: number) {
  return row.booking !== null || row.preferences.until === undefined || row.preferences.until > now;
}

export async function expire(db: AccessClient, id: string, now: number) {
  await nativeSourceQuery(db, expireSql, { id, now: BigInt(now) });
}

export async function full(db: AccessClient, id: string, now: number, admit = false) {
  const result = await db.query<{ size: number; live: number }>(
    countSql.sql,
    nativeQueryValues(countSql, { id, now: BigInt(now) }),
  );
  const { size, live } = result.rows[0]!;
  if (admit && live < OPENING_REQUEST_LIMIT && size >= OPENING_REQUEST_LIMIT) await expire(db, id, now);
  return live >= OPENING_REQUEST_LIMIT;
}

export async function cohort(db: AccessClient, id: string) {
  const rows = (await db.query<Participant>(poolSql.sql, nativeQueryValues(poolSql, { id }))).rows;
  if (rows.length > OPENING_REQUEST_LIMIT) throw new Error('Opening request bound exceeded');
  return rows.map(participant);
}

export async function save(db: AccessClient, head: Venue, participants: Participant[]) {
  if (participants.length)
    await nativeSourceQuery(db, changeSql, {
      id: head.id,
      host_id: head.owner_id,
      changes: jsonArrayParameter(participants),
    });
}
