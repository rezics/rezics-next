import type { Pool, PoolClient } from 'pg';
import { lockNativeEconomyAdmission } from '../access/gates/economy-admission.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import { BoundedReadDeadlineError, withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { EconomyInventoryPort, EconomyLedger, EconomyResult, EconomyWalletPort } from '../economy/contract.ts';
import { createEconomyLedger, type EconomyDatabase } from '../economy/ledger.ts';
import { listInventoryItems } from '../economy/storage/item-custody.ts';
import { ProblemError } from '../http/problem-error.ts';

const budgetMillis = 2_000;

async function classify<T>(run: () => Promise<EconomyResult<T>>): Promise<EconomyResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (
      error instanceof BoundedReadDeadlineError ||
      classifyUnavailability(error) !== undefined ||
      (typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE'].some((code) => code === error.code))
    ) {
      return { kind: 'unavailable' };
    }
    throw error;
  }
}

export function createNativeEconomyDatabase(pool: Pool, requestDeadline = Number.POSITIVE_INFINITY): EconomyDatabase {
  const deadline = () => Math.min(requestDeadline, Date.now() + budgetMillis);
  return {
    transaction: (work) =>
      classify(() =>
        withBoundedCommandConnection(pool, deadline(), async (client) => {
          await client.query('BEGIN');
          const result = await work(client);
          await client.query('COMMIT');
          return result;
        }),
      ),
    read: (work) => classify(() => withBoundedReadConnection(pool, deadline(), work)),
  };
}

/** Book-owner storage for test issuance and source-bound settlement. Private HTTP uses the admitted ports below. */
export function createNativeEconomyLedger(pool: Pool, bookId: string): EconomyLedger {
  return createEconomyLedger(createNativeEconomyDatabase(pool), bookId);
}

type Connection = Pick<PoolClient, 'query'>;
type Owner = { bookId: string; node: string };

function admittedEconomy(pool: Pool, { node }: Owner) {
  return function admitted<T>(
    { accountId, recipientId, deadline }: { accountId: string; recipientId?: string; deadline?: number },
    operation: (client: Connection) => Promise<EconomyResult<T>>,
  ): Promise<EconomyResult<T>> {
    return createNativeEconomyDatabase(pool, deadline).transaction<T>(async (client) => {
      const admission = await lockNativeEconomyAdmission(client, {
        node,
        accountId,
        ...(recipientId === undefined ? {} : { recipientId }),
      });
      if (admission === 'unavailable') return { kind: 'unavailable' };
      if (admission === 'source_denied') throw new ProblemError('platform_closed');
      if (admission === 'recipient_denied') throw new ProblemError('not_found');
      return operation(client);
    });
  };
}

// The closed-over connection retains the owner locks until the outer commit.
function ledgerOn(client: Connection, bookId: string) {
  return createEconomyLedger({ transaction: (work) => work(client), read: (work) => work(client) }, bookId);
}

export function createNativeEconomyInventory(
  pool: Pool,
  config: Owner & { itemHomeId?: string },
): EconomyInventoryPort {
  const { bookId, itemHomeId } = config;
  const admitted = admittedEconomy(pool, config);
  return {
    bookId,
    ...(itemHomeId === undefined ? {} : { itemHomeId }),
    listItems: (input) =>
      admitted(input, (client) => {
        if (!itemHomeId) throw new ProblemError('dependency_unavailable');
        return listInventoryItems(client, itemHomeId, bookId, input);
      }),
    listBalances: (input) => admitted(input, (client) => ledgerOn(client, bookId).listInventoryBalances(input)),
  };
}

export function createNativeEconomyWallet(pool: Pool, config: Owner): EconomyWalletPort {
  const request = admittedEconomy(pool, config);
  function admitted<T>(
    parties: { accountId: string; recipientId?: string },
    operation: (ledger: EconomyWalletPort) => Promise<EconomyResult<T>>,
  ): Promise<EconomyResult<T>> {
    return request(parties, (client) => operation(ledgerOn(client, config.bookId)));
  }
  return {
    listBalances: (input) => admitted({ accountId: input.accountId }, (ledger) => ledger.listBalances(input)),
    readBalance: (input) => admitted({ accountId: input.accountId }, (ledger) => ledger.readBalance(input)),
    readStatement: (input) => admitted({ accountId: input.accountId }, (ledger) => ledger.readStatement(input)),
    readStatementEntry: (input) =>
      admitted({ accountId: input.accountId }, (ledger) => ledger.readStatementEntry(input)),
    transfer: (input) =>
      admitted({ accountId: input.accountId, recipientId: input.recipientId }, (ledger) => ledger.transfer(input)),
  };
}
