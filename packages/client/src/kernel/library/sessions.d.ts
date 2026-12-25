import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { type CommandTransaction } from '../command/command.ts';
import type { Access, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { ProgressMeasurePresentation, ProgressPresentation, ProgressSession } from './progress-model.ts';
import * as store from './progress-store.ts';
import type { LibraryProfilePin } from './profile.ts';
import { type HostedProgressSource } from './contract/hosted-reading.ts';
type Dependencies = {
    pool: Pool;
    access: Access;
    tokens: KeyRing;
    clock?: KernelClock;
};
type Page = {
    limit?: number;
    cursor?: string;
    origin?: string;
    language?: string;
};
export type ProgressSessionJournalAdmission = {
    identity: unknown;
    prepare?: () => Promise<void>;
    assert: (tx: CommandTransaction) => Promise<void>;
};
export type ExpectedProgressIdentity = {
    subjectId: string;
    requestedSubjectId?: string | null;
    acceptingType: string;
    identityEpoch: string;
    component?: {
        partition: number;
        epoch: number;
        position: string;
    };
};
type ExpectedProgressBinding = ExpectedProgressIdentity & {
    profilePin: Extract<LibraryProfilePin, {
        provenance: 'profile';
    }>;
};
type ArchiveSessionStart = {
    sourceTimes: {
        startedAt: string;
        lastChangedAt: string;
    };
    version: ExpectedProgressIdentity | null;
};
export declare class ProgressInvalidError extends Error {
    readonly field: string;
    constructor(field: string);
}
export declare class ProgressConflictError extends Error {
    constructor();
}
/** Private progress commands and snapshot/keyset reads on the owning account's partition. */
export declare function createSessionCommands(config: Dependencies): {
    startSession: (actor: Actor, input: unknown, requestKey: string, expected?: ExpectedProgressBinding, archive?: ArchiveSessionStart) => Promise<import("../command/command.ts").CommandOutcome<ProgressSession>>;
    recordProgress: (actor: Actor, sessionId: string, input: unknown, requestKey: string, expected?: ExpectedProgressBinding, archive?: {
        lastChangedAt: string;
    }) => Promise<import("../command/command.ts").CommandOutcome<ProgressSession>>;
    completeSession: (actor: Actor, sessionId: string, input: unknown, requestKey: string, expected?: ExpectedProgressBinding, archive?: {
        lastChangedAt: string;
        completedAt: string;
    }) => Promise<import("../command/command.ts").CommandOutcome<ProgressSession>>;
    abandonSession: (actor: Actor, sessionId: string, input: unknown, requestKey: string, expected?: ExpectedProgressBinding, archive?: {
        lastChangedAt: string;
    }) => Promise<import("../command/command.ts").CommandOutcome<ProgressSession>>;
    reopenSession: (actor: Actor, sessionId: string, input: unknown, requestKey: string) => Promise<import("../command/command.ts").CommandOutcome<ProgressSession>>;
    retireSession: (actor: Actor, sessionId: string, input: unknown, requestKey: string) => Promise<import("../command/command.ts").CommandOutcome<ProgressSession>>;
    readSession: (actor: Actor, sessionId: string) => Promise<ProgressSession>;
    inspectSession: (actor: Actor, sessionId: string) => Promise<{
        session: ProgressSession;
        pin: LibraryProfilePin | null;
        hostedSource?: HostedProgressSource;
    }>;
    readSessionJournal: (actor: Actor, sessionId: string) => Promise<Readonly<{
        sessionId: string;
        revision: number;
        startDate: import("@rezics/progress").ProgressSessionJournalDate | null;
        finishDate: import("@rezics/progress").ProgressSessionJournalDate | null;
        reflection: string | null;
        assessment: import("@rezics/progress").ProgressSessionJournalAssessment;
    }>>;
    patchSessionJournal: (actor: Actor, sessionId: string, input: unknown, requestKey: string, admission?: ProgressSessionJournalAdmission) => Promise<import("../command/command.ts").CommandOutcome<{
        sessionId: string;
        revision: number;
        changed: boolean;
    }>>;
    readPresentedSession: <T>(actor: Actor, sessionId: string, render: (session: ProgressSession, presentation: ProgressPresentation, disclosure: {
        subject: boolean;
        versionSubject: boolean;
    }, measurePresentations: readonly ProgressMeasurePresentation[], hostedSource: HostedProgressSource | undefined) => Promise<T>, { includeHostedSource, languages, }?: {
        includeHostedSource?: boolean;
        languages?: readonly string[];
    }) => Promise<T>;
    listSessions: (actor: Actor, subjectId: string, options?: Page) => Promise<{
        sessions: ProgressSession[];
        next: string | null;
    }>;
    listOwnerSessions: (actor: Actor, filter: store.ProgressDiscoveryFilter, options?: Page) => Promise<{
        sessions: store.ProgressDiscoveryFact[];
        generation: string;
        partitionEpoch: number | null;
        next: string | null;
    }>;
    verifyOwnerDiscoveryCurrent: (actor: Actor, generation: string, partitionEpoch: number | null) => Promise<void>;
    listUnits: (actor: Actor, sessionId: string, options?: Page) => Promise<{
        units: import("./progress-model.ts").ProgressUnitRecord[];
        next: string | null;
    }>;
    listChanges: (actor: Actor, sessionId: string, options?: Page) => Promise<{
        changes: import("./progress-model.ts").ProgressChange[];
        next: string | null;
    }>;
};
export {};
