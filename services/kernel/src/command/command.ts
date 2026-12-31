import { routeOf } from '../route/route.ts';
import { mainAuthority } from './main-protocol.ts';
import { beginMainStage, checkMainRead, finishMainStage, prepareMainStage, requireApplied } from './main-stage.ts';
export { checkMainRead } from './main-stage.ts';
import { writeBasisRequestedBy } from '../access/command-attribution.ts';
import { transactionQueries } from '../database/transaction-queries.ts';
import { hasSubjectOpening, subjectOpening, openAfterReceiptLookup } from './subject-opening.ts';
export { bindSubjectOpening } from './subject-opening.ts';
import {
  IndirectSubjectBirth,
  offerSubjectBirth,
  orderedSubjectBirth,
  subjectAdmission,
  subjectSession,
  subjectBirthInstall,
  submitSubjectBirth,
} from './subject-birth.ts';
import { ANONYMOUS_PRINCIPAL_ID, normalizeCommandKey, type CommandPrincipal } from './key.ts';
import { jsonParameter } from '../database/json.ts';
import {
  claimCommandDispatchLifetime,
  COMMAND_DISPATCH_TIME_SQL,
  type CommandDispatchLifetime,
} from './dispatch-lifetime.ts';
export const DEFAULT_REQUEST_DEADLINE_MS = 2000;

import { DatabaseError, type Pool, type PoolClient } from 'pg';
import type { StandardQueryV1 } from 'reylo';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Actor } from '../request/access.ts';
import { AccessUnavailableError, classifyUnavailability, CommandUnavailableError } from '../access/unavailable.ts';
export { CommandUnavailableError } from '../access/unavailable.ts';
import fenceStatement from './fence.sql';
import {
  projectionPlan,
  reservationPlan,
  type ProjectionInput,
  type ProjectionReceipt,
  type ProjectionSettlement,
  type ReservationInput,
} from './projection.ts';
export { isProjectionCommandDeclined, type ProjectionSettlement } from './projection.ts';
import noEffectFenceStatement from './no-effect-fence.sql';
import { claimPublisherCoordination } from './publisher-coordination.ts';
import readReceipt from './read-receipt.sql';
import readOwnCompletion from './read-own-completion.sql';
import readTime from './time.sql';
import initializeTime from './initialize-time.sql';
import {
  discardConnection,
  hasQueryAccounting,
  withBoundedCommandConnection,
  withConnection,
  withPretransactionReads,
} from '../database/pool.ts';
import { isPostgresTransactionAbort } from '../database/bounded-read-lifetime.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { EVENT_CLASSIFICATIONS } from '../history/contract/index.ts';
import { lookupEventType, sealEventTypes } from '../events/catalogue.ts';
import { readPartition } from '../partition/partition.ts';
import { commandPhase, countContentionRetry, measureCommandPhase } from './timing.ts';
import { currentCommandWorkAssociation, type CommandWorkAssociation } from './work-context.ts';
import { beginIdentityBirthTransaction, enterCommandGate } from './gate.ts';
import { deadlineFor } from '../request/deadline.ts';
import { bindReceiptKeys, configuredReceiptKeys, receiptKeyCandidates, receiptKeysFor } from './receipt-key.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  commandAgentIdentitySource,
  commandRecordSources,
  finalizeCommandRecordSources,
  hasCommandRecordSourceSet,
  recordCommandHistory,
  releaseCommandHistory,
  validateCommandHistory,
  validateCommandHistoryScope,
} from '../history/application/index.ts';

export type CommandEvent = { type: string; subject?: string; data: unknown };
export type CommandTransaction = Pick<PoolClient, 'query'>;

// A maintenance owner may surrender automatic retries. This is scheduling policy,
// never authorization or another work allowance. Later scheduling starts a new unit.
const singleAttempt = new AsyncLocalStorage<boolean>();
export function withSingleCommandAttempt<T>(body: () => Promise<T>): Promise<T> {
  return singleAttempt.run(true, body);
}

/** A caller accounting for exact SQL can select the compiled controls for receipt-free
 * maintenance on its own Pool. The executor still owns the transaction and its fences. */
const compiledControls = new AsyncLocalStorage<Pool>();
export function withCompiledCommandControls<T>(pool: Pool, body: () => Promise<T>): Promise<T> {
  return compiledControls.run(pool, body);
}

export type CommandCallback = (transactionId: string) => void | Promise<void>;
export type CommandResult<T> = Readonly<{ value: T; events: readonly CommandEvent[] }>;
const noEffectResults = new WeakSet<object>();

/**
 * Return a successful command result without domain events. The body must make
 * no domain write; this result asserts that it did not. Its observed position
 * can be 0. Callers whose consumers require a positive position must not use
 * noEffect.
 */
export function noEffect<T>(value: T): CommandResult<T> {
  const result = Object.freeze({ value, events: Object.freeze([]) });
  noEffectResults.add(result);
  return result;
}

export const MAX_COMMAND_EVENTS = 1000;

export { ANONYMOUS_PRINCIPAL_ID, normalizeCommandKey, type CommandPrincipal } from './key.ts';

export type PrincipalCommandIdentity =
  | Readonly<{
      principal: Readonly<Extract<CommandPrincipal, { kind: 'account' }>>;
      basis: Readonly<{ clientId: string; requestedBy: string | null }>;
    }>
  | Readonly<{
      principal: Readonly<Extract<CommandPrincipal, { kind: 'anonymous' }>>;
      basis: Readonly<{ clientId: null; requestedBy: null }>;
    }>;

/** Trusted verified Actor context only, never request JSON or proof of authorization. */
export function principalCommandIdentity(
  actor: Extract<Actor, { kind: 'anonymous' }>,
): Extract<PrincipalCommandIdentity, { basis: { clientId: null } }>;
export function principalCommandIdentity(
  actor: Extract<Actor, { kind: 'account' }>,
): Extract<PrincipalCommandIdentity, { basis: { clientId: string } }>;
export function principalCommandIdentity(actor: Actor): PrincipalCommandIdentity;
export function principalCommandIdentity(actor: Actor): PrincipalCommandIdentity {
  if (actor.kind === 'anonymous')
    return Object.freeze({
      principal: Object.freeze({ kind: 'anonymous', id: ANONYMOUS_PRINCIPAL_ID }),
      basis: Object.freeze({ clientId: null, requestedBy: null }),
    });
  assertPrincipal({ kind: actor.kind, id: actor.accountId });
  return Object.freeze({
    principal: Object.freeze({ kind: 'account', id: actor.accountId }),
    basis: Object.freeze({ clientId: actor.clientId, requestedBy: actor.requestedBy }),
  });
}

export type PrincipalCommandReceipt = { kind: string; key: string; digest: Uint8Array };
type CommandSettings = {
  partition: number;
  deadline?: number;
  /** Ordinary callers may release their admission during backoff after the attempt has closed. */
  waitForContentionRetry?: (wait: () => Promise<void>) => Promise<void>;
  authorization?: CommandAuthorization | undefined;
  /** Trusted service configuration only, never a request timestamp. */
  clock?: (() => Date) | undefined;
};

export type PrincipalCommandOptions = CommandSettings &
  PrincipalCommandIdentity & {
    maintenance?: never;
    receipt?: PrincipalCommandReceipt;
  };

/** Trusted work without actor attribution. Only a receipt may need an account namespace. */
export type MaintenanceCommandOptions = CommandSettings & { maintenance: true; basis?: never } & (
    | { principal?: never; receipt?: never }
    | { principal: Readonly<Extract<CommandPrincipal, { kind: 'account' }>>; receipt: PrincipalCommandReceipt }
  );

/** Union-valued callers may assemble the principal and basis separately.
 * Validate their correlation before acquiring a connection or reading a receipt. */
export type CommandOptions =
  | MaintenanceCommandOptions
  | (CommandSettings & {
      maintenance?: never;
      principal: Readonly<CommandPrincipal>;
      basis: Readonly<{ clientId: string | null; requestedBy: string | null }>;
      receipt?: PrincipalCommandReceipt;
    });

export type CommandBasis = {
  actorAccountId: string;
  clientId: string;
  requestedBy: string | null;
};

/** The transaction exposes account identity to Access only for attributed writes. */
export type CommandAttribution =
  | CommandBasis
  | {
      principal: Readonly<Extract<CommandPrincipal, { kind: 'anonymous' }>>;
      actorAccountId: null;
      clientId: null;
      requestedBy: null;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertPrincipal(principal: CommandPrincipal | undefined): asserts principal is CommandPrincipal {
  if (!principal || (principal.kind !== 'account' && principal.kind !== 'anonymous'))
    throw new TypeError('Invalid command principal');
  if (principal.kind === 'anonymous') {
    if (principal.id !== ANONYMOUS_PRINCIPAL_ID) throw new TypeError('Invalid anonymous kind marker');
  } else if (
    typeof principal.id !== 'string' ||
    principal.id.length !== 36 ||
    !UUID.test(principal.id) ||
    principal.id === ANONYMOUS_PRINCIPAL_ID
  )
    throw new TypeError('The anonymous marker is not an account ID');
}

export type CommandOutcome<T> = {
  value: T;
  partition: number;
  epoch: number;
  position: bigint;
  transactionId: string;
  replayed: boolean;
};

const receiptNotFound = Symbol('receipt-not-found');
const retryBirthAfterReceiptMiss = Symbol('retry-birth-after-receipt-miss');
type CommandExecution<T> = CommandOutcome<T> | typeof receiptNotFound;

declare const authoritativeTime: unique symbol;
/** Opaque authoritative time minted for one live command attempt or one read. */
export type AuthoritativeTime = { readonly [authoritativeTime]: true };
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
  /** Original authenticated actor of a session command admitted by the split-store protocol. */
  readonly mainActor?: Extract<Actor, { kind: 'account' }>;
  readonly action: string;
  readonly resource: Readonly<{ route: number; id: string }>;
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
  resource: Readonly<{ route: number; id: string }>;
  mode: CommandAuthorizationMode;
}>;
export type CurrentCommand = CommandAttempt &
  Readonly<{ transactionId: string; authorization: CompletedCommandAuthorization | null }>;
type CommandContext = { transactionId: string; time: AuthoritativeTime };
const times = new WeakMap<AuthoritativeTime, string>();
const attempts = new WeakMap<CommandTransaction, CommandAttempt>();
const attemptDeadlines = new WeakMap<CommandAttempt, number>();
const commands = new WeakMap<CommandTransaction, CurrentCommand>();
const commandResources = new WeakMap<CommandTransaction, Readonly<{ pool: Pool; deadline: number }>>();
const nativeReceipts = new WeakMap<
  CommandTransaction,
  Readonly<{
    principal: CommandPrincipal;
    kind: string;
    key: string;
    storageKey: string;
  }>
>();

/** Original source writers consume the executor's actual codec result, never a second HMAC.
 * Available only after authorization and replay lookup, on the original transaction. */
export function currentCommandReceipt(tx: CommandTransaction) {
  currentCommand(tx);
  const receipt = nativeReceipts.get(tx);
  if (!receipt) throw new TypeError('No original live command receipt');
  return receipt;
}
// Exact executor object only: copying a query or callback capability conveys no receipt authority.
const receiptOwners = new WeakMap<
  CommandTransaction,
  Readonly<{
    principal: Readonly<CommandPrincipal>;
    partition: number;
    deadline: number;
    receiptKeys: KeyRing;
  }>
>();

function assertReceipt(receipt: PrincipalCommandReceipt): void {
  // Native command kinds are strings, with no catalogue or additional syntax restriction.
  if (typeof receipt.kind !== 'string') throw new TypeError('A command kind must be a string');
  if (!(receipt.digest instanceof Uint8Array) || receipt.digest.byteLength !== 32)
    throw new TypeError('A command receipt digest must be exactly 32 bytes');
}

/** Completion metadata only. The caller must retain the queried intent's action/resource policy. */
export async function hasOwnCommandCompletion(
  tx: CommandTransaction,
  receipt: PrincipalCommandReceipt,
): Promise<boolean> {
  const owner = receiptOwners.get(tx);
  if (!owner || Date.now() >= owner.deadline) throw new TypeError('No authorized live receipt owner transaction');
  assertPrincipal(owner.principal);
  const key = normalizeCommandKey(owner.principal, receipt.key);
  assertReceipt(receipt);
  const digest = Buffer.from(receipt.digest);
  const row = await readOwnCompletion.run(tx, {
    partition_no: owner.partition,
    principal_kind: owner.principal.kind,
    principal_id: owner.principal.id,
    command_kind: receipt.kind,
    idempotency_keys: receiptKeyCandidates(owner.receiptKeys, receipt.kind, owner.principal, key),
  });
  if (!row) return false;
  if (!Buffer.from(row.requestDigest).equals(digest)) throw new IdempotencyConflictError(owner.partition);
  return true;
}

export function authoritativeTimeValue(time: AuthoritativeTime): string {
  const at = times.get(time);
  if (at === undefined) throw new TypeError('Authoritative time is not from a live command attempt');
  return at;
}
/** Read-only context is unavailable before authorization or after the attempt. */
export function currentCommand(tx: CommandTransaction): CurrentCommand {
  const context = commands.get(tx);
  if (!context || !hasLiveCommandTransaction(tx)) throw new TypeError('No authorized live command transaction');
  return context;
}
/** Trusted owner factories reuse the live executor resources; this grants no second checkout. */
export function currentCommandResources(tx: CommandTransaction): Readonly<{ pool: Pool; deadline: number }> {
  currentCommand(tx);
  const resources = commandResources.get(tx);
  if (!resources) throw new TypeError('No live command resources');
  return resources;
}
/** Allows existing Access checks in a mutation to reuse the same attempt time. */
export function commandTime(tx: CommandTransaction): AuthoritativeTime | undefined {
  return attempts.get(tx)?.time;
}

/** Executor-owned budget for source preparation; copied attempts have no budget. */
export function commandAttemptDeadline(attempt: CommandAttempt): number {
  authoritativeTimeValue(attempt.time);
  const deadline = attemptDeadlines.get(attempt);
  if (deadline === undefined || Date.now() >= deadline) throw new TypeError('No live command attempt budget');
  return deadline;
}

/** Executor internals: lend Access an attempt time without granting command authority.
 * Operational attempts never enter commands, receiptOwners or the callback registry.
 */
export async function withOperationalAttempt<T>(
  tx: CommandTransaction,
  attempt: CommandAttempt,
  run: () => Promise<T>,
): Promise<T> {
  if (attempts.has(tx) || hasLiveCommandTransaction(tx)) throw new TypeError('Transaction already has an attempt');
  attempts.set(tx, attempt);
  try {
    return await run();
  } finally {
    attempts.delete(tx);
    times.delete(attempt.time);
  }
}

/** Release an executor time when preparation fails before resource checkout. */
export function releaseOperationalTime(time: AuthoritativeTime): void {
  times.delete(time);
}

const transactionCallbacks = Symbol('command callbacks');
type CallbackState = { active: boolean; deadline: number; callbacks: CommandCallback[] };
type CallbackTransaction = CommandTransaction & { [transactionCallbacks]?: CallbackState };
// Optional-path copies must not inherit callback authority by copying a symbol.
const selectedCallbacks = new WeakMap<CallbackState, { tx: CommandTransaction; dispatch: CommandDispatchLifetime }>();
const publisherCallbacks = new WeakSet<CallbackState>();
function assertSelectedCallback(tx: CommandTransaction): void {
  const state = (tx as CallbackTransaction)[transactionCallbacks];
  const selected = state && selectedCallbacks.get(state);
  if (!selected) return;
  if (selected.tx !== tx) throw new TypeError('No original dispatch transaction');
  selected.dispatch.checkpoint();
}

/** Register work for the current command after its body and finalizer succeed.
 * The callback receives the executor-minted transaction id and runs before the
 * receipt and outbox are written. Registration is scoped to one live attempt.
 */
export function registerCommandCallback(tx: CommandTransaction, callback: CommandCallback): void {
  const state = (tx as CallbackTransaction)[transactionCallbacks];
  if (!state?.active || Date.now() >= state.deadline) throw new TypeError('No live command transaction');
  assertSelectedCallback(tx);
  // Selected no-effect and fence profiles never admit callbacks. Association
  // admits at most two Source callbacks on the live dispatch transaction.
  if (selectedCallbacks.has(state)) {
    const selected = selectedCallbacks.get(state)!;
    if (!selected.dispatch.admitsCallbacks() || state.callbacks.length >= selected.dispatch.callbackLimit())
      throw new TypeError('Unsupported dispatch lifetime callback profile');
  }
  if (publisherCallbacks.has(state)) throw new TypeError('Publisher coordination registers no callbacks');
  if (typeof callback !== 'function') throw new TypeError('Command callback must be a function');
  state.callbacks.push(callback);
}

/** True for the transaction and deadline-bound wrappers around it while the
 * executor attempt is live. The symbol capability is private to this module.
 */
export function hasLiveCommandTransaction(tx: CommandTransaction): boolean {
  const state = (tx as CallbackTransaction)[transactionCallbacks];
  if (state?.active !== true || Date.now() >= state.deadline) return false;
  try {
    assertSelectedCallback(tx);
    return true;
  } catch {
    return false;
  }
}

function configuredTime(clock?: () => Date): string {
  const configured = clock?.();
  if (configured && !Number.isFinite(configured.getTime())) throw new TypeError('Invalid command clock');
  return configured?.toISOString() ?? '';
}

function retainTime(row: { at: string } | null | undefined): AuthoritativeTime {
  if (!row) throw new TypeError('No authoritative database time');
  const time = Object.freeze({}) as AuthoritativeTime;
  times.set(time, row.at);
  return time;
}

async function mintTime(
  client: CommandTransaction,
  clock?: () => Date,
  dispatch?: CommandDispatchLifetime,
  compiled = false,
): Promise<AuthoritativeTime> {
  const parameters = { at: configuredTime(clock) };
  const row = dispatch
    ? (await dispatch.control('time', () => client.query<{ at: string }>(COMMAND_DISPATCH_TIME_SQL))).rows[0]
    : await nativeSourceQuery(client, readTime, parameters, compiled ? 'compiled' : undefined);
  return retainTime(row);
}

/** This Simple Query owns only the clock. The implicit read-only transaction
 * restores its own timeout. No attempt input enters the SQL, only the validated
 * service Date and the remaining execution budget. Account reads follow it
 * on the same lease with independent, bounded Read Committed snapshots.
 */
async function subjectTime(client: PoolClient, deadline: number, clock?: () => Date) {
  const at = configuredTime(clock);
  if (at && !/^[+0-9:.TZ-]+$/.test(at)) throw new TypeError('Invalid command clock');
  const result = await client.query(
    `SET TRANSACTION READ ONLY;
     SET LOCAL statement_timeout = '${Math.min(200, remaining(deadline))}ms';
     SELECT COALESCE(NULLIF('${at}', '')::timestamptz, transaction_timestamp())::text AS at`,
  );
  if (!Array.isArray(result) || result.length !== 3 || result[2]?.command !== 'SELECT')
    throw new TypeError('Incomplete Subject clock');
  return retainTime(result[2].rows[0]);
}

/** Mints an authoritative time for a read outside a command, with no command context. */
export function mintReadTime(client: CommandTransaction, clock?: () => Date, pool?: Pool): Promise<AuthoritativeTime> {
  return mintTime(client, clock, undefined, pool !== undefined && compiledControls.getStore() === pool);
}

/** Lend a read-only callback the time and evidence returned by one native statement on its client. */
export async function withNativeReadTime<Input, Row extends { at: string }, T>(
  client: CommandTransaction,
  statement: StandardQueryV1<Input & { at: string }, Row | null, 'postgres'> & { readonly sql: string },
  input: Input,
  options: { clock?: (() => Date) | undefined; name: string },
  read: (row: Row, time: AuthoritativeTime) => Promise<T>,
): Promise<T> {
  const row = await nativeSourceQuery(
    client,
    statement,
    { ...input, at: configuredTime(options.clock) },
    { name: options.name },
  );
  if (!row) throw new TypeError('No authoritative database time');
  const time = retainTime(row);
  try {
    return await read(row, time);
  } finally {
    releaseOperationalTime(time);
  }
}

export class IdempotencyConflictError extends Error {
  readonly partition: number;

  constructor(partition: number) {
    super(`Idempotency key was reused with a different request for partition ${partition}`);
    this.name = 'IdempotencyConflictError';
    this.partition = partition;
  }
}

/** Carries no receipt identity, removed value or scope provenance. */
export class CommandResultErasedError extends Error {
  constructor() {
    super('Command result erased');
    this.name = 'CommandResultErasedError';
  }
}

/** Only the rejection from this checkout before its terminal command tag can prove rollback. */
function observeCommitResponse(client: PoolClient) {
  let completed = false;
  let rejected: DatabaseError | undefined;
  const commandComplete = ({ text }: { text: string }) => {
    if (text === 'COMMIT' || text === 'ROLLBACK') {
      completed = true;
      rejected = undefined;
    }
  };
  const errorMessage = (error: unknown) => {
    if (
      !completed &&
      error instanceof DatabaseError &&
      error.severity === 'ERROR' &&
      (isPostgresTransactionAbort(error) || /^23[0-9A-Z]{3}$/.test(error.code ?? ''))
    )
      rejected = error;
  };
  const connection = client.connection;
  connection?.on('errorMessage', errorMessage);
  connection?.on('commandComplete', commandComplete);
  return {
    rejected: (error: unknown) => rejected !== undefined && error === rejected,
    stop() {
      connection?.off('errorMessage', errorMessage);
      connection?.off('commandComplete', commandComplete);
    },
  };
}

export class AppliedCommandResponseError extends Error {
  constructor(cause: unknown) {
    super('Committed command response failed', { cause });
    this.name = 'AppliedCommandResponseError';
  }
}

/** A sent COMMIT may be durable even when its native response is lost. */
export class CommandCommitUncertainError extends Error {
  readonly partition: number;

  constructor(partition: number, cause: unknown) {
    super(`Command COMMIT result is uncertain for partition ${partition}`, { cause });
    this.name = 'CommandCommitUncertainError';
    this.partition = partition;
  }
}

const uncertainCommits = new WeakSet<CommandCommitUncertainError>();

function uncertainCommit(partition: number, cause: unknown): CommandCommitUncertainError {
  const error = new CommandCommitUncertainError(partition, cause);
  uncertainCommits.add(error);
  return error;
}

/** Only the checkout that dispatched COMMIT can report an unconfirmed outcome. */
export function isUnconfirmedCommandCommit(error: unknown): error is CommandCommitUncertainError {
  return error instanceof CommandCommitUncertainError && uncertainCommits.has(error);
}

export class TooManyEventsError extends Error {
  readonly partition: number;
  readonly count: number;

  constructor(partition: number, count: number) {
    super(`Command for partition ${partition} emitted ${count} events; the limit is ${MAX_COMMAND_EVENTS}`);
    this.name = 'TooManyEventsError';
    this.partition = partition;
    this.count = count;
  }
}

function remaining(deadline: number): number {
  return Math.max(1, Math.floor(deadline - Date.now()));
}
function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
/** The typed wire codec dispatches one statement with the installed source tag. */
async function runCompiledCommandControl<Input, Output>(
  client: CommandTransaction,
  query: StandardQueryV1<Input, Output, 'postgres'> & { readonly sql: string },
  input: Input,
): Promise<Output> {
  return nativeSourceQuery(client, query, input, 'compiled');
}
async function boundedRead<T>(client: PoolClient, deadline: number, read: () => Promise<T>): Promise<T> {
  await client.query('BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY');
  try {
    await client.query(`SET LOCAL statement_timeout = '${Math.min(200, remaining(deadline))}ms'`);
    const value = await read();
    await client.query('COMMIT');
    return value;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      discardConnection(client, rollbackError as Error);
    }
    throw error;
  }
}

async function waitForWritable(pool: Pool, partition: number, deadline: number): Promise<void> {
  while (Date.now() + 25 < deadline) {
    // The failed attempt has rolled back and released its client. Sleeping never
    // retains a transaction, evidence check or pool connection.
    await pause(25);
    if (Date.now() >= deadline) break;
    const state = await withBoundedCommandConnection(
      pool,
      deadline,
      (client) => boundedRead(client, deadline, () => readPartition(client, partition)),
      { deadlineError: () => new CommandUnavailableError('deadline', partition) },
    ).catch((error: unknown) => {
      if (classifyUnavailability(error) === 'deadline') throw new CommandUnavailableError('fenced', partition);
      throw error;
    });
    if (state?.writeState === 'active') return;
    if (state?.writeState === 'moved') throw new CommandUnavailableError('moved', partition, state.movedTo);
    if (!state) throw new CommandUnavailableError('deadline', partition);
  }
  throw new CommandUnavailableError('fenced', partition);
}

type NormalizedOptions = CommandSettings & {
  maintenance?: true;
  principal?: Readonly<CommandPrincipal>;
  basis?: CommandAttribution;
  receipt?: PrincipalCommandReceipt & { principal: Readonly<CommandPrincipal> };
};

function normalizeOptions(options: CommandOptions): NormalizedOptions {
  const { principal: inputPrincipal, basis, receipt, ...settings } = options;
  if (
    'actorAccountId' in options ||
    (inputPrincipal && 'actorAccountId' in inputPrincipal) ||
    (basis && ('actorAccountId' in basis || 'principal' in basis)) ||
    (receipt !== undefined && (!receipt || 'actorAccountId' in receipt || 'principal' in receipt))
  )
    throw new TypeError('Mixed command identity fields');
  if (settings.maintenance === true) {
    if (basis !== undefined) throw new TypeError('Maintenance cannot carry actor attribution');
    if (inputPrincipal === undefined && receipt === undefined) return settings;
    if (inputPrincipal?.kind !== 'account' || !receipt)
      throw new TypeError('Maintenance receipts require an account principal');
  } else if ('maintenance' in options || !basis) {
    throw new TypeError('A command requires attribution or explicit maintenance');
  }
  const principal = inputPrincipal && Object.freeze({ ...inputPrincipal });
  assertPrincipal(principal);
  let attribution: CommandAttribution | undefined;
  if (principal.kind === 'anonymous') {
    if (basis?.clientId !== null || basis.requestedBy !== null)
      throw new TypeError('Anonymous commands require the kind marker and null attribution');
    if (!options.authorization) throw new TypeError('Anonymous commands require authorization');
    if (!receipt) throw new TypeError('Anonymous commands require a client-generated UUIDv4 key');
    attribution = { principal, actorAccountId: null, clientId: null, requestedBy: null };
  } else if (basis) {
    if (
      typeof basis.clientId !== 'string' ||
      !basis.clientId.length ||
      (basis.requestedBy !== null && typeof basis.requestedBy !== 'string')
    )
      throw new TypeError('Invalid account command identity');
    attribution = { actorAccountId: principal.id, clientId: basis.clientId, requestedBy: basis.requestedBy };
  }
  return {
    ...settings,
    principal,
    ...(attribution && { basis: attribution }),
    ...(receipt && {
      receipt: {
        principal,
        kind: receipt.kind,
        key: normalizeCommandKey(principal, receipt.key),
        digest: receipt.digest,
      },
    }),
  };
}

export async function runCommand<T>(
  pool: Pool,
  input: CommandOptions,
  body: (tx: CommandTransaction, context: CommandContext) => Promise<CommandResult<T>>,
): Promise<CommandOutcome<T>> {
  const result = await runCommandLifetime(pool, input, body, false);
  if (result === receiptNotFound) throw new TypeError('A normal command cannot return a receipt preflight result');
  return result;
}

/** Read a mechanical command's inputs on its bounded checkout before the write snapshot. */
export async function runCommandWithPreparation<Preparation, T>(
  pool: Pool,
  options: CommandOptions & { receipt?: never; authorization?: never },
  read: (client: CommandTransaction) => Promise<Preparation>,
  body: (tx: CommandTransaction, context: CommandContext, prepared: Preparation) => Promise<CommandResult<T>>,
): Promise<CommandOutcome<T>> {
  if (currentCommandWorkAssociation()) {
    // Metered commands keep their separately accounted preparation checkout.
    const prepared = await read(pool);
    return runCommand(pool, options, (tx, context) => body(tx, context, prepared));
  }
  let prepared: { value: Preparation } | undefined;
  const result = await runCommandLifetime(
    pool,
    options,
    (tx, context) => {
      if (!prepared) throw new TypeError('The command has no prepared input');
      return body(tx, context, prepared.value);
    },
    false,
    async (client) => {
      // A write retry retains this command's original source observation.
      prepared ??= { value: await read(client) };
    },
  );
  if (result === receiptNotFound) throw new TypeError('A prepared command cannot return a receipt preflight result');
  return result;
}

/**
 * Settle an existing receipt before a command owner performs expensive validation.
 * `undefined` means authorization succeeded and the key is absent; that read-only
 * result is committed without a receipt, event, domain write or callback. Callers
 * must validate and use `runCommand` for a subsequent write, which reauthorizes
 * and rechecks the receipt.
 */
export async function preflightCommandReceipt<T>(
  pool: Pool,
  input: CommandOptions,
): Promise<CommandOutcome<T> | undefined> {
  const result = await runCommandLifetime<T>(
    pool,
    input,
    async () => {
      throw new TypeError('A receipt preflight never executes a command body');
    },
    true,
  );
  return result === receiptNotFound ? undefined : result;
}

// An uncertain confirmation can only be resolved against the exact visible
// writer. It supplies neither a positioned receipt nor dispatch authority.
const settlementAttempts = new WeakMap<CommandCommitUncertainError, ProjectionSettlement>();
export function projectionSettlementAttempt(error: unknown) {
  return isUnconfirmedCommandCommit(error) ? settlementAttempts.get(error) : undefined;
}

const projectionAttempts = new WeakMap<CommandCommitUncertainError, ProjectionReceipt>();
export function projectionCommandAttempt(error: unknown) {
  return isUnconfirmedCommandCommit(error) ? projectionAttempts.get(error) : undefined;
}

/** A fixed non-personal projection can submit its conditional native mutation
 * with the event fence. It still pays the original gate, deadline, transaction,
 * retry, history validation and explicit COMMIT under the same checkout. */
export async function runProjectionCommand(pool: Pool, input: ProjectionInput): Promise<ProjectionReceipt> {
  const { partition } = input;
  const projection = projectionPlan(input);
  try {
    const result = await runCommandLifetime(
      pool,
      { maintenance: true, partition },
      async () => ({ value: undefined, events: projection.events }),
      false,
      undefined,
      projection,
    );
    if (result === receiptNotFound) throw new Error('Unexpected projection receipt lookup');
    const { epoch, position, transactionId } = result;
    return { epoch, position, transactionId };
  } catch (error) {
    if (isUnconfirmedCommandCommit(error) && projection.attempted) projectionAttempts.set(error, projection.attempted);
    throw error;
  }
}

/** Internal writer custody with no feed effect. A committed cut is not a
 * native command receipt. A lost COMMIT reply grants no dispatch authority. */
export async function runProjectionReservation(pool: Pool, input: ReservationInput) {
  const { partition } = input;
  const projection = reservationPlan(input);
  try {
    const result = await runCommandLifetime(
      pool,
      { maintenance: true, partition },
      async () => ({ value: undefined, events: projection.events }),
      false,
      undefined,
      projection,
    );
    if (result === receiptNotFound) throw new Error('Unexpected reservation receipt lookup');
    return {
      kind: 'reservation' as const,
      partition,
      epoch: result.epoch,
      through: result.position,
      transactionId: result.transactionId,
    };
  } catch (error) {
    if (isUnconfirmedCommandCommit(error) && projection.settlement)
      settlementAttempts.set(error, projection.settlement);
    throw error;
  }
}

async function runCommandLifetime<T>(
  pool: Pool,
  input: CommandOptions,
  body: (tx: CommandTransaction, context: CommandContext) => Promise<CommandResult<T>>,
  receiptPreflight: boolean,
  prepareBeforeBegin?: (client: CommandTransaction) => Promise<void>,
  projection?: ReturnType<typeof projectionPlan>,
): Promise<CommandExecution<T>> {
  commandPhase('command_overhead');
  const dispatch = claimCommandDispatchLifetime(pool, input);
  const publisher = claimPublisherCoordination(pool, input);
  let succeeded = false;
  try {
    if (dispatch) await dispatch.prepare();
    const result = await executeCommand(
      pool,
      input,
      body,
      dispatch,
      publisher,
      receiptPreflight,
      prepareBeforeBegin,
      projection,
    );
    dispatch?.checkpoint();
    publisher?.assertLive();
    succeeded = true;
    return result;
  } finally {
    dispatch?.finish(succeeded);
    publisher?.finish();
    commandPhase('request_completion');
  }
}

async function executeCommand<T>(
  pool: Pool,
  input: CommandOptions,
  body: (tx: CommandTransaction, context: CommandContext) => Promise<CommandResult<T>>,
  dispatch?: CommandDispatchLifetime,
  publisher?: ReturnType<typeof claimPublisherCoordination>,
  receiptPreflight = false,
  prepareBeforeBegin?: (client: CommandTransaction) => Promise<void>,
  projection?: ReturnType<typeof projectionPlan>,
): Promise<CommandExecution<T>> {
  const options = normalizeOptions(input);
  const commandWork = currentCommandWorkAssociation();
  if (
    projection &&
    (commandWork ||
      dispatch ||
      publisher ||
      prepareBeforeBegin ||
      receiptPreflight ||
      options.receipt ||
      options.basis ||
      options.principal ||
      options.authorization ||
      options.clock)
  )
    throw new TypeError('Invalid projection command scope');
  const waitForContentionRetry = dispatch || publisher || commandWork ? undefined : options.waitForContentionRetry;
  if (prepareBeforeBegin && (dispatch || publisher || commandWork || options.receipt || options.authorization))
    throw new TypeError('Checkout preparation requires an ordinary receipt-free mechanical command');
  if (receiptPreflight && !options.receipt) throw new TypeError('Receipt preflight requires a command receipt');
  if (receiptPreflight && !options.authorization)
    throw new TypeError('Receipt preflight requires current command authorization');
  dispatch?.assertOptions(pool, options);
  if (publisher && (dispatch || options.authorization || options.principal || options.receipt || options.basis))
    throw new TypeError('Publisher coordination is a receipt-free mechanical command');
  const { partition } = options;
  if (options.receipt) assertReceipt(options.receipt);
  if (!Number.isInteger(partition) || partition < 0 || partition > 4095) throw new RangeError('Invalid partition');
  // Receipt-free transactions can still read existing native receipts during recovery.
  const receiptKeys = options.principal ? receiptKeysFor(pool) : configuredReceiptKeys(pool);
  const receiptCandidates = options.receipt
    ? receiptKeyCandidates(receiptKeys!, options.receipt.kind, options.receipt.principal, options.receipt.key)
    : [];
  const receiptDigest = options.receipt ? Buffer.from(options.receipt.digest) : null;
  const basis = options.basis ? Object.freeze({ ...options.basis }) : null;
  const authorization = options.authorization;
  // No implicit local fallback for attributed effects on a split Main pool.
  const authority = basis ? mainAuthority(pool) : undefined;
  const mainActor = authority && authorization?.mainActor;
  if (
    authority &&
    (!mainActor ||
      !options.receipt ||
      dispatch ||
      publisher ||
      receiptPreflight ||
      mainActor.accountId !== basis?.actorAccountId ||
      mainActor.clientId !== basis?.clientId ||
      mainActor.requestedBy !== basis?.requestedBy ||
      authorization?.resource.id !== mainActor.accountId ||
      authorization?.resource.route !== routeOf(mainActor.accountId))
  )
    throw new AccessUnavailableError('overloaded');
  const compiled =
    compiledControls.getStore() === pool &&
    !publisher &&
    !basis &&
    !authorization &&
    !options.principal &&
    !options.receipt;
  const declaredDeadline = commandWork
    ? Math.min(options.deadline ?? commandWork.deadline, commandWork.deadline)
    : (options.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS));
  if (commandWork && commandWork.deadline !== declaredDeadline)
    throw new TypeError('Command work association must use the original command deadline');
  // A request may have a shorter original budget than a trusted command option.
  // The long fallback only observes request context; it cannot extend a command.
  const deadline = dispatch || publisher ? declaredDeadline : Math.min(declaredDeadline, deadlineFor(2_147_483_647));
  if (!Number.isSafeInteger(deadline)) throw new TypeError('Invalid command deadline');
  let contentionAttempts = 0;
  let lastAccessContention: AccessUnavailableError | undefined;
  let singleAttemptCount = 0;
  const coordinatesBirth =
    !commandWork &&
    !singleAttempt.getStore() &&
    !dispatch &&
    !receiptPreflight &&
    options.receipt?.kind === 'subject.create' &&
    authorization?.action === 'subject:create';
  let birthReceiptChecked = false;
  const admission =
    coordinatesBirth && options.basis?.requestedBy === null && !hasQueryAccounting(pool)
      ? subjectAdmission(authorization, pool)
      : undefined;
  const localPreparation = admission && hasSubjectOpening(body) ? subjectSession(admission) : undefined;
  let directSubject = admission !== undefined;
  while (Date.now() < deadline) {
    if (singleAttempt.getStore() && singleAttemptCount++ > 0)
      throw new CommandUnavailableError('contention', partition);
    let time: AuthoritativeTime | undefined;
    let confirmedEffect = false;
    let preparationFailed = false;
    try {
      let evidence: unknown;
      let attempt: CommandAttempt | undefined;
      const waitForBirth = coordinatesBirth && birthReceiptChecked;
      const prepare = async (leased?: PoolClient) => {
        if (!authorization?.prepare) return;
        const account = directSubject && !leased ? admission : undefined;
        const readTime = (client: PoolClient) =>
          account && client.pipeline && client.getTransactionStatus() === 'I'
            ? account(client, subjectTime(client, deadline, options.clock))
            : boundedRead(client, deadline, () => mintTime(client, options.clock));
        time ??= await measureCommandPhase('time_mint', () =>
          leased
            ? readTime(leased)
            : withBoundedCommandConnection(pool, deadline, readTime, {
                deadlineError: () => new CommandUnavailableError('deadline', partition),
              }),
        );
        attempt = Object.freeze({ partition, basis, time, ...(commandWork ? { commandWork } : {}) });
        attemptDeadlines.set(attempt, deadline);
        evidence = await measureCommandPhase('access_prepare', () => authorization.prepare!(attempt!));
      };
      let prepared = false;
      if (mainActor) await checkMainRead(pool, mainActor, deadline, true);
      if (!coordinatesBirth) await prepare();
      dispatch?.checkpoint();
      const gate = await measureCommandPhase('gate_wait', () => enterCommandGate(pool, partition, deadline));
      if (gate.status !== 'acquired') throw new CommandUnavailableError(gate.status, partition);
      commandPhase('transaction_pool_wait');
      const ordinary = !dispatch && !publisher;
      let callbackState: CallbackState | undefined;
      let commitPending = false;
      let commitResponse: ReturnType<typeof observeCommitResponse> | undefined;
      const lease = async <R>(work: (client: PoolClient) => Promise<R>): Promise<R> => {
        dispatch?.checkout();
        const run = (client: PoolClient) => {
          // Actual acquisition boundary, inside withConnection's release custody.
          dispatch?.checkpoint();
          return work(client);
        };
        return ordinary
          ? withBoundedCommandConnection(pool, deadline, run, {
              deadlineError: () => new CommandUnavailableError('deadline', partition),
              mapError: (error) => {
                if (!commitPending || isUnconfirmedCommandCommit(error)) return error;
                if (commitResponse?.rejected(error)) {
                  commitPending = false;
                  return error;
                }
                return uncertainCommit(partition, error);
              },
              isUncertainWorkError: (error) => error instanceof CommandCommitUncertainError,
              isUncertainSettledQueryError: (error) => error instanceof CommandCommitUncertainError,
              onRetire: () => {
                if (callbackState) callbackState.active = false;
              },
            })
          : withConnection(pool, run);
      };
      const checkout = async <R>(work: (client: PoolClient) => Promise<R>): Promise<R> => {
        if (!coordinatesBirth || waitForBirth) return lease(work);
        if (ordinary && directSubject && admission && localPreparation) {
          // Independently settled read snapshots can use the same backend.
          // No home lock or writer transaction exists during Access preparation.
          const retained = await lease(async (client) => {
            if (!client.pipeline || client.getTransactionStatus() !== 'I') return;
            const observed = await measureCommandPhase('time_mint', () =>
              admission(client, subjectTime(client, deadline, options.clock)),
            );
            time = observed;
            if (!localPreparation(observed)) return;
            await withPretransactionReads(pool, client, prepare);
            return { result: await work(client) };
          });
          if (retained) return retained.result;
        }
        // Group or external authority uses a released account point and its
        // own checkouts. Only this attempt can retain its original T.
        await prepare();
        return lease(work);
      };
      const result = await checkout(async (client) => {
        if (prepareBeforeBegin) {
          commandPhase('command_overhead');
          try {
            await prepareBeforeBegin(transactionQueries(client));
          } catch (error) {
            preparationFailed = true;
            throw error;
          }
        }
        commandPhase('transaction_body');
        const tx: CommandTransaction = transactionQueries(client);
        if (publisher) {
          const query = tx.query;
          tx.query = new Proxy(query, {
            apply(target, receiver, args) {
              return publisher.query(() => Reflect.apply(target, receiver, args));
            },
          });
        }
        dispatch?.bindQuery(tx, client);
        if (receiptKeys) bindReceiptKeys(tx, receiptKeys);
        const state: CallbackState = { active: true, deadline, callbacks: [] };
        callbackState = state;
        Object.defineProperty(tx, transactionCallbacks, { value: state });
        if (dispatch) selectedCallbacks.set(state, { tx, dispatch });
        if (publisher) publisherCallbacks.add(state);
        const commit = async (hasEffect: boolean) => {
          if (ordinary) {
            commitPending = true;
            commitResponse = observeCommitResponse(client);
          }
          let result;
          try {
            result = await client.query('COMMIT');
          } catch (error) {
            if (commitResponse?.rejected(error)) {
              commitPending = false;
              throw error;
            }
            if (ordinary) throw isUnconfirmedCommandCommit(error) ? error : uncertainCommit(partition, error);
            throw error;
          } finally {
            commitResponse?.stop();
          }
          commitPending = false;
          if (ordinary && result.command === 'ROLLBACK') throw new Error('Command transaction rolled back at COMMIT');
          confirmedEffect = ordinary && hasEffect && result.command === 'COMMIT';
          return result;
        };
        let checkBirthReceipt = false;
        let preparedBirthControls = false;
        try {
          dispatch?.checkpoint();
          if (projection) {
            projection.attempted = undefined;
            projection.settlement = undefined;
            time = await measureCommandPhase('time_mint', async () => {
              const start = await client.query(
                `BEGIN ISOLATION LEVEL SERIALIZABLE; SET LOCAL lock_timeout = '200ms';
                 SET LOCAL statement_timeout = '${remaining(deadline)}ms'; SELECT transaction_timestamp()::text AS at`,
              );
              if (!Array.isArray(start) || start.length !== 4)
                throw new Error('Incomplete projection transaction controls');
              return retainTime(start[3].rows[0]);
            });
            preparedBirthControls = true;
          } else if (dispatch)
            await dispatch.control('begin', () => client.query('BEGIN ISOLATION LEVEL SERIALIZABLE'));
          else if (coordinatesBirth) {
            const wait = waitForBirth
              ? { deadline, prepare: () => withPretransactionReads(pool, client, () => prepare(client)) }
              : undefined;
            const timeout = authorization?.prepare ? () => remaining(deadline) : undefined;
            const lookup = hasSubjectOpening(body) ? 'keyed' : 'ordinary';
            checkBirthReceipt =
              (await beginIdentityBirthTransaction(client, partition, wait, timeout, lookup)) === 'receipt';
            preparedBirthControls = !checkBirthReceipt && timeout !== undefined;
          } else await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
          // Literal SQL declarations fund the individual compiled maintenance controls.
          if (!time && ordinary && !commandWork && !compiled) {
            time = await measureCommandPhase('time_mint', async () => {
              const parameters = { at: configuredTime(options.clock), timeout: `${remaining(deadline)}ms` };
              return retainTime(await initializeTime.run(client, parameters));
            });
          } else {
            if (!preparedBirthControls) {
              if (dispatch)
                await dispatch.control('lockTimeout', () => client.query("SET LOCAL lock_timeout = '200ms'"));
              else await client.query("SET LOCAL lock_timeout = '200ms'");
              if (dispatch)
                await dispatch.control('statementTimeout', () =>
                  client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`),
                );
              else await client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`);
            }
            time ??= await measureCommandPhase('time_mint', () => mintTime(client, options.clock, dispatch, compiled));
          }
          attempt ??= Object.freeze({ partition, basis, time, ...(commandWork ? { commandWork } : {}) });
          attemptDeadlines.set(attempt, deadline);
          attempts.set(tx, attempt);
          const stage = authority
            ? await beginMainStage(
                authority,
                client,
                mainActor,
                partition,
                options.receipt?.kind,
                authorization?.action,
              )
            : undefined;
          const mode = authorization ? await authorization.authorize(tx, attempt, evidence) : 'execute';
          if (mode !== 'execute' && mode !== 'receipt-only') throw new TypeError('Invalid command authorization');
          if (options.principal?.kind === 'anonymous' && mode !== 'execute') throw authorization!.denied();
          const capability = authorization
            ? (Object.freeze({
                action: authorization.action,
                resource: Object.freeze({ ...authorization.resource }),
                mode,
              }) as CompletedCommandAuthorization)
            : null;
          const transactionId = Bun.randomUUIDv7();
          commands.set(tx, Object.freeze({ ...attempt, transactionId, authorization: capability }));
          commandResources.set(tx, Object.freeze({ pool, deadline }));
          if (capability && mode === 'execute' && options.principal)
            receiptOwners.set(
              tx,
              Object.freeze({ principal: options.principal, partition, deadline, receiptKeys: receiptKeys! }),
            );
          const receiptInput = options.receipt;
          if (receiptInput && receiptDigest) {
            const address = {
              partition_no: partition,
              principal_kind: receiptInput.principal.kind,
              principal_id: receiptInput.principal.id,
              command_kind: receiptInput.kind,
              idempotency_keys: receiptCandidates,
            };
            const direct =
              directSubject && authorization?.finalize && client.pipeline && mode === 'execute' && !checkBirthReceipt;
            if (direct) offerSubjectBirth(tx);
            const opening = direct
              ? subjectOpening(
                  body,
                  tx,
                  receiptCandidates.find((key) => key.startsWith(`rk1.${receiptKeys!.current}.`))!,
                )
              : undefined;
            const row = opening
              ? await openAfterReceiptLookup(tx, address, opening)
              : await readReceipt.run(client, address);
            if (row) {
              if (!Buffer.from(row.requestDigest).equals(receiptDigest)) throw new IdempotencyConflictError(partition);
              if (row.payloadState === 'minimized') throw new CommandResultErasedError();
              receiptOwners.delete(tx);
              await measureCommandPhase('commit', () => commit(true));
              sealEventTypes();
              return {
                value: row.response as T,
                partition,
                epoch: row.epoch,
                position: BigInt(row.position),
                transactionId: row.transactionId,
                replayed: true,
              };
            }
          }
          if (mode === 'receipt-only') throw authorization!.denied();
          if (receiptPreflight || checkBirthReceipt) {
            receiptOwners.delete(tx);
            await measureCommandPhase('commit', () => commit(false));
            sealEventTypes();
            return checkBirthReceipt ? retryBirthAfterReceiptMiss : receiptNotFound;
          }
          if (publisher) {
            const replay = await publisher.lookup(client);
            if (replay) {
              publisher.assertLive();
              await client.query('COMMIT');
              return replay as CommandOutcome<T>;
            }
          }
          if (receiptInput)
            nativeReceipts.set(
              tx,
              Object.freeze({
                principal: Object.freeze({ ...receiptInput.principal }),
                kind: receiptInput.kind,
                key: receiptInput.key,
                storageKey: receiptCandidates.find((key) => key.startsWith(`rk1.${receiptKeys!.current}.`))!,
              }),
            );
          const rawResponse = dispatch
            ? await dispatch.body(() => body(tx, { transactionId, time: time! }))
            : publisher
              ? await publisher.body(() => body(tx, { transactionId, time: time! }))
              : await body(tx, { transactionId, time });
          const response = dispatch ? dispatch.response(rawResponse, noEffectResults.has(rawResponse)) : rawResponse;
          const noEffect = response.events.length === 0 && noEffectResults.has(response);
          if (publisher && (noEffect || response.events.length))
            throw new TypeError('Publisher coordination changes require an eventless coordination fence');
          if (response.events.length === 0 && !noEffect && !publisher && !projection?.reservation)
            throw new TypeError('A command must emit at least one event');
          if (response.events.length > MAX_COMMAND_EVENTS)
            throw new TooManyEventsError(partition, response.events.length);
          if (dispatch || publisher) {
            dispatch?.checkpoint();
            if (
              (dispatch && !noEffect && !dispatch.admitsEvents()) ||
              (state.callbacks.length > 0 && !dispatch?.admitsCallbacks()) ||
              commandRecordSources(tx).length ||
              hasCommandRecordSourceSet(tx) ||
              commandAgentIdentitySource(tx)
            )
              throw new TypeError('Unsupported dispatch lifetime history, callback or event profile');
          }
          validateCommandHistoryScope(tx, options.receipt?.kind, response.events);
          const events = noEffect
            ? []
            : response.events.map(({ type, subject, data: inputData }) => {
                const validator = lookupEventType(type);
                if (!validator) throw new TypeError(`Unregistered event type: ${type}`);
                let data: unknown;
                try {
                  const serialized = JSON.stringify(inputData);
                  if (serialized === undefined) throw new TypeError('Event data must be JSON serializable');
                  data = JSON.parse(serialized);
                } catch (error) {
                  throw new TypeError(`Invalid event data for ${type}: ${String(error)}`);
                }
                if (!validator.Check(data)) {
                  const error = validator.Errors(data)[0]!;
                  throw new TypeError(`Invalid event data for ${type}: ${error.instancePath} ${error.message}`);
                }
                return { type, subject, data, id: Bun.randomUUIDv7() };
              });
          const historyWriter = validateCommandHistory(tx, options.receipt?.kind, response.value, events);
          const install = subjectBirthInstall(tx);
          if (!install) await authorization?.finalize?.(tx, attempt, evidence);
          dispatch?.checkpoint();
          if (noEffect && state.callbacks.length > 0) throw new TypeError('A no-effect command registers no work');
          const runCallbacks = async () => {
            for (let index = 0; index < state.callbacks.length; index++) {
              if (!state.active || Date.now() >= deadline) throw new CommandUnavailableError('deadline', partition);
              await state.callbacks[index]!(transactionId);
            }
          };
          if (dispatch?.admitsCallbacks()) await dispatch.callbacks(runCallbacks);
          else if (!install) await runCallbacks();
          let receipt: Record<string, unknown> | null = null;
          let value = response.value;
          if (options.receipt && receiptDigest) {
            const serialized = JSON.stringify({
              principal: options.receipt.principal,
              kind: options.receipt.kind,
              key: currentCommandReceipt(tx).storageKey,
              digest: receiptDigest.toString('base64'),
              response: response.value,
            });
            if (serialized === undefined) throw new TypeError('A command receipt value must be JSON serializable');
            receipt = JSON.parse(serialized) as Record<string, unknown>;
            if (historyWriter) {
              receipt.historyKindId = historyWriter.commandKindId;
              receipt.historyRoles = historyWriter.receiptRoles;
            }
            if (!Object.hasOwn(receipt, 'response'))
              throw new TypeError('A command receipt value must be JSON serializable');
            value = receipt.response as T;
          }
          if (dispatch)
            await dispatch.control('finalStatementTimeout', () =>
              client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`),
            );
          else if (!projection && !install)
            await client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`);
          const noEffectFence = () => {
            const parameters: (typeof noEffectFenceStatement)['~reylo']['input'] = {
              partition_no: partition,
              transaction_id: transactionId,
              receipt: jsonParameter(receipt),
            };
            return dispatch || compiled
              ? runCompiledCommandControl(client, noEffectFenceStatement, parameters)
              : noEffectFenceStatement.run(client, parameters);
          };
          const eventFence = () => {
            if (projection) {
              if (Date.now() >= deadline) throw new CommandUnavailableError('deadline', partition);
              return projection.run(client, partition, transactionId, events[0]?.id);
            }
            const parameters: (typeof fenceStatement)['~reylo']['input'] = {
              partition_no: partition,
              // Only the validated declaration can attest positive roles. A
              // technical marker must have a closed nonpersonal catalogue type,
              // no subject, no original requester and no receipt.
              events: jsonParameter(
                events.map((event, index) => ({
                  ...event,
                  historyRoles:
                    historyWriter?.eventRoles[index] ||
                    (!options.receipt &&
                    !basis &&
                    event.subject === undefined &&
                    Object.hasOwn(EVENT_CLASSIFICATIONS, event.type) &&
                    EVENT_CLASSIFICATIONS[event.type as keyof typeof EVENT_CLASSIFICATIONS].kind === 'non-personal'
                      ? 0
                      : null),
                })),
              ),
              transaction_id: transactionId,
              basis: basis
                ? {
                    principal: options.principal,
                    clientId: basis.clientId,
                    requestedBy: writeBasisRequestedBy(attempt!),
                  }
                : null,
              receipt: jsonParameter(receipt),
            };
            if (install) return nativeSourceQuery(client, fenceStatement, parameters, { name: 'core_book_fence_v1' });
            return dispatch || compiled
              ? runCompiledCommandControl(client, fenceStatement, parameters)
              : fenceStatement.run(client, parameters);
          };
          let orderedFence: Awaited<ReturnType<typeof eventFence>> | undefined;
          if (install) {
            if (
              !directSubject ||
              !options.receipt ||
              !receipt ||
              noEffect ||
              !hasCommandRecordSourceSet(tx) ||
              commandRecordSources(tx).length ||
              commandAgentIdentitySource(tx)
            )
              throw new TypeError('Incomplete native Subject installation');
            const history = {
              principal: options.receipt.principal,
              kind: options.receipt.kind,
              storageKey: receipt.key as string,
              position: install.position,
            };
            await submitSubjectBirth([
              () => client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`),
              ...orderedSubjectBirth(install.operations),
              async () => {
                const result = await eventFence();
                if (
                  result.length !== 1 ||
                  result[0]!.epoch !== install.epoch ||
                  BigInt(result[0]!.position) !== install.position
                )
                  throw new IndirectSubjectBirth();
                orderedFence = result;
              },
              () => recordCommandHistory(tx, history),
              () => client.query('SET CONSTRAINTS ALL IMMEDIATE'),
              ...(install.operations.canonicalCoverage ? [install.operations.canonicalCoverage] : []),
              ...(install.operations.initialHolder ? [install.operations.initialHolder] : []),
            ]);
            if (!orderedFence) throw new TypeError('Missing ordered Subject fence');
            await authorization!.finalize!(tx, attempt, evidence);
            await runCallbacks();
          }
          const row = noEffect
            ? await (dispatch ? dispatch.control('noEffectFence', noEffectFence) : noEffectFence())
            : (orderedFence ?? (await (dispatch ? dispatch.control('eventFence', eventFence) : eventFence())))[0];
          if (!row) {
            if (dispatch || singleAttempt.getStore()) throw new CommandUnavailableError('contention', partition);
            receiptOwners.delete(tx);
            try {
              await client.query('ROLLBACK');
            } catch (rollbackError) {
              discardConnection(client, rollbackError as Error);
              throw rollbackError;
            }
            attempts.delete(tx);
            commands.delete(tx);
            commandResources.delete(tx);
            times.delete(time);
            const state = await boundedRead(client, deadline, () => readPartition(client, partition));
            if (state?.writeState === 'moved') throw new CommandUnavailableError('moved', partition, state.movedTo);
            if (state?.writeState === 'fenced' || state?.writeState === 'active') {
              return null;
            }
            throw new CommandUnavailableError('deadline', partition);
          }
          receiptOwners.delete(tx);
          if (options.receipt && receipt && !install)
            await recordCommandHistory(tx, {
              principal: options.receipt.principal,
              kind: options.receipt.kind,
              storageKey: receipt.key as string,
              position: BigInt(row.position),
            });
          else if (!options.receipt && !noEffect && events.length)
            await recordCommandHistory(tx, { position: BigInt(row.position) });
          if (dispatch)
            await dispatch.control('finalize', () => finalizeCommandRecordSources(tx, BigInt(row.position)));
          else await finalizeCommandRecordSources(tx, BigInt(row.position));
          if (publisher) {
            await publisher.store(
              client,
              {
                epoch: row.epoch,
                position: row.position,
                transactionId,
              },
              value,
            );
            publisher.assertLive();
          }
          // The remaining Source and History checks can still roll back until COMMIT is sent.
          if (coordinatesBirth && !noEffect && !install) await client.query('SET CONSTRAINTS ALL IMMEDIATE');
          if (projection && !projection.reservation)
            projection.attempted = Object.freeze({
              transactionId,
              epoch: row.epoch,
              position: BigInt(row.position),
            });
          else if (projection?.confirms)
            projection.settlement = Object.freeze({
              kind: 'settlement',
              partition,
              transactionId,
              epoch: row.epoch,
              through: BigInt(row.position),
            });
          if (stage) {
            // The full native receipt includes the HMAC key and original request digest
            // (including the source revision). Never send a decision request before PREPARE.
            const proposal = await prepareMainStage(client, stage, transactionId, {
              receipt,
              events,
              epoch: row.epoch,
              position: String(row.position),
              at: authoritativeTimeValue(time),
            });
            prepared = true;
            commitPending = true;
            try {
              const decision = await stage.authority.decide(proposal, deadline);
              await finishMainStage(client, proposal.ticket, decision);
              commitPending = false;
              confirmedEffect = decision === 'commit';
              requireApplied(decision);
            } catch (error) {
              if (commitPending) throw uncertainCommit(partition, error);
              throw error;
            }
          } else {
            await measureCommandPhase('commit', () =>
              dispatch
                ? dispatch.control('commit', () => client.query('COMMIT'))
                : commit(!noEffect || receipt !== null),
            );
          }
          sealEventTypes();
          return {
            value,
            partition,
            epoch: row.epoch,
            position: BigInt(row.position),
            transactionId,
            replayed: false,
          };
        } catch (error) {
          receiptOwners.delete(tx);
          if (dispatch) {
            try {
              await dispatch.rollback();
            } catch (rollbackError) {
              discardConnection(client, rollbackError as Error);
              throw new AggregateError([error, rollbackError], 'Command and cleanup ROLLBACK failed', { cause: error });
            }
            throw error;
          }
          if (error instanceof CommandCommitUncertainError) {
            discardConnection(client, error);
            throw error;
          }
          // PREPARE ended this connection's transaction. A rejected vote
          // has already settled by ROLLBACK PREPARED.
          if (prepared) throw error;
          if (!(error instanceof AccessUnavailableError) && classifyUnavailability(error) === 'deadline') {
            try {
              await client.query('ROLLBACK');
            } catch (rollbackError) {
              discardConnection(client, rollbackError as Error);
            }
            throw new CommandUnavailableError('deadline', partition);
          }
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            discardConnection(client, rollbackError as Error);
            throw rollbackError;
          }
          throw error;
        } finally {
          releaseCommandHistory(tx);
          nativeReceipts.delete(tx);
          receiptOwners.delete(tx);
          state.active = false;
          state.callbacks.length = 0;
          attempts.delete(tx);
          commands.delete(tx);
          commandResources.delete(tx);
          if (time) times.delete(time);
        }
      }).finally(() => {
        gate.release();
        commandPhase('command_overhead');
      });
      // Only a current authorized miss queues for the writer. Re-enter with a new
      // attempt and snapshot; both authorization and the original receipt are checked again.
      if (result === retryBirthAfterReceiptMiss) {
        birthReceiptChecked = true;
        continue;
      }
      if (result) {
        // A decision commits work. It never entitles a caller to see it, including on replay.
        if (mainActor) await checkMainRead(pool, mainActor, deadline, true);
        return result;
      }
      // Do not keep a failed attempt's T/capability alive during operational waits.
      if (time) times.delete(time);
      await measureCommandPhase('writable_wait', () => waitForWritable(pool, partition, deadline));
    } catch (error) {
      if (time) times.delete(time);
      if (preparationFailed) throw error;
      if (confirmedEffect) throw new AppliedCommandResponseError(error);
      if (directSubject && error instanceof IndirectSubjectBirth) {
        directSubject = false;
        continue;
      }
      if (dispatch) {
        // Preserve native single-attempt classifications without retrying or
        // dropping the original failure/uncertain COMMIT evidence.
        if (error instanceof CommandUnavailableError || error instanceof AggregateError) throw error;
        const reason = classifyUnavailability(error);
        if (error instanceof AccessUnavailableError && reason !== 'contention') throw error;
        if (reason) {
          const unavailable = new CommandUnavailableError(reason, partition);
          unavailable.cause = error;
          throw unavailable;
        }
        throw error;
      }
      if (error instanceof IdempotencyConflictError) throw error;
      if (error instanceof CommandCommitUncertainError) throw error;
      if (error instanceof CommandUnavailableError) throw error;
      const reason = classifyUnavailability(error);
      lastAccessContention = error instanceof AccessUnavailableError && reason === 'contention' ? error : undefined;
      if (error instanceof AccessUnavailableError && reason !== 'contention') throw error;
      if (reason === 'deadline') throw new CommandUnavailableError('deadline', partition);
      if (reason === 'contention') {
        if (singleAttempt.getStore()) throw new CommandUnavailableError('contention', partition);
        if (Date.now() >= deadline) {
          if (error instanceof AccessUnavailableError) throw error;
          throw new CommandUnavailableError('contention', partition);
        }
        const maximum = Math.min(100, 5 * 2 ** contentionAttempts++);
        countContentionRetry();
        const backoff = () =>
          measureCommandPhase('contention_pause', () =>
            pause(Math.min(Math.random() * maximum, Math.max(0, deadline - Date.now()))),
          );
        if (waitForContentionRetry) await measureCommandPhase('retry_admission', () => waitForContentionRetry(backoff));
        else await backoff();
        if (Date.now() >= deadline) {
          if (error instanceof AccessUnavailableError) throw error;
          throw new CommandUnavailableError('contention', partition);
        }
        continue;
      }
      if (Date.now() >= deadline) throw new CommandUnavailableError('deadline', partition);
      if (reason === 'overloaded') throw new CommandUnavailableError('overloaded', partition);
      throw error;
    } finally {
      if (time) times.delete(time);
    }
  }
  if (lastAccessContention) throw lastAccessContention;
  throw new CommandUnavailableError('deadline', partition);
}
