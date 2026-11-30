import { createHash } from 'node:crypto';
import { isEconomyBookId, type EconomyFailure } from '../contract.ts';
import { createEconomyLedger, type EconomyDatabase } from '../ledger.ts';

type Query = Parameters<Parameters<EconomyDatabase['transaction']>[0]>[0];
export type RewardCreditTrialAdmission = (
  tx: Query,
  accountId: string,
) => Promise<'allowed' | 'denied' | 'unavailable'>;
export type TestRewardProgramme = Readonly<{
  mode: 'test';
  bookId: string;
  programId: string;
  assetId: string;
  issuanceSource: string;
  amount: string;
}>;
type TestProgramme = TestRewardProgramme &
  Readonly<{
    admit: (tx: Query, accountId: string) => Promise<'allowed' | 'source_denied' | 'recipient_denied' | 'unavailable'>;
    authorizeTrial?: RewardCreditTrialAdmission;
  }>;

export type RewardCreditIssue = Readonly<{ accountId: string; actionId: string; sourceEventId: string }>;
export type RewardCreditReceipt = Readonly<{
  operationId: string;
  statementOperationId: string;
  assetId: string;
  amount: string;
}>;
export type RewardCreditIssueResult<T = RewardCreditReceipt> =
  | Readonly<{ kind: 'ok'; value: T }>
  | Readonly<{ kind: EconomyFailure | 'not_admitted' }>;

export interface RewardCreditIssuePort {
  issue(input: RewardCreditIssue): Promise<RewardCreditIssueResult>;
  reconcile(input: RewardCreditIssue): Promise<RewardCreditIssueResult<RewardCreditReceipt | null>>;
  readFor(
    input: Pick<RewardCreditIssue, 'accountId' | 'actionId'>,
  ): Promise<RewardCreditIssueResult<RewardCreditReceipt | null>>;
}

type ReceiptRow = RewardCreditReceipt & RewardCreditIssue;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;

function receipt({ operationId, statementOperationId, assetId, amount }: ReceiptRow): RewardCreditReceipt {
  return { operationId, statementOperationId, assetId, amount };
}

function validIssue({ accountId, actionId, sourceEventId }: RewardCreditIssue): boolean {
  return (
    uuid.test(accountId) &&
    uuid.test(actionId) &&
    typeof sourceEventId === 'string' &&
    sourceEventId.length > 0 &&
    sourceEventId.length <= 255 &&
    !/[\x00-\x20\x7f]/.test(sourceEventId)
  );
}

export function createRewardCreditIssuePort(database: EconomyDatabase, config: TestProgramme): RewardCreditIssuePort {
  const { mode, bookId, programId, assetId, issuanceSource, amount, admit, authorizeTrial } = config;
  if (
    mode !== 'test' ||
    !bookId.startsWith('test:') ||
    !isEconomyBookId(bookId) ||
    ![programId, assetId, issuanceSource].every((value) => identifier.test(value)) ||
    !/^[1-9][0-9]{0,18}$/.test(amount) ||
    BigInt(amount) > 9_223_372_036_854_775_807n
  )
    throw new Error('Invalid test reward credit programme');

  function readRows(tx: Query, actionId: string, sourceEventId: string | null) {
    return tx.query<ReceiptRow>(
      `SELECT issue.action_id::text AS "actionId", issue.account_id::text AS "accountId",
              issue.source_event_id AS "sourceEventId", issue.asset_id AS "assetId", issue.amount::text,
              issue.transaction_id::text AS "statementOperationId", journal.operation_id AS "operationId"
       FROM economy.reward_credit_issue AS issue
       JOIN economy.journal AS journal USING (book_id, asset_id, transaction_id)
       WHERE issue.book_id = $1 AND issue.program_id = $2
         AND (issue.action_id = $3 OR issue.source_event_id = $4)`,
      [bookId, programId, actionId, sourceEventId],
    );
  }

  async function transact<T>(
    work: (tx: Query) => Promise<RewardCreditIssueResult<T>>,
  ): Promise<RewardCreditIssueResult<T>> {
    const result = await database.transaction<RewardCreditIssueResult<T>>(async (tx) => ({
      kind: 'ok',
      value: await work(tx),
    }));
    return result.kind === 'ok' ? result.value : result;
  }

  async function retained(
    tx: Query,
    input: RewardCreditIssue,
  ): Promise<RewardCreditIssueResult<RewardCreditReceipt | null>> {
    const { rows } = await readRows(tx, input.actionId, input.sourceEventId);
    const prior = rows[0];
    if (!prior) return { kind: 'ok', value: null };
    if (
      rows.length !== 1 ||
      prior.actionId !== input.actionId ||
      prior.sourceEventId !== input.sourceEventId ||
      prior.accountId !== input.accountId ||
      prior.assetId !== assetId ||
      prior.amount !== amount
    )
      return { kind: 'operation_conflict' };
    return { kind: 'ok', value: receipt(prior) };
  }

  async function lockDelivery(tx: Query, { actionId, sourceEventId }: RewardCreditIssue): Promise<void> {
    await tx.query(
      `SELECT pg_advisory_xact_lock(lock_key)
       FROM (SELECT DISTINCT hashtextextended($1 || key, 0) AS lock_key
             FROM unnest($2::text[]) AS keys(key) ORDER BY lock_key) AS ordered`,
      [JSON.stringify([bookId, programId]), [`action:${actionId}`, `event:${sourceEventId}`]],
    );
  }

  return {
    issue(input) {
      if (!validIssue(input)) return Promise.resolve({ kind: 'invalid_operation' });
      const { accountId, actionId, sourceEventId } = input;
      return transact(async (tx) => {
        await lockDelivery(tx, input);
        const prior = await retained(tx, input);
        if (prior.kind !== 'ok') return prior;
        if (prior.value !== null) return { kind: 'ok', value: prior.value };
        const access = await admit(tx, accountId);
        if (access !== 'allowed') return { kind: access === 'unavailable' ? 'unavailable' : 'not_admitted' };
        if (authorizeTrial) {
          const trial = await authorizeTrial(tx, accountId);
          if (trial !== 'allowed') return { kind: trial === 'unavailable' ? 'unavailable' : 'not_admitted' };
        }
        const policy = await tx.query(
          `SELECT 1 FROM economy.asset_program
           WHERE book_id = $1 AND asset_id = $2 AND program_id = $3 AND issuance_source = $4`,
          [bookId, assetId, programId, issuanceSource],
        );
        if (!policy.rowCount) return { kind: 'program_ineligible' };
        const ledger = createEconomyLedger({ transaction: (run) => run(tx), read: (run) => run(tx) }, bookId);
        const issued = await ledger.issueProgramUnits({
          accountId,
          assetId,
          amount,
          issuanceSource,
          sourceReference: actionId,
          sourceWitness: createHash('sha256').update(sourceEventId).digest('hex'),
        });
        if (issued.kind !== 'ok') return issued;
        const posted = await tx.query<{ statementOperationId: string }>(
          `INSERT INTO economy.reward_credit_issue (book_id, program_id, action_id, source_event_id, account_id, asset_id, amount, transaction_id)
           SELECT source.book_id, source.program_id, $4, $5, $6, source.asset_id, $7, source.transaction_id
           FROM economy.asset_program_source AS source
           WHERE source.book_id = $1 AND source.asset_id = $2 AND source.program_id = $3
             AND source.kind = 'mint' AND source.source_reference = $4::uuid::text
           RETURNING transaction_id::text AS "statementOperationId"`,
          [bookId, assetId, programId, actionId, sourceEventId, accountId, amount],
        );
        const statement = posted.rows[0];
        if (!statement) throw new Error('Accepted reward credit has no journal transaction');
        return { kind: 'ok', value: { ...issued.value, ...statement, assetId, amount } };
      });
    },
    reconcile(input) {
      if (!validIssue(input)) return Promise.resolve({ kind: 'invalid_operation' });
      return transact(async (tx) => {
        await lockDelivery(tx, input);
        return retained(tx, input);
      });
    },
    readFor({ accountId, actionId }) {
      if (!uuid.test(accountId) || !uuid.test(actionId)) return Promise.resolve({ kind: 'invalid_operation' });
      return transact(async (tx) => {
        const access = await admit(tx, accountId);
        if (access !== 'allowed') return { kind: access === 'unavailable' ? 'unavailable' : 'not_admitted' };
        const {
          rows: [prior],
        } = await readRows(tx, actionId, null);
        return { kind: 'ok', value: prior?.accountId === accountId ? receipt(prior) : null };
      });
    },
  };
}
