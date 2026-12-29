import type { KernelClient } from '@rezics/client';
import { UUID } from './price';

export const STATEMENT_PAGE_SIZE = 20;
type NativePage = NonNullable<Awaited<ReturnType<KernelClient['payoutStatements']['get']>>['data']>;
type StatementApi = ReturnType<KernelClient['payoutStatements']>;
type NativeLines = NonNullable<Awaited<ReturnType<StatementApi['lines']['get']>>['data']>;
export type CreatorStatement = NativePage['payoutStatements'][number];
export type CreatorStatementLine = NativeLines['lines'][number];
export type StatementFailure = { kind: 'denied' | 'unavailable' | 'error' | 'stale' };
export type CreatorStatementsData = ({ kind: 'ready' } & NativePage) | StatementFailure;
export type CreatorLinesData = ({ kind: 'ready' } & NativeLines) | StatementFailure;
export type CreatorStatementData =
  | { kind: 'ready'; statement: CreatorStatement; lines: CreatorLinesData }
  | StatementFailure;

export type CreatorStatementsAddress =
  | { kind: 'list'; locale: string; cursor: string | null }
  | { kind: 'detail'; locale: string; id: string; cursor: string | null; from: string | null };
export type CreatorStatementsCurrentRead<T = CreatorStatementsData> = {
  sessionSubject: string | null;
  requested: CreatorStatementsAddress;
  page: T;
};
export type CreatorStatementCurrentRead = CreatorStatementsCurrentRead<CreatorStatementData>;

export function sameStatementsAddress(a: CreatorStatementsAddress, b: CreatorStatementsAddress): boolean {
  return (
    a.kind === b.kind &&
    a.locale === b.locale &&
    a.cursor === b.cursor &&
    (a.kind === 'list' || (b.kind === 'detail' && a.id === b.id && a.from === b.from))
  );
}

/** Metadata and rows must describe this same owner-self read, including an empty page. */
export function acceptsStatementsCurrent(
  value: CreatorStatementsCurrentRead<CreatorStatementsData | CreatorStatementData> | undefined,
  subject: string,
  address: CreatorStatementsAddress,
): boolean {
  if (!value || value.sessionSubject !== subject || !sameStatementsAddress(value.requested, address)) return false;
  const page = value.page;
  if (page.kind !== 'ready') return true;
  if (address.kind === 'list')
    return (
      'payoutStatements' in page &&
      page.payoutStatements.length <= STATEMENT_PAGE_SIZE &&
      nextCursor(page.next) &&
      page.payoutStatements.every((row) => validStatement(row) && row.creatorAccountId === subject)
    );
  return (
    'statement' in page &&
    validStatement(page.statement) &&
    page.statement.id === address.id &&
    page.statement.creatorAccountId === subject &&
    page.lines.kind !== 'denied' &&
    (page.lines.kind !== 'ready' ||
      (page.lines.lines.length <= STATEMENT_PAGE_SIZE &&
        nextCursor(page.lines.next) &&
        page.lines.lines.every((line) => validLine(line, page.statement))))
  );
}

const amounts = ['grossMinor', 'taxMinor', 'feeMinor', 'disputeFeeMinor', 'netReceiptsMinor'] as const;
const timestamp = (value: unknown): boolean => typeof value === 'string' && Number.isFinite(Date.parse(value));
export const nextCursor = (value: unknown): boolean =>
  value === null || (typeof value === 'string' && value.length > 0 && value.length <= 4096);

export function validStatement(row: CreatorStatement): boolean {
  return (
    !!row &&
    UUID.test(row.id) &&
    UUID.test(row.creatorAccountId) &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(row.period) &&
    typeof row.currency === 'string' &&
    row.currency.length > 0 &&
    ([...amounts, 'refundsMinor', 'chargebacksMinor', 'creatorShareMinor', 'rezicsShareMinor'] as const).every((key) =>
      Number.isSafeInteger(row[key]),
    ) &&
    typeof row.weightedNetMinor === 'string' &&
    /^-?\d+$/.test(row.weightedNetMinor) &&
    (row.state === 'open' || row.state === 'paid') &&
    (row.paidAt === null || timestamp(row.paidAt)) &&
    (row.paidReference === null || typeof row.paidReference === 'string') &&
    Number.isSafeInteger(row.revision) &&
    row.revision >= 1
  );
}

export function validLine(row: CreatorStatementLine, statement: CreatorStatement): boolean {
  return (
    !!row &&
    row.statementId === statement.id &&
    row.creatorAccountId === statement.creatorAccountId &&
    row.currency === statement.currency &&
    row.period === statement.period &&
    typeof row.balanceTransactionId === 'string' &&
    row.balanceTransactionId.length > 0 &&
    UUID.test(row.orderId) &&
    UUID.test(row.offerId) &&
    timestamp(row.created) &&
    timestamp(row.recordedAt) &&
    ['charge', 'refund', 'refund_reversal', 'dispute', 'dispute_reversal'].includes(row.kind) &&
    amounts.every((key) => Number.isSafeInteger(row[key])) &&
    Number.isSafeInteger(row.royaltyBasisPoints)
  );
}
