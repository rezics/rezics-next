import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { isEconomyBookId, type EconomyLedger, type HoldAllocationKey } from '../contract.ts';
import { createEconomyLedger, type EconomyDatabase } from '../ledger.ts';
import {
  PREDICTION_EVIDENCE_LIMIT,
  type PredictionFailure,
  type PredictionMarketView,
  type PredictionObservation,
  type PredictionPosition,
  type PredictionOrder,
  type PredictionOrderTerms,
  type PredictionParticipantPort,
  type PredictionResolution,
  type PredictionResult,
  type PredictionTerms,
} from './contract.ts';
import { decidePrediction, type PredictionSide, type ResolutionOutcome, type ResolutionReason } from './resolution.ts';

type Query = Pick<PoolClient, 'query'>;
type Admission = 'allowed' | 'source_denied' | 'recipient_denied' | 'unavailable';
type Binding = Readonly<{
  mode: 'test';
  bookId: string;
  assetId: string;
  sourceId: string;
  admit: (tx: Query, parties: { accountId: string; recipientId?: string }) => Promise<Admission>;
  clock?: (tx: Query) => Promise<Date>;
}>;
type Stake = Readonly<{ accountId: string; stake: string }>;
type OrderRow = PredictionOrderTerms & Readonly<{ accountId: string }>;
type MatchStake = Stake & Readonly<{ side: PredictionSide }>;
type Backing = Readonly<{ marketId: string; matchId: string; yes: Stake; no: Stake }>;
type MarketRow = Omit<PredictionTerms, 'closesAt'> &
  Readonly<{
    closesAt: Date;
    matchId: string | null;
    resolutionId: string | null;
    outcome: ResolutionOutcome | null;
    reason: ResolutionReason | null;
    resolvedAt: Date | null;
    settledAt: Date | null;
  }>;
type ObservationRow = PredictionObservation & Readonly<{ observedAt: Date }>;
type PositionRow = Omit<PredictionPosition, 'result'> &
  Readonly<{
    accountId: string;
    holdId: string;
    returnedUnits: string | null;
    paidUnits: string | null;
    terminalTransactionId: string | null;
    payoutTransactionId: string | null;
  }>;

const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const maximumUnits = 9223372036854775807n;
const marketColumns = `market_id AS "marketId", question, resolution_rule AS "resolutionRule",
  source_url AS "sourceUrl", close_zone AS "closeZone", closes_at AS "closesAt", challenge_seconds AS "challengeSeconds",
  collateral_cap::text AS "collateralCap", match_id AS "matchId", resolution_id AS "resolutionId",
  outcome, resolution_reason AS reason, resolved_at AS "resolvedAt", settled_at AS "settledAt"`;
const positionColumns = `side, account_id::text AS "accountId", stake::text, hold_id AS "holdId",
  allocation_transaction_id::text AS "allocationTransactionId", return_units::text AS "returnedUnits",
  payout_units::text AS "paidUnits", terminal_transaction_id::text AS "terminalTransactionId",
  payout_transaction_id::text AS "payoutTransactionId"`;
const observationColumns = `observation_id AS "observationId", source_reference AS "sourceReference",
  source_sha256 AS "sourceSha256", observed_outcome AS "observedOutcome", observed_at AS "observedAt"`;

function fail(kind: PredictionFailure) {
  return { kind } as const;
}

function ok<T>(value: T) {
  return { kind: 'ok', value } as const;
}

function positiveUnits(value: string): bigint | null {
  if (!/^[1-9][0-9]{0,18}$/.test(value)) return null;
  const units = BigInt(value);
  return units <= maximumUnits ? units : null;
}

function textOf(value: string, maximum: number): boolean {
  return value.length > 0 && value.length <= maximum && value.trim() === value && !value.includes('\0');
}

function validSource(value: string): boolean {
  if (!textOf(value, 2048)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

function validZone(value: string): boolean {
  if (!textOf(value, 64)) return false;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone.length > 0;
  } catch {
    return false;
  }
}

function challengeEnd(market: MarketRow): Date {
  return new Date(market.closesAt.getTime() + market.challengeSeconds * 1000);
}

function resolutionOf(market: MarketRow): PredictionResolution | null {
  if (market.resolvedAt === null) return null;
  return {
    id: market.resolutionId!,
    outcome: market.outcome!,
    reason: market.reason!,
    resolvedAt: market.resolvedAt.toISOString(),
  };
}

function ownPosition(market: MarketRow, row: PositionRow): PredictionPosition {
  const { side, stake, allocationTransactionId, terminalTransactionId, payoutTransactionId } = row;
  const result =
    terminalTransactionId === null
      ? null
      : {
          receiptId: `${market.resolutionId}/${side}`,
          returnedUnits: row.returnedUnits!,
          paidUnits: row.paidUnits!,
          terminalTransactionId,
          payoutTransactionId,
        };
  return { side, stake, allocationTransactionId, result };
}

function stakeKey(marketId: string, matchId: string, side: PredictionSide): string {
  return `prediction/${marketId}/${matchId}/${side}`;
}

async function atomic<T>(tx: Query, work: () => Promise<PredictionResult<T>>): Promise<PredictionResult<T>> {
  await tx.query('SAVEPOINT economy_prediction');
  const result = await work();
  if (result.kind !== 'ok') await tx.query('ROLLBACK TO SAVEPOINT economy_prediction');
  await tx.query('RELEASE SAVEPOINT economy_prediction');
  return result;
}

async function nativeClock(tx: Query): Promise<Date> {
  const { rows } = await tx.query<{ now: Date }>('SELECT clock_timestamp() AS now');
  return rows[0]!.now;
}

/** The admitted HTTP composition exposes only the participant port. */
export function createPredictionStore(database: EconomyDatabase, binding: Binding) {
  const { bookId, assetId, sourceId, mode, admit, clock = nativeClock } = binding;
  if (
    mode !== 'test' ||
    !bookId.startsWith('test:') ||
    !isEconomyBookId(bookId) ||
    !identifier.test(assetId) ||
    !identifier.test(sourceId)
  )
    throw new TypeError('Prediction markets require an explicit test book, asset and source');

  async function transaction<T>(run: (tx: Query) => Promise<PredictionResult<T>>): Promise<PredictionResult<T>> {
    const result = await database.transaction(async (tx) => ok(await run(tx)));
    return result.kind === 'ok' ? result.value : result;
  }

  function ledgerOn(tx: Query): EconomyLedger {
    return createEconomyLedger({ transaction: (work) => work(tx), read: (work) => work(tx) }, bookId);
  }

  async function marketOf(tx: Query, marketId: string, lock: 'read' | 'write'): Promise<MarketRow | undefined> {
    const result = await tx.query<MarketRow>(
      `SELECT ${marketColumns} FROM economy.prediction_market
       WHERE book_id = $1 AND market_id = $2 AND asset_id = $3 AND source_id = $4
       ${lock === 'read' ? 'FOR SHARE' : 'FOR UPDATE'}`,
      [bookId, marketId, assetId, sourceId],
    );
    return result.rows[0];
  }

  async function observationsOf(tx: Query, marketId: string): Promise<ObservationRow[]> {
    const { rows } = await tx.query<ObservationRow>(
      `SELECT ${observationColumns} FROM economy.prediction_observation
       WHERE book_id = $1 AND market_id = $2 ORDER BY observed_at, observation_id LIMIT ${PREDICTION_EVIDENCE_LIMIT}`,
      [bookId, marketId],
    );
    return rows;
  }

  async function positionsOf(tx: Query, marketId: string): Promise<PositionRow[]> {
    const { rows } = await tx.query<PositionRow>(
      `SELECT ${positionColumns} FROM economy.prediction_position
       WHERE book_id = $1 AND market_id = $2 ORDER BY account_id`,
      [bookId, marketId],
    );
    return rows;
  }

  async function ordersOf(tx: Query, marketId: string): Promise<OrderRow[]> {
    const { rows } = await tx.query<OrderRow>(
      `SELECT account_id::text AS "accountId", side, stake::text,
              expected_opposing_stake::text AS "expectedOpposingStake"
       FROM economy.prediction_order WHERE book_id = $1 AND market_id = $2`,
      [bookId, marketId],
    );
    return rows;
  }

  function orderTerms({ side, stake, expectedOpposingStake }: PredictionOrderTerms): PredictionOrderTerms {
    return { side, stake, expectedOpposingStake };
  }

  function orderView(order: OrderRow, market: MarketRow, now: Date): PredictionOrder {
    return {
      ...orderTerms(order),
      status: market.matchId !== null ? 'matched' : now >= market.closesAt ? 'expired' : 'waiting',
    };
  }

  function allocationOf(accountId: string, holdId: string): HoldAllocationKey {
    return { accountId, assetId, holdId, purpose: 'prediction_position', reference: holdId };
  }

  async function allocationTransaction(
    tx: Query,
    key: HoldAllocationKey,
  ): Promise<{ allocationId: string; terminalId: string | null }> {
    const { rows } = await tx.query<{ allocationId: string; terminalId: string | null }>(
      `SELECT allocation_transaction_id::text AS "allocationId", terminal_transaction_id::text AS "terminalId"
       FROM economy.hold_allocation
       WHERE book_id = $1 AND asset_id = $2 AND account_id = $3 AND hold_id = $4
         AND purpose = 'prediction_position' AND reference = $4`,
      [bookId, assetId, key.accountId, key.holdId],
    );
    if (!rows[0]) throw new Error('Prediction position has no ledger allocation');
    return rows[0];
  }

  const provision = (terms: PredictionTerms): Promise<PredictionResult<{ marketId: string }>> => {
    const closesAt = new Date(terms.closesAt);
    const cap = positiveUnits(terms.collateralCap);
    if (
      !identifier.test(terms.marketId) ||
      !textOf(terms.question, 256) ||
      !textOf(terms.resolutionRule, 1024) ||
      !validSource(terms.sourceUrl) ||
      !validZone(terms.closeZone) ||
      !Number.isFinite(closesAt.valueOf()) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(terms.closesAt) ||
      closesAt.toISOString() !== terms.closesAt ||
      !Number.isInteger(terms.challengeSeconds) ||
      terms.challengeSeconds < 1 ||
      terms.challengeSeconds > 604800 ||
      cap === null ||
      cap < 2n
    )
      return Promise.resolve(fail('invalid_operation'));

    return transaction(async (tx) => {
      const asset = await tx.query<{ transferable: boolean; programme: boolean }>(
        `SELECT transferable, EXISTS (
           SELECT 1 FROM economy.asset_program WHERE book_id = $1 AND asset_id = $2
         ) AS programme
         FROM economy.asset WHERE book_id = $1 AND asset_id = $2`,
        [bookId, assetId],
      );
      if (!asset.rows[0]?.programme) return fail('asset_missing');
      if (!asset.rows[0].transferable) return fail('asset_not_transferable');

      const inputs = [
        bookId,
        terms.marketId,
        assetId,
        sourceId,
        terms.question,
        terms.resolutionRule,
        terms.sourceUrl,
        terms.closeZone,
        closesAt,
        terms.challengeSeconds,
        terms.collateralCap,
      ];
      const prior = await marketOf(tx, terms.marketId, 'write');
      if (prior === undefined && closesAt > (await clock(tx))) {
        await tx.query(
          `INSERT INTO economy.prediction_market
             (book_id, market_id, asset_id, source_id, question, resolution_rule, source_url,
              close_zone, closes_at, challenge_seconds, collateral_cap)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (book_id, market_id) DO NOTHING`,
          inputs,
        );
      }
      const installed = prior ?? (await marketOf(tx, terms.marketId, 'write'));
      if (installed === undefined) return fail('market_closed');
      if (
        installed.question !== terms.question ||
        installed.resolutionRule !== terms.resolutionRule ||
        installed.sourceUrl !== terms.sourceUrl ||
        installed.closeZone !== terms.closeZone ||
        installed.closesAt.toISOString() !== terms.closesAt ||
        installed.challengeSeconds !== terms.challengeSeconds ||
        installed.collateralCap !== terms.collateralCap
      )
        return fail('operation_conflict');
      return ok({ marketId: terms.marketId });
    });
  };

  async function acceptPair(
    tx: Query,
    market: MarketRow,
    matchId: string,
    pair: readonly [MatchStake, MatchStake],
    admission: { accountId: string; recipientId: string },
  ): Promise<PredictionResult<{ matchId: string }>> {
    const { marketId } = market;
    const parties = [...pair].sort((first, second) => first.accountId.localeCompare(second.accountId));
    const ledger = ledgerOn(tx);
    for (const { accountId, stake, side } of parties) {
      const holdId = stakeKey(marketId, matchId, side);
      const reserved = await ledger.reserve({
        assetId,
        accountId,
        holdId,
        amount: stake,
        operationId: `${holdId}/reserve`,
        expiresAt: market.closesAt.toISOString(),
      });
      if (reserved.kind !== 'ok') return (await clock(tx)) >= market.closesAt ? fail('market_closed') : reserved;
      const key = allocationOf(accountId, holdId);
      const allocation = await ledger.allocate({ ...key, amount: stake, operationId: `${holdId}/protect` });
      if (allocation.kind !== 'ok') return (await clock(tx)) >= market.closesAt ? fail('market_closed') : allocation;
      const { allocationId } = await allocationTransaction(tx, key);
      await tx.query(
        `INSERT INTO economy.prediction_position
           (book_id, market_id, asset_id, side, account_id, stake, hold_id, allocation_transaction_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [bookId, marketId, assetId, side, accountId, stake, holdId, allocationId],
      );
    }
    const rechecked = await admit(tx, admission);
    if (rechecked !== 'allowed') return fail(rechecked);
    if ((await clock(tx)) >= market.closesAt) return fail('market_closed');
    await tx.query('UPDATE economy.prediction_market SET match_id = $3 WHERE book_id = $1 AND market_id = $2', [
      bookId,
      marketId,
      matchId,
    ]);
    return ok({ matchId });
  }

  const back = (input: Backing): Promise<PredictionResult<{ matchId: string }>> => {
    const { marketId, matchId } = input;
    const yes = { ...input.yes, accountId: input.yes.accountId.toLowerCase(), side: 'yes' } as const;
    const no = { ...input.no, accountId: input.no.accountId.toLowerCase(), side: 'no' } as const;
    const yesUnits = positiveUnits(yes.stake);
    const noUnits = positiveUnits(no.stake);
    if (
      !identifier.test(marketId) ||
      !identifier.test(matchId) ||
      !uuid.test(yes.accountId) ||
      !uuid.test(no.accountId) ||
      yes.accountId === no.accountId
    )
      return Promise.resolve(fail('invalid_operation'));
    if (yesUnits === null || noUnits === null) return Promise.resolve(fail('invalid_amount'));
    const parties = yes.accountId < no.accountId ? [yes, no] : [no, yes];
    return transaction(async (tx) => {
      const market = await marketOf(tx, marketId, 'write');
      const admission = { accountId: yes.accountId, recipientId: no.accountId };
      const authorized = await admit(tx, admission);
      if (authorized !== 'allowed') return fail(authorized);
      if (market === undefined) return fail('market_missing');
      if ((await ordersOf(tx, marketId)).length > 0) return fail('operation_conflict');
      if (market.matchId !== null) {
        if (market.matchId !== matchId) return fail('operation_conflict');
        const positions = await positionsOf(tx, marketId);
        return positions.length === parties.length &&
          positions.every(
            (position, index) =>
              position.side === parties[index]!.side &&
              position.accountId === parties[index]!.accountId &&
              position.stake === parties[index]!.stake,
          )
          ? ok({ matchId })
          : fail('operation_conflict');
      }
      if ((await clock(tx)) >= market.closesAt || market.resolvedAt !== null) return fail('market_closed');
      if (yesUnits + noUnits > BigInt(market.collateralCap)) return fail('invalid_amount');

      return atomic(tx, () => acceptPair(tx, market, matchId, [yes, no], admission));
    });
  };

  const submit: PredictionParticipantPort['submit'] = (input) => {
    const { marketId, side, stake, expectedOpposingStake } = input;
    const accountId = input.accountId.toLowerCase();
    if (!identifier.test(marketId) || !uuid.test(accountId) || (side !== 'yes' && side !== 'no'))
      return Promise.resolve(fail('invalid_operation'));
    const stakeUnits = positiveUnits(stake);
    const opposingUnits = positiveUnits(expectedOpposingStake);
    if (stakeUnits === null || opposingUnits === null) return Promise.resolve(fail('invalid_amount'));

    return transaction(async (tx) => {
      // The market row serializes consent, matching, and the owner transitions.
      const market = await marketOf(tx, marketId, 'write');
      const orders = market === undefined ? [] : await ordersOf(tx, marketId);
      const prior = orders.find((order) => order.accountId === accountId);
      const offer = orders[0];
      const reciprocal =
        prior === undefined &&
        offer !== undefined &&
        offer.side !== side &&
        offer.stake === expectedOpposingStake &&
        offer.expectedOpposingStake === stake;
      const admission = {
        accountId,
        ...(reciprocal && market?.matchId === null ? { recipientId: offer.accountId } : {}),
      };
      const authorized = await admit(tx, admission);
      if (authorized === 'source_denied' || authorized === 'unavailable') return fail(authorized);
      if (market === undefined) return fail('market_missing');
      const now = await clock(tx);
      if (prior !== undefined) {
        if (prior.side !== side || prior.stake !== stake || prior.expectedOpposingStake !== expectedOpposingStake)
          return fail('operation_conflict');
        return ok(orderView(prior, market, now));
      }
      if (now >= market.closesAt || market.resolvedAt !== null) return fail('market_closed');
      if (market.matchId !== null || (offer !== undefined && !reciprocal) || authorized !== 'allowed')
        return fail('operation_conflict');
      if (stakeUnits + opposingUnits > BigInt(market.collateralCap)) return fail('invalid_amount');

      return atomic<PredictionOrder>(tx, async () => {
        await tx.query(
          `INSERT INTO economy.prediction_order (book_id, market_id, account_id, side, stake, expected_opposing_stake)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [bookId, marketId, accountId, side, stake, expectedOpposingStake],
        );
        const order = { side, stake, expectedOpposingStake };
        if (offer === undefined) {
          if ((await clock(tx)) >= market.closesAt) return fail('market_closed');
          return ok({ ...order, status: 'waiting' });
        }
        const matchId = createHash('sha256').update(`prediction-order:${bookId}:${marketId}`).digest('hex');
        const matched = await acceptPair(tx, market, matchId, [offer, { ...order, accountId }], {
          accountId,
          recipientId: offer.accountId,
        });
        if (matched.kind === 'insufficient_funds' || matched.kind === 'recipient_denied')
          return fail('operation_conflict');
        return matched.kind === 'ok' ? ok({ ...order, status: 'matched' }) : matched;
      });
    });
  };

  const recordObservation = (
    input: PredictionObservation & Readonly<{ marketId: string; sourceId: string; sourceSnapshot: string }>,
  ): Promise<PredictionResult<{ observationId: string }>> => {
    const { marketId, observationId, sourceReference, sourceSha256, sourceSnapshot, observedOutcome } = input;
    if (input.sourceId !== sourceId) return Promise.resolve(fail('source_denied'));
    if (
      !identifier.test(marketId) ||
      !identifier.test(observationId) ||
      !textOf(sourceReference, 256) ||
      sourceSnapshot.length === 0 ||
      sourceSnapshot.includes('\0') ||
      Buffer.byteLength(sourceSnapshot) > 2048 ||
      createHash('sha256').update(sourceSnapshot).digest('hex') !== sourceSha256 ||
      !['yes', 'no', 'ambiguous'].includes(observedOutcome)
    )
      return Promise.resolve(fail('invalid_operation'));

    return transaction(async (tx) => {
      const market = await marketOf(tx, marketId, 'write');
      if (market === undefined) return fail('market_missing');
      const observations = await observationsOf(tx, marketId);
      const known = observations.find((observation) => observation.observationId === observationId);
      if (known !== undefined) {
        return known.sourceReference === sourceReference &&
          known.sourceSha256 === sourceSha256 &&
          known.observedOutcome === observedOutcome
          ? ok({ observationId })
          : fail('operation_conflict');
      }
      const observedAt = await clock(tx);
      if (market.resolvedAt !== null || observedAt < market.closesAt || observedAt >= challengeEnd(market))
        return fail('challenge_inactive');
      if (observations.length === PREDICTION_EVIDENCE_LIMIT) return fail('evidence_limit');

      await tx.query(
        `INSERT INTO economy.prediction_observation
           (book_id, market_id, observation_id, source_reference, source_sha256, source_snapshot, observed_outcome, observed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [bookId, marketId, observationId, sourceReference, sourceSha256, sourceSnapshot, observedOutcome, observedAt],
      );
      return ok({ observationId });
    });
  };

  const finalize = (marketId: string): Promise<PredictionResult<PredictionResolution>> => {
    if (!identifier.test(marketId)) return Promise.resolve(fail('invalid_operation'));
    return transaction(async (tx) => {
      const market = await marketOf(tx, marketId, 'write');
      if (market === undefined) return fail('market_missing');
      const prior = resolutionOf(market);
      if (prior !== null) return ok(prior);
      const resolvedAt = await clock(tx);
      if (resolvedAt < challengeEnd(market)) return fail('challenge_pending');
      const observations = await observationsOf(tx, marketId);
      const { outcome, reason } = decidePrediction(observations.map(({ observedOutcome }) => observedOutcome));
      const id = `prediction/${marketId}/resolution`;
      await tx.query(
        `UPDATE economy.prediction_market
         SET resolution_id = $3, outcome = $4, resolution_reason = $5, resolved_at = $6
         WHERE book_id = $1 AND market_id = $2`,
        [bookId, marketId, id, outcome, reason, resolvedAt],
      );
      return ok({ id, outcome, reason, resolvedAt: resolvedAt.toISOString() });
    });
  };

  const settle = (marketId: string): Promise<PredictionResult<{ settlementId: string }>> => {
    if (!identifier.test(marketId)) return Promise.resolve(fail('invalid_operation'));
    return transaction(async (tx) => {
      const market = await marketOf(tx, marketId, 'write');
      if (market === undefined) return fail('market_missing');
      const resolution = resolutionOf(market);
      if (resolution === null) return fail('resolution_pending');
      if (market.matchId === null) return fail('position_missing');
      const settlementId = `prediction/${marketId}/${market.matchId}/settlement`;
      if (market.settledAt !== null) return ok({ settlementId });
      const positions = await positionsOf(tx, marketId);
      if (positions.length !== 2) throw new Error('Prediction match does not have two positions');
      const winner = positions.find(({ side }) => side === resolution.outcome);
      const loser = winner ? positions.find(({ side }) => side !== winner.side)! : null;

      // Capture the losing stake first so both wallet positions lock in the ledger's native order.
      // Void releases each original position in account order.
      const ordered = winner && loser ? [loser, winner] : positions;
      return atomic(tx, async () => {
        const ledger = ledgerOn(tx);
        let payoutTransactionId: string | null = null;
        for (const position of ordered) {
          const key = allocationOf(position.accountId, position.holdId);
          const command = { ...key, operationId: `${position.holdId}/settle` };
          const captured = position === loser && winner !== undefined;
          const terminal = captured
            ? await ledger.captureAllocation({ ...command, recipientId: winner.accountId })
            : await ledger.releaseAllocation(command);
          if (terminal.kind !== 'ok') return terminal;
          const { terminalId } = await allocationTransaction(tx, key);
          if (terminalId === null) throw new Error('Prediction payout has no terminal journal transaction');
          const paidUnits = winner === position ? loser!.stake : '0';
          if (captured) payoutTransactionId = terminalId;
          await tx.query(
            `UPDATE economy.prediction_position
             SET return_units = $4, payout_units = $5, terminal_transaction_id = $6, payout_transaction_id = $7
             WHERE book_id = $1 AND market_id = $2 AND side = $3`,
            [
              bookId,
              marketId,
              position.side,
              captured ? '0' : position.stake,
              paidUnits,
              terminalId,
              winner === position ? payoutTransactionId : null,
            ],
          );
        }
        await tx.query('UPDATE economy.prediction_market SET settled_at = $3 WHERE book_id = $1 AND market_id = $2', [
          bookId,
          marketId,
          await clock(tx),
        ]);
        return ok({ settlementId });
      });
    });
  };

  const readFor: PredictionParticipantPort['readFor'] = ({ marketId, accountId: rawAccountId }) => {
    const accountId = rawAccountId.toLowerCase();
    if (!uuid.test(accountId) || !identifier.test(marketId)) return Promise.resolve(fail('invalid_operation'));
    return transaction<PredictionMarketView>(async (tx) => {
      const market = await marketOf(tx, marketId, 'read');
      const authorized = await admit(tx, { accountId });
      if (authorized !== 'allowed') return fail(authorized);
      if (market === undefined) return fail('market_missing');
      const now = await clock(tx);
      const end = challengeEnd(market);
      const resolution = resolutionOf(market);
      const state = resolution ? 'resolved' : now < market.closesAt ? 'open' : now < end ? 'challenge' : 'closed';
      const observations = await observationsOf(tx, marketId);
      const { rows } = await tx.query<PositionRow>(
        `SELECT ${positionColumns} FROM economy.prediction_position
         WHERE book_id = $1 AND market_id = $2 AND account_id = $3`,
        [bookId, marketId, accountId],
      );
      const position = rows[0] ? ownPosition(market, rows[0]) : null;
      const orders = await ordersOf(tx, marketId);
      const order = orders.find((entry) => entry.accountId === accountId);
      const acceptingOrders = state === 'open' && market.matchId === null;
      const offer = acceptingOrders && order === undefined ? orders[0] : undefined;
      return ok({
        marketId,
        question: market.question,
        resolutionRule: market.resolutionRule,
        sourceUrl: market.sourceUrl,
        closeZone: market.closeZone,
        closesAt: market.closesAt.toISOString(),
        challengeSeconds: market.challengeSeconds,
        collateralCap: market.collateralCap,
        assetId,
        challengeEndsAt: end.toISOString(),
        state,
        resolution,
        position,
        acceptingOrders,
        order: order === undefined ? null : orderView(order, market, now),
        offer: offer === undefined ? null : orderTerms(offer),
        observations: observations.map((row) => ({ ...row, observedAt: row.observedAt.toISOString() })),
      });
    });
  };

  return { provision, back, recordObservation, finalize, settle, readFor, submit };
}
