import type { AccessClient } from '../request/access.ts';

export const CHECK_IN_ERASURE_PAGE_SIZE = 100;

/** Remove the account's XP in a bounded page inside its fenced erasure transaction. */
export async function purgeCheckInXpPage(
  client: AccessClient,
  accountId: string,
): Promise<{ entries: number; totals: number }> {
  const entries = await client.query(
    `DELETE FROM progression.check_in_xp_entry AS entry USING (
       SELECT account_id, scope_id, day FROM progression.check_in_xp_entry
       WHERE account_id = $1 ORDER BY scope_id, day LIMIT $2 FOR UPDATE
     ) AS page
     WHERE (entry.account_id, entry.scope_id, entry.day) = (page.account_id, page.scope_id, page.day)`,
    [accountId, CHECK_IN_ERASURE_PAGE_SIZE],
  );
  const totals = await client.query(
    `DELETE FROM progression.check_in_xp_total AS total USING (
       SELECT account_id, scope_id FROM progression.check_in_xp_total
       WHERE account_id = $1 ORDER BY scope_id LIMIT $2 FOR UPDATE
     ) AS page
     WHERE (total.account_id, total.scope_id) = (page.account_id, page.scope_id)`,
    [accountId, CHECK_IN_ERASURE_PAGE_SIZE],
  );
  return { entries: entries.rowCount ?? 0, totals: totals.rowCount ?? 0 };
}
