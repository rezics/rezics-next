import type { Database } from 'bun:sqlite';
import { sourceDigest } from '@rezics/conversion/support';
import type { BatchStatement, Source } from '@rezics/definitions/bulk';
import { ImportTransportError } from '../api/import-client.ts';
import type {
  ImportWordCountMaintenance,
  ImportWordCountReceipt,
  ImportWordCountRequest,
} from '../api/import-contract.ts';
import { DumpInputError } from '../providers/dumps/dump-input.ts';
import { importCliResult, type ImportCliResult } from './cli-contract.ts';

type Selection = { source: Source; receipt: ImportWordCountReceipt; amount: string };
type Cursor = {
  subject: string;
  converter: string;
  revision: number;
  digest: string;
  actor: string;
  selection_json: string | null;
  pending_bytes: string | null;
  pending_key: string | null;
};

export function maintenanceCursor(db: Database, source: string, record: string) {
  db.exec(`CREATE TABLE IF NOT EXISTS wikidata_word_maintenance (
    source TEXT NOT NULL, record_key TEXT NOT NULL, subject TEXT NOT NULL, converter TEXT NOT NULL,
    revision INTEGER NOT NULL, digest TEXT NOT NULL, actor TEXT NOT NULL, selection_json TEXT,
    pending_bytes TEXT, pending_key TEXT, PRIMARY KEY (source, record_key)
  ) WITHOUT ROWID`);
  return db
    .query('SELECT * FROM wikidata_word_maintenance WHERE source=? AND record_key=?')
    .get(source, record) as Cursor | null;
}

/** The observed revision may advance without a new adoption. Stop always addresses the acknowledged selection. */
export async function maintainWordCount(input: {
  db: Database;
  source: string;
  record: string;
  subject: string;
  converter: string;
  actor: string;
  action: ImportWordCountMaintenance['action'];
  cursor: Cursor | null;
  observation: {
    revision: number;
    digest: string;
    count(): { amount: string; proposal: { source: Source; statement: BatchStatement } } | null;
  } | null;
  send(request: ImportWordCountRequest): Promise<ImportWordCountReceipt>;
  signal: AbortSignal;
}): Promise<ImportCliResult> {
  const { db, source, record, subject, converter, actor, action, cursor, observation } = input;
  const selection = cursor?.selection_json ? (JSON.parse(cursor.selection_json) as Selection) : null;
  if (cursor && (selection || cursor.pending_key) && cursor.actor !== actor)
    throw new DumpInputError('Use the original word-count maintenance account, client and authorization origin.');
  if (selection && !selection.receipt.active) {
    if (action === 'stop')
      return importCliResult(0, JSON.stringify({ status: 'already-stopped', source, record }) + '\n', '');
    throw new DumpInputError('Word-count maintenance has stopped. Use an ordinary proposal for further changes.');
  }
  const pending = cursor?.pending_bytes ? (JSON.parse(cursor.pending_bytes) as ImportWordCountMaintenance) : null;
  const requested = pending?.action ?? action;
  const observed = observation ?? cursor;
  if (!observed || (!selection && action !== 'start' && !pending))
    throw new DumpInputError('Start word-count maintenance before updating or stopping.');
  const { revision, digest } = observed;
  const retry =
    requested === 'stop'
      ? `Retry --maintenance stop for ${record} without a dump.`
      : `Retry --maintenance ${requested} for ${record} with the original revision ${cursor?.pending_key ? cursor.revision : revision}.`;
  if (action !== requested) throw new DumpInputError(retry);
  if (!pending && observation && selection?.receipt.sourceRevision === String(revision))
    return importCliResult(0, JSON.stringify({ status: 'unchanged', source, record, sourceRevision: revision }) + '\n', '');
  const next = observation?.count();
  const save = (current: Selection | null, pending?: { bytes: string; key: string }) =>
    db
      .query(
        `INSERT OR REPLACE INTO wikidata_word_maintenance
         (source,record_key,subject,converter,revision,digest,actor,selection_json,pending_bytes,pending_key)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        source,
        record,
        subject,
        converter,
        revision,
        digest,
        actor,
        current ? JSON.stringify(current) : null,
        pending?.bytes ?? null,
        pending?.key ?? null,
      );
  input.signal.throwIfAborted();
  if (!cursor?.pending_key && observation && (!next || next.amount === selection?.amount)) {
    save(selection);
    return importCliResult(
      0,
      JSON.stringify({ status: next ? 'unchanged' : 'omitted', source, record, sourceRevision: revision }) + '\n',
      '',
    );
  }
  if (action === 'start' && selection) throw new DumpInputError('Use --maintenance update for the active word count.');
  if (action !== 'stop' && !next) throw new DumpInputError(retry);
  const expected = selection?.receipt;
  const value: ImportWordCountMaintenance = {
    action,
    source: next?.proposal.source ?? selection!.source,
    statement: next?.proposal.statement ?? null,
    expected: expected
      ? { candidate: expected.candidate, head: expected.head, sourceRevision: expected.sourceRevision }
      : null,
  };
  const bytes = JSON.stringify(value);
  const key = 'word-maintenance:' + sourceDigest([actor, subject, bytes]);
  if (cursor?.pending_key && (cursor.pending_key !== key || cursor.pending_bytes !== bytes))
    throw new DumpInputError(retry);
  if (!cursor?.pending_key) save(selection, { bytes, key });
  let receipt: ImportWordCountReceipt;
  try {
    receipt = await input.send({
      subjectId: subject,
      value: pending ?? value,
      idempotencyKey: key,
    });
  } catch (error) {
    input.signal.throwIfAborted();
    const status = error instanceof ImportTransportError ? error.status : undefined;
    // A denial on a replay cannot rule out a commit on the earlier attempt.
    if (!cursor?.pending_key && status && [400, 401, 403, 404, 409, 412, 422].includes(status)) {
      save(selection);
      const reason =
        status === 409 || status === 412
          ? 'Check the current selection and any intervening edits before continuing.'
          : 'Check the original service account, client and operator, current grants, source binding and facts fence.';
      return importCliResult(1, '', `Word-count maintenance refused (HTTP ${status}). ${reason}\n`);
    }
    const denial = status === 403 || status === 401 ? ' Check the original service identity and current grants.' : '';
    return importCliResult(1, '', `Maintenance receipt unconfirmed.${denial} ${retry}\n`);
  }
  save({ source: value.source, receipt, amount: next?.amount ?? selection!.amount });
  const status = action === 'start' ? 'started' : action === 'update' ? 'updated' : 'stopped';
  return importCliResult(0, JSON.stringify({ status, source, record, receipt }) + '\n', '');
}
