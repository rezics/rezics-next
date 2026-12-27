/** A reference selects authority already held by the authenticated contributor.
 * It is never a bearer credential. */
export type PublishingAs = { accountId: string; grantId: string };
export type PublishingAction = 'thread:create' | 'post:create';
export type PublishingRecipient =
  | { kind: 'account'; id: string }
  | { kind: 'organization'; id: string; role: 'owner' | 'member' };

export type PublishingGrantInput = {
  recipient: PublishingRecipient;
  placeId: string;
  threadId?: string;
  actions: PublishingAction[];
  expiresAt: string;
  /** Optional one-time proof exchanged privately with an automated account. */
  pairing?: string;
  /** Required for an automated recipient, matching the operator reviewed at issue. */
  expectedOperatorId?: string;
};

export type PublishingGrant = Omit<PublishingGrantInput, 'pairing' | 'expectedOperatorId'> &
  PublishingAs & {
    createdAt: string;
    status: 'active' | 'pending' | 'expired' | 'revoked';
  };
