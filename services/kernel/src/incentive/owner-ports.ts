import type { Pool, PoolClient } from 'pg';
import { findFirstPostXpGrant, grantFirstPostXp } from '../progression/track.ts';
import type { FirstPostBindingPorts } from './first-post-binding.ts';
import {
  firstPostSourceTime,
  lockFirstPostIssuance,
  type FirstPostActionInput,
  type FirstPostActionResult,
} from './first-post.ts';

export interface FirstPostRewardOwner {
  issue(input: FirstPostActionInput): Promise<FirstPostActionResult>;
  reconcile(input: FirstPostActionInput): Promise<FirstPostActionResult | null>;
}

interface FirstPostOwnerBindings {
  readApprovedOpening: FirstPostBindingPorts['readApprovedOpening'];
  authorizeRecipient: FirstPostBindingPorts['admit'];
  lockAdmission?: NonNullable<FirstPostBindingPorts['lockAdmission']>;
  /** Preserve current account/trial authority on the XP write connection until commit. */
  lockXpRecipient(client: PoolClient, input: FirstPostActionInput): Promise<boolean>;
  achievement: FirstPostRewardOwner;
  testCredit: FirstPostRewardOwner;
}

export class FirstPostIssuancePaused extends Error {
  constructor() {
    super('Current authority is required to issue the missing first-post reward');
    this.name = 'FirstPostIssuancePaused';
  }
}

/** Exact reconciliation is allowed for trusted work even when the source can no longer authorize issuance. */
export function bindFirstPostRewardOwners(pool: Pool, bindings: FirstPostOwnerBindings): FirstPostBindingPorts {
  function settle(owner: FirstPostRewardOwner) {
    return async (input: FirstPostActionInput): Promise<FirstPostActionResult> => {
      const committed = await owner.reconcile(input);
      if (committed !== null) return committed;
      if (!(await bindings.authorizeRecipient(input))) throw new FirstPostIssuancePaused();
      const current = await bindings.readApprovedOpening(input.original);
      if (current === null) throw new FirstPostIssuancePaused();
      if (
        current.accountId !== input.accountId ||
        current.sourceEventId !== input.sourceEventId ||
        current.postId !== input.postId ||
        firstPostSourceTime(current.occurredAt) !== input.occurredAt
      ) {
        throw new Error('Incentive publication witness changed');
      }
      return owner.issue(input);
    };
  }

  return {
    admit: bindings.authorizeRecipient,
    ...(bindings.lockAdmission ? { lockAdmission: bindings.lockAdmission } : {}),
    readApprovedOpening: bindings.readApprovedOpening,
    xp: settle({
      async reconcile(input) {
        const receipt = await findFirstPostXpGrant(pool, input);
        return receipt && { status: 'succeeded', ownerReceiptId: receipt.entryId };
      },
      async issue(input) {
        const receipt = await grantFirstPostXp(pool, input, async (client) => {
          if (
            !(await bindings.lockXpRecipient(client, input)) ||
            !(await lockFirstPostIssuance(client, input.accountId))
          )
            throw new FirstPostIssuancePaused();
        });
        return { status: 'succeeded', ownerReceiptId: receipt.entryId };
      },
    }),
    achievement: settle(bindings.achievement),
    test_credit: settle(bindings.testCredit),
  };
}
