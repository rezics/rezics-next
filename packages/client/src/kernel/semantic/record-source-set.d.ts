import type { Pool } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
import type { FactRow } from './item.ts';
import type { InitialLabelOutcome } from './subject-page-publication-store.ts';
import { type RecordHistorySourceReference } from '../history/contract/index.ts';
declare const semanticSourceSet: unique symbol;
export type SemanticRecordSourceSet = Readonly<{
    [semanticSourceSet]: true;
}>;
export type SemanticRecordSourceSetLocator = Readonly<{
    partition: number;
    transactionId: string;
    revision: number;
}>;
export type SemanticRecordSourceSetSnapshot = Readonly<{
    locator: SemanticRecordSourceSetLocator;
    digest: string;
    members: number;
}>;
type Terms = Readonly<{
    subjectId: string;
    originalRevision: number | null;
    currentRevision: number;
    field: 'labels' | 'descriptions' | 'aliases';
    language: string;
}>;
type Dependencies = Readonly<{
    pool: Pool;
}>;
type TermReference = Readonly<{
    kind: 'terms';
    subjectId: string;
    revision: number;
    field: 'labels' | 'descriptions' | 'aliases';
    language: string;
}>;
/** One issuer per original command attempt, before Content/work/history serialization. */
export declare function beginSemanticRecordSourceSet(tx: CommandTransaction, allocate?: (locator: {
    partition: number;
    transaction: string;
}) => Promise<{
    revision: number;
} | undefined>): Promise<SemanticRecordSourceSet>;
export declare function appendSemanticRecordSourceSet(tx: CommandTransaction, set: SemanticRecordSourceSet, input: Readonly<{
    sources: readonly RecordHistorySourceReference[];
    terms: readonly Terms[];
}>): Promise<void>;
/** Owner-local write for an ordinary authored Subject whose sole fact is its initial label. */
export declare function writeInitialSubjectLabelBody(tx: CommandTransaction, set: SemanticRecordSourceSet, input: {
    subject: string;
    route: number;
    language: string;
    slot: string;
    sequence: number;
    body: string;
    digest: string;
}): Promise<{
    outcome: InitialLabelOutcome | undefined;
    time: {
        effectiveAt: string;
        evidence: 'known';
    };
}>;
/**
 * The initial Book has written every Fact and its original Source members. The
 * Page still needs its live inputs and the command still owes scoped History.
 */
export declare function closeInitialBookFacts(tx: CommandTransaction, set: SemanticRecordSourceSet, subject: string, targets: readonly string[], candidates: string[]): Promise<{
    sealed: string | null;
    generation: string;
    readiness: "cold" | "repairing" | "ready";
    change_position: string;
    completed_position: string;
    public_effective_at: string | null;
    evidence: "known" | "missing";
    witnesses: import("reylo").Json;
    direct: boolean;
}>;
export declare function sealSemanticRecordSourceSet(tx: CommandTransaction, set: SemanticRecordSourceSet, options?: Readonly<{
    verifyInScopedHistory: boolean;
}>): Promise<void>;
/** A building locator is transaction-local data. Only sealed native rows are externally readable. */
export declare function semanticRecordSourceSetLocator(tx: CommandTransaction, set: SemanticRecordSourceSet): SemanticRecordSourceSetLocator;
/** The scoped History write must verify the seal on the native connection. */
export declare function requiresScopedSourceSetSeal(tx: CommandTransaction, set: SemanticRecordSourceSet): boolean;
export declare function readSemanticRecordSourceSet(deps: Dependencies, locator: SemanticRecordSourceSetLocator, context: Readonly<{
    deadline: number;
}>): Promise<SemanticRecordSourceSetSnapshot | null>;
/** Same-home verification uses the actual live native transaction; never check out history's pool here. */
export declare function verifySemanticRecordSourceSet(tx: CommandTransaction, locator: SemanticRecordSourceSetLocator, digest: string): Promise<boolean>;
export declare function pageSemanticRecordSourceSets(deps: Dependencies, reference: RecordHistorySourceReference | TermReference, options: Readonly<{
    frontier: string | null;
    limit: number;
    deadline: number;
}>): Promise<Readonly<{
    state: 'progress' | 'complete';
    sets: readonly SemanticRecordSourceSetSnapshot[];
    frontier: string | null;
    examined: number;
}>>;
/** Native writers share their outer command's one set; low-level fixture reads do not mint authority. */
export declare function currentSemanticRecordSourceSet(tx: CommandTransaction): SemanticRecordSourceSet | undefined;
/** Called immediately after an actual Content append returns its immutable document id. */
export declare function recordSemanticDocumentSource(tx: CommandTransaction, source: Extract<RecordHistorySourceReference, {
    kind: 'contribution';
}>): Promise<void>;
/** Enroll exact native snapshots, including original document provenance, without copying bodies into metadata. */
export declare function collectSemanticRecordFacts(tx: CommandTransaction, subject: string, facts: readonly FactRow[], revision?: number): Promise<void>;
/** Point resolution of the original immutable candidate, including virtual compact candidates. */
export declare function collectSemanticCandidateSource(tx: CommandTransaction, subject: string, id: string): Promise<void>;
export {};
