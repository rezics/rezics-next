import type { EconomyFailure } from '../contract.ts';
import type { ObservedOutcome, PredictionSide, ResolutionOutcome, ResolutionReason } from './resolution.ts';
export declare const PREDICTION_EVIDENCE_LIMIT = 32;
export type PredictionTerms = Readonly<{
    marketId: string;
    question: string;
    resolutionRule: string;
    sourceUrl: string;
    closeZone: string;
    closesAt: string;
    challengeSeconds: number;
    collateralCap: string;
}>;
export type PredictionObservation = Readonly<{
    observationId: string;
    sourceReference: string;
    sourceSha256: string;
    observedOutcome: ObservedOutcome;
}>;
export type PredictionResolution = Readonly<{
    id: string;
    outcome: ResolutionOutcome;
    reason: ResolutionReason;
    resolvedAt: string;
}>;
export type PredictionPosition = Readonly<{
    side: PredictionSide;
    stake: string;
    allocationTransactionId: string;
    result: null | Readonly<{
        receiptId: string;
        returnedUnits: string;
        paidUnits: string;
        terminalTransactionId: string;
        payoutTransactionId: string | null;
    }>;
}>;
export type PredictionOrderTerms = Readonly<{
    side: PredictionSide;
    stake: string;
    expectedOpposingStake: string;
}>;
export type PredictionOrder = PredictionOrderTerms & Readonly<{
    status: 'waiting' | 'matched' | 'expired';
}>;
export type PredictionMarketView = PredictionTerms & Readonly<{
    assetId: string;
    challengeEndsAt: string;
    state: 'open' | 'closed' | 'challenge' | 'resolved';
    observations: readonly (PredictionObservation & Readonly<{
        observedAt: string;
    }>)[];
    resolution: PredictionResolution | null;
    position: PredictionPosition | null;
    acceptingOrders: boolean;
    order: PredictionOrder | null;
    offer: PredictionOrderTerms | null;
}>;
export type PredictionFailure = EconomyFailure | 'market_missing' | 'source_denied' | 'recipient_denied' | 'market_closed' | 'challenge_inactive' | 'challenge_pending' | 'evidence_limit' | 'resolution_pending' | 'position_missing';
export type PredictionResult<T> = Readonly<{
    kind: 'ok';
    value: T;
}> | Readonly<{
    kind: PredictionFailure;
}>;
export interface PredictionParticipantPort {
    readFor(input: Readonly<{
        marketId: string;
        accountId: string;
        deadline?: number;
    }>): Promise<PredictionResult<PredictionMarketView>>;
    submit(input: PredictionOrderTerms & Readonly<{
        marketId: string;
        accountId: string;
        deadline?: number;
    }>): Promise<PredictionResult<PredictionOrder>>;
}
