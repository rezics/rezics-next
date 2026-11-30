/** Private Auth/Access cutover. Addresses, mailbox proofs and delivery stay in Auth. */
export type EmailChangeBarrierRequest = Readonly<{
  accountId: string;
  previousEpoch: number;
  operationKey: string;
  proofReference: string;
}>;

export type EmailChangeBarrierReceipt = Readonly<{
  accountId: string;
  receiptId: string;
  minimumAuthnEpoch: number;
}>;

export type EmailChangeCompletionRequest = EmailChangeBarrierRequest & EmailChangeBarrierReceipt;

/** Exact native Security principal admitted with the immutable applying claim. */
export type EmailChangePrincipal = Readonly<{
  accountId: string;
  clientId: string;
  scopes: readonly string[];
  requestedBy: null;
  authnEpoch: number;
}>;

export type EmailChangeBarrierProof = EmailChangeBarrierRequest &
  Readonly<{
    purpose: 'email-change';
    principal: EmailChangePrincipal;
    digest: string;
    /** Original admission expiry. Exact committed continuation never renews it. */
    expiresAt: string;
  }>;

export type EmailChangeCompletionProof = EmailChangeCompletionRequest &
  Readonly<{
    purpose: 'email-change-completion';
    digest: string;
  }>;

/** Resolve only actual committed Auth claims/CAS results, never structural HTTP evidence.
 * Barrier verification may resolve the original expired applying claim so Access can
 * recover an already committed receipt. Only Access decides whether it can execute
 * for the first time. Completion requires the exact applied address generation,
 * revoked sessions and original claim, and remains resolvable after mailbox expiry.
 */
export interface EmailChangeProofPort {
  verifyBarrier(input: EmailChangeBarrierRequest): Promise<EmailChangeBarrierProof | null>;
  verifyCompletion(input: EmailChangeCompletionRequest): Promise<EmailChangeCompletionProof | null>;
}

/** Trusted native host only. These ports grant neither mailbox proof nor public mutation authority. */
export interface EmailChangeAccessPorts {
  authorizeEmailChange(input: EmailChangeBarrierRequest): Promise<EmailChangeBarrierReceipt>;
  confirmEmailChange(input: EmailChangeCompletionRequest): Promise<boolean>;
  completeEmailChange(input: EmailChangeCompletionRequest): Promise<void>;
}
