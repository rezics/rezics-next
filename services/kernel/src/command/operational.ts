import { transactionQueries } from '../database/transaction-queries.ts';
import type { Pool, PoolClient } from 'pg';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import share from '../access/account-share.sql';
import { AccessUnavailableError, classifyUnavailability, CommandUnavailableError } from '../access/unavailable.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import { deadlineFor } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import type { WorkClient, WorkIntent } from '../work/client.ts';
import {
  DEFAULT_REQUEST_DEADLINE_MS,
  hasLiveCommandTransaction,
  mintReadTime,
  releaseOperationalTime,
  withOperationalAttempt,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandAuthorization,
  type CommandTransaction,
  type PrincipalCommandIdentity,
} from './command.ts';
import { enterCommandGate } from './gate.ts';
import fence from './operational-fence.sql';
import type { SelectedExecutionPhase, WorkExecutionOriginal } from './execution-contract.ts';

const operational = Symbol('operational');
export type OperationalTransaction = Pick<PoolClient, 'query'> & { readonly [operational]: true };
type CommonOptions = {
  partition: number;
  kind: string;
  accounts: readonly string[];
  workClient: WorkClient;
  deadline?: number;
  /** Bound source-side continuation attempts for owners that report one finite native operation. */
  attemptLimit?: number;
  /** Exact in-memory declaration for a single accounted native operation. */
  admission?: object;
  /** Trusted service configuration only. */
  clock?: () => Date;
  /** Separate native History producer admission. Existing callers keep their ordinary behaviour. */
  operationalHistory?: true | WorkExecutionOriginal;
  /** Private phase capability issued only by the authentic selected invocation runner. */
  selectedRuntime?: SelectedExecutionPhase;
  /** Trusted transaction observation; callbacks cannot replace persistence. */
  transactionObservation?: {
    beforeCommit(): void | Promise<void>;
    afterRollback(): void | Promise<void>;
  };
};
export type OperationalOptions = CommonOptions &
  (
    | (Extract<PrincipalCommandIdentity, { basis: { clientId: string } }> & {
        mode: 'request';
        authorization: CommandAuthorization;
      })
    | { mode: 'work-step'; principal?: never; basis?: never; authorization?: never }
  );
type Live = {
  client: PoolClient;
  pool: Pool;
  workClient: WorkClient;
  accounts: readonly string[];
  deadline: number;
  partition: number;
  mode: OperationalOptions['mode'];
  kind: string;
  admission?: object;
};
const live = new WeakMap<OperationalTransaction, Live>();

export function hasLiveOperationalTransaction(tx: Pick<PoolClient, 'query'>): tx is OperationalTransaction {
  const state = live.get(tx as OperationalTransaction);
  return state !== undefined && Date.now() < state.deadline;
}

/** Hold the account against deletion until the owning command commits or rolls back.
 * Call before creating per-account state; this does not replace command authorization.
 */
export async function shareAccount(tx: CommandTransaction, accountId: string): Promise<'active'> {
  if (!hasLiveCommandTransaction(tx)) throw new LifecycleDeniedError();
  return holdAccount(tx, accountId);
}

/** The same terminal fence, without lending operational work command authority. */
export async function fenceOperationalAccount(tx: OperationalTransaction, accountId: string): Promise<'active'> {
  if (!hasLiveOperationalTransaction(tx)) throw new LifecycleDeniedError();
  return holdAccount(tx, accountId);
}

async function holdAccount(tx: CommandTransaction, accountId: string): Promise<'active'> {
  const route = routeOf(accountId);
  if (route === null) throw new LifecycleDeniedError();
  // The owner reserves one lock statement. Keep the compiled wire and original
  // bind types when a cold Reylo runner would first probe the database schema.
  const [account] = (
    await tx.query<{ state: string; fenced: boolean }>(share['~standard'].query.text, [route, accountId])
  ).rows;
  if (!account || account.state !== 'active' || account.fenced) throw new LifecycleDeniedError();
  return 'active';
}

/** Confirms the exact accounting declaration attached to this live native home. */
export function hasOperationalAdmission(
  tx: Pick<PoolClient, 'query'>,
  admission: object,
): tx is OperationalTransaction {
  const state = live.get(tx as OperationalTransaction);
  return state !== undefined && state.admission === admission && hasLiveOperationalTransaction(tx);
}

/** Server-only executor resources. The transaction remains the only usable query client. */
export function currentOperationalResources(tx: OperationalTransaction): Readonly<Omit<Live, 'client'>> {
  const state = live.get(tx);
  if (!state || !hasLiveOperationalTransaction(tx)) throw new TypeError('No live operational transaction');
  return Object.freeze({
    pool: state.pool,
    workClient: state.workClient,
    accounts: state.accounts,
    deadline: state.deadline,
    partition: state.partition,
    mode: state.mode,
    kind: state.kind,
  });
}

/** Input is a consumer-owned locator object, including the fenced accounts. */
export async function enqueueIntent(tx: OperationalTransaction, intent: WorkIntent): Promise<void> {
  const state = live.get(tx);
  if (!state || !hasLiveOperationalTransaction(tx)) throw new TypeError('No live operational transaction');
  if (
    !Array.isArray(intent.input.accounts) ||
    intent.input.accounts.length !== state.accounts.length ||
    [...intent.input.accounts].sort().some((id, index) => id !== state.accounts[index])
  )
    throw new TypeError('Operational intent must name exactly its fenced accounts');
  const execution = state.workClient.executionContract;
  if (!execution) throw new TypeError('Kernel execution contract is not bound to the WorkClient');
  const selectedCapture = execution.work.selectedEnqueue(tx, intent);
  const historyCapture = execution.history.enqueueCapture(tx, intent);
  const capture =
    selectedCapture || historyCapture
      ? (created: boolean) => {
          historyCapture?.(created);
          selectedCapture?.(created);
        }
      : undefined;
  await execution.work.enqueue(state.workClient, state.client, intent, capture);
}

const remaining = (deadline: number) => Math.max(1, Math.floor(deadline - Date.now()));
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Derived records and their DBOS intent commit together, without command effects. */
export async function runOperationalTransaction<T>(
  pool: Pool,
  options: OperationalOptions,
  body: (tx: OperationalTransaction) => Promise<T>,
): Promise<T> {
  const { partition, kind } = options;
  const unavailable = (reason: CommandUnavailableError['reason']) =>
    Object.assign(new CommandUnavailableError(reason, partition), { operationKind: kind });
  if (typeof kind !== 'string' || !/^[\x20-\x7e]{1,255}$/.test(kind))
    throw new TypeError('Operation kind must contain 1 to 255 printable ASCII characters');
  if (!Number.isInteger(partition) || partition < 0 || partition > 4095) throw new RangeError('Invalid partition');
  if (
    !Array.isArray(options.accounts) ||
    options.accounts.length > 2 ||
    options.accounts.some((id) => routeOf(id) === null) ||
    new Set(options.accounts).size !== options.accounts.length
  )
    throw new TypeError(`Invalid accounts for ${kind}`);
  const execution = options.workClient.executionContract;
  if (!execution) throw new TypeError('Kernel execution contract is not bound to the WorkClient');
  const accounts = Object.freeze([...options.accounts].sort());
  if (options.mode !== 'request' && options.mode !== 'work-step') throw new TypeError('Invalid operational mode');
  const authorization = options.authorization;
  if (
    options.mode === 'request' &&
    (!authorization ||
      options.principal?.kind !== 'account' ||
      routeOf(options.principal.id) === null ||
      !options.basis?.clientId ||
      'actorAccountId' in options.basis ||
      'receipt' in options ||
      authorization.resource.route >>> 4 !== partition)
  )
    throw new TypeError(`Invalid request identity for ${kind}`);
  if (options.mode === 'work-step' && (authorization || options.principal || options.basis))
    throw new TypeError('Work steps have no actor or authorization');
  if (options.admission !== undefined && (typeof options.admission !== 'object' || options.admission === null))
    throw new TypeError(`Invalid native work admission for ${kind}`);
  if (options.admission !== undefined && options.mode !== 'work-step')
    throw new TypeError(`Native work admission is restricted to work steps for ${kind}`);
  const basis =
    options.mode === 'request'
      ? Object.freeze({
          actorAccountId: options.principal.id,
          clientId: options.basis.clientId,
          requestedBy: options.basis.requestedBy,
        })
      : null;
  const selected = options.selectedRuntime ? execution.work.openSelectedPhase(pool, options) : undefined;
  const deadline = selected?.deadline ?? options.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const attemptLimit = options.attemptLimit ?? Number.MAX_SAFE_INTEGER;
  if (!Number.isSafeInteger(attemptLimit) || attemptLimit < 1) throw new TypeError(`Invalid attempt limit for ${kind}`);
  // One original, Pool and absolute deadline across contention. Attempt count is a static bound.
  const historyOriginal = options.operationalHistory
    ? execution.work.claimOriginal(
        options.operationalHistory === true
          ? execution.work.openOriginal(pool, deadline, options.workClient)
          : options.operationalHistory,
        pool,
        options.workClient,
        deadline,
      )
    : undefined;
  let contentionAttempts = 0;
  let lastAccessContention: AccessUnavailableError | undefined;
  let attempts = 0;
  while (Date.now() < deadline && attempts < attemptLimit) {
    attempts++;
    let time: AuthoritativeTime | undefined;
    try {
      if (historyOriginal) execution.work.debitAttempt(historyOriginal);
      const gate = await enterCommandGate(pool, partition, deadline);
      if (gate.status !== 'acquired') throw unavailable(gate.status);
      try {
        // Mint once before Access preparation, holding no connection during preparation.
        time = await withConnection(pool, async (client) => {
          await client.query('BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY');
          try {
            await client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`);
            const minted = await mintReadTime(client, options.clock);
            await client.query('COMMIT');
            return minted;
          } catch (error) {
            await client.query('ROLLBACK').catch((failure: Error) => discardConnection(client, failure));
            throw error;
          }
        });
        const attempt: CommandAttempt = Object.freeze({ partition, basis, time });
        const evidence = await authorization?.prepare?.(attempt);
        if (Date.now() >= deadline) throw unavailable('deadline');
        return await withConnection(pool, async (client) => {
          let active = true;
          const query = new Proxy(client.query, {
            apply(target, _receiver, args) {
              if (!active) throw new TypeError('No live operational transaction');
              if (Date.now() >= deadline) throw unavailable('deadline');
              selected?.query(args[0]);
              return Reflect.apply(target, client, args);
            },
          });
          // Access deadline clients inherit this object and shadow its query method.
          const transport = { ...transactionQueries(client), query, [operational]: true } as const;
          const tx: OperationalTransaction = selected ? Object.freeze(transport) : transport;
          await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
          try {
            return await withOperationalAttempt(tx, attempt, async () => {
              await client.query("SET LOCAL lock_timeout = '200ms'");
              await client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`);
              if (authorization && (await authorization.authorize(tx, attempt, evidence)) !== 'execute')
                throw authorization.denied();
              if (!(await fence.run(tx, { partition_no: partition }))) throw unavailable('fenced');
              if (Date.now() >= deadline) throw unavailable('deadline');
              live.set(tx, {
                client,
                pool,
                workClient: options.workClient,
                accounts,
                deadline,
                partition,
                mode: options.mode,
                kind,
                ...(options.admission ? { admission: options.admission } : {}),
              });
              if (selected) await selected.hold(tx, client);
              if (historyOriginal) {
                execution.work.bindOriginal(tx, historyOriginal);
                execution.history.begin(tx, historyOriginal);
              }
              for (const id of accounts) await fenceOperationalAccount(tx, id);
              selected?.guardBody();
              const value = await body(tx);
              await authorization?.finalize?.(tx, attempt, evidence);
              if (Date.now() >= deadline) throw unavailable('deadline');
              if (selected) await selected.hold(tx, client);
              await execution.history.finalize(tx);
              await options.transactionObservation?.beforeCommit();
              live.delete(tx);
              active = false;
              await client.query(`SET LOCAL statement_timeout = '${remaining(deadline)}ms'`);
              selected?.assertLive();
              await client.query('COMMIT');
              execution.history.finish(tx, true);
              return value;
            });
          } catch (error) {
            await client.query('ROLLBACK').catch((failure: Error) => discardConnection(client, failure));
            await options.transactionObservation?.afterRollback();
            throw error;
          } finally {
            active = false;
            live.delete(tx);
            execution.history.finish(tx, false);
            execution.work.finishTransaction(tx);
            selected?.finish();
          }
        });
      } finally {
        gate.release();
      }
    } catch (error) {
      if (error instanceof Error && Object.isExtensible(error)) Object.assign(error, { operationKind: kind });
      // A selected invocation owns one attempt per phase; contention does not retry this original.
      if (selected) {
        selected.finish();
        throw error;
      }
      if (error instanceof CommandUnavailableError) throw error;
      const reason = classifyUnavailability(error);
      lastAccessContention = error instanceof AccessUnavailableError && reason === 'contention' ? error : undefined;
      if (error instanceof AccessUnavailableError && reason !== 'contention') throw error;
      if (reason === 'deadline') throw unavailable('deadline');
      if (reason === 'contention') {
        if (attempts >= attemptLimit) throw lastAccessContention ?? unavailable('contention');
        if (Date.now() >= deadline) throw lastAccessContention ?? unavailable('contention');
        const maximum = Math.min(100, 5 * 2 ** contentionAttempts++);
        await pause(Math.min(Math.random() * maximum, Math.max(0, deadline - Date.now())));
        continue;
      }
      if (Date.now() >= deadline) throw unavailable('deadline');
      if (reason === 'overloaded') throw unavailable('overloaded');
      throw error;
    } finally {
      if (time) releaseOperationalTime(time);
    }
  }
  throw lastAccessContention ?? unavailable('deadline');
}
