import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import { passkeyEnrollmentLimits } from '@rezics/auth-contract';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { verifyApprover, installApprover, distinctKey } from './installation.ts';
import { recoveryKeyHash, writeRecoveryHash } from './recovery-kit.ts';

const rpID = 'rezics.com';
const derive = (nonce: string, purpose: string) =>
  createHash('sha256')
    .update(JSON.stringify(['account-bootstrap-v1', nonce, purpose]))
    .digest();

export async function bootstrapOptions(accountId: string, userName: string, nonce: string) {
  const registration = await generateRegistrationOptions({
    supportedAlgorithmIDs: [...passkeyEnrollmentLimits.algorithms],
    rpID,
    rpName: 'REZICS',
    userID: new Uint8Array(derive(nonce, 'user:' + accountId)),
    userName,
    challenge: new Uint8Array(derive(nonce, 'create')),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    extensions: { credProps: true },
  });
  return {
    account_id: accountId,
    registration,
    exercise: {
      rpId: rpID,
      challenge: derive(nonce, 'exercise').toString('base64url'),
      userVerification: 'required',
    },
    approval: derive(nonce, 'approval').toString('base64url'),
  };
}

// Pending actors have no session. Verify both ceremonies without invoking a sign-in
// endpoint, then install their result only inside the native provisioning transaction.
export async function verifyBootstrap(issuer: string, accountId: string, nonce: string, body: Record<string, unknown>) {
  const registration = body.registration as RegistrationResponseJSON;
  const exercise = body.exercise as AuthenticationResponseJSON;
  const keyHash = recoveryKeyHash(accountId, body.new_key);
  const created = await verifyRegistrationResponse({
    supportedAlgorithmIDs: [...passkeyEnrollmentLimits.algorithms],
    response: registration,
    expectedChallenge: derive(nonce, 'create').toString('base64url'),
    expectedOrigin: issuer,
    expectedRPID: rpID,
    requireUserPresence: true,
    requireUserVerification: true,
  });
  if (
    !created.verified ||
    !created.registrationInfo?.userVerified ||
    registration.clientExtensionResults?.credProps?.rk === false
  )
    throw new Error('Registration refused');
  const { credential, aaguid } = created.registrationInfo;
  // No allow list: a discoverable credential must return its bound user handle.
  if (
    exercise.id !== credential.id ||
    exercise.response.userHandle !== derive(nonce, 'user:' + accountId).toString('base64url')
  )
    throw new Error('Different passkey');
  const used = await verifyAuthenticationResponse({
    response: exercise,
    credential,
    expectedChallenge: derive(nonce, 'exercise').toString('base64url'),
    expectedOrigin: issuer,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  const info = used.authenticationInfo;
  if (!used.verified || !info.userVerified) throw new Error('Passkey refused');
  const approver = await verifyApprover(
    issuer,
    accountId,
    derive(nonce, 'approval').toString('base64url'),
    body.enrollment,
  );
  if (
    !approver.approval ||
    approver.approval.id === credential.id ||
    approver.approval.publicKey === Buffer.from(credential.publicKey).toString('base64')
  )
    throw new Error('Distinct approval required');
  return {
    keyHash,
    approver,
    credential: {
      credentialID: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64'),
      counter: info.newCounter,
      deviceType: info.credentialDeviceType,
      backedUp: info.credentialBackedUp,
      transports: registration.response.transports?.join(',') ?? '',
      aaguid,
    },
  };
}

export type Bootstrap = Awaited<ReturnType<typeof verifyBootstrap>>;
export type VerifiedSignup = { email: string; bootstrap: Bootstrap };

export async function requireFreshBootstrap(connection: Pool | PoolClient, { credential, approver }: Bootstrap) {
  if (!approver.approval) throw new Error('Approval required');
  await distinctKey(connection, approver.approval);
  await distinctKey(connection, {
    id: credential.credentialID,
    publicKey: credential.publicKey,
    counter: credential.counter,
  });
  if (
    (
      await connection.query(
        'SELECT 1 FROM auth_installation WHERE id IN ($1,$2) OR approval_binding IN ($1,$2) LIMIT 1',
        [approver.id, approver.approval.binding],
      )
    ).rowCount
  )
    throw new Error('New installation required');
}

export async function installBootstrap(
  connection: PoolClient,
  accountId: string,
  bootstrap: Bootstrap,
  mode: 'registration' | 'recovery',
  id: string = randomUUID(),
) {
  const { credential: c, approver, keyHash } = bootstrap;
  await distinctKey(connection, { id: c.credentialID, publicKey: c.publicKey, counter: c.counter });
  await connection.query(
    `INSERT INTO passkey(id,"userId","publicKey","credentialID",counter,"deviceType","backedUp",transports,"createdAt",aaguid,last_used_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,statement_timestamp(),$9,statement_timestamp())`,
    [id, accountId, c.publicKey, c.credentialID, c.counter, c.deviceType, c.backedUp, c.transports, c.aaguid],
  );
  await installApprover(connection, accountId, approver, mode);
  await writeRecoveryHash(connection, accountId, keyHash);
  return id;
}
