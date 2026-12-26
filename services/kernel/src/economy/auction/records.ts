import type { AuctionConfig, AuctionCursor, AuctionQuery } from './contract.ts';

export type AuctionBinding = Pick<AuctionConfig, 'bookId' | 'itemHomeId'>;
export type AuctionRow = {
  auctionId: string;
  itemId: string;
  generation: string;
  sellerId: string;
  assetId: string;
  scale: number;
  openingAmount: string;
  closesAt: string;
  feePolicyVersion: string;
  feeBps: string;
  feeAccountId: string;
  sequence: string;
  state: 'open' | 'awarded' | 'no_sale' | 'cancelled';
  winningBidId: string | null;
  refundsPending: boolean;
  custodyPending: boolean;
  custodyReceipt: string | null;
};

export type BidRow = {
  bidderId: string;
  bidId: string;
  amount: string;
  state: 'active' | 'replaced' | 'won' | 'refunded';
};
export type RankedBid = BidRow & { sequence: string };

export type ProjectedAuction = AuctionRow & {
  itemName: string;
  ownBidId: string | null;
  ownAmount: string | null;
  ownBidState: BidRow['state'] | null;
  tradePayload: string | null;
};

export type CommandKind = 'create' | 'bid' | 'cancel';
type CommandRow = {
  digest: string;
  auctionId: string;
  bidId: string | null;
  amount: string | null;
  feeBps: string;
};

const auctionColumns = `a.auction_id AS "auctionId", a.item_id AS "itemId", a.generation::text,
  a.seller_id::text AS "sellerId", a.asset_id AS "assetId", a.scale, a.opening_amount::text AS "openingAmount",
  a.closes_at::text AS "closesAt", a.fee_policy_version::text AS "feePolicyVersion", a.fee_bps::text AS "feeBps",
  a.fee_account_id::text AS "feeAccountId", a.accepted_sequence::text AS sequence, a.state,
  a.winning_bid_id AS "winningBidId", a.refunds_pending AS "refundsPending", a.custody_pending AS "custodyPending",
  a.custody_receipt::text AS "custodyReceipt"`;

const bidColumns = `bidder_id::text AS "bidderId", bid_id AS "bidId", amount::text, state`;

const viewColumns = `${auctionColumns},
  COALESCE((item.release_source ->> 'packageId') || ' · ' || (item.release_source ->> 'releaseId'),
    item.definition_id, a.item_id) AS "itemName",
  bid.bid_id AS "ownBidId", bid.amount::text AS "ownAmount",
  bid.state AS "ownBidState", trade.payload::text AS "tradePayload"`;

const viewJoins = `LEFT JOIN economy.market_item item ON item.home_id = a.item_home_id AND item.item_id = a.item_id
  LEFT JOIN economy.auction_bid bid
    ON (bid.book_id, bid.item_home_id, bid.auction_id) = (a.book_id, a.item_home_id, a.auction_id)
    AND bid.bidder_id = $3 AND bid.state <> 'replaced'
  LEFT JOIN economy.market_trade trade ON trade.book_id = a.book_id AND trade.trade_id = a.winning_bid_id`;

export async function nativeMillis(client: AuctionQuery): Promise<bigint> {
  const { rows } = await client.query<{ millis: string }>(
    'SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint::text AS millis',
  );
  return BigInt(rows[0]!.millis);
}

export function auctionRecords(client: AuctionQuery, binding: AuctionBinding) {
  const { bookId, itemHomeId } = binding;
  const keys = [bookId, itemHomeId];

  return {
    async lockCommand(actorId: string, kind: CommandKind, operationId: string) {
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended(
          jsonb_build_array('economy-auction-command', $1::text, $2::text, $3::uuid, $4::text, $5::text)::text, 0))`,
        [...keys, actorId, kind, operationId],
      );
      const { rows } = await client.query<CommandRow>(
        `SELECT c.digest, c.auction_id AS "auctionId", c.bid_id AS "bidId", b.amount::text, a.fee_bps::text AS "feeBps"
         FROM economy.auction_command c JOIN economy.auction a USING (book_id, item_home_id, auction_id)
         LEFT JOIN economy.auction_bid b USING (book_id, item_home_id, auction_id, bid_id)
         WHERE c.book_id = $1 AND c.item_home_id = $2 AND c.actor_id = $3 AND c.kind = $4 AND c.operation_id = $5`,
        [...keys, actorId, kind, operationId],
      );
      return rows[0] ?? null;
    },

    saveCommand(
      actorId: string,
      kind: CommandKind,
      operationId: string,
      digest: string,
      auctionId: string,
      bidId: string | null = null,
    ) {
      return client.query(
        `INSERT INTO economy.auction_command (book_id, item_home_id, actor_id, kind, operation_id, digest, auction_id, bid_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [...keys, actorId, kind, operationId, digest, auctionId, bidId],
      );
    },

    async lockAuction(auctionId: string): Promise<AuctionRow | null> {
      const { rows } = await client.query<AuctionRow>(
        `SELECT ${auctionColumns} FROM economy.auction a
         WHERE a.book_id = $1 AND a.item_home_id = $2 AND a.auction_id = $3 FOR UPDATE`,
        [...keys, auctionId],
      );
      return rows[0] ?? null;
    },

    async activeBid(auctionId: string, bidderId: string): Promise<BidRow | null> {
      const { rows } = await client.query<BidRow>(
        `SELECT ${bidColumns} FROM economy.auction_bid
         WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3 AND bidder_id = $4
           AND state <> 'replaced'`,
        [...keys, auctionId, bidderId],
      );
      return rows[0] ?? null;
    },

    async readView(auctionId: string, viewer: string): Promise<ProjectedAuction | null> {
      const { rows } = await client.query<ProjectedAuction>(
        `SELECT ${viewColumns} FROM economy.auction a ${viewJoins}
         WHERE a.book_id = $1 AND a.item_home_id = $2 AND a.auction_id = $4`,
        [...keys, viewer, auctionId],
      );
      return rows[0] ?? null;
    },

    async listViews(viewer: string, own: boolean, limit: number, after: AuctionCursor | null, now: bigint) {
      const candidate = own
        ? `(SELECT closes_at, auction_id FROM economy.auction
              WHERE book_id = $1 AND item_home_id = $2 AND seller_id = $3
                AND (closes_at, auction_id) > ($5::bigint, $6::text)
              ORDER BY closes_at, auction_id LIMIT $4)
           UNION ALL
           (SELECT closes_at, auction_id FROM economy.auction_bid
              WHERE book_id = $1 AND item_home_id = $2 AND bidder_id = $3 AND state <> 'replaced'
                AND (closes_at, auction_id) > ($5::bigint, $6::text)
              ORDER BY closes_at, auction_id LIMIT $4)`
        : `SELECT closes_at, auction_id FROM economy.auction
             WHERE book_id = $1 AND item_home_id = $2 AND state = 'open' AND closes_at > $7
               AND (closes_at, auction_id) > ($5::bigint, $6::text)
             ORDER BY closes_at, auction_id LIMIT $4`;
      const { rows } = await client.query<ProjectedAuction>(
        `WITH candidates AS (${candidate}), page AS (
           SELECT * FROM candidates ORDER BY closes_at, auction_id LIMIT $4
         )
         SELECT ${viewColumns} FROM page JOIN economy.auction a ON a.book_id = $1 AND a.item_home_id = $2
           AND a.auction_id = page.auction_id
         ${viewJoins} ORDER BY page.closes_at, page.auction_id`,
        [...keys, viewer, limit, ...(after ?? ['0', '']), ...(own ? [] : [now.toString()])],
      );
      return rows;
    },

    async rank(auctionId: string, limit: number, after: RankedBid | null): Promise<RankedBid[]> {
      const range = after === null ? '' : 'AND (-amount, accepted_sequence) > (-($5::bigint), $6::bigint)';
      const { rows } = await client.query<RankedBid>(
        `SELECT ${bidColumns}, accepted_sequence::text AS sequence FROM economy.auction_bid
         WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3 AND state = 'active' ${range}
         ORDER BY -amount, accepted_sequence LIMIT $4`,
        [...keys, auctionId, limit, ...(after === null ? [] : [after.amount, after.sequence])],
      );
      return rows;
    },

    async refundCandidates(auctionId: string, limit: number): Promise<BidRow[]> {
      const { rows } = await client.query<BidRow>(
        `SELECT ${bidColumns} FROM economy.auction_bid WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3
           AND state = 'active' ORDER BY accepted_sequence LIMIT $4`,
        [...keys, auctionId, limit],
      );
      return rows;
    },

    setBidState(auctionId: string, bidId: string, state: BidRow['state']) {
      return client.query(
        'UPDATE economy.auction_bid SET state = $5 WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3 AND bid_id = $4',
        [...keys, auctionId, bidId, state],
      );
    },

    async ready(limit: number) {
      const { rows } = await client.query<{ auctionId: string; kind: 'close' | 'release' }>(
        `(SELECT auction_id AS "auctionId", 'close' AS kind
            FROM economy.auction WHERE book_id = $1 AND item_home_id = $2 AND state = 'open'
              AND closes_at <= floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint
            ORDER BY closes_at, auction_id LIMIT $3)
         UNION ALL
         (SELECT auction_id, 'release' FROM economy.auction
            WHERE book_id = $1 AND item_home_id = $2 AND (refunds_pending OR custody_pending)
            ORDER BY decided_at, auction_id LIMIT $3)`,
        [...keys, limit],
      );
      return rows;
    },
  };
}
