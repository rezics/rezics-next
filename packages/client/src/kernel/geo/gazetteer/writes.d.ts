import type { Pool } from 'pg';
import { type CommandAuthorization, type CommandOutcome, type CommandTransaction } from '../../command/command.ts';
import type { AccountActor } from '../../request/access.ts';
import { type PlaceAdoption, type PlaceGeometrySource, type PlaceProposal, type PlaceRetirement, type PlaceVersionRef } from './contract.ts';
import { type PlaceBoundaryCandidateRef, type PlaceBoundaryProposal, type PlaceGeometryValidator } from './boundary-contract.ts';
export type PlaceCommand = {
    actor: AccountActor;
    authorization: CommandAuthorization;
    idempotencyKey: string;
    digest: Uint8Array;
    deadline?: number;
    record?: (outcome: CommandOutcome<unknown>) => void;
};
export type PlaceSubject = {
    type: string;
    redirect: string | null;
};
export type PlaceWriteEvidence = {
    /** The native adapter checks current visibility and identity for this viewer. */
    inspectSubject(tx: CommandTransaction, subjectId: string): Promise<PlaceSubject | null>;
    isSourceCurrent(tx: CommandTransaction, source: PlaceGeometrySource): Promise<boolean>;
};
type CandidateReceipt = {
    subjectId: string;
    candidateId: string;
};
export declare function proposePlaceImport(pool: Pool, input: PlaceProposal, command: PlaceCommand, evidence: PlaceWriteEvidence): Promise<CandidateReceipt>;
export declare function proposePlaceBoundary(pool: Pool, input: PlaceBoundaryProposal, command: PlaceCommand, evidence: PlaceWriteEvidence, validateGeometry: PlaceGeometryValidator): Promise<PlaceBoundaryCandidateRef>;
export declare function adoptPlaceImport(pool: Pool, input: PlaceAdoption, command: PlaceCommand, evidence: PlaceWriteEvidence): Promise<PlaceVersionRef>;
export declare function retirePlace(pool: Pool, input: PlaceRetirement, command: PlaceCommand, evidence: PlaceWriteEvidence): Promise<{
    subjectId: string;
    retiredVersionId: string;
}>;
export {};
