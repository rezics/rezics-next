import {
  hasOpeningTime,
  isStandingPreferences,
  OPENING_REQUEST_LIMIT,
  type OpeningPage,
  type OpeningQuery,
  type StandingMatch,
  type StandingPreferences,
  type StandingRecord,
} from '@rezics/openings';
import { authoritativeTimeValue, mintReadTime } from '../../command/command.ts';
import { jsonArrayParameter } from '../../database/json.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccessClient, AccountActor } from '../../request/access.ts';
import { seal, unseal } from '../../tokens/seal.ts';
import { openingVenueKey } from '../planning.ts';
import { publicActivity } from '../projection.ts';
import { activeAccounts, missing, publicIds, subjectIds, type OpeningConfig, type Venue } from '../store.ts';
import { matchingOffer, type Supply } from './matching.ts';
import { target } from './offers.ts';
import conflictsSql from './conflicts.sql';
import duplicateSql from './duplicate.sql';
import getSql from './get.sql';
import listSql from './list.sql';
import offersSql from './offers.sql';

type Saved = { id: string; revision: number; preferences: StandingPreferences };
type Offer = Venue & { requested: boolean; booked: boolean; is_full: boolean };
type Candidate = Supply & { head: Offer; venueKey: string };
type Conflict = { venue_id: string; id: string; occupied: boolean; blocked: string[] };
type Match = { item: StandingMatch; subjects: string[] };

function cursor(config: OpeningConfig, accountId: string, token?: string, saved?: Saved) {
  const scope = JSON.stringify(['opening.standing.v1', accountId, saved?.id, saved?.revision]);
  const after = token ? unseal(config.tokens, scope, token) : 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  if (typeof after !== 'string') throw new ProblemError('invalid_cursor');
  return {
    after,
    next: (rows: { id: string }[]) => (rows.length > 20 ? seal(config.tokens, scope, rows[19]!.id) : null),
  };
}

function checked(row: Saved) {
  if (!isStandingPreferences(row.preferences)) throw new Error('Invalid stored standing request');
  return row;
}

function project(row: Saved, visible: Set<string>): StandingRecord {
  return {
    standingId: row.id,
    revision: row.revision,
    ...(visible.has(row.preferences.subjectId) ? { preferences: row.preferences } : {}),
  };
}

export async function duplicateStandingId(
  config: OpeningConfig,
  account_id: string,
  preferences: StandingPreferences,
  deadline: number,
) {
  const row = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    await partitionReadClient(db, 0);
    if (!(await activeAccounts(db, [account_id])).has(account_id)) throw new ProblemError('forbidden');
    const params = { account_id, ...target(preferences) };
    const result = await db.query<{ id: string }>(duplicateSql.sql, nativeQueryValues(duplicateSql, params));
    return result.rows[0];
  });
  if (row && (await publicIds(config, [preferences.subjectId], deadline)).has(preferences.subjectId)) return row.id;
}

async function conflicts(db: AccessClient, account_id: string, candidates: Candidate[]) {
  const slots = candidates.flatMap(({ head, venueKey, windows }) => {
    const resources = [venueKey, ...head.definition.resources.map((r) => 'resource/' + r.id)];
    return windows.map((w) => ({
      venue_id: head.id,
      host_id: head.owner_id,
      id: w.id,
      starts: w.start,
      ends: w.end,
      resources,
    }));
  });
  const result = new Map<string, Conflict>();
  if (slots.length) {
    const params = { account_id, windows: jsonArrayParameter(slots) };
    const { rows } = await db.query<Conflict>(conflictsSql.sql, nativeQueryValues(conflictsSql, params));
    for (const row of rows) result.set(row.venue_id + '/' + row.id, row);
  }
  return result;
}

// A room can still match when an unrelated room needs an occupied resource.
// A dated listing must retain at least one compatible interval after exclusions.
function available(
  { head, venueKey, windows, activityIds: eligible }: Candidate,
  blocked: Map<string, Conflict>,
): Match[] {
  const { id, version, definition, requested, booked } = head;
  const { title, venue, region, timezone, currency, exponent } = definition;
  if (!region) return [];
  const choices = windows.flatMap((w) => {
    const state = blocked.get(id + '/' + w.id);
    if (!state || state.occupied || state.blocked.includes(venueKey)) return [];
    const activityIds = w.activityIds.filter(
      (key) =>
        !definition.activities
          .find((a) => a.id === key)!
          .requirements.some((r) => state.blocked.includes('resource/' + r.resourceId)),
    );
    return activityIds.length ? [{ ...w, activityIds }] : [];
  });
  if (definition.windows.length && !choices.length) return [];
  const ids = new Set(choices.length ? choices.flatMap((w) => w.activityIds) : eligible);
  const activities = definition.activities.filter((a) => ids.has(a.id)).map(publicActivity);
  return [
    {
      item: {
        id,
        version,
        title,
        venue,
        region,
        timezone,
        currency,
        exponent,
        requested,
        booked,
        activities,
        windows: choices,
      },
      subjects: subjectIds(definition),
    },
  ];
}

async function matches(
  db: AccessClient,
  account_id: string,
  preferences: StandingPreferences,
  after: string,
  now: number,
) {
  const params = { ...target(preferences), after, account_id, now: BigInt(now), cohort_limit: OPENING_REQUEST_LIMIT };
  const { rows } = await db.query<Offer>(offersSql.sql, nativeQueryValues(offersSql, params));
  const selected = rows.slice(0, 20);
  const live = await activeAccounts(
    db,
    selected.map((row) => row.owner_id),
  );
  const candidates = selected.flatMap((head) => {
    if (
      !head.listed ||
      head.retired ||
      head.owner_id === account_id ||
      !live.has(head.owner_id) ||
      (head.is_full && !head.requested && !head.booked)
    )
      return [];
    const offer = matchingOffer(preferences, head, now);
    return offer ? [{ head, venueKey: openingVenueKey(head), ...offer }] : [];
  });
  const blocked = await conflicts(db, account_id, candidates);
  return { rows, items: candidates.flatMap((c) => available(c, blocked)) };
}

export async function readStanding(
  config: OpeningConfig,
  actor: AccountActor,
  query: OpeningQuery,
  deadline: number,
): Promise<OpeningPage> {
  const { accountId: account_id } = actor;
  const result = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    await partitionReadClient(db, 0);
    if (!(await activeAccounts(db, [account_id])).has(account_id)) throw new ProblemError('forbidden');
    if (!query.standingId) {
      const { after, next } = cursor(config, account_id, query.cursor);
      const { rows } = await db.query<Saved>(listSql.sql, nativeQueryValues(listSql, { account_id, after }));
      return { list: rows.slice(0, 20).map(checked), nextCursor: next(rows) };
    }

    const { rows } = await db.query<Saved>(getSql.sql, nativeQueryValues(getSql, { account_id, id: query.standingId }));
    const saved = checked(rows[0] ?? missing());
    const { after, next } = cursor(config, account_id, query.cursor, saved);
    const now = Date.parse(authoritativeTimeValue(await mintReadTime(db, config.clock)));
    if (!hasOpeningTime(saved.preferences, now)) {
      return { saved, matches: [], nextCursor: null };
    }
    const page = await matches(db, account_id, saved.preferences, after, now);
    return { saved, matches: page.items, nextCursor: next(page.rows) };
  });

  // Subject visibility uses its own checkout. Align discovery with conversion,
  // which requires every linked Subject on the same venue to remain public.
  if (result.list) {
    const visible = await publicIds(
      config,
      result.list.map((row) => row.preferences.subjectId),
      deadline,
    );
    return {
      items: [],
      standingRequests: result.list.map((row) => project(row, visible)),
      nextCursor: result.nextCursor,
    };
  }
  const ids = [result.saved.preferences.subjectId, ...result.matches.flatMap((m) => m.subjects)];
  const visible = await publicIds(config, ids, deadline);
  const standingRequest = project(result.saved, visible);
  if (!standingRequest.preferences) return { items: [], standingRequest, matches: [], nextCursor: null };
  return {
    items: [],
    standingRequest,
    nextCursor: result.nextCursor,
    matches: result.matches.filter((m) => m.subjects.every((id) => visible.has(id))).map((m) => m.item),
  };
}
