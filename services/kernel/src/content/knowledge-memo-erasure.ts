import type { CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import owned from './knowledge-memo-purge-owned.sql';
import remaining from './knowledge-memo-purge-remaining.sql';
import start from './knowledge-memo-purge-start.sql';
import relations from './knowledge-memo-purge-relations.sql';
import revisions from './knowledge-memo-purge-revisions.sql';
import finish from './knowledge-memo-purge-finish.sql';

// At most eight 2 MiB bodies across all heads in one transaction. Each revision owns its excerpt and links.
const PAGE = 8;

/** The account participant holds the selected unheld heads through commit. The detach must precede the revision guard. */
export async function drainLockedKnowledgeMemos(
  tx: CommandTransaction,
  input: { route: number; owner: string; ids: string[]; at: string },
  limit: number,
) {
  const started = await tx.query(start.sql, nativeQueryValues(start, input));
  let found = started.rowCount ?? 0;
  if (found === limit) return { found, finished: 0 };
  const size = Math.min(PAGE, limit - found);
  const removed = await tx.query(revisions.sql, nativeQueryValues(revisions, { ...input, size }));
  found += removed.rowCount ?? 0;
  if (found === limit) return { found, finished: 0 };
  const edges = await tx.query(relations.sql, nativeQueryValues(relations, { ...input, size: limit - found }));
  found += edges.rowCount ?? 0;
  if (found === limit) return { found, finished: 0 };
  // Probe child absence in a later statement, including on retry of an already detached head.
  const ids = input.ids.slice(0, limit - found);
  const finished = (await tx.query(finish.sql, nativeQueryValues(finish, { ...input, ids }))).rowCount ?? 0;
  if (!found && !finished) throw new Error('Knowledge memo purge made no progress');
  return { found: found + finished, finished };
}

/** Terminal authority comes only from the current Knowledge participant step. Deleted keys are the frontier. */
export async function eraseKnowledgeMemoPage(
  tx: CommandTransaction,
  route: number,
  owner: string,
  at: string,
  limit: number,
) {
  const selected = await tx.query<{ memo_id: string }>(
    owned.sql,
    nativeQueryValues(owned, { route, owner, size: Math.min(PAGE, limit) }),
  );
  if (!selected.rows.length) {
    // The unheld index can be empty while an entire private history still needs disposition.
    const held = await tx.query(remaining.sql, nativeQueryValues(remaining, { route, owner }));
    return { found: held.rows.length, pending: held.rows.length > 0 };
  }
  const ids = selected.rows.map(({ memo_id }) => memo_id);
  const { found } = await drainLockedKnowledgeMemos(tx, { route, owner, ids, at }, limit);
  return { found, pending: false };
}
