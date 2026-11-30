import { createHash } from 'node:crypto';
import type { EmailChangeBarrierRequest, EmailChangeProofPort } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { createEmailChangeStore } from './email-change.ts';

function proofDigest(parts: readonly (number | string)[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

/** Access can read the exact durable Auth claim and compare-and-set result here.
 * Only Auth owns mailbox addresses and proofs. The barrier receives opaque IDs.
 */
export function emailChangeProofReference(accountId: string, operationId: string): string {
  return proofDigest(['auth-email-change-reference-v1', accountId, operationId]);
}

export function createEmailChangeProofVerifier(database: Pool, secret: string): EmailChangeProofPort {
  const store = createEmailChangeStore(database, secret);
  const read = (input: EmailChangeBarrierRequest) => {
    if (emailChangeProofReference(input.accountId, input.operationKey) !== input.proofReference) return null;
    return store.readProof({ accountId: input.accountId, operationId: input.operationKey });
  };
  return {
    async verifyBarrier(input) {
      const source = await read(input);
      const attempt = source?.attempt;
      if (
        !source ||
        !source.principal ||
        !attempt?.admissionExpiresAt ||
        source.principal.accountId !== input.accountId ||
        source.principal.authnEpoch !== input.previousEpoch ||
        attempt.fromEpoch !== input.previousEpoch ||
        attempt.state === 'pending' ||
        attempt.state === 'released'
      )
        return null;
      return {
        ...input,
        purpose: 'email-change',
        principal: source.principal,
        digest: source.claimDigest,
        expiresAt: attempt.admissionExpiresAt.toISOString(),
      };
    },
    async verifyCompletion(input) {
      const source = await read(input);
      const attempt = source?.attempt;
      if (
        !source?.nativeApplied ||
        !attempt ||
        (attempt.state !== 'applied' && attempt.state !== 'complete') ||
        attempt.fromEpoch !== input.previousEpoch ||
        attempt.receiptId !== input.receiptId ||
        attempt.appliedEpoch !== input.minimumAuthnEpoch
      )
        return null;
      return {
        ...input,
        purpose: 'email-change-completion',
        digest: proofDigest([
          'auth-email-change-completion-v1',
          source.claimDigest,
          input.receiptId,
          input.minimumAuthnEpoch,
        ]),
      };
    },
  };
}
