import type { Pool, PoolClient } from 'pg';
import type { AccessClient } from '../request/access.ts';
declare const track = "contribution";
declare const version = 1;
export type ContributionProgress = Readonly<{
    track: typeof track;
    version: typeof version;
    totalXp: number;
    level: 1 | 2;
    levelStartXp: number;
    nextLevelXp: number | null;
}>;
export type CorrectionReason = 'source_withdrawn' | 'eligibility_corrected';
export type ContributionXpActivity = Readonly<{
    recordedAt: string;
} & ({
    kind: 'first_post';
    xpDelta: 100;
} | {
    kind: 'correction';
    xpDelta: -100;
    reason: CorrectionReason;
})>;
export type XpEntryReceipt = Readonly<{
    entryId: string;
}>;
export type ContributionTrack = Readonly<{
    progress: ContributionProgress;
    activity: readonly ContributionXpActivity[];
}>;
type ActionIdentity = Readonly<{
    accountId: string;
    actionId: string;
}>;
type GrantInput = ActionIdentity & Readonly<{
    sourceEventId: string;
}>;
type CorrectionInput = ActionIdentity & Readonly<{
    grantEntryId: string;
    reason: CorrectionReason;
}>;
export declare class ProgressionConflictError extends Error {
    constructor();
}
/** Recover a historical exact grant for internal reconciliation. */
export declare function findFirstPostXpGrant(pool: Pool, input: GrantInput): Promise<XpEntryReceipt | null>;
/** Trusted owner port for a previously admitted first-post action. */
export declare function grantFirstPostXp(pool: Pool, input: GrantInput, guard?: (client: PoolClient) => Promise<void>): Promise<XpEntryReceipt>;
/** Append the sole compensation on the owning write transaction and preserve its history. */
export declare function applyContributionXpCorrection(client: AccessClient, input: CorrectionInput): Promise<XpEntryReceipt>;
/** Trusted correction port for callers already responsible for the account fence. */
export declare function correctContributionXp(pool: Pool, input: CorrectionInput): Promise<XpEntryReceipt>;
/** The composition must admit the current recipient before reaching this private owner read. */
export declare function readContributionProgress(pool: Pool, accountId: string): Promise<ContributionProgress>;
/** Read progress and its explanation in one snapshot, without foreign source identifiers. */
export declare function readContributionTrack(pool: Pool, accountId: string): Promise<ContributionTrack>;
export {};
