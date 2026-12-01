import type { Pool } from 'pg';
import { type AchievementActiveWindow, type AchievementAuthorization, type AchievementRequirement, type AchievementSource } from './contract.ts';
import type { AchievementPostPublication, AchievementPostPublicationLocator } from './post-observation.ts';
export type AchievementBadge = {
    key: string;
    title: string;
    description: string;
    earnedAt: string;
};
type AchievementNoticeTarget = {
    key: string;
    version: number;
    proofId: string;
};
export type AchievementNotice = AchievementBadge & AchievementNoticeTarget & {
    id: string;
};
type AchievementEvidenceReference = {
    source: AchievementSource;
    reference: string;
    occurredAt: string;
};
export type AchievementProfilePublicationReader = (locator: AchievementPostPublicationLocator, context: Readonly<{
    deadline: number;
}>) => Promise<AchievementPostPublication | null>;
type AchievementProfileReadOptions = Readonly<{
    deadline: number;
    readProfilePublication?: AchievementProfilePublicationReader | undefined;
}>;
export type AchievementMemberRow = Omit<AchievementBadge, 'earnedAt'> & {
    version: number;
    hidden: boolean;
    activeWindow?: AchievementActiveWindow;
    requirements: AchievementRequirement[];
    canShowProfile: boolean;
    canShowInbox: boolean;
    profile: boolean;
    inbox: boolean;
} & ({
    state: 'in-progress';
} | {
    state: 'earned' | 'revoked';
    earnedAt: string;
    evidence: AchievementEvidenceReference[];
    corrections: {
        status: 'revoked' | 'restored';
        reason: string;
        occurredAt: string;
    }[];
});
export declare function readMemberAchievements(pool: Pool, accountId: string, after?: string, deadline?: number): Promise<{
    rows: AchievementMemberRow[];
    next: string | null;
}>;
export declare function readAchievementProfile(pool: Pool, accountId: string, options?: AchievementProfileReadOptions): Promise<AchievementBadge[]>;
export declare function readAchievementNotices(pool: Pool, accountId: string): Promise<AchievementNotice[]>;
export declare function readAchievementNoticeProof(pool: Pool, accountId: string, { key, version, proofId }: AchievementNoticeTarget, deadline?: number): Promise<{
    key: string;
    version: number;
    title: string;
    description: string;
    earnedAt: string;
    evidence: AchievementEvidenceReference[];
} | null>;
/** Exact self-read for callers that already checked current private trial admission. */
export declare function readAchievementAward(pool: Pool, accountId: string, key: string): Promise<{
    key: string;
    version: number;
    earnedAt: string;
    state: "earned" | "revoked";
} | null>;
export declare function setAchievementVisibility(pool: Pool, accountId: string, input: {
    key: string;
    profile: boolean;
    inbox: boolean;
}, authorize?: AchievementAuthorization, deadline?: number, node?: string): Promise<void>;
export {};
