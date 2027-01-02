import {
  hasOpeningTime,
  isStandingPreferences,
  type OpeningDefinition,
  type OpeningIntent,
  type OpeningReceipt,
  type StandingCommand,
} from '@rezics/openings';
import { registerTrash } from '../../command/trash.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import type { AccessClient } from '../../request/access.ts';
import { newId } from '../../route/route.ts';
import { conflict, invalid, type Venue } from '../store.ts';
import { matchingOffer, venueIntent } from './matching.ts';
import { target } from './offers.ts';
import createSql from './create.sql';
import lockSql from './lock.sql';
import removeSql from './remove.sql';
import updateSql from './update.sql';

async function remove(
  db: AccessClient,
  account_id: string,
  id: string,
  revision: number,
  now: number,
  recoverable: boolean,
): Promise<OpeningReceipt> {
  const { rows } = await db.query<OpeningReceipt>(
    removeSql.sql,
    nativeQueryValues(removeSql, { account_id, id, revision, at: new Date(now).toISOString() }),
  );
  const saved = rows[0] ?? conflict();
  if (recoverable)
    await registerTrash(db, {
      route: 0,
      ownerId: account_id,
      kind: 'opening_standing',
      id,
      deletedAt: new Date(now).toISOString(),
    });
  return saved;
}

// Resolve the existing ID only after the failed command transaction has rolled back.
export class DuplicateStandingTarget extends Error {}

export async function writeStanding(
  db: AccessClient,
  account_id: string,
  input: Extract<StandingCommand, { kind: 'saveStanding' | 'removeStanding' }>,
  now: number,
): Promise<OpeningReceipt> {
  if (input.kind === 'removeStanding') return remove(db, account_id, input.standingId, input.revision, now, true);
  const { standingId, revision, preferences } = input;
  if ((standingId === undefined) !== (revision === undefined) || !isStandingPreferences(preferences)) invalid();
  if (!hasOpeningTime(preferences, now)) invalid();

  const params = {
    account_id,
    id: standingId ?? newId(0),
    ...target(preferences),
    preferences: jsonObjectParameter(preferences),
  };
  try {
    const result =
      revision === undefined
        ? await db.query<OpeningReceipt>(createSql.sql, nativeQueryValues(createSql, params))
        : await db.query<OpeningReceipt>(updateSql.sql, nativeQueryValues(updateSql, { ...params, revision }));
    if (!result.rows.length && revision === undefined) throw new DuplicateStandingTarget();
    return result.rows[0] ?? conflict();
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === '23505' &&
      'constraint' in error &&
      error.constraint === 'standing_target'
    )
      throw new DuplicateStandingTarget();
    throw error;
  }
}

// The caller owns the venue lock, Subject admission, participation checks and
// receipt. Losing the subsequent venue write rolls back this transfer too.
export async function convertStanding(
  db: AccessClient,
  account_id: string,
  input: Extract<StandingCommand, { kind: 'convertStanding' }>,
  head: Venue,
  available: OpeningDefinition,
  now: number,
): Promise<OpeningIntent> {
  const { standingId: id, revision, activityId } = input;
  if (
    head.id !== input.id ||
    head.version !== input.version ||
    !head.listed ||
    head.retired ||
    head.owner_id === account_id
  )
    conflict();
  const { rows } = await db.query<{ revision: number; preferences: unknown }>(
    lockSql.sql,
    nativeQueryValues(lockSql, { account_id, id }),
  );
  const row = rows[0];
  if (!row || row.revision !== revision || !isStandingPreferences(row.preferences)) conflict();
  if (!matchingOffer(row.preferences, head, now, available)?.activityIds.includes(activityId)) conflict();
  const intent = venueIntent(row.preferences, [activityId]);
  await remove(db, account_id, id, revision, now, false);
  return intent;
}
