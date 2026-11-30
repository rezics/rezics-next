import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { AUTH_MANAGEMENT_SCOPES, securityResponseLimits, securityScopeLimit } from '@rezics/auth-contract';
import type { Pool, PoolClient } from 'pg';
import type { EmailChangeDeliveryKey, EmailChangeDeliveryKind } from './email-change-delivery.ts';
import { securityScopes } from './security-response-bounds.ts';

const challengeLifetime = '15 minutes';
const tokenPattern = /^[a-zA-Z0-9_-]{43}$/;
const operationPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// These are the addresses accepted by the pinned Better Auth email sign-in
// endpoint. An address usable only for receiving mail cannot replace a login.
const nativeSignInEmailPattern = /^(?:[a-z0-9_'+-]+\.)*[a-z0-9_'+-]*[a-z0-9_+-]@(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/;

export type EmailChangePurpose = 'current' | 'new';
type AttemptIdentity = {
  accountId: string;
  operationId: string;
  fromEpoch: number;
  fromVerified: boolean;
  currentConfirmed: boolean;
  newConfirmed: boolean;
  expiresAt: Date;
  admissionExpiresAt: Date | null;
  sourceSessionId: string | null;
  appliedEpoch: number | null;
  receiptId: string | null;
};
type ActiveAttempt = AttemptIdentity &
  (
    | { state: 'pending' | 'applying'; noticeStatus: null }
    | { state: 'applied' | 'complete'; noticeStatus: 'pending' }
  ) & { currentEmail: string; newEmail: string };
type TerminalAttempt = AttemptIdentity &
  ({ state: 'released'; noticeStatus: null } | { state: 'complete'; noticeStatus: 'delivered' }) & {
    currentEmail: null;
    newEmail: null;
  };
export type EmailChangeAttempt = ActiveAttempt | TerminalAttempt;
export type EmailChangeChallenge = EmailChangeDeliveryKey & {
  kind: 'verify-current' | 'verify-new';
  purpose: EmailChangePurpose;
  email: string;
  token: string;
  expiresAt: Date;
};
export type EmailChangePrincipal = {
  accountId: string;
  clientId: string;
  scopes: string[];
  requestedBy: null;
  authnEpoch: number;
};
export type EmailChangeProof = {
  attempt: EmailChangeAttempt;
  principal: EmailChangePrincipal | null;
  claimDigest: string;
  nativeApplied: boolean;
  currentTokenHash: string | null;
  newTokenHash: string | null;
};
type Key = { accountId: string; operationId: string };
type OwnerKey = { accountId: string; operationId?: string };
type ActiveKey = Key & { fromEpoch: number };
type ApplyKey = ActiveKey & { sourceSessionId: string };
type PrincipalInput = Omit<EmailChangePrincipal, 'scopes'> & { scopes: readonly string[] };
type PrepareApplyKey = ApplyKey & { principal: PrincipalInput; admissionExpiresAt: Date };
type ResultKey = Key & { appliedEpoch: number; receiptId: string };
type ClaimRow = {
  addressClaimDigest: string;
  sourceClientId: string | null;
  sourceScopes: string[] | null;
  boundClaimDigest: string | null;
  live: boolean;
};
type ActiveAttemptRow = ActiveAttempt & ClaimRow & { currentTokenHash: Buffer | null; newTokenHash: Buffer };
type AttemptRow = ActiveAttemptRow | (TerminalAttempt & ClaimRow & { currentTokenHash: null; newTokenHash: null });
type Owner = {
  accountId: string;
  email: string | null;
  emailVerified: boolean;
  emailChangeApplying: boolean;
};

const projection = `account_id AS "accountId",operation_id AS "operationId",from_epoch AS "fromEpoch",
  current_email AS "currentEmail",new_email AS "newEmail",from_verified AS "fromVerified",
  current_confirmed AS "currentConfirmed",new_confirmed AS "newConfirmed",expires_at AS "expiresAt",state,
  admission_expires_at AS "admissionExpiresAt",source_session_id AS "sourceSessionId",
  applied_epoch AS "appliedEpoch",receipt_id AS "receiptId",
  notice_status AS "noticeStatus",current_token_hash AS "currentTokenHash",new_token_hash AS "newTokenHash",
  claim_digest AS "addressClaimDigest",source_client_id AS "sourceClientId",source_scopes AS "sourceScopes",
  bound_claim_digest AS "boundClaimDigest",expires_at>statement_timestamp() AS live`;

export function normalizeEmailChangeAddress(value: string): string | null {
  const email = value.toLowerCase();
  return email.length <= 254 && nativeSignInEmailPattern.test(email) ? email : null;
}

function snapshot({
  currentTokenHash: _current,
  newTokenHash: _new,
  addressClaimDigest: _addressDigest,
  sourceClientId: _clientId,
  sourceScopes: _scopes,
  boundClaimDigest: _boundDigest,
  live: _live,
  ...attempt
}: AttemptRow) {
  return attempt;
}

const hash = (token: string) => createHash('sha256').update(token).digest();
const sameOwnerAddress = (owner: Owner, attempt: AttemptRow) =>
  owner.email === attempt.currentEmail && owner.emailVerified === attempt.fromVerified;

function capturePrincipal({ principal, accountId, fromEpoch }: PrepareApplyKey): EmailChangePrincipal | null {
  const { clientId, scopes, requestedBy, authnEpoch } = principal;
  if (
    principal.accountId !== accountId ||
    authnEpoch !== fromEpoch ||
    requestedBy !== null ||
    typeof clientId !== 'string' ||
    !clientId ||
    clientId.length > securityResponseLimits.id ||
    clientId.includes('\0') ||
    !securityScopes(scopes, securityScopeLimit()) ||
    new Set(scopes).size !== scopes.length ||
    !scopes.includes(AUTH_MANAGEMENT_SCOPES.security[0])
  )
    return null;
  return { accountId, clientId, scopes: [...scopes], requestedBy, authnEpoch };
}

export function emailChangeDeliveryKey<Kind extends EmailChangeDeliveryKind>(
  key: Key,
  kind: Kind,
): EmailChangeDeliveryKey & { kind: Kind } {
  return { accountId: key.accountId, kind, deliveryId: `${key.operationId}:${kind}` };
}

async function transaction<T>(
  database: Pool,
  connection: PoolClient | undefined,
  work: (connection: PoolClient) => Promise<T>,
): Promise<T> {
  if (connection) return work(connection);

  const checkedOut = await database.connect();
  let discard = false;
  try {
    await checkedOut.query('BEGIN');
    const result = await work(checkedOut);
    await checkedOut.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await checkedOut.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    await checkedOut.release(discard);
  }
}

/** Join the caller's transaction before locking native credential or recovery rows. */
export async function lockEmailChangeOwner(connection: PoolClient, accountId: string): Promise<Owner | null> {
  await connection.query('SELECT auth_erasure_admit($1)', [accountId]);
  const owner = (
    await connection.query<Omit<Owner, 'emailChangeApplying'>>(
      'SELECT id AS "accountId",email,"emailVerified" FROM "user" WHERE id=$1 FOR UPDATE',
      [accountId],
    )
  ).rows[0];
  if (!owner) return null;
  // Re-read in a fresh statement after waiting for any concurrent claim.
  const applying = await connection.query("SELECT 1 FROM auth_email_change WHERE account_id=$1 AND state='applying'", [
    accountId,
  ]);
  return { ...owner, emailChangeApplying: !!applying.rowCount };
}

async function readRow(connection: Pool | PoolClient, key: OwnerKey, lock = false): Promise<AttemptRow | null> {
  if (key.operationId !== undefined && !operationPattern.test(key.operationId)) return null;
  return (
    (
      await connection.query<AttemptRow>(
        `SELECT ${projection} FROM auth_email_change
         WHERE account_id=$1 AND ($2::uuid IS NULL OR operation_id=$2)${lock ? ' FOR UPDATE' : ''}`,
        [key.accountId, key.operationId ?? null],
      )
    ).rows[0] ?? null
  );
}

async function addressAvailable(connection: PoolClient, email: string): Promise<boolean> {
  await connection.query('SELECT auth_lock_email_address($1)', [email]);
  const collision = await connection.query(
    `SELECT 1 FROM "user" WHERE email IS NOT NULL AND lower(email)=$1
     UNION ALL SELECT 1 FROM auth_email_change WHERE new_email=$1 AND state='applying' LIMIT 1`,
    [email],
  );
  return !collision.rowCount;
}

async function recordDelivery(connection: PoolClient, key: EmailChangeDeliveryKey) {
  await connection.query(
    `INSERT INTO auth_email_change_delivery(account_id,delivery_id,kind) VALUES($1,$2,$3)
     ON CONFLICT(account_id,delivery_id) DO NOTHING`,
    [key.accountId, key.deliveryId, key.kind],
  );
}

/** One owner seek, with stable exact receiver keys and no message payload. */
export async function readEmailChangeDeliveryPage(
  connection: Pool | PoolClient,
  accountId: string,
  after = '',
  limit = 32,
): Promise<EmailChangeDeliveryKey[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 32) throw new Error('Invalid email change delivery page size');
  return (
    await connection.query<EmailChangeDeliveryKey>(
      `SELECT account_id AS "accountId",delivery_id AS "deliveryId",kind FROM auth_email_change_delivery
       WHERE account_id=$1 AND delivery_id>$2 ORDER BY delivery_id LIMIT $3`,
      [accountId, after, limit],
    )
  ).rows;
}

/** Native erasure calls this after receiving erasure evidence for the exact ID. */
export async function removeEmailChangeDelivery(connection: PoolClient, key: EmailChangeDeliveryKey): Promise<void> {
  await connection.query('DELETE FROM auth_email_change_delivery WHERE account_id=$1 AND delivery_id=$2 AND kind=$3', [
    key.accountId,
    key.deliveryId,
    key.kind,
  ]);
}

export function createEmailChangeStore(database: Pool, issuerSecret: string) {
  const token = (key: Key, purpose: EmailChangePurpose) =>
    createHmac('sha256', issuerSecret)
      .update(JSON.stringify(['rezics.auth.email-change-proof.v1', purpose, key.accountId, key.operationId]))
      .digest('base64url');

  function pending(row: ActiveAttemptRow): { attempt: EmailChangeAttempt; challenges: EmailChangeChallenge[] } {
    const challenges: EmailChangeChallenge[] = [];
    for (const purpose of ['current', 'new'] as const) {
      const confirmed = purpose === 'current' ? row.currentConfirmed : row.newConfirmed;
      if (confirmed) continue;
      const value = token(row, purpose);
      const expected = purpose === 'current' ? row.currentTokenHash : row.newTokenHash;
      if (!expected || !timingSafeEqual(hash(value), expected)) throw new Error('Email change proof unavailable');
      challenges.push({
        ...emailChangeDeliveryKey(row, purpose === 'current' ? 'verify-current' : 'verify-new'),
        purpose,
        email: purpose === 'current' ? row.currentEmail : row.newEmail,
        token: value,
        expiresAt: row.expiresAt,
      });
    }
    return { attempt: snapshot(row), challenges };
  }

  return {
    async start(
      input: { accountId: string; fromEpoch: number; newEmail: string; operationId?: string },
      connection?: PoolClient,
    ) {
      const newEmail = normalizeEmailChangeAddress(input.newEmail);
      if (!newEmail) return null;

      return transaction(database, connection, async (active) => {
        const owner = await lockEmailChangeOwner(active, input.accountId);
        if (
          !owner?.email ||
          owner.email.length > 254 ||
          !emailPattern.test(owner.email) ||
          owner.email.toLowerCase() === newEmail
        )
          return null;

        const existing = await readRow(active, { accountId: input.accountId }, true);
        if (
          existing?.state === 'pending' &&
          existing.live &&
          existing.fromEpoch === input.fromEpoch &&
          sameOwnerAddress(owner, existing)
        )
          return existing.newEmail === newEmail &&
            (input.operationId === undefined || existing.operationId === input.operationId)
            ? pending(existing)
            : null;
        if (input.operationId !== undefined) return null;
        if (
          existing?.state === 'applying' ||
          existing?.state === 'applied' ||
          (existing?.state === 'complete' && existing.noticeStatus !== 'delivered')
        )
          return null;

        const key = { accountId: input.accountId, operationId: randomUUID() };
        const claimDigest = createHmac('sha256', issuerSecret)
          .update(
            JSON.stringify([
              'auth-email-change-claim-v1',
              key.accountId,
              key.operationId,
              input.fromEpoch,
              owner.email,
              newEmail,
              owner.emailVerified,
            ]),
          )
          .digest('hex');
        if (existing) await active.query('DELETE FROM auth_email_change WHERE account_id=$1', [input.accountId]);
        const row = (
          await active.query<ActiveAttemptRow>(
            `INSERT INTO auth_email_change(
              account_id,operation_id,from_epoch,current_email,new_email,from_verified,current_confirmed,new_confirmed,
              current_token_hash,new_token_hash,expires_at,state,claim_digest
            ) VALUES($1,$2,$3,$4,$5,$6,$6,false,$7,$8,statement_timestamp()+$9::interval,'pending',$10)
            RETURNING ${projection}`,
            [
              key.accountId,
              key.operationId,
              input.fromEpoch,
              owner.email,
              newEmail,
              owner.emailVerified,
              owner.emailVerified ? null : hash(token(key, 'current')),
              hash(token(key, 'new')),
              challengeLifetime,
              claimDigest,
            ],
          )
        ).rows[0]!;
        const result = pending(row);
        for (const challenge of result.challenges) await recordDelivery(active, challenge);
        return result;
      });
    },

    async read(key: OwnerKey, connection?: PoolClient): Promise<EmailChangeAttempt | null> {
      const row = await readRow(connection ?? database, key);
      return row && (row.state !== 'pending' || row.live) ? snapshot(row) : null;
    },

    async readProof(key: Key): Promise<EmailChangeProof | null> {
      if (!operationPattern.test(key.operationId)) return null;
      const row = (
        await database.query<AttemptRow & { nativeApplied: boolean }>(
          `SELECT ${projection},
             CASE WHEN state='complete' AND notice_status='delivered' THEN true
               WHEN state IN ('applied','complete') THEN
                 EXISTS (SELECT 1 FROM "user" u WHERE u.id=a.account_id AND u.email=a.new_email AND u."emailVerified")
                 AND NOT EXISTS (SELECT 1 FROM session s WHERE s."userId"=a.account_id AND s."authnEpoch"<a.applied_epoch)
               ELSE false END AS "nativeApplied"
           FROM auth_email_change a WHERE account_id=$1 AND operation_id=$2`,
          [key.accountId, key.operationId],
        )
      ).rows[0];
      if (!row) return null;
      const { nativeApplied, ...attempt } = row;
      return {
        attempt: snapshot(attempt),
        principal:
          row.sourceClientId === null || row.sourceScopes === null
            ? null
            : {
                accountId: row.accountId,
                clientId: row.sourceClientId,
                scopes: row.sourceScopes,
                requestedBy: null,
                authnEpoch: row.fromEpoch,
              },
        claimDigest: row.boundClaimDigest ?? row.addressClaimDigest,
        nativeApplied,
        currentTokenHash: row.currentTokenHash?.toString('hex') ?? null,
        newTokenHash: row.newTokenHash?.toString('hex') ?? null,
      };
    },

    async confirm(
      input: ActiveKey & { purpose: EmailChangePurpose; token: string },
      connection?: PoolClient,
    ): Promise<EmailChangeAttempt | null> {
      if (!tokenPattern.test(input.token)) return null;
      return transaction(database, connection, async (active) => {
        const owner = await lockEmailChangeOwner(active, input.accountId);
        const row = owner && (await readRow(active, input, true));
        if (
          !owner ||
          !row ||
          row.state !== 'pending' ||
          !row.live ||
          row.fromEpoch !== input.fromEpoch ||
          !sameOwnerAddress(owner, row)
        )
          return null;

        const confirmed = input.purpose === 'current' ? row.currentConfirmed : row.newConfirmed;
        const expected = input.purpose === 'current' ? row.currentTokenHash : row.newTokenHash;
        if (confirmed || !expected || !timingSafeEqual(hash(input.token), expected)) return null;
        const column = input.purpose === 'current' ? 'current_confirmed' : 'new_confirmed';
        const updated = (
          await active.query<AttemptRow>(
            `UPDATE auth_email_change SET ${column}=true WHERE account_id=$1 AND operation_id=$2
             AND expires_at>statement_timestamp() RETURNING ${projection}`,
            [input.accountId, input.operationId],
          )
        ).rows[0];
        return updated ? snapshot(updated) : null;
      });
    },

    async prepareApply(input: PrepareApplyKey, connection?: PoolClient): Promise<EmailChangeAttempt | null> {
      const principal = capturePrincipal(input);
      const reviewedDeadline = new Date(input.admissionExpiresAt.getTime());
      if (!principal || !Number.isFinite(reviewedDeadline.getTime())) return null;
      const { accountId, operationId, fromEpoch, sourceSessionId } = input;
      return transaction(database, connection, async (active) => {
        const owner = await lockEmailChangeOwner(active, accountId);
        const row = owner && (await readRow(active, { accountId, operationId }, true));
        if (!owner || !row || row.fromEpoch !== fromEpoch || !sameOwnerAddress(owner, row)) return null;
        const admissionExpiresAt =
          row.admissionExpiresAt ?? new Date(Math.min(row.expiresAt.getTime(), reviewedDeadline.getTime()));
        const boundDigest = createHmac('sha256', issuerSecret)
          .update(
            JSON.stringify([
              'auth-email-change-principal-v1',
              row.addressClaimDigest,
              sourceSessionId,
              principal.accountId,
              principal.clientId,
              principal.scopes,
              principal.requestedBy,
              principal.authnEpoch,
              admissionExpiresAt.toISOString(),
            ]),
          )
          .digest('hex');
        if (row.state === 'applying')
          return row.sourceSessionId === sourceSessionId && row.boundClaimDigest === boundDigest ? snapshot(row) : null;
        if (row.state !== 'pending' || !row.live || !row.currentConfirmed || !row.newConfirmed) return null;
        await active.query('SELECT auth_assert_session_capacity($1,true)', [accountId]);
        if (!(await addressAvailable(active, row.newEmail))) return null;

        const updated = (
          await active.query<AttemptRow>(
            `UPDATE auth_email_change SET state='applying',source_session_id=$3,
             source_client_id=$4,source_scopes=$5,bound_claim_digest=$6,admission_expires_at=LEAST(expires_at,$7::timestamptz)
             WHERE account_id=$1 AND operation_id=$2 AND LEAST(expires_at,$7::timestamptz)>clock_timestamp()
             RETURNING ${projection}`,
            [
              accountId,
              operationId,
              sourceSessionId,
              principal.clientId,
              principal.scopes,
              boundDigest,
              reviewedDeadline,
            ],
          )
        ).rows[0];
        return updated ? snapshot(updated) : null;
      });
    },

    async apply(input: ApplyKey & Omit<ResultKey, keyof Key>): Promise<EmailChangeAttempt | null> {
      return transaction(database, undefined, async (connection) => {
        const owner = await lockEmailChangeOwner(connection, input.accountId);
        const row = owner && (await readRow(connection, input, true));
        if (!owner || !row || row.fromEpoch !== input.fromEpoch || row.sourceSessionId !== input.sourceSessionId)
          return null;
        if (row.state === 'applied' || row.state === 'complete')
          return row.appliedEpoch === input.appliedEpoch && row.receiptId === input.receiptId ? snapshot(row) : null;
        if (row.state !== 'applying' || !sameOwnerAddress(owner, row) || input.appliedEpoch !== row.fromEpoch + 1)
          return null;

        await connection.query('SELECT auth_assert_session_capacity($1,true)', [input.accountId]);
        await connection.query("SELECT auth_lock_email_address($1),set_config('auth.email_change_operation',$2,true)", [
          row.newEmail,
          input.operationId,
        ]);
        const ownerUpdate = await connection.query(
          `UPDATE "user" SET email=$2,"emailVerified"=true,"updatedAt"=statement_timestamp()
           WHERE id=$1 AND email=$3 AND "emailVerified"=$4`,
          [input.accountId, row.newEmail, row.currentEmail, row.fromVerified],
        );
        if (!ownerUpdate.rowCount) return null;

        await connection.query('DELETE FROM session WHERE "userId"=$1 AND "authnEpoch"<$2', [
          input.accountId,
          input.appliedEpoch,
        ]);
        await recordDelivery(connection, emailChangeDeliveryKey(row, 'changed'));
        const updated = (
          await connection.query<AttemptRow>(
            `UPDATE auth_email_change SET state='applied',applied_epoch=$3,receipt_id=$4,notice_status='pending'
             WHERE account_id=$1 AND operation_id=$2 RETURNING ${projection}`,
            [input.accountId, input.operationId, input.appliedEpoch, input.receiptId],
          )
        ).rows[0]!;
        return snapshot(updated);
      });
    },

    async complete(input: ResultKey): Promise<EmailChangeAttempt | null> {
      return resultUpdate(input, 'complete');
    },

    async markNoticeDelivered(input: ResultKey): Promise<EmailChangeAttempt | null> {
      return resultUpdate(input, 'delivered');
    },

    /** Release only after the issuer establishes that this claim lost the fence. */
    async release(input: ActiveKey): Promise<EmailChangeAttempt | null> {
      return releaseState(input, 'applying');
    },

    async cancel(input: ActiveKey, connection?: PoolClient): Promise<EmailChangeAttempt | null> {
      return releaseState(input, 'pending', connection);
    },

    async pendingPage(afterAccountId = ''): Promise<Key[]> {
      return (
        await database.query<Key>(
          `SELECT account_id AS "accountId",operation_id AS "operationId" FROM auth_email_change
           WHERE account_id>$1 AND (state IN ('applying','applied') OR (state='complete' AND notice_status='pending'))
           ORDER BY account_id LIMIT 32`,
          [afterAccountId],
        )
      ).rows;
    },
  };

  async function resultUpdate(input: ResultKey, action: 'complete' | 'delivered') {
    return transaction(database, undefined, async (connection) => {
      const owner = await lockEmailChangeOwner(connection, input.accountId);
      const row = owner && (await readRow(connection, input, true));
      if (!row || row.appliedEpoch !== input.appliedEpoch || row.receiptId !== input.receiptId) return null;
      if (action === 'complete' && row.state === 'complete') return snapshot(row);
      if (action === 'delivered' && row.state !== 'complete') return null;
      if (row.noticeStatus === 'delivered') return snapshot(row);
      const assignment =
        action === 'complete'
          ? "state='complete'"
          : "notice_status='delivered',current_email=NULL,new_email=NULL,current_token_hash=NULL,new_token_hash=NULL";
      const updated = (
        await connection.query<AttemptRow>(
          `UPDATE auth_email_change SET ${assignment} WHERE account_id=$1 AND operation_id=$2 RETURNING ${projection}`,
          [input.accountId, input.operationId],
        )
      ).rows[0]!;
      return snapshot(updated);
    });
  }

  async function releaseState(input: ActiveKey, state: 'pending' | 'applying', connection?: PoolClient) {
    return transaction(database, connection, async (active) => {
      const owner = await lockEmailChangeOwner(active, input.accountId);
      const row = owner && (await readRow(active, input, true));
      if (!row || row.fromEpoch !== input.fromEpoch) return null;
      if (row.state === 'released') return snapshot(row);
      if (row.state !== state) return null;
      const updated = (
        await active.query<AttemptRow>(
          `UPDATE auth_email_change SET state='released',current_email=NULL,new_email=NULL,
           current_token_hash=NULL,new_token_hash=NULL
           WHERE account_id=$1 AND operation_id=$2 RETURNING ${projection}`,
          [input.accountId, input.operationId],
        )
      ).rows[0]!;
      return snapshot(updated);
    });
  }
}
