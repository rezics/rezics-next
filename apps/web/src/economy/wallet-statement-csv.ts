import type { WalletViewData } from './native';

const columns = [
  'recorded_at_utc',
  'asset_id',
  'scale',
  'posted_delta_minor_units',
  'held_delta_minor_units',
  'operation_id',
];
const encodedOperationPrefix = 'pct:';
const assetId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const signedUnits = /^(?:0|-?[1-9][0-9]{0,18})$/;

function csvRow(fields: readonly string[]): string {
  return fields.map((field) => `"${field.replaceAll('"', '""')}"`).join(',');
}

function operationCell(id: string): string {
  // A visible prefix survives spreadsheet parsing. Percent-decode its suffix to recover the exact ID.
  return /^[A-Za-z0-9]/.test(id) && !id.startsWith(encodedOperationPrefix)
    ? id
    : encodedOperationPrefix + encodeURIComponent(id);
}

export function walletStatementCsv({
  balance,
  statement,
}: Pick<WalletViewData, 'balance' | 'statement'>): string | null {
  if (!balance || !statement?.entries.length) return null;
  const { id, scale } = balance.asset;
  if (!assetId.test(id) || !Number.isSafeInteger(scale) || scale < 0) return null;

  const rows = [csvRow(columns)];
  for (const row of statement.entries) {
    if (!signedUnits.test(row.postedDelta) || !signedUnits.test(row.heldDelta)) return null;
    rows.push(
      csvRow([
        new Date(row.recordedAt).toISOString(),
        id,
        String(scale),
        row.postedDelta,
        row.heldDelta,
        operationCell(row.operationId),
      ]),
    );
  }
  return `${rows.join('\r\n')}\r\n`;
}
