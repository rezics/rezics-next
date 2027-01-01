import type { CommandTransaction } from '../../command/command.ts';
import { newId } from '../../route/route.ts';
import { query } from './operation.ts';
import { erasePage as eraseArticles, eraseTeamAuthor } from './publication/erase.ts';
import { erase, erasePage as eraseCommunity } from './social/erase.ts';
import owner from './erase-owner.sql';
import remove from './erase-page.sql';
import member from './erase-member.sql';
import revoke from './erase-grant.sql';

/** One bounded dependency step. The owner's terminal account fence hides the site throughout. */
export async function erasePublisherData(tx: CommandTransaction, account: string, route: number, at: string) {
  const page = (await query<{ page_id: string }>(tx)(owner, { route, account })).rows[0]?.page_id;
  if (page) {
    if (await eraseCommunity(tx, page)) return true;
    const article = await eraseArticles(tx, page);
    if (article) return article;
    if ((await query(tx)(remove, { route, account, page })).rowCount !== 1) {
      throw new Error('Locked publisher Page disappeared during erasure');
    }
    return true;
  }
  if (await erase(tx, account)) return true;
  if (await eraseTeamAuthor(tx, account)) return true;
  const grant = (await query<{ route: number; page_id: string }>(tx)(member, { account })).rows[0];
  if (!grant) return false;
  await query(tx)(revoke, { account, at, ...grant, version: newId(grant.route) });
  return true;
}
