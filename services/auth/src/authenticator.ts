import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

type Database = Pool | PoolClient;
type AuthenticatorStatus = { factorId: string; backupCodesRemaining: number };
type FactorCode = { method: 'totp' | 'backup'; code: string };
type EnrollmentOwner = { accountId: string; sessionId: string; epoch: number };
type StartEnrollment = EnrollmentOwner & {
  mode: 'enable' | 'replace';
  expectedFactorId: string | null;
  label: string;
};
type ConfirmEnrollment = EnrollmentOwner & { enrollmentId: string; code: string };
export type AuthenticatorChallenge = {
  accountId: string;
  epoch: number;
  factorId: string;
  clientId: string;
  scopes: readonly string[];
  primary: 'pwd' | 'pop' | 'federated';
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOTP = /^\d{6}$/;
const HANDLE = /^[0-9A-Za-z_-]{43}$/;
const MAX_CHALLENGES = 16;
const BACKUP_COUNT = 10;
const TOTP_PERIOD = 30;
const expiryStatements = [
  { table: 'auth_authenticator_enrollment', key: 'account_id' },
  { table: 'auth_authenticator_challenge', key: 'challenge_hash' },
  { table: 'auth_device_challenge', key: 'challenge_hash' },
].map(
  ({ table, key }) => `WITH candidates AS MATERIALIZED (
  SELECT ctid FROM ${table} WHERE expires_at<=statement_timestamp() ORDER BY expires_at,${key} LIMIT 2000
), expired AS MATERIALIZED (
  SELECT locked.ctid FROM candidates
  CROSS JOIN LATERAL (SELECT t.ctid FROM ${table} t WHERE t.ctid=candidates.ctid FOR UPDATE SKIP LOCKED) AS locked
  LIMIT 1000
)
DELETE FROM ${table} WHERE ctid=ANY(ARRAY(SELECT ctid FROM expired))`,
);

/** The installed Better Auth OTP utility yields the exact counter that the
 * verifier can consume atomically across sign-in and session step-up. */
async function matchingCounter(secret: Buffer, code: string, now: number): Promise<number | null> {
  if (!TOTP.test(code)) return null;
  const otp = createOTP(secret, { period: TOTP_PERIOD });
  const current = Math.floor(now / TOTP_PERIOD);
  const input = Buffer.from(code);
  let matched: number | null = null;
  for (const counter of [current - 1, current, current + 1]) {
    const candidate = Buffer.from(await otp.hotp(counter));
    if (timingSafeEqual(input, candidate)) matched = counter;
  }
  return matched;
}

/** Auth-owned persistence. Every write joins a caller transaction that holds
 * the Auth owner lock and has admitted the actor, session and Access policy.
 * Factors carry immutable generations and share a single replay watermark. */
export function createAuthenticatorStore(secret: string, trustedNowSeconds: () => number) {
  const key = (purpose: string) =>
    Buffer.from(hkdfSync('sha256', secret, '', `rezics.auth.authenticator.${purpose}.v1`, 32));
  const encryptionKey = key('secret');
  const backupKey = key('backup');
  const challengeKey = key('challenge');
  const browserKey = key('browser');

  function encrypt(accountId: string, factorId: string, seed: Buffer): Buffer {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, nonce);
    cipher.setAAD(Buffer.from(JSON.stringify([accountId, factorId])));
    const ciphertext = Buffer.concat([cipher.update(seed), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]);
  }

  function decrypt(accountId: string, factorId: string, entry: Buffer): Buffer {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey, entry.subarray(0, 12));
    decipher.setAAD(Buffer.from(JSON.stringify([accountId, factorId])));
    decipher.setAuthTag(entry.subarray(12, 28));
    return Buffer.concat([decipher.update(entry.subarray(28)), decipher.final()]);
  }

  function backupHash(accountId: string, factorId: string, code: string) {
    return createHmac('sha256', backupKey)
      .update(JSON.stringify([accountId, factorId, code]))
      .digest();
  }

  function newBackupCodes(accountId: string, factorId: string) {
    const codes = new Set<string>();
    while (codes.size < BACKUP_COUNT) codes.add(randomBytes(10).toString('hex'));
    const raw = [...codes];
    return {
      backupCodes: raw.map((code) => code.replace(/(.{4})(?=.)/g, '$1-')),
      hashes: raw.map((code) => backupHash(accountId, factorId, code)),
    };
  }

  function challengeHash(handle: string) {
    return createHmac('sha256', challengeKey).update(handle).digest();
  }

  function browserHash(handle: string, sessionId: string | null) {
    return createHmac('sha256', browserKey)
      .update(JSON.stringify([handle, sessionId]))
      .digest();
  }

  async function status(database: Database, accountId: string): Promise<AuthenticatorStatus | null> {
    const result = await database.query<AuthenticatorStatus>(
      `SELECT factor_id AS "factorId",cardinality(backup_hashes) AS "backupCodesRemaining"
       FROM auth_authenticator WHERE account_id=$1`,
      [accountId],
    );
    return result.rows[0] ?? null;
  }

  async function start(connection: PoolClient, input: StartEnrollment) {
    if (input.mode === 'enable' ? input.expectedFactorId !== null : !UUID.test(input.expectedFactorId ?? ''))
      return null;
    const active = await status(connection, input.accountId);
    if ((active?.factorId ?? null) !== input.expectedFactorId) return null;
    const enrollmentId = randomUUID();
    const seed = randomBytes(20);
    const staged = await connection.query(
      `INSERT INTO auth_authenticator_enrollment
        (account_id,enrollment_id,session_id,authn_epoch,expected_factor_id,secret_ciphertext,expires_at)
       SELECT $1,$2,id,$4,$5,$6,clock_timestamp()+interval '10 minutes' FROM session
       WHERE id=$3 AND "userId"=$1 AND "authnEpoch"=$4 AND "expiresAt">clock_timestamp()
       ON CONFLICT (account_id) DO UPDATE SET enrollment_id=EXCLUDED.enrollment_id,session_id=EXCLUDED.session_id,
         authn_epoch=EXCLUDED.authn_epoch,expected_factor_id=EXCLUDED.expected_factor_id,
         secret_ciphertext=EXCLUDED.secret_ciphertext,expires_at=EXCLUDED.expires_at`,
      [
        input.accountId,
        enrollmentId,
        input.sessionId,
        input.epoch,
        input.expectedFactorId,
        encrypt(input.accountId, enrollmentId, seed),
      ],
    );
    if (!staged.rowCount) return null;
    return {
      enrollmentId,
      uri: createOTP(seed, { period: TOTP_PERIOD }).url('REZICS', input.label),
      secret: base32.encode(seed, { padding: false }),
    };
  }

  async function confirm(connection: PoolClient, input: ConfirmEnrollment) {
    if (!UUID.test(input.enrollmentId)) return { status: 'stale' as const };
    const { accountId, enrollmentId } = input;
    const pending = (
      await connection.query<{ expected_factor_id: string | null; secret_ciphertext: Buffer }>(
        `SELECT e.expected_factor_id,e.secret_ciphertext
         FROM auth_authenticator_enrollment e JOIN session s ON s.id=e.session_id
         WHERE e.account_id=$1 AND e.enrollment_id=$2 AND e.session_id=$3 AND e.authn_epoch=$4
           AND e.expires_at>clock_timestamp() AND s."userId"=$1 AND s."authnEpoch"=$4 AND s."expiresAt">clock_timestamp()
         FOR UPDATE OF e`,
        [accountId, enrollmentId, input.sessionId, input.epoch],
      )
    ).rows[0];
    if (!pending) return { status: 'stale' as const };
    const active = await status(connection, accountId);
    if ((active?.factorId ?? null) !== pending.expected_factor_id) return { status: 'stale' as const };
    const counter = await matchingCounter(
      decrypt(accountId, enrollmentId, pending.secret_ciphertext),
      input.code,
      trustedNowSeconds(),
    );
    if (counter === null) return { status: 'invalid' as const };
    const { backupCodes, hashes } = newBackupCodes(accountId, enrollmentId);
    const stored = await connection.query(
      `INSERT INTO auth_authenticator(account_id,factor_id,secret_ciphertext,last_counter,backup_hashes)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (account_id) DO UPDATE SET factor_id=EXCLUDED.factor_id,
         secret_ciphertext=EXCLUDED.secret_ciphertext,last_counter=EXCLUDED.last_counter,backup_hashes=EXCLUDED.backup_hashes
       WHERE auth_authenticator.factor_id=$6`,
      [accountId, enrollmentId, pending.secret_ciphertext, counter, hashes, pending.expected_factor_id],
    );
    if (stored.rowCount !== 1) return { status: 'stale' as const };
    await connection.query('DELETE FROM auth_authenticator_enrollment WHERE account_id=$1 AND enrollment_id=$2', [
      accountId,
      enrollmentId,
    ]);
    await connection.query('DELETE FROM auth_authenticator_challenge WHERE account_id=$1', [accountId]);
    return { status: 'confirmed' as const, backupCodes };
  }

  async function rotateBackupCodes(connection: PoolClient, accountId: string, factorId: string) {
    if (!UUID.test(factorId)) return null;
    const { backupCodes, hashes } = newBackupCodes(accountId, factorId);
    const result = await connection.query(
      'UPDATE auth_authenticator SET backup_hashes=$3 WHERE account_id=$1 AND factor_id=$2',
      [accountId, factorId, hashes],
    );
    if (!result.rowCount) return null;
    await connection.query('DELETE FROM auth_authenticator_challenge WHERE account_id=$1', [accountId]);
    return { backupCodes };
  }

  async function disable(connection: PoolClient, accountId: string, factorId: string) {
    if (!UUID.test(factorId)) return false;
    const deleted = await connection.query('DELETE FROM auth_authenticator WHERE account_id=$1 AND factor_id=$2', [
      accountId,
      factorId,
    ]);
    if (!deleted.rowCount) return false;
    await connection.query('DELETE FROM auth_authenticator_enrollment WHERE account_id=$1', [accountId]);
    await connection.query('DELETE FROM auth_authenticator_challenge WHERE account_id=$1', [accountId]);
    return true;
  }

  async function verify(
    connection: PoolClient,
    accountId: string,
    factorId: string,
    input: FactorCode,
  ): Promise<boolean> {
    if (!UUID.test(factorId)) return false;
    if (input.method === 'backup') {
      if (!/^(?:[0-9a-f]{20}|(?:[0-9a-f]{4}-){4}[0-9a-f]{4})$/i.test(input.code)) return false;
      const code = input.code.replaceAll('-', '').toLowerCase();
      const result = await connection.query(
        `UPDATE auth_authenticator SET backup_hashes=array_remove(backup_hashes,$3::bytea)
         WHERE account_id=$1 AND factor_id=$2 AND $3::bytea=ANY(backup_hashes)`,
        [accountId, factorId, backupHash(accountId, factorId, code)],
      );
      return result.rowCount === 1;
    }
    if (!TOTP.test(input.code)) return false;
    const factor = (
      await connection.query<{ secret_ciphertext: Buffer; last_counter: string }>(
        `SELECT secret_ciphertext,last_counter FROM auth_authenticator
         WHERE account_id=$1 AND factor_id=$2 FOR UPDATE`,
        [accountId, factorId],
      )
    ).rows[0];
    if (!factor) return false;
    const counter = await matchingCounter(
      decrypt(accountId, factorId, factor.secret_ciphertext),
      input.code,
      trustedNowSeconds(),
    );
    if (counter === null || counter <= Number(factor.last_counter)) return false;
    const result = await connection.query(
      `UPDATE auth_authenticator SET last_counter=$3
       WHERE account_id=$1 AND factor_id=$2 AND last_counter<$3`,
      [accountId, factorId, counter],
    );
    return result.rowCount === 1;
  }

  async function issueChallenge(connection: PoolClient, input: AuthenticatorChallenge & { sessionId: string | null }) {
    await connection.query(
      'DELETE FROM auth_authenticator_challenge WHERE account_id=$1 AND expires_at<=clock_timestamp()',
      [input.accountId],
    );
    const handle = randomBytes(32).toString('base64url');
    const result = await connection.query(
      `INSERT INTO auth_authenticator_challenge
        (challenge_hash,account_id,factor_id,authn_epoch,client_id,scopes,primary_method,browser_hash,expires_at)
       SELECT $1,active.account_id,active.factor_id,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes'
       FROM auth_authenticator active WHERE active.account_id=$2 AND active.factor_id=$3
         AND (SELECT count(*) FROM auth_authenticator_challenge WHERE account_id=$2)<$9`,
      [
        challengeHash(handle),
        input.accountId,
        input.factorId,
        input.epoch,
        input.clientId,
        input.scopes,
        input.primary,
        browserHash(handle, input.sessionId),
        MAX_CHALLENGES,
      ],
    );
    return result.rowCount === 1 ? handle : null;
  }

  async function readChallenge(
    database: Database,
    handle: string,
    sessionId: string | null,
  ): Promise<AuthenticatorChallenge | null> {
    if (!HANDLE.test(handle)) return null;
    const result = await database.query<AuthenticatorChallenge>(
      `SELECT account_id AS "accountId",factor_id AS "factorId",authn_epoch AS epoch,
         client_id AS "clientId",scopes,primary_method AS "primary"
       FROM auth_authenticator_challenge WHERE challenge_hash=$1 AND browser_hash=$2 AND expires_at>clock_timestamp()`,
      [challengeHash(handle), browserHash(handle, sessionId)],
    );
    return result.rows[0] ?? null;
  }

  async function consumeChallenge(connection: PoolClient, handle: string) {
    if (!HANDLE.test(handle)) return false;
    const result = await connection.query(
      'DELETE FROM auth_authenticator_challenge WHERE challenge_hash=$1 AND expires_at>clock_timestamp()',
      [challengeHash(handle)],
    );
    return result.rowCount === 1;
  }

  async function pruneExpiredArtifacts(database: Pool): Promise<number> {
    let removed = 0;
    for (const statement of expiryStatements) removed += (await database.query(statement)).rowCount ?? 0;
    return removed;
  }

  return {
    status,
    start,
    confirm,
    rotateBackupCodes,
    disable,
    verify,
    issueChallenge,
    readChallenge,
    consumeChallenge,
    pruneExpiredArtifacts,
  };
}
