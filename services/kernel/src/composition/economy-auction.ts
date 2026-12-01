import type { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../access/gates/economy-admission.ts';
import { ConfigError } from '../commerce/config.ts';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { EconomyAuctionPort } from '../economy/auction-routes.ts';
import { createAuctionStore } from '../economy/auction/store.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import type { MarketStoreDatabase } from '../economy/storage/market-store.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { readEconomyMarketConfig } from './economy-market.ts';

type MarketHome = Pick<NonNullable<ReturnType<typeof readEconomyMarketConfig>>, 'itemHomeId' | 'feeAccountId'>;
const maxInteger = (1n << 63n) - 1n;
const ownerBudget = 2_000;

function configuredInteger(env: NodeJS.ProcessEnv, key: string, fallback: string, minimum: bigint, maximum: bigint) {
  const text = env[key] ?? fallback;
  if (!/^(0|[1-9][0-9]{0,18})$/.test(text)) throw new ConfigError(key);
  const value = BigInt(text);
  if (value < minimum || value > maximum) throw new ConfigError(key);
  return value;
}

export function readEconomyAuctionConfig(env: NodeJS.ProcessEnv, market?: MarketHome) {
  if (env.NODE_ENV !== 'development') return;
  const mode = env.KERNEL_ECONOMY_AUCTION_MODE;
  const configuredAssets = env.KERNEL_ECONOMY_AUCTION_ASSET_IDS;
  if (
    mode === undefined &&
    configuredAssets === undefined &&
    env.KERNEL_ECONOMY_AUCTION_FEE_BPS === undefined &&
    env.KERNEL_ECONOMY_AUCTION_POLICY_VERSION === undefined
  )
    return;
  if (mode !== 'test') throw new ConfigError('KERNEL_ECONOMY_AUCTION_MODE');
  if (!market) throw new ConfigError('KERNEL_ECONOMY_MARKET_ITEM_HOME_ID');
  const assetIds = (configuredAssets ?? 'points').split(',').map((id) => id.trim());
  if (!assetIds.every(isEconomyBookId) || new Set(assetIds).size !== assetIds.length)
    throw new ConfigError('KERNEL_ECONOMY_AUCTION_ASSET_IDS');
  const feeBps = configuredInteger(env, 'KERNEL_ECONOMY_AUCTION_FEE_BPS', '0', 0n, 10_000n);
  const policyVersion = configuredInteger(env, 'KERNEL_ECONOMY_AUCTION_POLICY_VERSION', '1', 1n, maxInteger);
  return { ...market, mode, assetIds, feeBps, policyVersion };
}

export type EconomyAuctionBinding = NonNullable<ReturnType<typeof readEconomyAuctionConfig>> & {
  bookId: string;
  node: string;
};

function requestDatabase(pool: Pool, deadline?: number): MarketStoreDatabase {
  return {
    read: (work) => withBoundedReadConnection(pool, deadline ?? Date.now() + ownerBudget, work),
    transaction: (work) =>
      withBoundedCommandConnection(pool, deadline ?? Date.now() + ownerBudget, async (client) => {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      }),
  };
}

function auctionValue<Value>(result: { kind: 'ok'; value: Value } | { kind: string }): Value {
  if (result.kind === 'ok' && 'value' in result) return result.value;
  switch (result.kind) {
    case 'source_denied':
      throw new ProblemError('platform_closed');
    case 'recipient_denied':
    case 'not_found':
    case 'asset_missing':
    case 'item_missing':
      throw new ProblemError('not_found');
    case 'operation_conflict':
      throw new ProblemError('idempotency_conflict');
    case 'invalid_request':
    case 'invalid_amount':
    case 'asset_mismatch':
      throw new ProblemError('invalid_request');
    case 'conflict':
    case 'closed':
    case 'expired':
    case 'not_eligible':
    case 'item_reserved':
    case 'insufficient_funds':
      throw new ProblemError('conflict');
    default:
      throw new ProblemError('dependency_unavailable');
  }
}

export function createNativeEconomyAuction(pool: Pool, config: EconomyAuctionBinding) {
  const { node, mode, ...storeConfig } = config;
  if (
    (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') ||
    mode !== 'test' ||
    !config.bookId.startsWith('test:') ||
    !node.trim() ||
    node.length > 255
  )
    throw new TypeError('Invalid Economy auction test bindings');

  function storeAt(deadline?: number) {
    return createAuctionStore(requestDatabase(pool, deadline), {
      ...storeConfig,
      admit: (client, parties) => lockNativeEconomyAdmission(client, { node, ...parties }),
    });
  }

  const port: EconomyAuctionPort = {
    bookId: config.bookId,
    itemHomeId: config.itemHomeId,
    async listOpenAuctions(input) {
      return auctionValue(await storeAt(input.deadline).listOpenAuctions(input));
    },
    async listOwnAuctions(input) {
      return auctionValue(await storeAt(input.deadline).listOwnAuctions(input));
    },
    async readAuctionOptions(input) {
      return auctionValue(await storeAt(input.deadline).readAuctionOptions(input));
    },
    async readAuction(input) {
      return auctionValue(await storeAt(input.deadline).readAuction(input));
    },
    async createAuction(input) {
      return auctionValue(await storeAt(input.deadline).createAuction(input));
    },
    async placeBid(input) {
      return auctionValue(await storeAt(input.deadline).placeBid(input));
    },
    async cancelAuction(input) {
      return auctionValue(await storeAt(input.deadline).cancelAuction(input));
    },
  };
  return { port, sweep: (limit: number) => storeAt().sweep(limit) };
}
