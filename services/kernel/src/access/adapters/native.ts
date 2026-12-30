import type { Pool } from 'pg';
import type { CommandTransaction } from '../../command/command.ts';
import { cappedDeadlineFor } from '../../request/deadline.ts';
import { claimAvatarMedia, readAvatarSummaries } from '../../content/access-capabilities.ts';
import { applyRealmClaimApproval, lockRealmClaimApprovalSource } from '../../community/access-capabilities.ts';
import { accountAgentId, accountAgentsForSubjects } from '../../semantic/agents.ts';
import { readPublicSubject } from '../../semantic/public-subject-facts.ts';
import {
  readOriginalAccountAgentIdentity,
  verifyOriginalAccountAgentIdentity,
} from '../../semantic/account-agent-identity-recovery.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { activeIdentitySourceConsumerMaintenance } from '../../semantic/identity-source-consumer-maintenance.ts';
import { IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION } from '../../semantic/identity-source-consumer-custody.ts';
import { collectionKindInputWork } from '../../library/access-capabilities.ts';
import { createCollectionPolicyPorts } from './collection-policy.ts';
import { collectionKindPreparationNativeWork, observeAccountErasureSearch } from '../../search/access-capabilities.ts';
import type {
  AccessApplicationPorts,
  AccessIdentityReceipt,
  AccessPool,
  AccessQueryClient,
  AccessWorkDeclaration,
  IdentityRecoveryStorePort,
  IdentityRetentionPort,
  IdentitySemanticPort,
  KindAudienceLibraryPort,
  RealmCommandTransaction,
} from '../contract/index.ts';
import { EMPTY_ACCESS_WORK_DIMENSIONS } from '../contract/index.ts';

const SEARCH_ERASURE_OBSERVATION_BUDGET_MS = 60_000;

export type NativeAccessLibraryBindings = Readonly<{
  resolveCollectionKindRawNative: NonNullable<KindAudienceLibraryPort['resolveCollectionKindRawNative']>;
  historyOriginalLibraryDeclaration: () => unknown;
}>;

function asPool(pool: AccessPool): Pool {
  return pool as Pool;
}

function asClient(client: AccessQueryClient): Parameters<typeof claimAvatarMedia>[0] {
  return client as Parameters<typeof claimAvatarMedia>[0];
}

function declarationOf(value: unknown): AccessWorkDeclaration | null {
  const resolved = typeof value === 'function' ? (value as () => unknown)() : value;
  if (!resolved || typeof resolved !== 'object') return null;
  if (!('work' in resolved) || !('engineRequests' in resolved)) return null;
  return resolved as AccessWorkDeclaration;
}

/** Native Access ports. Composition roots bind these; applications never import this module. */
export function createNativeAccessPorts(
  acknowledgeErasure: (
    deps: { pool: Pool; verify(tx: CommandTransaction): Promise<void> },
    input: { accountId: string; participant: 'access'; outcome: 'erased' },
  ) => Promise<unknown>,
  library: NativeAccessLibraryBindings = {
    async resolveCollectionKindRawNative() {
      return { status: 'unavailable' as const, work: EMPTY_ACCESS_WORK_DIMENSIONS };
    },
    historyOriginalLibraryDeclaration: () => null,
  },
): AccessApplicationPorts {
  const identity: IdentitySemanticPort = {
    accountAgentId: (accountId) => accountAgentId(accountId),
    accountAgentsForSubjects(client, subjects) {
      return accountAgentsForSubjects(asClient(client) as Parameters<typeof accountAgentsForSubjects>[0], subjects);
    },
    async readOriginalAccountAgentIdentity(pool, input) {
      return readOriginalAccountAgentIdentity(asPool(pool), input);
    },
    async verifyOriginalAccountAgentIdentity(tx, selection, result) {
      return verifyOriginalAccountAgentIdentity(
        tx as Parameters<typeof verifyOriginalAccountAgentIdentity>[0],
        selection as Parameters<typeof verifyOriginalAccountAgentIdentity>[1],
        result as Parameters<typeof verifyOriginalAccountAgentIdentity>[2],
      );
    },
    withReadTransaction(pool, body) {
      return withReadTransaction(asPool(pool), (client) => body(client as AccessQueryClient));
    },
    activeIdentitySourceConsumerMaintenance(pool) {
      return activeIdentitySourceConsumerMaintenance(asPool(pool)) !== null;
    },
    async readPublicSubject(client, subjectId, unverifiedOwnerId) {
      return readPublicSubject(client as Parameters<typeof readPublicSubject>[0], subjectId, unverifiedOwnerId);
    },
  };
  const identityStore: IdentityRecoveryStorePort = {
    async readVerificationDecision(pool, receipt) {
      return identity.withReadTransaction(pool, async (tx) => {
        const row = (
          await tx.query<{ request_id: string }>(
            `SELECT request_id FROM access.agent_verification_request
         WHERE route=0 AND account_id=$1 AND decision_receipt_id=$2 AND relationship='self'`,
            [receipt.account, receipt.receipt],
          )
        ).rows[0];
        if (!row) return null;
        return {
          request_id: row.request_id,
          account_id: receipt.account,
          account_kind: 'actor',
          catalogue_subject_id: receipt.account,
          requested_by: receipt.account,
          transaction_id: receipt.receipt,
        };
      });
    },
    async recoverOriginalSource() {
      return;
    },
    async readReversal() {
      throw new Error('Native identity reversal requires the bound Access recovery writer');
    },
    async writeRecovery() {
      return;
    },
  };
  const identityRetention: IdentityRetentionPort = {
    async acceptTechnicalSource() {
      return false;
    },
    async verifyTechnicalSource() {
      return false;
    },
    async readAccountIdentityTechnicalSource() {
      return null;
    },
  };
  return {
    avatar: {
      claimAvatarMedia(client, mediaId, accountId) {
        return claimAvatarMedia(asClient(client), mediaId, accountId);
      },
      async readAvatarSummaries(client, ids) {
        return readAvatarSummaries(asClient(client), ids);
      },
    },
    realm: {
      lockClaimApprovalSource(tx, input) {
        return lockRealmClaimApprovalSource(tx as Parameters<typeof lockRealmClaimApprovalSource>[0], input);
      },
      applyClaimApproval(tx, source) {
        return applyRealmClaimApproval(
          tx as Parameters<typeof applyRealmClaimApproval>[0],
          source as Parameters<typeof applyRealmClaimApproval>[1],
        );
      },
    },
    identity,
    identityStore,
    identityRetention,
    kindAudience: {
      collectionKindPreparationNativeWork(input) {
        return collectionKindPreparationNativeWork(input as Parameters<typeof collectionKindPreparationNativeWork>[0]);
      },
      collectionKindInputWork() {
        return collectionKindInputWork();
      },
      async resolveCollectionKindRawInput() {
        return { status: 'unavailable' as const, work: EMPTY_ACCESS_WORK_DIMENSIONS };
      },
      resolveCollectionKindRawNative(tx, locator, originId, native) {
        return library.resolveCollectionKindRawNative(tx, locator, originId, native);
      },
    },
    originalWork: {
      async readHistoryOriginalSourceDeclaration() {
        return declarationOf(IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION);
      },
      async readHistoryOriginalLibraryDeclaration() {
        return declarationOf(library.historyOriginalLibraryDeclaration());
      },
    },
    searchErasure: {
      async observeAccountErasureSearch(pool, input) {
        const deadline = cappedDeadlineFor(SEARCH_ERASURE_OBSERVATION_BUDGET_MS);
        const observation = await observeAccountErasureSearch(asPool(pool), input as never, deadline);
        return { observed: !('gap' in observation) };
      },
    },
    nativeErasure: {
      async acknowledgeCompletion(pool, accountId) {
        const { verifyNativeErasureCompletion } = await import('../erasure-native.ts');
        return acknowledgeErasure(
          { pool: asPool(pool), verify: (tx) => verifyNativeErasureCompletion(tx, accountId) },
          { accountId, participant: 'access', outcome: 'erased' },
        );
      },
    },
    collectionPolicy: createCollectionPolicyPorts(),
    clock: () => new Date(),
  };
}

export type { AccessIdentityReceipt, RealmCommandTransaction };
