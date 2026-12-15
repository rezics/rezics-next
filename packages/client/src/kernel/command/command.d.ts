import { type CommandPrincipal } from './key.ts';
export declare const DEFAULT_REQUEST_DEADLINE_MS = 2000;
import { type Pool, type PoolClient } from 'pg';
import type { StandardQueryV1 } from 'reylo';
import type { Actor } from '../request/access.ts';
export { CommandUnavailableError } from '../access/unavailable.ts';
import { type ProjectionInput, type ProjectionReceipt, type ReservationInput } from './projection.ts';
export { isProjectionCommandDeclined, type ProjectionSettlement } from './projection.ts';
import { type CommandWorkAssociation } from './work-context.ts';
export type CommandEvent = {
    type: string;
    subject?: string;
    data: unknown;
};
export type CommandTransaction = Pick<PoolClient, 'query'>;
export declare function withSingleCommandAttempt<T>(body: () => Promise<T>): Promise<T>;
export declare function withCompiledCommandControls<T>(pool: Pool, body: () => Promise<T>): Promise<T>;
export type CommandCallback = (transactionId: string) => void | Promise<void>;
export type CommandResult<T> = Readonly<{
    value: T;
    events: readonly CommandEvent[];
}>;
/**
 * Return a successful command result without domain events. The body must make
 * no domain write; this result asserts that it did not. Its observed position
 * can be 0. Callers whose consumers require a positive position must not use
 * noEffect.
 */
export declare function noEffect<T>(value: T): CommandResult<T>;
export declare const MAX_COMMAND_EVENTS = 1000;
export { ANONYMOUS_PRINCIPAL_ID, normalizeCommandKey, type CommandPrincipal } from './key.ts';
export type PrincipalCommandIdentity = Readonly<{
    principal: Readonly<Extract<CommandPrincipal, {
        kind: 'account';
    }>>;
    basis: Readonly<{
        clientId: string;
        requestedBy: string | null;
    }>;
}> | Readonly<{
    principal: Readonly<Extract<CommandPrincipal, {
        kind: 'anonymous';
    }>>;
    basis: Readonly<{
        clientId: null;
        requestedBy: null;
    }>;
}>;
/** Trusted verified Actor context only, never request JSON or proof of authorization. */
export declare function principalCommandIdentity(actor: Extract<Actor, {
    kind: 'anonymous';
}>): Extract<PrincipalCommandIdentity, {
    basis: {
        clientId: null;
    };
}>;
export declare function principalCommandIdentity(actor: Extract<Actor, {
    kind: 'account';
}>): Extract<PrincipalCommandIdentity, {
    basis: {
        clientId: string;
    };
}>;
export declare function principalCommandIdentity(actor: Actor): PrincipalCommandIdentity;
export type PrincipalCommandReceipt = {
    kind: string;
    key: string;
    digest: Uint8Array;
};
export type PrincipalCommandOptions = PrincipalCommandIdentity & {
    partition: number;
    deadline?: number;
    receipt?: PrincipalCommandReceipt;
    authorization?: CommandAuthorization | undefined;
    /** Trusted service configuration only, never a request timestamp. */
    clock?: (() => Date) | undefined;
};
/** Union-valued callers may assemble these fields separately; normalization
 * checks their correlation before acquiring a connection or reading a receipt. */
type PrincipalCommandInput = Omit<PrincipalCommandOptions, 'principal' | 'basis'> & {
    principal: Readonly<CommandPrincipal>;
    basis: Readonly<{
        clientId: string | null;
        requestedBy: string | null;
    }>;
};
export type CommandReceipt = {
    actorAccountId: string;
    kind: string;
    key: string;
    digest: Uint8Array;
};
export type CommandBasis = {
    actorAccountId: string;
    clientId: string;
    requestedBy: string | null;
};
/** Anonymous attribution never supplies a legacy account identity. */
export type CommandAttribution = CommandBasis | {
    principal: Readonly<Extract<CommandPrincipal, {
        kind: 'anonymous';
    }>>;
    actorAccountId: null;
    clientId: null;
    requestedBy: null;
};
export type CommandOutcome<T> = {
    value: T;
    partition: number;
    epoch: number;
    position: bigint;
    transactionId: string;
    replayed: boolean;
};
declare const authoritativeTime: unique symbol;
/** Opaque authoritative time minted for one live command attempt or one read. */
export type AuthoritativeTime = {
    readonly [authoritativeTime]: true;
};
export type CommandAttempt = Readonly<{
    partition: number;
    basis: Readonly<CommandAttribution> | null;
    time: AuthoritativeTime;
    /** Optional trusted accounting context; it grants no request or authorization evidence. */
    commandWork?: CommandWorkAssociation;
}>;
export type CommandAuthorizationMode = 'execute' | 'receipt-only';
/** Trusted service binding, never operation JSON. prepare runs with no resource
 * transaction open. The native Subject path can retain a physical session
 * across separately settled read snapshots before the writer takes its home.
 * authorize makes the final resource check before any receipt is read.
 */
export type CommandAuthorization = {
    readonly action: string;
    readonly resource: Readonly<{
        route: number;
        id: string;
    }>;
    prepare?(attempt: CommandAttempt): Promise<unknown>;
    authorize(tx: CommandTransaction, attempt: CommandAttempt, evidence: unknown): Promise<CommandAuthorizationMode>;
    /** Runs only after a successful body and before receipt/outbox writes.
     * The registered Subject creation manifest alone may confirm its ordered
     * provisional writes immediately before COMMIT. Never runs on replay.
     */
    finalize?(tx: CommandTransaction, attempt: CommandAttempt, evidence: unknown): Promise<void>;
    denied(): Error;
};
declare const completedAuthorization: unique symbol;
export type CompletedCommandAuthorization = Readonly<{
    [completedAuthorization]: true;
    action: string;
    resource: Readonly<{
        route: number;
        id: string;
    }>;
    mode: CommandAuthorizationMode;
}>;
export type CurrentCommand = CommandAttempt & Readonly<{
    transactionId: string;
    authorization: CompletedCommandAuthorization | null;
}>;
type CommandContext = {
    transactionId: string;
    time: AuthoritativeTime;
};
/** Original source writers consume the executor's actual codec result, never a second HMAC.
 * Available only after authorization and replay lookup, on the original transaction. */
export declare function currentCommandReceipt(tx: CommandTransaction): Readonly<{
    principal: CommandPrincipal;
    kind: string;
    key: string;
    storageKey: string;
}>;
/** Completion metadata only. The caller must retain the queried intent's action/resource policy. */
export declare function hasOwnCommandCompletion(tx: CommandTransaction, receipt: PrincipalCommandReceipt): Promise<boolean>;
export declare function authoritativeTimeValue(time: AuthoritativeTime): string;
/** Read-only context is unavailable before authorization or after the attempt. */
export declare function currentCommand(tx: CommandTransaction): CurrentCommand;
/** Trusted owner factories reuse the live executor resources; this grants no second checkout. */
export declare function currentCommandResources(tx: CommandTransaction): Readonly<{
    pool: Pool;
    deadline: number;
}>;
/** Allows existing Access checks in a mutation to reuse the same attempt time. */
export declare function commandTime(tx: CommandTransaction): AuthoritativeTime | undefined;
/** Executor-owned budget for source preparation; copied attempts have no budget. */
export declare function commandAttemptDeadline(attempt: CommandAttempt): number;
/** Executor internals: lend Access an attempt time without granting command authority.
 * Operational attempts never enter commands, receiptOwners or the callback registry.
 */
export declare function withOperationalAttempt<T>(tx: CommandTransaction, attempt: CommandAttempt, run: () => Promise<T>): Promise<T>;
/** Release an executor time when preparation fails before resource checkout. */
export declare function releaseOperationalTime(time: AuthoritativeTime): void;
/** Register work for the current command after its body and finalizer succeed.
 * The callback receives the executor-minted transaction id and runs before the
 * receipt and outbox are written. Registration is scoped to one live attempt.
 */
export declare function registerCommandCallback(tx: CommandTransaction, callback: CommandCallback): void;
/** True for the transaction and deadline-bound wrappers around it while the
 * executor attempt is live. The symbol capability is private to this module.
 */
export declare function hasLiveCommandTransaction(tx: CommandTransaction): boolean;
/** Mints an authoritative time for a read outside a command, with no command context. */
export declare function mintReadTime(client: CommandTransaction, clock?: () => Date, pool?: Pool): Promise<AuthoritativeTime>;
/** Lend a read-only callback the time and evidence returned by one native statement on its client. */
export declare function withNativeReadTime<Input, Row extends {
    at: string;
}, T>(client: CommandTransaction, statement: StandardQueryV1<Input & {
    at: string;
}, Row | null, 'postgres'> & {
    readonly sql: string;
}, input: Input, options: {
    clock?: (() => Date) | undefined;
    name: string;
}, read: (row: Row, time: AuthoritativeTime) => Promise<T>): Promise<T>;
export declare class IdempotencyConflictError extends Error {
    readonly partition: number;
    constructor(partition: number);
}
/** Carries no receipt identity, removed value or scope provenance. */
export declare class CommandResultErasedError extends Error {
    constructor();
}
export declare class AppliedCommandResponseError extends Error {
    constructor(cause: unknown);
}
/** A sent COMMIT may be durable even when its native response is lost. */
export declare class CommandCommitUncertainError extends Error {
    readonly partition: number;
    constructor(partition: number, cause: unknown);
}
/** Only the checkout that dispatched COMMIT can report an unconfirmed outcome. */
export declare function isUnconfirmedCommandCommit(error: unknown): error is CommandCommitUncertainError;
export declare class TooManyEventsError extends Error {
    readonly partition: number;
    readonly count: number;
    constructor(partition: number, count: number);
}
export type LegacyCommandOptions = {
    partition: number;
    deadline?: number;
    /** Ordinary callers may release their admission during backoff after the attempt has closed. */
    waitForContentionRetry?: (wait: () => Promise<void>) => Promise<void>;
    basis?: CommandBasis;
    receipt?: CommandReceipt;
    authorization?: CommandAuthorization | undefined;
    /** Trusted service configuration only, never a request timestamp. */
    clock?: (() => Date) | undefined;
};
export declare function runCommand<T>(pool: Pool, options: LegacyCommandOptions, body: (tx: CommandTransaction, context: CommandContext) => Promise<CommandResult<T>>): Promise<CommandOutcome<T>>;
export declare function runCommand<T>(pool: Pool, options: PrincipalCommandInput, body: (tx: CommandTransaction, context: CommandContext) => Promise<CommandResult<T>>): Promise<CommandOutcome<T>>;
/** Read a mechanical command's inputs on its bounded checkout before the write snapshot. */
export declare function runCommandWithPreparation<Preparation, T>(pool: Pool, options: Pick<LegacyCommandOptions, 'partition' | 'deadline' | 'basis' | 'clock'>, read: (client: CommandTransaction) => Promise<Preparation>, body: (tx: CommandTransaction, context: CommandContext, prepared: Preparation) => Promise<CommandResult<T>>): Promise<CommandOutcome<T>>;
/**
 * Settle an existing receipt before a command owner performs expensive validation.
 * `undefined` means authorization succeeded and the key is absent; that read-only
 * result is committed without a receipt, event, domain write or callback. Callers
 * must validate and use `runCommand` for a subsequent write, which reauthorizes
 * and rechecks the receipt.
 */
export declare function preflightCommandReceipt<T>(pool: Pool, options: LegacyCommandOptions): Promise<CommandOutcome<T> | undefined>;
export declare function preflightCommandReceipt<T>(pool: Pool, options: PrincipalCommandInput): Promise<CommandOutcome<T> | undefined>;
export declare function projectionSettlementAttempt(error: unknown): Readonly<{
    kind: 'settlement';
    partition: number;
    epoch: number;
    through: bigint;
    transactionId: string;
}> | undefined;
export declare function projectionCommandAttempt(error: unknown): Readonly<{
    transactionId: string;
    epoch: number;
    position: bigint;
}> | undefined;
/** A fixed non-personal projection can submit its conditional native mutation
 * with the event fence. It still pays the original gate, deadline, transaction,
 * retry, history validation and explicit COMMIT under the same checkout. */
export declare function runProjectionCommand(pool: Pool, input: ProjectionInput): Promise<ProjectionReceipt>;
/** Internal writer custody with no feed effect. A committed cut is not a
 * native command receipt. A lost COMMIT reply grants no dispatch authority. */
export declare function runProjectionReservation(pool: Pool, input: ReservationInput): Promise<{
    kind: 'reservation';
    partition: number;
    epoch: number;
    through: bigint;
    transactionId: string;
}>;
