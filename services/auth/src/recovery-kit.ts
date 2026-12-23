import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Bootstrap } from './bootstrap-passkey.ts';
import {
  beginRecoveryCopyDisclosure,
  finishRecoveryCopyDisclosure,
  type RecoveryCopyCode,
} from './recovery-copy-source.ts';
import type { AuthServiceOptions } from './index.ts';

export function recoveryKeyHash(accountId: string, key: unknown) {
  if (typeof key !== 'string' || key.length !== 43 || Buffer.from(key, 'base64url').toString('base64url') !== key)
    throw new Error('Invalid recovery key');
  return digest(['account-recovery-key-v1', accountId, key]);
}

export function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function bootstrapFingerprint({ credential, approver, keyHash }: Bootstrap) {
  if (!approver.approval) throw new Error('Missing approval');
  return digest([
    credential.credentialID,
    credential.publicKey,
    keyHash,
    approver.id,
    approver.publicKey,
    approver.approval.id,
    approver.approval.binding,
    approver.approval.publicKey,
  ]);
}

export async function installRecoveryKey(connection: PoolClient, accountId: string, key: unknown) {
  await writeRecoveryHash(connection, accountId, recoveryKeyHash(accountId, key));
}

export async function writeRecoveryHash(connection: PoolClient, accountId: string, hash: string) {
  await connection.query(
    `INSERT INTO auth_recovery_kit(account_id,key_hash) VALUES ($1,$2)
     ON CONFLICT (account_id) DO UPDATE SET key_hash=excluded.key_hash`,
    [accountId, hash],
  );
}

export type AccountMail = {
  accountId: string;
  email: string;
  purpose: 'signup' | 'verify-contact' | 'recovery-code' | 'recovery-hold';
  expiresAt: Date;
  code?: string;
  deliveryId: string;
};

export const challenge = () => randomBytes(32).toString('base64url');
export const mailCode = () => randomBytes(16).toString('base64url');

// A code goes only into the private message body, never into a URL or response.
export async function accountMail(options: AuthServiceOptions, input: AccountMail) {
  if (!options.recoveryDelivery) throw new Error('Delivery unavailable');
  await beginRecoveryCopyDisclosure(options.database, input.deliveryId, input.accountId);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let code: RecoveryCopyCode = 'callback-failed';
  try {
    const result = await Promise.race([
      options.recoveryDelivery.deliver({
        accountId: input.accountId,
        deliveryId: input.deliveryId,
        purpose: input.purpose,
        email: input.email,
        token: input.code ?? '',
        expiresAt: input.expiresAt,
        url: options.issuer + '/security',
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          code = 'callback-timeout';
          reject(new Error('Delivery unavailable'));
        }, 5000);
      }),
    ]);
    code = result === undefined ? 'legacy-void' : 'unsupported-result';
  } catch {
    throw new Error('Delivery unavailable');
  } finally {
    clearTimeout(timeout);
    await finishRecoveryCopyDisclosure(options.database, input.deliveryId, code).catch(() => {});
  }
}
