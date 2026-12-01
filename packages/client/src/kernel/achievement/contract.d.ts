import type { PoolClient } from 'pg';
export type AchievementAuthorization = (client: PoolClient) => Promise<void>;
export declare const ACHIEVEMENT_SOURCES: readonly ['approved-post', 'adopted-catalogue-correction'];
export type AchievementSource = (typeof ACHIEVEMENT_SOURCES)[number];
export declare const MAX_ACTIVE_ACHIEVEMENTS = 32;
export declare const MAX_ACHIEVEMENT_REQUIREMENT = 100;
export declare const ACHIEVEMENT_PAGE_SIZE = 25;
export type AchievementEvidence = {
    source: AchievementSource;
    sourceId: string;
    accountId: string;
    eventId: string;
    occurredAt: string;
    profileSafe: boolean;
    contentPublication?: Readonly<{
        epoch: number;
        position: string;
    }>;
};
export type AchievementUnlock = {
    key: string;
    version: number;
};
export type AchievementActiveWindow = Readonly<{
    startsOn: string;
    endsOn: string;
}>;
export type AchievementEvidenceResult = {
    receipt: Pick<AchievementEvidence, 'accountId' | 'source' | 'sourceId' | 'eventId'> | null;
    unlocks: readonly AchievementUnlock[];
};
export type AchievementDefinition = AchievementUnlock & {
    title: string;
    description: string;
    hidden: boolean;
    profileEligible: boolean;
    inboxEligible: boolean;
    approvedPosts: number;
    adoptedCorrections: number;
    activeWindow?: AchievementActiveWindow;
};
export type AchievementDefinitionState = 'draft' | 'published' | 'retired';
export type AchievementRequirement = {
    source: AchievementSource;
    count: number;
    required: number;
};
export declare function requiredContributions(definition: AchievementDefinition, source: AchievementSource): number;
export declare function validAchievementActiveWindow({ startsOn, endsOn }: AchievementActiveWindow): boolean;
export declare class AchievementConflict extends Error {
}
export declare class InvalidAchievementActiveWindow extends Error {
}
export declare class AchievementNotFound extends Error {
}
