import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { EconomyResult } from '../contract.ts';
import { createEconomyLedger, type EconomyDatabase } from '../ledger.ts';

type CommerceEvidence = Readonly<{
  orderId: string;
  creatorId: string;
  offerId: string;
  statementId: string;
  movementId: string;
  sourceId: string;
  kind: string;
  currency: string;
  unit: Readonly<{ system: string; exponent: number; factsVersion: string }>;
  amountMinor: string;
  feeMinor: string;
  netMinor: string;
  economicDigest: string;
}>;

type EvidenceReceipt = Readonly<{ namespace: string; mode: 'test'; movementId: string }>;

/** Separate evidence registration. No native posting or provider movement consumption is performed here. */
export function registerCommerceEvidence(
  database: EconomyDatabase,
  bookId: string,
  namespace: string,
  evidence: CommerceEvidence,
): Promise<EconomyResult<EvidenceReceipt>> {
  const receipt = { namespace, mode: 'test', movementId: evidence.movementId } satisfies EvidenceReceipt;
  return database.transaction(async (client) => {
    const book = await client.query('SELECT 1 FROM economy.asset WHERE book_id = $1 LIMIT 1', [bookId]);
    if (!book.rowCount) return { kind: 'asset_missing' };
    const args = [
      namespace,
      receipt.mode,
      evidence.movementId,
      bookId,
      evidence.orderId,
      evidence.creatorId,
      evidence.offerId,
      evidence.statementId,
      evidence.sourceId,
      evidence.kind,
      evidence.currency,
      JSON.stringify(evidence.unit),
      evidence.amountMinor,
      evidence.feeMinor,
      evidence.netMinor,
      evidence.economicDigest,
    ];
    const inserted = await client.query(
      `INSERT INTO economy.commerce_evidence_receipt
         (provider_namespace, provider_mode, movement_id, book_id, order_id, creator_id, offer_id, statement_id,
          source_id, movement_kind, currency, unit, amount_minor, fee_minor, net_minor, economic_digest)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15, $16)
       ON CONFLICT (provider_namespace, provider_mode, movement_id) DO NOTHING
       RETURNING 1`,
      args,
    );
    if (inserted.rowCount) return { kind: 'ok', value: receipt };
    // A concurrent insertion has already committed before the conflict check returns.
    const retained = await client.query(
      `SELECT 1 FROM economy.commerce_evidence_receipt
       WHERE provider_namespace = $1 AND provider_mode = $2 AND movement_id = $3
         AND (book_id, order_id, creator_id, offer_id, statement_id, source_id, movement_kind, currency, unit,
              amount_minor, fee_minor, net_minor, economic_digest)
           = ($4::text, $5::uuid, $6::uuid, $7::uuid, $8::uuid, $9::text, $10::text, $11::text, $12::jsonb,
              $13::bigint, $14::bigint, $15::bigint, $16::text)`,
      args,
    );
    return retained.rowCount ? { kind: 'ok', value: receipt } : { kind: 'operation_conflict' };
  });
}

export type TestCreatorAccrualApproval = Readonly<{
  orderId: string;
  movementId: string;
  creatorId: string;
  economicDigest: string;
  units: string;
  expenseReference: string;
}>;

type TestCreatorAccrualBinding = Readonly<{
  bookId: string;
  assetId: string;
  namespace: string;
  currency: string;
  unit: Readonly<{ system: string; exponent: number; factsVersion: string }>;
  approval: TestCreatorAccrualApproval;
}>;

type CreatorAccrualReceipt = Readonly<{
  bookId: string;
  assetId: string;
  creatorId: string;
  units: string;
  providerNamespace: string;
  providerMode: 'test';
  orderId: string;
  movementId: string;
  commerceStatementId: string;
  operationId: string;
  transactionId: string;
}>;

export type TestCreatorAccrualResult =
  | EconomyResult<CreatorAccrualReceipt>
  | Readonly<{ kind: 'not_admitted' | 'unresolved' }>;

const accrualSourceNamespace = 'commerce-test-accrual';

/** Run on the book transaction after locking the approved creator's current admission. */
export async function postApprovedCreatorAccrual(
  tx: Pick<PoolClient, 'query'>,
  { bookId, assetId, namespace, currency, unit, approval }: TestCreatorAccrualBinding,
): Promise<TestCreatorAccrualResult> {
  if (!bookId.startsWith('test:')) return { kind: 'invalid_operation' };
  const { orderId, movementId, creatorId, economicDigest, units, expenseReference } = approval;
  const {
    rows: [evidence],
  } = await tx.query<{ commerceStatementId: string; matches: boolean }>(
    `SELECT statement_id::text AS "commerceStatementId",
            (book_id = $3 AND order_id = $4 AND creator_id = $5 AND economic_digest = $6
             AND currency = $7 AND unit = $8::jsonb AND movement_kind = 'charge' AND amount_minor > 0) AS matches
       FROM economy.commerce_evidence_receipt
       WHERE provider_namespace = $1 AND provider_mode = 'test' AND movement_id = $2`,
    [namespace, movementId, bookId, orderId, creatorId, economicDigest, currency, JSON.stringify(unit)],
  );
  if (!evidence) return { kind: 'unresolved' };
  if (!evidence.matches) return { kind: 'operation_conflict' };

  const {
    rows: [asset],
  } = await tx.query<{ scale: number }>('SELECT scale FROM economy.asset WHERE book_id = $1 AND asset_id = $2', [
    bookId,
    assetId,
  ]);
  if (!asset) return { kind: 'asset_missing' };
  if (asset.scale !== unit.exponent) return { kind: 'operation_conflict' };

  // A changed approval must meet the same native accrual identity and conflict.
  const sourceId = createHash('sha256')
    .update(JSON.stringify([namespace, 'test', movementId]))
    .digest('hex');
  const ledger = createEconomyLedger({ transaction: (run) => run(tx), read: (run) => run(tx) }, bookId);
  const accrued = await ledger.creatorClearing.accrue({
    creatorId,
    assetId,
    units,
    expenseReference,
    source: { namespace: accrualSourceNamespace, id: sourceId },
  });
  if (accrued.kind !== 'ok') return accrued;

  const {
    rows: [posting],
  } = await tx.query<Pick<CreatorAccrualReceipt, 'operationId' | 'transactionId'>>(
    `SELECT journal.operation_id AS "operationId", journal.transaction_id::text AS "transactionId"
       FROM economy.creator_posting AS posting
       JOIN economy.journal AS journal USING (book_id, asset_id, transaction_id)
       JOIN economy.command_receipt AS receipt USING (book_id, origin_id, namespace, operation_id)
       WHERE posting.source_namespace = $1 AND posting.source_mode = 'owner'
         AND posting.source_kind = 'accrual' AND posting.source_id = $2
         AND journal.book_id = $3 AND journal.asset_id = $4 AND journal.origin_id = $5
         AND journal.namespace = 'owner' AND journal.kind = 'creator_accrual' AND receipt.outcome = 'ok'`,
    [accrualSourceNamespace, sourceId, bookId, assetId, creatorId],
  );
  if (!posting) throw new Error('Approved creator accrual has no matching native posting and receipt');
  return {
    kind: 'ok',
    value: {
      bookId,
      assetId,
      creatorId,
      units,
      providerNamespace: namespace,
      providerMode: 'test',
      orderId,
      movementId,
      commerceStatementId: evidence.commerceStatementId,
      ...posting,
    },
  };
}
