import type { Pool } from 'pg';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../../database/pool.ts';
import type { ExpiredAssetProgram } from '../contract.ts';
import claim from './owner-page-claim.sql';
import finish from './owner-page-finish.sql';
import clear from './owner-page-clear.sql';
import mark from './owner-page-mark.sql';
import recipient from './owner-page-recipient.sql';
import retry from './owner-page-retry.sql';

type Owner = Readonly<{ book: string }> &
  (Readonly<{ lane: 'matches' | 'fills' | 'expiry' }> | Readonly<{ lane: 'market' | 'test_funding'; scope: string }>);

type Cursor = Readonly<{
  afterInstrument: string | null;
  program: ExpiredAssetProgram | null;
  afterAccount: string | null;
}>;
type Next =
  | Readonly<{ afterInstrument: string }>
  | Readonly<{ program: ExpiredAssetProgram; afterAccount: string | null }>;

/** Release the checkout before running any owner operation. A lost page may replay
 * native commands. Only the current lease can move the cursor or defer the next pass. */
export async function advanceEconomyOwnerPage(
  pool: Pool,
  owner: Owner,
  advance: (cursor: Cursor) => Promise<Next | null>,
): Promise<boolean> {
  const key = { ...owner, scope: 'scope' in owner ? owner.scope : '' };
  const head = await withBoundedCommandConnection(pool, Date.now() + 2000, async (tx) => {
    if (owner.lane === 'expiry') await tx.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const row = await claim.run(tx, key);
    // The upsert can wait for a previous page to commit. Observe its recipient marker
    // in a fresh statement snapshot with the new head locked against replacement.
    const marker = row?.assetId ? await recipient.run(tx, { book: owner.book, asset: row.assetId }) : null;
    if (owner.lane === 'expiry') await tx.query('COMMIT');
    return row && { ...row, afterAccount: marker?.afterAccount ?? null };
  });
  if (!head) return false;
  if (!head.token) throw new Error('Economy page claim has no lease');
  const attempt = { ...key, token: head.token };
  try {
    const next = await advance({
      afterInstrument: head.afterInstrument,
      program: head.assetId && head.expiresAt ? { assetId: head.assetId, expiresAt: head.expiresAt } : null,
      afterAccount: head.afterAccount,
    });
    const credit = next && 'program' in next ? next : null;
    const args = nativeQueryValues(finish, {
      ...attempt,
      more: next !== null,
      instrument: next && 'afterInstrument' in next ? next.afterInstrument : null,
      asset: credit?.program.assetId ?? null,
      expires: credit?.program.expiresAt ?? null,
    });
    return await withBoundedCommandConnection(pool, Date.now() + 2000, async (tx) => {
      await tx.query('BEGIN');
      const current = (await tx.query(finish.sql, args)).rowCount === 1;
      if (current && owner.lane === 'expiry') {
        if (head.afterAccount) await clear.run(tx, { book: owner.book });
        if (credit?.afterAccount) {
          const values = nativeQueryValues(mark, {
            book: owner.book,
            asset: credit.program.assetId,
            account: credit.afterAccount,
          });
          if ((await tx.query(mark.sql, values)).rowCount !== 1) throw new Error('Missing expiry recipient');
        }
      }
      await tx.query('COMMIT');
      return current && next !== null;
    });
  } catch (error) {
    // The lease also expires if the store cannot accept a retry or the process dies.
    await withBoundedCommandConnection(pool, Date.now() + 2000, (tx) => retry.run(tx, attempt));
    throw error;
  }
}
