import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { AccessClient } from '../request/access.ts';

const track = 'contribution';
const version = 1;
const firstPostXp = 100;
const operationBudgetMs = 2_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nilUuid = '00000000-0000-0000-0000-000000000000';

export type ContributionProgress = Readonly<{
  track: typeof track;
  version: typeof version;
  totalXp: number;
  level: 1 | 2;
  levelStartXp: number;
  nextLevelXp: number | null;
}>;

export type CorrectionReason = 'source_withdrawn' | 'eligibility_corrected';

export type ContributionXpActivity = Readonly<
  { recordedAt: string } & (
    | { kind: 'first_post'; xpDelta: 100 }
    | { kind: 'correction'; xpDelta: -100; reason: CorrectionReason }
  )
>;

export type XpEntryReceipt = Readonly<{ entryId: string }>;

export type ContributionTrack = Readonly<{
  progress: ContributionProgress;
  activity: readonly ContributionXpActivity[];
}>;

type ActionIdentity = Readonly<{ accountId: string; actionId: string }>;
type GrantInput = ActionIdentity & Readonly<{ sourceEventId: string }>;
type CorrectionInput = ActionIdentity & Readonly<{ grantEntryId: string; reason: CorrectionReason }>;

type EntryRow = Readonly<{
  entry_id: string;
  account_id: string;
  kind: 'first_post' | 'correction';
  source_event_id: string | null;
  reverses_entry_id: string | null;
  correction_reason: CorrectionReason | null;
}>;

export class ProgressionConflictError extends Error {
  constructor() {
    super('The contribution XP action does not match an eligible entry');
    this.name = 'ProgressionConflictError';
  }
}

function normalizeUuid(value: string): string {
  if (value.length !== 36 || !uuid.test(value) || value === nilUuid)
    throw new TypeError('Invalid progression identity');
  return value.toLowerCase();
}

function normalizeGrant(input: GrantInput): GrantInput {
  const { sourceEventId } = input;
  if (sourceEventId.length === 0 || sourceEventId.length > 128 || /[^\x21-\x7e]/u.test(sourceEventId))
    throw new TypeError('Invalid progression source event identity');
  return { accountId: normalizeUuid(input.accountId), actionId: normalizeUuid(input.actionId), sourceEventId };
}

async function findAction(client: AccessClient, actionId: string): Promise<EntryRow | undefined> {
  // A new statement sees the committed row when an in-flight insert won the unique key.
  const { rows } = await client.query<EntryRow>(
    `SELECT entry_id, account_id, kind, source_event_id, reverses_entry_id, correction_reason
       FROM progression.xp_entry WHERE action_id = $1 AND track = $2 AND version = $3`,
    [actionId, track, version],
  );
  return rows[0];
}

async function findGrant(client: PoolClient, input: GrantInput): Promise<XpEntryReceipt | null> {
  const existing = await findAction(client, input.actionId);
  if (!existing) return null;
  if (
    existing.kind !== 'first_post' ||
    existing.account_id !== input.accountId ||
    existing.source_event_id !== input.sourceEventId
  )
    throw new ProgressionConflictError();
  return { entryId: existing.entry_id };
}

/** Recover a historical exact grant for internal reconciliation. */
export async function findFirstPostXpGrant(pool: Pool, input: GrantInput): Promise<XpEntryReceipt | null> {
  const grant = normalizeGrant(input);
  return withBoundedReadConnection(pool, Date.now() + operationBudgetMs, (client) => findGrant(client, grant));
}

/** Trusted owner port for a previously admitted first-post action. */
export async function grantFirstPostXp(
  pool: Pool,
  input: GrantInput,
  guard?: (client: PoolClient) => Promise<void>,
): Promise<XpEntryReceipt> {
  const grant = normalizeGrant(input);
  const { accountId, actionId, sourceEventId } = grant;
  return withBoundedCommandConnection(pool, Date.now() + operationBudgetMs, async (client) => {
    if (guard) {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await guard(client);
    }
    const { rows } = await client.query<{ entry_id: string }>(
      `INSERT INTO progression.xp_entry
         (account_id, track, version, kind, entry_id, action_id, source_event_id, xp_delta)
       VALUES ($1, $2, $3, 'first_post', $4, $5, $6, $7)
       ON CONFLICT DO NOTHING RETURNING entry_id`,
      [accountId, track, version, crypto.randomUUID(), actionId, sourceEventId, firstPostXp],
    );
    const receipt = rows[0] ? { entryId: rows[0].entry_id } : await findGrant(client, grant);
    if (!receipt) throw new ProgressionConflictError();
    if (guard) await client.query('COMMIT');
    return receipt;
  });
}

/** Append the sole compensation on the owning write transaction and preserve its history. */
export async function applyContributionXpCorrection(
  client: AccessClient,
  input: CorrectionInput,
): Promise<XpEntryReceipt> {
  const accountId = normalizeUuid(input.accountId);
  const actionId = normalizeUuid(input.actionId);
  const grantEntryId = normalizeUuid(input.grantEntryId);
  const { reason } = input;
  if (reason !== 'source_withdrawn' && reason !== 'eligibility_corrected')
    throw new TypeError('Invalid progression correction reason');

  const { rows } = await client.query<{ entry_id: string }>(
    `INSERT INTO progression.xp_entry
       (account_id, track, version, kind, entry_id, action_id, xp_delta, reverses_entry_id, correction_reason)
     SELECT account_id, track, version, 'correction', $5, $6, -xp_delta, entry_id, $7
     FROM progression.xp_entry
     WHERE account_id = $1 AND track = $2 AND version = $3 AND kind = 'first_post' AND entry_id = $4
     ON CONFLICT DO NOTHING RETURNING entry_id`,
    [accountId, track, version, grantEntryId, crypto.randomUUID(), actionId, reason],
  );
  if (rows[0]) return { entryId: rows[0].entry_id };
  const existing = await findAction(client, actionId);
  if (
    existing?.kind !== 'correction' ||
    existing.account_id !== accountId ||
    existing.reverses_entry_id !== grantEntryId ||
    existing.correction_reason !== reason
  )
    throw new ProgressionConflictError();
  return { entryId: existing.entry_id };
}

/** Trusted correction port for callers already responsible for the account fence. */
export async function correctContributionXp(pool: Pool, input: CorrectionInput): Promise<XpEntryReceipt> {
  return withBoundedCommandConnection(pool, Date.now() + operationBudgetMs, (client) =>
    applyContributionXpCorrection(client, input),
  );
}

function progressAt(totalXp: number): ContributionProgress {
  const reachedThreshold = totalXp >= firstPostXp;
  return {
    track,
    version,
    totalXp,
    level: reachedThreshold ? 2 : 1,
    levelStartXp: reachedThreshold ? firstPostXp : 0,
    nextLevelXp: reachedThreshold ? null : firstPostXp,
  };
}

/** The composition must admit the current recipient before reaching this private owner read. */
export async function readContributionProgress(pool: Pool, accountId: string): Promise<ContributionProgress> {
  return (await readContributionTrack(pool, accountId)).progress;
}

/** Read progress and its explanation in one snapshot, without foreign source identifiers. */
export async function readContributionTrack(pool: Pool, accountId: string): Promise<ContributionTrack> {
  const account = normalizeUuid(accountId);
  return withBoundedReadConnection(pool, Date.now() + operationBudgetMs, async (client) => {
    const { rows } = await client.query<
      Pick<EntryRow, 'kind' | 'correction_reason'> & {
        xp_delta: number;
        recorded_at: Date;
      }
    >(
      `SELECT kind, correction_reason, xp_delta, recorded_at
       FROM progression.xp_entry WHERE account_id = $1 AND track = $2 AND version = $3
       ORDER BY xp_delta DESC`,
      [account, track, version],
    );
    const activity = rows.map<ContributionXpActivity>((entry) => {
      const recordedAt = entry.recorded_at.toISOString();
      return entry.kind === 'first_post'
        ? { kind: 'first_post', xpDelta: firstPostXp, recordedAt }
        : { kind: 'correction', xpDelta: -100, reason: entry.correction_reason!, recordedAt };
    });
    return { progress: progressAt(rows.reduce((total, entry) => total + entry.xp_delta, 0)), activity };
  });
}
