import type {
  EmailChangeAccessPorts,
  EmailChangeBarrierRequest,
  EmailChangeBarrierProof,
  EmailChangeCompletionRequest,
  EmailChangeProofPort,
} from '@rezics/auth-contract';
import type { EmailChangeManagement, createLifecycleInternals } from './lifecycle.ts';
import { LifecycleDeniedError } from './contract/errors.ts';
import { routeOf } from '../route/route.ts';

type Lifecycle = Pick<
  ReturnType<typeof createLifecycleInternals>,
  | 'advanceAuthenticationFloor'
  | 'confirmEmailChangeBarrier'
  | 'completeEmailChangeBarrier'
  | 'readFenceReceipt'
  | 'readFenceState'
>;
const hex = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
class EmailChangeBarrierDeniedError extends LifecycleDeniedError {
  readonly status = 401;
}
function allowed(value: unknown): asserts value {
  if (!value) throw new EmailChangeBarrierDeniedError();
}
async function native<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof LifecycleDeniedError) throw new EmailChangeBarrierDeniedError();
    throw error;
  }
}
function request(value: EmailChangeBarrierRequest): EmailChangeBarrierRequest {
  const input = { ...value };
  allowed(
    routeOf(input.accountId) !== null &&
      Number.isSafeInteger(input.previousEpoch) &&
      input.previousEpoch > 0 &&
      input.previousEpoch < 2147483647 &&
      typeof input.operationKey === 'string' &&
      input.operationKey.length > 0 &&
      input.operationKey.length <= 128 &&
      hex(input.proofReference),
  );
  return input;
}
function completion(value: EmailChangeCompletionRequest): EmailChangeCompletionRequest {
  const input = { ...value };
  request(input);
  allowed(routeOf(input.receiptId) === routeOf(input.accountId) && input.minimumAuthnEpoch === input.previousEpoch + 1);
  return input;
}
const expected = (input: EmailChangeCompletionRequest) => ({
  accountId: input.accountId,
  purpose: 'email-change' as const,
  operationKey: input.operationKey,
  receiptId: input.receiptId,
  minimumAuthnEpoch: input.minimumAuthnEpoch,
});
const sameRequest = (proof: EmailChangeBarrierRequest, input: EmailChangeBarrierRequest) =>
  proof.accountId === input.accountId &&
  proof.previousEpoch === input.previousEpoch &&
  proof.operationKey === input.operationKey &&
  proof.proofReference === input.proofReference;

/** Only host-installed Auth claim and applied-CAS resolvers enter this capability.
 * No address, mailbox token or session secret is copied into Kernel receipts.
 */
export function createEmailChangeBarrierCapabilities({
  lifecycle,
  proofs,
  management,
}: {
  lifecycle: Lifecycle;
  proofs: EmailChangeProofPort;
  management: (proof: EmailChangeBarrierProof) => EmailChangeManagement;
}): EmailChangeAccessPorts {
  async function resolve(input: EmailChangeBarrierRequest) {
    const proof = await proofs.verifyBarrier({ ...input });
    allowed(
      proof &&
        sameRequest(proof, input) &&
        proof.purpose === 'email-change' &&
        hex(proof.digest) &&
        typeof proof.expiresAt === 'string' &&
        Number.isFinite(Date.parse(proof.expiresAt)),
    );
    return { ...proof };
  }
  return {
    async authorizeEmailChange(value) {
      const input = request(value);
      const proof = await resolve(input);
      const result = await native(() =>
        lifecycle.advanceAuthenticationFloor(
          {
            accountId: input.accountId,
            key: input.operationKey,
            purpose: 'email-change',
            expectedMinimumAuthnEpoch: input.previousEpoch,
            proofReference: input.proofReference,
            proofDigest: proof.digest,
            proofExpiresAt: proof.expiresAt,
          },
          async () => {
            const current = await resolve(input);
            return (
              current.digest === proof.digest &&
              current.expiresAt === proof.expiresAt &&
              JSON.stringify(current.principal) === JSON.stringify(proof.principal)
            );
          },
          undefined,
          management(proof),
        ),
      );
      const receipt = await lifecycle.readFenceReceipt(input.accountId, result.value.receiptId);
      const state = await lifecycle.readFenceState(input.accountId);
      if (
        !(
          receipt &&
          receipt.accountId === input.accountId &&
          receipt.kind === 'fence' &&
          receipt.priorOperatorAccountId === null &&
          receipt.receiptId === result.value.receiptId &&
          receipt.minimumAuthnEpoch === String(input.previousEpoch + 1) &&
          state &&
          state.receiptId === receipt.receiptId &&
          state.minimumAuthnEpoch === receipt.minimumAuthnEpoch
        )
      )
        throw new Error('Email change committed receipt observation unavailable');
      return {
        accountId: receipt.accountId,
        receiptId: receipt.receiptId,
        minimumAuthnEpoch: Number(receipt.minimumAuthnEpoch),
      };
    },
    async confirmEmailChange(value) {
      const input = completion(value);
      // A current native cutover, not merely a historical receipt. Auth still
      // rechecks its claim/generation under its owner lock before the address CAS.
      return await lifecycle.confirmEmailChangeBarrier(expected(input));
    },
    async completeEmailChange(value) {
      const input = completion(value);
      async function resolveCompletion() {
        const proof = await proofs.verifyCompletion({ ...input });
        allowed(
          proof &&
            sameRequest(proof, input) &&
            proof.purpose === 'email-change-completion' &&
            proof.receiptId === input.receiptId &&
            proof.minimumAuthnEpoch === input.minimumAuthnEpoch &&
            hex(proof.digest),
        );
        return { ...proof };
      }
      const proof = await resolveCompletion();
      await native(() =>
        lifecycle.completeEmailChangeBarrier(
          {
            ...expected(input),
            proofReference: input.proofReference,
            proofDigest: proof.digest,
          },
          async () => (await resolveCompletion()).digest === proof.digest,
        ),
      );
    },
  };
}
