import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader } from '../session/expected-reader';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import {
  giveawaySearch,
  inventorySearch,
  isMarketId,
  isNativeEconomyId,
  isSpotId,
  isWalletRecipientHandle,
  marketSearch,
  walletSearch,
  type EconomyDestination,
} from './address';
import { giveawayRequest, type GiveawayResult } from './giveaways/request';
import { requestGiveaway } from './giveaways/native';
import { shopRequest, type ShopResult } from './asset-shop';
import { requestShop } from './asset-shop-native';
import type { AuctionStatus } from './auction-terms';
import type { ListingRelease } from './listing-release';
import type { TradeStatus } from './trade-terms';
import { readCommand, type CommandOutcome } from './commands';
import {
  readEconomy,
  readEconomyMenuDestinations,
  readSpotSettlements,
  readAuctionStatus,
  readListingRelease,
  readTradeStatus,
  runEconomyCommand,
  type SpotSettlementRead,
  type EconomyPage,
} from './native';
import {
  readWalletFundingIntent,
  readWalletRecipient,
  type FundingReadOutcome,
  type WalletRecipientResult,
} from './wallet-actions';

function inputRecord(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid Economy request');
  return input as Record<string, unknown>;
}

function viewerInput(input: Record<string, unknown>) {
  const { subject } = input;
  const locale = locales.find((entry) => entry === input.locale);
  if (typeof subject !== 'string' || !subject || subject.length > 256 || !locale)
    throw new Error('Invalid Economy viewer');
  return { subject, locale };
}

async function currentAuthorization(expectedSubject: string) {
  setResponseHeader('cache-control', 'private, no-store');
  setResponseHeader('x-robots-tag', 'noindex, nofollow');
  const request = getRequest();
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  return sessionSubject(request) === expectedSubject ? viewerCredential(request) : null;
}

async function expectedAuthorization(request: Request, expectedReader: string) {
  setResponseHeader('cache-control', 'private, no-store');
  setResponseHeader('x-robots-tag', 'noindex, nofollow');
  if (request.headers.has('authorization')) return null;
  return prepareExpectedReader(request, env as Partial<SessionEnv>, {
    expectedReader,
    expectedCredential: request.headers.get('X-CSRF-Token') ?? '',
  });
}

export const readEconomyMenu = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    return { ...viewerInput(input), shopOnly: input.shopOnly === true };
  })
  .handler(async ({ data }): Promise<EconomyDestination[] | null> => {
    try {
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return null;
      return await readEconomyMenuDestinations(
        kernelClient(data.locale, authorization),
        data.subject,
        getRequest().signal,
        data.shopOnly,
      );
    } catch {
      return null;
    }
  });

export const readEconomyPage = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    const address = inputRecord(input.address);
    const search = inputRecord(address.search);
    let destination: EconomyDestination;
    if (address.kind === 'giveaways') destination = { kind: 'giveaways', search: giveawaySearch(search) };
    else if (address.kind === 'wallet') destination = { kind: 'wallet', search: walletSearch(search) };
    else if (address.kind === 'inventory') destination = { kind: 'inventory', search: inventorySearch(search) };
    else if (address.kind === 'market') destination = { kind: 'market', search: marketSearch(search) };
    else throw new Error('Invalid Economy destination');
    const giveawayHost =
      destination.kind === 'giveaways' && typeof input.giveawayHost === 'boolean' ? input.giveawayHost : undefined;
    return { ...viewerInput(input), destination, giveawayHost };
  })
  .handler(async ({ data }): Promise<EconomyPage> => {
    try {
      if (data.giveawayHost !== undefined) {
        const request = getRequest();
        const authorization = await expectedAuthorization(request, data.subject);
        if (!authorization) return { kind: 'denied' };
        return readEconomy(kernelClient(data.locale, authorization), data.subject, data.destination, {
          host: data.giveawayHost,
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
        });
      }
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return { kind: 'denied' };
      return readEconomy(kernelClient(data.locale, authorization), data.subject, data.destination);
    } catch {
      return { kind: 'unavailable' };
    }
  });

export const commitEconomyCommand = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    const command = readCommand(input.command);
    if (!command) throw new Error('Invalid Economy command');
    return { ...viewerInput(input), command };
  })
  .handler(async ({ data }): Promise<CommandOutcome> => {
    try {
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return { kind: 'denied' };
      return runEconomyCommand(kernelClient(data.locale, authorization), data.command);
    } catch (error) {
      return { kind: error instanceof Response && error.status === 403 ? 'denied' : 'uncertain' };
    }
  });

export const readEconomyTransferRecipient = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    if (!isWalletRecipientHandle(input.handle)) throw new Error('Invalid wallet recipient');
    return { ...viewerInput(input), handle: input.handle };
  })
  .handler(async ({ data }): Promise<WalletRecipientResult> => {
    const authorization = await currentAuthorization(data.subject);
    if (!authorization) return { kind: 'denied' };
    return readWalletRecipient(kernelClient(data.locale, authorization), data.handle);
  });

export const readEconomyAuctionStatus = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    if (!isMarketId(input.auctionId)) throw new Error('Invalid auction receipt');
    return { ...viewerInput(input), auctionId: input.auctionId };
  })
  .handler(async ({ data }): Promise<AuctionStatus> => {
    const explicit = getRequest().headers.has('authorization');
    const authorization = await currentAuthorization(data.subject);
    if (!authorization || explicit) return { kind: 'denied' };
    return readAuctionStatus(kernelClient(data.locale, authorization), data.auctionId);
  });

export const readEconomyListingRelease = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    if (!isNativeEconomyId(input.itemId)) throw new Error('Invalid item');
    return { ...viewerInput(input), itemId: input.itemId };
  })
  .handler(async ({ data }): Promise<ListingRelease> => {
    const request = getRequest();
    const authorization = await expectedAuthorization(request, data.subject);
    if (!authorization) return { kind: 'denied' };
    return readListingRelease(
      kernelClient(data.locale, authorization),
      data.itemId,
      AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    );
  });

export const readEconomyTradeStatus = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    if (!isMarketId(input.tradeId)) throw new Error('Invalid trade receipt');
    return { ...viewerInput(input), tradeId: input.tradeId };
  })
  .handler(async ({ data }): Promise<TradeStatus> => {
    const explicit = getRequest().headers.has('authorization');
    const authorization = await currentAuthorization(data.subject);
    if (!authorization || explicit) return { kind: 'denied' };
    return readTradeStatus(kernelClient(data.locale, authorization), data.tradeId);
  });

export const readEconomySpotSettlements = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    const { instrument, order, cursor, revision } = input;
    if (
      !isSpotId(instrument) ||
      !isSpotId(order) ||
      typeof revision !== 'string' ||
      !/^[0-9a-f]{64}$/.test(revision) ||
      (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 4096))
    )
      throw new Error('Invalid fill receipt');
    return { ...viewerInput(input), instrument, order, ...(cursor && { cursor }), revision };
  })
  .handler(async ({ data }): Promise<SpotSettlementRead> => {
    try {
      const explicit = getRequest().headers.has('authorization');
      const authorization = await currentAuthorization(data.subject);
      if (!authorization || explicit) return { kind: 'denied' };
      return readSpotSettlements(kernelClient(data.locale, authorization), data);
    } catch {
      return { kind: 'unavailable' };
    }
  });

export const readEconomyFundingIntent = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    if (!isMarketId(input.intentId)) throw new Error('Invalid test funding reference');
    return { ...viewerInput(input), intentId: input.intentId };
  })
  .handler(async ({ data }): Promise<FundingReadOutcome> => {
    const authorization = await currentAuthorization(data.subject);
    if (!authorization) return { kind: 'denied' };
    return readWalletFundingIntent(kernelClient(data.locale, authorization), data.intentId);
  });

export const accessAssetShop = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    return { ...viewerInput(input), request: v.parse(shopRequest, input.request) };
  })
  .handler(async ({ data }): Promise<ShopResult> => {
    try {
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return { kind: 'denied' };
      return requestShop(kernelClient(data.locale, authorization), data.request, getRequest().signal);
    } catch (error) {
      if (error instanceof Response && error.status === 403) return { kind: 'denied' };
      return { kind: 'key' in data.request ? 'uncertain' : 'unavailable' };
    }
  });

export const accessGiveaway = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    return { ...viewerInput(input), request: v.parse(giveawayRequest, input.request) };
  })
  .handler(async ({ data }): Promise<GiveawayResult> => {
    try {
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return { kind: 'denied' };
      return await requestGiveaway(kernelClient(data.locale, authorization), data.request, getRequest().signal);
    } catch (error) {
      if (error instanceof Response && error.status === 403) return { kind: 'denied' };
      return { kind: data.request.kind === 'download' ? 'unavailable' : 'uncertain' };
    }
  });
