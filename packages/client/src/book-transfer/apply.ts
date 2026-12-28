import type { KernelClient } from '../index.ts';
import { importBookJournal, type BookHistoryResult } from './journal.ts';
import { transferBookLabels, type BookLabelTransferResult } from './labels.ts';
import { bookCommandKey } from './key.ts';
import {
  BookTransferError,
  bookChoice,
  observeBookBatch,
  transport,
  type BookPreviewRow,
  type BookSelection,
} from './review.ts';

export type BookOutcome = {
  ordinal: number;
  targetId: string;
  entry: 'added' | 'kept' | 'changed';
  history: BookHistoryResult | null;
  labels: BookLabelTransferResult | null;
};

function unchanged(row: BookPreviewRow, { choice }: BookSelection) {
  const checked = bookChoice(row, choice.targetId, choice.state, choice.automatic);
  return checked &&
    checked.basis === choice.basis &&
    checked.edition === choice.edition &&
    checked.stateLabel === choice.stateLabel &&
    (!choice.existing || checked.existing)
    ? checked
    : null;
}

type Command = { ordinal: number; reviewToken: string; targetId: string; state: string };

/** The host confirms the named Edition and every projected private field before calling.
 * Retry the same batch after a lost response. A fresh read recognizes committed effects.
 */
export async function applyBookBatch(
  client: KernelClient,
  input: { confirmed: true; rows: readonly BookSelection[] },
): Promise<BookOutcome[]> {
  const rows = structuredClone(input.rows);
  if (
    input.confirmed !== true ||
    !rows.length ||
    rows.length > 8 ||
    new Set(rows.map(({ choice }) => choice.targetId)).size !== rows.length ||
    rows.some(({ labels }) => labels.length > 8) ||
    (rows.length > 1 && rows.some(({ labels }) => labels.length)) ||
    (rows.length > 4 && rows.some(({ journal }) => journal))
  )
    throw new RangeError('Invalid book confirmation');
  const lookups = rows.map(({ lookup }) => lookup);
  const preview = await observeBookBatch(client, lookups);
  const outcomes: BookOutcome[] = rows.map(({ lookup, choice }) => ({
    ordinal: lookup.ordinal,
    targetId: choice.targetId,
    entry: 'changed',
    history: null,
    labels: null,
  }));
  const reviews: Command[] = [];
  const native = client.libraryImports.goodreads;
  for (const [index, row] of preview.entries()) {
    const current = unchanged(row, rows[index]!);
    if (!current || !row.rowToken) continue;
    if (current.existing) {
      outcomes[index]!.entry = 'kept';
      continue;
    }
    const { targetId, state } = current;
    const result = await native.$review.post({ rowToken: row.rowToken, targetId, state }, { fetch: transport });
    if (result.status === 409 || result.status === 404) continue;
    if (
      result.error ||
      !result.data?.reviewToken ||
      result.data.ordinal !== index ||
      result.data.targetId !== targetId ||
      result.data.state !== state
    )
      throw new BookTransferError(result.status, new Headers(result.headers).get('retry-after'));
    reviews.push(result.data);
  }
  if (reviews.length) {
    const reply = await native.$apply.post(
      { rows: reviews.map(({ reviewToken }) => ({ reviewToken })) },
      { fetch: transport },
    );
    const applied = reply.data?.rows;
    if (reply.error || !applied || applied.length !== reviews.length)
      throw new BookTransferError(reply.status, new Headers(reply.headers).get('retry-after'));
    for (const command of reviews) {
      const receipt = applied.find((entry) => entry.ordinal === command.ordinal);
      if (!receipt || receipt.targetId !== command.targetId || receipt.state !== command.state)
        throw new BookTransferError(503);
      if (receipt.outcome === 'applied') outcomes[command.ordinal]!.entry = 'added';
    }
  }
  // The command receipt alone cannot establish today's state. Also guard the
  // retained rows before independently authorized history and label requests.
  const checked = reviews.length ? await observeBookBatch(client, lookups) : preview;
  for (const [index, result] of outcomes.entries()) {
    if (result.entry === 'changed') continue;
    const selected = rows[index]!;
    if (!unchanged(checked[index]!, selected)?.existing) {
      result.entry = 'changed';
      continue;
    }
    if (selected.journal && selected.choice.state === 'completed') {
      try {
        result.history = await importBookJournal(client, result.targetId, selected.journal);
      } catch (error) {
        if (!(error instanceof BookTransferError) || (error.status !== 404 && error.status !== 409)) throw error;
        result.history = { outcome: 'conflict', sessionId: null };
      }
    }
    if (selected.labels.length) {
      result.labels = await transferBookLabels(client, {
        subjectId: result.targetId,
        consent: true,
        names: selected.labels,
        key: await bookCommandKey('labels', result.targetId),
      });
      if (result.labels.issue === 'uncertain')
        throw new BookTransferError(result.labels.status ?? 503, result.labels.retryAfter ?? null);
    }
  }
  return outcomes;
}
