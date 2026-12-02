import type { CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import type { GeoSubscriptionCondition, GeoSubscriptionState } from './geo-subscriptions.ts';

export const MAX_GEO_SUBSCRIPTIONS = 20;

export type GeoSubscription = Readonly<{
  id: string;
  condition: GeoSubscriptionCondition;
  state: GeoSubscriptionState;
  revision: number;
  createdAt: string;
  updatedAt: string;
  enrolledAt: string | null;
}>;

type Owner = Readonly<{ route: number; accountId: string }>;
type SubscriptionRevision = Pick<GeoSubscription, 'id' | 'state' | 'revision'>;

const fields = `subscription_id AS id, condition, state, revision,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt",
  to_char(enrolled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "enrolledAt"`;

export async function listGeoSubscriptions(db: CommandTransaction, owner: Owner): Promise<GeoSubscription[]> {
  const result = await db.query<GeoSubscription>(
    `SELECT ${fields} FROM library.geo_subscription
     WHERE route = $1 AND account_id = $2 ORDER BY subscription_id LIMIT $3`,
    [owner.route, owner.accountId, MAX_GEO_SUBSCRIPTIONS],
  );
  return result.rows;
}

export async function readGeoSubscription(
  db: CommandTransaction,
  owner: Owner,
  id: string,
  lock = false,
): Promise<GeoSubscription | null> {
  const result = await db.query<GeoSubscription>(
    `SELECT ${fields} FROM library.geo_subscription
     WHERE route = $1 AND account_id = $2 AND subscription_id = $3${lock ? ' FOR UPDATE' : ''}`,
    [owner.route, owner.accountId, id],
  );
  return result.rows[0] ?? null;
}

export async function insertGeoSubscription(
  tx: CommandTransaction,
  owner: Owner,
  {
    id,
    condition,
    state,
    at,
  }: { id: string; condition: GeoSubscriptionCondition; state: GeoSubscriptionState; at: string },
): Promise<SubscriptionRevision | null> {
  const result = await tx.query<SubscriptionRevision>(
    `INSERT INTO library.geo_subscription
       (route, account_id, subscription_id, slot, condition, state, revision, created_at, updated_at, enrolled_at)
     SELECT $1, $2, $3, candidate.slot, $4::jsonb, $5, 1, $6, $6,
       CASE WHEN $5 = 'active' THEN $6::timestamptz END
     FROM generate_series(1, $7::integer) AS candidate(slot)
     WHERE NOT EXISTS (
       SELECT 1 FROM library.geo_subscription
       WHERE route = $1 AND account_id = $2 AND slot = candidate.slot
     )
     ORDER BY candidate.slot LIMIT 1
     ON CONFLICT (route, account_id, slot) DO NOTHING
     RETURNING subscription_id AS id, state, revision`,
    [owner.route, owner.accountId, id, jsonParameter(condition), state, at, MAX_GEO_SUBSCRIPTIONS],
  );
  return result.rows[0] ?? null;
}

export async function reviseGeoSubscription(
  tx: CommandTransaction,
  owner: Owner,
  {
    id,
    condition,
    state,
    at,
  }: { id: string; condition: GeoSubscriptionCondition; state: GeoSubscriptionState; at: string },
): Promise<SubscriptionRevision> {
  const result = await tx.query<SubscriptionRevision>(
    `UPDATE library.geo_subscription
     SET condition = $4::jsonb, state = $5, revision = revision + 1, updated_at = $6,
         enrolled_at = CASE WHEN $5 = 'active' THEN $6::timestamptz END
     WHERE route = $1 AND account_id = $2 AND subscription_id = $3
     RETURNING subscription_id AS id, state, revision`,
    [owner.route, owner.accountId, id, jsonParameter(condition), state, at],
  );
  const row = result.rows[0];
  if (!row) throw new Error('Locked Geo subscription is missing');
  return row;
}

export async function deleteGeoSubscription(tx: CommandTransaction, owner: Owner, id: string): Promise<void> {
  await tx.query('DELETE FROM library.geo_subscription WHERE route = $1 AND account_id = $2 AND subscription_id = $3', [
    owner.route,
    owner.accountId,
    id,
  ]);
}
