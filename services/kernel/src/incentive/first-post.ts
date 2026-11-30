import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { AccessClient } from '../request/access.ts';

const actionKinds = ['xp', 'achievement', 'test_credit'] as const;
type ActionKind = (typeof actionKinds)[number];
const policyVersion = 1;

export interface FirstPostSource {
  accountId: string;
  sourceEventId: string;
  postId: string;
  occurredAt: string;
}

export interface OpeningPublicationLocator {
  partition: number;
  epoch: number;
  position: string;
  eventId: string;
}

interface RetainedFirstPostSource extends FirstPostSource {
  original: OpeningPublicationLocator;
}

export type FirstPostActionResult =
  | { status: 'succeeded'; ownerReceiptId: string }
  | { status: 'refused'; reason: 'not_eligible'; ownerReceiptId?: string };

export interface FirstPostActionInput extends RetainedFirstPostSource {
  actionId: string;
}

type FirstPostAction = (input: FirstPostActionInput) => Promise<FirstPostActionResult>;

export interface FirstPostPorts extends Record<ActionKind, FirstPostAction> {
  /** The supplied source has already been authenticated by its producer. */
  admit(source: FirstPostSource): Promise<boolean>;
  /** Hold current admission against the recipient claim on this same connection. */
  lockAdmission?(client: PoolClient, source: FirstPostSource): Promise<boolean>;
}

export interface FirstPostActionReceipt {
  actionId: string;
  result: FirstPostActionResult | null;
}

export interface FirstPostReceipt extends RetainedFirstPostSource {
  policyVersion: typeof policyVersion;
  actions: Record<ActionKind, FirstPostActionReceipt>;
}

type Admission = { state: 'admitted' | 'already_admitted' | 'not_admitted' };

interface ActionRow {
  action_id: string;
  status: FirstPostActionResult['status'] | null;
  owner_receipt_id: string | null;
  reason: 'not_eligible' | null;
}

interface ReceiptRow extends ActionRow {
  source_event_id: string;
  post_id: string;
  occurred_at: string;
  source_partition: number;
  source_epoch: string;
  source_position: string;
  kind: ActionKind;
}

function readActionResult(row: ActionRow): FirstPostActionResult | null {
  if (row.status === 'succeeded' && row.owner_receipt_id) {
    return { status: 'succeeded', ownerReceiptId: row.owner_receipt_id };
  }
  if (row.status === 'refused' && row.reason === 'not_eligible') {
    return {
      status: 'refused',
      reason: row.reason,
      ...(row.owner_receipt_id === null ? {} : { ownerReceiptId: row.owner_receipt_id }),
    };
  }
  if (row.status === null) return null;
  throw new Error('Invalid Incentive action receipt');
}

export function firstPostSourceTime(value: string): string {
  const utc = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/.exec(value);
  if (!utc) throw new TypeError('Invalid Incentive source time');
  const time = `${utc[1]}.${(utc[2] ?? '').padEnd(6, '0')}Z`;
  if (new Date(time).toISOString().slice(0, 19) !== utc[1]) throw new TypeError('Invalid Incentive source time');
  return time;
}

function sameSource(receipt: FirstPostReceipt, source: RetainedFirstPostSource): boolean {
  return (
    receipt.sourceEventId === source.sourceEventId &&
    receipt.postId === source.postId &&
    receipt.occurredAt === source.occurredAt &&
    receipt.original.partition === source.original.partition &&
    receipt.original.epoch === source.original.epoch &&
    receipt.original.position === source.original.position
  );
}

export async function readFirstPostReceipt(
  pool: Pool,
  accountId: string,
  deadline = Date.now() + 2_000,
): Promise<FirstPostReceipt | null> {
  const { rows } = await withBoundedReadConnection(pool, deadline, (client) =>
    client.query<ReceiptRow>(
      `SELECT p.source_event_id::text, p.post_id::text,
            to_char(p.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at,
            p.source_partition, p.source_epoch::text, p.source_position::text,
            a.kind, a.action_id::text, a.status, a.owner_receipt_id, a.reason
     FROM incentive.first_post p
     JOIN incentive.first_post_action a ON a.account_id = p.account_id
     WHERE p.account_id = $1`,
      [accountId],
    ),
  );
  const first = rows[0];
  if (!first) return null;
  if (rows.length !== actionKinds.length) throw new Error('Incomplete Incentive action set');
  const actions = Object.fromEntries(
    rows.map((row) => [row.kind, { actionId: row.action_id, result: readActionResult(row) }]),
  ) as FirstPostReceipt['actions'];
  return {
    accountId,
    sourceEventId: first.source_event_id,
    postId: first.post_id,
    occurredAt: first.occurred_at,
    original: {
      partition: first.source_partition,
      epoch: Number(first.source_epoch),
      position: first.source_position,
      eventId: first.source_event_id,
    },
    policyVersion,
    actions,
  };
}

/** Read the original claim identity without disclosing action or owner receipts. */
export async function readFirstPostClaimEventId(client: AccessClient, accountId: string): Promise<string | null> {
  const { rows } = await client.query<{ source_event_id: string }>(
    `SELECT source_event_id::text FROM incentive.first_post WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.source_event_id ?? null;
}

/** Select a takedown only for the configured recipient's existing source claim. */
export async function firstPostClaimMatches(client: AccessClient, accountId: string, postId: string): Promise<boolean> {
  const selected = await client.query(`SELECT 1 FROM incentive.first_post WHERE account_id = $1 AND post_id = $2`, [
    accountId,
    postId,
  ]);
  return selected.rows.length === 1;
}

/** A new owner write holds this claim open on its own transaction until commit. */
export async function lockFirstPostIssuance(client: AccessClient, accountId: string): Promise<boolean> {
  const selected = await client.query(
    `SELECT 1 FROM incentive.first_post WHERE account_id = $1 AND withdrawal_event_id IS NULL FOR SHARE`,
    [accountId],
  );
  return selected.rows.length === 1;
}

/** A producer-attested withdrawal stops new issuance and survives lost acknowledgement. */
export async function retainFirstPostWithdrawal(
  pool: Pool,
  accountId: string,
  original: OpeningPublicationLocator,
  withdrawalEventId: string,
): Promise<boolean> {
  const updated = await withBoundedCommandConnection(pool, Date.now() + 2_000, (client) =>
    client.query(
      `UPDATE incentive.first_post SET withdrawal_event_id = $6
     WHERE account_id = $1 AND source_event_id = $2 AND source_partition = $3 AND source_epoch = $4
       AND source_position = $5 AND (withdrawal_event_id IS NULL OR withdrawal_event_id = $6)`,
      [accountId, original.eventId, original.partition, original.epoch, original.position, withdrawalEventId],
    ),
  );
  return updated.rowCount === 1;
}

export function createFirstPostIncentive(pool: Pool, ports: FirstPostPorts) {
  const read = (accountId: string) => readFirstPostReceipt(pool, accountId);

  async function admit(input: RetainedFirstPostSource): Promise<Admission> {
    const source = {
      accountId: input.accountId.toLowerCase(),
      sourceEventId: input.sourceEventId.toLowerCase(),
      postId: input.postId.toLowerCase(),
      occurredAt: firstPostSourceTime(input.occurredAt),
      original: {
        ...input.original,
        eventId: input.original.eventId.toLowerCase(),
        position: BigInt(input.original.position).toString(),
      },
    };
    if (source.sourceEventId !== source.original.eventId) throw new Error('Inconsistent Incentive source identity');
    const existing = await read(source.accountId);
    if (existing) return { state: sameSource(existing, source) ? 'already_admitted' : 'not_admitted' };
    if (!(await ports.admit(source))) return { state: 'not_admitted' };

    const opened = await withBoundedCommandConnection(pool, Date.now() + 2_000, async (client) => {
      await client.query('BEGIN');
      if (ports.lockAdmission && !(await ports.lockAdmission(client, source))) {
        await client.query('ROLLBACK');
        return false;
      }
      const inserted = await client.query(
        `WITH opened AS (
           INSERT INTO incentive.first_post
             (account_id, source_event_id, post_id, occurred_at, policy_version, source_partition, source_epoch, source_position)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (account_id) DO NOTHING
           RETURNING account_id
         )
         INSERT INTO incentive.first_post_action (account_id, kind, action_id)
         SELECT account_id, action.kind, action.id
         FROM opened CROSS JOIN unnest($9::text[], $10::uuid[]) AS action(kind, id)`,
        [
          source.accountId,
          source.sourceEventId,
          source.postId,
          source.occurredAt,
          policyVersion,
          source.original.partition,
          source.original.epoch,
          source.original.position,
          actionKinds,
          actionKinds.map(() => randomUUID()),
        ],
      );
      await client.query('COMMIT');
      return inserted.rowCount === actionKinds.length;
    });
    if (opened) return { state: 'admitted' };
    const winning = await read(source.accountId);
    return { state: winning && sameSource(winning, source) ? 'already_admitted' : 'not_admitted' };
  }

  async function record(accountId: string, kind: ActionKind, actionId: string, result: FirstPostActionResult) {
    const receiptId = result.ownerReceiptId ?? null;
    const reason = result.status === 'refused' ? result.reason : null;
    const { rowCount } = await pool.query(
      `UPDATE incentive.first_post_action
       SET status = $4, owner_receipt_id = $5, reason = $6
       WHERE account_id = $1 AND kind = $2 AND action_id = $3
         AND (status IS NULL OR
           (status = $4 AND owner_receipt_id IS NOT DISTINCT FROM $5 AND reason IS NOT DISTINCT FROM $6))`,
      [accountId, kind, actionId, result.status, receiptId, reason],
    );
    if (rowCount !== 1) throw new Error('Conflicting Incentive action receipt');
  }

  async function settle(accountId: string): Promise<void> {
    const receipt = await read(accountId.toLowerCase());
    if (!receipt) return;
    const source: RetainedFirstPostSource = {
      accountId: receipt.accountId,
      sourceEventId: receipt.sourceEventId,
      postId: receipt.postId,
      occurredAt: receipt.occurredAt,
      original: receipt.original,
    };
    const failures: unknown[] = [];
    for (const kind of actionKinds) {
      const action = receipt.actions[kind];
      if (action.result !== null) continue;
      try {
        const result = await ports[kind]({ ...source, actionId: action.actionId });
        await record(source.accountId, kind, action.actionId, result);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Incentive actions still need settlement');
  }

  async function admittedAccount(original: OpeningPublicationLocator): Promise<string | null> {
    const { rows } = await pool.query<{ account_id: string }>(
      `SELECT account_id::text FROM incentive.first_post
       WHERE source_event_id = $1 AND source_partition = $2 AND source_epoch = $3 AND source_position = $4`,
      [original.eventId, original.partition, original.epoch, original.position],
    );
    return rows[0]?.account_id ?? null;
  }

  return { admit, settle, read, admittedAccount };
}
