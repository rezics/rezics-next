import type { Pool, PoolClient } from 'pg';
import type { AccessClient } from '../request/access.ts';
declare const actionKinds: readonly ['xp', 'achievement', 'test_credit'];
type ActionKind = (typeof actionKinds)[number];
declare const policyVersion = 1;
export interface FirstPostSource {
    accountId: string;
    sourceEventId: string;
    postId: string;
    occurredAt: string;
}
export interface OpeningPublicationLocator {
    partition: number;
    epoch: number;
    position: string;
    eventId: string;
}
interface RetainedFirstPostSource extends FirstPostSource {
    original: OpeningPublicationLocator;
}
export type FirstPostActionResult = {
    status: 'succeeded';
    ownerReceiptId: string;
} | {
    status: 'refused';
    reason: 'not_eligible';
    ownerReceiptId?: string;
};
export interface FirstPostActionInput extends RetainedFirstPostSource {
    actionId: string;
}
type FirstPostAction = (input: FirstPostActionInput) => Promise<FirstPostActionResult>;
export interface FirstPostPorts extends Record<ActionKind, FirstPostAction> {
    /** The supplied source has already been authenticated by its producer. */
    admit(source: FirstPostSource): Promise<boolean>;
    /** Hold current admission against the recipient claim on this same connection. */
    lockAdmission?(client: PoolClient, source: FirstPostSource): Promise<boolean>;
}
export interface FirstPostActionReceipt {
    actionId: string;
    result: FirstPostActionResult | null;
}
export interface FirstPostReceipt extends RetainedFirstPostSource {
    policyVersion: typeof policyVersion;
    actions: Record<ActionKind, FirstPostActionReceipt>;
}
type Admission = {
    state: 'admitted' | 'already_admitted' | 'not_admitted';
};
export declare function firstPostSourceTime(value: string): string;
export declare function readFirstPostReceipt(pool: Pool, accountId: string, deadline?: number): Promise<FirstPostReceipt | null>;
/** Read the original claim identity without disclosing action or owner receipts. */
export declare function readFirstPostClaimEventId(client: AccessClient, accountId: string): Promise<string | null>;
/** Select a takedown only for the configured recipient's existing source claim. */
export declare function firstPostClaimMatches(client: AccessClient, accountId: string, postId: string): Promise<boolean>;
/** A new owner write holds this claim open on its own transaction until commit. */
export declare function lockFirstPostIssuance(client: AccessClient, accountId: string): Promise<boolean>;
/** A producer-attested withdrawal stops new issuance and survives lost acknowledgement. */
export declare function retainFirstPostWithdrawal(client: AccessClient, accountId: string, original: OpeningPublicationLocator, withdrawalEventId: string): Promise<boolean>;
export declare function createFirstPostIncentive(pool: Pool, ports: FirstPostPorts): {
    admit: (input: RetainedFirstPostSource) => Promise<Admission>;
    settle: (accountId: string) => Promise<void>;
    read: (accountId: string) => Promise<FirstPostReceipt | null>;
    admittedAccount: (original: OpeningPublicationLocator) => Promise<string | null>;
};
export {};
