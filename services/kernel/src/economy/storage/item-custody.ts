import type { PoolClient } from 'pg';
import { pg } from '../../database/pg-fragment.ts';
import {
  isEconomyBookId,
  WALLET_BALANCE_PAGE_LIMIT,
  type EconomyPageRequest,
  type EconomyResult,
  type InventoryItem,
  type InventoryItemPage,
} from '../contract.ts';
import type { MarketItemReservationProof, MarketListingProof, MarketTradeAck } from '../market/trade.ts';
import { encodeMarketRecord } from './market-codec.ts';
import type { MarketOwnerProofs, MarketStoreDatabase } from './market-store.ts';
import {
  custodyKey,
  maxItemGeneration,
  readBoundItemWork,
  validItemWorkClaim,
  type ItemCustodyWork,
  type ItemTradeInstruction,
  type ItemWorkClaim,
} from './item-custody-work.ts';
import {
  resolveReleaseItemEvidence,
  validReleaseItemReference,
  type ReleaseItemAuthority,
  type ReleaseItemEvidence,
  type ReleaseItemRegistration,
} from './release-item-eligibility.ts';

type Query = Pick<PoolClient, 'query'>;
type Receipt = MarketTradeAck['receipt'];
type Lookup = Parameters<MarketOwnerProofs['findListingProof']>[0];
type Failure =
  | 'invalid_request'
  | 'item_missing'
  | 'unproved_work'
  | 'conflict'
  | 'not_eligible'
  | 'item_reserved'
  | 'expired'
  | 'out_of_order';
type Result<Value> = Readonly<{ kind: 'ok'; value: Value }> | Readonly<{ kind: Failure }>;

/** Load exact issued work under the installed coordinator's authenticated claim authority. */
export interface ItemCustodyAuthority {
  findIssuedWork(claim: ItemWorkClaim & Readonly<{ homeId: string }>): Promise<ItemCustodyWork | null>;
  releaseItems?: ReleaseItemAuthority;
}

export type CustodiedItem = Readonly<{
  homeId: string;
  itemId: string;
  definitionId: string;
  holderId: string;
  generation: bigint;
  marketable: boolean;
  releaseSource: ReleaseItemEvidence | null;
}>;

type ItemRegistration = Readonly<{ itemId: string; holderId: string; marketable: boolean; definitionId?: string }>;

type ItemReservation = Readonly<{
  bookId: string;
  listingId: string;
  itemId: string;
  holderId: string;
  generation: bigint;
  reservationId: string;
}>;
type ListingReservation = ItemReservation & Readonly<{ protectedUntil: bigint }>;

type ItemRow = Omit<CustodiedItem, 'generation'> & { generation: string };
type ListingRow = Omit<ItemReservation, 'generation'> & {
  generation: string;
  protectedUntil: string | null;
  phase: 'reserved' | 'prepared' | 'fenced' | 'released' | 'delivered';
  tradeId: string | null;
};
type HeldItemListingState = Readonly<{
  itemName: string;
  generation: string;
  marketable: boolean;
  reserved: boolean;
  listingId: string | null;
}>;
type TradePhase = 'prepared' | 'fenced' | 'released' | 'delivered';
type TradeRow = { phase: TradePhase; decidedAt: string | null; matches: boolean };
type ReceiptRow = { receiptId: string; observedGeneration: string | null; matches: boolean };

function ok<Value>(value: Value): Result<Value> {
  return { kind: 'ok', value };
}

function proof(homeId: string, reservation: ItemReservation): MarketItemReservationProof {
  return {
    homeId,
    listingId: reservation.listingId,
    itemId: reservation.itemId,
    holderId: reservation.holderId,
    generation: reservation.generation,
    reservationId: reservation.reservationId,
    marketable: true,
    holderEligible: true,
  };
}

function validReservation(reservation: ItemReservation): boolean {
  return (
    isEconomyBookId(reservation.bookId) &&
    [reservation.listingId, reservation.itemId, reservation.holderId, reservation.reservationId].every((id) =>
      custodyKey.test(id),
    ) &&
    reservation.generation > 0n &&
    reservation.generation < maxItemGeneration
  );
}

function validExpiry(expiry: bigint): boolean {
  return typeof expiry === 'bigint' && expiry > 0n && expiry <= maxItemGeneration;
}

function receiptFrom(row: ReceiptRow): Receipt {
  return row.observedGeneration === null
    ? { receiptId: row.receiptId }
    : { receiptId: row.receiptId, observedGeneration: BigInt(row.observedGeneration) };
}

async function nativeMillis(client: Query): Promise<bigint> {
  const { rows } = await client.query<{ at: string }>(
    'SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint::text AS at',
  );
  return BigInt(rows[0]!.at);
}

async function lockOperation(client: Query, type: 'listing' | 'trade', homeId: string, bookId: string, id: string) {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array('market-item', $1::text, $2::text, $3::text, $4::text)::text, 0))`,
    [type, homeId, bookId, id],
  );
}

function createItemFragments() {
  // An issuer can supply a group. Otherwise copies of one release share its source identity.
  const definition = pg`COALESCE(item.definition_id,
  'release:' || (item.release_source ->> 'packageId') || ':' || (item.release_source ->> 'releaseId'), item.item_id)`;
  // A managed hold has no deadline. Preparation and abort fences outlive a fixed-price offer.
  const heldReservation = pg`LEFT JOIN LATERAL (
  SELECT book_id, listing_id, reservation_id, protected_until, phase
  FROM economy.market_item_listing
  WHERE home_id = item.home_id AND item_id = item.item_id
    AND holder_id = item.holder_id AND generation = item.generation
    AND phase IN ('reserved', 'prepared', 'fenced')
    AND (phase <> 'reserved' OR protected_until IS NULL
      OR protected_until > floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint)
  LIMIT 1
) hold ON true`;
  return { definition, heldReservation };
}
let cachedFragments: ReturnType<typeof createItemFragments> | undefined;
function itemFragments() {
  return (cachedFragments ??= createItemFragments());
}

async function loadItem(client: Query, homeId: string, itemId: string, lock = false): Promise<CustodiedItem | null> {
  const { definition } = itemFragments();
  const query =
    pg`SELECT home_id AS "homeId", item_id AS "itemId", holder_id AS "holderId", generation::text, marketable,
        ${definition} AS "definitionId", release_source AS "releaseSource"
     FROM economy.market_item item WHERE home_id = ${homeId} AND item_id = ${itemId} ${lock ? pg`FOR UPDATE` : pg``}`.compile();
  const { rows } = await client.query<ItemRow>(query.text, query.values);
  const row = rows[0];
  return row ? { ...row, generation: BigInt(row.generation) } : null;
}

const listingColumns = `book_id AS "bookId", listing_id AS "listingId", item_id AS "itemId", holder_id AS "holderId",
    generation::text, reservation_id AS "reservationId", protected_until::text AS "protectedUntil",
    phase, trade_id AS "tradeId"`;

async function loadListing(client: Query, homeId: string, bookId: string, id: string): Promise<ListingRow | null> {
  const { rows } = await client.query<ListingRow>(
    `SELECT ${listingColumns} FROM economy.market_item_listing WHERE home_id = $1 AND book_id = $2 AND listing_id = $3`,
    [homeId, bookId, id],
  );
  return rows[0] ?? null;
}

function saveListing(
  client: Query,
  homeId: string,
  row: ListingRow,
  phase: ListingRow['phase'],
  tradeId = row.tradeId,
) {
  return client.query(
    `UPDATE economy.market_item_listing SET phase = $4, trade_id = $5
     WHERE home_id = $1 AND book_id = $2 AND listing_id = $3`,
    [homeId, row.bookId, row.listingId, phase, tradeId],
  );
}

function matchesListing(
  row: ListingRow,
  claim: Pick<ItemReservation, 'itemId' | 'holderId' | 'generation' | 'reservationId'>,
) {
  return (
    row.itemId === claim.itemId &&
    row.holderId === claim.holderId &&
    row.generation === claim.generation.toString() &&
    row.reservationId === claim.reservationId
  );
}

function matchesItem(item: CustodiedItem, row: ListingRow): boolean {
  return item.marketable && item.holderId === row.holderId && item.generation.toString() === row.generation;
}

async function findReceiptRow(client: Query, homeId: string, work: ItemCustodyWork): Promise<ReceiptRow | null> {
  const { rows } = await client.query<ReceiptRow>(
    `SELECT receipt_id AS "receiptId", observed_generation::text AS "observedGeneration", work = $4::jsonb AS matches
     FROM economy.market_item_receipt WHERE home_id = $1 AND book_id = $2 AND instruction_id = $3`,
    [homeId, work.bookId, work.id, encodeMarketRecord(work)],
  );
  return rows[0] ?? null;
}

function saveReceipt(client: Query, homeId: string, work: ItemCustodyWork, receipt: Receipt) {
  return client.query(
    `INSERT INTO economy.market_item_receipt
       (home_id, book_id, instruction_id, work, receipt_id, observed_generation)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
    [
      homeId,
      work.bookId,
      work.id,
      encodeMarketRecord(work),
      receipt.receiptId,
      receipt.observedGeneration?.toString() ?? null,
    ],
  );
}

function tradeBinding(instruction: ItemTradeInstruction): string {
  return encodeMarketRecord({
    buyerId: instruction.buyerId,
    sellerId: instruction.sellerId,
    item: instruction.item,
    prepareUntil: instruction.prepareUntil,
  });
}

async function findTrade(client: Query, homeId: string, listing: ListingRow, instruction: ItemTradeInstruction) {
  const { rows } = await client.query<TradeRow>(
    `SELECT phase, decided_at::text AS "decidedAt", (listing_id = $4 AND binding = $5::jsonb) AS matches
     FROM economy.market_item_trade WHERE home_id = $1 AND book_id = $2 AND trade_id = $3`,
    [homeId, listing.bookId, instruction.tradeId, listing.listingId, tradeBinding(instruction)],
  );
  return rows[0];
}

async function saveTrade(
  client: Query,
  homeId: string,
  listing: ListingRow,
  instruction: ItemTradeInstruction,
  prior: TradeRow | undefined,
  phase: TradePhase,
) {
  const decisionAt = instruction.decision?.at.toString() ?? null;
  if (prior) {
    await client.query(
      `UPDATE economy.market_item_trade SET phase = $4, decided_at = $5
       WHERE home_id = $1 AND book_id = $2 AND trade_id = $3`,
      [homeId, listing.bookId, instruction.tradeId, phase, decisionAt],
    );
    return;
  }
  await client.query(
    `INSERT INTO economy.market_item_trade (home_id, book_id, trade_id, listing_id, binding, phase, decided_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
    [homeId, listing.bookId, instruction.tradeId, listing.listingId, tradeBinding(instruction), phase, decisionAt],
  );
}

async function applyItemTrade(
  client: Query,
  homeId: string,
  item: CustodiedItem,
  listing: ListingRow,
  instruction: ItemTradeInstruction,
): Promise<Result<bigint | null>> {
  const trade = await findTrade(client, homeId, listing, instruction);
  if ((trade && !trade.matches) || (listing.tradeId !== null && listing.tradeId !== instruction.tradeId))
    return { kind: 'conflict' };

  switch (instruction.kind) {
    case 'prepare_item': {
      if (trade || listing.phase !== 'reserved' || !matchesItem(item, listing)) return { kind: 'out_of_order' };
      const now = await nativeMillis(client);
      if (
        now >= instruction.prepareUntil ||
        (listing.protectedUntil !== null && instruction.prepareUntil > BigInt(listing.protectedUntil))
      )
        return { kind: 'expired' };
      await saveTrade(client, homeId, listing, instruction, trade, 'prepared');
      await saveListing(client, homeId, listing, 'prepared', instruction.tradeId);
      return ok(null);
    }
    case 'fence_item_abort': {
      if ((trade && trade.phase !== 'prepared') || listing.phase === 'delivered') return { kind: 'out_of_order' };
      await saveTrade(client, homeId, listing, instruction, trade, 'fenced');
      if (listing.phase !== 'released') await saveListing(client, homeId, listing, 'fenced', instruction.tradeId);
      return ok(null);
    }
    case 'release_item': {
      if (
        trade?.phase !== 'fenced' ||
        trade.decidedAt !== instruction.decision!.at.toString() ||
        (listing.phase !== 'fenced' && listing.phase !== 'released')
      )
        return { kind: 'out_of_order' };
      const localFence = instruction.prerequisites[0]!;
      const { rowCount } = await client.query(
        `SELECT 1 FROM economy.market_item_receipt
         WHERE home_id = $1 AND book_id = $2 AND instruction_id = $3 AND receipt_id::text = $4`,
        [homeId, listing.bookId, localFence.instructionId, localFence.receiptId],
      );
      if (rowCount !== 1) return { kind: 'unproved_work' };
      await saveTrade(client, homeId, listing, instruction, trade, 'released');
      if (listing.phase !== 'released') await saveListing(client, homeId, listing, 'released');
      return ok(null);
    }
    case 'deliver_item': {
      if (trade?.phase !== 'prepared' || listing.phase !== 'prepared' || !matchesItem(item, listing))
        return { kind: 'out_of_order' };
      const { rows } = await client.query<{ generation: string }>(
        `UPDATE economy.market_item SET holder_id = $3, generation = generation + 1
         WHERE home_id = $1 AND item_id = $2 RETURNING generation::text`,
        [homeId, listing.itemId, instruction.buyerId],
      );
      await saveTrade(client, homeId, listing, instruction, trade, 'delivered');
      await saveListing(client, homeId, listing, 'delivered');
      return ok(BigInt(rows[0]!.generation));
    }
  }
}

/** Resolve the holder, current generation, reservation and manageable listing in one statement snapshot. */
export async function listInventoryItems(
  client: Query,
  homeId: string,
  bookId: string,
  input: EconomyPageRequest & { itemId?: string },
): Promise<EconomyResult<InventoryItemPage>> {
  const { accountId, after, limit, itemId } = input;
  if (
    !custodyKey.test(homeId) ||
    !isEconomyBookId(bookId) ||
    !custodyKey.test(accountId) ||
    (after !== undefined && !custodyKey.test(after)) ||
    (itemId !== undefined && (after !== undefined || !custodyKey.test(itemId))) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > WALLET_BALANCE_PAGE_LIMIT
  )
    return { kind: 'invalid_operation' };
  const { definition, heldReservation } = itemFragments();
  // Exact owner lookup only. Each generation has at most one delivered listing.
  // Disclose the viewer's own sides of recent transfers in this book, never a counterparty.
  const transfers = itemId
    ? pg`
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'generation', (delivered.generation + 1)::text,
      'received', trade.binding->>'buyerId'=item.holder_id,
      'decidedAt', trade.decided_at::text
    ) ORDER BY delivered.generation DESC), '[]'::jsonb)
     FROM economy.market_item_listing delivered
     JOIN economy.market_item_trade trade USING(home_id,book_id,listing_id,trade_id)
     WHERE delivered.home_id=item.home_id AND delivered.item_id=item.item_id
       AND delivered.book_id=${bookId} AND delivered.phase='delivered' AND trade.phase='delivered'
       AND delivered.generation >= item.generation-8 AND delivered.generation < item.generation
       AND item.holder_id IN (trade.binding->>'buyerId', trade.binding->>'sellerId')
    ) AS transfers,`
    : pg``;
  const query = pg`WITH page AS MATERIALIZED (
          SELECT home_id, item_id, holder_id, generation, marketable, definition_id, release_source
          FROM economy.market_item
          WHERE home_id = ${homeId} AND holder_id = ${accountId} AND ${itemId ? pg`item_id=${itemId}` : pg`item_id > ${after ?? ''}`}
          ORDER BY item_id LIMIT ${limit + 1}
        )
        SELECT item.item_id AS "itemId", ${definition} AS "definitionId",
          item.generation::text, item.marketable, hold.listing_id IS NOT NULL AS reserved,
          offer.listing_id AS "listingId",
          ${transfers}
          CASE WHEN item.release_source IS NOT NULL THEN jsonb_build_object(
            'packageId', item.release_source ->> 'packageId', 'releaseId', item.release_source ->> 'releaseId'
          ) END AS release
        FROM page item
        ${heldReservation}
        LEFT JOIN LATERAL (
          SELECT listing_id FROM economy.market_listing
          WHERE book_id = ${bookId} AND book_id = hold.book_id AND listing_id = hold.listing_id
            AND item_home_id = item.home_id AND item_id = item.item_id AND reservation_id = hold.reservation_id
            AND hold.protected_until IS NOT NULL AND hold.phase = 'reserved' AND item.marketable
            AND listing_id ~ '^[0-9a-f]{64}$' AND payload ->> 'status' = 'open'
            AND payload #>> '{item,holderId}' = item.holder_id
            AND payload #>> '{item,generation,$marketInteger}' = item.generation::text
            AND (payload #>> '{expiresAt,$marketInteger}')::bigint >
              floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint
          LIMIT 1
        ) offer ON true
        ORDER BY item.item_id`.compile();
  const { rows } = await client.query<InventoryItem>(query.text, query.values);
  const items = rows.slice(0, limit);
  return { kind: 'ok', value: { items, next: rows.length > limit ? items.at(-1)!.itemId : null } };
}

function validRegistration(input: ItemRegistration | ReleaseItemRegistration) {
  const valid = (id: string) => typeof id === 'string' && custodyKey.test(id);
  return (
    valid(input.itemId) && valid(input.holderId) && (input.definitionId === undefined || valid(input.definitionId))
  );
}

/** Trusted item-home operations. The HTTP boundary must admit the current actor before invoking them. */
export function createItemCustody(database: MarketStoreDatabase, homeId: string, authority: ItemCustodyAuthority) {
  if (!custodyKey.test(homeId)) throw new Error('Invalid item custody home ID');
  const { heldReservation } = itemFragments();

  function registerItem(
    input: ItemRegistration,
    releaseSource: ReleaseItemEvidence | null,
  ): Promise<Result<{ itemId: string }>> {
    const source = releaseSource === null ? null : JSON.stringify(releaseSource);
    const values = [homeId, input.itemId, input.holderId, input.marketable, source, input.definitionId ?? null];
    return database.transaction(async (client) => {
      const { rowCount } = await client.query(
        `INSERT INTO economy.market_item (home_id, item_id, initial_holder_id, holder_id, marketable, release_source, definition_id)
         VALUES ($1, $2, $3, $3, $4, $5::jsonb, $6) ON CONFLICT DO NOTHING`,
        values,
      );
      if (rowCount === 1) return ok({ itemId: input.itemId });
      const existing = await client.query(
        `SELECT 1 FROM economy.market_item
         WHERE home_id = $1 AND item_id = $2 AND initial_holder_id = $3 AND marketable = $4
           AND release_source IS NOT DISTINCT FROM $5::jsonb AND definition_id IS NOT DISTINCT FROM $6`,
        values,
      );
      return existing.rowCount === 1 ? ok({ itemId: input.itemId }) : { kind: 'conflict' };
    });
  }

  function reserve(input: ItemReservation, protectedUntil: bigint | null): Promise<Result<MarketItemReservationProof>> {
    if (!validReservation(input)) return Promise.resolve({ kind: 'invalid_request' });
    const expiry = protectedUntil?.toString() ?? null;
    return database.transaction(async (client) => {
      await lockOperation(client, 'listing', homeId, input.bookId, input.listingId);
      const previous = await loadListing(client, homeId, input.bookId, input.listingId);
      if (previous)
        return matchesListing(previous, input) && previous.protectedUntil === expiry
          ? ok(proof(homeId, input))
          : { kind: 'conflict' };
      const item = await loadItem(client, homeId, input.itemId, true);
      if (!item) return { kind: 'item_missing' };
      if (!item.marketable || item.holderId !== input.holderId || item.generation !== input.generation)
        return { kind: 'not_eligible' };
      const now = await nativeMillis(client);
      if (protectedUntil !== null && now >= protectedUntil) return { kind: 'expired' };
      const byReservation = await client.query(
        `SELECT 1 FROM economy.market_item_listing
         WHERE home_id = $1 AND item_id = $2 AND reservation_id = $3`,
        [homeId, input.itemId, input.reservationId],
      );
      if (byReservation.rowCount !== 0) return { kind: 'conflict' };
      const { rows } = await client.query<ListingRow>(
        `SELECT ${listingColumns} FROM economy.market_item_listing
         WHERE home_id = $1 AND item_id = $2 AND phase IN ('reserved', 'prepared', 'fenced')`,
        [homeId, input.itemId],
      );
      const current = rows[0];
      if (current) {
        if (current.phase !== 'reserved' || current.protectedUntil === null || now < BigInt(current.protectedUntil))
          return { kind: 'item_reserved' };
        await saveListing(client, homeId, current, 'released');
      }
      const reserved = await client.query(
        `INSERT INTO economy.market_item_listing
           (home_id, book_id, listing_id, item_id, holder_id, generation, reservation_id, protected_until, phase)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'reserved')`,
        [
          homeId,
          input.bookId,
          input.listingId,
          input.itemId,
          input.holderId,
          input.generation.toString(),
          input.reservationId,
          expiry,
        ],
      );
      if (reserved.rowCount !== 1) throw new Error('Locked item reservation did not persist');
      return ok(proof(homeId, input));
    });
  }

  async function findReservation(input: ItemReservation, minimumExpiry: bigint | null) {
    if (!validReservation(input)) return undefined;
    return database.read(async (client) => {
      const { rows } = await client.query<Pick<ListingRow, 'protectedUntil'>>(
        `SELECT listing.protected_until::text AS "protectedUntil"
         FROM economy.market_item_listing listing JOIN economy.market_item item USING (home_id, item_id)
         WHERE listing.home_id = $1 AND listing.book_id = $2 AND listing.listing_id = $3
           AND listing.phase = 'reserved'
           AND listing.item_id = $4 AND listing.holder_id = $5 AND listing.generation = $6
           AND listing.reservation_id = $7 AND item.marketable AND item.generation = listing.generation
           AND item.holder_id = listing.holder_id
           AND CASE WHEN $8::bigint IS NULL THEN listing.protected_until IS NULL
                    ELSE listing.protected_until >= $8
                     AND listing.protected_until > floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint END`,
        [
          homeId,
          input.bookId,
          input.listingId,
          input.itemId,
          input.holderId,
          input.generation.toString(),
          input.reservationId,
          minimumExpiry?.toString() ?? null,
        ],
      );
      return rows[0];
    });
  }

  return {
    readItem(itemId: string): Promise<CustodiedItem | null> {
      return custodyKey.test(itemId)
        ? database.read((client) => loadItem(client, homeId, itemId))
        : Promise.resolve(null);
    },

    readHeldItemListingState(input: {
      itemId: string;
      holderId: string;
      bookId: string;
    }): Promise<HeldItemListingState | null> {
      if (!custodyKey.test(input.itemId) || !custodyKey.test(input.holderId) || !isEconomyBookId(input.bookId))
        return Promise.resolve(null);
      return database.read(async (client) => {
        const query = pg`SELECT item.generation::text, item.marketable, hold.listing_id IS NOT NULL AS reserved,
                  COALESCE((item.release_source ->> 'packageId') || ' · ' || (item.release_source ->> 'releaseId'),
                    item.definition_id, item.item_id) AS "itemName",
                  CASE WHEN hold.protected_until IS NOT NULL AND hold.book_id = ${input.bookId}
                    THEN hold.listing_id END AS "listingId"
           FROM economy.market_item item
           ${heldReservation}
           WHERE item.home_id = ${homeId} AND item.item_id = ${input.itemId} AND item.holder_id = ${input.holderId}`.compile();
        const { rows } = await client.query<HeldItemListingState>(query.text, query.values);
        return rows[0] ?? null;
      });
    },

    register(input: ItemRegistration): Promise<Result<{ itemId: string }>> {
      if (!validRegistration(input) || typeof input.marketable !== 'boolean')
        return Promise.resolve({ kind: 'invalid_request' });
      return registerItem(input, null);
    },

    async registerReleaseItem(input: ReleaseItemRegistration): Promise<Result<{ itemId: string }>> {
      if (
        !validRegistration(input) ||
        (input.marketable !== undefined && typeof input.marketable !== 'boolean') ||
        !validReleaseItemReference(input.release)
      )
        return { kind: 'invalid_request' };
      if (!authority.releaseItems) return { kind: 'not_eligible' };
      const source = await resolveReleaseItemEvidence(authority.releaseItems, homeId, input);
      if (!source) return { kind: 'not_eligible' };
      return registerItem({ ...input, marketable: input.marketable ?? true }, source);
    },

    async reserveListing(input: ListingReservation): Promise<Result<MarketListingProof>> {
      if (!validExpiry(input.protectedUntil)) return { kind: 'invalid_request' };
      const result = await reserve(input, input.protectedUntil);
      return result.kind === 'ok' ? ok({ ...result.value, protectedUntil: input.protectedUntil }) : result;
    },

    /** The caller retains the offer and its recovery work in the transaction that creates this reservation. */
    reserveManagedListing(input: ItemReservation): Promise<Result<MarketItemReservationProof>> {
      if (!input.bookId.startsWith('test:')) return Promise.resolve({ kind: 'invalid_request' });
      return reserve(input, null);
    },

    async findListingProof({ item, listingId, price, expiresAt }: Lookup): Promise<MarketListingProof | null> {
      if (item.homeId !== homeId || !validExpiry(expiresAt)) return null;
      const reservation = { ...item, listingId, bookId: price.ledgerBookId };
      const row = await findReservation(reservation, expiresAt);
      return row && row.protectedUntil !== null
        ? { ...proof(homeId, reservation), protectedUntil: BigInt(row.protectedUntil) }
        : null;
    },

    async findManagedListingProof(input: ItemReservation): Promise<MarketItemReservationProof | null> {
      if (!input.bookId.startsWith('test:')) return null;
      const row = await findReservation(input, null);
      return row?.protectedUntil === null ? proof(homeId, input) : null;
    },

    async execute(claim: ItemWorkClaim): Promise<Result<Receipt>> {
      if (!validItemWorkClaim(claim)) return { kind: 'invalid_request' };
      // The caller supplies a claim locator. The installed authority returns the complete bound instruction.
      const work = await authority.findIssuedWork({ ...claim, homeId });
      if (!work || work.bookId !== claim.bookId || work.id !== claim.instructionId) return { kind: 'unproved_work' };
      const command = readBoundItemWork(work, homeId);
      if (!command) return { kind: 'unproved_work' };
      return database.transaction(async (client) => {
        if (command.kind === 'release') await lockOperation(client, 'listing', homeId, work.bookId, work.listingId);
        else await lockOperation(client, 'trade', homeId, work.bookId, command.instruction.tradeId);
        const prior = await findReceiptRow(client, homeId, work);
        if (prior) return prior.matches ? ok(receiptFrom(prior)) : { kind: 'conflict' };
        const item = await loadItem(client, homeId, command.item.itemId, true);
        if (!item) return { kind: 'item_missing' };
        const listing = await loadListing(client, homeId, work.bookId, work.listingId);
        if (!listing || !matchesListing(listing, command.item)) return { kind: 'conflict' };
        let observedGeneration: bigint | null = null;
        if (command.kind === 'release') {
          if (
            command.managed !== (listing.protectedUntil === null) ||
            listing.tradeId !== null ||
            (listing.phase !== 'reserved' && listing.phase !== 'released')
          )
            return { kind: 'out_of_order' };
          if (listing.phase === 'reserved') await saveListing(client, homeId, listing, 'released');
        } else {
          const result = await applyItemTrade(client, homeId, item, listing, command.instruction);
          if (result.kind !== 'ok') return result;
          observedGeneration = result.value;
        }
        const receipt =
          observedGeneration === null
            ? { receiptId: crypto.randomUUID() }
            : { receiptId: crypto.randomUUID(), observedGeneration };
        await saveReceipt(client, homeId, work, receipt);
        return ok(receipt);
      });
    },

    findReceipt(work: ItemCustodyWork, receiptId: string): Promise<Receipt | null> {
      if (!custodyKey.test(receiptId) || !readBoundItemWork(work, homeId)) return Promise.resolve(null);
      return database.read(async (client) => {
        const row = await findReceiptRow(client, homeId, work);
        return row?.matches && row.receiptId === receiptId ? receiptFrom(row) : null;
      });
    },
  };
}
