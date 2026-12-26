import { createHash } from 'node:crypto';
import { isEconomyBookId } from '../contract.ts';
import { createEconomyLedger } from '../ledger.ts';
import { marketTradeStatus, type MarketTrade } from '../market/trade.ts';
import { createItemCustody } from '../storage/item-custody.ts';
import type { ItemReservationReleaseWork } from '../storage/item-custody-work.ts';
import { decodeMarketRecord } from '../storage/market-codec.ts';
import { createNativeMarket } from '../storage/market-runner.ts';
import type { MarketStoreDatabase } from '../storage/market-store.ts';
import type {
  AuctionBidReceipt,
  AuctionCommand,
  AuctionConfig,
  AuctionFeeAmounts,
  AuctionLocator,
  AuctionOptions,
  AuctionPage,
  AuctionPageInput,
  AuctionQuery,
  AuctionResult,
  AuctionSettlement,
  AuctionStatus,
  AuctionViewer,
  AuctionView,
  OpenAuctionInput,
  PlaceAuctionBidInput,
} from './contract.ts';
import {
  auctionRecords,
  nativeMillis,
  type AuctionRow,
  type BidRow,
  type ProjectedAuction,
  type RankedBid,
} from './records.ts';

const maxInt64 = (1n << 63n) - 1n;
const maxNativeDate = 253402300799999n;
const settlementWindow = 2n * 60_000n;
const basisPoints = 10_000n;
const workerPage = 16;
const pageLimit = 100;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const issuer = '00000000-0000-0000-0000-000000000000';
const nativeId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const auctionIdPattern = /^[0-9a-f]{64}$/;
const commandId = /^[\x20-\x7e]{1,255}$/;

type CloseState = 'waiting' | 'settling' | 'no_sale' | 'cancelled';
type Sweep = Readonly<{ closed: number; released: number; deferred: number }>;

function ok<T>(value: T): AuctionResult<T> {
  return { kind: 'ok', value };
}

function positive(value: string, maximum = maxInt64): bigint | null {
  if (!/^[1-9][0-9]{0,18}$/.test(value)) return null;
  const parsed = BigInt(value);
  return parsed <= maximum ? parsed : null;
}

function validAccount(accountId: string): boolean {
  return uuid.test(accountId) && accountId !== issuer;
}

function operationDigest(values: readonly string[]): string {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

function validCommand(input: AuctionCommand): boolean {
  return validAccount(input.accountId) && commandId.test(input.operationId);
}

function feeAmounts(amount: string, feeBps: string): AuctionFeeAmounts {
  const gross = BigInt(amount);
  const fee = (gross * BigInt(feeBps)) / basisPoints;
  return { amount, feeAmount: fee.toString(), sellerAmount: (gross - fee).toString() };
}

function bidReceipt(auctionId: string, bidId: string, amount: string, feeBps: string): AuctionBidReceipt {
  return { auctionId, bidId, ...feeAmounts(amount, feeBps) };
}

function auctionView(row: ProjectedAuction, accountId: string, now: bigint): AuctionView {
  const {
    auctionId,
    itemId,
    generation,
    closesAt,
    openingAmount,
    assetId,
    scale,
    feePolicyVersion,
    feeBps,
    feeAccountId,
  } = row;
  const isSeller = row.sellerId === accountId;
  const accepting = offerIsOpen(row, now);
  let custodyReleaseStatus: AuctionView['custodyReleaseStatus'] = !isSeller
    ? null
    : row.custodyReceipt !== null
      ? 'released'
      : row.custodyPending
        ? 'pending'
        : null;
  let settlement: AuctionSettlement | null = null;
  let status: AuctionStatus = row.state === 'open' ? (accepting ? 'open' : 'closing') : 'settling';
  if (row.state === 'no_sale' || row.state === 'cancelled') status = row.state;
  if (row.tradePayload !== null) {
    const trade = decodeMarketRecord<MarketTrade>(row.tradePayload);
    const tradeStatus = marketTradeStatus(trade);
    if (tradeStatus === 'completed') status = 'sold';
    if (tradeStatus === 'aborted') {
      status = 'no_sale';
      if (isSeller && trade.receipts.release_item) custodyReleaseStatus = 'released';
    }
    if (isSeller || row.ownBidId === row.winningBidId) {
      const { units, feeUnits, sellerUnits } = trade.terms.price;
      settlement = {
        tradeId: trade.buyer.tradeId,
        status: tradeStatus,
        amount: units.toString(),
        feeAmount: feeUnits.toString(),
        sellerAmount: sellerUnits.toString(),
      };
    }
  }
  const ownStatus =
    row.ownBidState === 'won'
      ? settlement?.status === 'aborted'
        ? 'refunded'
        : 'won'
      : row.ownBidState === 'refunded'
        ? 'refunded'
        : row.state === 'open'
          ? 'accepted'
          : 'lost';
  return {
    auctionId,
    itemId,
    itemName: row.itemName,
    generation,
    closesAt,
    openingAmount,
    assetId,
    scale,
    feePolicyVersion,
    feeBps,
    feeAccountId,
    status,
    isSeller,
    custodyReleaseStatus,
    canBid: accepting && !isSeller && accountId !== feeAccountId,
    canCancel: accepting && isSeller && row.sequence === '0',
    ownBid:
      row.ownBidId === null || row.ownAmount === null
        ? null
        : { bidId: row.ownBidId, status: ownStatus, ...feeAmounts(row.ownAmount, row.feeBps) },
    settlement,
  };
}

function databaseAt(tx: AuctionQuery): MarketStoreDatabase {
  return { read: (work) => work(tx), transaction: (work) => work(tx) };
}

async function rollbackRejected<T>(tx: AuctionQuery, work: () => Promise<AuctionResult<T>>): Promise<AuctionResult<T>> {
  await tx.query('SAVEPOINT auction_effect');
  const result = await work();
  if (result.kind !== 'ok') await tx.query('ROLLBACK TO SAVEPOINT auction_effect');
  await tx.query('RELEASE SAVEPOINT auction_effect');
  return result;
}

function reserveId(bidId: string): string {
  return operationDigest(['auction-hold', bidId]);
}

function allocation(accountId: string, assetId: string, bidId: string) {
  return { accountId, assetId, holdId: reserveId(bidId), purpose: 'market_trade' as const, reference: bidId };
}

function itemReservation(
  config: AuctionConfig,
  auction: Pick<AuctionRow, 'auctionId' | 'itemId' | 'generation' | 'sellerId'>,
) {
  return {
    homeId: config.itemHomeId,
    holderId: auction.sellerId,
    itemId: auction.itemId,
    generation: BigInt(auction.generation),
    reservationId: auction.auctionId,
  };
}

function offerIsOpen(auction: AuctionRow, now: bigint): boolean {
  return auction.state === 'open' && now < BigInt(auction.closesAt);
}

function settlementInput(config: AuctionConfig, auction: AuctionRow, bid: BidRow, now: bigint) {
  return {
    item: itemReservation(config, auction),
    listingId: auction.auctionId,
    price: {
      ledgerBookId: config.bookId,
      assetId: auction.assetId,
      units: BigInt(bid.amount),
      feeAccountId: auction.feeAccountId,
      policyVersion: BigInt(auction.feePolicyVersion),
      feeBps: BigInt(auction.feeBps),
    },
    buyer: { tradeId: bid.bidId, buyerId: bid.bidderId, prepareUntil: now + settlementWindow },
    fundingReservationId: reserveId(bid.bidId),
  };
}

/** The auction, its held funds and Market handoff share the installed test book transaction. */
export function createAuctionStore(database: MarketStoreDatabase, config: AuctionConfig) {
  const { bookId, itemHomeId, assetIds, feeAccountId, feeBps, policyVersion, admit } = config;
  if (
    !bookId.startsWith('test:') ||
    ![bookId, itemHomeId, ...assetIds].every(isEconomyBookId) ||
    !validAccount(feeAccountId) ||
    assetIds.length < 1 ||
    assetIds.length > pageLimit ||
    new Set(assetIds).size !== assetIds.length ||
    feeBps < 0n ||
    feeBps > basisPoints ||
    policyVersion <= 0n ||
    policyVersion > maxInt64
  )
    throw new TypeError('Invalid test item auction bindings');

  const keys = [bookId, itemHomeId];
  const marketAt = (tx: AuctionQuery) => createNativeMarket(databaseAt(tx), { bookId, itemHomeId });
  const ledgerAt = (tx: AuctionQuery) => createEconomyLedger(databaseAt(tx), bookId);

  async function list(input: AuctionPageInput, own: boolean): Promise<AuctionResult<AuctionPage>> {
    const { accountId, limit, after } = input;
    if (
      !validAccount(accountId) ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > pageLimit ||
      (after !== null && (positive(after[0], maxNativeDate) === null || !auctionIdPattern.test(after[1])))
    )
      return { kind: 'invalid_request' };
    return database.transaction<AuctionResult<AuctionPage>>(async (tx) => {
      const admitted = await admit(tx, { accountId });
      if (admitted !== 'allowed') return { kind: admitted };
      const now = await nativeMillis(tx);
      const rows = await auctionRecords(tx, config).listViews(accountId, own, limit + 1, after, now);
      const last = rows.length > limit ? rows[limit - 1]! : null;
      return ok({
        auctions: rows.slice(0, limit).map((row) => auctionView(row, accountId, now)),
        after: last === null ? null : [last.closesAt, last.auctionId],
      });
    });
  }

  async function writeDecision(
    tx: AuctionQuery,
    auction: AuctionRow,
    state: 'awarded' | 'no_sale' | 'cancelled',
    now: bigint,
    bidId: string | null = null,
  ) {
    await tx.query(
      `UPDATE economy.auction SET state = $4, decided_at = $5, winning_bid_id = $6,
         refunds_pending = accepted_sequence > 0, custody_pending = $4 IN ('no_sale', 'cancelled')
       WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3`,
      [...keys, auction.auctionId, state, now.toString(), bidId],
    );
  }

  async function noSale(tx: AuctionQuery, auction: AuctionRow): Promise<AuctionResult<CloseState>> {
    await writeDecision(tx, auction, 'no_sale', await nativeMillis(tx));
    return ok('no_sale');
  }

  async function closeAuction(auctionId: string): Promise<AuctionResult<CloseState>> {
    if (!auctionIdPattern.test(auctionId)) return { kind: 'invalid_request' };
    return database.transaction<AuctionResult<CloseState>>(async (tx) => {
      const records = auctionRecords(tx, config);
      const auction = await records.lockAuction(auctionId);
      if (auction === null) return { kind: 'not_found' };
      if (auction.state !== 'open') return ok(auction.state === 'awarded' ? 'settling' : auction.state);
      if (offerIsOpen(auction, await nativeMillis(tx))) return ok('waiting');

      const seller = await admit(tx, { accountId: auction.sellerId });
      if (seller === 'unavailable') return { kind: 'unavailable' };
      if (seller !== 'allowed') return noSale(tx, auction);
      const market = marketAt(tx);
      const item = itemReservation(config, auction);
      if (!(await market.item.findManagedListingProof({ ...item, bookId, listingId: auctionId })))
        return noSale(tx, auction);

      let after: RankedBid | null = null;
      // A retry starts at the leader again. Only a final decision freezes eligibility and ranking.
      for (;;) {
        const ranked = await records.rank(auctionId, workerPage, after);
        for (const candidate of ranked) {
          const buyer = await admit(tx, { accountId: candidate.bidderId });
          if (buyer === 'unavailable') return { kind: 'unavailable' };
          if (
            buyer !== 'allowed' ||
            !(await market.funds.hasProtectedAllocation({
              buyerId: candidate.bidderId,
              tradeId: candidate.bidId,
              assetId: auction.assetId,
              holdId: reserveId(candidate.bidId),
              units: BigInt(candidate.amount),
            }))
          )
            continue;
          const now = await nativeMillis(tx);
          const retained = await market.market.retainTrade(settlementInput(config, auction, candidate, now));
          if (retained.kind !== 'ok') return { kind: 'unavailable' };
          await records.setBidState(auctionId, candidate.bidId, 'won');
          await writeDecision(tx, auction, 'awarded', now, retained.value.tradeId);
          return ok('settling');
        }
        if (ranked.length < workerPage) return noSale(tx, auction);
        after = ranked[ranked.length - 1]!;
      }
    });
  }

  async function releaseCustody(tx: AuctionQuery, auction: AuctionRow): Promise<AuctionResult<string>> {
    const { auctionId } = auction;
    const work: ItemReservationReleaseWork = {
      kind: 'release_item_reservation',
      id: `market:release_reservation:${auctionId}`,
      bookId,
      listingId: auctionId,
      owner: { kind: 'item', id: itemHomeId },
      reservation: itemReservation(config, auction),
    };
    const claim = { bookId, homeId: itemHomeId, instructionId: work.id, claimId: crypto.randomUUID() };
    // This transaction holds the pending auction row until both owner and source receipts commit.
    const item = createItemCustody(databaseAt(tx), itemHomeId, {
      findIssuedWork: async (request) =>
        request.bookId === claim.bookId &&
        request.homeId === claim.homeId &&
        request.instructionId === claim.instructionId &&
        request.claimId === claim.claimId
          ? work
          : null,
    });
    const released = await item.execute(claim);
    if (released.kind !== 'ok') return { kind: 'unavailable' };
    await tx.query(
      `UPDATE economy.auction SET custody_pending = false, custody_receipt = $4
       WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3`,
      [...keys, auctionId, released.value.receiptId],
    );
    return ok(released.value.receiptId);
  }

  function releaseEffects(auctionId: string): Promise<AuctionResult<number>> {
    return database.transaction<AuctionResult<number>>(async (tx) => {
      const records = auctionRecords(tx, config);
      const auction = await records.lockAuction(auctionId);
      if (auction === null) return { kind: 'not_found' };
      if (auction.state === 'open') return ok(0);
      let effects = 0;
      let custodyFailure: Exclude<AuctionResult<number>, { kind: 'ok' }> | null = null;
      if (auction.custodyPending) {
        const released = await releaseCustody(tx, auction);
        if (released.kind === 'ok') effects++;
        else custodyFailure = released;
      }
      if (!auction.refundsPending) return custodyFailure ?? ok(effects);

      const candidates = await records.refundCandidates(auctionId, workerPage);
      const ledger = ledgerAt(tx);
      for (const bid of candidates) {
        if (bid.bidId === auction.winningBidId) throw new Error('Awarded bid appeared in auction refund work');
        const key = allocation(bid.bidderId, auction.assetId, bid.bidId);
        const prior = await ledger.readAllocation(key);
        if (prior.kind !== 'ok') return prior;
        if (prior.value.amount !== bid.amount || prior.value.status === 'captured')
          return { kind: 'operation_conflict' };
        if (prior.value.status === 'protected') {
          const released = await ledger.releaseAllocation({ ...key, operationId: `auction:refund:${bid.bidId}` });
          if (released.kind !== 'ok') return released;
        }
        await records.setBidState(auctionId, bid.bidId, 'refunded');
        effects++;
      }
      if (candidates.length < workerPage)
        await tx.query(
          'UPDATE economy.auction SET refunds_pending = false WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3',
          [...keys, auctionId],
        );
      return custodyFailure ?? ok(effects);
    });
  }

  return {
    readAuctionOptions({ accountId }: AuctionViewer): Promise<AuctionResult<AuctionOptions>> {
      if (!validAccount(accountId)) return Promise.resolve({ kind: 'invalid_request' });
      return database.transaction<AuctionResult<AuctionOptions>>(async (tx) => {
        const admitted = await admit(tx, { accountId });
        if (admitted !== 'allowed') return { kind: admitted };
        const { rows } = await tx.query<{ assetId: string; scale: number }>(
          `SELECT asset_id AS "assetId", scale FROM economy.asset
           WHERE book_id = $1 AND asset_id = ANY($2::text[]) AND transferable ORDER BY asset_id`,
          [bookId, assetIds],
        );
        return ok({
          assets: rows,
          feeBps: feeBps.toString(),
          feePolicyVersion: policyVersion.toString(),
          feeAccountId,
        });
      });
    },

    listOpenAuctions: (input: AuctionPageInput) => list(input, false),
    listOwnAuctions: (input: AuctionPageInput) => list(input, true),

    readAuction({ accountId, auctionId }: AuctionViewer & AuctionLocator): Promise<AuctionResult<AuctionView>> {
      if (!validAccount(accountId) || !auctionIdPattern.test(auctionId))
        return Promise.resolve({ kind: 'invalid_request' });
      return database.transaction<AuctionResult<AuctionView>>(async (tx) => {
        const admitted = await admit(tx, { accountId });
        if (admitted !== 'allowed') return { kind: admitted };
        const row = await auctionRecords(tx, config).readView(auctionId, accountId);
        if (row === null) return { kind: 'not_found' };
        const now = await nativeMillis(tx);
        if (!offerIsOpen(row, now) && row.sellerId !== accountId && row.ownBidId === null) return { kind: 'not_found' };
        return ok(auctionView(row, accountId, now));
      });
    },

    createAuction(input: OpenAuctionInput): Promise<AuctionResult<AuctionLocator>> {
      const { accountId, operationId, itemId, generation, assetId, openingAmount, closesAt, feePolicyVersion } = input;
      const close = positive(closesAt, maxNativeDate - settlementWindow);
      if (
        !validCommand(input) ||
        ![itemId, assetId].every((id) => nativeId.test(id)) ||
        positive(generation, maxInt64 - 1n) === null ||
        positive(openingAmount) === null ||
        positive(feePolicyVersion) === null ||
        close === null
      )
        return Promise.resolve({ kind: 'invalid_request' });

      return database.transaction<AuctionResult<AuctionLocator>>(async (tx) => {
        const admitted = await admit(tx, { accountId });
        if (admitted !== 'allowed') return { kind: admitted };
        const records = auctionRecords(tx, config);
        const receipt = await records.lockCommand(accountId, 'create', operationId);
        const digest = operationDigest([itemId, generation, assetId, openingAmount, closesAt, feePolicyVersion]);
        if (receipt !== null)
          return receipt.digest === digest ? ok({ auctionId: receipt.auctionId }) : { kind: 'operation_conflict' };
        if (feePolicyVersion !== policyVersion.toString() || close <= (await nativeMillis(tx)))
          return { kind: 'conflict' };
        if (accountId === feeAccountId || !assetIds.includes(assetId)) return { kind: 'invalid_request' };
        const { rows } = await tx.query<{ scale: number }>(
          'SELECT scale FROM economy.asset WHERE book_id = $1 AND asset_id = $2 AND transferable',
          [bookId, assetId],
        );
        const denomination = rows[0];
        if (denomination === undefined) return { kind: 'asset_missing' };

        const auctionId = operationDigest(['auction-listing', ...keys, accountId, operationId]);
        const item = itemReservation(config, { auctionId, itemId, generation, sellerId: accountId });
        return rollbackRejected(tx, async () => {
          const reserved = await marketAt(tx).item.reserveManagedListing({ ...item, bookId, listingId: auctionId });
          if (reserved.kind === 'item_missing' || reserved.kind === 'not_eligible') return { kind: 'not_found' };
          if (reserved.kind !== 'ok' || close <= (await nativeMillis(tx))) return { kind: 'conflict' };
          await tx.query(
            `INSERT INTO economy.auction
               (book_id, item_home_id, auction_id, item_id, generation, seller_id, asset_id, scale, opening_amount,
                closes_at, fee_policy_version, fee_bps, fee_account_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
              ...keys,
              auctionId,
              itemId,
              generation,
              accountId,
              assetId,
              denomination.scale,
              openingAmount,
              closesAt,
              feePolicyVersion,
              feeBps.toString(),
              feeAccountId,
            ],
          );
          await records.saveCommand(accountId, 'create', operationId, digest, auctionId);
          return ok({ auctionId });
        });
      });
    },

    placeBid(input: PlaceAuctionBidInput): Promise<AuctionResult<AuctionBidReceipt>> {
      const { accountId, operationId, auctionId, assetId, amount } = input;
      const units = positive(amount);
      if (!validCommand(input) || !auctionIdPattern.test(auctionId) || !nativeId.test(assetId) || units === null)
        return Promise.resolve({ kind: 'invalid_request' });

      return database.transaction<AuctionResult<AuctionBidReceipt>>(async (tx) => {
        const digest = operationDigest([auctionId, assetId, amount]);
        const records = auctionRecords(tx, config);
        const receipt = await records.lockCommand(accountId, 'bid', operationId);
        if (receipt !== null) {
          const admission = await admit(tx, { accountId });
          if (admission !== 'allowed') return { kind: admission };
          if (receipt.digest !== digest) return { kind: 'operation_conflict' };
          if (receipt.bidId === null || receipt.amount === null) throw new Error('Incomplete auction bid receipt');
          return ok(bidReceipt(receipt.auctionId, receipt.bidId, receipt.amount, receipt.feeBps));
        }
        const auction = await records.lockAuction(auctionId);
        const admitted = await admit(tx, { accountId, ...(auction === null ? {} : { recipientId: auction.sellerId }) });
        if (admitted !== 'allowed') return { kind: admitted };
        if (auction === null) return { kind: 'not_found' };
        if (!offerIsOpen(auction, await nativeMillis(tx))) return { kind: 'conflict' };
        if (assetId !== auction.assetId || accountId === auction.sellerId || accountId === auction.feeAccountId)
          return { kind: 'invalid_request' };

        const previous = await records.activeBid(auctionId, accountId);
        if (units < BigInt(auction.openingAmount) || (previous !== null && units <= BigInt(previous.amount)))
          return { kind: 'invalid_amount' };
        const sequence = BigInt(auction.sequence) + 1n;
        if (sequence > maxInt64) return { kind: 'conflict' };
        const bidId = operationDigest(['auction-bid', ...keys, auctionId, accountId, operationId]);
        const ledger = ledgerAt(tx);
        const key = allocation(accountId, assetId, bidId);

        return rollbackRejected(tx, async () => {
          if (previous !== null) {
            const released = await ledger.releaseAllocation({
              ...allocation(accountId, assetId, previous.bidId),
              operationId: `auction:replace:${bidId}`,
            });
            if (released.kind !== 'ok') return released;
          }
          const held = await ledger.reserve({
            ...key,
            amount,
            operationId: `auction:hold:${bidId}`,
            expiresAt: new Date(Number(BigInt(auction.closesAt) + settlementWindow)).toISOString(),
          });
          if (held.kind !== 'ok') return held;
          const protectedBid = await ledger.allocate({ ...key, amount, operationId: `auction:protect:${bidId}` });
          if (protectedBid.kind !== 'ok') return protectedBid;
          if (!offerIsOpen(auction, await nativeMillis(tx))) return { kind: 'conflict' };

          if (previous !== null) await records.setBidState(auctionId, previous.bidId, 'replaced');
          await tx.query(
            `INSERT INTO economy.auction_bid
               (book_id, item_home_id, auction_id, bid_id, bidder_id, amount, accepted_sequence, closes_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [...keys, auctionId, bidId, accountId, amount, sequence.toString(), auction.closesAt],
          );
          await tx.query(
            'UPDATE economy.auction SET accepted_sequence = $4 WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3',
            [...keys, auctionId, sequence.toString()],
          );
          await records.saveCommand(accountId, 'bid', operationId, digest, auctionId, bidId);
          return ok(bidReceipt(auctionId, bidId, amount, auction.feeBps));
        });
      });
    },

    cancelAuction(input: AuctionCommand & AuctionLocator): Promise<AuctionResult<AuctionLocator>> {
      const { accountId, operationId, auctionId } = input;
      if (!validCommand(input) || !auctionIdPattern.test(auctionId))
        return Promise.resolve({ kind: 'invalid_request' });
      return database.transaction<AuctionResult<AuctionLocator>>(async (tx) => {
        const records = auctionRecords(tx, config);
        const receipt = await records.lockCommand(accountId, 'cancel', operationId);
        const digest = operationDigest([auctionId]);
        if (receipt !== null) {
          const admitted = await admit(tx, { accountId });
          if (admitted !== 'allowed') return { kind: admitted };
          return receipt.digest === digest ? ok({ auctionId: receipt.auctionId }) : { kind: 'operation_conflict' };
        }
        const auction = await records.lockAuction(auctionId);
        const admitted = await admit(tx, { accountId });
        if (admitted !== 'allowed') return { kind: admitted };
        if (auction === null || auction.sellerId !== accountId) return { kind: 'not_found' };
        const now = await nativeMillis(tx);
        if (!offerIsOpen(auction, now) || auction.sequence !== '0') return { kind: 'conflict' };
        await writeDecision(tx, auction, 'cancelled', now);
        await records.saveCommand(accountId, 'cancel', operationId, digest, auctionId);
        return ok({ auctionId });
      });
    },

    closeAuction,
    releaseEffects,

    async sweep(limit: number): Promise<Sweep> {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > pageLimit)
        throw new RangeError('Invalid auction sweep limit');
      const ready = await database.read((tx) => auctionRecords(tx, config).ready(limit));
      let closed = 0;
      let released = 0;
      let deferred = 0;
      for (const work of ready) {
        try {
          if (work.kind === 'close') {
            const outcome = await closeAuction(work.auctionId);
            if (outcome.kind === 'ok' && (outcome.value === 'settling' || outcome.value === 'no_sale')) closed++;
            else deferred++;
          } else {
            const outcome = await releaseEffects(work.auctionId);
            if (outcome.kind === 'ok') released += outcome.value;
            else deferred++;
          }
        } catch {
          deferred++;
        }
      }
      return { closed, released, deferred };
    },
  };
}
