import { createHmac, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { AccessAccount, AuthServiceOptions, InvalidationReceipt } from './index.ts';
import {
  type Bootstrap,
  bootstrapOptions,
  installBootstrap,
  requireFreshBootstrap,
  verifyBootstrap,
} from './bootstrap-passkey.ts';
import { accountMail, bootstrapFingerprint, challenge, digest, mailCode, recoveryKeyHash } from './recovery-kit.ts';
import { lockEmailChangeOwner } from './email-change.ts';
import { spareOptions, verifySpare } from './installation.ts';
import { recordRecoveryCompletion } from './erasure-consumers.ts';
import { chargeAccountAttempt, chargeLockedAccountAttempt, chargeTransportAttempt } from './rate-limit.ts';

type Owner = {
  account_id: string;
  email: string;
  authn_epoch: number;
  key_hash: string;
  level: 'enhanced' | 'advanced';
  generation: string;
};
type Hold = Omit<Owner, 'email'> & {
  attempt_id: string;
  email_hash: string;
  ready_at: Date | null;
  notice_at: Date | null;
  challenge: string;
  challenge_until: Date;
  proof_hash: string | null;
  expires_at: Date;
  proof_reference: string | null;
  effect: Bootstrap | null;
};
type Ports = {
  human(headers: Headers): Promise<{ account_id: string }>;
  recoveryAccount(id: string): Promise<AccessAccount>;
  publish(
    connection: PoolClient,
    purpose: 'recovery',
    accountId: string,
    epoch: number,
    key: string,
    evidence: unknown[],
    expiry: Date,
  ): Promise<{ reference: string }>;
  authorize(id: string, epoch: number, reference: string, key: string): Promise<InvalidationReceipt>;
  apply(connection: PoolClient, reference: string, receipt: InvalidationReceipt, purpose: 'recovery'): Promise<void>;
};

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Recovery unavailable');
}

function exact(body: Record<string, unknown>, fields: string[]) {
  check(Object.keys(body).length === fields.length && fields.every((name) => Object.hasOwn(body, name)));
}

const minute = 60_000;
const interval = 72 * 60 * minute;
const sourceHash = (attemptId: string, commitment: string) =>
  digest(['passkey-recovery-source', attemptId, commitment]);
const operationKey = (accountId: string, hash: string) => digest(['auth-recovery-v1', accountId, hash]);

export function passkeyRecovery(options: AuthServiceOptions, ports: Ports) {
  const { database, issuer, secret, trustedAccess } = options;
  const now = () => (options.clock?.() ?? new Date()).getTime();
  const bind = (value: unknown) => createHmac('sha256', secret).update(JSON.stringify(value)).digest('hex');

  async function transaction<T>(work: (connection: PoolClient) => Promise<T>) {
    const connection = await database.connect();
    try {
      await connection.query('BEGIN');
      const result = await work(connection);
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }

  async function admitMail(id: string) {
    const result = await chargeAccountAttempt(database, id, bind(['recovery-mail', id]), 60, 3);
    check(result.rows[0]?.allowed);
  }

  // Standard account upgrades must prove their current mailbox. No mailbox is
  // accepted from this command. The session can only verify its existing address.
  async function verifyMailbox(id: string, code?: string) {
    const user = (await database.query(`SELECT email,"emailVerified" FROM "user" WHERE id=$1`, [id])).rows[0];
    check(user?.email);
    if (user.emailVerified) return { verified: true };
    if (code === undefined) {
      await admitMail(id);
      const proof = mailCode();
      const expiresAt = new Date(now() + 10 * minute);
      const deliveryId = randomUUID();
      await database.query(
        `INSERT INTO auth_recovery_mail(account_id,proof_hash,expires_at,delivery_id) VALUES ($1,$2,$3,$4)
          ON CONFLICT(account_id) DO UPDATE SET proof_hash=excluded.proof_hash,expires_at=excluded.expires_at,delivery_id=excluded.delivery_id`,
        [id, bind([id, user.email, proof]), expiresAt, deliveryId],
      );
      await accountMail(options, {
        accountId: id,
        email: user.email,
        purpose: 'verify-contact',
        deliveryId,
        code: proof,
        expiresAt,
      });
      return { verified: false };
    }
    return transaction(async (connection) => {
      const owner = await lockEmailChangeOwner(connection, id);
      check(owner && !owner.emailChangeApplying && owner.email === user.email);
      check(
        (
          await connection.query(
            'DELETE FROM auth_recovery_mail WHERE account_id=$1 AND proof_hash=$2 AND expires_at>$3',
            [id, bind([id, user.email, code]), new Date(now())],
          )
        ).rowCount,
      );
      await connection.query('UPDATE "user" SET "emailVerified"=true,"updatedAt"=statement_timestamp() WHERE id=$1', [
        id,
      ]);
      return { verified: true };
    });
  }

  async function identify(email: unknown, key: unknown): Promise<Owner> {
    check(typeof email === 'string' && email.length <= 254 && typeof key === 'string');
    const row = (
      await database.query<Owner>(
        `SELECT d.account_id,d.generation,d.level,u.email,k.key_hash FROM "user" u
       JOIN auth_device_policy d ON d.account_id=u.id JOIN auth_recovery_kit k ON k.account_id=u.id
       WHERE u.email=$1 AND u."emailVerified"`,
        [email.toLowerCase()],
      )
    ).rows[0];
    check(row && recoveryKeyHash(row.account_id, key) === row.key_hash);
    const account = await ports.recoveryAccount(row.account_id);
    check(!account.fenced);
    return { ...row, authn_epoch: account.authnEpoch };
  }

  async function locked(connection: PoolClient, id: string) {
    const user = await lockEmailChangeOwner(connection, id);
    check(user?.email && user.emailVerified && !user.emailChangeApplying);
    const policy = (
      await connection.query<Pick<Owner, 'generation' | 'level' | 'key_hash'>>(
        `SELECT d.generation,d.level,k.key_hash FROM auth_device_policy d
        JOIN auth_recovery_kit k USING(account_id) WHERE account_id=$1 FOR UPDATE`,
        [id],
      )
    ).rows[0];
    check(policy);
    const hold = (await connection.query<Hold>('SELECT * FROM auth_recovery_hold WHERE account_id=$1 FOR UPDATE', [id]))
      .rows[0];
    return { policy, hold, email: user.email };
  }

  function current(hold: Hold, owner: Owner) {
    return (
      hold.generation === owner.generation &&
      hold.level === owner.level &&
      hold.authn_epoch === owner.authn_epoch &&
      hold.key_hash === owner.key_hash &&
      hold.email_hash === bind([owner.account_id, owner.email]) &&
      hold.expires_at.getTime() > now()
    );
  }

  async function notify(id: string, email: string, attempt: string) {
    // Do not count a failed delivery towards the hold. Allow the delivery port
    // its full five-second deadline before the advertised 72-hour window begins.
    const ready = new Date(now() + interval + 5000);
    const deliveryId = randomUUID();
    check(
      (
        await database.query(
          `UPDATE auth_recovery_hold SET ready_at=$3, delivery_id=$4
       WHERE account_id=$1 AND attempt_id=$2 AND notice_at IS NULL AND ready_at IS NOT NULL`,
          [id, attempt, ready, deliveryId],
        )
      ).rowCount,
    );
    await accountMail(options, {
      accountId: id,
      email,
      purpose: 'recovery-hold',
      deliveryId,
      expiresAt: ready,
    });
    check(
      (
        await database.query(
          `UPDATE auth_recovery_hold SET notice_at=statement_timestamp(),ready_at=$3,expires_at=$4
           WHERE account_id=$1 AND attempt_id=$2 AND delivery_id=$5 AND notice_at IS NULL AND $3 >= statement_timestamp() + interval '72 hours'`,
          [id, attempt, ready, new Date(ready.getTime() + 7 * 24 * 60 * minute), deliveryId],
        )
      ).rowCount,
    );
    return ready;
  }

  async function start(owner: Owner) {
    const id = owner.account_id;
    const code = mailCode();
    const deliveryId = randomUUID();
    const result = await transaction(async (connection) => {
      const { policy, hold, email } = await locked(connection, id);
      check(email === owner.email && policy.key_hash === owner.key_hash && policy.generation === owner.generation);
      const active = hold && current(hold, owner) ? hold : undefined;
      check(!active?.proof_reference);
      if (active?.ready_at && (!active.notice_at || active.ready_at.getTime() > now())) {
        return { waiting: active.ready_at, notice: active.notice_at, attempt: active.attempt_id };
      }
      if (owner.level === 'enhanced') {
        const result = await chargeLockedAccountAttempt(connection, id, bind(['recovery-mail', id]), 60, 3);
        check(result.rows[0]?.allowed);
      }
      const attempt = active?.attempt_id ?? randomUUID();
      const nonce = challenge();
      const until = new Date(now() + 10 * minute);
      await connection.query(
        `INSERT INTO auth_recovery_hold(account_id,attempt_id,authn_epoch,generation,level,key_hash,email_hash,
         challenge,challenge_until,proof_hash,ready_at,notice_at,expires_at,delivery_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT(account_id) DO UPDATE SET attempt_id=excluded.attempt_id,authn_epoch=excluded.authn_epoch,
         generation=excluded.generation,level=excluded.level,key_hash=excluded.key_hash,email_hash=excluded.email_hash,
         challenge=excluded.challenge,challenge_until=excluded.challenge_until,proof_hash=excluded.proof_hash,
         ready_at=excluded.ready_at,notice_at=excluded.notice_at,expires_at=excluded.expires_at,delivery_id=excluded.delivery_id,proof_reference=NULL,effect=NULL`,
        [
          id,
          attempt,
          owner.authn_epoch,
          owner.generation,
          owner.level,
          owner.key_hash,
          bind([id, email]),
          nonce,
          until,
          owner.level === 'enhanced' ? bind([attempt, nonce, code]) : null,
          active?.ready_at ?? null,
          active?.notice_at ?? null,
          active?.expires_at ?? until,
          owner.level === 'enhanced' ? deliveryId : null,
        ],
      );
      return { attempt, nonce, until };
    });
    if (result.waiting) {
      const ready = result.notice ? result.waiting : await notify(id, owner.email, result.attempt);
      return { stage: 'waiting', ready_at: ready };
    }
    if (owner.level === 'advanced')
      return { stage: 'hardware', attempt_id: result.attempt, options: await spareOptions(database, id, result.nonce) };
    await accountMail(options, {
      accountId: id,
      email: owner.email,
      purpose: 'recovery-code',
      deliveryId,
      code,
      expiresAt: result.until,
    });
    return { stage: 'mail', attempt_id: result.attempt };
  }

  async function prove(owner: Owner, attempt: unknown, proof: unknown) {
    const id = owner.account_id;
    const result = await transaction(async (connection) => {
      const { hold, policy, email } = await locked(connection, id);
      check(
        hold &&
          current(hold, owner) &&
          email === owner.email &&
          policy.generation === hold.generation &&
          policy.key_hash === hold.key_hash &&
          hold.attempt_id === attempt &&
          !hold.proof_reference &&
          hold.challenge_until.getTime() > now(),
      );
      if (hold.level === 'advanced') await verifySpare(connection, issuer, id, hold.challenge, proof);
      else check(typeof proof === 'string' && hold.proof_hash === bind([attempt, hold.challenge, proof]));
      if (!hold.ready_at) {
        const ready = new Date(now() + interval);
        await connection.query(
          `UPDATE auth_recovery_hold SET ready_at=$2,expires_at=$3,proof_hash=NULL,
           challenge_until=$4,challenge=$5 WHERE account_id=$1`,
          [id, ready, new Date(ready.getTime() + 7 * 24 * 60 * minute), new Date(now()), challenge()],
        );
        return { ready, attempt: hold.attempt_id };
      }
      check(hold.notice_at && hold.ready_at.getTime() <= now());
      const ticket = challenge();
      const nonce = challenge();
      await connection.query(
        'UPDATE auth_recovery_hold SET challenge=$2,challenge_until=$3,proof_hash=$4 WHERE account_id=$1',
        [id, nonce, new Date(now() + 10 * minute), bind(['finish', hold.attempt_id, ticket])],
      );
      return { ticket, nonce };
    });
    if (result.ready) {
      const ready = await notify(id, owner.email, result.attempt);
      return { stage: 'waiting', ready_at: ready };
    }
    return { stage: 'replace', ticket: result.ticket, options: await bootstrapOptions(id, owner.email, result.nonce) };
  }

  // Once fully verified, persist only the public replacement and the new kit
  // digest. Access can independently re-read this exact source before fencing.
  async function prepare(owner: Owner, body: Record<string, unknown>, commitment: string) {
    const id = owner.account_id;
    const attempt = body.attempt_id;
    const valid = (hold: Hold) =>
      current(hold, owner) &&
      hold.attempt_id === attempt &&
      hold.notice_at &&
      hold.ready_at &&
      hold.ready_at.getTime() <= now() &&
      hold.challenge_until.getTime() > now() &&
      hold.proof_hash === bind(['finish', attempt, body.ticket]) &&
      !hold.proof_reference;
    const pending = (await database.query<Hold>('SELECT * FROM auth_recovery_hold WHERE account_id=$1', [id])).rows[0];
    check(pending && valid(pending));
    const effect = await verifyBootstrap(issuer, id, pending.challenge, body);
    check(effect.keyHash !== owner.key_hash);
    return transaction(async (connection) => {
      const { hold, policy, email } = await locked(connection, id);
      check(
        hold &&
          valid(hold) &&
          hold.challenge === pending.challenge &&
          policy.generation === hold.generation &&
          policy.key_hash === hold.key_hash &&
          email === owner.email,
      );
      await requireFreshBootstrap(connection, effect);
      const hash = sourceHash(hold.attempt_id, commitment);
      const key = operationKey(id, hash);
      const evidence = [
        'passkey-recovery-v1',
        id,
        owner.authn_epoch,
        hash,
        hold.attempt_id,
        randomUUID(),
        bootstrapFingerprint(effect),
        'replace-passkey',
        commitment,
      ];
      await connection.query(
        `INSERT INTO auth_recovery(proof_hash,account_id,authn_epoch,expires_at,consumed_operation,consumed_verification_id,consumed_at)
         VALUES($1,$2,$3,$4,$5,$6,statement_timestamp())`,
        [hash, id, owner.authn_epoch, hold.challenge_until, key, hold.attempt_id],
      );
      const { reference } = await ports.publish(
        connection,
        'recovery',
        id,
        owner.authn_epoch,
        key,
        evidence,
        hold.challenge_until,
      );
      await connection.query(
        'UPDATE auth_recovery_hold SET proof_reference=$2,effect=$3,proof_hash=NULL WHERE account_id=$1',
        [id, reference, JSON.stringify(effect)],
      );
      return reference;
    });
  }

  async function settle(reference: string) {
    check(trustedAccess.completeRecovery);
    const proof = (
      await database.query(
        `SELECT account_id,previous_epoch,operation_key,evidence,applied_at FROM auth_barrier_proof
       WHERE reference=$1 AND purpose='recovery' AND expires_at>statement_timestamp()`,
        [reference],
      )
    ).rows[0];
    check(proof && proof.evidence[0] === 'passkey-recovery-v1');
    const id: string = proof.account_id;
    if (!proof.applied_at) {
      const receipt = await ports.authorize(id, proof.previous_epoch, reference, proof.operation_key);
      await transaction(async (connection) => {
        const { policy, hold, email } = await locked(connection, id);
        check(
          hold &&
            hold.effect &&
            hold.proof_reference === reference &&
            hold.attempt_id === proof.evidence[4] &&
            current(hold, { ...policy, account_id: id, authn_epoch: proof.previous_epoch, email }) &&
            hold.notice_at &&
            hold.ready_at &&
            hold.ready_at.getTime() <= now() &&
            hold.challenge_until.getTime() > now(),
        );
        const effect = hold.effect;
        check(bootstrapFingerprint(effect) === proof.evidence[6]);
        await connection.query('SELECT auth_revoke_sessions($1)', [id]);
        await connection.query('DELETE FROM auth_authenticator_challenge WHERE account_id=$1', [id]);
        await connection.query('DELETE FROM auth_authenticator_enrollment WHERE account_id=$1', [id]);
        await connection.query('DELETE FROM auth_authenticator WHERE account_id=$1', [id]);
        await connection.query('DELETE FROM auth_recovery_mail WHERE account_id=$1', [id]);
        await connection.query(
          "DELETE FROM verification WHERE erasure_account_id=$1 AND erasure_format IN ('reset-v1','webauthn-v1')",
          [id],
        );
        await connection.query('DELETE FROM auth_public_key WHERE account_id=$1', [id]);
        await connection.query('DELETE FROM passkey WHERE "userId"=$1', [id]);
        await connection.query(
          `UPDATE account SET password=NULL,"updatedAt"=statement_timestamp()
          WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL`,
          [id],
        );
        await installBootstrap(connection, id, effect, 'recovery', proof.evidence[5]);
        await ports.apply(connection, reference, receipt, 'recovery');
        await connection.query(
          `INSERT INTO auth_recovery_establishment(reference,receipt_id,account_id,credential_id,
            credential_fingerprint,effect_commitment,establishment_id,authn_epoch)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            reference,
            receipt.receiptId,
            id,
            proof.evidence[5],
            proof.evidence[6],
            proof.evidence[8],
            randomUUID(),
            receipt.minimumAuthnEpoch,
          ],
        );
      });
    }
    await trustedAccess.completeRecovery(reference);
    await recordRecoveryCompletion(database, reference);
    await database.query('DELETE FROM auth_recovery_hold WHERE account_id=$1 AND proof_reference=$2', [id, reference]);
    return { recovered: true };
  }

  return {
    async maintain() {
      const rows = await database.query(
        `SELECT proof_reference FROM auth_recovery_hold WHERE proof_reference IS NOT NULL
         AND challenge_until>statement_timestamp() ORDER BY challenge_until,account_id LIMIT 16`,
      );
      let completed = 0;
      for (const row of rows.rows) {
        try {
          await settle(row.proof_reference);
          completed++;
        } catch {
          /* Keep the original receipt for retry. */
        }
      }
      // Keep cancellations through the reservation deadline, so retrying an
      // expired or cancelled proof cannot reopen the original registration.
      await database.query(`DELETE FROM auth_signup_passkey WHERE registration_id IN
        (SELECT registration_id FROM auth_signup_passkey WHERE retire_at<=statement_timestamp()
         ORDER BY retire_at,registration_id LIMIT 128 FOR UPDATE SKIP LOCKED)`);
      for (const table of ['auth_recovery_mail', 'auth_recovery_hold']) {
        await database.query(`DELETE FROM ${table} WHERE account_id IN
          (SELECT account_id FROM ${table} WHERE expires_at<=statement_timestamp()
           ORDER BY expires_at,account_id LIMIT 128 FOR UPDATE SKIP LOCKED)`);
      }
      return completed;
    },
    async handle(path: string, headers: Headers, body: Record<string, unknown>) {
      const action = path.slice('/recovery/passkey/'.length);
      if (['status', 'cancel', 'enroll-mail/start', 'enroll-mail/verify'].includes(action)) {
        const id = (await ports.human(headers)).account_id;
        check(body.account_id === id);
        if (action === 'enroll-mail/verify') {
          exact(body, ['account_id', 'code']);
          check(typeof body.code === 'string');
          return verifyMailbox(id, body.code);
        }
        if (action === 'cancel') {
          exact(body, ['account_id', 'attempt_id']);
          check(typeof body.attempt_id === 'string');
          check(
            (
              await database.query(
                'DELETE FROM auth_recovery_hold WHERE account_id=$1 AND attempt_id=$2 AND proof_reference IS NULL',
                [id, body.attempt_id],
              )
            ).rowCount,
          );
          return { cancelled: true };
        }
        exact(body, ['account_id']);
        if (action === 'enroll-mail/start') return verifyMailbox(id);
        const row = (
          await database.query(
            `SELECT ready_at,attempt_id FROM auth_recovery_hold WHERE account_id=$1
            AND ready_at IS NOT NULL AND expires_at>$2 AND proof_reference IS NULL`,
            [id, new Date(now())],
          )
        ).rows[0];
        return { hold: row ?? null };
      }
      check(await chargeTransportAttempt(database, secret, issuer, 'passkey-recovery', 60, 24, 1200));
      if (action === 'finish') {
        exact(body, ['email', 'key', 'attempt_id', 'ticket', 'registration', 'exercise', 'enrollment', 'new_key']);
        check(typeof body.attempt_id === 'string' && typeof body.ticket === 'string');
        const commitment = bind(['passkey-replacement', body]);
        const hash = sourceHash(body.attempt_id, commitment);
        const prior = (
          await database.query(
            `SELECT p.reference FROM auth_recovery r JOIN auth_barrier_proof p
            ON p.account_id=r.account_id AND p.operation_key=r.consumed_operation AND p.purpose='recovery'
           WHERE r.proof_hash=$1 AND p.evidence->>8=$2`,
            [hash, commitment],
          )
        ).rows[0];
        if (prior) return settle(prior.reference);
        const owner = await identify(body.email, body.key);
        return settle(await prepare(owner, body, commitment));
      }
      check(action === 'start' || action === 'prove');
      exact(body, action === 'start' ? ['email', 'key'] : ['email', 'key', 'attempt_id', 'proof']);
      const owner = await identify(body.email, body.key);
      if (action === 'start') return start(owner);
      return prove(owner, body.attempt_id, body.proof);
    },
  };
}
