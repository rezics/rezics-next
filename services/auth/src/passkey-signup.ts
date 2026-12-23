import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import type { AuthService } from './index.ts';
import { challenge } from './recovery-kit.ts';
import { bootstrapOptions, requireFreshBootstrap, verifyBootstrap, type VerifiedSignup } from './bootstrap-passkey.ts';
import type { RegistrationReference } from './workflows.ts';
import { chargeTransportAttempt } from './rate-limit.ts';

type Registration = {
  account_id: string;
  handle: string;
  challenge: string;
  expires_at: Date;
  email_hash: string;
  consumed: boolean;
  delivery_id: string;
};

export function passkeySignup(
  database: Pool,
  auth: AuthService,
  secret: Buffer,
  begin: (input: { key: string; handle: string }) => Promise<RegistrationReference>,
  install: (input: VerifiedSignup & { registrationId: string }) => Promise<unknown>,
  activate: (id: string) => Promise<{ accountId: string }>,
) {
  const bind = (value: unknown) => createHmac('sha256', secret).update(JSON.stringify(value)).digest('hex');
  const code = (id: string, email: string, nonce: string) =>
    createHmac('sha256', secret)
      .update(JSON.stringify(['signup-code', id, email, nonce]))
      .digest()
      .subarray(0, 16)
      .toString('base64url');
  const refuse = (): never => {
    throw new Error('Registration denied');
  };
  return {
    // The caller already verified Turnstile, the handle and the mailbox syntax.
    async start(key: string, handle: string, rawEmail: string) {
      if (
        !(await chargeTransportAttempt(
          database,
          secret.toString('hex'),
          auth.verifier.issuer,
          'signup-mail',
          60,
          10,
          1200,
        ))
      )
        return refuse();
      const email = rawEmail.toLowerCase();
      const ref = await begin({ key: bind(['passkey-registration', key, email]), handle });
      const id = ref.registrationId;
      // Exact retries can deliver the same message only for this reservation.
      const source = (
        await database.query<Registration>(
          `INSERT INTO auth_signup_passkey(registration_id,email_hash,challenge,expires_at)
         SELECT registration_id,$2,$3,LEAST(expires_at,statement_timestamp()+interval '10 minutes')
         FROM auth_registration_stage WHERE registration_id=$1 AND credential_digest IS NULL
           AND expires_at>statement_timestamp() AND expired_at IS NULL AND completed_at IS NULL
         ON CONFLICT (registration_id) DO UPDATE SET delivery_id=EXCLUDED.delivery_id
           WHERE NOT auth_signup_passkey.cancelled AND NOT auth_signup_passkey.consumed AND auth_signup_passkey.expires_at>statement_timestamp()
         RETURNING email_hash,challenge,expires_at,delivery_id`,
          [id, bind([id, email]), challenge()],
        )
      ).rows[0];
      if (!source || source.email_hash !== bind([id, email])) throw new Error('Registration unavailable');
      await auth.internal.sendAccountMail({
        accountId: ref.accountId,
        email,
        deliveryId: source.delivery_id,
        purpose: 'signup',
        expiresAt: source.expires_at,
        code: code(id, email, source.challenge),
      });
      return { registration_id: id };
    },
    async next(path: string, body: Record<string, unknown>) {
      if (
        !(await chargeTransportAttempt(
          database,
          secret.toString('hex'),
          auth.verifier.issuer,
          'passkey-signup',
          60,
          30,
          1200,
        ))
      )
        return refuse();
      const id = body.registration_id;
      if (typeof id !== 'string' || !/^[\w-]{32}$/.test(id)) return refuse();
      if (path === '/signup/passkey/cancel' && Object.keys(body).length === 1) {
        const changed = await database.query(
          `UPDATE auth_signup_passkey p SET cancelled=true WHERE registration_id=$1 AND NOT consumed
           AND EXISTS(SELECT 1 FROM auth_registration_stage s WHERE s.registration_id=p.registration_id AND s.credential_digest IS NULL)`,
          [id],
        );
        if (!changed.rowCount) return refuse();
        return { cancelled: true };
      }
      const finish = path === '/signup/passkey/finish';
      if (!finish && path !== '/signup/passkey/options') return refuse();
      const fields = [
        'registration_id',
        'email',
        'code',
        ...(finish ? ['registration', 'exercise', 'new_key', 'enrollment'] : []),
      ];
      if (Object.keys(body).length !== fields.length || fields.some((k) => !Object.hasOwn(body, k))) return refuse();
      const row = (
        await database.query<Registration>(
          `SELECT s.account_id,s.handle,p.challenge,p.email_hash,p.expires_at,p.consumed
         FROM auth_signup_passkey p JOIN auth_registration_stage s USING(registration_id)
         WHERE registration_id=$1 AND NOT p.cancelled AND s.expired_at IS NULL
         AND NOT EXISTS(SELECT 1 FROM auth_erasure e WHERE e.account_id=s.account_id)
         AND p.expires_at>statement_timestamp() AND s.expires_at>statement_timestamp()`,
          [id],
        )
      ).rows[0];
      if (!row || (!finish && row.consumed) || typeof body.email !== 'string' || typeof body.code !== 'string')
        return refuse();
      const email = body.email.toLowerCase();
      if (
        bind([id, email]) !== row.email_hash ||
        !/^[\w-]{22}$/.test(body.code) ||
        !timingSafeEqual(Buffer.from(body.code), Buffer.from(code(id, email, row.challenge)))
      )
        return refuse();
      if (!finish) return bootstrapOptions(row.account_id, row.handle, row.challenge);
      const bootstrap = await verifyBootstrap(auth.verifier.issuer, row.account_id, row.challenge, body);
      if (!row.consumed) await requireFreshBootstrap(database, bootstrap);
      await install({ registrationId: id, email, bootstrap });
      return activate(id);
    },
  };
}
