import type { CloudEvent } from '../events/log.ts';
import type { AchievementEvidence, AchievementEvidenceResult } from './contract.ts';
export declare const achievementPostPublished = "com.rezics.content.post.published.v1";
type EvidenceKey = Readonly<Pick<AchievementEvidence, 'accountId' | 'source' | 'sourceId'>>;
export type AchievementPostPublicationLocator = Readonly<{
    partition: number;
    epoch: number;
    position: string;
    eventId: string;
}>;
export type AchievementPostPublication = Readonly<{
    accountId: string;
    sourceEventId: string;
    postId: string;
    occurredAt: string;
    documentKind: 'opening' | 'reply';
}>;
export type AchievementFirstPostClaim = {
    kind: 'outside-policy';
} | {
    kind: 'unclaimed';
} | {
    kind: 'claimed';
    sourceEventId: string;
};
export type AchievementFirstPostClaimInput = Readonly<Pick<AchievementPostPublication, 'accountId' | 'occurredAt'>>;
export type AchievementPostObservationPorts = {
    readPublicPostPublication(locator: AchievementPostPublicationLocator): Promise<AchievementPostPublication | null>;
    readFirstPostClaim(input: AchievementFirstPostClaimInput): Promise<AchievementFirstPostClaim>;
    findEvidence(key: EvidenceKey): Promise<AchievementEvidenceResult | null>;
    recordEvidence(evidence: AchievementEvidence): Promise<AchievementEvidenceResult>;
};
export type AchievementPostObservationResult = {
    kind: 'ignored';
} | {
    kind: 'delegated';
} | {
    kind: 'replayed';
    result: AchievementEvidenceResult;
} | {
    kind: 'recorded';
    result: AchievementEvidenceResult;
};
export declare class AchievementPostObservationPending extends Error {
    constructor();
}
export declare function achievementPostSource(event: CloudEvent): {
    locator: Readonly<{
        partition: number;
        epoch: number;
        position: string;
        eventId: string;
    }>;
    key: Readonly<{
        accountId: string;
        source: 'approved-post';
        sourceId: string;
    }>;
    occurredAt: string;
} | null;
/** First-post Incentive settles its own claim. Achievement records the other public publications. */
export declare function createAchievementPostObservation(ports: AchievementPostObservationPorts): {
    run(event: CloudEvent): Promise<AchievementPostObservationResult>;
    /** Durable work carries a retained locator. The current Content witness supplies the author and post. */
    runPublication(locator: AchievementPostPublicationLocator): Promise<AchievementPostObservationResult>;
};
export {};
