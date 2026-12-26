import { verifyAuthenticationResponse, type AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { PoolClient } from 'pg';
import {
  begin,
  consume,
  consumeConfirmation,
  owner,
  policy,
  readAttempt,
  requireText,
  type ReviewedSession,
  type Input,
} from './device-approval.ts';
import { digest, installApprover, InstallationDenied, registerHardware, verifyApprover } from './installation.ts';
import { installRecoveryKey } from './recovery-kit.ts';

async function verifyUpgrade(
  connection: PoolClient,
  issuer: string,
  accountId: string,
  challenge: string,
  assertion: unknown,
) {
  const response = assertion as AuthenticationResponseJSON;
  const row = (
    await connection.query<{ publicKey: string; counter: string }>(
      `SELECT "publicKey",counter FROM passkey
    WHERE "credentialID"=$1 AND "userId"=$2 FOR UPDATE`,
      [requireText(response?.id), accountId],
    )
  ).rows[0];
  if (!row) throw new InstallationDenied();
  const result = await verifyAuthenticationResponse({
    response,
    credential: { id: response.id, publicKey: Buffer.from(row.publicKey, 'base64'), counter: Number(row.counter) },
    expectedChallenge: challenge,
    expectedOrigin: issuer,
    expectedRPID: 'rezics.com',
    requireUserVerification: true,
  });
  if (!result.verified || !result.authenticationInfo.userVerified) throw new InstallationDenied();
  await connection.query('UPDATE passkey SET counter=$1,last_used_at=statement_timestamp() WHERE "credentialID"=$2', [
    result.authenticationInfo.newCounter,
    response.id,
  ]);
}

export async function deviceStatus(connection: PoolClient, source: ReviewedSession, canManage: boolean) {
  const account = source.human.account_id;
  const current = await policy(connection, account);
  const installations = await connection.query(
    `SELECT id,label,enrolled_at,approval_id IS NOT NULL AS approver,
    EXISTS(SELECT 1 FROM auth_installation_session WHERE session_id=$2 AND installation_id=i.id AND NOT temporary) AS current
    FROM auth_installation i WHERE account_id=$1 ORDER BY enrolled_at LIMIT 32`,
    [account, source.sessionId],
  );
  const flags = await connection.query(
    `SELECT EXISTS(SELECT 1 FROM passkey WHERE "userId"=$1) AS passkey,
      (SELECT count(*) FROM (SELECT DISTINCT aaguid FROM auth_security_key_trust LIMIT 2) t)=2 AS hardware`,
    [account],
  );
  return { level: current?.level ?? 'standard', installations: installations.rows, canManage, ...flags.rows[0] };
}

export async function changeProtection(
  connection: PoolClient,
  issuer: string,
  headers: Headers,
  source: ReviewedSession,
  body: Input,
  invalidate: () => Promise<void>,
) {
  const account = source.human.account_id;
  const current = await policy(connection, account);
  const level = current?.level ?? 'standard';
  const generation = current?.generation ?? '0';
  if (body.op === 'options') {
    if (body.action !== 'upgrade' && body.action !== 'advanced') throw new InstallationDenied();
    if (body.action === 'upgrade' ? level !== 'standard' || source.human.amr[0] !== 'pop' : level !== 'enhanced')
      throw new InstallationDenied();
    const { secret } = await begin(connection, issuer, owner(source), generation, body.action, null);
    return { challenge: secret, primary: digest(['primary', secret]), spare: digest(['spare', secret]) };
  }
  const action = requireText(body.op);
  if (action === 'upgrade' || action === 'advanced') {
    const row = await readAttempt(connection, body, issuer, true);
    if (
      row.action !== action ||
      row.previous_session !== source.sessionId ||
      row.account_id !== account ||
      row.generation !== generation ||
      row.authn_epoch !== source.human.authn_epoch
    )
      throw new InstallationDenied();
    const secret = requireText(body.challenge);
    await consume(connection, row);
    if (action === 'upgrade') {
      if (current || source.human.amr[0] !== 'pop') throw new InstallationDenied();
      const verified = await connection.query(
        'SELECT 1 FROM "user" WHERE id=$1 AND email IS NOT NULL AND "emailVerified"',
        [account],
      );
      if (!verified.rowCount) throw new InstallationDenied();
      const enrollment = await verifyApprover(issuer, account, secret, body.enrollment);
      await verifyUpgrade(
        connection,
        issuer,
        account,
        digest(['upgrade', secret, enrollment.id, enrollment.approval?.id, enrollment.approval?.binding, body.key]),
        body.assertion,
      );
      await installRecoveryKey(connection, account, body.key);
      await installApprover(connection, account, enrollment, 'upgrade');
      await connection.query(
        `UPDATE account SET password=NULL,"updatedAt"=statement_timestamp() WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL`,
        [account],
      );
      await connection.query('DELETE FROM auth_authenticator WHERE account_id=$1', [account]);
      await connection.query(`DELETE FROM account WHERE "userId"=$1 AND "providerId"<>'credential'`, [account]);
      await connection.query('DELETE FROM auth_authenticator_enrollment WHERE account_id=$1', [account]);
      await connection.query('DELETE FROM auth_authenticator_challenge WHERE account_id=$1', [account]);
      await connection.query(
        `DELETE FROM verification WHERE erasure_account_id=$1 AND erasure_format IN ('reset-v1','webauthn-v1')`,
        [account],
      );
    } else {
      if (level !== 'enhanced') throw new InstallationDenied();
      const proofs = [body.primary, body.spare];
      await consumeConfirmation(connection, source.sessionId, account, 'advanced', digest(proofs), headers);
      await registerHardware(connection, issuer, account, 'primary', digest(['primary', secret]), body.primary);
      await registerHardware(connection, issuer, account, 'spare', digest(['spare', secret]), body.spare);
    }
  } else if (action === 'enhanced' && level === 'advanced') {
    await consumeConfirmation(connection, source.sessionId, account, action, null, headers);
    await connection.query('DELETE FROM auth_security_key WHERE account_id=$1', [account]);
  } else if (action === 'revoke' && current) {
    const id = requireText(body.id);
    await consumeConfirmation(connection, source.sessionId, account, action, id, headers);
    const removed = await connection.query(
      `DELETE FROM auth_installation WHERE id=$2 AND account_id=$1
      AND EXISTS(SELECT 1 FROM auth_installation WHERE account_id=$1 AND id<>$2 AND approval_id IS NOT NULL)`,
      [account, id],
    );
    if (!removed.rowCount) throw new InstallationDenied();
  } else throw new InstallationDenied();
  // Keep the owner lock through the native Access floor. A failed commit leaves the old working
  // policy in force, with fresh sign-in required if Access already retired the previous epoch.
  await invalidate();
  if (current)
    await connection.query(`UPDATE auth_device_policy SET generation=generation+1,level=$2 WHERE account_id=$1`, [
      account,
      action === 'revoke' ? current.level : action,
    ]);
  await connection.query('DELETE FROM auth_device_challenge WHERE account_id=$1', [account]);
  await connection.query('SELECT auth_revoke_sessions($1)', [account]);
  return { reauthenticate: true };
}
