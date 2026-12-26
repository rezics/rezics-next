import type { Actor } from '../request/access.ts';
import { type AuthoritativeTime, type CommandAuthorization, type CommandTransaction } from '../command/command.ts';
import { type ContentCommandDependencies } from './commands.ts';
import { type HostedPublicationPointReads } from './hosted-publication-point.ts';
import type { HostedPublicationPointInput } from './hosted-publication-point-selection.ts';
import { type HostedCommandContext, type HostedCreateInput, type HostedDependencies, type HostedDraftPointInsertInput, type HostedDraftPointRemoveInput, type HostedReviseInput, type HostedPublishInput, type HostedRootAppendInput } from './hosted-chapters-model.ts';
import { type HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
export type HostedCommandDependencies = HostedDependencies & ContentCommandDependencies;
/** Create an empty outline in the same command as the author's opening manuscript. */
export declare function initializeManuscriptCatalogue(tx: CommandTransaction, catalogueId: string, revisionId: string, transactionId: string, time: AuthoritativeTime): Promise<void>;
export declare function createHostedCatalogue(deps: HostedCommandDependencies, actor: Actor, input: HostedCreateInput, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
export declare function reviseHostedCatalogue(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, input: HostedReviseInput, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
export declare function publishHostedCatalogue(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, input: HostedPublishInput, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
/** Appends one root chapter to an exact draft head. Shares native edit authority,
 * deadlines, receipt replay, transaction retries and final container checks. */
export declare function appendHostedRootChapter(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, input: HostedRootAppendInput, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
/** Insert one occurrence at a parent/before anchor on the expected versioned draft. */
export declare function insertHostedDraftPoint(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, input: HostedDraftPointInsertInput, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
/** Remove one occurrence and its stored subtree from the expected versioned draft. */
export declare function removeHostedDraftPoint(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, input: HostedDraftPointRemoveInput, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
/** Build the native admission and receipt binding for a point operation. The
 * storage owner supplies reads pinned to the request's expected Book versions;
 * the returned preparation is consumed by its transaction writer. */
export declare function prepareHostedPublicationPointCommand(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, operation: HostedPublicationPointInput, reads: HostedPublicationPointReads, context: HostedCommandContext): Promise<{
    catalogueId: string;
    namespaceId: string;
    threadId: string | null;
    partition: number;
    receipt: {
        kind: string;
        key: string;
        digest: Uint8Array<ArrayBufferLike>;
    };
    receiptAuthorization: CommandAuthorization;
    authorization: CommandAuthorization;
    prepared(time: AuthoritativeTime): Readonly<{
        selection: import("./hosted-publication-point-selection.ts").HostedPointSelection;
        gamebookEntryId: string | null;
        disclosureEligibility: import("./hosted-publication-point-eligibility.ts").HostedPointDisclosureEligibility;
        languageRows: readonly HostedLanguageSnapshotRow[] | null;
        final(client: import("../request/access.ts").AccessClient): Promise<void>;
    }>;
}>;
/** Publish one selected draft point after current admission and receipt preflight.
 * The exact selection is read only after a missing receipt, then all index and
 * pointer changes commit on the ordinary Content command transaction. */
export declare function publishHostedPublicationPoint(deps: HostedCommandDependencies, actor: Actor, catalogueId: string, operation: HostedPublicationPointInput, reads: HostedPublicationPointReads, context: HostedCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    catalogueId: string;
    revisionId: string;
}>>>;
