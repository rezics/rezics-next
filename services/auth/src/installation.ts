import { createHash, createPublicKey, verify } from 'node:crypto';
import {
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/server';
import { decodeAttestationObject } from '@simplewebauthn/server/helpers';
import type { Pool, PoolClient } from 'pg';

export class InstallationDenied extends Error {
  readonly status = 403;
}
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('base64url');

export type VerifiedEnrollment = {
  id: string;
  publicKey: string;
  approval: (VerifiedKey & { binding: string }) | null;
};
type VerifiedKey = { id: string; publicKey: string; counter: number };
type KeyRow = { id: string; publicKey: string; counter: string };
type Database = PoolClient | Pool;

export function verifyInstallation(accountId: string, purpose: string, challenge: string, proof: unknown): string {
  const input = proof as { publicKey: string; signature: string };
  if (
    !input ||
    typeof input.publicKey !== 'string' ||
    typeof input.signature !== 'string' ||
    !/^[A-Za-z0-9_-]{122}$/.test(input.publicKey) ||
    !/^[A-Za-z0-9_-]{86}$/.test(input.signature)
  )
    throw new InstallationDenied();
  const der = Buffer.from(input.publicKey, 'base64url');
  const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
  if (
    key.asymmetricKeyType !== 'ec' ||
    key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
    key.export({ format: 'der', type: 'spki' }).toString('base64url') !== input.publicKey ||
    !verify(
      'sha256',
      Buffer.from(JSON.stringify(['rezics-account-v1', accountId, purpose, challenge])),
      { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(input.signature, 'base64url'),
    )
  )
    throw new InstallationDenied();
  return createHash('sha256').update(der).digest('base64url');
}

async function verifyKey(issuer: string, challenge: string, response: unknown, hardware = true) {
  const result = await verifyRegistrationResponse({
    supportedAlgorithmIDs: [-7, -257], // Match createDeviceCredential in the Auth client.
    response: response as RegistrationResponseJSON,
    expectedChallenge: challenge,
    expectedOrigin: issuer,
    expectedRPID: 'rezics.com',
    requireUserPresence: true,
    requireUserVerification: true,
  });
  const info = result.registrationInfo;
  if (
    !result.verified ||
    !info ||
    !info.userVerified ||
    (hardware && (info.credentialBackedUp || info.credentialDeviceType !== 'singleDevice'))
  )
    throw new InstallationDenied();
  return {
    info,
    key: {
      id: info.credential.id,
      publicKey: Buffer.from(info.credential.publicKey).toString('base64'),
      counter: info.credential.counter,
    },
  };
}

export async function verifyApprover(
  issuer: string,
  accountId: string,
  challenge: string,
  enrollment: unknown,
): Promise<VerifiedEnrollment> {
  const { proof, binding, response, assertion } = enrollment as {
    binding: { publicKey: string; signature: string };
    assertion: unknown;
    proof: { publicKey: string; signature: string };
    response: RegistrationResponseJSON;
  };
  const id = verifyInstallation(accountId, 'enroll', challenge, proof);
  const authority = verifyInstallation(accountId, 'enroll-approval', digest([challenge, proof.publicKey]), binding);
  if (authority === id) throw new InstallationDenied();
  const { key } = await verifyKey(
    issuer,
    digest(['approve', accountId, challenge, proof.publicKey, binding.publicKey]),
    response,
    false,
  );
  key.counter = await checkKey(
    issuer,
    { ...key, counter: String(key.counter) },
    digest(['exercise', accountId, challenge, proof.publicKey, binding.publicKey]),
    assertion,
    false,
  );
  return { id, publicKey: proof.publicKey, approval: { ...key, binding: authority } };
}

export async function distinctKey(connection: Database, key: VerifiedKey) {
  if (
    (
      await connection.query(
        `SELECT 1 FROM passkey WHERE "credentialID"=$1 OR "publicKey"=$2
    UNION ALL SELECT 1 FROM auth_security_key WHERE credential_id=$1 OR public_key=$2
    UNION ALL SELECT 1 FROM auth_installation WHERE approval_id=$1 OR approval_public_key=$2 LIMIT 1`,
        [key.id, key.publicKey],
      )
    ).rowCount
  )
    throw new InstallationDenied();
}

export async function addInstallation(
  connection: PoolClient,
  accountId: string,
  verified: VerifiedEnrollment,
  label: string,
) {
  const approval = verified.approval;
  if (approval) await distinctKey(connection, approval);
  const result = await connection.query(
    `INSERT INTO auth_installation
    (account_id,id,public_key,approval_id,approval_public_key,approval_counter,label,approval_binding)
    SELECT $1,$2,$3,$4,$5,$6,$7,$8 WHERE (SELECT count(*) FROM auth_installation WHERE account_id=$1)<32`,
    [
      accountId,
      verified.id,
      verified.publicKey,
      approval?.id ?? null,
      approval?.publicKey ?? null,
      approval?.counter ?? null,
      label,
      approval?.binding ?? null,
    ],
  );
  if (!result.rowCount) throw new InstallationDenied();
}

/** Caller holds the native owner lock and has already proved registration, upgrade or fenced recovery. */
export async function installApprover(
  connection: PoolClient,
  accountId: string,
  verified: VerifiedEnrollment,
  mode: 'registration' | 'upgrade' | 'recovery',
) {
  if (!verified.approval) throw new InstallationDenied();
  if (mode === 'recovery') {
    const result = await connection.query('UPDATE auth_device_policy SET generation=generation+1 WHERE account_id=$1', [
      accountId,
    ]);
    if (!result.rowCount) throw new InstallationDenied();
    await connection.query('DELETE FROM auth_installation WHERE account_id=$1', [accountId]);
  } else {
    await connection.query("INSERT INTO auth_device_policy(account_id,level) VALUES ($1,'enhanced')", [accountId]);
  }
  await connection.query('DELETE FROM auth_device_challenge WHERE account_id=$1', [accountId]);
  await addInstallation(connection, accountId, verified, mode === 'recovery' ? 'Recovery device' : 'First device');
}

export function keyOptions(id: string, challenge: string): PublicKeyCredentialRequestOptionsJSON {
  return {
    challenge,
    rpId: 'rezics.com',
    userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id }],
    timeout: 120000,
  };
}

async function checkKey(issuer: string, row: KeyRow, challenge: string, assertion: unknown, hardware = true) {
  const response = assertion as AuthenticationResponseJSON;
  if (!row || response?.id !== row.id) throw new InstallationDenied();
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: issuer,
    expectedRPID: 'rezics.com',
    requireUserVerification: true,
    credential: { id: row.id, publicKey: Buffer.from(row.publicKey, 'base64'), counter: Number(row.counter) },
  });
  const info = result.authenticationInfo;
  if (
    !result.verified ||
    !info.userVerified ||
    (hardware && (info.credentialBackedUp || info.credentialDeviceType !== 'singleDevice'))
  )
    throw new InstallationDenied();
  return info.newCounter;
}

export async function checkApproval(
  connection: PoolClient,
  issuer: string,
  account: string,
  installation: string,
  challenge: string,
  assertion: unknown,
  authorization: unknown,
) {
  const row = (
    await connection.query<KeyRow & { binding: string }>(
      `SELECT approval_binding AS binding,approval_id AS id,approval_public_key AS "publicKey",approval_counter AS counter
    FROM auth_installation WHERE account_id=$1 AND id=$2 AND approval_id IS NOT NULL FOR UPDATE`,
      [account, installation],
    )
  ).rows[0];
  if (!row || verifyInstallation(account, 'approval', challenge, authorization) !== row.binding)
    throw new InstallationDenied();
  const counter = await checkKey(issuer, row, challenge, assertion, false);
  await connection.query('UPDATE auth_installation SET approval_counter=$1 WHERE id=$2', [counter, installation]);
}

export async function registerHardware(
  connection: PoolClient,
  issuer: string,
  account: string,
  role: 'primary' | 'spare',
  challenge: string,
  response: unknown,
) {
  const { info, key } = await verifyKey(issuer, challenge, response);
  if (info.fmt !== 'packed') throw new InstallationDenied();
  const leaf = decodeAttestationObject(info.attestationObject).get('attStmt').get('x5c')?.[0];
  if (!leaf) throw new InstallationDenied();
  // Pin the exact signed manufacturer's batch certificate. No trust in unsigned transport hints,
  // device labels, or a self-attestation carrying a manufacturer's model identifier.
  const fingerprint = createHash('sha256').update(leaf).digest('hex');
  await distinctKey(connection, key);
  const added = await connection.query(
    `INSERT INTO auth_security_key(account_id,role,credential_id,public_key,counter,aaguid,certificate_sha256)
    SELECT $1,$2,$3,$4,$5,aaguid,certificate_sha256 FROM auth_security_key_trust
    WHERE aaguid=$6 AND certificate_sha256=$7`,
    [account, role, key.id, key.publicKey, key.counter, info.aaguid, fingerprint],
  );
  if (!added.rowCount) throw new InstallationDenied();
}

async function hardware(db: Database, account: string, role?: 'spare') {
  const result = await db.query<KeyRow>(
    `SELECT credential_id AS id,public_key AS "publicKey",counter
    FROM auth_security_key JOIN auth_security_key_trust USING(aaguid,certificate_sha256)
    WHERE account_id=$1 AND ($2::text IS NULL OR role=$2) ORDER BY role`,
    [account, role ?? null],
  );
  if (!result.rows.length) throw new InstallationDenied();
  return result.rows;
}

export async function hardwareOptions(db: Database, account: string, challenge: string, role?: 'spare') {
  const rows = await hardware(db, account, role);
  return {
    ...keyOptions(rows[0]!.id, challenge),
    allowCredentials: rows.map(({ id }) => ({ type: 'public-key' as const, id })),
  };
}
export async function verifyHardware(
  connection: PoolClient,
  issuer: string,
  account: string,
  challenge: string,
  assertion: unknown,
  role?: 'spare',
) {
  const response = assertion as AuthenticationResponseJSON;
  const row = (await hardware(connection, account, role)).find(({ id }) => id === response?.id);
  if (!row) throw new InstallationDenied();
  const counter = await checkKey(issuer, row, challenge, assertion);
  const changed = await connection.query(
    'UPDATE auth_security_key SET counter=$1 WHERE credential_id=$2 AND counter=$3',
    [counter, row.id, row.counter],
  );
  if (!changed.rowCount) throw new InstallationDenied();
}
export const spareOptions = (db: Database, account: string, challenge: string) =>
  hardwareOptions(db, account, challenge, 'spare');
export const verifySpare = (
  connection: PoolClient,
  issuer: string,
  account: string,
  challenge: string,
  assertion: unknown,
) => verifyHardware(connection, issuer, account, challenge, assertion, 'spare');
